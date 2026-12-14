// Smoke test for shared copy and the enrollment waiver boundary (no checkout).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const strip = require("node:module").stripTypeScriptTypes ?? ((code) => {
  const ts = require("typescript");
  return ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
});
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const load = (file, names) => new Function(strip(read(file).replace(/^export /gm, "")) + "\nreturn {" + names.join(",") + "};")();

const c = load("src/lib/convocatoria.ts", ["LA_CONVOCATORIA_ABIERTA", "LA_CONVOCATORIA_COPY", "ASPA_E190_T1_2027_URL", "ASPA_CONVOCATORIAS_URL"]);
assert.equal(c.LA_CONVOCATORIA_ABIERTA, false);
assert.match(c.LA_CONVOCATORIA_COPY.estado, /E190 cerrado/);
assert.match(c.LA_CONVOCATORIA_COPY.aviso, /30 de noviembre/);
assert.match(c.LA_CONVOCATORIA_COPY.metaTitle, /registro cerrado/);
assert.match(c.LA_CONVOCATORIA_COPY.faqs[0].a, /Aún no abre el registro ni hay fecha exacta/);
assert.equal(c.ASPA_E190_T1_2027_URL, "https://aspatrabajo.org.mx/convocatorias/primer-oficial-embraer-190-t1-2027");
assert.equal(c.ASPA_CONVOCATORIAS_URL, "https://aspatrabajo.org.mx/convocatorias");
assert.match(read("src/routes/convocatoria-aeromexico.tsx"), /href=\{ASPA_E190_T1_2027_URL\}/);
assert.match(read("src/routes/linea-aerea.tsx"), /Ver el archivo E190/);

const p = load("src/lib/pricing.ts", ["ENROLLMENT_PROMO", "PRO_MONTHLY_FALLBACK", "isEnrollmentWaived", "enrollmentTarget", "enrollmentFaq"]);
const end = Date.parse("2026-12-12T23:59:59-06:00");
assert.equal(p.isEnrollmentWaived(end - 1), true);
assert.equal(p.enrollmentTarget({ now: end }), 0);
assert.equal(p.isEnrollmentWaived(end + 1), false);
assert.equal(p.enrollmentTarget({ now: end + 1 }), 2000);
assert.deepEqual(p.PRO_MONTHLY_FALLBACK, { amount: 500, currency: "MXN", interval: "month" });
assert.doesNotMatch(JSON.stringify(p.ENROLLMENT_PROMO), /Nueva convocatoria|fueron seleccionados/i);
assert.match(p.ENROLLMENT_PROMO.endsLabel, /12 de diciembre a las 23:59/);
assert.match(read("src/routes/precios.tsx"), /Inscripción \$0 hasta el 12 de diciembre/);
console.log("aspa-promo-copy: OK (E190 closed, distinct official E190 2027 preview, no hiring in promo, unchanged waiver boundary)");
