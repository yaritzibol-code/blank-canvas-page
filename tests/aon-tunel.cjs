// AON · Túnel 3D — geometría, modelo de velocidad, entrada relativa, rebote/reintento,
// generador, progresión de examen y puntuación.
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
const lv = load(path.join(repo, "src/modules/aon/levels.ts"));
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

/* ─────────────────────────── Modelo de velocidad ─────────────────────── */

test("velocidad: sube con cada paso limpio, cae al chocar, suelo en la base y tope", () => {
  for (let level = 1; level <= 6; level++) {
    const p = tu.tunelLevel(level);
    assert.ok(p.speedCap > p.baseSpeed && p.speedStep > 0);
    // Paso limpio: +1 escalón.
    const v1 = tu.speedAfterPass(p.baseSpeed, p);
    assert.ok(Math.abs(v1 - (p.baseSpeed + p.speedStep)) < 1e-9);
    // Tope: nunca lo supera, por muchos pasos que encadene.
    let v = p.baseSpeed;
    for (let i = 0; i < 200; i++) v = tu.speedAfterPass(v, p);
    assert.equal(v, p.speedCap);
    // Choque: pierde el 35 % (reinicio parcial)…
    const hit = tu.speedAfterCollision(p.speedCap, p);
    assert.ok(Math.abs(hit - Math.max(p.baseSpeed, p.speedCap * (1 - tu.TUNEL_SPEED_DROP))) < 1e-9);
    assert.ok(hit < p.speedCap);
    // …pero nunca baja de la base.
    assert.equal(tu.speedAfterCollision(p.baseSpeed, p), p.baseSpeed);
    assert.equal(tu.speedAfterCollision(p.baseSpeed + p.speedStep, p), p.baseSpeed);
    assert.equal(tu.clampSpeed(0, p), p.baseSpeed);
    // Rotación proporcional a la velocidad (1× en la base, tope/base en el tope).
    assert.equal(tu.rotationRate(p.baseSpeed, p), 1);
    assert.ok(Math.abs(tu.rotationRate(p.speedCap, p) - p.speedCap / p.baseSpeed) < 1e-9);
    assert.ok(tu.rotationRate((p.baseSpeed + p.speedCap) / 2, p) > 1);
  }
  assert.equal(tu.TUNEL_SPEED_DROP >= 0.3 && tu.TUNEL_SPEED_DROP <= 0.4, true);
  // La dificultad crece con el nivel: base, escalón y tope; separación menor.
  for (let l = 1; l < 6; l++) {
    const a = tu.tunelLevel(l);
    const b = tu.tunelLevel(l + 1);
    assert.ok(b.baseSpeed > a.baseSpeed, "base creciente");
    assert.ok(b.speedStep >= a.speedStep, "escalón creciente");
    assert.ok(b.speedCap > a.speedCap, "tope creciente");
    assert.ok(b.gap < a.gap, "compuertas más juntas");
    assert.ok(b.apertureDeg[1] <= a.apertureDeg[1], "apertura decreciente");
    assert.ok(b.omegaDeg[1] >= a.omegaDeg[1], "rotación creciente");
  }
  // Escala de nudos de pantalla (0-999).
  assert.equal(tu.speedKt(4), 4 * tu.TUNEL_KT_PER_UNIT);
  assert.equal(tu.speedKt(-1), 0);
  assert.equal(tu.speedKt(1e6), 999);
  assert.ok(tu.speedKt(tu.tunelLevel(6).speedCap) <= tu.speedKt(tu.TUNEL_SPEED_DISPLAY_MAX));
});

/* ─────────────────────────── Entrada relativa ────────────────────────── */

test("entrada relativa: delta del mouse → mira (mouse arriba = nave arriba) y límite", () => {
  const k = tu.TUNEL_INPUT.mouseSens;
  let [x, y] = tu.aimFromMouseDelta(0, 0, 10, 0);
  assert.ok(Math.abs(x - 10 * k) < 1e-12 && y === 0);
  // movementY negativo (mouse hacia arriba) → y positivo (sin inversión).
  [x, y] = tu.aimFromMouseDelta(0, 0, 0, -20);
  assert.ok(Math.abs(y - 20 * k) < 1e-12 && x === 0);
  // Integración: muchos deltas pequeños suman lo mismo que uno grande.
  let a = [0, 0];
  for (let i = 0; i < 25; i++) a = tu.aimFromMouseDelta(a[0], a[1], 4, -2);
  assert.ok(Math.abs(a[0] - 100 * k) < 1e-9 && Math.abs(a[1] - 50 * k) < 1e-9);
  // Límite al radio jugable aunque el mouse siga moviéndose.
  for (let i = 0; i < 200; i++) a = tu.aimFromMouseDelta(a[0], a[1], 40, 0);
  assert.ok(Math.abs(Math.hypot(a[0], a[1]) - tu.TUNEL_SHIP_MAX_R) < 1e-9);
  // Sensibilidad explícita (táctil).
  [x] = tu.aimFromMouseDelta(0, 0, 100, 0, 0.001);
  assert.ok(Math.abs(x - 0.1) < 1e-12);
});

test("entrada relativa: rechazo de saltos espurios de movementX/Y", () => {
  const f = tu.filterMouseDelta;
  assert.deepEqual(f(12, -7, 5000), [12, -7]);
  // Salto enorme típico al tomar/soltar el Pointer Lock.
  assert.equal(f(1500, 3, 5000), null);
  assert.equal(f(-4, -900, 5000), null);
  assert.equal(f(tu.TUNEL_INPUT.spikePx + 1, 0, 5000), null);
  assert.deepEqual(f(tu.TUNEL_INPUT.spikePx, 0, 5000), [tu.TUNEL_INPUT.spikePx, 0]);
  // Justo tras el cambio de bloqueo: también se descartan deltas medianos.
  assert.equal(f(80, 0, 10), null);
  assert.deepEqual(f(8, 0, 10), [8, 0]);
  assert.deepEqual(f(80, 0, tu.TUNEL_INPUT.settleMs + 1), [80, 0]);
  assert.equal(f(NaN, 0, 5000), null);
  assert.equal(f(0, Infinity, 5000), null);
});

test("entrada relativa: suavizado de la nave, velocidad máxima y stick virtual", () => {
  const dt = 1 / 120;
  // Converge hacia la mira sin pasarse.
  let p = [0, 0];
  for (let i = 0; i < 240; i++) p = tu.stepShipToward(p[0], p[1], 0.5, 0, dt);
  assert.ok(Math.abs(p[0] - 0.5) < 1e-3 && p[0] <= 0.5 + 1e-12);
  // Un salto grande de la mira no teletransporta la nave (velocidad máxima).
  const q = tu.stepShipToward(0, 0, 0.9, 0, dt);
  assert.ok(q[0] <= tu.TUNEL_INPUT.maxShipSpeed * dt + 1e-12);
  // Suavizado: con un paso no llega de golpe.
  const r = tu.stepShipToward(0, 0, 0.01, 0, dt);
  assert.ok(r[0] > 0 && r[0] < 0.01);
  // Stick virtual: nulo en el centro, empuja hacia el borde cercano.
  assert.deepEqual(tu.edgeStick(0.5, 0.5), [0, -0]);
  const [sx] = tu.edgeStick(0.995, 0.5);
  assert.ok(sx > 0 && sx <= tu.TUNEL_INPUT.stickSpeed);
  const [, sy] = tu.edgeStick(0.5, 0.0);
  assert.ok(sy > 0, "borde superior = arriba");
  const [lx] = tu.edgeStick(0.0, 0.5);
  assert.ok(lx < 0);
});

/* ───────────────────────────── Simulación ────────────────────────────── */

const DT = 1 / 120;
/** Compuerta estática de prueba: cuña de 90° centrada a la derecha (0°). */
function rightGate(id, s) {
  return {
    id,
    kind: "abertura",
    level: 1,
    s,
    sequence: false,
    sectors: [{ center0: 0, aperture: deg(90), omega: 0 }],
    holes: [],
  };
}
/** Simulación de práctica con una compuerta controlada al frente. */
function simWithGate(level = 1) {
  const sim = tu.createTunelSim({ seed: 99, tutorial: false, level });
  sim.step(DT, level); // genera el recorrido inicial
  sim.state.obs.splice(0, 1, rightGate(1000, sim.state.sPos + 3));
  return sim;
}
function placeShip(st, x, y) {
  st.x = st.aimX = x;
  st.y = st.aimY = y;
}
function runUntil(sim, level, cond, maxSec = 20, events) {
  for (let i = 0; i < maxSec * 120; i++) {
    sim.step(DT, level, undefined, events);
    if (cond(sim.state)) return true;
  }
  return false;
}

test("simulación: paso limpio cuenta la compuerta y sube la velocidad", () => {
  const sim = simWithGate(2);
  const st = sim.state;
  const p = tu.tunelLevel(2);
  placeShip(st, 0.6, 0);
  const v0 = st.speed;
  assert.equal(v0, p.baseSpeed);
  const ev = [];
  assert.ok(runUntil(sim, 2, (s) => s.passed === 1, 5, ev));
  assert.equal(st.collisions, 0);
  assert.ok(Math.abs(st.speed - (v0 + p.speedStep)) < 1e-9);
  assert.equal(st.peakSpeed, st.speed);
  assert.equal(st.streak, 1);
  assert.notEqual(st.obs[0].id, 1000, "la compuerta superada sale de la cola");
  assert.deepEqual(
    ev.filter((e) => e.type === "pass").map((e) => [e.ob.id, e.retries]),
    [[1000, 0]],
  );
});

test("rebote: el choque detiene, retrocede y obliga a repetir la MISMA compuerta", () => {
  const sim = simWithGate(1);
  const st = sim.state;
  const p = tu.tunelLevel(1);
  // Velocidad alta para ver el reinicio parcial.
  st.speed = p.speedCap;
  placeShip(st, -0.6, 0); // lado opuesto a la abertura → choque
  const ev = [];
  assert.ok(runUntil(sim, 1, (s) => s.collisions === 1, 5, ev));
  const gate = st.obs[0];
  assert.equal(gate.id, 1000, "la compuerta sigue siendo la siguiente");
  assert.equal(st.passed, 0);
  assert.equal(st.phase, "bounce");
  assert.equal(st.sPos, gate.s, "contacto exacto en el plano");
  assert.ok(
    Math.abs(st.speed - Math.max(p.baseSpeed, p.speedCap * (1 - tu.TUNEL_SPEED_DROP))) < 1e-9,
  );
  assert.ok(st.speed < p.speedCap);
  assert.equal(st.streak, 0);
  assert.equal(ev.filter((e) => e.type === "hit").length, 1);

  // Detención: retrocede hasta `distance` antes de la compuerta y no avanza
  // durante `stopSec`.
  const hitT = st.t;
  const rot0 = st.rotT;
  let minS = Infinity;
  while (st.t - hitT < tu.TUNEL_BOUNCE.stopSec - DT) {
    sim.step(DT, 1);
    minS = Math.min(minS, st.sPos);
    assert.equal(st.phase, "bounce");
    assert.ok(st.sPos <= gate.s - 1e-9 || st.t - hitT < DT * 1.5);
  }
  assert.ok(Math.abs(minS - (gate.s - tu.TUNEL_BOUNCE.distance)) < 1e-3, "retroceso completo");
  assert.ok(st.rotT > rot0, "el reloj de rotación sigue durante el rebote");
  assert.ok(st.t - hitT >= 0.4 && st.t - hitT <= 0.6);
  sim.step(DT, 1);
  sim.step(DT, 1);
  assert.equal(st.phase, "fly");

  // Sigue chocando mientras no se corrija: la cuenta de superadas no cambia.
  assert.ok(runUntil(sim, 1, (s) => s.collisions === 3, 10));
  assert.equal(st.passed, 0);
  assert.equal(st.obs[0].id, 1000);
  assert.equal(st.gateRetries, 3);
  assert.equal(st.speed, p.baseSpeed, "nunca por debajo de la base");

  // Corrige hacia la abertura: ahora sí pasa y la siguiente es otra compuerta.
  st.aimX = 0.6;
  st.aimY = 0;
  assert.ok(runUntil(sim, 1, (s) => s.passed === 1, 10, ev));
  assert.equal(st.collisions, 3);
  assert.equal(st.gatesWithRetry, 1);
  assert.equal(st.maxRetries, 3);
  assert.equal(st.gateRetries, 0);
  assert.notEqual(st.obs[0].id, 1000);
  const passEv = ev.find((e) => e.type === "pass");
  assert.equal(passEv.retries, 3);
  // Desglose por intento: 1 acierto de 4 intentos.
  const row = st.rows.find((r) => r.group === "Obstáculo" && r.label === "Abertura");
  assert.ok(row.total >= 4 && row.correct >= 1);
});

test("rebote: el tiempo perdido es la penalización (menos compuertas en el mismo tiempo)", () => {
  const fly = (crash) => {
    const sim = simWithGate(1);
    placeShip(sim.state, crash ? -0.6 : 0.6, 0);
    runUntil(sim, 1, (s) => s.collisions >= 1 || s.passed >= 1, 5);
    sim.state.aimX = 0.6;
    sim.state.aimY = 0;
    runUntil(sim, 1, (s) => s.passed >= 1, 10);
    return sim.state.t;
  };
  const clean = fly(false);
  const crashed = fly(true);
  assert.ok(crashed - clean > tu.TUNEL_BOUNCE.stopSec, `pierde tiempo: ${crashed - clean}`);
});

test("compuertas giratorias: la colisión usa el reloj de rotación escalado con la velocidad", () => {
  const sim = tu.createTunelSim({ seed: 5, tutorial: false, level: 3 });
  const st = sim.state;
  const p = tu.tunelLevel(3);
  sim.step(DT, 3);
  const r0 = st.rotT;
  st.speed = p.speedCap;
  sim.step(DT, 3);
  assert.ok(Math.abs(st.rotT - r0 - DT * (p.speedCap / p.baseSpeed)) < 1e-9);
  const spin = {
    id: 2000,
    kind: "rotacion",
    level: 3,
    s: st.sPos + 0.001,
    sequence: false,
    sectors: [{ center0: 0, aperture: deg(60), omega: deg(90) }],
    holes: [],
  };
  // Coloca la nave donde estará el hueco según rotT (no según t).
  st.obs.splice(0, 1, spin);
  const c = tu.sectorCenterAt(spin.sectors[0], st.rotT + DT * tu.rotationRate(st.speed, p));
  placeShip(st, Math.cos(c) * 0.6, Math.sin(c) * 0.6);
  sim.step(DT, 3);
  assert.equal(st.passed, 1);
  assert.equal(st.collisions, 0);
});

test("determinismo: misma seed + misma entrada = mismo vuelo; generador por seed", () => {
  const fly = (seed) => {
    const sim = tu.createTunelSim({ seed, tutorial: false, level: 1 });
    const st = sim.state;
    const trace = [];
    for (let i = 0; i < 60 * 120; i++) {
      const lvl = lv.examLevelAt((i * DT) / 60);
      if (i % 7 === 0) sim.moveAim(Math.sin(i * 0.01) * 0.02, Math.cos(i * 0.013) * 0.02);
      const ev = [];
      sim.step(DT, lvl, { vx: i % 300 < 50 ? 1 : 0, vy: 0 }, ev);
      for (const e of ev) trace.push([e.type, e.ob.id, +st.t.toFixed(4)]);
    }
    return { trace, passed: st.passed, collisions: st.collisions, s: st.sPos, speed: st.speed };
  };
  const a = fly(42);
  assert.deepEqual(a, fly(42));
  assert.notDeepEqual(a.trace, fly(43).trace);
  assert.ok(a.trace.length > 5);

  const levels = [1, 1, 2, 3, 3, 4, 5, 5, 6, 6, 2, 4];
  const run = (seed) => {
    const g = tu.createTunelGenerator(seed);
    return levels.map((l) => g.next(l));
  };
  assert.deepEqual(run(42), run(42));
  assert.notDeepEqual(run(42), run(43));
});

/** Piloto automático: apunta al centro de la abertura donde estará al llegar. */
function autopilot(sim) {
  const st = sim.state;
  const ob = st.obs[0];
  if (!ob) return;
  if (ob.holes.length > 0) {
    st.aimX = ob.holes[0].x;
    st.aimY = ob.holes[0].y;
    return;
  }
  const p = tu.tunelLevel(st.level);
  const tArr = Math.max(0, ob.s - st.sPos) / Math.max(1, st.speed);
  const c = tu.sectorCenterAt(ob.sectors[0], st.rotT + tArr * tu.rotationRate(st.speed, p));
  st.aimX = Math.cos(c) * 0.6;
  st.aimY = Math.sin(c) * 0.6;
}

test("examen: progresión de nivel por tiempo, velocidad arrastrada y crecimiento", () => {
  const total = 180;
  const sim = tu.createTunelSim({ seed: 11, tutorial: false, level: 1 });
  const st = sim.state;
  const seen = [];
  let prev = 1;
  for (let i = 0; i < total * 120; i++) {
    const lvl = lv.examLevelAt((i * DT) / total);
    autopilot(sim);
    sim.step(DT, lvl);
    assert.ok(st.level >= prev, "los niveles nunca retroceden");
    prev = st.level;
    if (seen[seen.length - 1] !== st.level) seen.push(st.level);
    const p = tu.tunelLevel(st.level);
    assert.ok(st.speed >= p.baseSpeed - 1e-9 && st.speed <= p.speedCap + 1e-9);
  }
  assert.deepEqual(seen, [1, 2, 3, 4, 5, 6]);
  assert.equal(st.maxLevel, 6);
  // Las compuertas se generan con el nivel vigente.
  const lvls = st.obs.map((o) => o.level);
  assert.ok(lvls.every((l) => l === 6));
  // Un buen piloto termina mucho más rápido de lo que empezó.
  assert.ok(st.peakSpeed >= tu.tunelLevel(6).speedCap - 1e-9);
  assert.ok(tu.speedKt(st.speed) > 2 * tu.speedKt(tu.tunelLevel(1).baseSpeed));
  assert.ok(st.passed > 80, `superadas ${st.passed}`);
  assert.equal(tu.scoreTunel(tu.tunelStatsOf(st)), 100);
  // Fases del examen (1→5 y reto final) según el tiempo.
  assert.equal(lv.examLevelAt(0), 1);
  assert.equal(lv.examLevelAt(0.5), 4);
  assert.equal(lv.examLevelAt(0.99), 6);
});

test("generador: tipos, aperturas y radios dentro del rango de cada nivel", () => {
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
      // Separación mínima: el retroceso nunca deja atrás la compuerta anterior.
      if (i > 0) assert.ok(ob.s - prevS >= p.seqGap - 1e-9);
      assert.ok(p.seqGap > tu.TUNEL_BOUNCE.distance + 1.5);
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
        assert.equal(ob.holes.length, p.holeCount);
        for (let a = 0; a < ob.holes.length; a++)
          for (let b = a + 1; b < ob.holes.length; b++) {
            const A = ob.holes[a];
            const B = ob.holes[b];
            assert.ok(Math.hypot(A.x - B.x, A.y - B.y) > A.r + B.r, "huecos sin solaparse");
          }
      }
    }
    if (level <= 2) {
      assert.ok(!kinds.has("rotacion") && !kinds.has("helice"), "sin rotaciones en L1-L2");
      assert.ok(kinds.has("huecos"), "tres huecos en niveles bajos");
    } else {
      assert.ok(kinds.has("rotacion"), `rotaciones en L${level}`);
    }
  }
  // Más aberturas en niveles bajos, menos y más pequeñas en los altos.
  assert.equal(tu.tunelLevel(1).holeCount, 3);
  assert.equal(tu.tunelLevel(5).holeCount, 2);
  assert.ok(tu.tunelLevel(6).holeR[1] < tu.tunelLevel(1).holeR[0]);
  assert.deepEqual([...tu.tunelLevel(1).apertureDeg], [160, 180]);
  assert.equal(tu.tunelLevel(5).apertureDeg[0], 90);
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

test("tutorial: recorrido fijo, lento, amplio y finito (termina al superarlo)", () => {
  const n = tu.TUNEL_TUTORIAL_COURSE.length;
  for (let i = 0; i < n; i++) {
    const ob = tu.tutorialObstacle(i);
    assert.equal(ob.id, i);
    for (const sec of ob.sectors) assert.ok(sec.aperture >= deg(170) - 1e-9);
    for (const h of ob.holes) assert.ok(h.r >= 0.4 && Math.hypot(h.x, h.y) + h.r <= 0.97);
  }
  assert.ok(tu.TUNEL_TUTORIAL_SPEED.baseSpeed < tu.tunelLevel(1).baseSpeed);
  const sim = tu.createTunelSim({ seed: 1, tutorial: true, level: 1 });
  const st = sim.state;
  let maxObs = 0;
  for (let i = 0; i < 120 * 120 && !st.courseDone; i++) {
    autopilot(sim);
    sim.step(DT, 1);
    maxObs = Math.max(maxObs, st.obs.length);
  }
  assert.ok(st.courseDone);
  assert.equal(st.passed, n);
  assert.equal(st.obs.length, 0);
  assert.ok(maxObs <= n);
  assert.ok(st.speed > tu.TUNEL_TUTORIAL_SPEED.baseSpeed, "la aceleración se nota");
  assert.ok(st.speed <= tu.TUNEL_TUTORIAL_SPEED.speedCap);
});

/* ───────────────────────────── Puntuación ────────────────────────────── */

test("puntuación: 0-100, superadas − choques respecto al objetivo", () => {
  const S = (passed, collisions, target) => tu.scoreTunel({ passed, collisions, target });
  assert.equal(S(0, 0, 0), 0);
  assert.equal(S(10, 0, 0), 0);
  assert.equal(S(50, 0, 100), 50);
  assert.equal(S(50, 10, 100), 40);
  assert.equal(S(500, 0, 100), 100);
  assert.equal(S(0, 50, 100), 0);
  assert.equal(S(5, 50, 100), 0);
  for (let i = 0; i < 200; i++) {
    const v = S(
      Math.floor(Math.random() * 300),
      Math.floor(Math.random() * 80),
      Math.random() * 150,
    );
    assert.ok(Number.isInteger(v) && v >= 0 && v <= 100);
  }
  // El objetivo se acumula por nivel y tiempo.
  const p1 = tu.tunelLevel(1);
  assert.ok(
    Math.abs(
      tu.targetRate(p1) -
        (p1.baseSpeed + tu.TUNEL_TARGET_SPEED_K * (p1.speedCap - p1.baseSpeed)) / p1.gap,
    ) < 1e-12,
  );
  const sim = tu.createTunelSim({ seed: 3, tutorial: false, level: 1 });
  for (let i = 0; i < 600; i++) sim.step(DT, 1);
  assert.ok(Math.abs(sim.state.target - 5 * tu.targetRate(p1)) < 1e-6);
});

test("AonOutcome: métricas del vuelo y desglose", () => {
  const stats = {
    passed: 60,
    collisions: 6,
    target: 80,
    flightSec: 180,
    peakSpeed: 9.2,
    speedTime: 180 * 6.5,
    bestStreak: 22,
    gatesWithRetry: 5,
    maxRetries: 2,
  };
  const rows = [
    { group: "Nivel", label: "Basic", correct: 15, total: 17 },
    { group: "Obstáculo", label: "Abertura", correct: 9, total: 12 },
  ];
  const out = tu.buildTunelOutcome({
    stats,
    durationSec: 180,
    levelReached: 6,
    interruptions: 1,
    rows,
  });
  assert.equal(out.total, 66);
  assert.equal(out.correct, 60);
  assert.equal(out.incorrect, 6);
  assert.equal(out.omitted, 0);
  assert.equal(out.score, tu.scoreTunel(stats));
  assert.equal(out.score, Math.round((100 * (60 - 6)) / 80));
  assert.equal(out.levelReached, 6);
  assert.equal(out.interruptions, 1);
  assert.deepEqual(out.breakdown, rows);
  const m = (k) => out.metrics.find((x) => x.key === k).value;
  assert.equal(m("passed"), "60");
  assert.equal(m("collisions"), "6");
  assert.equal(m("gates_per_min"), "20.0");
  assert.equal(m("peak_speed"), `${tu.speedKt(9.2)} kt`);
  assert.equal(m("avg_speed"), `${tu.speedKt(6.5)} kt`);
  assert.equal(m("best_streak"), "22");
  assert.equal(m("retries"), "5");
  assert.equal(m("level"), "Reto final");
  assert.equal(out.raw.gatesPerMin, 20);
  assert.equal(out.raw.peakSpeedKt, tu.speedKt(9.2));
});

/* ─────────────────────── Vista = colisión (compuertas) ───────────────── */

test("acelerador manual: acelera hasta el tope, frena hasta 0.6×base", () => {
  for (let level = 1; level <= 6; level++) {
    const p = tu.tunelLevel(level);
    const min = tu.minThrottleSpeed(p);
    assert.ok(Math.abs(min - p.baseSpeed * tu.TUNEL_THROTTLE.minFactor) < 1e-9);
    // Sin entrada no cambia nada.
    assert.equal(tu.speedWithThrottle(p.baseSpeed, 0, 0.1, p), p.baseSpeed);
    // Acelerar: de la base al tope en accelSec.
    let v = p.baseSpeed;
    for (let i = 0; i < Math.round(tu.TUNEL_THROTTLE.accelSec * 120) + 2; i++) {
      v = tu.speedWithThrottle(v, 1, 1 / 120, p);
    }
    assert.equal(v, p.speedCap);
    // Frenar: baja por debajo de la base, con suelo en el mínimo.
    for (let i = 0; i < 1200; i++) v = tu.speedWithThrottle(v, -1, 1 / 120, p);
    assert.ok(Math.abs(v - min) < 1e-9);
    // Paso limpio y choque desde una velocidad frenada no la suben a la base.
    assert.ok(Math.abs(tu.speedAfterPass(min, p) - (min + p.speedStep)) < 1e-9);
    assert.equal(tu.speedAfterCollision(min, p), min);
  }
  // En la simulación: input.throttle acelera / frena la velocidad nominal.
  const sim = tu.createTunelSim({ seed: 5, tutorial: false, level: 3 });
  const p3 = tu.tunelLevel(3);
  for (let i = 0; i < 60; i++) sim.step(1 / 120, 3, { vx: 0, vy: 0, throttle: 1 });
  assert.ok(sim.state.speed > p3.baseSpeed);
  assert.equal(sim.state.peakSpeed, sim.state.speed);
  for (let i = 0; i < 600; i++) sim.step(1 / 120, 3, { vx: 0, vy: 0, throttle: -1 });
  assert.ok(sim.state.speed < p3.baseSpeed);
});

test("la pared dibujada (gates.ts) es exactamente el complemento de las aberturas", () => {
  process.noDeprecation = true; // require("three") en CommonJS avisa de su deprecación
  const gates = load(path.join(repo, "src/components/aon/exercises/tunel/gates.ts"));
  const g = tu.createTunelGenerator(77);
  for (let i = 0; i < 120; i++) {
    const ob = g.next(1 + (i % 6));
    if (ob.sectors.length === 0) continue;
    const ref = ob.sectors[0].center0;
    const solid = gates.solidIntervals(ob.sectors, ref);
    for (const rotT of [0, 0.7, 3.1]) {
      const rot = tu.sectorCenterAt(ob.sectors[0], rotT); // rotación del rotor
      for (let k = 0; k < 72; k++) {
        const phi = (k / 72) * Math.PI * 2 + 0.013;
        const local = tu.wrapAngle(phi - rot);
        const inSolid = solid.some(([a0, a1]) => {
          for (const off of [-2 * Math.PI, 0, 2 * Math.PI]) {
            if (local + off > a0 + 1e-9 && local + off < a1 - 1e-9) return true;
          }
          return false;
        });
        const inOpen = ob.sectors.some(
          (sec) => tu.angDist(phi, tu.sectorCenterAt(sec, rotT)) < sec.aperture / 2 - 1e-9,
        );
        assert.equal(inSolid, !inOpen, `obstáculo ${ob.id} ángulo ${phi}`);
      }
    }
  }
});

console.log(`aon-tunel: ${passed} pruebas OK`);
