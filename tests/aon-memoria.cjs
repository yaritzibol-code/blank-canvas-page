// AON · Memoria y simetría — pruebas del módulo puro (node tests/aon-memoria.cjs).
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
    return load([base, base + ".ts", base + ".tsx"].find((f) => fs.existsSync(f) && fs.statSync(f).isFile()));
  };
  vm.runInThisContext("(function(require,module,exports){" + js + "\n})", { filename: file })(
    localRequire,
    mod,
    mod.exports,
  );
  return mod.exports;
}

const M = load(path.join(repo, "src/modules/aon/memoria.ts"));
const { examLevelForItem } = load(path.join(repo, "src/modules/aon/levels.ts"));
const { mulberry32 } = load(path.join(repo, "src/modules/compass/rng.ts"));

let checks = 0;
const test = (name, fn) => {
  fn();
  checks++;
  console.log("✓", name);
};

// ── Transformaciones independientes (matrices booleanas) ────────────────
const toMatrix = (cells, n) => {
  const m = Array.from({ length: n }, () => Array(n).fill(false));
  for (const c of cells) m[Math.floor(c / n)][c % n] = true;
  return m;
};
const fromMatrix = (m) => {
  const n = m.length;
  const out = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) out.push(r * n + c);
  return out;
};
const flipLR = (m) => m.map((row) => row.slice().reverse());
const rotCW = (m) => m[0].map((_, c) => m.map((row) => row[c]).reverse());
const setKey = (cells) => [...new Set(cells)].sort((a, b) => a - b).join(",");
const shape = (m) => {
  const pts = [];
  m.forEach((row, r) => row.forEach((v, c) => v && pts.push([r, c])));
  const r0 = Math.min(...pts.map((p) => p[0]));
  const c0 = Math.min(...pts.map((p) => p[1]));
  return pts
    .map(([r, c]) => `${r - r0}:${c - c0}`)
    .sort()
    .join(",");
};
const indepMirror = (cells, n) => fromMatrix(flipLR(toMatrix(cells, n)));
const indepRotations = (cells, n) => {
  const out = [];
  let m = toMatrix(cells, n);
  for (let k = 1; k <= 3; k++) {
    m = rotCW(m);
    out.push(m);
  }
  return out;
};
const indepIsRotation = (a, b, n) => {
  const sb = shape(toMatrix(b, n));
  return indepRotations(a, n).some((m) => shape(m) === sb);
};
const indepOp = (op, a, b) => {
  const A = new Set(a);
  const B = new Set(b);
  if (op === "union") return [...new Set([...a, ...b])];
  if (op === "resta") return a.filter((x) => !B.has(x));
  if (op === "interseccion") return a.filter((x) => B.has(x));
  return [...a.filter((x) => !B.has(x)), ...b.filter((x) => !A.has(x))];
};
const inGrid = (cells, n) => cells.every((c) => Number.isInteger(c) && c >= 0 && c < n * n);
const distinct = (cells) => new Set(cells).size === cells.length;

test("transformaciones del módulo coinciden con las independientes", () => {
  const rng = mulberry32(42);
  for (let i = 0; i < 200; i++) {
    const n = i % 2 ? 4 : 5;
    const cells = [...new Set(Array.from({ length: 6 }, () => Math.floor(rng() * n * n)))];
    assert.equal(setKey(M.mirrorH(cells, n)), setKey(indepMirror(cells, n)));
    const rots = indepRotations(cells, n).map(fromMatrix);
    assert.equal(setKey(M.rotateCells(cells, n, 90)), setKey(rots[0]));
    assert.equal(setKey(M.rotateCells(cells, n, 180)), setKey(rots[1]));
    assert.equal(setKey(M.rotateCells(cells, n, 270)), setKey(rots[2]));
  }
});

const SEEDS = 300;

test("simetría: la verdad del reto coincide con el espejo independiente", () => {
  const seen = { true: 0, false: 0 };
  for (let level = 1; level <= 6; level++) {
    for (let s = 1; s <= SEEDS; s++) {
      const ch = M.genSymmetry(mulberry32(s * 31 + level), level);
      assert.ok(inGrid(ch.left, ch.n) && inGrid(ch.right, ch.n));
      assert.ok(distinct(ch.left) && distinct(ch.right));
      const truth = setKey(ch.right) === setKey(indepMirror(ch.left, ch.n));
      assert.equal(ch.isMatch, truth, `nivel ${level} seed ${s} (${ch.variant})`);
      assert.equal(M.challengeTruth(ch), truth);
      assert.notEqual(setKey(indepMirror(ch.left, ch.n)), setKey(ch.left), "patrón asimétrico");
      if (level === 1 && !truth) assert.ok(["copia", "vertical"].includes(ch.variant));
      seen[truth]++;
    }
  }
  assert.ok(seen.true > 400 && seen.false > 400, JSON.stringify(seen));
});

test("figuras rotadas: SÍ sólo si un giro de 90/180/270 hace coincidir la forma", () => {
  const seen = { true: 0, false: 0 };
  for (let level = 1; level <= 6; level++) {
    for (let s = 1; s <= SEEDS; s++) {
      const ch = M.genRotation(mulberry32(s * 53 + level), level);
      assert.ok(inGrid(ch.left, ch.n) && inGrid(ch.right, ch.n));
      assert.equal(ch.left.length, ch.right.length, "misma cantidad de celdas (distractor no evidente)");
      const truth = indepIsRotation(ch.left, ch.right, ch.n);
      assert.equal(ch.isMatch, truth, `nivel ${level} seed ${s} (${ch.variant})`);
      assert.equal(M.challengeTruth(ch), truth);
      // Nunca la misma figura sin girar en un NO, ni figura con simetría rotacional.
      if (!truth) assert.notEqual(shape(toMatrix(ch.right, ch.n)), shape(toMatrix(ch.left, ch.n)));
      if (truth) {
        const exact = fromMatrix(indepRotations(ch.left, ch.n)[ch.angle / 90 - 1]);
        assert.equal(setKey(ch.right), setKey(exact), "giro exacto dentro de la cuadrícula");
      }
      if (level <= 2) assert.ok([90, 180].includes(ch.angle));
      seen[truth]++;
    }
  }
  assert.ok(seen.true > 400 && seen.false > 400, JSON.stringify(seen));
});

test("razonamiento gráfico: el resultado mostrado se valida con la operación independiente", () => {
  const ops = new Set();
  for (let level = 1; level <= 6; level++) {
    for (let s = 1; s <= SEEDS; s++) {
      const ch = M.genReasoning(mulberry32(s * 97 + level), level);
      assert.ok(inGrid(ch.a, ch.n) && inGrid(ch.b, ch.n) && inGrid(ch.shown, ch.n));
      const truth = setKey(ch.shown) === setKey(indepOp(ch.op, ch.a, ch.b));
      assert.equal(ch.isMatch, truth, `nivel ${level} seed ${s} (${ch.op})`);
      assert.equal(M.challengeTruth(ch), truth);
      assert.ok(ch.shown.length > 0);
      assert.ok(M.MEM_LEVEL_PARAMS.ops[level - 1].includes(ch.op));
      if (level <= 3) assert.ok(["union", "resta"].includes(ch.op));
      ops.add(ch.op);
    }
  }
  assert.deepEqual([...ops].sort(), ["interseccion", "resta", "union", "xor"]);
});

const DOTS = { 1: [3, 3], 2: [3, 4], 3: [4, 4], 4: [4, 5], 5: [5, 6], 6: [6, 7] };

test("rondas: puntos distintos, rangos por nivel y tipos de reto permitidos", () => {
  for (let level = 1; level <= 6; level++) {
    for (let s = 1; s <= 150; s++) {
      const r = M.buildMemRound(mulberry32(s * 13 + level), level);
      assert.equal(r.level, level);
      assert.equal(r.n, level >= 4 ? 5 : 4);
      assert.ok(inGrid(r.sequence, r.n) && distinct(r.sequence), "celdas distintas");
      const [lo, hi] = DOTS[level];
      assert.ok(r.sequence.length >= lo && r.sequence.length <= hi, `nivel ${level}: ${r.sequence.length}`);
      if (level <= 2) {
        for (let i = 0; i < r.sequence.length; i++)
          for (let j = i + 1; j < r.sequence.length; j++) {
            const [a, b] = [r.sequence[i], r.sequence[j]];
            const d = Math.max(
              Math.abs(Math.floor(a / r.n) - Math.floor(b / r.n)),
              Math.abs((a % r.n) - (b % r.n)),
            );
            assert.ok(d >= 2, "posiciones sencillas (no adyacentes)");
          }
      }
      assert.equal(r.challenges.length, level >= 4 ? 3 : 2);
      const kinds = r.challenges.map((c) => c.kind);
      if (level === 1) assert.ok(kinds.every((k) => k === "simetria"));
      if (level === 2) assert.ok(kinds.every((k) => k !== "razonamiento"));
      if (level >= 2) assert.equal(new Set(kinds).size, Math.min(kinds.length, level === 2 ? 2 : 3));
      assert.equal(r.recallSec === null, level <= 2);
      for (const ch of r.challenges) assert.equal(M.challengeTruth(ch), ch.isMatch);
    }
  }
  const p = M.MEM_LEVEL_PARAMS;
  for (let i = 1; i < 6; i++) assert.ok(p.exposureMs[i] < p.exposureMs[i - 1], "menos exposición");
  for (let i = 3; i < 6; i++) assert.ok(p.recallSec[i] < p.recallSec[i - 1], "menos recuperación");
});

test("sesiones: examen 1→5 + reto final, práctica en el nivel elegido, tutorial fijo", () => {
  const exam = M.buildMemSession(2024, "exam", 2, 6);
  assert.deepEqual(
    exam.map((r) => r.level),
    Array.from({ length: 6 }, (_, i) => examLevelForItem(i, 6)),
  );
  assert.deepEqual(exam.map((r) => r.level), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(M.buildMemSession(2024, "exam", 5, 6), exam, "determinista");
  assert.ok(M.buildMemSession(1, "practice", 3, 2).every((r) => r.level === 3));
  const tut = M.buildMemSession(1, "tutorial", 1, 2);
  assert.equal(tut.length, 2);
  assert.equal(tut[0], M.MEM_TUTORIAL_ROUNDS[0]);
});

test("tutorial: ejemplos fijos con verdad correcta (independiente)", () => {
  const [r1, r2] = M.MEM_TUTORIAL_ROUNDS;
  assert.equal(r1.sequence.length, 3);
  assert.equal(r1.challenges.length, 1);
  assert.equal(r1.challenges[0].kind, "simetria");
  for (const r of M.MEM_TUTORIAL_ROUNDS) {
    assert.ok(inGrid(r.sequence, r.n) && distinct(r.sequence));
    for (const ch of r.challenges) {
      let truth;
      if (ch.kind === "simetria") truth = setKey(ch.right) === setKey(indepMirror(ch.left, ch.n));
      else if (ch.kind === "rotacion") truth = indepIsRotation(ch.left, ch.right, ch.n);
      else truth = setKey(ch.shown) === setKey(indepOp(ch.op, ch.a, ch.b));
      assert.equal(ch.isMatch, truth, `${ch.kind}`);
    }
  }
  assert.deepEqual(
    r2.challenges.map((c) => [c.kind, c.isMatch]),
    [
      ["rotacion", false],
      ["razonamiento", true],
    ],
  );
});

test("recuperación: separa errores de ubicación y de orden", () => {
  const seq = [1, 6, 11];
  assert.deepEqual(M.scoreRecall(seq, [1, 6, 11]), {
    locationHits: 3,
    orderHits: 3,
    wrongPicks: 0,
    missed: 0,
    sequenceErrors: 0,
  });
  // Celdas correctas, orden equivocado: ubicación perfecta, orden 0.
  assert.deepEqual(M.scoreRecall(seq, [11, 1, 6]), {
    locationHits: 3,
    orderHits: 0,
    wrongPicks: 0,
    missed: 0,
    sequenceErrors: 3,
  });
  // Intercambio de dos: un punto en su sitio.
  assert.deepEqual(M.scoreRecall(seq, [1, 11, 6]), {
    locationHits: 3,
    orderHits: 1,
    wrongPicks: 0,
    missed: 0,
    sequenceErrors: 2,
  });
  // Una celda equivocada en medio: error de ubicación, el resto en orden.
  assert.deepEqual(M.scoreRecall(seq, [1, 9, 11]), {
    locationHits: 2,
    orderHits: 2,
    wrongPicks: 1,
    missed: 1,
    sequenceErrors: 0,
  });
  // Menos selecciones y duplicados ignorados.
  assert.deepEqual(M.scoreRecall(seq, [6, 6]), {
    locationHits: 1,
    orderHits: 0,
    wrongPicks: 0,
    missed: 2,
    sequenceErrors: 1,
  });
  assert.deepEqual(M.scoreRecall(seq, []), {
    locationHits: 0,
    orderHits: 0,
    wrongPicks: 0,
    missed: 3,
    sequenceErrors: 0,
  });
});

test("resultado: total = puntos + retos, orden aparte y desglose Memoria / Retos", () => {
  const rounds = M.buildMemSession(5, "exam", 1, 6);
  const points = rounds.reduce((a, r) => a + r.sequence.length, 0);
  const challenges = rounds.reduce((a, r) => a + r.challenges.length, 0);
  const r0 = rounds[0];
  const r1 = rounds[1];
  const reversed = r0.sequence.slice().reverse();
  const records = [
    {
      challenges: r0.challenges.map((c, i) => ({ kind: c.kind, ok: i === 0, timeSec: 2 + i })),
      recall: M.scoreRecall(r0.sequence, reversed), // ubicación perfecta, orden invertido
      memorizeSec: 5,
      recallTimeSec: 6,
    },
    {
      challenges: [{ kind: r1.challenges[0].kind, ok: true, timeSec: 3 }], // el resto sin responder
      recall: null, // se agotó el tiempo antes de recuperar
      memorizeSec: 6,
      recallTimeSec: null,
    },
  ];
  const o = M.memoriaOutcome(rounds, records, { durationSec: 480, interruptions: 0, roundsStarted: 2 });
  assert.equal(o.total, points + challenges);
  assert.equal(o.correct, r0.sequence.length + 1 + 1);
  assert.equal(o.incorrect, r0.challenges.length - 1);
  assert.equal(o.correct + o.incorrect + o.omitted, o.total);
  assert.equal(o.levelReached, 2);
  assert.deepEqual(o.responseTimesSec, [...r0.challenges.map((_, i) => 2 + i), 3]);
  const row = (g, l) => o.breakdown.find((r) => r.group === g && r.label === l);
  const len = r0.sequence.length;
  const expectedOrder = r0.sequence.filter((c, i) => reversed[i] === c).length; // centro, si es impar
  assert.deepEqual(row("Memoria", "Ubicación"), {
    group: "Memoria",
    label: "Ubicación",
    correct: len,
    total: len,
  });
  assert.equal(row("Memoria", "Orden").correct, expectedOrder);
  assert.equal(o.metrics.find((m) => m.key === "sequence_errors").value, String(len - expectedOrder));
  assert.equal(o.metrics.find((m) => m.key === "location_errors").value, "0");
  const retos = o.breakdown.filter((r) => r.group === "Retos");
  assert.ok(retos.length >= 1);
  assert.ok(retos.every((r) => ["Simetría", "Figuras rotadas", "Razonamiento gráfico"].includes(r.label)));
  assert.equal(
    retos.reduce((a, r) => a + r.total, 0),
    r0.challenges.length + 1,
  );
  // Celda equivocada en lugar de un punto → incorrecto; punto sin marcar → omitido.
  const single = [r0];
  const empty = r0.sequence.length < r0.n * r0.n ? [...Array(r0.n * r0.n).keys()].find((c) => !r0.sequence.includes(c)) : 0;
  const o2 = M.memoriaOutcome(
    single,
    [
      {
        challenges: [],
        recall: M.scoreRecall(r0.sequence, [r0.sequence[0], empty]),
        memorizeSec: 4,
        recallTimeSec: 5,
      },
    ],
    { durationSec: 30, interruptions: 0, roundsStarted: 1 },
  );
  assert.equal(o2.correct, 1);
  assert.equal(o2.incorrect, 1);
  assert.equal(o2.omitted, r0.sequence.length - 2 + r0.challenges.length);
});

console.log(`\naon-memoria: ${checks} pruebas OK`);
