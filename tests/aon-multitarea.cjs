// AON · Multitarea (versión B) — lógica pura: aterrizaje, operaciones, letras y puntuación.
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

function evalSide(text) {
  // Evalúa «(11 − 5) × 8» / «7 + 41» con los signos tipográficos del ejercicio.
  return Function(`"use strict";return (${text.replace(/−/g, "-").replace(/×/g, "*")});`)();
}

test("igualdades: verdad coherente, lados evaluables y sin negativos", () => {
  for (let level = 1; level <= 6; level++) {
    const p = mt.MT_CALC[level - 1];
    const rng = mulberry32(1000 + level);
    for (let i = 0; i < 400; i++) {
      const truth = i % 2 === 0;
      const e = mt.generateEquation(rng, p, truth);
      assert.equal(e.isCorrect, truth);
      assert.equal(evalSide(e.left), e.leftValue, `L${level} izquierda ${e.left}`);
      assert.equal(evalSide(e.right), e.rightValue, `L${level} derecha ${e.right}`);
      assert.equal(e.leftValue === e.rightValue, truth);
      assert.ok(e.leftValue >= 0 && e.rightValue >= 0, `L${level} sin negativos`);
      if (!truth) assert.ok(p.wrongDeltas.includes(Math.abs(e.rightValue - e.leftValue)));
      if (p.kind === "sum") {
        assert.ok(!/[−×(]/.test(e.left), "L1-L2 sólo sumas");
        const terms = e.left.split(" + ").length;
        assert.ok(terms >= p.termsMin && terms <= p.termsMax);
      }
      if (p.kind === "mixed") assert.ok(e.left.includes("−"), "L3 incluye una resta");
      if (p.kind === "mul" || p.kind === "both") assert.ok(e.left.includes("×"));
    }
  }
  assert.equal(mt.formatEquation({ left: "8 + 4 + 7 + 5", right: "24" }), "8 + 4 + 7 + 5 = 24");
});

test("bolsa equilibrada: exactamente 50% por cada bloque de 4", () => {
  const next = mt.createBalancedBag(mulberry32(5));
  for (let b = 0; b < 50; b++) {
    const block = [next(), next(), next(), next()];
    assert.equal(block.filter(Boolean).length, 2);
  }
});

test("letras: longitud por nivel, una sola repetición y separación mínima", () => {
  for (let level = 1; level <= 6; level++) {
    const p = mt.MT_LETTERS[level - 1];
    const rng = mulberry32(300 + level);
    for (let i = 0; i < 400; i++) {
      const want = i % 2 === 0;
      const set = mt.generateLetterSet(rng, p, want);
      assert.equal(set.letters.length, p.length, `L${level} longitud`);
      assert.equal(set.hasRepeat, want);
      assert.equal(mt.hasRepeatedLetter(set.letters), want);
      for (const l of set.letters) assert.ok(/^[A-Z]$/.test(l));
      if (want) {
        assert.equal(new Set(set.letters).size, p.length - 1, "un solo par");
        assert.ok(mt.repeatGap(set.letters) >= p.minRepeatGap, `L${level} separación`);
      } else {
        assert.equal(mt.repeatGap(set.letters), null);
      }
    }
  }
  // L3+: incluye letras parecidas de un mismo grupo.
  const rng = mulberry32(9);
  let withSimilar = 0;
  for (let i = 0; i < 200; i++) {
    const set = mt.generateLetterSet(rng, mt.MT_LETTERS[2], false);
    if (mt.MT_SIMILAR_GROUPS.some((g) => g.filter((l) => set.letters.includes(l)).length >= 2))
      withSimilar++;
  }
  assert.ok(withSimilar > 190, `parecidas: ${withSimilar}`);
});

test("aterrizaje: trayectoria dentro de límites, recta en L1 y pista acotada", () => {
  assert.equal(mt.reflectY(0.5), 0.5);
  assert.ok(Math.abs(mt.reflectY(mt.MT_Y_MAX + 0.1) - (mt.MT_Y_MAX - 0.1)) < 1e-9);
  assert.ok(Math.abs(mt.reflectY(mt.MT_Y_MIN - 0.05) - (mt.MT_Y_MIN + 0.05)) < 1e-9);
  for (let level = 1; level <= 6; level++) {
    const p = mt.MT_LANDING[level - 1];
    const rng = mulberry32(50 + level);
    let turns = 0;
    for (let i = 0; i < 300; i++) {
      const pl = mt.generatePlane(rng, p);
      assert.equal(pl.approachSec, p.approachSec);
      if (pl.turnAt !== null) turns++;
      for (let k = 0; k <= 20; k++) {
        const y = mt.planeY(pl, k / 20);
        assert.ok(y >= mt.MT_Y_MIN - 1e-9 && y <= mt.MT_Y_MAX + 1e-9, `L${level} y=${y}`);
      }
      if (p.drift === 0) assert.equal(mt.planeY(pl, 1), mt.planeY(pl, 0), "L1 vuelo recto");
    }
    if (p.turnProb === 0) assert.equal(turns, 0);
    else assert.ok(turns > 0);
  }
  assert.equal(mt.clampRunway(0, 0.1), 0.1);
  assert.equal(mt.clampRunway(1, 0.1), 0.9);
  assert.equal(mt.landsOn(0.5, 0.55, 0.1), true);
  assert.equal(mt.landsOn(0.5, 0.65, 0.1), false);
});

test("fuente con seed determinista; tutorial fijo y separado", () => {
  const a = mt.createMtSource(1234);
  const b = mt.createMtSource(1234);
  const c = mt.createMtSource(4321);
  const seq = (src) =>
    Array.from({ length: 30 }, (_, i) => {
      const lvl = 1 + (i % 6);
      return [src.nextEquation(lvl), src.nextLetters(lvl), src.nextPlane(lvl)];
    });
  const seqA = seq(a);
  assert.deepEqual(seqA, seq(b));
  assert.notDeepEqual(seqA, seq(c));
  assert.equal(seqA.slice(0, 28).filter((x) => x[0].isCorrect).length, 14);
  assert.equal(seqA.slice(0, 28).filter((x) => x[1].hasRepeat).length, 14);

  const tut = mt.createMtTutorialSource();
  for (const e of mt.MT_TUTORIAL_EQUATIONS) {
    assert.equal(evalSide(e.left), e.leftValue);
    assert.equal(e.isCorrect, e.leftValue === e.rightValue);
  }
  assert.equal(mt.MT_TUTORIAL_EQUATIONS[0].isCorrect, true, "8 + 4 + 7 + 5 = 24");
  for (const s of mt.MT_TUTORIAL_LETTERS)
    assert.equal(mt.hasRepeatedLetter(s.letters), s.hasRepeat);
  assert.deepEqual(mt.MT_TUTORIAL_LETTERS[0].letters.join(""), "OPMUIQU");
  assert.deepEqual(tut.nextEquation(5), mt.MT_TUTORIAL_EQUATIONS[0]);
  assert.equal(tut.params(5), mt.MT_TUTORIAL_PARAMS);
  assert.equal(tut.nextPlane(5).vy, 0);
});

test("rapidez y puntuación 40/30/30", () => {
  assert.equal(mt.speedCredit(1, 8), 1);
  assert.equal(mt.speedCredit(8, 8), 0);
  assert.ok(Math.abs(mt.speedCredit(5, 8) - 0.5) < 1e-9);
  assert.equal(mt.judgementScore(0, 0, []), 0);
  assert.equal(mt.judgementScore(8, 10, [1, 1]), 0.8);
  assert.ok(Math.abs(mt.judgementScore(8, 10, [0, 0]) - 0.56) < 1e-9);

  const t = mt.emptyMtTally();
  Object.assign(t, {
    calcCorrect: 8,
    calcIncorrect: 1,
    calcOmitted: 1,
    letCorrect: 5,
    letIncorrect: 3,
    letOmitted: 2,
    repeatSets: 5,
    repeatHits: 3,
    planes: 20,
    landed: 15,
  });
  const cc = [1, 1, 1, 1, 1, 1, 1, 1];
  const cl = [1, 1, 1, 1, 1];
  const s = mt.scoreMultitarea(t, cc, cl);
  assert.equal(s.landing, 0.75);
  assert.equal(s.calc, 0.8);
  assert.equal(s.letters, 0.5);
  assert.equal(s.score, Math.round(100 * (0.4 * 0.75 + 0.3 * 0.8 + 0.3 * 0.5)));
  assert.equal(s.weakest, "letters");
  assert.equal(mt.scoreMultitarea({ ...mt.emptyMtTally(), planes: 4, landed: 3 }).score, 75);
  assert.equal(mt.scoreMultitarea(mt.emptyMtTally()).score, 0);

  const out = mt.buildMtOutcome({
    tally: t,
    rtCalc: [2, 4],
    rtLet: [1],
    creditsCalc: cc,
    creditsLet: cl,
    landingErrors: [0.5, 1.5],
    durationSec: 120,
    levelReached: 3,
    interruptions: 1,
  });
  assert.equal(out.total, 20);
  assert.equal(out.correct, 13);
  assert.equal(out.incorrect, 4);
  assert.equal(out.omitted, 3);
  assert.equal(out.score, s.score);
  assert.deepEqual(out.responseTimesSec, [2, 4, 1]);
  assert.deepEqual(
    out.breakdown.filter((r) => r.group === "Tarea").map((r) => [r.label, r.correct, r.total]),
    [
      ["Aterrizaje", 15, 20],
      ["Operaciones", 8, 10],
      ["Letras", 5, 10],
    ],
  );
  assert.equal(out.metrics.find((m) => m.key === "landing_rate").value, "75%");
  assert.equal(out.metrics.find((m) => m.key === "landing_error").value, "100%");
  assert.equal(out.metrics.find((m) => m.key === "repeat_hits").value, "3/5");
});

console.log(`aon-multitarea: ${passed} pruebas OK`);
