/**
 * Panel admin: helpers puros de Operaciones y Analítica
 * (src/lib/admin/ops-presentation.ts). Etiquetas y tonos de Stripe, disputas y
 * discrepancias, formato de dinero/duración/tokens, media ponderada y
 * agrupaciones de presentación.
 */
const assert = require("node:assert/strict");
const path = require("node:path");
const { createRequire } = require("node:module");
const root = path.resolve(__dirname, "..");
const esbuild = process.env.FP_TEST_ESBUILD
  ? require(process.env.FP_TEST_ESBUILD)
  : createRequire(require.resolve("vite/package.json"))("esbuild");

(async () => {
  const bundled = await esbuild.build({
    stdin: {
      contents: `export * from "@/lib/admin/ops-presentation";`,
      resolveDir: root,
      loader: "ts",
    },
    tsconfig: path.join(root, "tsconfig.json"),
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
  });
  const mod = { exports: {} };
  new Function("module", "exports", "require", bundled.outputFiles[0].text)(
    mod,
    mod.exports,
    createRequire(path.join(root, "package.json")),
  );
  const m = mod.exports;
  const NOW = Date.parse("2026-12-03T18:00:00Z");
  const DAY = 86_400_000;

  /* ───────── Números ───────── */
  assert.equal(m.fmtMoney(1500), "$1,500 MXN");
  assert.equal(m.fmtMoney(-20.5, "usd", 2), "−$20.50 USD");
  assert.equal(m.fmtMoney(12, ""), "$12");
  assert.equal(m.fmtMoney(NaN), "—");
  assert.equal(m.fmtCompact(1250), "1,250");
  assert.equal(m.fmtCompact(12_400), "12.4 k");
  assert.equal(m.fmtCompact(1_250_000), "1.3 M");
  assert.equal(m.fmtDuration(45_000), "45s");
  assert.equal(m.fmtDuration(200_000), "3m 20s");
  assert.equal(m.fmtDuration(3_900_000), "1h 05m");
  assert.equal(m.fmtDuration(-1), "—");
  assert.equal(m.percent(1, 3), 33);
  assert.equal(m.percent(1, 3, 1), 33.3);
  assert.equal(m.percent(5, 0), null);

  // Media ponderada: el día con 1,000 llamadas pesa más que el de 1.
  assert.equal(
    m
      .weightedMean([
        { value: 100, weight: 1000 },
        { value: 5000, weight: 1 },
      ])
      .toFixed(1),
    "104.9",
  );
  assert.equal(m.weightedMean([{ value: 300, weight: 0 }]), null);

  /* ───────── Fechas ───────── */
  assert.equal(m.daysUntil(new Date(NOW + 3 * DAY + 1000).toISOString(), NOW), 3);
  assert.equal(m.daysUntil(new Date(NOW - 2 * DAY).toISOString(), NOW), -2);
  assert.equal(m.daysUntil(null, NOW), null);
  assert.ok(m.isDayKey("2026-11-28"));
  assert.ok(!m.isDayKey("2026-02-30"));
  assert.ok(!m.isDayKey("28-11-2026"));
  assert.equal(m.shiftDayKey("2026-12-31", 1), "2027-01-01");
  assert.equal(m.shiftDayKey("2026-03-01", -1), "2026-02-28");

  /* ───────── Stripe y discrepancias ───────── */
  assert.deepEqual(m.stripeEventStatus("failed"), { label: "Fallido", tone: "danger" });
  assert.equal(m.stripeEventStatus("received").label, "Pendiente");
  assert.equal(m.stripeEventStatus("raro").tone, "neutral");
  assert.equal(m.stripeTypeLabel("invoice.payment_failed"), "Pago fallido");
  assert.equal(m.stripeTypeLabel("customer.tax_id.created"), "Tax id created");
  assert.equal(m.subStatus("trialing").label, "En prueba");
  assert.equal(m.subStatus(null).label, "Sin suscripción");
  assert.equal(m.driftKind("no_sub_paga_profile").tone, "danger");
  assert.equal(m.driftKind("otra").label, "otra");
  assert.equal(m.billingEvent("webhook_failed").tone, "danger");
  assert.equal(m.billingEvent("nuevo_evento").label, "nuevo_evento");

  /* ───────── Disputas ───────── */
  assert.equal(m.disputeReason("fraudulent"), "Fraude");
  assert.equal(m.disputeReason(null), "—");
  assert.deepEqual(m.disputeStatus("needs_response"), {
    label: "Requiere respuesta",
    tone: "danger",
    open: true,
  });
  assert.equal(m.disputeStatus("won").open, false);
  assert.equal(m.deadlineTone(1), "danger");
  assert.equal(m.deadlineTone(5), "warning");
  assert.equal(m.deadlineTone(20), "neutral");
  assert.equal(m.deadlineText(0), "Vence hoy");
  assert.equal(m.deadlineText(-1), "Venció hace 1 día");
  assert.equal(m.winScoreTone(60), "success");
  assert.equal(m.winScoreTone(34), "danger");

  /* ───────── Actividad y salud ───────── */
  assert.equal(m.bounceTone(56), "danger");
  assert.equal(m.bounceTone(45), "warning");
  assert.equal(m.bounceTone("30"), "success");
  assert.equal(m.collectionLabel("quiz_attempts"), "Cuestionarios");
  assert.deepEqual(
    m.tally(["b", "a", "b", "c", "b", "a"], (x) => x),
    [
      { key: "b", count: 3 },
      { key: "a", count: 2 },
      { key: "c", count: 1 },
    ],
  );
  const latest = m.latestHealthByKey([
    { check_key: "stripe", ok: true, created_at: "2026-12-03T10:00:00Z", message: null },
    { check_key: "stripe", ok: false, created_at: "2026-12-03T11:00:00Z", message: "x" },
    { check_key: "rpc", ok: true, created_at: "2026-12-03T09:00:00Z", message: null },
  ]);
  assert.deepEqual(
    latest.map((r) => [r.check_key, r.ok]),
    [
      ["stripe", false],
      ["rpc", true],
    ],
  );

  /* ───────── FlightPoints ───────── */
  assert.deepEqual(m.fpRuleDiff('{"fp":10,"enabled":true}', '{"fp":15,"enabled":false}'), [
    "FP: 10 → 15",
    "Estado: activa → apagada",
  ]);
  assert.deepEqual(m.fpRuleDiff('{"fp":10}', '{"fp":10}'), []);
  assert.deepEqual(m.fpRuleDiff("no-json", '{"fp":1}'), ["FP: — → 1"]);

  console.log(
    "PASS admin ops presentation: money/duration/compact, weighted mean, day keys, Stripe/drift/billing/dispute labels, deadlines, bounce, tally, latest health, FP rule diff.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
