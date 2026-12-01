// ATC Listening: cada grabación del banco debe coincidir con lo que genera hoy
// `buildAtcItem(seed, level)` (texto hablado y transcripción) y su audio debe existir.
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
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const req = (name) => {
    if (!name.startsWith("@/") && !name.startsWith(".")) return require(name);
    const base = name.startsWith("@/") ? path.join(repo, "src", name.slice(2)) : path.resolve(path.dirname(file), name);
    for (const ext of [".ts", ".tsx", "/index.ts"]) if (fs.existsSync(base + ext)) return load(base + ext);
    return require(base);
  };
  new Function("require", "module", "exports", js)(req, mod, mod.exports);
  return mod.exports;
}
const { buildAtcItem } = load(path.join(repo, "src/modules/english/atc.ts"));
const { ATC_BANK, atcAudioUrl } = load(path.join(repo, "src/modules/english/atc-bank.ts"));
const recorded = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/atc-bank-recorded.json"), "utf8"));
const byId = new Map(recorded.map((r) => [r.id, r]));

assert.equal(ATC_BANK.length, 150);
assert.equal(new Set(ATC_BANK.map((b) => b.id)).size, 150, "ids únicos");
for (let level = 1; level <= 5; level++) {
  assert.equal(ATC_BANK.filter((b) => b.level === level).length, 30, `30 transmisiones en nivel ${level}`);
}
const missing = [];
for (const b of ATC_BANK) {
  const r = byId.get(b.id);
  assert.ok(r, `${b.id} está en el registro de grabaciones`);
  assert.equal(r.seed, b.seed);
  const it = buildAtcItem(b.seed, b.level);
  assert.equal(it.speech, r.speech, `${b.id}: el texto hablado cambió; vuelve a grabar o restaura el generador`);
  assert.equal(it.transcript, r.transcript, `${b.id}: la transcripción cambió`);
  const file = path.join(repo, "public", atcAudioUrl(b.id));
  if (!fs.existsSync(file) || fs.statSync(file).size < 4000) missing.push(b.id);
}
assert.deepEqual(missing, [], `faltan audios: ${missing.join(", ")}`);
console.log("english-atc-bank: 150 grabaciones coinciden con el generador");
