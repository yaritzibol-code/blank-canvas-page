// ATC Listening: el generador produce reactivos coherentes y verificables.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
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
  const req = (name) => {
    if (!name.startsWith("@/") && !name.startsWith(".")) return require(name);
    const base = name.startsWith("@/")
      ? path.join(repo, "src", name.slice(2))
      : path.resolve(path.dirname(file), name);
    for (const ext of [".ts", ".tsx", "/index.ts"])
      if (fs.existsSync(base + ext)) return load(base + ext);
    return require(base);
  };
  new Function("require", "module", "exports", js)(req, mod, mod.exports);
  return mod.exports;
}
const { buildAtcItem, spellDigits } = load(path.join(repo, "src/modules/english/atc.ts"));

assert.equal(spellDigits("119.5"), "one one niner decimal five");
assert.equal(spellDigits("270"), "two seven zero");

let n = 0;
for (let level = 1; level <= 5; level++) {
  for (let seed = 1; seed <= 400; seed++) {
    const it = buildAtcItem(seed * 7919, level);
    n++;
    assert.equal(it.options.length, 4);
    assert.equal(new Set(it.options).size, 4, `opciones repetidas ${JSON.stringify(it.options)}`);
    assert.equal(it.options[it.answer], it.transcript, "la opción correcta es la transcripción");
    it.diffs.forEach((d, i) =>
      i === it.answer ? assert.equal(d, null) : assert.ok(d && d.length > 3),
    );
    assert.ok(!/undefined|NaN/.test(it.options.join("|") + it.speech), it.speech);
    assert.ok(/\.$/.test(it.transcript));
    // Mismo número de instrucciones (estructura similar) en las cuatro opciones.
    const parts = it.options.map((o) => o.split(", ").length);
    assert.ok(
      Math.max(...parts) - Math.min(...parts) <= 0,
      `estructura distinta: ${JSON.stringify(it.options)}`,
    );
    // Determinista.
    assert.deepEqual(buildAtcItem(seed * 7919, level), it);
  }
}
// El habla no contiene numerales sueltos (todo se deletrea en fraseología).
for (let seed = 1; seed < 200; seed++) {
  const it = buildAtcItem(seed, 5);
  assert.ok(!/\d/.test(it.speech), it.speech);
}
console.log(`english-atc: ${n} reactivos verificados`);
