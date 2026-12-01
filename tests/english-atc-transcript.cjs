// ATC Listening: distractores generados desde una transcripción fija (grabaciones
// reales). Cuatro opciones únicas, exactamente una igual a la transcripción, y los
// distractores solo cambian datos concretos (números, pista, rumbo, frecuencia,
// dígitos del identificador, sentido del viraje, unidad, fijo o calle de rodaje).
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
const { buildAtcItem, buildAtcItemFromTranscript, parseAtcTranscript } = load(
  path.join(repo, "src/modules/english/atc.ts"),
);
const { realAtcItem } = load(path.join(repo, "src/modules/english/session.ts"));

const UNITS = new Set(["approach", "departure", "tower", "ground", "radar", "center"]);
// Un token "concreto" es un dato: número, sentido, unidad, fijo o calle de rodaje.
const concrete = (w) =>
  /\d/.test(w) ||
  ["left", "right"].includes(w) ||
  UNITS.has(w) ||
  /^[A-Z]{5}$/.test(w) ||
  /^[A-Z]$/.test(w);
const tokens = (s) => s.replace(/[.,]/g, " ").split(/\s+/).filter(Boolean);

function checkItem(it, transcript, label) {
  assert.equal(it.options.length, 4, label);
  assert.equal(
    new Set(it.options).size,
    4,
    `${label}: opciones repetidas ${JSON.stringify(it.options)}`,
  );
  assert.equal(it.options.filter((o) => o === transcript).length, 1, `${label}: una sola correcta`);
  assert.equal(it.options[it.answer], transcript, `${label}: la respuesta es la transcripción`);
  const ref = tokens(transcript);
  it.options.forEach((o, i) => {
    if (i === it.answer) return assert.equal(it.diffs[i], null);
    assert.ok(it.diffs[i] && it.diffs[i].length > 3, `${label}: nota del distractor`);
    const t = tokens(o);
    assert.equal(t.length, ref.length, `${label}: misma estructura\n${transcript}\n${o}`);
    const changed = t.filter((w, k) => w !== ref[k]);
    assert.ok(changed.length > 0, `${label}: el distractor cambia algo`);
    t.forEach((w, k) => {
      if (w !== ref[k])
        assert.ok(
          concrete(w) && concrete(ref[k]),
          `${label}: "${ref[k]}" → "${w}" no es un dato concreto\n${o}`,
        );
    });
  });
}

// 1) Transcripciones del generador: se reconocen todas y se reescriben idénticas.
let n = 0;
for (let level = 1; level <= 5; level++) {
  for (let seed = 1; seed <= 200; seed++) {
    const src = buildAtcItem(seed * 7919 + level, level);
    const parsed = parseAtcTranscript(src.transcript);
    assert.ok(
      parsed.instrs.every((i) => i.kind !== "literal"),
      `sin tramos libres: ${src.transcript}`,
    );
    const it = buildAtcItemFromTranscript(src.transcript, level, seed);
    checkItem(it, src.transcript, `L${level} s${seed}`);
    assert.deepEqual(buildAtcItemFromTranscript(src.transcript, level, seed), it, "determinista");
    n++;
  }
}

// 2) Transcripciones libres, como las de grabaciones reales.
const REAL = [
  "Speedbird 254 heavy, descend flight level 90, expect ILS approach runway 27R.",
  "KLM 1623, turn left heading 040 to intercept the localizer, reduce 180 knots.",
  "Iberia 3171, contact Madrid Control 132.350, good day.",
  "Aeromexico 412, cleared ILS runway 05R, wind 360 degrees 8 knots.",
  "N172SP, squawk 4321, climb and maintain 4500.",
  "Delta 88, hold short runway 31L.",
];
for (const [i, t] of REAL.entries()) {
  for (let seed = 1; seed <= 30; seed++) {
    for (const level of [3, 4, 5]) {
      checkItem(
        buildAtcItemFromTranscript(t, level, seed, `real-${i}`),
        t,
        `real ${i} L${level} s${seed}`,
      );
      n++;
    }
  }
}

// 3) Entrada "real" del banco: distractores generados o escritos a mano.
const gen = realAtcItem({ id: "atc-4-r01", level: 4, kind: "real", transcript: REAL[2] });
checkItem(gen, REAL[2], "realAtcItem generado");
assert.equal(gen.id, "atc-4-r01");
const hand = realAtcItem({
  id: "atc-4-r02",
  level: 4,
  kind: "real",
  transcript: REAL[5],
  distractors: [
    "Delta 88, hold short runway 13L.",
    "Delta 98, hold short runway 31L.",
    "Delta 88, hold short runway 31R.",
  ],
});
checkItem(hand, REAL[5], "realAtcItem a mano");
console.log(`english-atc-transcript: ${n} reactivos desde transcripción verificados`);
