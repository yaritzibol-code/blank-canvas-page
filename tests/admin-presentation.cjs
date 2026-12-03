/**
 * Panel admin: helpers puros de presentación (src/lib/admin/admin-presentation.ts).
 * Series diarias en días calendario de CDMX, traducción de colores heredados a
 * la paleta semántica, iniciales y tonos de vencimiento.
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
      contents: `export * from "@/lib/admin/admin-presentation";`,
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
  // 3 dic 2026, 12:00 en CDMX (18:00Z).
  const NOW = Date.parse("2026-12-03T18:00:00Z");
  const DAY = 86_400_000;
  const iso = (ms) => new Date(ms).toISOString();

  /* ───────── Días CDMX ───────── */
  const keys = m.lastDayKeys(3, NOW);
  assert.deepEqual(keys, ["2026-12-01", "2026-12-02", "2026-12-03"]);
  // 02:00Z del 4 dic sigue siendo 3 dic en CDMX (UTC-6).
  const series = m.countByDay(
    [iso(NOW), "2026-12-04T02:00:00Z", iso(NOW - DAY), iso(NOW - 10 * DAY), null, "x"],
    3,
    NOW,
  );
  assert.deepEqual(
    series.map((b) => b.value),
    [0, 1, 2],
    "cuenta por día calendario de CDMX e ignora fechas fuera de rango o inválidas",
  );

  const uniq = m.uniqueByDay(
    [
      { userId: "a", date: iso(NOW) },
      { userId: "a", date: iso(NOW - 60_000) },
      { userId: "b", date: iso(NOW) },
      { userId: "a", date: iso(NOW - DAY) },
      { userId: "", date: iso(NOW) },
    ],
    2,
    NOW,
  );
  assert.deepEqual(
    uniq.map((b) => b.value),
    [1, 2],
    "personas distintas por día",
  );

  assert.deepEqual(
    m.cumulative(series, 5).map((b) => b.value),
    [5, 6, 8],
  );
  assert.equal(m.sumSeries(series), 3);
  assert.equal(m.shortDayLabel("2026-12-03"), "3 dic");
  assert.equal(m.shortDate("2026-11-21"), "21 nov 2026");
  assert.equal(m.shortDate(null), "—");

  /* ───────── Paleta ───────── */
  assert.equal(m.toneFromColor("#2ecc71"), "success");
  assert.equal(m.toneFromColor("#E74C3C"), "danger", "sin distinguir mayúsculas");
  assert.equal(m.toneFromColor("#C7A052"), "gold");
  assert.equal(m.toneFromColor("#123456"), null, "un color desconocido se respeta");
  assert.equal(m.TONE_HEX.success, "#7fd6a4");

  /* ───────── Texto y tonos ───────── */
  assert.equal(m.initialsOf("María González Ramírez"), "MG");
  assert.equal(m.initialsOf("  "), "?");
  assert.equal(m.formatCount(12345), (12345).toLocaleString("es-MX"));
  assert.equal(m.formatCount(Number.NaN), "—");
  assert.equal(m.daysLeftTone(null), "neutral");
  assert.equal(m.daysLeftTone(-1), "danger");
  assert.equal(m.daysLeftTone(2), "warning");
  assert.equal(m.daysLeftTone(6), "gold");
  assert.equal(m.daysLeftTone(40), "neutral");
  assert.equal(m.scoreTone(75), "success");
  assert.equal(m.scoreTone(55), "warning");
  assert.equal(m.scoreTone(10), "danger");
  assert.equal(m.greetingFor(Date.parse("2026-12-03T15:00:00Z")), "Buenos días");
  assert.equal(m.greetingFor(Date.parse("2026-12-03T21:00:00Z")), "Buenas tardes");
  assert.equal(m.greetingFor(Date.parse("2026-12-04T03:00:00Z")), "Buenas noches");

  console.log(
    "PASS admin presentation: CDMX day series, unique-per-day, cumulative, legacy color → tone, initials, expiry and score tones.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
