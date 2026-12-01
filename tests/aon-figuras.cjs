// AON · Coincidencia de figuras — generador de estímulos (spec 5.4).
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

const G = load(path.join(repo, "src/modules/aon/figuras.ts"));
const { mulberry32 } = load(path.join(repo, "src/modules/compass/rng.ts"));

// 1) Intervalos por nivel (tabla de la spec + reto final).
assert.deepEqual([1, 2, 3, 4, 5, 6].map(G.figurasInterval), [1.5, 1.3, 1.1, 0.9, 0.8, 0.7]);

// 2) Geometría de la igualdad.
const F = (shape, rot = 0, mirror = false) => ({ shape, rot, mirror });
assert.ok(G.sameOutline(F("square"), F("square", 90)), "cuadrado girado 90° es idéntico");
assert.ok(!G.visiblyDifferent(F("square"), F("square", 90)));
assert.ok(G.visiblyDifferent(F("square"), F("square", 45)), "cuadrado vs rombo");
assert.ok(!G.visiblyDifferent(F("circle"), F("circle", 45)), "círculo girado no es diferencia");
assert.ok(
  !G.visiblyDifferent(F("star5"), F("star5", 90)),
  "estrella girada 18° aparentes: no válida",
);
assert.ok(G.visiblyDifferent(F("arrow"), F("arrow", 90)));
assert.ok(G.visiblyDifferent(F("lshape"), F("lshape", 0, true)), "L vs espejo");
assert.ok(
  !G.visiblyDifferent(F("chevron"), F("chevron", 0, true)),
  "chevrón simétrico: espejo idéntico",
);
assert.ok(!G.visiblyDifferent(F("cross"), F("cross", 0, true)));
assert.ok(G.sameOutline(F("zshape"), F("zshape", 180)), "Z tiene simetría de 180°");
assert.ok(G.visiblyDifferent(F("star5"), F("star6")));
assert.ok(G.visiblyDifferent(F("notchA"), F("notchB")));
// Todas las figuras caben en el panel con cualquier rotación (radio ≤ 42).
for (const id of Object.keys(G.SHAPES)) {
  for (const [x, y] of G.SHAPES[id]) assert.ok(Math.hypot(x, y) <= 42.5, `${id} excede el panel`);
  // La simetría declarada es correcta: girar 360/n deja el contorno igual y girar menos no.
  const n = G.SYMMETRY[id];
  if (n > 1) assert.ok(G.sameOutline(F(id), F(id, 360 / n)), `${id} simetría ${n}`);
  if (n >= 1)
    for (const r of [45, 90, 135, 180]) {
      if ((r * n) % 360 !== 0)
        assert.ok(!G.sameOutline(F(id), F(id, r)), `${id} no debería coincidir girado ${r}°`);
    }
}
// Las figuras quirales usadas para espejo realmente cambian con el espejo en toda rotación.
for (const id of [
  "lshape",
  "lshort",
  "flag",
  "pennant",
  "trap",
  "bolt",
  "zshape",
  "notchA",
  "notchB",
]) {
  for (let r = 0; r < 360; r += 45)
    assert.ok(!G.sameOutline(F(id), F(id, r, true)), `${id} espejo ≡ rotación ${r}`);
}

// 3) Cronogramas: determinismo, tasa de coincidencias, rachas y pares válidos.
function checkSchedule(sched, sessionSec) {
  let run = 0;
  let nrun = 0;
  sched.forEach((s, i) => {
    assert.equal(s.index, i);
    assert.ok(s.startSec + s.durSec <= sessionSec + 1e-6, "estímulo fuera de la sesión");
    if (i > 0) {
      const p = sched[i - 1];
      assert.ok(Math.abs(p.startSec + p.durSec - s.startSec) < 1e-6, "huecos entre estímulos");
      assert.ok(G.visiblyDifferent(p.left, s.left), "la figura izquierda no cambió");
    }
    assert.ok(Math.abs(s.durSec - G.figurasInterval(s.level)) < 1e-9, "intervalo ≠ tabla");
    if (s.match) {
      assert.equal(s.kind, "match");
      assert.deepEqual(s.left, s.right, "coincidencia no idéntica");
      assert.ok(G.sameOutline(s.left, s.right));
      run++;
      nrun = 0;
    } else {
      assert.notEqual(s.kind, "match");
      assert.ok(
        G.visiblyDifferent(s.left, s.right),
        `no-coincidencia invisible ${JSON.stringify(s)}`,
      );
      assert.ok(
        s.left.shape !== s.right.shape ||
          s.left.rot !== s.right.rot ||
          s.left.mirror !== s.right.mirror,
        "difieren en forma u orientación",
      );
      run = 0;
      nrun++;
    }
    assert.ok(run <= G.MAX_MATCH_RUN, "más de 3 coincidencias seguidas");
    assert.ok(nrun <= G.MAX_NONMATCH_RUN, "racha larga sin coincidencias");
    // Nivel 1: sólo diferencias de forma, sin rotaciones.
    if (s.level === 1) {
      assert.equal(s.left.rot, 0);
      assert.equal(s.right.rot, 0);
      if (!s.match) assert.equal(s.kind, "shape");
    }
    if (s.level >= 5 && !s.match)
      assert.ok(["mirror", "twin", "rotation"].includes(s.kind), "nivel sutil");
  });
  assert.equal(sched[0].match, false, "el primer estímulo no es coincidencia");
}
const kindsByLevel = {};
let totalStim = 0;
let totalMatch = 0;
for (let seed = 1; seed <= 400; seed++) {
  const lv = ((seed - 1) % 5) + 1;
  const pr = G.buildFigurasSchedule(seed, "practice", lv, 50);
  checkSchedule(pr, 50);
  assert.ok(pr.every((s) => s.level === lv));
  const ex = G.buildFigurasSchedule(seed, "exam", 1, 180);
  checkSchedule(ex, 180);
  // Progresión de Exam por tiempo: monótona, 1 → reto final.
  assert.equal(ex[0].level, 1);
  assert.equal(ex[ex.length - 1].level, 6);
  assert.ok(ex.every((s, i) => i === 0 || s.level >= ex[i - 1].level));
  const rate = ex.filter((s) => s.match).length / ex.length;
  assert.ok(rate >= 0.25 && rate <= 0.35, `tasa de coincidencias ${rate}`);
  for (const s of [...pr, ...ex]) {
    totalStim++;
    if (s.match) totalMatch++;
    (kindsByLevel[s.level] ??= new Set()).add(s.kind);
  }
}
assert.ok(Math.abs(totalMatch / totalStim - 0.3) < 0.02, "≈30 % de coincidencias");
assert.deepEqual([...kindsByLevel[1]].sort(), ["match", "shape"]);
assert.deepEqual([...kindsByLevel[2]].sort(), ["match", "rotation", "shape"]);
assert.deepEqual([...kindsByLevel[5]].sort(), ["match", "mirror", "rotation", "twin"]);
assert.deepEqual([...kindsByLevel[6]].sort(), ["match", "mirror", "rotation", "twin"]);
// Nivel 4 usa rotaciones de 45°.
assert.ok(
  G.buildFigurasSchedule(3, "practice", 4, 50).some((s) => s.left.rot % 90 === 45),
  "nivel 4 sin orientaciones de 45°",
);
assert.deepEqual(
  G.buildFigurasSchedule(9, "exam", 1, 180),
  G.buildFigurasSchedule(9, "exam", 1, 180),
);
assert.notDeepEqual(
  G.buildFigurasSchedule(9, "exam", 1, 180),
  G.buildFigurasSchedule(10, "exam", 1, 180),
);
// matchFlags respeta las rachas también en secuencias largas.
{
  const flags = G.matchFlags(mulberry32(5), 5000);
  let r = 0;
  for (const f of flags) {
    r = f ? r + 1 : 0;
    assert.ok(r <= 3);
  }
  assert.equal(flags.filter(Boolean).length, 1500);
}

// 4) Atribución de pulsaciones (regla documentada) y conteo.
{
  const sched = [
    { index: 0, startSec: 0.6, durSec: 1, level: 1, match: false },
    { index: 1, startSec: 1.6, durSec: 1, level: 1, match: true },
    { index: 2, startSec: 2.6, durSec: 1, level: 1, match: false },
    { index: 3, startSec: 3.6, durSec: 1, level: 1, match: true },
  ];
  const none = new Set();
  assert.equal(G.attributePress(sched, 0.3, none), null, "antes del primer estímulo");
  assert.equal(G.attributePress(sched, 1.0, none), 0);
  assert.equal(G.attributePress(sched, 2.0, none), 1);
  assert.equal(G.attributePress(sched, 2.7, none), 1, "gracia: coincidencia previa sin responder");
  assert.equal(
    G.attributePress(sched, 2.7, new Set([1])),
    2,
    "ya respondida: cuenta para la actual",
  );
  assert.equal(G.attributePress(sched, 2.8, none), 2, "fuera de la gracia");
  assert.equal(G.attributePress(sched, 2.0, new Set([1])), null, "pulsación repetida ignorada");
  assert.equal(G.attributePress(sched, 4.65, none), 3, "gracia tras el último");
  assert.equal(G.attributePress(sched, 4.9, none), null);
  const presses = new Map([
    [0, 1.1],
    [1, 2.05],
  ]);
  const t = G.tallyFiguras(sched, presses, 10);
  assert.deepEqual(
    { shown: t.shown, hits: t.hits, misses: t.misses, fa: t.falseAlarms, cr: t.correctRejections },
    { shown: 4, hits: 1, misses: 1, fa: 1, cr: 1 },
  );
  assert.ok(Math.abs(t.hitRts[0] - 0.45) < 1e-9);
  // Estímulos aún abiertos no cuentan.
  assert.equal(G.tallyFiguras(sched, new Map(), 2.7).shown, 1);
}

// 5) Tutorial escrito a mano: ≈25 s, lento, pares coherentes.
const tut = G.FIGURAS_TUTORIAL;
assert.ok(tut.length >= 8);
const last = tut[tut.length - 1];
assert.ok(last.startSec + last.durSec <= 25.5, "tutorial ≈25 s");
assert.ok(tut.some((s) => s.match) && tut.some((s) => !s.match));
for (const s of tut) {
  if (s.match) assert.ok(G.sameOutline(s.left, s.right));
  else assert.ok(G.visiblyDifferent(s.left, s.right), `tutorial ${s.index}`);
}

console.log(`aon-figuras: OK (${totalStim} estímulos verificados)`);
