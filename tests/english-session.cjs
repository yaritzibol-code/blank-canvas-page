// INGLÉS · Exercises: armado de Practice / Exam / Mock y almacenamiento separado.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const repo = path.resolve(__dirname, "..");
const mem = new Map();
const stubs = {
  "./db": {
    read: (k, d) => (mem.has(k) ? JSON.parse(mem.get(k)) : d),
    update: (k, d, fn) => mem.set(k, JSON.stringify(fn(mem.has(k) ? JSON.parse(mem.get(k)) : d))),
    uid: (p) => `${p}_${Math.random().toString(36).slice(2, 9)}`,
    nowISO: () => new Date(Date.now() + mem.size * 1000).toISOString(),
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
const S = load(path.join(repo, "src/modules/english/session.ts"));
const { ENGLISH_EXERCISES, ENGLISH_MOCK } = load(path.join(repo, "src/modules/english/config.ts"));
const store = load(path.join(repo, "src/lib/store/english.ts"));

for (const def of ENGLISH_EXERCISES) {
  for (let level = 1; level <= 5; level++) {
    const plan = S.practicePlan(def.id, level, 1234 + level);
    assert.equal(plan.length, 10, `${def.id} L${level}: 10 preguntas en Practice`);
    assert.ok(plan.every((p) => p.level === level && p.exerciseId === def.id));
    assert.equal(new Set(plan.map((p) => p.itemId)).size, 10, "sin repetidos dentro de la sesión");
    plan.forEach((p) => {
      const it = S.resolveItem(p);
      assert.ok(it, `${p.itemId} se resuelve`);
      assert.equal(it.options.length, 4);
      assert.ok(it.answer >= 0 && it.answer <= 3);
    });
    // Evita los reactivos vistos en la sesión anterior cuando el banco alcanza.
    if (def.id !== "atc") {
      const next = S.practicePlan(def.id, level, 999 + level, new Set(plan.map((p) => p.itemId)));
      const pool = S.bankFor(def.id).filter((q) => q.level === level).length;
      const overlap = next.filter((p) => plan.some((q) => q.itemId === p.itemId)).length;
      assert.equal(overlap, Math.max(0, 20 - pool), `${def.id} L${level}: solapamiento mínimo`);
    }
  }
  // Exam: progresión fija y no decreciente de Level 1 a Level 5.
  const exam = S.examPlan(def.id, 77);
  const levels = exam.map((p) => p.level);
  assert.equal(levels[0], 1);
  assert.equal(levels[levels.length - 1], 5);
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i] >= levels[i - 1]);
  assert.equal(exam.length, def.examPerLevel.reduce((a, b) => a + b, 0));
}
const mock = S.mockPlan(5);
assert.deepEqual([...new Set(mock.map((p) => p.exerciseId))], ENGLISH_MOCK.order);
assert.equal(mock.length, 25);

// Almacenamiento: Practice y Exam separados; los no alcanzados cuentan sin responder.
const u = "u1";
const exam = S.examPlan("completion", 3);
const answers = exam.slice(0, 4).map((p, i) => ({
  itemId: p.itemId, level: p.level, exerciseId: p.exerciseId, choice: 0, correct: i % 2 === 0, timeSec: 5,
}));
const rec = store.saveEnglishSession({ userId: u, exerciseId: "completion", mode: "exam", level: 3, durationSec: 300, answers, planned: exam.length });
assert.equal(rec.level, 0);
assert.equal(rec.total, 10);
assert.equal(rec.correct, 2);
assert.equal(rec.incorrect, 2);
assert.equal(rec.omitted, 6);
assert.equal(rec.score, 20);
assert.equal(rec.accuracy, 50);
store.saveEnglishSession({ userId: u, exerciseId: "atc", mode: "practice", level: 2, durationSec: 60,
  answers: [{ itemId: "x", level: 2, exerciseId: "atc", choice: 1, correct: true, timeSec: 3, plays: 2 }], planned: 1 });
const all = store.getEnglishSessions(u);
assert.equal(all.filter((s) => s.mode === "exam").length, 1);
assert.equal(all.filter((s) => s.mode === "practice").length, 1);
assert.equal(all.find((s) => s.exerciseId === "atc").playsUsed, 2);
assert.deepEqual(store.englishOverview(u), { completed: 2, answered: 5 });
console.log("english-session: ok");
