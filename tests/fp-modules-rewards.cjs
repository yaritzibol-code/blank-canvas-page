/**
 * FlightPoints de AON e Inglés + catálogo de logros V2 (lógica pura).
 * Tablas del documento de producto, práctica concluida, tramos de examen,
 * idempotencia de llaves, logros Elite verificados en servidor y recompensas.
 */
const assert = require("node:assert/strict");
const path = require("node:path");
const { createRequire } = require("node:module");
const root = path.resolve(__dirname, "..");
const esbuild = createRequire(require.resolve("vite/package.json"))("esbuild");

(async () => {
  const bundled = await esbuild.build({
    stdin: {
      contents: `
        export * from "@/lib/fp/modules-rewards";
        export { derivarEventos } from "@/lib/fp/fp.server";
        export { buildAirlineCtx } from "@/lib/logros/airline";
        export { LOGROS, LOGROS_POR_ID, LOGROS_RETIRADOS, REGLA_RECOMPENSA } from "@/lib/logros/catalog";
      `,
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
  const NOW = Date.parse("2026-12-08T18:00:00Z");

  /* Reglas tal como las siembra la migración. */
  const sql = require("node:fs").readFileSync(
    path.join(root, "supabase/migrations/20261208120000_fp_aon_ingles_logros_v2.sql"),
    "utf8",
  );
  const rules = new Map();
  for (const [, key, value] of sql.matchAll(/\('([a-z0-9_]+)','[^']*','[^']*','(\{[^']*\})'/g))
    rules.set(key, { key, enabled: true, value: JSON.parse(value) });
  assert.equal(rules.size, 62);

  const fp = (key) => rules.get(key).value.fp;
  /* Tablas del documento. */
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((n) => fp(`ingles_practica_n${n}`)),
    [2, 4, 6, 9, 12],
  );
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((n) => fp(`ingles_practica_bonus_n${n}`)),
    [2, 3, 4, 6, 8],
  );
  const tramos = (p) => ["completado", "80", "90", "100"].map((t) => fp(`${p}_${t}`));
  assert.deepEqual(tramos("ingles_examen"), [12, 18, 25, 35]);
  assert.deepEqual(tramos("ingles_mock"), [30, 45, 60, 80]);
  const aonBase = {
    a: [3, 4, 6, 8, 10],
    b: [4, 6, 8, 10, 12],
    c: [5, 7, 10, 13, 16],
    d: [6, 9, 12, 16, 20],
  };
  const aonBonus = { a: 5, b: 6, c: 8, d: 10 };
  const aonEx = {
    a: [12, 18, 25, 35],
    b: [15, 22, 30, 42],
    c: [18, 26, 38, 50],
    d: [20, 30, 45, 60],
  };
  for (const g of ["a", "b", "c", "d"]) {
    assert.deepEqual(
      [1, 2, 3, 4, 5].map((n) => fp(`aon_practica_${g}_n${n}`)),
      aonBase[g],
    );
    assert.equal(fp(`aon_practica_${g}_bonus`), aonBonus[g]);
    assert.deepEqual(tramos(`aon_examen_${g}`), aonEx[g]);
  }
  assert.deepEqual(
    ["logro", "logro_elite", "logro_alas_doradas", "logro_supremo"].map(fp),
    [25, 50, 75, 100],
  );
  assert.equal(m.AON_FP_GROUP.razonamiento, "b");

  /* Sesiones. */
  let n = 0;
  const date = (h = 5) => new Date(NOW - h * 3600_000).toISOString();
  const eng = (o = {}) => ({
    id: `eng-${++n}`,
    userId: "u",
    date: date(),
    exerciseId: "completion",
    mode: "practice",
    level: 3,
    score: 90,
    correct: 9,
    incorrect: 1,
    omitted: 0,
    total: 10,
    durationSec: 120,
    answers: Array.from({ length: 10 }, () => ({})),
    ...o,
  });
  const aon = (o = {}) => ({
    id: `aon-${++n}`,
    userId: "u",
    date: date(),
    exerciseId: "memoria",
    mode: "exam",
    level: 0,
    score: 90,
    correct: 9,
    incorrect: 1,
    omitted: 0,
    total: 10,
    durationSec: 300,
    ...o,
  });
  const ev = (a, e) => m.derivarEventosModulos(a, e, rules, NOW);
  const sum = (xs) => xs.reduce((s, x) => s + x.amount, 0);

  // Inglés Practice nivel 3 con 90% → 6 + 4.
  let s = eng();
  assert.deepEqual(
    ev([], [s]).map((e) => [e.eventKey, e.amount]),
    [
      [`ingles:${s.id}`, 6],
      [`inglesbonus:${s.id}`, 4],
    ],
  );
  // 84% → sólo base; incompleta (omitida) → nada.
  assert.equal(sum(ev([], [eng({ score: 84 })])), 6);
  assert.equal(ev([], [eng({ omitted: 1, correct: 8 })]).length, 0);
  assert.equal(ev([], [eng({ total: 8, correct: 7, answers: Array(8).fill({}) })]).length, 0);
  // Exam individual y Mock por tramo.
  assert.equal(sum(ev([], [eng({ mode: "exam", level: 0, score: 79, durationSec: 250 })])), 12);
  assert.equal(sum(ev([], [eng({ mode: "exam", level: 0, score: 100, durationSec: 250 })])), 35);
  assert.equal(
    sum(ev([], [eng({ exerciseId: "mock", mode: "exam", level: 0, score: 89, durationSec: 900 })])),
    45,
  );
  assert.equal(
    sum(
      ev([], [eng({ exerciseId: "mock", mode: "exam", level: 0, score: 100, durationSec: 900 })]),
    ),
    80,
  );
  // AON: grupo D examen 90 → 45; grupo A práctica N5 80% → 10 + 5; continuo incompleto → nada.
  assert.equal(sum(ev([aon()], [])), 45);
  assert.equal(
    sum(
      ev(
        [aon({ exerciseId: "tunel", mode: "practice", level: 5, score: 80, durationSec: 75 })],
        [],
      ),
    ),
    15,
  );
  assert.equal(
    ev([aon({ exerciseId: "tunel", mode: "practice", level: 5, durationSec: 30 })], []).length,
    0,
  );
  assert.equal(
    sum(
      ev(
        [
          aon({
            exerciseId: "calculos",
            mode: "practice",
            level: 2,
            score: 50,
            total: 8,
            correct: 4,
            incorrect: 4,
          }),
        ],
        [],
      ),
    ),
    6,
  );
  assert.equal(
    ev(
      [
        aon({
          exerciseId: "calculos",
          mode: "practice",
          level: 2,
          total: 5,
          correct: 4,
          incorrect: 1,
        }),
      ],
      [],
    ).length,
    0,
  );
  // Datos imposibles o fechas futuras no cuentan; duplicados por id tampoco.
  assert.equal(ev([aon({ correct: 11 })], []).length, 0);
  assert.equal(ev([aon({ date: new Date(NOW + 86400_000).toISOString() })], []).length, 0);
  const dup = aon();
  assert.equal(ev([dup, dup], []).length, 1);
  // Demasiado rápido → sospecha (0 FP en el motor).
  assert.ok(ev([], [eng({ durationSec: 5 })])[0].sospecha);

  /* Catálogo V2. */
  assert.equal(m.LOGROS.length, 100);
  assert.equal(new Set(m.LOGROS.map((l) => l.id)).size, 100);
  const num = (id) => m.LOGROS_POR_ID.get(id).orden;
  assert.equal(num("primer-path"), 24);
  assert.equal(num("primera-tarjeta"), 36);
  assert.equal(num("sin-excusas"), 70);
  assert.equal(num("comandante-en-formacion"), 85);
  assert.equal(num("cerebro-de-silicio"), 86);
  assert.equal(num("listo-para-linea"), 99);
  assert.equal(num("no-es-suerte-es-preparacion"), 100);
  m.LOGROS.forEach((l) => {
    const esperado =
      l.orden <= 85
        ? "estandar"
        : l.orden <= 98
          ? "elite"
          : l.orden === 99
            ? "alas_doradas"
            : "supremo";
    assert.equal(l.recompensa, esperado, l.id);
  });
  assert.ok(m.LOGROS_POR_ID.get("listo-para-linea").secreto);
  assert.ok(m.LOGROS_POR_ID.get("no-es-suerte-es-preparacion").secreto);
  m.LOGROS_RETIRADOS.forEach((id) => assert.ok(!m.LOGROS_POR_ID.has(id), id));

  /* Motor: logros con su monto, retirados sin FP, Elite verificado. */
  const estado = (extra) => ({
    activity: [],
    quizzes: [],
    sims: [],
    temas: [],
    flash: [],
    studyDays: {},
    logros: [],
    aon: [],
    english: [],
    ...extra,
  });
  let out = m.derivarEventos(
    estado({
      logros: [
        { logroId: "primer-vuelo", at: date(9) },
        { logroId: "semana-perfecta", at: date(9) },
        { logroId: "cerebro-de-silicio", at: date(9) },
      ],
    }),
    rules,
    NOW,
  );
  assert.deepEqual(
    out.map((e) => [e.eventKey, e.amount]),
    [["logro:primer-vuelo", 25]],
  );
  out = m.derivarEventos(
    estado({ aon: [aon({ score: 96 })], logros: [{ logroId: "cerebro-de-silicio", at: date(1) }] }),
    rules,
    NOW,
  );
  assert.equal(out.find((e) => e.eventKey === "logro:cerebro-de-silicio").amount, 50);
  // Retroactivo sin fila del cliente: se paga una sola vez.
  out = m.derivarEventos(estado({ aon: [aon({ score: 96 })] }), rules, NOW);
  assert.equal(out.filter((e) => e.eventKey === "logro:cerebro-de-silicio").length, 1);

  /* Contexto aerolínea. */
  const nueve = [
    "calculos",
    "conteo",
    "figuras",
    "flechas",
    "instrumentos",
    "multitarea",
    "tunel",
    "memoria",
    "sudoku",
  ];
  const ctx = m.buildAirlineCtx(
    [
      ...nueve.map((id) => aon({ exerciseId: id, score: 92, durationSec: 100 })),
      ...["conteo", "flechas", "instrumentos", "multitarea"].map((id) =>
        aon({ exerciseId: id, score: 100, durationSec: 100, date: "2026-12-08T03:00:00Z" }),
      ),
    ],
    [1, 2, 3].map((i) =>
      eng({
        exerciseId: "mock",
        mode: "exam",
        level: 0,
        score: 96,
        durationSec: 900,
        date: date(i),
      }),
    ),
    NOW,
  );
  const ok = (id) => m.LOGROS_POR_ID.get(id).aerolinea(ctx);
  assert.ok(ok("chequeo-de-comandante"));
  assert.ok(ok("listo-para-linea"));
  assert.ok(ok("sangre-fria"));
  assert.ok(ok("radar-humano"));
  assert.ok(ok("cero-fallos-tormenta"));
  assert.ok(ok("racha-supersonica"));
  assert.ok(ok("oaci-nivel-6"));
  assert.ok(ok("vuelo-transatlantico"));
  assert.ok(!ok("cerebro-de-silicio"));
  assert.ok(!ok("frecuencia-limpia"));
  assert.ok(!ok("intocable-en-cabina"));

  console.log("fp-modules-rewards: OK");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
