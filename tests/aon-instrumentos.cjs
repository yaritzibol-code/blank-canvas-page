// AON · Instrumentos y posición — pruebas del módulo puro (node tests/aon-instrumentos.cjs).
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
    return load([base, base + ".ts", base + ".tsx"].find((f) => fs.existsSync(f) && fs.statSync(f).isFile()));
  };
  vm.runInThisContext("(function(require,module,exports){" + js + "\n})", { filename: file })(
    localRequire,
    mod,
    mod.exports,
  );
  return mod.exports;
}

const I = load(path.join(repo, "src/modules/aon/instrumentos.ts"));
const { examLevelForItem } = load(path.join(repo, "src/modules/aon/levels.ts"));
const { mulberry32 } = load(path.join(repo, "src/modules/compass/rng.ts"));

let checks = 0;
const test = (name, fn) => {
  fn();
  checks++;
  console.log("✓", name);
};

const mod360 = (d) => ((d % 360) + 360) % 360;
const angDist = (a, b) => {
  const d = Math.abs(mod360(a) - mod360(b));
  return Math.min(d, 360 - d);
};

test("la cuadrícula 8 1 2 / 7 NDB 3 / 6 5 4 coincide con los radiales de cada zona", () => {
  assert.deepEqual([...I.INSTR_GRID], [8, 1, 2, 7, "ndb", 3, 6, 5, 4]);
  I.INSTR_GRID.forEach((z, i) => {
    if (z === "ndb") return assert.equal(i, 4);
    const dx = (i % 3) - 1;
    const dy = 1 - Math.floor(i / 3); // Norte arriba
    const bearing = mod360(Math.round((Math.atan2(dx, dy) * 180) / Math.PI));
    assert.equal(bearing, I.zoneBearing(z), `zona ${z}`);
  });
  assert.deepEqual(
    I.INSTR_ZONES.map((z) => I.ZONE_INFO[z].short),
    ["N", "NE", "E", "SE", "S", "SO", "O", "NO"],
  );
});

test("mapeo de octantes, incluido el cruce 0/360", () => {
  const expected = { 0: 1, 45: 2, 90: 3, 135: 4, 180: 5, 225: 6, 270: 7, 315: 8 };
  for (const [deg, zone] of Object.entries(expected)) assert.equal(I.octantZone(Number(deg)), zone);
  assert.equal(I.octantZone(360), 1);
  assert.equal(I.octantZone(720), 1);
  assert.equal(I.octantZone(-45), 8);
  assert.equal(I.octantZone(405), 2);
  assert.equal(I.octantZone(350), 1);
  assert.equal(I.octantZone(10), 1);
  assert.equal(I.octantZone(-10), 1);
  assert.equal(I.isOctantCentre(360), true);
  assert.equal(I.isOctantCentre(30), false);
  assert.equal(I.norm360(-90), 270);
  assert.equal(I.fmtDeg(5), "005°");
  assert.equal(I.fmtDeg(360), "000°");
});

test("ejemplo de la especificación: rumbo 090 + RBI 090 → NDB al sur → avión al norte (zona 1)", () => {
  assert.equal(I.bearingToStation(90, 90), 180);
  assert.equal(I.aircraftPosition(90, 90), 0);
  const item = I.makeInstrItem(90, 90, [0, 90, 180, 270]);
  assert.equal(item.zone, 1);
  assert.equal(item.options[item.correctOption], 90);
  assert.deepEqual(I.INSTR_TUTORIAL_ITEMS[0].zone, 1);
  assert.equal(I.INSTR_TUTORIAL_ITEMS[0].heading, 90);
  assert.equal(I.INSTR_TUTORIAL_ITEMS[0].relBearing, 90);
});

test("explicación: rumbo 090 + marcación 270 = 360 → NDB al norte → avión al SUR (zona 5)", () => {
  const item = I.makeInstrItem(90, 270, [0, 90, 180, 270]);
  assert.equal(item.bearingTo, 0);
  assert.equal(item.zone, 5);
  const txt = I.explainInstr(item);
  assert.match(txt, /Rumbo 090° \+ marcación 270° = 360°/);
  assert.match(txt, /NDB está al norte/);
  assert.match(txt, /avión está al SUR → zona 5/);
});

test("rumbo no cardinal con suma múltiplo de 45: 120 + 285 = 405 → 045 → avión al SO (zona 6)", () => {
  const item = I.makeInstrItem(120, 285, [120, 300, 30, 210]);
  assert.equal(item.bearingTo, 45);
  assert.equal(item.position, 225);
  assert.equal(item.zone, 6);
});

const LEVEL_HEADING = {
  1: (h) => h % 90 === 0,
  2: (h) => h % 45 === 0,
  3: (h) => h % 45 === 0 && h !== 0,
  4: (h) => h % 30 === 0 && h % 90 !== 0,
  5: (h) => h % 15 === 0 && h % 45 !== 0,
  6: (h) => h % 45 !== 0 && h % 5 === 0,
};

test("reactivos generados coherentes para muchas seeds × niveles", () => {
  const zonesSeen = { 1: new Set(), 2: new Set() };
  for (let level = 1; level <= 6; level++) {
    for (let seed = 1; seed <= 400; seed++) {
      const rng = mulberry32(seed * 7919 + level);
      const it = I.buildInstrItem(rng, level, null);
      // Fórmula independiente.
      const bearingTo = mod360(it.heading + it.relBearing);
      const position = mod360(bearingTo + 180);
      assert.equal(it.bearingTo, bearingTo);
      assert.equal(it.position, position);
      assert.equal(position % 45, 0, "la posición cae en el centro de un octante");
      assert.equal(it.zone, position / 45 + 1);
      assert.ok(LEVEL_HEADING[level](it.heading), `rumbo ${it.heading} válido en nivel ${level}`);
      assert.ok(Number.isInteger(it.relBearing) && it.relBearing >= 0 && it.relBearing < 360);
      // Opciones: 4 orientaciones distintas, exactamente una igual al rumbo.
      assert.equal(it.options.length, 4);
      assert.equal(new Set(it.options).size, 4);
      assert.equal(it.options.filter((o) => o === it.heading).length, 1);
      assert.equal(it.options[it.correctOption], it.heading);
      for (let a = 0; a < 4; a++)
        for (let b = a + 1; b < 4; b++)
          assert.ok(angDist(it.options[a], it.options[b]) >= 30, "siluetas distinguibles");
      if (level === 1) {
        assert.equal(it.relBearing % 90, 0);
        assert.equal(position % 90, 0);
      }
      if (level === 3) assert.ok(it.relBearing !== 0 && it.relBearing !== 180);
      if (level >= 4) assert.notEqual(it.relBearing % 45, 0, "lectura del RBI no trivial");
      assert.equal(it.timeLimitSec === null, level <= 3);
      if (level <= 2) zonesSeen[level].add(it.zone);
    }
  }
  assert.deepEqual([...zonesSeen[1]].sort(), [1, 3, 5, 7]);
  assert.equal(zonesSeen[2].size, 8);
});

test("el tiempo por reactivo disminuye desde el nivel 4 y el reto final es el más corto", () => {
  const limits = [4, 5, 6].map((lv) => I.buildInstrItem(mulberry32(3), lv, null).timeLimitSec);
  assert.ok(limits[0] > limits[1] && limits[1] > limits[2], JSON.stringify(limits));
});

test("examen: progresión fija 1→5 + reto final, determinista y sin repetir rumbo/zona seguidos", () => {
  const a = I.buildInstrSession(12345, "exam", 3, 10);
  const b = I.buildInstrSession(12345, "exam", 1, 10);
  assert.deepEqual(a, b, "el nivel de práctica no afecta al examen");
  assert.deepEqual(
    a.map((it) => it.level),
    Array.from({ length: 10 }, (_, i) => examLevelForItem(i, 10)),
  );
  assert.equal(a[0].level, 1);
  assert.equal(a[9].level, 6);
  for (let i = 1; i < a.length; i++) {
    assert.notEqual(a[i].heading, a[i - 1].heading);
    assert.notEqual(a[i].zone, a[i - 1].zone);
  }
  const p = I.buildInstrSession(99, "practice", 4, 6);
  assert.ok(p.every((it) => it.level === 4));
  assert.notDeepEqual(I.buildInstrSession(100, "practice", 4, 6), p);
  const t = I.buildInstrSession(1, "tutorial", 1, 2);
  assert.equal(t.length, 2);
  assert.equal(t[0], I.INSTR_TUTORIAL_ITEMS[0]);
});

test("ejemplos del tutorial coherentes y sin límite de tiempo", () => {
  for (const it of I.INSTR_TUTORIAL_ITEMS) {
    assert.equal(it.zone, mod360(it.heading + it.relBearing + 180) / 45 + 1);
    assert.equal(new Set(it.options).size, 4);
    assert.equal(it.options[it.correctOption], it.heading);
    assert.equal(it.timeLimitSec, null);
  }
});

test("calificación: correcto sólo si coinciden orientación Y zona", () => {
  const it = I.makeInstrItem(0, 270, [270, 180, 0, 90]); // avión al este → zona 3, opción 2
  assert.equal(it.zone, 3);
  assert.deepEqual(I.judgeInstr(it, { option: 2, zone: 3 }), {
    orientationOk: true,
    zoneOk: true,
    correct: true,
  });
  assert.deepEqual(I.judgeInstr(it, { option: 2, zone: 7 }), {
    orientationOk: true,
    zoneOk: false,
    correct: false,
  });
  assert.deepEqual(I.judgeInstr(it, { option: 0, zone: 3 }), {
    orientationOk: false,
    zoneOk: true,
    correct: false,
  });
  assert.deepEqual(I.judgeInstr(it, null), { orientationOk: false, zoneOk: false, correct: false });
});

test("resultado: omitidos (tiempo agotado + no alcanzados), desglose Elemento / Nivel", () => {
  const items = I.buildInstrSession(7, "exam", 1, 10);
  const recs = [
    { level: items[0].level, orientationOk: true, zoneOk: true, correct: true, omitted: false, timeSec: 5 },
    { level: items[1].level, orientationOk: true, zoneOk: false, correct: false, omitted: false, timeSec: 7 },
    { level: items[2].level, orientationOk: false, zoneOk: true, correct: false, omitted: false, timeSec: 9 },
    { level: items[3].level, orientationOk: false, zoneOk: false, correct: false, omitted: true, timeSec: 30 },
  ];
  const o = I.instrOutcome(items, recs, { durationSec: 80, interruptions: 1, itemsStarted: 5 });
  assert.equal(o.total, 10);
  assert.equal(o.correct, 1);
  assert.equal(o.incorrect, 2);
  assert.equal(o.omitted, 7); // 1 por tiempo + 6 no alcanzados
  assert.equal(o.correct + o.incorrect + o.omitted, o.total);
  assert.deepEqual(o.responseTimesSec, [5, 7, 9]);
  assert.equal(o.levelReached, Math.max(...items.slice(0, 5).map((i) => i.level)));
  assert.equal(o.interruptions, 1);
  const row = (g, l) => o.breakdown.find((r) => r.group === g && r.label === l);
  assert.deepEqual(row("Elemento", "Orientación del avión"), {
    group: "Elemento",
    label: "Orientación del avión",
    correct: 2,
    total: 4,
  });
  assert.equal(row("Elemento", "Zona en la cuadrícula").correct, 2);
  assert.ok(o.breakdown.some((r) => r.group === "Nivel"));
  assert.equal(o.metrics.find((m) => m.key === "accuracy").value, "10%");
  assert.equal(o.raw.unreached, 6);
  assert.equal(o.raw.timeouts, 1);
});

console.log(`\naon-instrumentos: ${checks} pruebas OK`);
