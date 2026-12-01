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
  [6, 9],
  [10, 12],
  [13, 16],
  [17, 20],
  [19, 22],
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
  const lim = 1 - r.params.dotR;
  for (const d of r.dots) {
    assert.ok(Math.hypot(d.x, d.y) <= lim, "punto inicial fuera del círculo");
    assert.ok(Math.hypot(d.vx, d.vy) > 0, "punto sin velocidad");
  }
}

// 1) Rangos, opciones y posiciones por nivel en muchas seeds.
const seenCounts = RANGES.map(() => new Set());
const answerPos = [0, 0, 0, 0, 0];
for (let seed = 1; seed <= 1500; seed++) {
  for (let lv = 1; lv <= 6; lv++) {
    const r = C.conteoRound(seed, seed % 7, lv);
    checkRound(r);
    seenCounts[lv - 1].add(r.count);
    answerPos[r.answerIndex]++;
  }
  const lv = ((seed - 1) % 5) + 1;
  const pr = C.conteoSession(seed, "practice", lv, 6);
  pr.forEach((r, i) => {
    assert.equal(r.level, lv);
    checkRound(r);
    if (i > 0) assert.notEqual(r.count, pr[i - 1].count, "la cantidad debe variar entre rondas");
  });
  const ex = C.conteoSession(seed, "exam", 1, 10);
  assert.deepEqual(
    ex.map((r) => r.level),
    [1, 2, 2, 3, 3, 4, 4, 5, 6, 6],
  );
  ex.forEach(checkRound);
}
// Cada nivel recorre todo su rango (la cantidad exacta varía).
seenCounts.forEach((s, i) => {
  const [mn, mx] = RANGES[i];
  for (let n = mn; n <= mx; n++) assert.ok(s.has(n), `nivel ${i + 1} nunca genera ${n}`);
});
// La posición de la respuesta entre las cápsulas está repartida (no siempre al centro).
answerPos.forEach((n) => assert.ok(n > 1000, `posición poco usada ${answerPos}`));

// 2) Determinismo por seed.
assert.deepEqual(C.conteoSession(42, "exam", 1, 10), C.conteoSession(42, "exam", 1, 10));
assert.notDeepEqual(C.conteoSession(42, "exam", 1, 10), C.conteoSession(43, "exam", 1, 10));

// 3) La dificultad no depende sólo de la cantidad.
const P = C.CONTEO_LEVELS;
for (let i = 1; i < 6; i++) {
  assert.ok(P[i].speed > P[i - 1].speed, "velocidad creciente");
  assert.ok(P[i].turnRate > P[i - 1].turnRate, "más cambios de dirección");
  assert.ok(P[i].crossBias >= P[i - 1].crossBias, "más cruces");
  assert.ok(P[i].observeSec < P[i - 1].observeSec, "menos observación");
  assert.ok(P[i].answerSec < P[i - 1].answerSec, "menos tiempo de respuesta");
}
assert.equal(P[5].maxDots, 22);
// 10 rondas de examen caben en 150 s aun respondiendo al límite.
const exam = C.conteoSession(9, "exam", 1, 10);
const worst = exam.reduce((a, r) => a + r.params.observeSec + r.params.answerSec + 1, 0);
assert.ok(worst < 150, `exam estimado ${worst} s`);

// 4) La física mantiene los puntos dentro del círculo y conserva su rapidez.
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

// 5) Tutorial escrito a mano y coherente.
assert.equal(C.CONTEO_TUTORIAL.length, 2);
for (const r of C.CONTEO_TUTORIAL) {
  assert.equal(r.dots.length, r.count);
  assert.equal(r.options[r.answerIndex], r.count);
  assert.equal(new Set(r.options).size, 5);
  assert.equal(r.params.answerSec, null);
  for (const d of r.dots) assert.ok(Math.hypot(d.x, d.y) <= 1 - r.params.dotR);
}
assert.equal(C.conteoLevelLabel(6), "Reto final");
assert.equal(C.conteoLevelLabel(3), "Nivel 3");

console.log("aon-conteo: OK");
