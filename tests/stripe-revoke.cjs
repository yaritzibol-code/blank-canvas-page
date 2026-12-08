// Revocación del admin: el webhook la distingue de una cancelación de la alumna.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const src = fs.readFileSync(path.join(__dirname, "../src/lib/stripe-revoke.ts"), "utf8");
const js = ts.transpileModule(src, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const mod = { exports: {} };
new Function("module", "exports", "require", js)(mod, mod.exports, require);
const { isAdminRevoke, ADMIN_REVOKE_COMMENT } = mod.exports;

assert.equal(isAdminRevoke({ cancellation_details: { comment: ADMIN_REVOKE_COMMENT } }), true);
// Cancelación de la alumna (portal) o vencimiento natural: conserva el periodo.
assert.equal(isAdminRevoke({ cancellation_details: { comment: null, reason: "cancellation_requested" } }), false);
assert.equal(isAdminRevoke({ cancellation_details: { comment: "otra cosa" } }), false);
assert.equal(isAdminRevoke({}), false);
assert.equal(isAdminRevoke({ cancellation_details: null }), false);

// El webhook usa la marca antes de sincronizar el perfil.
const hook = fs.readFileSync(
  path.join(__dirname, "../src/routes/api/public/payments/webhook.ts"),
  "utf8",
);
const del = hook.slice(hook.indexOf("async function handleSubscriptionDeleted"));
assert.ok(del.indexOf("isAdminRevoke(sub)") > 0, "el webhook debe reconocer la revocación");
assert.ok(
  del.indexOf("isAdminRevoke(sub)") < del.indexOf("syncProfileFromSubscription"),
  "la revocación se atiende antes de sincronizar el perfil",
);
const admin = fs.readFileSync(path.join(__dirname, "../src/lib/admin.functions.ts"), "utf8");
assert.ok(admin.includes("cancellation_details: { comment: ADMIN_REVOKE_COMMENT }"));

console.log("stripe-revoke: OK");
