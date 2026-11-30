// AON · Túnel 3D — geometría de aberturas, generador y puntuación.
// Ejecutar: node tests/aon-tunel.cjs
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

const tu = load(path.join(repo, "src/modules/aon/tunel.ts"));
const deg = (d) => (d * Math.PI) / 180;
const polar = (rho, aDeg) => [rho * Math.cos(deg(aDeg)), rho * Math.sin(deg(aDeg))];
let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log("  ✓", name);
}

test("wrapAngle / angDist", () => {
  assert.ok(Math.abs(tu.wrapAngle(deg(370)) - deg(10)) < 1e-9);
  assert.ok(Math.abs(tu.wrapAngle(deg(-190)) - deg(170)) < 1e-9);
  assert.ok(Math.abs(tu.angDist(deg(175), deg(-175)) - deg(10)) < 1e-9);
  assert.ok(Math.abs(tu.angDist(deg(0), deg(180)) - Math.PI) < 1e-9);
});

test("sector: contención básica con radio de la nave", () => {
  const r = 0.07;
  // Cuña de 90° centrada en 0° (derecha).
  assert.equal(tu.circleInSector(...polar(0.6, 0), r, 0, deg(90)), true);
  assert.equal(tu.circleInSector(...polar(0.6, 30), r, 0, deg(90)), true);
  // Dentro del ángulo pero demasiado cerca del borde para el radio de la nave.
  assert.equal(tu.circleInSector(...polar(0.6, 42), r, 0, deg(90)), false);
  assert.equal(tu.circleInSector(...polar(0.6, 50), 0, 0, deg(90)), false);
  // Junto al vértice (eje del túnel) no cabe.
  assert.equal(tu.circleInSector(...polar(0.05, 0), r, 0, deg(90)), false);
  assert.equal(tu.circleInSector(0, 0, r, 0, deg(180)), false);
  // Medio plano (180°).
  assert.equal(tu.circleInSector(0.5, 0.0, r, deg(90), deg(180)), false);
  assert.equal(tu.circleInSector(0.5, 0.3, r, deg(90), deg(180)), true);
});

test("sector: cruce del corte ±180° (wraparound)", () => {
  const r = 0.07;
  const center = deg(180);
  assert.equal(tu.circleInSector(...polar(0.6, 170), r, center, deg(100)), true);
  assert.equal(tu.circleInSector(...polar(0.6, -170), r, center, deg(100)), true);
  assert.equal(tu.circleInSector(...polar(0.6, 180), r, deg(-175), deg(100)), true);
  assert.equal(tu.circleInSector(...polar(0.6, 120), r, center, deg(100)), false);
  assert.equal(tu.circleInSector(...polar(0.6, -120), r, center, deg(100)), false);
  // Centro expresado fuera de rango (540° ≡ 180°).
  assert.equal(tu.circleInSector(...polar(0.6, -175), r, deg(540), deg(100)), true);
});

test("sector giratorio: posición del hueco en el instante t", () => {
  const sec = { center0: 0, aperture: deg(90), omega: deg(45) };
  assert.ok(Math.abs(tu.sectorCenterAt(sec, 0)) < 1e-9);
  assert.ok(Math.abs(tu.sectorCenterAt(sec, 2) - deg(90)) < 1e-9);
  assert.ok(Math.abs(tu.sectorCenterAt(sec, 4) - deg(180)) < 1e-9);
  assert.ok(Math.abs(tu.sectorCenterAt(sec, 6) - deg(-90)) < 1e-9);
  const ob = { sectors: [sec], holes: [] };
  const top = polar(0.6, 90);
  assert.equal(tu.passesObstacle(ob, ...top, 0), false);
  assert.equal(tu.passesObstacle(ob, ...top, 2), true);
  assert.equal(tu.passesObstacle(ob, ...top, 4), false);
  const ccw = { center0: deg(170), aperture: deg(60), omega: deg(-20) };
  assert.ok(Math.abs(tu.sectorCenterAt(ccw, 1) - deg(150)) < 1e-9);
  // Hélice: dos cuñas opuestas.
  const helice = {
    sectors: [
      { center0: 0, aperture: deg(60), omega: deg(30) },
      { center0: Math.PI, aperture: deg(60), omega: deg(30) },
    ],
    holes: [],
  };
  assert.equal(tu.passesObstacle(helice, ...polar(0.6, 210), 1), true);
  assert.equal(tu.passesObstacle(helice, ...polar(0.6, 30), 1), true);
  assert.equal(tu.passesObstacle(helice, ...polar(0.6, 120), 1), false);
});

test("hueco circular: contención con radio de la nave", () => {
  const h = { x: 0.3, y: -0.2, r: 0.3 };
  assert.equal(tu.circleInHole(0.3, -0.2, 0.07, h), true);
  assert.equal(tu.circleInHole(0.3 + 0.22, -0.2, 0.07, h), true);
  assert.equal(tu.circleInHole(0.3 + 0.25, -0.2, 0.07, h), false);
  assert.equal(tu.circleInHole(-0.3, 0.2, 0.07, h), false);
  const ob = { sectors: [], holes: [h, { x: -0.4, y: 0.4, r: 0.25 }] };
  assert.equal(tu.passesObstacle(ob, -0.4, 0.45, 0), true);
  assert.equal(tu.passesObstacle(ob, 0, 0, 0), false);
});

test("desvío normalizado respecto al centro de la abertura", () => {
  const ob = { sectors: [{ center0: 0, aperture: deg(90), omega: 0 }], holes: [] };
  assert.ok(Math.abs(tu.openingOffset(ob, ...polar(0.6, 0), 0)) < 1e-9);
  assert.ok(Math.abs(tu.openingOffset(ob, ...polar(0.6, 22.5), 0) - 0.5) < 1e-9);
  const holes = { sectors: [], holes: [{ x: 0, y: 0, r: 0.5 }] };
  assert.ok(Math.abs(tu.openingOffset(holes, 0.25, 0, 0) - 0.5) < 1e-9);
});

test("clampShip mantiene la nave dentro del túnel", () => {
  const [x, y] = tu.clampShip(3, 4);
  assert.ok(Math.abs(Math.hypot(x, y) - tu.TUNEL_SHIP_MAX_R) < 1e-9);
  assert.deepEqual(tu.clampShip(0.1, 0.2), [0.1, 0.2]);
});

test("generador: aperturas y radios dentro del rango de cada nivel", () => {
  for (let level = 1; level <= 6; level++) {
    const p = tu.tunelLevel(level);
    const g = tu.createTunelGenerator(900 + level);
    const kinds = new Set();
    let prevS = -Infinity;
    for (let i = 0; i < 400; i++) {
      const ob = g.next(level);
      kinds.add(ob.kind);
      assert.equal(ob.level, level);
      assert.ok(ob.s > prevS, "posiciones crecientes");
      prevS = ob.s;
      assert.ok(p.kinds[ob.kind] > 0, `L${level} tipo ${ob.kind} no permitido`);
      for (const sec of ob.sectors) {
        const a = (sec.aperture * 180) / Math.PI;
        const f = ob.kind === "helice" ? tu.HELICE_APERTURE_FACTOR : 1;
        assert.ok(
          a >= p.apertureDeg[0] * f - 1e-6 && a <= p.apertureDeg[1] * f + 1e-6,
          `L${level} apertura ${a}`,
        );
        assert.ok(a <= 180 + 1e-9, "cuña convexa");
        const w = Math.abs((sec.omega * 180) / Math.PI);
        if (ob.kind === "abertura") assert.equal(sec.omega, 0);
        if (ob.kind === "rotacion")
          assert.ok(w >= p.omegaDeg[0] - 1e-6 && w <= p.omegaDeg[1] + 1e-6);
      }
      for (const h of ob.holes) {
        const range = ob.kind === "aro" ? p.aroR : p.holeR;
        assert.ok(h.r >= range[0] - 1e-9 && h.r <= range[1] + 1e-9, `L${level} radio ${h.r}`);
        assert.ok(Math.hypot(h.x, h.y) + h.r <= 0.97 + 1e-9, "hueco dentro del túnel");
        assert.ok(h.r > tu.TUNEL_SHIP_RADIUS * 2, "la nave cabe");
      }
      if (ob.kind === "huecos") {
        const [a, b] = ob.holes;
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r, "huecos sin solaparse");
      }
    }
    if (level <= 2) {
      assert.ok(!kinds.has("rotacion") && !kinds.has("helice"), "sin rotaciones en L1-L2");
    } else {
      assert.ok(kinds.has("rotacion"), `rotaciones en L${level}`);
    }
  }
  // Referencia de la spec: ≈180° en niveles sencillos → ≈90° en L5.
  assert.deepEqual([...tu.tunelLevel(1).apertureDeg], [160, 180]);
  assert.equal(tu.tunelLevel(5).apertureDeg[0], 90);
  for (let l = 1; l < 6; l++) {
    assert.ok(tu.tunelLevel(l + 1).speed > tu.tunelLevel(l).speed, "velocidad creciente");
    assert.ok(
      tu.tunelLevel(l + 1).apertureDeg[1] <= tu.tunelLevel(l).apertureDeg[1],
      "apertura decreciente",
    );
  }
});

test("generador determinista por seed", () => {
  const levels = [1, 1, 2, 3, 3, 4, 5, 5, 6, 6, 2, 4];
  const run = (seed) => {
    const g = tu.createTunelGenerator(seed);
    return levels.map((l) => g.next(l));
  };
  assert.deepEqual(run(42), run(42));
  assert.notDeepEqual(run(42), run(43));
});

test("secuencias consecutivas sólo desde L3 y nunca dos seguidas", () => {
  for (const level of [1, 2]) {
    const g = tu.createTunelGenerator(7);
    for (let i = 0; i < 100; i++) assert.equal(g.next(level).sequence, false);
  }
  const g = tu.createTunelGenerator(8);
  let prev = false;
  let seqs = 0;
  for (let i = 0; i < 300; i++) {
    const ob = g.next(5);
    if (ob.sequence) seqs++;
    assert.ok(!(prev && ob.sequence));
    prev = ob.sequence;
  }
  assert.ok(seqs > 30);
});

test("recorrido del tutorial: aberturas amplias y transitables", () => {
  for (let i = 0; i < 12; i++) {
    const ob = tu.tutorialObstacle(i);
    assert.equal(ob.id, i);
    for (const sec of ob.sectors) assert.ok(sec.aperture >= deg(170) - 1e-9);
    for (const h of ob.holes) assert.ok(h.r >= 0.4 && Math.hypot(h.x, h.y) + h.r <= 0.97);
  }
  assert.ok(tu.tutorialObstacle(1).s > tu.tutorialObstacle(0).s);
});

test("puntuación 70% limpios + 30% precisión y AonOutcome", () => {
  const tally = { encountered: 20, clean: 15, collisions: 5, offsetSum: 5 + 15 * 0.4 };
  const sc = tu.scoreTunel(tally);
  assert.equal(sc.cleanRate, 0.75);
  assert.ok(Math.abs(sc.precision - (1 - 11 / 20)) < 1e-9);
  assert.equal(sc.score, Math.round(100 * (0.7 * 0.75 + 0.3 * 0.45)));
  assert.equal(tu.scoreTunel({ encountered: 0, clean: 0, collisions: 0, offsetSum: 0 }).score, 0);
  assert.equal(tu.scoreTunel({ encountered: 4, clean: 4, collisions: 0, offsetSum: 0 }).score, 100);

  const rows = [
    { group: "Nivel", label: "Basic", correct: 15, total: 20 },
    { group: "Obstáculo", label: "Abertura", correct: 9, total: 12 },
  ];
  const out = tu.buildTunelOutcome({
    tally,
    longestCleanSec: 31.4,
    durationSec: 75,
    levelReached: 1,
    interruptions: 0,
    rows,
  });
  assert.equal(out.total, 20);
  assert.equal(out.correct, 15);
  assert.equal(out.incorrect, 5);
  assert.equal(out.omitted, 0);
  assert.equal(out.score, sc.score);
  assert.deepEqual(out.breakdown, rows);
  assert.equal(out.metrics.find((m) => m.key === "collisions").value, "5");
  assert.equal(out.metrics.find((m) => m.key === "longest_clean").value, "31.4 s");
  assert.equal(out.metrics.find((m) => m.key === "passed").value, "15/20");
});

console.log(`aon-tunel: ${passed} pruebas OK`);
