// AON · Dirección con flechas — validación de la lógica pura (spec 5.5).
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

const F = load(path.join(repo, "src/modules/aon/flechas.ts"));

/** Simulador independiente por fuerza bruta: rota paso a paso con una tabla de vecinos. */
const ORDER = [0, 90, 180, 270]; // sentido horario
function brute(initial, arrows) {
  let i = ORDER.indexOf(initial);
  const steps = [];
  for (const a of arrows) {
    if (a === "right") i = (i + 1) % 4;
    else if (a === "left") i = (i + 3) % 4;
    else if (a === "down") i = (i + 2) % 4;
    else if (a !== "up") throw new Error("flecha desconocida " + a);
    steps.push(ORDER[i]);
  }
  return { final: ORDER[i], steps };
}

let checks = 0;
const ok = (c, m) => {
  assert.ok(c, m);
  checks++;
};

// 1) Ejemplos literales de la especificación.
const U = 0,
  R = 90,
  D = 180,
  L = 270;
const spec = [
  [U, ["right", "right"], D],
  [D, ["left", "up", "right"], D],
  [L, ["right", "down", "left"], R],
  [R, ["left", "left", "down", "right", "left"], R],
];
for (const [ini, arr, exp] of spec) {
  assert.equal(F.finalHeading(ini, arr), exp, `spec ${ini} ${arr.join(",")}`);
  assert.equal(brute(ini, arr).final, exp);
  checks += 2;
}
// Paso a paso del ejemplo principal: ARRIBA + → → = DERECHA, luego ABAJO.
assert.deepEqual(F.stepHeadings(U, ["right", "right"]), [R, D]);
assert.equal(F.HEADING_LABEL[F.finalHeading(U, ["right", "right"])], "ABAJO");
assert.equal(F.HEADING_LABEL[F.stepHeadings(U, ["right", "right"])[0]], "DERECHA");
// El avión mirando ABAJO que recibe → queda mirando a la IZQUIERDA de la pantalla.
assert.equal(F.finalHeading(D, ["right"]), L);
checks += 4;
// Los ejemplos del tutorial son exactamente los de la spec.
assert.equal(F.FLECHAS_TUTORIAL.length, 4);
F.FLECHAS_TUTORIAL.forEach((it, i) => {
  assert.equal(it.initial, spec[i][0]);
  assert.deepEqual(it.arrows, spec[i][1]);
  assert.equal(it.answer, spec[i][2]);
  assert.equal(F.finalHeading(it.initial, it.arrows), it.answer);
  checks += 4;
});
assert.deepEqual(
  F.FLECHAS_SPEC_EXAMPLES.map((e) => F.finalHeading(e.initial, e.arrows)),
  F.FLECHAS_SPEC_EXAMPLES.map((e) => e.answer),
);

// 2) Normalización de negativos y valores grandes.
assert.equal(F.normalizeDeg(-90), 270);
assert.equal(F.normalizeDeg(-180), 180);
assert.equal(F.normalizeDeg(-270), 90);
assert.equal(F.normalizeDeg(-360), 0);
assert.equal(F.normalizeDeg(-450), 270);
assert.equal(F.normalizeDeg(720), 0);
assert.equal(F.normalizeDeg(810), 90);
assert.equal(Object.is(F.normalizeDeg(-0), -0), false);
assert.equal(F.finalHeading(U, ["left"]), L);
assert.equal(F.finalHeading(U, ["left", "left", "left"]), R);
assert.equal(F.finalHeading(U, ["left", "left", "left", "left", "left"]), L);
assert.equal(F.finalHeading(R, ["left", "left"]), L);
assert.equal(F.finalHeading(U, ["down", "down"]), U);
assert.equal(F.finalHeading(L, ["right"]), U);
checks += 14;

// 3) Exhaustivo: todas las secuencias de longitud 0..6 desde las 4 orientaciones.
const arrows4 = ["up", "right", "left", "down"];
function* seqs(n) {
  if (n === 0) {
    yield [];
    return;
  }
  for (const s of seqs(n - 1)) for (const a of arrows4) yield [...s, a];
}
let exhaustive = 0;
for (let n = 0; n <= 6; n++) {
  for (const s of seqs(n)) {
    for (const ini of ORDER) {
      const b = brute(ini, s);
      assert.equal(F.finalHeading(ini, s), b.final);
      assert.deepEqual(F.stepHeadings(ini, s), b.steps);
      exhaustive++;
    }
  }
}
checks += exhaustive;

// 4) Sesiones aleatorias contra el simulador, para miles de seeds.
const LV = F.FLECHAS_LEVELS;
const lenRange = [
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 6],
  [6, 8],
  [7, 9],
];
const stats = { items: 0, withDown: 0, downEligible: 0, sameAsInitial: 0 };
function checkItem(it, prev, prev2) {
  const p = LV[it.level - 1];
  const b = brute(it.initial, it.arrows);
  ok(it.answer === b.final, `respuesta ≠ simulador (${it.initial} ${it.arrows})`);
  ok(F.finalHeading(it.initial, it.arrows) === b.final, "finalHeading ≠ simulador");
  const [mn, mx] = lenRange[it.level - 1];
  ok(
    it.arrows.length >= mn && it.arrows.length <= mx,
    `longitud fuera de rango nivel ${it.level}: ${it.arrows.length}`,
  );
  ok(
    it.arrows.every((a) => p.allowed.includes(a)),
    `flecha no permitida en nivel ${it.level}`,
  );
  if (it.level <= 2) ok(!it.arrows.includes("down"), "↓ en niveles 1-2");
  if (it.level === 1) ok(it.initial === 0, "nivel 1 debe iniciar ARRIBA");
  ok(ORDER.includes(it.initial), "orientación inicial inválida");
  ok(F.isAcceptableSequence(p, it.arrows), `secuencia trivial: ${it.arrows}`);
  ok(!it.arrows.every((a) => a === "up"), "todo ↑");
  ok(F.turnCount(it.arrows) >= 2, "menos de 2 giros");
  if (prev)
    ok(
      !(prev.initial === it.initial && prev.arrows.join() === it.arrows.join()),
      "secuencia repetida",
    );
  if (prev && prev2)
    ok(
      !(prev.answer === it.answer && prev2.answer === it.answer),
      "misma respuesta 3 veces seguidas",
    );
  stats.items++;
  if (p.maxDown > 0) {
    stats.downEligible++;
    if (it.arrows.includes("down")) stats.withDown++;
  }
  if (it.answer === it.initial) stats.sameAsInitial++;
}
const initialsL2 = new Set();
for (let seed = 1; seed <= 2500; seed++) {
  const exam = F.flechasSession(seed, "exam", 1, 18);
  assert.equal(exam.length, 18);
  exam.forEach((it, i) => {
    ok(it.index === i, "índice");
    checkItem(it, exam[i - 1], exam[i - 2]);
  });
  // Progresión de Exam: no decreciente, empieza en 1 y termina en el reto final.
  ok(exam[0].level === 1 && exam[17].level === 6, "progresión exam 1→6");
  ok(
    exam.every((it, i) => i === 0 || it.level >= exam[i - 1].level),
    "progresión monótona",
  );
  const lv = ((seed - 1) % 5) + 1;
  const pr = F.flechasSession(seed, "practice", lv, 8);
  pr.forEach((it, i) => {
    ok(it.level === lv, "nivel de práctica fijo");
    checkItem(it, pr[i - 1], pr[i - 2]);
    if (lv === 2) initialsL2.add(it.initial);
  });
}
// Determinismo.
assert.deepEqual(F.flechasSession(77, "exam", 1, 18), F.flechasSession(77, "exam", 1, 18));
assert.notDeepEqual(F.flechasSession(77, "exam", 1, 18), F.flechasSession(78, "exam", 1, 18));
// Variedad: el nivel 2+ usa las cuatro orientaciones iniciales.
assert.equal(initialsL2.size, 4);
// Medias vueltas presentes en una parte sustancial (≈65 %) de las secuencias con ↓ permitido.
const downRate = stats.withDown / stats.downEligible;
ok(downRate > 0.5 && downRate < 0.8, `tasa de ↓ ${downRate}`);
// La respuesta rara vez coincide con la orientación inicial (no se anula «siempre»).
const sameRate = stats.sameAsInitial / stats.items;
ok(sameRate < 0.2, `respuestas = inicial ${sameRate}`);

// 5) Parámetros de presentación.
assert.equal(LV[0].fixedInitial, 0);
for (let i = 1; i < 6; i++) assert.equal(LV[i].fixedInitial, null);
assert.deepEqual([...LV[0].allowed].sort(), ["left", "right", "up"]);
assert.deepEqual([...LV[1].allowed].sort(), ["left", "right", "up"]);
for (let i = 2; i < 6; i++)
  assert.deepEqual([...LV[i].allowed].sort(), ["down", "left", "right", "up"]);
for (let i = 0; i < 3; i++) assert.equal(LV[i].presentation, "all");
for (let i = 3; i < 6; i++) assert.equal(LV[i].presentation, "sequential");
assert.ok(Math.abs(LV[3].showSec + LV[3].gapSec - 1) < 1e-9, "nivel 4 ≈1 s por flecha");
assert.ok(Math.abs(LV[4].showSec + LV[4].gapSec - 0.75) < 1e-9, "nivel 5 ≈0.75 s por flecha");
assert.ok(LV[5].showSec + LV[5].gapSec < 0.75, "reto final más rápido");
assert.ok(
  LV[4].answerSec !== null && LV[5].answerSec < LV[4].answerSec,
  "respuesta limitada y menor en reto",
);
assert.equal(LV[5].maxLen, 9);
// Exam de 18 reactivos cabe en 240 s aun con respuestas al límite en niveles 5-6.
const exam = F.flechasSession(5, "exam", 1, 18);
const worst = exam.reduce((acc, it) => {
  const p = LV[it.level - 1];
  const show =
    p.presentation === "sequential" ? p.introSec + it.arrows.length * (p.showSec + p.gapSec) : 0;
  return acc + show + (p.answerSec ?? 6) + 0.4;
}, 0);
assert.ok(worst < 240, `exam estimado ${worst.toFixed(1)} s`);

// 6) Cubetas del reporte.
assert.equal(F.lengthBucket(2), "2-3 flechas");
assert.equal(F.lengthBucket(5), "4-5 flechas");
assert.equal(F.lengthBucket(9), "6+ flechas");
assert.equal(F.turnsBucket(2), "1-2 giros");
assert.equal(F.turnsBucket(4), "3-4 giros");
assert.equal(F.turnsBucket(7), "5+ giros");
assert.equal(F.cancelPairs(["right", "left", "down", "down"]), 2);
assert.equal(F.flechasLevelLabel(6), "Reto final");

console.log(
  `aon-flechas: OK (${checks} comprobaciones, ${exhaustive} secuencias exhaustivas, ${stats.items} reactivos generados)`,
);
