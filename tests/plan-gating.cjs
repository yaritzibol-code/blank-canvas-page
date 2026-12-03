/**
 * Candados del plan Básica (gratis): pool fijo de preguntas, Inglés ·
 * Exercises, AON y COMPASS. Pro (incluida la prueba de 14 días vigente) y
 * admin conservan todo.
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
      contents: `export * from "@/lib/store/gating";`,
      resolveDir: root,
      loader: "ts",
    },
    tsconfig: path.join(root, "tsconfig.json"),
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    external: ["react"],
    logLevel: "silent",
    plugins: [
      {
        // `gating.ts` sólo usa del store el historial (simuladores, clases);
        // las reglas que se prueban aquí son puras, así que se sustituye.
        name: "stub-domain",
        setup(build) {
          build.onResolve({ filter: /^\.\/domain$/ }, (args) =>
            args.importer.endsWith(path.join("store", "gating.ts"))
              ? { path: "domain-stub", namespace: "stub" }
              : undefined,
          );
          build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
            contents: `
              export const getClases = () => [];
              export const getClaseProgress = () => [];
              export const getTemaProgress = () => [];
              export const getSimAttempts = () => [];
              export const logActivity = () => {};
            `,
            loader: "ts",
          }));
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
  const g = mod.exports;
  const DAY = 86_400_000;

  const free = { id: "u_free", role: "student", plan: "basica", accessStatus: "activo" };
  const pro = { id: "u_pro", role: "student", plan: "paga", accessStatus: "activo" };
  const admin = { id: "u_admin", role: "admin", plan: "basica" };
  const trial = {
    id: "u_trial",
    role: "student",
    plan: "paga",
    accessStatus: "prueba",
    accessEnd: new Date(Date.now() + 5 * DAY).toISOString(),
  };
  const expiredTrial = {
    ...trial,
    id: "u_old",
    accessEnd: new Date(Date.now() - DAY).toISOString(),
  };
  const fullAccess = [pro, admin, trial];

  /* ───────── Constantes centralizadas ───────── */
  assert.equal(g.BASICA_QUESTIONS_PER_MATERIA, 10);
  assert.equal(g.BASICA_ENGLISH_MAX_LEVEL, 1);
  assert.equal(g.BASICA_AON_MAX_LEVEL, 1);
  assert.equal(g.BASICA_COMPASS_MAX_LEVEL, 1);

  /* ───────── Inglés · Exercises ───────── */
  const en = (user, mode, level) => g.canStartEnglish({ user, mode, level }).allowed;
  assert.equal(en(free, "practice", 1), true, "Básica: Practice Level 1");
  for (const lvl of [2, 3, 4, 5])
    assert.equal(en(free, "practice", lvl), false, `Básica: Level ${lvl}`);
  assert.equal(en(free, "practice", 0), false, "nivel inválido");
  assert.equal(en(free, "practice", 1.5), false, "nivel no entero");
  assert.equal(en(free, "practice", undefined), false, "sin nivel");
  assert.equal(en(free, "exam", 1), false, "Básica: Exam bloqueado");
  assert.equal(en(free, "mock", 1), false, "Básica: Full Mock Test bloqueado");
  assert.equal(en(expiredTrial, "practice", 2), false, "prueba vencida = Básica");
  assert.equal(en(expiredTrial, "exam"), false);
  assert.equal(en(null, "practice", 1), false, "sin sesión");
  for (const u of fullAccess) {
    for (const lvl of [1, 2, 3, 4, 5])
      assert.equal(en(u, "practice", lvl), true, `${u.id} L${lvl}`);
    assert.equal(en(u, "exam", 0), true, `${u.id} exam`);
    assert.equal(en(u, "mock"), true, `${u.id} mock`);
  }
  assert.match(g.canStartEnglish({ user: free, mode: "exam" }).reason, /Pro/);

  /* ───────── AON ───────── */
  const aon = (user, mode, level) => g.canStartAon({ user, mode, level }).allowed;
  assert.equal(aon(free, "practice", 1), true, "Básica: Práctica Nivel 1");
  for (const lvl of [2, 3, 4, 5])
    assert.equal(aon(free, "practice", lvl), false, `Básica: Nivel ${lvl}`);
  assert.equal(aon(free, "practice", 0), false);
  assert.equal(aon(free, "exam", 0), false, "Básica: Examen bloqueado");
  assert.equal(aon(free, "exam", 1), false);
  assert.equal(aon(expiredTrial, "exam"), false);
  assert.equal(aon(null, "practice", 1), false);
  for (const u of fullAccess) {
    for (const lvl of [1, 2, 3, 4, 5])
      assert.equal(aon(u, "practice", lvl), true, `${u.id} N${lvl}`);
    assert.equal(aon(u, "exam", 0), true, `${u.id} examen`);
  }

  /* ───────── COMPASS ───────── */
  const cx = (user, mode, level) => g.canStartCompass({ user, mode, level }).allowed;
  assert.equal(cx(free, "practica", 1), true);
  for (const lvl of [2, 3, 4, 5]) assert.equal(cx(free, "practica", lvl), false);
  assert.equal(cx(free, "examen", 1), false);
  assert.equal(cx(free, "examen", 3), false);
  assert.equal(cx(free, "simulacro", 1), false);
  for (const u of fullAccess) {
    for (const lvl of [1, 2, 3, 4, 5]) assert.equal(cx(u, "practica", lvl), true);
    assert.equal(cx(u, "examen", 3), true);
    assert.equal(cx(u, "simulacro", 2), true);
  }

  /* ───────── Nivel máximo ───────── */
  assert.equal(g.maxPlanLevel(free, 1), 1);
  assert.equal(g.maxPlanLevel(pro, 1), Infinity);
  assert.equal(g.maxPlanLevel(trial, 1), Infinity);
  assert.equal(g.maxPlanLevel(expiredTrial, 1), 1);

  /* ───────── Prueba vencida = Básica en cada candado ───────── */
  const basicaLike = [free, expiredTrial];
  for (const u of basicaLike) {
    assert.equal(g.isPaid(u), false, `${u.id} isPaid`);
    assert.equal(g.canUseAI(u), false, `${u.id} canUseAI`);
    assert.equal(en(u, "practice", 1), true, `${u.id} Inglés L1`);
    for (const lvl of [2, 3, 4, 5])
      assert.equal(en(u, "practice", lvl), false, `${u.id} Inglés L${lvl}`);
    assert.equal(en(u, "exam", 1), false, `${u.id} Inglés exam`);
    assert.equal(en(u, "mock"), false, `${u.id} Inglés mock`);
    assert.equal(aon(u, "practice", 1), true, `${u.id} AON N1`);
    for (const lvl of [2, 3, 4, 5])
      assert.equal(aon(u, "practice", lvl), false, `${u.id} AON N${lvl}`);
    assert.equal(aon(u, "exam", 1), false, `${u.id} AON examen`);
    assert.equal(cx(u, "practica", 1), true, `${u.id} COMPASS N1`);
    for (const lvl of [2, 3, 4, 5])
      assert.equal(cx(u, "practica", lvl), false, `${u.id} COMPASS N${lvl}`);
    assert.equal(cx(u, "examen", 1), false, `${u.id} COMPASS examen`);
    assert.equal(cx(u, "simulacro", 1), false, `${u.id} COMPASS simulacro`);
    // Simulador: cuenta contra el tope mensual (el historial del stub está vacío).
    const sim = g.canStartSimulator(u);
    assert.equal(sim.allowed, true, `${u.id} 1.er simulador del mes`);
    assert.equal(sim.limit, g.BASICA_SIMS_PER_MONTH, `${u.id} simulador con tope`);
    assert.equal(g.temaLockState(u, ["t1", "t2"], "t2"), "locked_plan", `${u.id} LP tema 2`);
  }
  for (const u of fullAccess) {
    assert.equal(g.isPaid(u), true, `${u.id} isPaid`);
    assert.equal(g.canUseAI(u), true, `${u.id} canUseAI`);
    const sim = g.canStartSimulator(u);
    assert.equal(sim.allowed, true);
    assert.equal(sim.limit, undefined, `${u.id} simulador sin tope`);
  }
  assert.equal(g.canStartSimulator(null).allowed, false);

  /* ───────── Nombre del plan que se muestra ───────── */
  assert.equal(g.planLabel(null), "");
  assert.equal(g.planLabel({ ...free, planNombre: "Básica (gratis)" }), "Básica (gratis)");
  assert.equal(g.planLabel({ ...pro, planNombre: "Pro Anual" }), "Pro Anual");
  assert.equal(g.planLabel({ ...trial, planNombre: "Acceso de prueba" }), "Acceso de prueba");
  assert.equal(
    g.planLabel({ ...expiredTrial, planNombre: "Acceso de prueba" }),
    g.BASICA_PLAN_LABEL,
    "la prueba vencida ya no se anuncia como acceso de prueba",
  );
  assert.equal(g.planLabel({ ...admin, planNombre: "Administradora" }), "Administradora");
  assert.equal(g.planLabel({ ...admin, planNombre: "" }), "Administradora");

  /* ───────── Pool fijo de preguntas ───────── */
  const q = (id, materia, fuente) => ({ id, materia, ...(fuente ? { fuente } : {}) });
  const bank = [];
  for (let i = 30; i >= 1; i--)
    bank.push(q(`q_seed_${String(i).padStart(3, "0")}`, "aerodinamica"));
  for (let i = 1; i <= 4; i++) bank.push(q(`q_seed_m${i}`, "medicina"));
  for (let i = 25; i >= 1; i--)
    bank.push(q(`q_la_atp_${String(i).padStart(3, "0")}`, "aerodinamica", "ATP"));
  for (let i = 1; i <= 15; i++)
    bank.push(q(`q_la_jepp_${String(i).padStart(3, "0")}`, "navegacion", "JEPP"));
  const pool = g.basicaPool(bank, g.basicaPoolGroup);
  const ids = (list, pred) => list.filter(pred).map((x) => x.id);
  // 10 por materia CIAAC, 10 por manual de Línea Aérea (aunque comparta materia).
  assert.equal(ids(pool, (x) => !x.fuente && x.materia === "aerodinamica").length, 10);
  assert.equal(
    ids(pool, (x) => !x.fuente && x.materia === "medicina").length,
    4,
    "materia con menos de 10",
  );
  assert.equal(ids(pool, (x) => x.fuente === "ATP").length, 10);
  assert.equal(ids(pool, (x) => x.fuente === "JEPP").length, 10);
  // Siempre las primeras por id, sin importar el orden de entrada.
  assert.deepEqual(
    ids(pool, (x) => x.fuente === "ATP"),
    Array.from({ length: 10 }, (_, i) => `q_la_atp_${String(i + 1).padStart(3, "0")}`),
  );
  const shuffled = bank.slice().sort(() => Math.random() - 0.5);
  assert.deepEqual(
    g
      .basicaPool(shuffled, g.basicaPoolGroup)
      .map((x) => x.id)
      .sort(),
    pool.map((x) => x.id).sort(),
    "el pool no depende del orden ni de la semilla",
  );
  // Un subconjunto (p. ej. otro capítulo o filtro) nunca saca preguntas fuera del pool.
  const poolIds = new Set(pool.map((x) => x.id));
  const atpPool = g.basicaPool(
    bank.filter((x) => x.fuente === "ATP"),
    g.basicaPoolGroup,
  );
  assert.ok(atpPool.every((x) => poolIds.has(x.id)));
  assert.equal(
    g.basicaPool(bank, g.basicaPoolGroup, 2).filter((x) => x.fuente === "JEPP").length,
    2,
  );
  assert.equal(g.basicaPoolGroup({ materia: "medicina" }), "ciaac:medicina");
  assert.equal(g.basicaPoolGroup({ materia: "medicina", fuente: "LAOF" }), "la:LAOF");

  console.log("plan-gating: ok");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
