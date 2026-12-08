/**
 * AON · Cálculos — pruebas del generador puro (sin React).
 * Ejecutar: node tests/aon-calculos.cjs
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const repo = path.resolve(__dirname, "..");
const cache = {};
function load(file) {
  if (cache[file]) return cache[file].exports;
  const mod = { exports: {} };
  cache[file] = mod;
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  }).outputText;
  const localRequire = (name) => {
    if (!name.startsWith("@/") && !name.startsWith(".")) return require(name);
    const base = name.startsWith("@/")
      ? path.join(repo, "src", name.slice(2))
      : path.resolve(path.dirname(file), name);
    return load(
      [base, base + ".ts", base + ".tsx"].find((f) => fs.existsSync(f) && fs.statSync(f).isFile()),
    );
  };
  vm.runInThisContext("(function(require,module,exports){" + js + "\n})", { filename: file })(
    localRequire,
    mod,
    mod.exports,
  );
  return mod.exports;
}

const calc = load(path.join(repo, "src/modules/aon/calculos.ts"));
const levels = load(path.join(repo, "src/modules/aon/levels.ts"));
const config = load(path.join(repo, "src/modules/aon/config.ts"));

/** Invariantes de un reactivo. */
function checkProblem(p, ctx) {
  assert.equal(p.options.length, 3, `${ctx}: 3 opciones`);
  assert.equal(p.values.length, 3, `${ctx}: 3 valores`);
  assert.equal(
    new Set(p.options).size,
    3,
    `${ctx}: opciones distintas ${JSON.stringify(p.options)}`,
  );
  assert.equal(new Set(p.values).size, 3, `${ctx}: valores distintos ${JSON.stringify(p.values)}`);
  const hits = p.values.filter((v) => v === p.answer);
  assert.equal(hits.length, 1, `${ctx}: exactamente una opción igual a la respuesta`);
  assert.ok(p.correctIndex >= 0 && p.correctIndex < 3, `${ctx}: índice válido`);
  assert.equal(p.values[p.correctIndex], p.answer, `${ctx}: el índice apunta a la correcta`);
  assert.ok(Number.isFinite(p.rawAnswer), `${ctx}: respuesta finita`);
  assert.ok(
    calc.exactAt(p.rawAnswer, p.decimals),
    `${ctx}: respuesta exacta con ${p.decimals} decimales (${p.rawAnswer})`,
  );
  assert.ok(p.statement.length > 20 && p.statement.includes("?"), `${ctx}: enunciado`);
  assert.ok(p.steps.length >= 1, `${ctx}: procedimiento`);
  assert.ok(calc.CALC_CATEGORY_LABEL[p.category], `${ctx}: categoría válida`);
  for (const o of p.options) assert.ok(!/NaN|Infinity|undefined/.test(o), `${ctx}: texto ${o}`);
}

// 1) Cada plantilla, con muchas seeds, produce reactivos válidos.
let count = 0;
for (const tpl of calc.CALC_TEMPLATES) {
  for (const level of tpl.levels) {
    for (let seed = 1; seed <= 400; seed++) {
      const p = calc.buildCalcFromTemplate(tpl.id, seed * 7919, level);
      checkProblem(p, `${tpl.id} L${level} seed ${seed}`);
      assert.equal(p.level, level);
      count++;
    }
  }
}

// 2) Al menos 6 plantillas distintas por nivel (1-5 y reto final).
for (let level = 1; level <= 6; level++) {
  const n = calc.CALC_TEMPLATES.filter((t) => t.levels.includes(level)).length;
  assert.ok(n >= 6, `nivel ${level}: ${n} plantillas (mínimo 6)`);
}

// 3) Sesiones por seed × nivel: válidas, deterministas y sin repetir plantilla
//    hasta agotar el mazo del nivel.
for (let level = 1; level <= 6; level++) {
  const deck = calc.CALC_TEMPLATES.filter((t) => t.levels.includes(level)).length;
  for (let seed = 1; seed <= 150; seed++) {
    const lv = Array(12).fill(level);
    const s = calc.generateCalcSession(seed, lv);
    s.forEach((p, i) => checkProblem(p, `sesión L${level} seed ${seed} #${i}`));
    const firstIds = s.slice(0, deck).map((p) => p.id);
    assert.equal(new Set(firstIds).size, firstIds.length, `L${level} seed ${seed}: sin repetir`);
    for (let i = 1; i < s.length; i++)
      assert.notEqual(s[i].id, s[i - 1].id, "sin repetir seguidas");
    assert.deepEqual(calc.generateCalcSession(seed, lv), s, "determinista por seed");
    count += s.length;
  }
}

// 4) Examen: progresión 1→5→reto final, con categorías variadas.
const def = config.AON_EXERCISE_MAP.calculos;
assert.equal(def.examItems, 20);
assert.equal(def.examSec, 16 * 60);
for (let seed = 1; seed <= 100; seed++) {
  const lv = Array.from({ length: def.examItems }, (_, i) =>
    levels.examLevelForItem(i, def.examItems),
  );
  const s = calc.generateCalcSession(seed, lv);
  assert.deepEqual(
    s.map((p) => p.level),
    lv,
  );
  assert.equal(lv[0], 1);
  assert.equal(lv[lv.length - 1], 6);
  for (let i = 1; i < lv.length; i++) assert.ok(lv[i] >= lv[i - 1], "progresión no decreciente");
  s.forEach((p, i) => checkProblem(p, `examen seed ${seed} #${i}`));
  assert.ok(new Set(s.map((p) => p.category)).size >= 4, "examen con ≥ 4 categorías");
  s.filter((p) => p.level === 6).forEach((p) => {
    assert.ok(calc.CALC_CATEGORY_LABEL[p.category], "reto final con familia válida");
    assert.match(p.steps[0], /irrelevante/i, "reto final declara los datos irrelevantes");
  });
}

// 5) Tutorial: ejemplos fijos válidos y distintos del banco real.
assert.ok(calc.CALC_TUTORIAL.length >= 2);
const tplIds = new Set(calc.CALC_TEMPLATES.map((t) => t.id));
calc.CALC_TUTORIAL.forEach((p) => {
  checkProblem(p, `tutorial ${p.id}`);
  assert.ok(!tplIds.has(p.id), "el tutorial no reutiliza plantillas");
});
assert.equal(calc.CALC_TUTORIAL[0].values[calc.CALC_TUTORIAL[0].correctIndex], 90 / 60);
// El banco se centra en las cuatro familias pedidas, con ≥ 1 plantilla por familia y nivel.
assert.deepEqual(Object.keys(calc.CALC_CATEGORY_LABEL).sort(), [
  "areas",
  "conversiones",
  "porcentajes",
  "proporciones",
]);
for (let level = 1; level <= 6; level++) {
  const cats = new Set(
    calc.CALC_TEMPLATES.filter((t) => t.levels.includes(level)).map(
      (t) => calc.buildCalcFromTemplate(t.id, 1, level).category,
    ),
  );
  assert.equal(cats.size, 4, `nivel ${level}: las cuatro familias`);
}

// 6) Formato.
assert.equal(calc.fmtNum(12500.5, 1), "12,500.5");
assert.equal(calc.fmtNum(62.8, 1), "62.8");
assert.equal(calc.fmtNum(-3, 0), "−3");
assert.equal(calc.fmtClock(25 * 60 + 5), "01:05");
assert.equal(calc.roundTo(2.675, 2), 2.68);

// 7) Resultado: examen con tiempo agotado (no alcanzados = omitidos).
{
  const lv = Array.from({ length: 20 }, (_, i) => levels.examLevelForItem(i, 20));
  const s = calc.generateCalcSession(42, lv);
  const answers = [
    { index: 0, choice: s[0].correctIndex, sec: 20 },
    { index: 1, choice: (s[1].correctIndex + 1) % 3, sec: 40 },
    { index: 2, choice: null, sec: 5 },
    { index: 3, choice: s[3].correctIndex, sec: 30 },
  ];
  const o = calc.buildCalcOutcome(s, answers, {
    exam: true,
    presented: 5,
    durationSec: 960,
    interruptions: 1,
    examSec: 960,
  });
  assert.equal(o.total, 20);
  assert.equal(o.correct, 2);
  assert.equal(o.incorrect, 1);
  assert.equal(o.omitted, 17, "1 saltada + 16 sin alcanzar");
  assert.deepEqual(o.responseTimesSec, [20, 40, 30]);
  assert.equal(o.levelReached, Math.max(...lv.slice(0, 5)));
  assert.equal(o.interruptions, 1);
  const catRows = o.breakdown.filter((r) => r.group === "Categoría");
  assert.equal(
    catRows.reduce((a, r) => a + r.total, 0),
    4,
    "sólo reactivos presentados en el desglose",
  );
  assert.ok(o.breakdown.some((r) => r.group === "Nivel"));
  assert.equal(o.metrics.find((m) => m.key === "accuracy").value, "10%");
  assert.equal(o.raw.unreached, 16);
  assert.equal(o.raw.skipped, 1);
  // Práctica completa: total = respondidas, sin grupo «Nivel».
  const p = calc.generateCalcSession(7, Array(8).fill(3));
  const pa = p.map((q, i) => ({ index: i, choice: q.correctIndex, sec: 10 }));
  const po = calc.buildCalcOutcome(p, pa, {
    exam: false,
    presented: 8,
    durationSec: 80,
    interruptions: 0,
  });
  assert.equal(po.total, 8);
  assert.equal(po.correct, 8);
  assert.equal(po.omitted, 0);
  assert.equal(po.levelReached, 3);
  assert.ok(!po.breakdown.some((r) => r.group === "Nivel"));
}

console.log(`aon-calculos: OK (${count} reactivos verificados)`);
