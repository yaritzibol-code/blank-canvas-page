const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const repo = path.resolve(__dirname, "..");
const ts = require(path.join(repo, "node_modules/typescript"));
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
const m = load(path.join(repo, "src/modules/aon/razonamiento.ts"));
const N = Number(process.argv[2] || 2000);
const stats = {};
let t0 = Date.now();
function checkItem(it, label) {
  const keys = it.options.map(m.cellKey);
  assert.equal(new Set(keys).size, keys.length, `${label}: opciones repetidas`);
  assert.equal(keys[it.answer], m.cellKey(it.cells[8]), `${label}: respuesta != celda 9`);
  const matches = keys.filter((k) => k === m.cellKey(it.cells[8])).length;
  assert.equal(matches, 1, `${label}: ${matches} opciones iguales a la respuesta`);
  const ok = it.options.map((o) => m.checkMatrix(it.cells, o).ok);
  assert.equal(
    ok.filter(Boolean).length,
    1,
    `${label}: opciones que satisfacen reglas = ${ok.filter(Boolean).length} ${JSON.stringify(m.checkMatrix(it.cells, it.cells[8]))}`,
  );
  assert.equal(ok[it.answer], true, `${label}: la correcta no satisface`);
  // Las 8 visibles no contienen la respuesta oculta "en blanco"
  for (const c of [...it.cells, ...it.options]) {
    assert.deepEqual(m.normalizeCell(c), c, `${label}: celda no normalizada`);
    assert.ok(
      c.count <= m.RZ_MAX_COUNT &&
        (c.shape === null ? c.strokes !== 0 || c.marker >= 0 : c.count >= 1),
      `${label}: celda inválida ${JSON.stringify(c)}`,
    );
  }
  assert.ok(it.explanation.length >= 1 && it.explanation.every((e) => e.length > 20));
}
for (let lv = 1; lv <= 6; lv++) {
  const s = (stats[lv] = { n: 0, fam: {}, rules: {}, opts: new Set(), ms: 0 });
  const start = Date.now();
  for (let i = 0; i < N; i++) {
    const it = m.generateRazonamiento(1000 + i * 7919, lv, "x");
    assert.equal(it.level, lv);
    assert.equal(it.options.length, m.RZ_OPTIONS[lv]);
    checkItem(it, `lv${lv} seed${i}`);
    s.n++;
    s.opts.add(it.options.length);
    s.rules[it.explanation.length] = (s.rules[it.explanation.length] || 0) + 1;
    for (const f of it.families) s.fam[f] = (s.fam[f] || 0) + 1;
    s.answerPos = s.answerPos || {};
    s.answerPos[it.answer] = (s.answerPos[it.answer] || 0) + 1;
  }
  s.ms = (Date.now() - start) / N;
}
// determinismo
const a = JSON.stringify(m.generateRazonamientoSession(42, [1, 2, 3, 4, 5, 6]));
const b = JSON.stringify(m.generateRazonamientoSession(42, [1, 2, 3, 4, 5, 6]));
assert.equal(a, b, "no determinista");
assert.notEqual(a, JSON.stringify(m.generateRazonamientoSession(43, [1, 2, 3, 4, 5, 6])));
// tutorial
m.RAZONAMIENTO_TUTORIAL.forEach((it, i) => checkItem(it, `tutorial${i}`));
// outcome
const items = m.generateRazonamientoSession(7, [1, 2, 3]);
const out = m.buildRazonamientoOutcome(
  items,
  [
    { index: 0, choice: items[0].answer, sec: 3 },
    { index: 1, choice: null, sec: 9 },
  ],
  { exam: true, presented: 2, durationSec: 20, interruptions: 0 },
);
assert.equal(out.total, 3);
assert.equal(out.correct, 1);
assert.equal(out.omitted, 2);
assert.deepEqual(out.responseTimesSec, [3]);
for (const [lv, s] of Object.entries(stats)) {
  console.log(
    `L${lv}: ${s.n} ok, ${s.ms.toFixed(2)} ms/item, options=${[...s.opts]}, rules=${JSON.stringify(s.rules)}, answerPos=${JSON.stringify(s.answerPos)}\n   families=${JSON.stringify(s.fam)}`,
  );
}
console.log(
  "tutorial ok, determinism ok, outcome ok; total",
  ((Date.now() - t0) / 1000).toFixed(1),
  "s",
);
