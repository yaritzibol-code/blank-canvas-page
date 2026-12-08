/**
 * Ranking por ejercicio: lógica pura (sin Supabase).
 * Mejor intento por persona, sólo examen, versión del motor, desempates,
 * exclusión de admins, privacidad, mi zona, puntos para subir y cordura.
 */
const assert = require("node:assert/strict");
const path = require("node:path");
const { createRequire } = require("node:module");
const root = path.resolve(__dirname, "..");
const esbuild = process.env.FP_TEST_ESBUILD
  ? require(process.env.FP_TEST_ESBUILD)
  : createRequire(require.resolve("vite/package.json"))("esbuild");

(async () => {
  const bundled = await esbuild.build({
    stdin: {
      contents: `
        export * from "@/lib/fp/exercise-ranking";
        export * from "@/lib/fp/community-display";
        export { AON_ENGINE_VERSION } from "@/modules/aon/config";
        export { COMPASS_MODULE_VERSION, COMPASS_SCORING_VERSION } from "@/modules/compass/config";
      `,
      resolveDir: root,
      loader: "ts",
    },
    tsconfig: path.join(root, "tsconfig.json"),
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    // El módulo puro no debe arrastrar servidor ni React.
    plugins: [
      {
        name: "solo-puro",
        setup(b) {
          b.onResolve(
            { filter: /client\.server|auth-middleware|@tanstack|^react$|supabase-js/ },
            (a) => {
              throw new Error(`Import no puro en el ranking: ${a.path} (desde ${a.importer})`);
            },
          );
        },
      },
    ],
  });
  const mod = { exports: {} };
  new Function("module", "exports", "require", bundled.outputFiles[0].text)(
    mod,
    mod.exports,
    createRequire(path.join(root, "package.json")),
  );
  const m = mod.exports;
  const NOW = Date.parse("2026-12-01T12:00:00Z");
  const D = (h) => new Date(NOW - h * 3600_000).toISOString();
  const V = m.AON_ENGINE_VERSION;

  const aon = (userId, o = {}) => ({
    id: `aon-${Math.random()}`,
    userId,
    date: D(5),
    exerciseId: "calculos",
    mode: "exam",
    level: 0,
    engineVersion: V,
    score: 70,
    correct: 14,
    incorrect: 4,
    omitted: 2,
    total: 20,
    durationSec: 600,
    ...o,
  });
  const row = (user_id, data) => ({ user_id, data });

  /* ───────── Catálogo y entrada ───────── */
  assert.deepEqual(
    m.exerciseOptions("english").map((e) => e.id),
    ["atc", "completion", "definitions", "grouping", "spelling", "mock"],
  );
  assert.equal(m.exerciseOptions("aon").length, 10);
  assert.equal(m.exerciseName("compass", "calculo"), "Cálculo");
  assert.equal(m.exerciseName("english", "mock"), "Full Mock Test");
  assert.deepEqual(m.parseLeaderboardInput({ module: "aon", exerciseId: "calculos" }), {
    module: "aon",
    exerciseId: "calculos",
  });
  assert.deepEqual(
    m.parseLeaderboardInput({ module: "english", exerciseId: "mock", limit: 99, fresh: true }),
    {
      module: "english",
      exerciseId: "mock",
      limit: 25,
      fresh: true,
    },
  );
  assert.throws(
    () => m.parseLeaderboardInput({ module: "aon", exerciseId: "mock" }),
    /desconocido/,
  );
  assert.throws(
    () => m.parseLeaderboardInput({ module: "compass", exerciseId: "calculos" }),
    /desconocido/,
  );
  assert.throws(() => m.parseLeaderboardInput({ module: "rtari", exerciseId: "x" }), /inválido/);
  assert.throws(() =>
    m.parseLeaderboardInput({ module: "aon", exerciseId: "calculos", limit: "5" }),
  );
  assert.throws(() => m.parseLeaderboardInput(null));

  /* ───────── Mejor intento por persona + sólo examen + versión ───────── */
  const rows = [
    row("u1", [
      aon("u1", { score: 60 }),
      aon("u1", { score: 82 }),
      aon("u1", { score: 99, mode: "practice", level: 3 }), // práctica: no cuenta
      aon("u1", { score: 100, engineVersion: V - 1 }), // motor viejo: no cuenta
      aon("u1", { score: 95, exerciseId: "conteo" }), // otro ejercicio
    ]),
    row("u2", [aon("u2", { score: 90 })]),
    row("u3", [aon("u3", { score: 99, mode: "practice" })]), // sólo práctica: fuera
  ];
  const idx = m.buildBestIndex("aon", rows, NOW);
  const calc = idx.get("calculos");
  assert.equal(calc.size, 2, "u3 sólo tiene práctica");
  assert.equal(calc.get("u1").score, 82, "mejor examen de u1 con el motor vigente");
  assert.equal(idx.get("conteo").get("u1").score, 95);
  const r1 = m.rankAttempts(calc.values(), new Set());
  assert.deepEqual(
    r1.map((r) => [r.userId, r.posicion]),
    [
      ["u2", 1],
      ["u1", 2],
    ],
  );

  /* ───────── Desempates: menos tiempo, luego quien lo logró primero ───────── */
  const tie = m
    .buildBestIndex(
      "aon",
      [
        row("a", [aon("a", { score: 80, durationSec: 500, date: D(1) })]),
        row("b", [aon("b", { score: 80, durationSec: 450, date: D(1) })]),
        row("c", [aon("c", { score: 80, durationSec: 500, date: D(30) })]),
        // Mismo usuario: dos 80, cuenta el más rápido.
        row("d", [
          aon("d", { score: 80, durationSec: 700 }),
          aon("d", { score: 80, durationSec: 520 }),
        ]),
      ],
      NOW,
    )
    .get("calculos");
  assert.equal(tie.get("d").durationSec, 520);
  assert.deepEqual(
    m.rankAttempts(tie.values(), new Set()).map((r) => r.userId),
    ["b", "c", "a", "d"],
  );

  /* ───────── Inglés (incluye mock) y COMPASS (examen + versiones) ───────── */
  const eng = (userId, o) => ({
    userId,
    date: D(2),
    exerciseId: "mock",
    mode: "exam",
    level: 0,
    score: 70,
    correct: 7,
    incorrect: 2,
    omitted: 1,
    total: 10,
    durationSec: 900,
    ...o,
  });
  const engIdx = m.buildBestIndex(
    "english",
    [row("e1", [eng("e1", {}), eng("e1", { mode: "practice", score: 100 })])],
    NOW,
  );
  assert.equal(engIdx.get("mock").get("e1").score, 70);
  const cps = (userId, o) => ({
    userId,
    date: D(2),
    moduleId: "calculo",
    mode: "examen",
    level: 3,
    moduleVersion: m.COMPASS_MODULE_VERSION,
    scoringVersion: m.COMPASS_SCORING_VERSION,
    durationSec: 300,
    score: 66,
    raw: { total: 8, correct: 6, omitted: 1 },
    ...o,
  });
  const cIdx = m.buildBestIndex(
    "compass",
    [
      row("c1", [
        cps("c1", {}),
        cps("c1", { mode: "simulacro", score: 99 }),
        cps("c1", { mode: "practica", score: 98 }),
      ]),
      row("c2", [cps("c2", { score: 90, scoringVersion: m.COMPASS_SCORING_VERSION - 1 })]),
      row("c3", [cps("c3", { score: 90, moduleVersion: m.COMPASS_MODULE_VERSION - 1 })]),
      row("c4", [cps("c4", { score: 95, raw: { total: 8, correct: 8, omitted: 3 } })]), // imposible
      row("c5", [
        {
          ...cps("c5", { moduleId: "slalom" }),
          raw: { gatesTotal: 10, gatesClean: 9, gatesTouch: 2, gatesMiss: 0 },
        },
      ]), // imposible
    ],
    NOW,
  );
  assert.deepEqual([...cIdx.get("calculo").keys()], ["c1"]);
  assert.equal(cIdx.get("calculo").get("c1").score, 66, "simulacro y práctica no cuentan");
  assert.equal(cIdx.get("slalom"), undefined);

  /* ───────── Cordura ───────── */
  const s = (o) => m.sanitizeAttempt("aon", "calculos", "u9", aon("u9", o), NOW);
  assert.ok(s({}));
  assert.equal(s({ score: 101 }), null);
  assert.equal(s({ score: -1 }), null);
  assert.equal(s({ score: "90" }), null);
  assert.equal(s({ score: NaN }), null);
  assert.equal(s({ durationSec: 0 }), null);
  assert.equal(s({ durationSec: -5 }), null);
  assert.equal(s({ durationSec: 99999 }), null);
  assert.equal(s({ date: "ayer" }), null);
  assert.equal(s({ date: new Date(NOW + 86_400_000).toISOString() }), null, "fecha futura");
  assert.equal(s({ date: "2019-01-01T00:00:00Z" }), null, "fecha implausible");
  assert.ok(s({ date: new Date(NOW + 60_000).toISOString() }), "un minuto de desfase se tolera");
  assert.equal(s({ correct: 15, incorrect: 4, omitted: 2, total: 20 }), null, "c+i+o > total");
  assert.equal(s({ correct: 1.5 }), null);
  assert.equal(s({ correct: -1 }), null);
  assert.equal(
    m.sanitizeAttempt("aon", "calculos", "u9", aon("intruso"), NOW),
    null,
    "un registro ajeno dentro de mi fila no cuenta",
  );
  assert.equal(m.sanitizeAttempt("aon", "calculos", "u9", null, NOW), null);
  assert.equal(m.buildBestIndex("aon", [row("x", "no-array"), row("", [aon("")])], NOW).size, 0);

  /* ───────── Admins fuera ───────── */
  const conAdmin = m.rankAttempts(calc.values(), new Set(["u2"]));
  assert.deepEqual(
    conAdmin.map((r) => [r.userId, r.posicion]),
    [["u1", 1]],
  );

  /* ───────── Privacidad ───────── */
  const fotos = new Map([
    ["pub/avatar.jpg", "https://firmada/pub"],
    ["anon/avatar.jpg", "https://firmada/anon"],
  ]);
  const pub = {
    user_id: "pub",
    nombre: "Ana Ruiz",
    folio: "FP-AAAAA",
    callsign: "Cirro Vega #1111",
    privacidad: "nombre",
    avatar: "pub/avatar.jpg",
  };
  const anon = {
    user_id: "anon",
    nombre: "Luis Secreto",
    folio: "FP-BBBBB",
    callsign: "Nimbo Rigel #2222",
    privacidad: "folio",
    avatar: "anon/avatar.jpg",
  };
  const p1 = m.identidadPublica(pub, "otro", fotos);
  assert.equal(p1.display, "Ana Ruiz");
  assert.equal(p1.anonimo, false);
  assert.equal(p1.avatarUrl, "https://firmada/pub");
  const p2 = m.identidadPublica(anon, "otro", fotos);
  assert.equal(p2.display, "Nimbo Rigel #2222");
  assert.equal(p2.anonimo, true);
  assert.equal(p2.avatarUrl, null, "sin foto para quien es anónimo");
  assert.ok(!JSON.stringify(p2).includes("Luis"), "el nombre no viaja");
  assert.equal(m.identidadPublica({ ...anon, callsign: null }, "otro", fotos).display, "FP-BBBBB");
  assert.deepEqual(m.rutasAvatarPublicas([pub, anon, { ...pub, user_id: "x" }]), [
    "pub/avatar.jpg",
  ]);
  const def = m.identidadPorDefecto("sin-perfil", "Nombre Real");
  const p3 = m.identidadPublica(def, "otro", fotos);
  assert.equal(p3.anonimo, true, "sin perfil de Comunidad: anónimo por defecto");
  assert.notEqual(p3.display, "Nombre Real");
  assert.match(p3.display, /#\d{4}$/);

  /* ───────── Mi zona, total y puntos para subir ───────── */
  const many = [];
  for (let i = 0; i < 20; i++) {
    const id = `p${String(i).padStart(2, "0")}`;
    many.push(row(id, [aon(id, { score: 95 - i * 2 })]));
  }
  many.push(row("adm", [aon("adm", { score: 100 })]));
  const ranked = m.rankAttempts(
    m.buildBestIndex("aon", many, NOW).get("calculos").values(),
    new Set(["adm"]),
  );
  assert.equal(ranked.length, 20);
  const viewer = "p14"; // posición 15, score 67
  const ids = m.visibleUserIds(ranked, viewer, 10);
  assert.deepEqual(ids.slice(10), ["p12", "p13", "p14", "p15", "p16"]);
  const identidades = new Map(
    ids.map((id) => [id, { ...anon, user_id: id, callsign: `Cs ${id}` }]),
  );
  identidades.set("p00", { ...pub, user_id: "p00" });
  const lb = m.buildLeaderboard({
    module: "aon",
    exerciseId: "calculos",
    ranked,
    viewerId: viewer,
    limit: 10,
    identidades,
    fotos,
    esAdmin: false,
    nowMs: NOW,
  });
  assert.equal(lb.top.length, 10);
  assert.equal(lb.total, 20);
  assert.equal(lb.miPosicion, 15);
  assert.equal(lb.miMejor, 67);
  assert.equal(lb.posicionArriba, 14);
  assert.equal(lb.faltan, 3, "69 - 67 + 1 para superar");
  assert.deepEqual(
    lb.yo.map((r) => r.posicion),
    [13, 14, 15, 16, 17],
  );
  assert.equal(lb.yo.filter((r) => r.esYo).length, 1);
  assert.equal(lb.yo[2].esYo, true);
  assert.equal(lb.top[0].display, "Ana Ruiz");
  assert.equal(lb.top[0].avatarUrl, "https://firmada/pub");
  assert.equal(lb.top[1].anonimo, true);
  assert.equal(lb.top[1].avatarUrl, null);
  assert.equal(
    lb.top.some((r) => r.userId === "adm"),
    false,
    "admin excluido",
  );
  assert.equal(lb.disponible, true);
  // Dentro del top: sin zona aparte.
  const lbTop = m.buildLeaderboard({
    module: "aon",
    exerciseId: "calculos",
    ranked,
    viewerId: "p02",
    identidades: new Map(),
    esAdmin: false,
    nowMs: NOW,
  });
  assert.deepEqual(lbTop.yo, []);
  assert.equal(lbTop.miPosicion, 3);
  assert.equal(lbTop.faltan, 3);
  assert.equal(lbTop.top.find((r) => r.esYo).posicion, 3);
  // Primer lugar: nada que alcanzar.
  const lb1 = m.buildLeaderboard({
    module: "aon",
    exerciseId: "calculos",
    ranked,
    viewerId: "p00",
    identidades: new Map(),
    esAdmin: false,
    nowMs: NOW,
  });
  assert.equal(lb1.faltan, null);
  assert.equal(lb1.posicionArriba, null);
  // Empate en puntos (perdió por tiempo): 1 punto lo sube.
  const tr = m.rankAttempts(tie.values(), new Set());
  assert.equal(
    m.buildLeaderboard({
      module: "aon",
      exerciseId: "calculos",
      ranked: tr,
      viewerId: "c",
      identidades: new Map(),
      esAdmin: false,
      nowMs: NOW,
    }).faltan,
    1,
  );
  // Admin: no aparece, pero conoce su mejor marca.
  const lbAdm = m.buildLeaderboard({
    module: "aon",
    exerciseId: "calculos",
    ranked,
    viewerId: "adm",
    identidades: new Map(),
    esAdmin: true,
    miMejorPropio: { userId: "adm", score: 100, durationSec: 1, date: D(1) },
    nowMs: NOW,
  });
  assert.equal(lbAdm.miPosicion, null);
  assert.equal(lbAdm.miMejor, 100);
  assert.equal(lbAdm.esAdmin, true);
  // Ranking vacío.
  const vacio = m.buildLeaderboard({
    module: "english",
    exerciseId: "atc",
    ranked: [],
    viewerId: "x",
    identidades: new Map(),
    esAdmin: false,
    nowMs: NOW,
  });
  assert.equal(vacio.total, 0);
  assert.equal(vacio.miPosicion, null);
  assert.equal(m.leaderboardNoDisponible("aon", "calculos").disponible, false);

  /* ───────── Caché: mi fila en vivo encima ───────── */
  const cache = m.buildBestIndex("aon", rows, NOW);
  const nuevo = m.overlayUser(cache, "aon", "u1", row("u1", [aon("u1", { score: 97 })]), NOW);
  assert.equal(nuevo.get("calculos").get("u1").score, 97, "mi intento nuevo no lo tapa la caché");
  assert.equal(nuevo.get("conteo").has("u1"), false, "se reemplaza todo lo mío");
  assert.equal(cache.get("calculos").get("u1").score, 82, "la caché original no se muta");
  assert.equal(nuevo.get("calculos").get("u2").score, 90);
  const sinFila = m.overlayUser(cache, "aon", "u2", null, NOW);
  assert.equal(sinFila.get("calculos").has("u2"), false);

  console.log("exercise-ranking: OK");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
