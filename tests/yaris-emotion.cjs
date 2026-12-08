const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const file = path.join(__dirname, "../src/lib/yaris-emotion.ts");
const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const mod = { exports: {} };
new Function("module", "exports", "require", js)(mod, mod.exports, require);
const { extractEmotion, normalizeEmotion, createEmotionStreamFilter, YARIS_EMOTIONS } = mod.exports;

// Cada emoción tiene sus archivos.
for (const e of YARIS_EMOTIONS) {
  for (const f of [`${e}-alpha.mp4`, `${e}.webp`, `${e}-cara.webp`]) {
    assert.ok(fs.existsSync(path.join(__dirname, "../public/yaris", f)), `falta public/yaris/${f}`);
  }
}

assert.equal(normalizeEmotion("Sonríe"), "sonrie");
assert.equal(normalizeEmotion("guiña"), "guina");
assert.equal(normalizeEmotion("enojada"), null);

let r = extractEmotion("[explica]\nLa regla de tres funciona así.");
assert.equal(r.emotion, "explica");
assert.equal(r.text, "La regla de tres funciona así.");

r = extractEmotion("Hola [sonrie] ¿qué tal?");
assert.equal(r.emotion, "sonrie");
assert.equal(r.text, "Hola  ¿qué tal?");

// La marca de guía (doble corchete) y corchetes normales no se tocan.
r = extractEmotion("[guina] Ve al RTARI. [[guia:rtari]] [nota]");
assert.equal(r.emotion, "guina");
assert.equal(r.text, "Ve al RTARI. [[guia:rtari]] [nota]");
r = extractEmotion("Usa la fórmula [a+b]");
assert.equal(r.emotion, null);
assert.equal(r.text, "Usa la fórmula [a+b]");

// Streaming: la marca puede llegar partida en varios fragmentos.
function run(chunks) {
  const seen = [];
  const f = createEmotionStreamFilter((e) => seen.push(e));
  let out = "";
  for (const c of chunks) out += f.push(c);
  out += f.flush();
  return { out, seen };
}
let s = run(["[ex", "pli", "ca]\n", "Paso 1", ": suma."]);
assert.deepEqual(s.seen, ["explica"]);
assert.equal(s.out, "Paso 1: suma.");
s = run(["Hola", " piloto"]);
assert.deepEqual(s.seen, []);
assert.equal(s.out, "Hola piloto");
s = run(["[[guia:", "rtari]] listo"]);
assert.deepEqual(s.seen, []);
assert.equal(s.out, "[[guia:rtari]] listo");
s = run(["[det", "erminada] ¡Tú puedes!"]);
assert.deepEqual(s.seen, ["determinada"]);
assert.equal(s.out, "¡Tú puedes!");
s = run(["["]);
assert.equal(s.out, "[");

console.log("yaris-emotion: OK");
