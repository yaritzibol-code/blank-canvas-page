// AON · Multitarea — lógica pura: generadores, geometría de vuelo y puntuación.
// Ejecutar: node tests/aon-multitarea.cjs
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

const mt = load(path.join(repo, "src/modules/aon/multitarea.ts"));
const { mulberry32 } = load(path.join(repo, "src/modules/compass/rng.ts"));
let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log("  ✓", name);
}

test("evalOperation y formato con signo menos tipográfico", () => {
  const steps = [
    { sign: -1, value: 5 },
    { sign: 1, value: 7 },
    { sign: 1, value: 9 },
    { sign: -1, value: 2 },
  ];
  assert.equal(mt.evalOperation(4, steps), 13);
  assert.equal(mt.formatOperation({ first: 4, steps, shown: 13 }), "4 − 5 + 7 + 9 − 2 = 13");
  assert.equal(
    mt.formatOperation({ first: 1, steps: [{ sign: -1, value: 4 }], shown: -3 }),
    "1 − 4 = −3",
  );
});

test("operaciones: número de signos, verdad del resultado y sin negativos en L1-L3", () => {
  for (let level = 1; level <= 6; level++) {
    const p = mt.MT_CALC[level - 1];
    const rng = mulberry32(1000 + level);
    for (let i = 0; i < 400; i++) {
      const truth = i % 2 === 0;
      const op = mt.generateOperation(rng, p, truth);
      assert.ok(op.steps.length >= p.opsMin && op.steps.length <= p.opsMax, `ops L${level}`);
      assert.equal(op.correct, mt.evalOperation(op.first, op.steps));
      assert.equal(op.isCorrect, truth);
      assert.equal(op.shown === op.correct, truth, `L${level} shown/correct coherente`);
      const signs = new Set(op.steps.map((s) => s.sign));
      if (op.steps.length >= 2 && p.allowNegative) assert.equal(signs.size, 2, "mezcla + y −");
      for (const s of op.steps) assert.ok(s.value >= 1);
      if (!p.allowNegative) {
        let acc = op.first;
        for (const s of op.steps) {
          acc += s.sign * s.value;
          assert.ok(acc >= 0, `L${level} parcial negativo`);
        }
        assert.ok(op.shown >= 0, `L${level} resultado mostrado negativo`);
      }
    }
  }
});

test("distractores cercanos en L4 (±1/±2/±10)", () => {
  const rng = mulberry32(77);
  for (let i = 0; i < 300; i++) {
    const op = mt.generateOperation(rng, mt.MT_CALC[3], false);
    assert.ok(
      [1, 2, 10].includes(Math.abs(op.shown - op.correct)),
      `diff ${op.shown - op.correct}`,
    );
  }
});

test("bolsa equilibrada: exactamente 50% por cada bloque de 4", () => {
  const next = mt.createBalancedBag(mulberry32(5));
  for (let b = 0; b < 50; b++) {
    const block = [next(), next(), next(), next()];
    assert.equal(block.filter(Boolean).length, 2);
  }
});

test("símbolos: tamaño por nivel y repetición coherente con hasRepeat", () => {
  for (let level = 1; level <= 6; level++) {
    const p = mt.MT_SYMBOLS[level - 1];
    const rng = mulberry32(300 + level);
    for (let i = 0; i < 400; i++) {
      const want = i % 2 === 0;
      const set = mt.generateSymbolSet(rng, p, want);
      assert.equal(set.symbols.length, p.count, `L${level} tamaño`);
      assert.equal(set.hasRepeat, want);
      assert.equal(mt.hasDuplicate(set.symbols), want, `L${level} duplicado real`);
      if (want) {
        const counts = {};
        for (const s of set.symbols) counts[mt.symbolKey(s)] = (counts[mt.symbolKey(s)] || 0) + 1;
        assert.equal(Object.values(counts).filter((c) => c > 1).length, 1, "un solo par");
        assert.equal(Math.max(...Object.values(counts)), 2);
        if (p.spreadRepeat) {
          for (let j = 0; j < set.symbols.length - 1; j++) {
            assert.notEqual(
              mt.symbolKey(set.symbols[j]),
              mt.symbolKey(set.symbols[j + 1]),
              "par separado",
            );
          }
        }
      }
      if (p.rotatedShare === 0)
        assert.ok(
          set.symbols.every((s) => s.rot === 0),
          "sin giros en L1-L2",
        );
    }
  }
});

test("símbolos girados: misma forma con distinta orientación no es repetición", () => {
  assert.equal(
    mt.hasDuplicate([
      { shape: "arrow", rot: 0 },
      { shape: "arrow", rot: 90 },
      { shape: "triangle", rot: 0 },
      { shape: "triangle", rot: 180 },
    ]),
    false,
  );
  assert.equal(
    mt.hasDuplicate([
      { shape: "ell", rot: 270 },
      { shape: "ell", rot: 270 },
    ]),
    true,
  );
  // L4+ incluye variantes giradas de una misma familia (distractores parecidos).
  const rng = mulberry32(9);
  let families = 0;
  for (let i = 0; i < 200; i++) {
    const set = mt.generateSymbolSet(rng, mt.MT_SYMBOLS[3], false);
    const rotated = set.symbols.filter((s) => s.rot !== 0);
    const shapes = new Set(rotated.map((s) => s.shape));
    if (rotated.length > shapes.size) families++;
  }
  assert.ok(families > 150, `familias giradas: ${families}`);
});

test("oleadas de vuelo: paso libre suficiente y obstáculos dentro de rango", () => {
  for (let level = 1; level <= 6; level++) {
    const p = mt.MT_FLIGHT[level - 1];
    const rng = mulberry32(50 + level);
    let pairs = 0;
    for (let i = 0; i < 500; i++) {
      const w = mt.generateWave(rng, p);
      assert.ok(w.nextInSec >= p.spawnSec * 0.8 - 1e-9 && w.nextInSec <= p.spawnSec * 1.2 + 1e-9);
      const gap = mt.waveGap(w);
      if (gap !== null) {
        pairs++;
        assert.ok(gap >= p.minGap - 1e-9, `L${level} gap ${gap}`);
        assert.ok(gap > 2 * mt.MT_PLANE_HALF + 0.15, "cabe la aeronave con margen");
      }
      for (const o of w.obstacles) assert.ok(Math.abs(o.x) < 1.25);
    }
    if (p.pairProb === 0) assert.equal(pairs, 0);
    else assert.ok(pairs > 0);
  }
});

test("colisión de la aeronave con un obstáculo", () => {
  const ob = { x: 0, y: mt.MT_PLANE_Y, half: 0.15 };
  assert.equal(mt.mtCollides(0, ob), true);
  assert.equal(mt.mtCollides(0.23, ob), true);
  assert.equal(mt.mtCollides(0.25, ob), false);
  assert.equal(mt.mtCollides(0, { ...ob, y: 0.3 }), false);
  assert.equal(mt.mtPassedPlane(mt.MT_PLANE_Y, 0.15), false);
  assert.equal(mt.mtPassedPlane(1.2, 0.15), true);
});

test("huella por tipo: cajas propias, profundidad en pantalla y holgura lateral", () => {
  const kinds = Object.keys(mt.MT_OBSTACLE_SHAPE);
  assert.deepEqual(kinds.sort(), ["balloon", "cloud", "house", "tower", "tree"]);
  for (const k of kinds) {
    const ob = mt.mtObstacle(k, 0.1, 0.2);
    assert.equal(ob.kind, k);
    assert.ok(Math.abs(ob.half - 0.2 * mt.MT_OBSTACLE_SHAPE[k].w) < 1e-12);
    assert.equal(ob.depth, mt.MT_OBSTACLE_SHAPE[k].depth);
  }
  // La antena es estrecha: se esquiva con poco desplazamiento lateral.
  const tower = { ...mt.mtObstacle("tower", 0, 0.2), y: mt.MT_PLANE_Y };
  assert.equal(mt.mtCollides(0, tower), true);
  assert.equal(mt.mtCollides(tower.half + mt.MT_PLANE_HALF + 0.005, tower), false);
  // Profundidad: una caja más baja (depth < 1) deja de tocar antes en y.
  const flat = { x: 0, half: 0.2, depth: 0.5 };
  const dyEdge = mt.mtXToY(0.2 * 0.5) + mt.mtXToY(mt.MT_PLANE_HALF);
  assert.equal(mt.mtCollides(0, { ...flat, y: mt.MT_PLANE_Y - dyEdge + 0.002 }), true);
  assert.equal(mt.mtCollides(0, { ...flat, y: mt.MT_PLANE_Y - dyEdge - 0.002 }), false);
  assert.equal(mt.mtCollides(0, { x: 0, half: 0.2, y: mt.MT_PLANE_Y - dyEdge - 0.002 }), true);
  assert.equal(mt.mtObstacleHalfY({ half: 0.2 }), mt.mtXToY(0.2));
  assert.equal(mt.mtPassedPlane(mt.MT_PLANE_Y + dyEdge + 0.001, 0.2, 0.5), true);
  assert.equal(mt.mtPassedPlane(mt.MT_PLANE_Y + dyEdge + 0.001, 0.2), false);
  // Holgura lateral: negativa al solaparse, positiva con paso libre.
  assert.ok(mt.mtClearance(0, { x: 0.1, half: 0.1 }) < 0);
  assert.ok(Math.abs(mt.mtClearance(0, { x: 0.5, half: 0.1 }) - (0.4 - mt.MT_PLANE_HALF)) < 1e-12);
  // Las oleadas usan las cajas por tipo y todas las variantes aparecen.
  const rng = mulberry32(77);
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    for (const o of mt.generateWave(rng, mt.MT_FLIGHT[3]).obstacles) {
      seen.add(o.kind);
      assert.ok(
        Math.abs(o.half - mt.MT_FLIGHT[3].obstacleHalf * mt.MT_OBSTACLE_SHAPE[o.kind].w) < 1e-12,
      );
      assert.equal(o.depth, mt.MT_OBSTACLE_SHAPE[o.kind].depth);
    }
  }
  assert.equal(seen.size, 5);
});

test("fuente con seed determinista; tutorial fijo y separado", () => {
  const a = mt.createMtSource(1234);
  const b = mt.createMtSource(1234);
  const c = mt.createMtSource(4321);
  const seqA = [];
  const seqB = [];
  const seqC = [];
  for (let i = 0; i < 30; i++) {
    const lvl = 1 + (i % 6);
    seqA.push([a.nextOperation(lvl), a.nextSymbols(lvl), a.nextWave(lvl)]);
    seqB.push([b.nextOperation(lvl), b.nextSymbols(lvl), b.nextWave(lvl)]);
    seqC.push([c.nextOperation(lvl), c.nextSymbols(lvl), c.nextWave(lvl)]);
  }
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
  const truths = seqA.map((x) => x[0].isCorrect).slice(0, 28);
  assert.equal(truths.filter(Boolean).length, 14, "50% de operaciones correctas");

  const tut = mt.createMtTutorialSource();
  for (const op of mt.MT_TUTORIAL_OPERATIONS) {
    assert.equal(op.correct, mt.evalOperation(op.first, op.steps));
    assert.equal(op.isCorrect, op.shown === op.correct);
  }
  for (const set of mt.MT_TUTORIAL_SYMBOLS)
    assert.equal(mt.hasDuplicate(set.symbols), set.hasRepeat);
  assert.deepEqual(tut.nextOperation(5), mt.MT_TUTORIAL_OPERATIONS[0]);
  assert.equal(tut.params(5), mt.MT_TUTORIAL_PARAMS);
});

test("puntuación 40/30/30 y reparto de pesos sin eventos", () => {
  const t = mt.emptyMtTally();
  Object.assign(t, {
    calcCorrect: 8,
    calcIncorrect: 1,
    calcOmitted: 1,
    symCorrect: 5,
    symIncorrect: 3,
    symOmitted: 2,
    repeatSets: 5,
    repeatHits: 3,
    obstacles: 20,
    collisions: 5,
  });
  const s = mt.scoreMultitarea(t);
  assert.equal(s.calc, 0.8);
  assert.equal(s.sym, 0.5);
  assert.equal(s.flight, 0.75);
  assert.equal(s.score, Math.round(100 * (0.4 * 0.8 + 0.3 * 0.5 + 0.3 * 0.75)));
  assert.equal(s.weakest, "sym");
  const onlyFlight = mt.scoreMultitarea({ ...mt.emptyMtTally(), obstacles: 4, collisions: 1 });
  assert.equal(onlyFlight.score, 75);
  assert.equal(mt.scoreMultitarea(mt.emptyMtTally()).score, 0);

  const out = mt.buildMtOutcome({
    tally: t,
    rtCalc: [2, 4],
    rtSym: [1],
    durationSec: 90,
    levelReached: 3,
    interruptions: 1,
  });
  assert.equal(out.total, 20);
  assert.equal(out.correct, 13);
  assert.equal(out.incorrect, 4);
  assert.equal(out.omitted, 3);
  assert.equal(out.score, s.score);
  assert.deepEqual(out.responseTimesSec, [2, 4, 1]);
  const tarea = out.breakdown.filter((r) => r.group === "Tarea");
  assert.deepEqual(
    tarea.map((r) => [r.label, r.correct, r.total]),
    [
      ["Cálculo mental", 8, 10],
      ["Símbolos", 5, 10],
      ["Control de aeronave", 15, 20],
    ],
  );
  const col = out.metrics.find((m) => m.key === "collisions");
  assert.equal(col.value, "5");
  assert.equal(col.higherIsBetter, false);
  assert.equal(out.metrics.find((m) => m.key === "calc_accuracy").value, "80%");
  assert.equal(out.metrics.find((m) => m.key === "repeat_hits").value, "3/5");
});

console.log(`aon-multitarea: ${passed} pruebas OK`);
