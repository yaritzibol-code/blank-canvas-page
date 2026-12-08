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
const { mulberry32 } = load(path.join(repo, "src/modules/compass/rng.ts"));
const { AON_EXERCISE_MAP, aonRunShape } = load(path.join(repo, "src/modules/aon/config.ts"));

let checks = 0;
const test = (name, fn) => {
  fn();
  checks++;
  console.log("✓", name);
};
const LEVELS = [1, 2, 3, 4, 5, 6];
const SEEDS = Array.from({ length: 120 }, (_, i) => 1000 + i * 37);

// ── Implementaciones independientes (no usan el módulo) ────────────────
const indepMirror = (p) => p.map((row) => [...row].reverse());
/** Gira 90° horario mapeando coordenadas: (r, c) en h × w → (c, h-1-r). */
const indepRotCW = (p) => {
  const h = p.length;
  const w = p[0].length;
  const out = Array.from({ length: w }, () => Array(h).fill(null));
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) out[c][h - 1 - r] = p[r][c];
  return out;
};
const eqPanel = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const diffCount = (a, b) => a.flat().filter((v, i) => v !== b.flat()[i]).length;
const setOf = (xs) => new Set(xs);
const indepEq = (op, a, b) =>
  op === "+" ? [...setOf([...a, ...b])].sort((x, y) => x - y) : a.filter((x) => !b.includes(x)).sort((x, y) => x - y);
const sameSet = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
const indepTruth = (t) => {
  if (t.kind === "simetria") return eqPanel(t.right, indepMirror(t.left));
  if (t.kind === "rotacion") return eqPanel(indepRotCW(t.right), t.left);
  return sameSet(t.shown, indepEq(t.op, t.a, t.b));
};
const d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const minSep = (pts) => {
  let m = Infinity;
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) m = Math.min(m, d(pts[i], pts[j]));
  return m;
};
const inBoard = (p) => p.x >= M.DOT_MARGIN && p.x <= 100 - M.DOT_MARGIN && p.y >= M.DOT_MARGIN && p.y <= 100 - M.DOT_MARGIN;

// ── Parámetros y tiempos ────────────────────────────────────────────────
test("tiempos fijos: 2 s, 7 s, 14 s (+2 s por rojo extra)", () => {
  assert.equal(M.MEMORIZE_MS, 2000);
  assert.equal(M.TASK_SEC, 7);
  assert.equal(M.recallSecFor(5), 14);
  assert.equal(M.recallSecFor(3), 14);
  assert.equal(M.recallSecFor(6), 16);
  assert.equal(M.recallSecFor(7), 18);
});

test("tabla de niveles: rojos ≥5, tablero de 10+ puntos, tipos y pool crecientes", () => {
  const P = M.MEM_LEVEL_PARAMS;
  assert.deepEqual([...P.reds], [5, 5, 5, 6, 7, 7]);
  assert.deepEqual([...P.kinds[0]], ["simetria"]);
  assert.deepEqual([...P.kinds[1]], ["simetria", "rotacion"]);
  for (let i = 2; i < 6; i++) assert.deepEqual([...P.kinds[i]].sort(), ["ecuacion", "rotacion", "simetria"]);
  assert.deepEqual([...P.eqOps[2]], ["+"]);
  assert.ok(P.eqOps[3].includes("-"));
  for (let i = 0; i < 6; i++) {
    assert.ok(P.reds[i] >= 5);
    assert.ok(M.boardDotsFor(i + 1) >= 10, "tablero de 10+ puntos");
    if (i > 0) {
      assert.ok(P.reds[i] >= P.reds[i - 1], "rojos no bajan");
      assert.ok(P.poolExtra[i] >= P.poolExtra[i - 1], "pool no baja");
      assert.ok(P.symDiffs[i][1] <= P.symDiffs[i - 1][1], "menos diferencias al subir");
    }
  }
  assert.deepEqual(LEVELS.map((lv) => M.boardDotsFor(lv)), [10, 10, 11, 12, 14, 15].slice(0, LEVELS.length));
  // Tareas: más tiempo en niveles 1-2; 7 s desde el nivel 3.
  assert.deepEqual([...P.taskSec], [10, 9, 7, 7, 7, 7]);
  assert.equal(M.taskSecFor(1), 10);
  assert.equal(M.taskSecFor(3), M.TASK_SEC);
  // Explicación tras cada tarea sólo en niveles 1-2.
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((l) => M.explainsTasks(l)), [true, true, false, false, false, false]);
});

// ── Generador de misiones ───────────────────────────────────────────────
test("misiones válidas: separación, un rojo por imagen, pool y orden", () => {
  for (const lv of LEVELS) {
    const P = M.MEM_LEVEL_PARAMS;
    for (const seed of SEEDS.slice(0, 50)) {
      const m = M.missionFor(seed, 0, lv);
      const n = P.reds[lv - 1];
      assert.equal(m.level, lv);
      assert.equal(m.steps.length, n);
      assert.equal(m.memorizeMs, 2000);
      assert.equal(m.taskSec, M.taskSecFor(lv));
      assert.equal(m.recallSec, M.recallSecFor(n));
      m.steps.forEach((s, i) => {
        // Tablero fijo: cada imagen muestra exactamente los puntos del pool, en
        // las mismas posiciones; sólo cambia cuál está en rojo.
        assert.deepEqual(s.dots, m.pool, "tablero fijo en toda la misión");
        assert.equal(s.redIndex, m.target[i], "el rojo i es la posición target[i] del tablero");
        assert.equal(s.dots.length, M.boardDotsFor(lv));
        assert.ok(Number.isInteger(s.redIndex) && s.redIndex >= 0 && s.redIndex < s.dots.length, "un rojo");
        assert.ok(minSep(s.dots) >= M.MIN_DOT_DIST, `separación ${minSep(s.dots)}`);
        assert.ok(s.dots.every(inBoard));
        assert.ok(P.kinds[lv - 1].includes(s.task.kind), "tipo permitido");
        // El rojo de la imagen i es la posición i del pool en el orden de recuperación.
        assert.deepEqual(m.pool[m.target[i]], s.dots[s.redIndex]);
      });
      assert.equal(m.pool.length, n + P.poolExtra[lv - 1]);
      assert.equal(new Set(m.target).size, n);
      assert.ok(minSep(m.pool) >= M.MIN_DOT_DIST, "pool separado");
      assert.ok(minSep(m.target.map((i) => m.pool[i])) >= M.RED_MIN_DIST, "rojos distinguibles");
      assert.ok(m.pool.every(inBoard));
      // Cada punto del tablero se enciende como mucho una vez.
      assert.equal(new Set(m.steps.map((s) => s.redIndex)).size, n);
    }
  }
});

test("mezcla de tipos dentro de la misión (niveles con varios tipos)", () => {
  for (const lv of [2, 3, 4, 5, 6]) {
    for (const seed of SEEDS.slice(0, 30)) {
      const kinds = M.missionFor(seed, 0, lv).steps.map((s) => s.task.kind);
      assert.equal(new Set(kinds).size, M.MEM_LEVEL_PARAMS.kinds[lv - 1].length, `nivel ${lv} usa todos sus tipos`);
    }
  }
});

// ── Simetría ────────────────────────────────────────────────────────────
test("simetría: verdad correcta en casos SÍ y NO (1-3 diferencias según nivel)", () => {
  for (const lv of LEVELS) {
    const rng = mulberry32(7 + lv);
    for (let i = 0; i < 80; i++) {
      for (const want of [true, false]) {
        const t = M.genSymmetry(rng, lv, want);
        assert.equal(t.left.length, 3);
        assert.equal(t.left[0].length, 8);
        assert.equal(t.right.length, 3);
        assert.equal(t.right[0].length, 8);
        assert.ok(t.left.flat().every((v) => v === 0 || v === 1));
        assert.equal(t.isTrue, want);
        assert.equal(indepTruth(t), want);
        assert.equal(M.taskTruth(t), want);
        const dc = diffCount(t.right, indepMirror(t.left));
        assert.equal(dc, t.diffs);
        if (!want) {
          const [lo, hi] = M.MEM_LEVEL_PARAMS.symDiffs[lv - 1];
          assert.ok(dc >= lo && dc <= hi && dc >= 1 && dc <= 3, `diferencias ${dc}`);
        }
      }
    }
  }
  // Caso fijo a mano.
  const left = M.parsePanel(["oossoooo", "soooooos", "osoooooo"]);
  const right = M.parsePanel(["oooossoo", "soooooos", "oooooooo".slice(0, 6) + "so"]);
  assert.equal(M.taskTruth({ kind: "simetria", left, right, isTrue: true, diffs: 0 }), true);
  right[1][0] = 0;
  assert.equal(M.taskTruth({ kind: "simetria", left, right, isTrue: false, diffs: 1 }), false);
});

// ── Rotación ────────────────────────────────────────────────────────────
test("rotación: panel 8×3 y 3×8, giro horario; verdad en SÍ y en cada trampa", () => {
  const seen = new Set();
  for (const lv of [2, 3, 4, 5, 6]) {
    const rng = mulberry32(99 + lv);
    for (let i = 0; i < 80; i++) {
      for (const want of [true, false]) {
        const t = M.genRotation(rng, lv, want);
        assert.equal(t.left.length, 3);
        assert.equal(t.left[0].length, 8);
        assert.equal(t.right.length, 8, "panel derecho vertical");
        assert.equal(t.right[0].length, 3);
        assert.equal(t.isTrue, want);
        assert.equal(indepTruth(t), want);
        assert.equal(M.taskTruth(t), want);
        seen.add(t.variant);
        if (t.variant === "rotado") assert.ok(eqPanel(indepRotCW(t.right), t.left));
        if (t.variant === "espejo") assert.ok(eqPanel(indepRotCW(t.right), indepMirror(t.left)));
        if (t.variant === "sentido")
          assert.ok(eqPanel(indepRotCW(indepRotCW(indepRotCW(t.right))), t.left), "es el giro antihorario");
        if (t.variant === "alterado") {
          const dc = diffCount(indepRotCW(t.right), t.left);
          assert.equal(dc, t.diffs);
          assert.ok(dc >= 1 && dc <= 2);
        }
        if (lv <= 2) assert.ok(t.variant === "rotado" || t.variant === "espejo");
      }
    }
  }
  assert.deepEqual([...seen].sort(), ["alterado", "espejo", "rotado", "sentido"]);
  // rotCW y rotCCW del módulo coinciden con la implementación independiente.
  const p = M.parsePanel(["osssoooo", "soosssoo", "oooososs"]);
  assert.deepEqual(M.rotCW(p), indepRotCW(p));
  assert.deepEqual(M.rotCW(M.rotCCW(p)), p);
});

// ── Ecuación gráfica ────────────────────────────────────────────────────
test("segmentos 3×3: 20 segmentos entre vecinos (6 H, 6 V, 8 diagonales)", () => {
  assert.equal(M.SEGMENTS.length, 20);
  const byKind = (k) => M.SEGMENTS.filter((s) => s.kind === k).length;
  assert.deepEqual([byKind("h"), byKind("v"), byKind("d1"), byKind("d2")], [6, 6, 4, 4]);
  for (const s of M.SEGMENTS) {
    const [r1, c1, r2, c2] = [Math.floor(s.p / 3), s.p % 3, Math.floor(s.q / 3), s.q % 3];
    assert.ok(Math.max(Math.abs(r1 - r2), Math.abs(c1 - c2)) === 1, "puntos vecinos");
  }
  const keys = M.SEGMENTS.map((s) => [Math.min(s.p, s.q), Math.max(s.p, s.q)].join("-"));
  assert.equal(new Set(keys).size, 20);
});

test("ejemplo del responsable: línea vertical + línea horizontal = ambas juntas (correcto)", () => {
  const v = [M.segId("v", 0, 1), M.segId("v", 1, 1)];
  const h = [M.segId("h", 1, 0), M.segId("h", 1, 1)];
  const t = { kind: "ecuacion", a: v, b: h, op: "+", shown: [...v, ...h], isTrue: true, variant: "correcto" };
  assert.equal(M.taskTruth(t), true);
  assert.equal(M.taskTruth({ ...t, shown: v }), false);
  // Resta: (vertical + horizontal) − horizontal = vertical.
  assert.deepEqual(M.applyEq("-", [...v, ...h], h), [...v].sort((a, b) => a - b));
});

test("ecuación: + es unión, − quita B ⊆ A; los incorrectos difieren en un segmento", () => {
  const variants = new Set();
  const ops = new Set();
  for (const lv of [3, 4, 5, 6]) {
    const rng = mulberry32(4242 + lv);
    for (let i = 0; i < 150; i++) {
      for (const want of [true, false]) {
        const t = M.genEquation(rng, lv, want);
        ops.add(t.op);
        assert.ok(M.MEM_LEVEL_PARAMS.eqOps[lv - 1].includes(t.op));
        const truth = indepEq(t.op, t.a, t.b);
        assert.ok(truth.length >= 1, "resultado no vacío");
        if (t.op === "+") assert.ok(t.a.every((x) => !t.b.includes(x)), "A y B sin traslape en +");
        else {
          assert.ok(t.b.every((x) => t.a.includes(x)), "B ⊆ A en −");
          assert.ok(t.b.length >= 1 && t.a.length > t.b.length);
        }
        assert.equal(t.isTrue, want);
        assert.equal(indepTruth(t), want);
        assert.equal(M.taskTruth(t), want);
        assert.ok(t.shown.length >= 1, "resultado mostrado no vacío");
        if (!want) {
          variants.add(t.variant);
          const extra = t.shown.filter((x) => !truth.includes(x));
          const missing = truth.filter((x) => !t.shown.includes(x));
          // «Difiere en un segmento»: uno de más, uno de menos o uno movido.
          assert.ok(Math.max(extra.length, missing.length) === 1, `${t.variant}: +${extra} −${missing}`);
          if (t.variant === "falta") assert.deepEqual([extra.length, missing.length], [0, 1]);
          if (t.variant === "sobra") assert.deepEqual([extra.length, missing.length], [1, 0]);
          if (t.variant === "desplazado") {
            assert.deepEqual([extra.length, missing.length], [1, 1]);
            const a = M.SEGMENTS[missing[0]];
            const b = M.SEGMENTS[extra[0]];
            assert.equal(a.kind, b.kind, "mismo tipo de segmento");
            assert.equal(Math.abs(a.r - b.r) + Math.abs(a.c - b.c), 1, "desplazado una posición");
          }
        }
      }
    }
  }
  assert.deepEqual([...ops].sort(), ["+", "-"]);
  assert.deepEqual([...variants].sort(), ["desplazado", "falta", "sobra"]);
});

// ── Equilibrio SÍ/NO ────────────────────────────────────────────────────
test("equilibrio ≈50/50 de respuestas, global y por tipo", () => {
  const tally = { simetria: [0, 0], rotacion: [0, 0], ecuacion: [0, 0] };
  for (const seed of SEEDS) {
    for (const lv of LEVELS) {
      const m = M.missionFor(seed, 0, lv);
      const yes = m.steps.filter((s) => s.task.isTrue).length;
      assert.ok(Math.abs(yes - m.steps.length / 2) <= 0.5, "cada misión equilibrada");
      for (const s of m.steps) {
        tally[s.task.kind][0] += s.task.isTrue ? 1 : 0;
        tally[s.task.kind][1]++;
        assert.equal(indepTruth(s.task), s.task.isTrue);
      }
    }
  }
  let y = 0;
  let n = 0;
  for (const [k, [yes, total]] of Object.entries(tally)) {
    const r = yes / total;
    assert.ok(r > 0.42 && r < 0.58, `${k}: ${r.toFixed(3)} SÍ`);
    y += yes;
    n += total;
  }
  assert.ok(Math.abs(y / n - 0.5) < 0.03, `global ${(y / n).toFixed(3)}`);
});

// ── Recuperación ────────────────────────────────────────────────────────
test("recuperación: en orden, fuera de orden, omisiones y toques en blancos", () => {
  const target = [3, 7, 1, 9, 4];
  let s = M.scoreRecall(target, [3, 7, 1, 9, 4]);
  assert.deepEqual(
    [s.n, s.orderHits, s.locationHits, s.outOfOrder, s.wrongPicks, s.missed, s.emptySlots, s.points],
    [5, 5, 5, 0, 0, 0, 0, 5],
  );
  // Todas las posiciones, orden invertido: sólo la central queda en su turno.
  s = M.scoreRecall(target, [4, 9, 1, 7, 3]);
  assert.deepEqual([s.orderHits, s.locationHits, s.outOfOrder, s.points], [1, 5, 4, 1 + 4 * 0.5]);
  // Omisiones: tres toques, dos en su turno; un blanco.
  s = M.scoreRecall(target, [3, 7, 8]);
  assert.deepEqual([s.orderHits, s.locationHits, s.wrongPicks, s.missed, s.emptySlots, s.points], [2, 2, 1, 3, 2, 2]);
  // Sin toques.
  s = M.scoreRecall(target, []);
  assert.deepEqual([s.orderHits, s.locationHits, s.missed, s.emptySlots, s.points], [0, 0, 5, 5, 0]);
  // Repetidos y toques de más se ignoran.
  s = M.scoreRecall([1, 2], [1, 1, 2, 5]);
  assert.deepEqual([s.orderHits, s.wrongPicks, s.emptySlots], [2, 0, 0]);
  // Desfase de uno: posiciones correctas pero todas fuera de turno.
  s = M.scoreRecall(target, [8, 3, 7, 1, 9]);
  assert.deepEqual([s.orderHits, s.locationHits, s.wrongPicks, s.points], [0, 4, 1, 2]);
});

test("resultado: conteos, métricas por tipo, omisiones y score 65/35", () => {
  const recA = {
    level: 1,
    tasks: [
      { kind: "simetria", answer: true, ok: true, timeSec: 2 },
      { kind: "simetria", answer: false, ok: false, timeSec: 4 },
      { kind: "simetria", answer: null, ok: false, timeSec: null },
      { kind: "simetria", answer: true, ok: true, timeSec: 3 },
      { kind: "simetria", answer: false, ok: true, timeSec: 3 },
    ],
    recall: M.scoreRecall([3, 7, 1, 9, 4], [3, 7, 9, 1]),
    recallTimeSec: 10,
  };
  const recB = {
    level: 3,
    tasks: [
      { kind: "rotacion", answer: true, ok: true, timeSec: 5 },
      { kind: "ecuacion", answer: true, ok: false, timeSec: 6 },
    ],
    recall: null,
    recallTimeSec: null,
  };
  const o = M.memoriaOutcome([recA, recB], { durationSec: 90, interruptions: 1 });
  // Reactivos: 7 tareas + 5 rojos de la misión con recuperación.
  assert.equal(o.total, 12);
  assert.equal(o.correct, 4 + 2);
  assert.equal(o.omitted, 1 + 1);
  assert.equal(o.incorrect, 2 + 2);
  assert.equal(o.correct + o.incorrect + o.omitted, o.total);
  assert.deepEqual(o.responseTimesSec, [2, 4, 3, 3, 5, 6]);
  assert.equal(o.levelReached, 3);
  assert.equal(o.interruptions, 1);
  // Recuperación: 2 en orden + 2 fuera de orden (½) = 3 / 5; tareas 4 / 7.
  const expected = Math.round(100 * (0.65 * (3 / 5) + 0.35 * (4 / 7)));
  assert.equal(o.score, expected);
  assert.equal(M.memoriaScore([recA, recB]), expected);
  const metric = (k) => o.metrics.find((m) => m.key === k).value;
  assert.equal(metric("recall_order"), "40%");
  assert.equal(metric("recall_location"), "80%");
  assert.equal(metric("task_simetria"), "3/5");
  assert.equal(metric("task_rotacion"), "1/1");
  assert.equal(metric("task_ecuacion"), "0/1");
  assert.equal(metric("task_omitted"), "1");
  assert.equal(metric("task_time"), "3.8 s");
  assert.equal(metric("level"), "Intermediate");
  assert.equal(o.raw.taskOmitted, 1);
  assert.equal(o.raw.recallPoints, 3);
  const row = (g, l) => o.breakdown.find((r) => r.group === g && r.label === l);
  assert.deepEqual([row("Recuperación", "En orden").correct, row("Recuperación", "En orden").total], [2, 5]);
  assert.deepEqual([row("Tarea", "Simetría").correct, row("Tarea", "Simetría").total], [3, 5]);
  // Perfecto = 100; vacío = 0.
  const perfect = {
    level: 2,
    tasks: [{ kind: "simetria", answer: true, ok: true, timeSec: 1 }],
    recall: M.scoreRecall([1, 2], [1, 2]),
    recallTimeSec: 5,
  };
  assert.equal(M.memoriaOutcome([perfect], { durationSec: 1, interruptions: 0 }).score, 100);
  assert.equal(M.memoriaOutcome([], { durationSec: 0, interruptions: 0 }).score, 0);
});

// ── Determinismo y sesiones ─────────────────────────────────────────────
test("determinismo por seed (misión, índice y nivel)", () => {
  for (const lv of LEVELS) {
    assert.deepEqual(M.missionFor(321, 2, lv), M.missionFor(321, 2, lv));
    assert.notDeepEqual(M.missionFor(321, 2, lv), M.missionFor(322, 2, lv));
    assert.notDeepEqual(M.missionFor(321, 0, lv), M.missionFor(321, 1, lv));
  }
  const a = M.buildPracticeMissions(55, 3);
  assert.equal(a.length, 2, "práctica: 2 misiones");
  assert.ok(a.every((m) => m.level === 3));
  assert.deepEqual(a, M.buildPracticeMissions(55, 3));
  assert.equal(M.buildPracticeMissions(55, 9)[0].level, 5, "práctica limitada a 1-5");
});

test("examen: nivel por tiempo transcurrido 1→5 + reto final; recuperación anticipada", () => {
  const exam = 8 * 60;
  const lv = Array.from({ length: 49 }, (_, i) => M.examMissionLevel(i * 10, exam));
  assert.equal(lv[0], 1);
  assert.equal(M.examMissionLevel(exam - 1, exam), 6);
  for (let i = 1; i < lv.length; i++) assert.ok(lv[i] >= lv[i - 1]);
  assert.deepEqual([...new Set(lv)], [1, 2, 3, 4, 5, 6]);
  // Una misión de 5 rojos dura ≈ 5 × (2 + 7) + 14 ≈ 60 s con respuestas al límite.
  const t = M.missionMaxSec(M.missionFor(1, 0, 3));
  assert.ok(t > 59 && t < 64, `misión ${t}s`);
  // Nivel 1: tareas de 10 s → ≈ 5 × (2.45 + 10) + 14 ≈ 76 s.
  const t1 = M.missionMaxSec(M.missionFor(1, 0, 1));
  assert.ok(t1 > 74 && t1 < 78, `misión N1 ${t1}s`);
  assert.equal(M.shouldRecallEarly(2, 5), false, "menos de 3 rojos: sigue");
  assert.equal(M.shouldRecallEarly(3, 15), true);
  assert.equal(M.shouldRecallEarly(3, 60), false);
  assert.equal(M.shouldRecallEarly(5, 20), true, "6.º rojo + 16 s no caben en 20 s");
  // Con tareas de 10 s (nivel 1) el margen para otra imagen es mayor.
  assert.equal(M.shouldRecallEarly(3, 25, 7), false);
  assert.equal(M.shouldRecallEarly(3, 25, 10), true);
  // No se inicia una misión que el reloj cortaría antes de su recuperación.
  assert.equal(M.EXAM_MIN_MISSION_SEC, 30);
  assert.equal(M.canStartExamMission(29), false);
  assert.equal(M.canStartExamMission(30), true);
  // Con respuestas de ≈3 s, una misión mínima (3 rojos + recuperación) cabe en 30 s.
  assert.ok(3 * ((M.LEAD_MS + M.MEMORIZE_MS) / 1000 + 3) + M.recallSecFor(3) <= M.EXAM_MIN_MISSION_SEC + 1);
});

test("tutorial: misión fija de 3 rojos con los tres tipos y tiempos relajados", () => {
  const m = M.MEM_TUTORIAL_MISSION;
  assert.equal(m.steps.length, 3);
  // Tablero fijo de 8 puntos en las tres imágenes y en la recuperación.
  for (const s of m.steps) assert.deepEqual(s.dots, m.pool);
  assert.equal(m.pool.length, 8);
  assert.deepEqual(m.steps.map((s) => s.task.kind), ["simetria", "rotacion", "ecuacion"]);
  assert.deepEqual(m.steps.map((s) => s.task.isTrue), [true, false, true]);
  assert.equal(m.taskSec, null);
  assert.equal(m.recallSec, null);
  assert.ok(m.memorizeMs > M.MEMORIZE_MS);
  for (const [i, s] of m.steps.entries()) {
    assert.equal(indepTruth(s.task), s.task.isTrue);
    assert.ok(minSep(s.dots) >= M.MIN_DOT_DIST, `imagen ${i + 1}: ${minSep(s.dots)}`);
    assert.ok(s.dots.every(inBoard));
    assert.deepEqual(m.pool[m.target[i]], s.dots[s.redIndex]);
  }
  assert.ok(minSep(m.pool) >= M.MIN_DOT_DIST);
  assert.equal(new Set(m.target).size, 3);
  assert.equal(m.steps[1].task.variant, "espejo");
  for (const s of m.steps) assert.ok(M.explainTask(s.task).startsWith(s.task.isTrue ? "SÍ" : "NO"));
});

test("explicación de simetría: celdas que rompen el espejo", () => {
  for (const lv of [1, 2, 5]) {
    for (const seed of SEEDS.slice(0, 40)) {
      const rng = mulberry32(seed);
      const yes = M.genSymmetry(rng, lv, true);
      assert.deepEqual(M.symmetryDiffCells(yes), []);
      assert.ok(M.explainTask(yes).startsWith("SÍ"));
      const no = M.genSymmetry(rng, lv, false);
      const cells = M.symmetryDiffCells(no);
      assert.equal(cells.length, no.diffs);
      for (const d of cells) {
        assert.equal(no.right[d.r][d.c], d.shown);
        assert.equal(no.left[d.r][d.leftC], d.expected, "la pareja del izquierdo es la esperada");
        assert.notEqual(d.shown, d.expected);
        assert.equal(d.leftC, M.PANEL_COLS - 1 - d.c);
      }
      const text = M.explainTask(no);
      assert.ok(text.startsWith("NO"));
      for (const d of cells) assert.ok(text.includes(`fila ${d.r + 1}, columna ${d.c + 1}`), text);
    }
  }
});

test("config: práctica 2 misiones, examen continuo de 8 min", () => {
  const def = AON_EXERCISE_MAP.memoria;
  assert.equal(def.practiceItems, 2);
  assert.equal(def.examSec, 8 * 60);
  assert.equal(def.examItems, 0);
  assert.deepEqual(aonRunShape(def, "exam"), { examSec: 480, sessionSec: 480, items: 0 });
  assert.equal(aonRunShape(def, "practice").items, 2);
  assert.equal(def.levelNotes.length, 5);
});

console.log(`aon-memoria: ${checks} grupos de pruebas OK`);
