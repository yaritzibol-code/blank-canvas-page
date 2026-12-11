// Offline contract test: actual webhook/administrative handlers with Stripe and
// Supabase replaced by in-memory fixtures. Never contacts a provider.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const strip = require("node:module").stripTypeScriptTypes ?? ((code) => {
  const ts = require("typescript");
  return ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
});

function load(file, inject, exports) {
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8")
    .replace(/^import .*;$/gm, "")
    .replace(/\bimport\(/g, "loadModule(")
    .replace(/^export /gm, "");
  return new Function(...Object.keys(inject), strip(source) + "\nreturn {" + exports.map((name) => name + ": typeof " + name + " === 'undefined' ? undefined : " + name).join(",") + "};")(...Object.values(inject));
}

(async () => {
  const env = "live";
  const now = Math.floor(Date.now() / 1000);
  const paidUntil = now + 86400;
  const paidUntilISO = new Date(paidUntil * 1000).toISOString();
  const revokedAt = now - 60;
  const revokedAtISO = new Date(revokedAt * 1000).toISOString();
  const db = { subscriptions: [], profiles: [], stripe_events: [] };
  const stripeSubs = new Map();
  let failSubscriptionUpdate = false;
  const supabase = {
    rpc: async () => ({ data: true }),
    from(table) {
      const predicates = [];
      let write, single = false, limit = Infinity, sort;
      const query = {
        select: () => query,
        update: (value) => { write = value; return query; },
        eq: (key, value) => { predicates.push((row) => row[key] === value); return query; },
        neq: (key, value) => { predicates.push((row) => row[key] !== value); return query; },
        order: (key) => { sort = key; return query; },
        limit: (n) => { limit = n; return query; },
        maybeSingle: () => { single = true; return query; },
        upsert: async (value, { onConflict }) => {
          const row = db[table].find((r) => r[onConflict] === value[onConflict]);
          if (row) Object.assign(row, structuredClone(value));
          else db[table].push(structuredClone(value));
          return { error: null };
        },
        then: (done) => {
          const rows = db[table].filter((r) => predicates.every((p) => p(r)));
          if (sort) rows.sort((a, b) => String(b[sort]).localeCompare(String(a[sort])));
          const selected = rows.slice(0, limit);
          if (write && failSubscriptionUpdate && table === "subscriptions") {
            return Promise.resolve({ error: new Error("test write failed") }).then(done);
          }
          if (write) for (const row of selected) Object.assign(row, structuredClone(write));
          return Promise.resolve({ data: structuredClone(single ? selected[0] ?? null : selected), error: null }).then(done);
        },
      };
      return query;
    },
  };
  const { ADMIN_REVOKE_COMMENT, isAdminRevoke } = load("src/lib/stripe-revoke.ts", {}, ["ADMIN_REVOKE_COMMENT", "isAdminRevoke"]);
  function subscription(id = "sub_A", status = "active", isRevoked = false) {
    return {
      id, status, customer: "cus_fake", metadata: { userId: "test-user" },
      current_period_end: paidUntil, current_period_start: now - 86400,
      items: { data: [{ price: { id: "price_fake", product: "prod_fake", lookup_key: "pro_monthly" } }] },
      ...(isRevoked ? { cancellation_details: { comment: ADMIN_REVOKE_COMMENT }, ended_at: revokedAt } : {}),
    };
  }
  const stripe = {
    subscriptions: {
      retrieve: async (id) => {
        assert.ok(stripeSubs.has(id), "fixture has a canonical Stripe subscription");
        return structuredClone(stripeSubs.get(id));
      },
      cancel: async (id, opts) => {
        assert.equal(opts.cancellation_details.comment, ADMIN_REVOKE_COMMENT);
        const result = subscription(id, "canceled", true);
        stripeSubs.set(id, result);
        return structuredClone(result);
      },
    },
    invoices: { retrieve: async () => ({ parent: { subscription_details: { subscription: "sub_A" } } }) },
  };
  const createStripeClient = () => stripe;
  const logBillingEvent = async () => {};
  const base = {
    createFileRoute: () => (options) => options,
    createClient: () => supabase,
    verifyWebhook: (req) => req.json(),
    enrollmentFlagFromCheckout: () => ({}),
    logBillingEvent, ADMIN_REVOKE_COMMENT, isAdminRevoke,
    loadModule: async (name) => {
      assert.equal(name, "@/lib/stripe.server");
      return { createStripeClient };
    },
  };
  const webhook = load("src/routes/api/public/payments/webhook.ts", base,
    ["Route", "applyAdminRevocation", "replayStripeEvent"]);
  const createServerFn = () => ({
    middleware() { return this; }, inputValidator() { return this; }, handler(fn) { return fn; },
  });
  const admin = load("src/lib/admin.functions.ts", {
    createServerFn, requireSupabaseAuth: {}, createStripeClient, ADMIN_REVOKE_COMMENT, logBillingEvent,
    getStripeErrorMessage: (e) => e.message,
    loadModule: async (name) => {
      if (name === "@/routes/api/public/payments/webhook") return webhook;
      assert.equal(name, "@/integrations/supabase/client.server");
      return { supabaseAdmin: supabase };
    },
  }, ["adminRevokeSubscription", "adminReprocessStripeEvent"]);
  const actor = { supabase, userId: "admin-fake" };
  let events = 0;
  async function send(type, object) {
    const response = await webhook.Route.server.handlers.POST({ request: new Request("https://fixture.invalid/api/public/payments/webhook?env=live", {
      method: "POST", body: JSON.stringify({ id: "evt_" + ++events, type, data: { object } }),
    }) });
    assert.equal(response.status, 200);
  }
  function reset() {
    db.subscriptions = [{ user_id: "test-user", status: "active", environment: env, stripe_subscription_id: "sub_A", current_period_end: paidUntilISO }];
    db.profiles = [{ id: "test-user", data: { plan: "paga", accessStatus: "activo", accessEnd: paidUntilISO, inscripcionPagada: true } }];
    db.stripe_events = [];
    stripeSubs.clear();
    stripeSubs.set("sub_A", subscription());
    failSubscriptionUpdate = false;
  }
  const checkRevoked = () => {
    assert.equal(db.subscriptions[0].status, "canceled");
    assert.equal(db.subscriptions[0].current_period_end, revokedAtISO);
    assert.equal(db.profiles[0].data.plan, "basica");
    assert.equal(db.profiles[0].data.accessStatus, "cancelado");
    assert.equal(db.profiles[0].data.inscripcionPagada, true);
  };

  // Regression first: Stripe was canceled, but a late paid-invoice event
  // reconciles against a subscription that still reports its old period end.
  reset();
  stripeSubs.set("sub_A", subscription("sub_A", "canceled", true));
  db.subscriptions[0].status = "canceled";
  db.subscriptions[0].current_period_end = revokedAtISO;
  Object.assign(db.profiles[0].data, { plan: "basica", accessStatus: "cancelado", accessEnd: revokedAtISO });
  await send("invoice.paid", { subscription: "sub_A" });
  checkRevoked();

  reset();
  assert.deepEqual(await admin.adminRevokeSubscription({ data: { targetUserId: "test-user", environment: env }, context: actor }), { ok: true });
  checkRevoked();
  await send("customer.subscription.deleted", stripeSubs.get("sub_A"));
  await send("invoice.paid", { id: "in_new", parent: { subscription_details: { subscription: "sub_A" } } });
  await send("customer.subscription.updated", subscription()); // stale active snapshot
  checkRevoked();
  assert.equal(db.stripe_events.find((r) => r.type === "customer.subscription.deleted").payload.cancellation_details.comment, ADMIN_REVOKE_COMMENT);
  assert.equal(db.stripe_events.find((r) => r.type === "invoice.paid").payload.subscription, "sub_A");

  reset();
  stripeSubs.set("sub_A", subscription("sub_A", "canceled", true));
  // Invoice first, then delete; authority doesn't depend on arrival order.
  await send("invoice.payment_succeeded", { id: "in_first", subscription: "sub_A" });
  checkRevoked();
  await send("customer.subscription.deleted", stripeSubs.get("sub_A"));
  await send("customer.subscription.deleted", stripeSubs.get("sub_A"));
  checkRevoked();
  const replay = (type, payload) => {
    const stripe_event_id = "evt_legacy_" + ++events;
    db.stripe_events.push({ stripe_event_id, type, payload, environment: env });
    return admin.adminReprocessStripeEvent({ data: { stripeEventId: stripe_event_id }, context: actor });
  };
  const oldPayload = { id: "sub_A", metadata: { userId: "test-user" }, current_period_end: paidUntil };
  for (const [type, object] of [
    ["customer.subscription.deleted", oldPayload],
    ["customer.subscription.updated", { ...oldPayload, status: "active" }],
    ["invoice.paid", { id: "in_old" }],
  ]) {
    assert.deepEqual(await replay(type, object), { ok: true, outcome: "processed" });
    checkRevoked();
  }
  stripeSubs.set("sub_B", subscription("sub_B"));
  await send("customer.subscription.created", stripeSubs.get("sub_B"));
  await send("invoice.paid", { subscription: "sub_A" });
  assert.equal(db.profiles[0].data.plan, "paga", "a different valid subscription still grants Pro");
  assert.equal(db.subscriptions.find((r) => r.stripe_subscription_id === "sub_A").current_period_end, revokedAtISO);

  reset();
  stripeSubs.set("sub_A", subscription("sub_A", "canceled"));
  await send("customer.subscription.deleted", stripeSubs.get("sub_A"));
  await send("invoice.paid", { subscription: "sub_A" });
  assert.equal(db.profiles[0].data.plan, "paga", "ordinary cancellation keeps time already paid");
  assert.equal(db.profiles[0].data.accessEnd, paidUntilISO);
  stripeSubs.set("sub_A", { ...subscription("sub_A", "canceled"), current_period_end: now - 1 });
  await send("invoice.paid", { subscription: "sub_A" });
  assert.equal(db.profiles[0].data.plan, "basica", "ordinary access ends when the paid period expires");

  reset();
  db.profiles[0].data.accessStatus = "extendido";
  stripeSubs.set("sub_A", subscription("sub_A", "canceled", true));
  await send("invoice.paid", { subscription: "sub_A" });
  assert.equal(db.profiles[0].data.accessStatus, "extendido", "a separate manual extension is preserved");
  assert.equal(db.subscriptions[0].current_period_end, revokedAtISO);

  reset();
  failSubscriptionUpdate = true;
  assert.deepEqual(await admin.adminRevokeSubscription({ data: { targetUserId: "test-user", environment: env }, context: actor }), { error: "test write failed" });
  console.log("stripe-reconciliation: OK (both event orders, stale/duplicate events, legacy replays, voluntary cancellation, new subscription, manual extension, write error)");
})().catch((e) => { console.error(e); process.exitCode = 1; });
