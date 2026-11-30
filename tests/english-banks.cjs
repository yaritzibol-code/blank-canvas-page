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

let total = 0;
for (const [name, { items, prefix }] of Object.entries(banks)) {
  assert.ok(Array.isArray(items) && items.length > 0, `${name}: bank must be a non-empty array`);
  total += items.length;

  const ids = new Set();
  const stems = new Set();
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

    assert.ok([0, 1, 2, 3].includes(item.answer), `${where}: answer index 0-3`);
    positions[item.answer]++;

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
      // Distractors are misspellings of the same word: same first letter (ignoring case) for at least 3 of 4.
      const first = lowered.map((o) => o[0]);
      const same = first.filter((c) => c === lowered[item.answer][0]).length;
      assert.ok(same >= 3, `${where}: options should be variants of the same word`);
    }
  }

  for (const lvl of [1, 2, 3, 4, 5]) {
    assert.ok(perLevel[lvl] >= 16, `${name}: level ${lvl} has ${perLevel[lvl]} items (min 16)`);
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
