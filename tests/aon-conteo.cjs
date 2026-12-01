// AON · Conteo en movimiento — generador de rondas y física (spec 5.3).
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

const C = load(path.join(repo, "src/modules/aon/conteo.ts"));
const { mulberry32 } = load(path.join(repo, "src/modules/compass/rng.ts"));

const RANGES = [
  [4, 6],
  [6, 8],
  [8, 11],
  [11, 14],
  [14, 17],
  [16, 19],
];

function checkRound(r) {
  const [mn, mx] = RANGES[r.level - 1];
  assert.ok(r.count >= mn && r.count <= mx, `nivel ${r.level}: ${r.count} fuera de ${mn}-${mx}`);
  assert.equal(r.dots.length, r.count);
  assert.equal(r.options.length, 5);
  assert.equal(new Set(r.options).size, 5, "opciones repetidas");
  assert.ok(r.options.includes(r.count), "las opciones no contienen la respuesta");
  assert.equal(r.options[r.answerIndex], r.count);
  assert.ok(
    r.options.every((o) => Number.isInteger(o) && o >= 1),
    "opción inválida",
  );
  // Valores cercanos: ventana de 5 enteros alrededor de la respuesta.
  assert.ok(Math.max(...r.options) - Math.min(...r.options) === 4, "opciones no cercanas");
  assert.ok(r.params.answerSec > 0, "ventana de respuesta definida");
  assert.ok(!("observeSec" in r.params), "ya no existe fase de observación separada");
  const lim = 1 - r.params.dotR;
  for (const d of r.dots) {
    assert.ok(Math.hypot(d.x, d.y) <= lim, "punto inicial fuera del círculo");
    assert.ok(Math.hypot(d.vx, d.vy) > 0, "punto sin velocidad");
  }
}

// 1) Rangos, opciones y posiciones por nivel en muchas seeds.
const seenCounts = RANGES.map(() => new Set());
const answerPos = [0, 0, 0, 0, 0];
const EXAM_SEC = 150;
for (let seed = 1; seed <= 1500; seed++) {
  for (let lv = 1; lv <= 6; lv++) {
    const r = C.conteoRound(seed, seed % 7, lv);
    checkRound(r);
    seenCounts[lv - 1].add(r.count);
    answerPos[r.answerIndex]++;
  }
  const lv = ((seed - 1) % 5) + 1;
  const pr = C.conteoSession(seed, lv, 10);
  assert.equal(pr.length, 10);
  pr.forEach((r, i) => {
    assert.equal(r.level, lv);
    assert.equal(r.index, i);
    checkRound(r);
    if (i > 0) assert.notEqual(r.count, pr[i - 1].count, "la cantidad debe variar entre rondas");
  });
  // Examen continuo: cada ronda empieza al instante tras la anterior; el nivel
  // depende sólo del tiempo transcurrido (simulamos respuestas de duración variable).
  const rng = mulberry32(seed);
  let t = 0;
  let prev;
  const levels = [];
  for (let i = 0; t < EXAM_SEC; i++) {
    const r = C.conteoExamRound(seed, i, t, EXAM_SEC, prev);
    checkRound(r);
    assert.equal(r.level, C.conteoExamLevel(t, EXAM_SEC));
    if (prev && prev.level === r.level) assert.notEqual(r.count, prev.count);
    levels.push(r.level);
    t += 0.4 + rng() * r.params.answerSec; // sin pausas entre rondas
    prev = r;
  }
  assert.equal(levels[0], 1, "el examen empieza en nivel 1");
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i] >= levels[i - 1], "nunca baja");
}
// Cada nivel recorre todo su rango (la cantidad exacta varía).
seenCounts.forEach((s, i) => {
  const [mn, mx] = RANGES[i];
  for (let n = mn; n <= mx; n++) assert.ok(s.has(n), `nivel ${i + 1} nunca genera ${n}`);
});
// La posición de la respuesta entre las cápsulas está repartida (no siempre al centro).
answerPos.forEach((n) => assert.ok(n > 1000, `posición poco usada ${answerPos}`));

// 2) Progresión del examen por tiempo: 1→5 y reto final al cierre.
assert.equal(C.conteoExamLevel(0, EXAM_SEC), 1);
assert.equal(C.conteoExamLevel(EXAM_SEC * 0.5, EXAM_SEC), 4);
assert.equal(C.conteoExamLevel(EXAM_SEC - 1, EXAM_SEC), 6);
assert.equal(C.conteoExamLevel(EXAM_SEC + 30, EXAM_SEC), 6);
assert.deepEqual(
  [...new Set(Array.from({ length: 150 }, (_, s) => C.conteoExamLevel(s, EXAM_SEC)))],
  [1, 2, 3, 4, 5, 6],
);
// Misma seed + índice + instante = misma ronda (determinismo); otra seed cambia.
assert.deepEqual(C.conteoExamRound(42, 3, 50, EXAM_SEC), C.conteoExamRound(42, 3, 50, EXAM_SEC));
assert.deepEqual(C.conteoSession(42, 3, 10), C.conteoSession(42, 3, 10));
assert.notDeepEqual(C.conteoSession(42, 3, 10), C.conteoSession(43, 3, 10));

// 3) La dificultad no depende sólo de la cantidad.
const P = C.CONTEO_LEVELS;
const perDot = (p) => p.answerSec / ((p.minDots + p.maxDots) / 2);
for (let i = 1; i < 6; i++) {
  assert.ok(P[i].speed > P[i - 1].speed, "velocidad creciente");
  assert.ok(P[i].turnRate > P[i - 1].turnRate, "más cambios de dirección");
  assert.ok(P[i].crossBias >= P[i - 1].crossBias, "más cruces");
  assert.ok(P[i].minDots > P[i - 1].minDots && P[i].maxDots > P[i - 1].maxDots, "más puntos");
  assert.ok(perDot(P[i]) < perDot(P[i - 1]), "menos tiempo por punto");
}
for (const p of P) {
  assert.ok(p.fastSec > 0 && p.fastSec < p.answerSec, "tiempo rápido dentro de la ventana");
  assert.ok(p.answerSec <= 8, "ventana corta: se califica por rapidez");
}
assert.equal(P[5].maxDots, 19);
assert.ok(perDot(P[0]) > 1 && perDot(P[5]) < 0.5, "≈1.2 s/punto en nivel 1, <0.5 s en el reto");
// Práctica de 10 rondas al límite de la ventana, con la pausa máxima de 0.4 s entre rondas.
for (let lv = 1; lv <= 5; lv++) {
  const worst = C.conteoSession(9, lv, 10).reduce((a, r) => a + r.params.answerSec + 0.4, 0);
  assert.ok(worst <= 90, `práctica nivel ${lv}: ${worst} s`);
}
// Examen continuo de 150 s: aun respondiendo siempre al límite se ven ≥18 rondas y todas las fases.
{
  let t = 0;
  let n = 0;
  const seen = new Set();
  while (t < EXAM_SEC) {
    const r = C.conteoExamRound(9, n, t, EXAM_SEC);
    seen.add(r.level);
    t += r.params.answerSec;
    n++;
  }
  assert.ok(n >= 18, `rondas al límite ${n}`);
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4, 5, 6]);
}

// 4) Puntuación por rapidez.
const p3 = P[2];
assert.equal(C.CONTEO_MIN_CREDIT, 0.4);
assert.equal(C.conteoCredit(false, 1, p3), 0, "error = 0");
assert.equal(C.conteoCredit(true, null, p3), 0, "omisión = 0");
assert.equal(C.conteoCredit(false, null, p3), 0);
assert.equal(C.conteoCredit(true, 0.5, p3), 1, "rápido = crédito completo");
assert.equal(C.conteoCredit(true, p3.fastSec, p3), 1);
assert.ok(Math.abs(C.conteoCredit(true, p3.answerSec, p3) - 0.4) < 1e-9, "40 % al final");
assert.ok(Math.abs(C.conteoCredit(true, p3.answerSec + 5, p3) - 0.4) < 1e-9, "nunca menos de 40 %");
const mid = (p3.fastSec + p3.answerSec) / 2;
assert.ok(Math.abs(C.conteoCredit(true, mid, p3) - 0.7) < 1e-9, "decae linealmente");
// Monótona no creciente con el tiempo, siempre en [0.4, 1] para aciertos.
for (const p of P) {
  let prevC = 1;
  for (let k = 0; k <= 100; k++) {
    const c = C.conteoCredit(true, (p.answerSec * k) / 100, p);
    assert.ok(c <= prevC + 1e-12 && c >= 0.4 - 1e-12 && c <= 1);
    prevC = c;
  }
}
// Tutorial sin ventana: crédito completo.
assert.equal(C.conteoCredit(true, 30, C.CONTEO_TUTORIAL[0].params), 1);
// Score 0-100.
assert.equal(C.conteoScore([], 0), 0);
assert.equal(C.conteoScore([1, 1, 1, 1], 4), 100);
assert.equal(C.conteoScore([0, 0, 0], 3), 0);
assert.equal(C.conteoScore([1, 0.4, 0, 0.7, 0.9], 5), 60);
assert.equal(C.conteoScore([1, 1], 4), 50, "rondas no respondidas cuentan en el total");
assert.equal(C.conteoScore([2, -1], 2), 50, "créditos fuera de rango se acotan");

// 5) La física mantiene los puntos dentro del círculo y conserva su rapidez.
for (let seed = 1; seed <= 60; seed++) {
  for (let lv = 1; lv <= 6; lv++) {
    const r = C.conteoRound(seed, 0, lv);
    const dots = r.dots.map((d) => ({ ...d }));
    const speeds = dots.map((d) => Math.hypot(d.vx, d.vy));
    const rng = mulberry32(r.simSeed);
    const lim = 1 - r.params.dotR;
    let bounces = 0;
    for (let k = 0; k < 120 * 8; k++) {
      bounces += C.stepDots(dots, 1 / 120, r.params, rng);
      for (const d of dots)
        assert.ok(Math.hypot(d.x, d.y) <= lim + 1e-9, "punto fuera del círculo");
    }
    dots.forEach((d, i) =>
      assert.ok(Math.abs(Math.hypot(d.vx, d.vy) - speeds[i]) < 1e-9, "rapidez alterada"),
    );
    if (lv >= 3) assert.ok(bounces > 0, "sin rebotes");
  }
}
// Pasos grandes (frame perdido) tampoco sacan puntos del círculo.
{
  const r = C.conteoRound(3, 0, 6);
  const dots = r.dots.map((d) => ({ ...d }));
  const rng = mulberry32(1);
  for (let k = 0; k < 500; k++) {
    C.stepDots(dots, 0.25, r.params, rng);
    for (const d of dots) assert.ok(Math.hypot(d.x, d.y) <= 1 - r.params.dotR + 1e-9);
  }
}
// Física determinista con la misma semilla.
{
  const r = C.conteoRound(8, 2, 4);
  const run = () => {
    const ds = r.dots.map((d) => ({ ...d }));
    const rng = mulberry32(r.simSeed);
    for (let k = 0; k < 600; k++) C.stepDots(ds, 1 / 120, r.params, rng);
    return ds;
  };
  assert.deepEqual(run(), run());
}

// 6) Tutorial escrito a mano y coherente.
assert.equal(C.CONTEO_TUTORIAL.length, 3);
for (const r of C.CONTEO_TUTORIAL) {
  assert.equal(r.dots.length, r.count);
  assert.equal(r.options[r.answerIndex], r.count);
  assert.equal(new Set(r.options).size, 5);
  assert.ok(Math.max(...r.options) - Math.min(...r.options) === 4);
  assert.equal(r.params.answerSec, null);
  for (const d of r.dots) assert.ok(Math.hypot(d.x, d.y) <= 1 - r.params.dotR);
}
assert.equal(C.conteoLevelLabel(6), "Reto final");
assert.equal(C.conteoLevelLabel(3), "Nivel 3");

console.log("aon-conteo: OK");
