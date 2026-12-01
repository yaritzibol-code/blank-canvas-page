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
const { buildAtcItem } = load(path.join(repo, "src/modules/english/atc.ts"));
const { ATC_BANK, atcEntryAudio, isRealAtc } = load(
  path.join(repo, "src/modules/english/atc-bank.ts"),
);
const { realAtcItem } = load(path.join(repo, "src/modules/english/session.ts"));
const recorded = JSON.parse(
  fs.readFileSync(path.join(__dirname, "fixtures/atc-bank-recorded.json"), "utf8"),
);
const byId = new Map(recorded.map((r) => [r.id, r]));
const audioOk = (url) => {
  if (/^https?:/.test(url)) return true;
  const file = path.join(repo, "public", url);
  return fs.existsSync(file) && fs.statSync(file).size >= 4000;
};

assert.equal(new Set(ATC_BANK.map((b) => b.id)).size, ATC_BANK.length, "ids únicos");
const ai = ATC_BANK.filter((b) => !isRealAtc(b));
const real = ATC_BANK.filter((b) => isRealAtc(b));
assert.equal(ai.length, 300, "300 transmisiones con voz de IA");
for (let level = 1; level <= 5; level++) {
  const ids = ai.filter((b) => b.level === level).map((b) => b.id);
  assert.equal(ids.length, 60, `60 transmisiones de IA en nivel ${level}`);
  for (let n = 1; n <= 60; n++)
    assert.ok(ids.includes(`atc-${level}-${String(n).padStart(2, "0")}`));
}
assert.equal(recorded.length, 300, "registro de grabaciones completo");

// Transmisiones de IA: el generador reproduce exactamente lo grabado.
const missing = [];
const transcripts = new Set();
for (const b of ai) {
  assert.ok(b.kind === undefined || b.kind === "ai", `${b.id}: kind`);
  const r = byId.get(b.id);
  assert.ok(r, `${b.id} está en el registro de grabaciones`);
  assert.equal(r.seed, b.seed);
  assert.equal(r.level, b.level);
  assert.ok(r.voice && r.voiceId, `${b.id}: voz registrada`);
  const it = buildAtcItem(b.seed, b.level);
  assert.equal(
    it.speech,
    r.speech,
    `${b.id}: el texto hablado cambió; vuelve a grabar o restaura el generador`,
  );
  assert.equal(it.transcript, r.transcript, `${b.id}: la transcripción cambió`);
  assert.ok(!transcripts.has(it.transcript), `${b.id}: transcripción repetida en el banco`);
  transcripts.add(it.transcript);
  if (!audioOk(atcEntryAudio(b))) missing.push(b.id);
}
// Niveles 3-5: voces con acento no nativo marcado (al menos 8 acentos distintos).
const accents = new Set(recorded.filter((r) => r.level >= 3).map((r) => r.accent));
assert.ok(
  accents.size >= 8 && !accents.has(undefined),
  `acentos en niveles 3-5: ${[...accents].join(", ")}`,
);

// Grabaciones reales (las añade el coordinador): transcripción fija, audio y
// distractores válidos. Se omite mientras no haya ninguna.
for (const b of real) {
  assert.ok(b.transcript && b.transcript.trim() === b.transcript, `${b.id}: transcripción`);
  assert.ok(!transcripts.has(b.transcript), `${b.id}: transcripción repetida`);
  transcripts.add(b.transcript);
  const it = realAtcItem(b);
  assert.equal(new Set(it.options).size, 4, `${b.id}: cuatro opciones únicas`);
  assert.equal(it.options[it.answer], b.transcript, `${b.id}: la correcta es la transcripción`);
  if (b.distractors) assert.equal(b.distractors.length, 3, `${b.id}: tres distractores`);
  if (!audioOk(atcEntryAudio(b))) missing.push(b.id);
}
assert.deepEqual(missing, [], `faltan audios: ${missing.join(", ")}`);
console.log(
  `english-atc-bank: ${ai.length} grabaciones de IA coinciden con el generador` +
    (real.length ? `; ${real.length} reales válidas` : " (sin grabaciones reales todavía)"),
);
