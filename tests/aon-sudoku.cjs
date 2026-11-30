/**
 * AON · Sudoku de figuras — pruebas del generador/solucionador puro.
 * Ejecutar: node tests/aon-sudoku.cjs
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

const sud = load(path.join(repo, "src/modules/aon/sudoku.ts"));
const levels = load(path.join(repo, "src/modules/aon/levels.ts"));
const config = load(path.join(repo, "src/modules/aon/config.ts"));

const isRowOrColDirect = (g, r, c) =>
  g[r].filter((v) => v !== null).length === 4 || g.filter((row) => row[c] !== null).length === 4;

/** Invariantes de una cuadrícula generada. */
function checkPuzzle(p, ctx) {
  const { r, c } = p.target;
  assert.ok(sud.isLatinSquare(p.solution), `${ctx}: solución es cuadrado latino`);
  let empties = 0;
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      const v = p.givens[i][j];
      if (v === null) empties++;
      else assert.equal(v, p.solution[i][j], `${ctx}: las dadas son subconjunto de la solución`);
    }
  }
  assert.equal(p.empties, empties, `${ctx}: conteo de vacías`);
  assert.equal(p.givens[r][c], null, `${ctx}: el objetivo está vacío`);
  assert.equal(p.answer, p.solution[r][c], `${ctx}: respuesta = solución`);
  // Enumeración de TODAS las completaciones: el objetivo es único.
  const vals = sud.targetValuesAcrossSolutions(p.givens, r, c);
  assert.deepEqual([...vals], [p.answer], `${ctx}: objetivo único en todas las completaciones`);
  // Además, la cuadrícula completa tiene solución única.
  assert.equal(sud.countSolutions(p.givens, 2), 1, `${ctx}: solución única`);
  // La cadena termina en el objetivo, es coherente con la solución y con la profundidad.
  assert.ok(p.chain.length >= 1, `${ctx}: cadena no vacía`);
  const last = p.chain[p.chain.length - 1];
  assert.deepEqual([last.r, last.c, last.value], [r, c, p.answer], `${ctx}: cadena termina en «?»`);
  assert.equal(last.round, p.depth, `${ctx}: profundidad = ronda del objetivo`);
  for (const d of p.chain) {
    assert.equal(d.value, p.solution[d.r][d.c], `${ctx}: deducción correcta`);
    assert.equal(p.givens[d.r][d.c], null, `${ctx}: sólo se deducen celdas vacías`);
  }
  assert.ok(p.chain.length >= p.depth, `${ctx}: la cadena cubre todas las rondas`);
  assert.equal(p.explanation.length, p.chain.length, `${ctx}: una línea por deducción`);
  assert.ok(p.explanation[p.explanation.length - 1].includes("«?»"), `${ctx}: explica el «?»`);
  for (const line of p.explanation) assert.ok(!/undefined|NaN/.test(line), `${ctx}: ${line}`);
}

// 1) Muchas seeds × niveles 1-6: válidas, en banda y deterministas.
const stats = {};
for (let level = 1; level <= 6; level++) {
  const band = sud.SUDOKU_BANDS[level];
  const depths = [];
  const empties = [];
  const chains = [];
  for (let seed = 1; seed <= 60; seed++) {
    const p = sud.generateSudoku(seed * 977, level);
    const ctx = `L${level} seed ${seed}`;
    checkPuzzle(p, ctx);
    assert.equal(p.level, level);
    assert.ok(
      p.depth >= band.depth[0] && p.depth <= band.depth[1],
      `${ctx}: profundidad ${p.depth}`,
    );
    assert.ok(
      p.empties >= band.empties[0] && p.empties <= band.empties[1],
      `${ctx}: vacías ${p.empties}`,
    );
    const direct = isRowOrColDirect(p.givens, p.target.r, p.target.c);
    if (level === 1) assert.ok(direct, `${ctx}: nivel 1 se resuelve con su fila o columna`);
    if (level === 2) assert.ok(!direct, `${ctx}: nivel 2 obliga a cruzar fila y columna`);
    if (level >= 3) assert.ok(p.chain.length >= 2, `${ctx}: requiere celda auxiliar`);
    depths.push(p.depth);
    empties.push(p.empties);
    chains.push(p.chain.length);
    if (seed <= 5) assert.deepEqual(sud.generateSudoku(seed * 977, level), p, "determinista");
  }
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  stats[level] = { depth: avg(depths), empties: avg(empties), chain: avg(chains) };
}

// 2) La dificultad crece con el nivel (en promedio).
for (let level = 2; level <= 6; level++) {
  const a = stats[level - 1];
  const b = stats[level];
  assert.ok(b.depth >= a.depth, `profundidad no decrece L${level - 1}→L${level}`);
  assert.ok(b.empties > a.empties, `más vacías L${level - 1}→L${level}`);
  assert.ok(b.chain >= a.chain, `cadena no decrece L${level - 1}→L${level}`);
}
for (let level = 3; level <= 6; level++) {
  assert.ok(stats[level].depth > stats[level - 1].depth, `profundidad crece hasta L${level}`);
}

// 3) Sesión de examen: 12 cuadrículas con la progresión fija.
const def = config.AON_EXERCISE_MAP.sudoku;
assert.equal(def.examItems, 12);
assert.equal(def.examSec, 6 * 60);
{
  const lv = Array.from({ length: def.examItems }, (_, i) =>
    levels.examLevelForItem(i, def.examItems),
  );
  const s = sud.generateSudokuSession(2024, lv);
  assert.deepEqual(
    s.map((p) => p.level),
    lv,
  );
  s.forEach((p, i) => checkPuzzle(p, `examen #${i}`));
  assert.deepEqual(sud.generateSudokuSession(2024, lv), s, "sesión determinista");
  assert.notDeepEqual(sud.generateSudokuSession(2025, lv)[0].givens, s[0].givens, "varía por seed");
}

// 4) Tutorial: cuadrículas fijas válidas (directa y encadenada).
assert.equal(sud.SUDOKU_TUTORIAL.length, 2);
const [t1, t2] = sud.SUDOKU_TUTORIAL;
checkPuzzle(t1, "tutorial 1");
checkPuzzle(t2, "tutorial 2");
assert.equal(t1.depth, 1);
assert.ok(isRowOrColDirect(t1.givens, t1.target.r, t1.target.c));
assert.equal(t2.depth, 2);
assert.equal(t2.chain.length, 2, "una sola celda auxiliar");
assert.match(t2.explanation[0], /^Paso 1:/);
assert.match(t2.explanation[1], /^Entonces «\?» =/);

// 5) El solucionador sólo hace deducciones correctas.
for (let seed = 1; seed <= 40; seed++) {
  const p = sud.generateSudoku(seed, 1 + (seed % 6));
  const prop = sud.propagate(p.givens);
  for (const d of prop.deductions) assert.equal(d.value, p.solution[d.r][d.c]);
}

// 6) Resultado de sesión.
{
  const lv = Array.from({ length: 12 }, (_, i) => levels.examLevelForItem(i, 12));
  const s = sud.generateSudokuSession(7, lv);
  const answers = [
    { index: 0, choice: s[0].answer, sec: 12 },
    { index: 1, choice: (s[1].answer + 1) % 5, sec: 20 },
    { index: 2, choice: null, sec: 3 },
  ];
  const o = sud.buildSudokuOutcome(s, answers, {
    exam: true,
    presented: 4,
    durationSec: 360,
    interruptions: 0,
  });
  assert.equal(o.total, 12);
  assert.equal(o.correct, 1);
  assert.equal(o.incorrect, 1);
  assert.equal(o.omitted, 10);
  assert.deepEqual(o.responseTimesSec, [12, 20]);
  assert.equal(o.levelReached, Math.max(...lv.slice(0, 4)));
  assert.equal(
    o.breakdown.filter((r) => r.group === "Nivel").reduce((a, r) => a + r.total, 0),
    3,
  );
  assert.ok(o.breakdown.some((r) => r.group === "Deducción"));
  assert.ok(o.metrics.find((m) => m.key === "mean_chain"));
}

console.log(
  "aon-sudoku: OK",
  Object.entries(stats)
    .map(([l, s]) => `L${l} prof ${s.depth.toFixed(2)} vacías ${s.empties.toFixed(1)}`)
    .join(" · "),
);
