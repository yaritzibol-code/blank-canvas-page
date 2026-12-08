// AON: progresión fija del examen, reporte y separación Práctica/Examen.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const repo = path.resolve(__dirname, "..");

// Almacenamiento en memoria para el store (db.ts usa localStorage).
const mem = new Map();
const stubs = {
  "./db": {
    read: (k, d) => (mem.has(k) ? JSON.parse(mem.get(k)) : d),
    update: (k, d, fn) => mem.set(k, JSON.stringify(fn(mem.has(k) ? JSON.parse(mem.get(k)) : d))),
    uid: (p) => `${p}_${Math.random().toString(36).slice(2, 9)}`,
    nowISO: () => new Date(Date.now() + mem.size).toISOString(),
  },
  "./domain": { logActivity: () => ({}) },
};
const cache = {};
function load(file) {
  if (cache[file]) return cache[file].exports;
  const mod = { exports: {} };
  cache[file] = mod;
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const req = (name) => {
    if (stubs[name]) return stubs[name];
    if (!name.startsWith("@/") && !name.startsWith(".")) return require(name);
    const base = name.startsWith("@/") ? path.join(repo, "src", name.slice(2)) : path.resolve(path.dirname(file), name);
    for (const ext of [".ts", ".tsx", "/index.ts"]) if (fs.existsSync(base + ext)) return load(base + ext);
    return require(base);
  };
  new Function("require", "module", "exports", js)(req, mod, mod.exports);
  return mod.exports;
}

const { examLevelAt, examLevelForItem, byLevel, levelName } = load(path.join(repo, "src/modules/aon/levels.ts"));
const { summarizeOutcome, tallyRow } = load(path.join(repo, "src/modules/aon/report.ts"));
const { AON_EXERCISES, aonRunShape } = load(path.join(repo, "src/modules/aon/config.ts"));
const store = load(path.join(repo, "src/lib/store/aon.ts"));

// 1. Progresión del examen: empieza en 1, nunca baja, llega a 5 y cierra con el reto final (6).
for (const total of [6, 10, 12, 18, 20]) {
  const seq = Array.from({ length: total }, (_, i) => examLevelForItem(i, total));
  assert.equal(seq[0], 1, `total ${total} empieza en nivel 1`);
  assert.equal(seq[total - 1], 6, `total ${total} termina en reto final`);
  for (let i = 1; i < total; i++) assert.ok(seq[i] >= seq[i - 1], "nunca baja");
  if (total >= 10) assert.deepEqual([...new Set(seq)], [1, 2, 3, 4, 5, 6], `total ${total} recorre todas las fases`);
}
assert.equal(examLevelAt(0), 1);
assert.equal(examLevelAt(0.999), 6);
assert.equal(examLevelAt(1), 6);
assert.equal(byLevel([10, 20, 30, 40, 50, 60], 6), 60);
assert.equal(levelName(6), "Reto final");
assert.equal(levelName(1), "Basic");

// 2. Catálogo: nueve ejercicios, cinco notas de nivel y tutorial de cuatro etapas.
assert.equal(AON_EXERCISES.length, 10);
for (const d of AON_EXERCISES) {
  assert.equal(d.levelNotes.length, 5);
  assert.ok(d.tutorial.objective && d.tutorial.controls.length && d.tutorial.demoIntro && d.tutorial.rules.length);
  const ex = aonRunShape(d, "exam");
  assert.ok(ex.examSec > 0);
  assert.ok(ex.items > 0 || ex.sessionSec > 0, `${d.id} define reactivos o duración`);
  const pr = aonRunShape(d, "practice");
  assert.equal(pr.examSec, null, "Práctica sin reloj de examen");
  assert.equal(aonRunShape(d, "tutorial").examSec, null, "Tutorial sin reloj");
}
assert.equal(AON_EXERCISES.find((d) => d.id === "calculos").examSec, 16 * 60);

// 3. Reporte: score = % de aciertos salvo override; áreas débiles ordenadas.
const rows = [];
tallyRow(rows, "Categoría", "Porcentajes", true);
tallyRow(rows, "Categoría", "Porcentajes", false);
tallyRow(rows, "Categoría", "Geometría", false);
tallyRow(rows, "Categoría", "Geometría", false);
tallyRow(rows, "Categoría", "Conversiones", true);
const outcome = {
  total: 5, correct: 2, incorrect: 2, omitted: 1, responseTimesSec: [2, 4], durationSec: 30,
  levelReached: 3, metrics: [], breakdown: rows, interruptions: 0,
};
const sum = summarizeOutcome(outcome);
assert.equal(sum.score, 40);
assert.equal(sum.accuracy, 40);
assert.equal(sum.avgResponseSec, 3);
assert.equal(sum.weakAreas[0].label, "Geometría");
assert.equal(summarizeOutcome({ ...outcome, score: 88 }).score, 88);

// 4. Store: Práctica y Examen separados; tutorial por usuario y ejercicio.
const u = "user-1";
store.saveAonSession({ userId: u, exerciseId: "calculos", mode: "practice", level: 2, seed: 1, outcome });
store.saveAonSession({ userId: u, exerciseId: "calculos", mode: "exam", level: 3, seed: 2, outcome: { ...outcome, correct: 4, incorrect: 1, omitted: 0, levelReached: 6 } });
const all = store.getAonSessions(u);
assert.equal(all.length, 2);
const exam = all.find((s) => s.mode === "exam");
assert.equal(exam.level, 0, "en Examen no se guarda un nivel elegido");
assert.equal(exam.levelReached, 6);
const st = store.aonExerciseStats(u, "calculos");
assert.equal(st.practiceSessions, 1);
assert.equal(st.examSessions, 1);
assert.equal(st.bestExam, 80);
assert.equal(store.aonPreviousAttempts(u, exam).length, 0, "la práctica no cuenta como intento de examen");
assert.equal(store.hasCompletedAonTutorial(u, "calculos"), false);
store.markAonTutorialCompleted(u, "calculos");
store.markAonTutorialCompleted(u, "calculos");
assert.equal(store.hasCompletedAonTutorial(u, "calculos"), true);
assert.equal(store.hasCompletedAonTutorial(u, "sudoku"), false);
assert.equal(store.hasCompletedAonTutorial("otro", "calculos"), false);
const ov = store.aonOverview(u);
assert.equal(ov.completed, 2);
assert.equal(ov.answered, 4 + 5);
assert.equal(ov.exercisesTried, 1);
console.log("aon-core: ok");
