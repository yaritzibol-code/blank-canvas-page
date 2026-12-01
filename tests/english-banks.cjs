// Quality checks for the INGLÉS → EXERCISES question banks.
// Run with: node tests/english-banks.cjs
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
    const found = [base, base + ".ts", base + ".tsx"].find(
      (f) => fs.existsSync(f) && fs.statSync(f).isFile(),
    );
    return load(found);
  };
  vm.runInThisContext("(function(require,module,exports){" + js + "\n})", { filename: file })(
    localRequire,
    mod,
    mod.exports,
  );
  return mod.exports;
}

const bankDir = path.join(repo, "src/modules/english/banks");
const banks = {
  completion: { items: load(path.join(bankDir, "completion.ts")).COMPLETION_BANK, prefix: "sc" },
  definitions: { items: load(path.join(bankDir, "definitions.ts")).DEFINITIONS_BANK, prefix: "df" },
  grouping: { items: load(path.join(bankDir, "grouping.ts")).GROUPING_BANK, prefix: "wg" },
  spelling: { items: load(path.join(bankDir, "spelling.ts")).SPELLING_BANK, prefix: "sp" },
};

// Spellings that are valid in British English or another standard variant.
// None of them may appear as a "wrong" option in the Spelling bank.
const VALID_VARIANTS = new Set(
  [
    "judgement",
    "judgment",
    "acknowledgement",
    "travelled",
    "traveled",
    "travelling",
    "traveling",
    "colour",
    "color",
    "centre",
    "center",
    "catalogue",
    "catalog",
    "aeroplane",
    "airplane",
    "programme",
    "program",
    "cancelled",
    "canceled",
    "cancelling",
    "canceling",
    "fulfil",
    "fulfill",
    "fulfilment",
    "fulfillment",
    "enrol",
    "enroll",
    "licence",
    "license",
    "defence",
    "defense",
    "offence",
    "offense",
    "theatre",
    "theater",
    "metre",
    "meter",
    "litre",
    "liter",
    "analyse",
    "analyze",
    "organise",
    "organize",
    "organisation",
    "organization",
    "recognise",
    "recognize",
    "realise",
    "realize",
    "apologise",
    "apologize",
    "behaviour",
    "behavior",
    "neighbour",
    "neighbor",
    "favour",
    "favor",
    "honour",
    "honor",
    "labour",
    "labor",
    "manoeuvre",
    "maneuver",
    "tyre",
    "tire",
    "jewellery",
    "jewelry",
    "grey",
    "gray",
    "cheque",
    "check",
    "storey",
    "story",
    "kerb",
    "curb",
    "plough",
    "plow",
    "mould",
    "mold",
    "sceptical",
    "skeptical",
    "aluminium",
    "aluminum",
    "enquire",
    "inquire",
    "enquiry",
    "inquiry",
    "ageing",
    "aging",
    "dialogue",
    "dialog",
    "haemorrhage",
    "hemorrhage",
    "anaesthetic",
    "anesthetic",
    "paediatric",
    "pediatric",
    "supercede",
    "miniscule",
    "liquify",
    "rarified",
    "indispensible",
    "idiosyncracy",
    "connexion",
    "focussed",
    "focused",
    "benefitted",
    "benefited",
    "modelling",
    "modeling",
    "labelled",
    "labeled",
    "worshipped",
    "worshiped",
    "kidnapped",
    "kidnaped",
    "instalment",
    "installment",
    "skilful",
    "skillful",
    "wilful",
    "willful",
    "artefact",
    "artifact",
    "draught",
    "draft",
    "pyjamas",
    "pajamas",
    "moustache",
    "mustache",
    "mollusc",
    "mollusk",
    "sulphur",
    "sulfur",
    "omelette",
    "omelet",
    "axe",
    "ax",
    "doughnut",
    "donut",
    "whisky",
    "whiskey",
    "calender",
    "wether",
    "personal",
  ].map((w) => w.toLowerCase()),
);

// Each bank holds 36 items per level (5 levels → 180 items per bank).
const ITEMS_PER_LEVEL = 36;

// Known British/US (or other standard) spelling pairs. When the correct answer
// is one member of a pair, the other member may never appear as a "wrong"
// option. Keys and values are lower case.
const VARIANT_PAIRS = [
  ["traveling", "travelling"],
  ["traveled", "travelled"],
  ["traveler", "traveller"],
  ["canceled", "cancelled"],
  ["canceling", "cancelling"],
  ["labeled", "labelled"],
  ["modeling", "modelling"],
  ["fueled", "fuelled"],
  ["fueling", "fuelling"],
  ["color", "colour"],
  ["behavior", "behaviour"],
  ["neighbor", "neighbour"],
  ["favorite", "favourite"],
  ["honor", "honour"],
  ["labor", "labour"],
  ["harbor", "harbour"],
  ["humor", "humour"],
  ["center", "centre"],
  ["meter", "metre"],
  ["liter", "litre"],
  ["theater", "theatre"],
  ["fiber", "fibre"],
  ["defense", "defence"],
  ["offense", "offence"],
  ["license", "licence"],
  ["analyze", "analyse"],
  ["organize", "organise"],
  ["organization", "organisation"],
  ["recognize", "recognise"],
  ["realize", "realise"],
  ["apologize", "apologise"],
  ["specialize", "specialise"],
  ["maneuver", "manoeuvre"],
  ["aluminum", "aluminium"],
  ["airplane", "aeroplane"],
  ["program", "programme"],
  ["catalog", "catalogue"],
  ["dialog", "dialogue"],
  ["gray", "grey"],
  ["tire", "tyre"],
  ["check", "cheque"],
  ["jewelry", "jewellery"],
  ["skeptical", "sceptical"],
  ["judgment", "judgement"],
  ["acknowledgment", "acknowledgement"],
  ["aging", "ageing"],
  ["fulfill", "fulfil"],
  ["fulfillment", "fulfilment"],
  ["enroll", "enrol"],
  ["installment", "instalment"],
  ["skillful", "skilful"],
  ["willful", "wilful"],
  ["inquiry", "enquiry"],
  ["mold", "mould"],
  ["plow", "plough"],
  ["artifact", "artefact"],
  ["pajamas", "pyjamas"],
  ["sulfur", "sulphur"],
  ["mustache", "moustache"],
  ["donut", "doughnut"],
  ["draft", "draught"],
  ["focused", "focussed"],
  ["benefited", "benefitted"],
  ["kidnaped", "kidnapped"],
  ["worshiped", "worshipped"],
  ["hemorrhage", "haemorrhage"],
  ["anesthetic", "anaesthetic"],
  ["pediatric", "paediatric"],
  ["gauge", "gage"],
  ["kerosene", "kerosine"],
  ["liquefy", "liquify"],
  ["minuscule", "miniscule"],
  ["rarefied", "rarified"],
  ["supersede", "supercede"],
  ["mileage", "milage"],
];
const VARIANT_OF = new Map();
for (const [a, b] of VARIANT_PAIRS) {
  VARIANT_OF.set(a, new Set([...(VARIANT_OF.get(a) ?? []), b]));
  VARIANT_OF.set(b, new Set([...(VARIANT_OF.get(b) ?? []), a]));
}

let total = 0;
for (const [name, { items, prefix }] of Object.entries(banks)) {
  assert.ok(Array.isArray(items) && items.length > 0, `${name}: bank must be a non-empty array`);
  total += items.length;

  const ids = new Set();
  const stems = new Set();
  const targets = new Set();
  const perLevel = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const positions = [0, 0, 0, 0];

  for (const item of items) {
    const where = `${name}/${item.id}`;
    assert.match(item.id, new RegExp(`^${prefix}-[1-5]-\\d{2}$`), `${where}: id format`);
    assert.equal(Number(item.id.split("-")[1]), item.level, `${where}: id level matches level`);
    assert.ok(!ids.has(item.id), `${where}: duplicated id`);
    ids.add(item.id);

    assert.ok([1, 2, 3, 4, 5].includes(item.level), `${where}: level 1-5`);
    perLevel[item.level]++;

    // The stem is the item's prompt text (the `prompt` field is a shared
    // instruction), so stems must be unique within a bank.
    assert.equal(typeof item.stem, "string", `${where}: stem must be a string`);
    if (name !== "spelling" || item.stem !== "") {
      const key = item.stem.trim().toLowerCase();
      assert.ok(key.length > 0, `${where}: empty stem`);
      assert.ok(!stems.has(key), `${where}: duplicated stem "${item.stem}"`);
      stems.add(key);
    }

    assert.ok(
      Array.isArray(item.options) && item.options.length === 4,
      `${where}: exactly 4 options`,
    );
    for (const o of item.options)
      assert.ok(typeof o === "string" && o.trim().length > 0, `${where}: empty option`);
    const lowered = item.options.map((o) => o.trim().toLowerCase());
    assert.equal(new Set(lowered).size, 4, `${where}: options must be distinct`);

    assert.ok(
      Number.isInteger(item.answer) && [0, 1, 2, 3].includes(item.answer),
      `${where}: exactly one answer, given as an index 0-3`,
    );
    const answerText = item.options[item.answer];
    assert.ok(typeof answerText === "string", `${where}: answer must be one of the options`);
    assert.equal(
      lowered.filter((o) => o === answerText.trim().toLowerCase()).length,
      1,
      `${where}: the answer text must appear exactly once among the options`,
    );
    positions[item.answer]++;

    // Definitions and Spelling test one target word per item: never the same word twice.
    if (name === "definitions" || name === "spelling") {
      const target = answerText.trim().toLowerCase();
      assert.ok(!targets.has(target), `${where}: target word "${answerText}" is already tested`);
      targets.add(target);
    }

    assert.ok(
      typeof item.explanation === "string" && item.explanation.trim().length > 10,
      `${where}: explanation`,
    );
    assert.ok(
      typeof item.category === "string" && item.category.trim().length > 0,
      `${where}: category`,
    );

    if (name === "completion") {
      const blanks = item.stem.split("_____").length - 1;
      assert.equal(blanks, 1, `${where}: stem must contain "_____" exactly once`);
    }
    if (name === "definitions") {
      assert.ok(
        typeof item.example === "string" && item.example.trim().length > 0,
        `${where}: example required`,
      );
    }
    if (name === "grouping") {
      assert.ok(item.stem.includes("_____"), `${where}: grouping stem must contain the blank`);
    }
    if (name === "spelling") {
      item.options.forEach((o, i) => {
        if (i === item.answer) return;
        assert.ok(
          !VALID_VARIANTS.has(o.toLowerCase()),
          `${where}: distractor "${o}" is a valid spelling variant`,
        );
      });
      const answerKey = item.options[item.answer].toLowerCase();
      const variants = VARIANT_OF.get(answerKey) ?? new Set();
      item.options.forEach((o, i) => {
        if (i === item.answer) return;
        assert.ok(
          !variants.has(o.toLowerCase()),
          `${where}: distractor "${o}" is a valid regional variant of "${item.options[item.answer]}"`,
        );
      });
      // A correct answer must use the US form when a British/US pair exists.
      const isBritishForm = VARIANT_PAIRS.some(([, b]) => b === answerKey);
      assert.ok(
        !isBritishForm,
        `${where}: answer "${item.options[item.answer]}" is not the US spelling`,
      );
      // Distractors are misspellings of the same word: same first letter (ignoring case) for at least 3 of 4.
      const first = lowered.map((o) => o[0]);
      const same = first.filter((c) => c === lowered[item.answer][0]).length;
      assert.ok(same >= 3, `${where}: options should be variants of the same word`);
    }
  }

  for (const lvl of [1, 2, 3, 4, 5]) {
    assert.equal(
      perLevel[lvl],
      ITEMS_PER_LEVEL,
      `${name}: level ${lvl} has ${perLevel[lvl]} items (expected ${ITEMS_PER_LEVEL})`,
    );
  }
  assert.equal(items.length, ITEMS_PER_LEVEL * 5, `${name}: total items`);

  // Every level keeps its ids contiguous: <prefix>-<level>-01 … <prefix>-<level>-36.
  for (const lvl of [1, 2, 3, 4, 5]) {
    for (let n = 1; n <= ITEMS_PER_LEVEL; n++) {
      const id = `${prefix}-${lvl}-${String(n).padStart(2, "0")}`;
      assert.ok(ids.has(id), `${name}: missing id ${id}`);
    }
  }

  const n = items.length;
  positions.forEach((count, pos) => {
    const share = count / n;
    assert.ok(
      share >= 0.15 && share <= 0.35,
      `${name}: answer position ${"ABCD"[pos]} is ${(share * 100).toFixed(1)}% (must be 15-35%)`,
    );
  });

  console.log(
    `ok ${name}: ${n} items | per level ${JSON.stringify(perLevel)} | answers A-D ${positions.join("/")}`,
  );
}

// Ids must be unique across all banks too.
const allIds = Object.values(banks).flatMap((b) => b.items.map((i) => i.id));
assert.equal(new Set(allIds).size, allIds.length, "ids must be unique across banks");

console.log(`english-banks: all checks passed (${total} items)`);
