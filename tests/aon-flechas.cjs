// AON · Dirección con flechas — lógica pura del viaje continuo (spec 5.5).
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

// 4) Viaje continuo: la orientación real acumula cada flecha (contra el simulador).
const LV = F.FLECHAS_LEVELS;
const stats = { arrows: 0, byArrow: { up: 0, right: 0, left: 0, down: 0 }, eligibleDown: 0 };
function checkTrip(trip, mode, lv, n) {
  const st = trip.steps;
  ok(st.length === n, `viaje de ${n} pasos`);
  ok(ORDER.includes(trip.initial), "orientación inicial inválida");
  // Paso 0: sin flecha, la respuesta es la orientación inicial (el avión se ve).
  ok(st[0].arrow === null && st[0].heading === trip.initial && st[0].index === 0, "paso 0");
  // Sólo el paso 0 carece de flecha: el avión no vuelve a mostrarse.
  ok(
    st.slice(1).every((s) => s.arrow !== null),
    "una flecha por paso tras el 0",
  );
  const arrows = st.slice(1).map((s) => s.arrow);
  const b = brute(trip.initial, arrows);
  st.slice(1).forEach((s, i) => {
    ok(s.index === i + 1, "índice");
    ok(s.heading === b.steps[i], `rumbo acumulado ≠ simulador en paso ${i + 1}`);
    ok(
      s.heading === F.applyArrow(st[i].heading, s.arrow),
      "cada paso aplica su flecha al anterior",
    );
    const p = LV[s.level - 1];
    ok(p.allowed.includes(s.arrow), `flecha ${s.arrow} no permitida en nivel ${s.level}`);
    ok(F.isAcceptableNext(p, arrows.slice(0, i), s.arrow), `secuencia trivial en paso ${i + 1}`);
    if (s.level === 1) ok(s.arrow === "right" || s.arrow === "left", "nivel 1: sólo ← →");
    if (s.level <= 2) ok(s.arrow !== "down", "↓ antes del nivel 3");
    stats.arrows++;
    stats.byArrow[s.arrow]++;
    if (p.allowed.includes("down")) stats.eligibleDown++;
  });
  ok(F.finalHeading(trip.initial, arrows) === st[st.length - 1].heading, "rumbo final");
  // Reglas anti-trivialidad sobre todo el viaje.
  for (let i = 2; i < arrows.length; i++)
    ok(!(arrows[i] === arrows[i - 1] && arrows[i] === arrows[i - 2]), "tres flechas iguales");
  for (let i = 1; i < arrows.length; i++) {
    ok(!(arrows[i] === "up" && arrows[i - 1] === "up"), "↑↑");
    ok(!(arrows[i] === "down" && arrows[i - 1] === "down"), "↓↓");
  }
  // Niveles: fijo en Práctica; en Examen recorre 1→5→reto sobre el MISMO viaje.
  if (mode === "practice")
    ok(
      st.every((s) => s.level === lv),
      "nivel de práctica fijo",
    );
  else {
    ok(st[0].level === 1 && st[n - 1].level === 6, "progresión exam 1→6");
    ok(
      st.every((s, i) => i === 0 || s.level >= st[i - 1].level),
      "progresión monótona",
    );
    ok(new Set(st.map((s) => s.level)).size === 6, "todas las fases en un viaje");
  }
}
const initials = new Set();
const EXAM_STEPS = 45;
for (let seed = 1; seed <= 2500; seed++) {
  const exam = F.flechasTrip(seed, "exam", 1, EXAM_STEPS);
  checkTrip(exam, "exam", 0, EXAM_STEPS);
  initials.add(exam.initial);
  const lv = ((seed - 1) % 5) + 1;
  checkTrip(F.flechasTrip(seed, "practice", lv, 20), "practice", lv, 20);
}
assert.equal(initials.size, 4, "la orientación inicial varía");
// Determinismo.
assert.deepEqual(F.flechasTrip(77, "exam", 1, 45), F.flechasTrip(77, "exam", 1, 45));
assert.notDeepEqual(F.flechasTrip(77, "exam", 1, 45), F.flechasTrip(78, "exam", 1, 45));
// Mezcla: los giros dominan, ↑ y ↓ aparecen pero menos.
const share = (a) => stats.byArrow[a] / stats.arrows;
ok(share("right") > 0.25 && share("left") > 0.25, "giros ← → dominantes");
ok(share("up") > 0.03 && share("up") < 0.2, `↑ ${share("up")}`);
ok(
  stats.byArrow.down / stats.eligibleDown > 0.08 && stats.byArrow.down / stats.eligibleDown < 0.3,
  "↓ salpicado",
);
// Viaje mínimo: sólo el paso 0.
{
  const t = F.flechasTrip(5, "practice", 3, 1);
  assert.equal(t.steps.length, 1);
  assert.equal(t.steps[0].arrow, null);
}

// 5) Calificación contra el rumbo REAL, aunque el usuario se equivoque.
{
  const trip = F.flechasTrip(123, "practice", 4, 20);
  const truth = trip.steps.map((s) => s.heading);
  // Todo correcto.
  let g = F.gradeTrip(trip, truth);
  assert.equal(g.correct, 20);
  assert.equal(g.incorrect + g.omitted, 0);
  // Un error en el paso 3: el paso 4 sigue calificándose contra el rumbo real
  // (si el usuario sigue desde el rumbo REAL acierta; si arrastra su error, falla).
  const wrong3 = ORDER.find((h) => h !== truth[3]);
  const resync = truth.slice();
  resync[3] = wrong3;
  g = F.gradeTrip(trip, resync);
  assert.equal(g.correct, 19);
  assert.equal(g.incorrect, 1);
  assert.deepEqual(
    g.ok.map((x, i) => x || i),
    truth.map((_, i) => (i === 3 ? 3 : true)),
  );
  // Usuario que arrastra su error: aplica las flechas siguientes a SU rumbo equivocado.
  const drift = truth.slice(0, 3);
  let mine = wrong3;
  drift.push(mine);
  for (let i = 4; i < trip.steps.length; i++) {
    mine = F.applyArrow(mine, trip.steps[i].arrow);
    drift.push(mine);
  }
  g = F.gradeTrip(trip, drift);
  assert.equal(g.correct, 3, "tras desincronizarse todos los pasos son incorrectos");
  ok(
    g.ok.slice(3).every((x) => !x),
    "deriva: incorrecto contra el rumbo real",
  );
  // Omisiones (null) y respuestas que faltan cuentan como omitidas.
  g = F.gradeTrip(trip, [truth[0], null, truth[2]]);
  assert.equal(g.correct, 2);
  assert.equal(g.incorrect, 0);
  assert.equal(g.omitted, 18);
  // Exhaustivo en viajes cortos: para TODA combinación de respuestas, cada paso es
  // correcto si y sólo si coincide con el rumbo real (independiente del resto).
  const short = F.flechasTrip(9, "practice", 5, 4);
  const opts = [null, ...ORDER];
  let combos = 0;
  for (const a0 of opts)
    for (const a1 of opts)
      for (const a2 of opts)
        for (const a3 of opts) {
          const ans = [a0, a1, a2, a3];
          const r = F.gradeTrip(short, ans);
          ans.forEach((x, i) => assert.equal(r.ok[i], x === short.steps[i].heading));
          assert.equal(r.correct + r.incorrect + r.omitted, 4);
          assert.equal(r.omitted, ans.filter((x) => x === null).length);
          combos++;
        }
  checks += combos;
}
assert.equal(F.longestStreak([true, true, false, true, true, true, false]), 3);
assert.equal(F.longestStreak([]), 0);
assert.equal(F.longestStreak([false, false]), 0);

// 6) Parámetros por nivel.
assert.deepEqual([...LV[0].allowed].sort(), ["left", "right"]);
assert.deepEqual([...LV[1].allowed].sort(), ["left", "right", "up"]);
for (let i = 2; i < 6; i++)
  assert.deepEqual([...LV[i].allowed].sort(), ["down", "left", "right", "up"]);
assert.equal(LV[0].arrowSec, null, "nivel 1: flecha visible hasta responder");
assert.equal(LV[1].arrowSec, null);
for (let i = 2; i < 6; i++) {
  assert.ok(LV[i].arrowSec > 0, `nivel ${i + 1}: la flecha se apaga`);
  assert.ok(LV[i].arrowSec < LV[i].answerSec, "se apaga antes de cerrar la ventana");
  if (i > 2) assert.ok(LV[i].arrowSec < LV[i - 1].arrowSec, "flecha visible menos tiempo");
}
for (let i = 0; i < 6; i++) {
  assert.ok(LV[i].answerSec > 0, "ventana definida en todos los niveles");
  if (i > 0) assert.ok(LV[i].answerSec < LV[i - 1].answerSec, "ventana cada vez menor");
}
assert.equal(F.FLECHAS_TUTORIAL_PARAMS.answerSec, null, "tutorial sin límite");
assert.equal(F.FLECHAS_TUTORIAL_PARAMS.arrowSec, null, "tutorial con la flecha visible");
assert.equal(F.flechasParams(9), LV[5]);
assert.equal(F.flechasParams(0), LV[0]);
// Examen de 45 pasos cabe en 240 s aun respondiendo siempre al límite (+ pausa entre pasos).
const worst = F.flechasTrip(5, "exam", 1, EXAM_STEPS).steps.reduce(
  (acc, s) => acc + LV[s.level - 1].answerSec + F.FLECHAS_GAP_SEC,
  0,
);
assert.ok(worst < 240, `exam estimado ${worst.toFixed(1)} s`);

// 7) Tutorial: un viaje fijo (ejemplo de la spec, con las cuatro flechas).
const T = F.FLECHAS_TUTORIAL;
const ex = F.FLECHAS_SPEC_EXAMPLES[3];
assert.equal(T.initial, ex.initial);
assert.equal(T.steps[0].arrow, null);
assert.deepEqual(
  T.steps.slice(1).map((s) => s.arrow),
  ex.arrows,
);
assert.deepEqual(
  T.steps.slice(1).map((s) => s.heading),
  brute(ex.initial, ex.arrows).steps,
);
assert.equal(T.steps[T.steps.length - 1].heading, ex.answer);
assert.deepEqual(
  T.steps.map((s) => F.HEADING_LABEL[s.heading]),
  ["DERECHA", "ARRIBA", "IZQUIERDA", "DERECHA", "ABAJO", "DERECHA"],
);
assert.equal(new Set(T.steps.slice(1).map((s) => s.arrow)).size, 3, "← ↓ → en el tutorial");

// 8) Etiquetas del reporte.
assert.equal(F.flechasLevelLabel(6), "Reto final");
assert.equal(F.flechasLevelLabel(2), "Nivel 2");
assert.equal(F.stepKindLabel(null), "Orientación inicial (avión visible)");
assert.equal(F.stepKindLabel("down"), "↓ media vuelta");

console.log(
  `aon-flechas: OK (${checks} comprobaciones, ${exhaustive} secuencias exhaustivas, ${stats.arrows} pasos generados)`,
);
