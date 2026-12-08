/**
 * Panel admin: clasificación de plan/fuente de cada estudiante y contadores del
 * resumen (src/lib/admin/student-status.ts). Debe usar la misma regla de Pro
 * que la app: admin || suscripción vigente || hasPaidAccess.
 */
const assert = require("node:assert/strict");
const path = require("node:path");
const { createRequire } = require("node:module");
const fs = require("node:fs");
const root = path.resolve(__dirname, "..");
const esbuild = process.env.FP_TEST_ESBUILD
  ? require(process.env.FP_TEST_ESBUILD)
  : createRequire(require.resolve("vite/package.json"))("esbuild");

(async () => {
  const bundled = await esbuild.build({
    stdin: {
      contents: `export * from "@/lib/admin/student-status"; export { hasPaidAccess } from "@/lib/access";`,
      resolveDir: root,
      loader: "ts",
    },
    tsconfig: path.join(root, "tsconfig.json"),
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    external: ["react"],
  });
  const mod = { exports: {} };
  new Function("module", "exports", "require", bundled.outputFiles[0].text)(
    mod,
    mod.exports,
    createRequire(path.join(root, "package.json")),
  );
  const m = mod.exports;
  // 3 dic 2026, 12:00 en CDMX (18:00Z).
  const NOW = Date.parse("2026-12-03T18:00:00Z");
  const DAY = 86_400_000;
  const iso = (ms) => new Date(ms).toISOString();
  const base = { id: "u1", role: "student", createdAt: iso(NOW - 30 * DAY), lastAccess: iso(NOW) };

  /* ───────── Suscripciones: réplica de has_active_subscription ───────── */
  const future = iso(NOW + 10 * DAY);
  const past = iso(NOW - DAY);
  assert.equal(
    m.subscriptionRowGrantsPro({ status: "active", current_period_end: future }, NOW),
    true,
  );
  assert.equal(
    m.subscriptionRowGrantsPro({ status: "active", current_period_end: null }, NOW),
    true,
  );
  assert.equal(
    m.subscriptionRowGrantsPro({ status: "active", current_period_end: past }, NOW),
    false,
  );
  assert.equal(
    m.subscriptionRowGrantsPro({ status: "trialing", current_period_end: future }, NOW),
    true,
  );
  assert.equal(
    m.subscriptionRowGrantsPro({ status: "canceled", current_period_end: future }, NOW),
    true,
    "cancelada conserva el periodo pagado",
  );
  assert.equal(
    m.subscriptionRowGrantsPro({ status: "canceled", current_period_end: null }, NOW),
    false,
  );
  assert.equal(
    m.subscriptionRowGrantsPro({ status: "past_due", current_period_end: future }, NOW),
    false,
    "past_due no cuenta (igual que la RPC)",
  );

  // Varias filas de la misma cuenta cuentan una vez; gana la vigente.
  const subs = m.summarizeSubscriptions(
    [
      {
        user_id: "a",
        status: "canceled",
        current_period_end: past,
        cancel_at_period_end: false,
        price_id: "p_m",
        created_at: "2026-11-01",
      },
      {
        user_id: "a",
        status: "active",
        current_period_end: future,
        cancel_at_period_end: false,
        price_id: "flightpath_pro_annual",
        created_at: "2026-10-01",
      },
      {
        user_id: "b",
        status: "past_due",
        current_period_end: future,
        cancel_at_period_end: false,
        price_id: "p_m",
        created_at: "2026-11-02",
      },
    ],
    NOW,
  );
  assert.equal(subs.size, 2);
  assert.equal(subs.get("a").grantsPro, true);
  assert.equal(subs.get("a").status, "active");
  assert.equal(subs.get("a").rows, 2);
  assert.equal(subs.get("b").grantsPro, false);

  /* ───────── Clasificación ───────── */
  const c = (u, sub) => m.classifyStudent({ ...base, ...u }, sub, NOW);

  // Prueba vencida NO es Pro aunque el perfil siga diciendo plan "paga".
  const trialExpired = c(
    {
      plan: "paga",
      accessStatus: "prueba",
      accessEnd: past,
      cupones: { "14FLYFREE": { canjeadoEn: iso(NOW - 15 * DAY), dias: 14 } },
    },
    null,
  );
  assert.equal(trialExpired.segment, "prueba_vencida");
  assert.equal(trialExpired.isPro, false);
  assert.equal(trialExpired.source, "cupon");
  assert.equal(trialExpired.daysLeft, -1);
  assert.equal(
    trialExpired.isPro,
    m.hasPaidAccess({ plan: "paga", accessStatus: "prueba", accessEnd: past }, NOW),
  );

  const trialActive = c(
    {
      plan: "paga",
      accessStatus: "prueba",
      accessEnd: iso(NOW + 5 * DAY + 1000),
      cupones: { YARIS: { canjeadoEn: iso(NOW) } },
    },
    null,
  );
  assert.equal(trialActive.segment, "prueba_activa");
  assert.equal(trialActive.isPro, true);
  assert.equal(trialActive.source, "cupon", "YARIS es el código anterior de 14FLYFREE");
  assert.equal(trialActive.daysLeft, 6);

  const trialByAdmin = c({ plan: "paga", accessStatus: "prueba", accessEnd: future }, null);
  assert.equal(trialByAdmin.source, "prueba_admin");

  // Stripe vs. otorgado por admin vs. perfil sin verificar.
  const sub = {
    grantsPro: true,
    status: "active",
    currentPeriodEnd: future,
    cancelAtPeriodEnd: false,
    priceId: "x",
    rows: 1,
  };
  assert.equal(c({ plan: "paga", accessStatus: "activo" }, sub).segment, "pro_stripe");
  const stripeBasicProfile = c({ plan: "basica", accessStatus: "activo" }, sub);
  assert.equal(
    stripeBasicProfile.segment,
    "pro_stripe",
    "la app da Pro con la suscripción aunque el perfil diga básica",
  );
  assert.equal(stripeBasicProfile.isPro, true);
  assert.equal(stripeBasicProfile.warnings.length, 1);

  const granted = c({ plan: "paga", accessStatus: "extendido", accessEnd: future }, null);
  assert.equal(granted.segment, "pro_admin");
  assert.equal(granted.source, "admin_grant");
  const grantedPast = c({ plan: "paga", accessStatus: "extendido", accessEnd: past }, null);
  assert.equal(grantedPast.isPro, true, "la app aún lo trata como Pro");
  assert.ok(grantedPast.warnings.some((w) => /vencimiento/.test(w)));

  const unverifiedKnown = c({ plan: "paga", accessStatus: "activo" }, null);
  assert.equal(unverifiedKnown.segment, "pro_sin_verificar");
  assert.equal(unverifiedKnown.warnings.length, 1, "Stripe consultado y sin suscripción → aviso");
  const unverifiedUnknown = c({ plan: "paga", accessStatus: "activo" }, undefined);
  assert.equal(unverifiedUnknown.segment, "pro_sin_verificar");
  assert.equal(unverifiedUnknown.warnings.length, 0, "sin datos de Stripe no se afirma nada");

  const pastDue = c(
    { plan: "paga", accessStatus: "activo" },
    { ...sub, grantsPro: false, status: "past_due" },
  );
  assert.ok(pastDue.warnings.some((w) => /past_due/.test(w)));

  assert.equal(c({ plan: "paga", accessStatus: "cancelado" }, null).segment, "cancelado_vencido");
  assert.equal(c({ plan: "paga", accessStatus: "vencido" }, null).isPro, false);
  assert.equal(c({ plan: "paga", accessStatus: "pausado" }, null).segment, "cancelado_vencido");
  assert.equal(c({ plan: "basica", accessStatus: "activo" }, null).segment, "basica");
  assert.equal(c({ plan: "basica" }, undefined).isPro, false);
  assert.equal(
    m.classifyStudent({ id: "adm", role: "admin", plan: "basica" }, null, NOW).segment,
    "admin",
  );

  /* ───────── Estado que escribe la admin ───────── */
  assert.equal(
    m.adminAccessStatusFor("paga"),
    "extendido",
    "un Pro dado a mano no se disfraza de Stripe",
  );
  assert.equal(m.adminAccessStatusFor("basica"), "activo");
  assert.equal(m.adminAccessStatusFor("paga", true), "prueba");

  /* ───────── Cupones e inscripción ───────── */
  const red = m.couponRedemptions({
    cupones: {
      YARIS: { canjeadoEn: "2026-10-01T00:00:00Z", dias: 14 },
      "14FLYFREE": { canjeadoEn: "2026-11-01T00:00:00Z", dias: 14 },
    },
  });
  assert.deepEqual(
    red.map((r) => r.code),
    ["14FLYFREE", "YARIS"],
  );
  assert.equal(red[1].legacy, true);
  assert.deepEqual(m.couponRedemptions({ cupones: null }), []);
  assert.deepEqual(m.couponRedemptions({}), []);
  assert.equal(m.enrollmentInfo({ inscripcionPagada: true }, NOW).label, "Cubierta");
  assert.equal(
    m.enrollmentInfo({}, NOW).label,
    "Sin cobro hoy",
    "promoción vigente hasta el 12 dic",
  );
  assert.equal(m.enrollmentInfo({}, Date.parse("2026-12-13T06:00:00Z")).label, "Pendiente");

  /* ───────── Próximo cargo (estimado) ───────── */
  assert.equal(m.nextCharge({ ...sub, priceId: "flightpath_pro_annual" }, NOW).amount.amount, 5000);
  assert.equal(m.nextCharge({ ...sub, priceId: "price_123" }, NOW).amount.amount, 500);
  assert.equal(m.nextCharge({ ...sub, cancelAtPeriodEnd: true }, NOW), null);
  assert.equal(m.nextCharge({ ...sub, status: "canceled" }, NOW), null);
  assert.equal(m.nextCharge(null, NOW), null);

  /* ───────── Días en CDMX ───────── */
  // 3 dic 03:00Z = 2 dic 21:00 en CDMX: es AYER, no hoy.
  assert.equal(m.mxDayKey("2026-12-03T03:00:00Z"), "2026-12-02");
  assert.equal(m.mxDaysAgo("2026-12-03T03:00:00Z", NOW), 1);
  assert.equal(m.mxDaysAgo("2026-12-03T07:00:00Z", NOW), 0);
  assert.equal(m.mxDaysAgo("", NOW), null);

  /* ───────── Contadores ───────── */
  const users = [
    { ...base, id: "s1", plan: "paga", accessStatus: "activo" },
    { ...base, id: "s1", plan: "paga", accessStatus: "activo" }, // duplicado
    {
      ...base,
      id: "s2",
      plan: "paga",
      accessStatus: "prueba",
      accessEnd: past,
      cupones: { "14FLYFREE": { canjeadoEn: iso(NOW - 20 * DAY) } },
      lastAccess: "2026-12-03T03:00:00Z",
    },
    {
      ...base,
      id: "s3",
      plan: "paga",
      accessStatus: "prueba",
      accessEnd: future,
      cupones: { "14FLYFREE": {} },
      createdAt: iso(NOW - 2 * DAY),
      lastAccess: iso(NOW - 8 * DAY),
    },
    {
      ...base,
      id: "s4",
      plan: "paga",
      accessStatus: "extendido",
      accessEnd: future,
      createdAt: "",
      lastAccess: "",
    },
    { ...base, id: "s5", plan: "basica", accessStatus: "activo" },
    { ...base, id: "s6", plan: "basica", accessStatus: "activo", deactivatedAt: iso(NOW) },
    { ...base, id: "ad", role: "admin", plan: "paga", accessStatus: "activo" },
  ];
  const subMap = new Map([["s1", sub]]);
  const k = m.computeStudentCounters(users, subMap, NOW);
  assert.equal(k.students, 5, "sin admin, sin duplicado, sin baja");
  assert.equal(k.deactivated, 1);
  assert.equal(k.pro, 3, "s1 Stripe + s3 prueba activa + s4 admin; s2 prueba vencida no");
  assert.equal(k.proStripe, 1);
  assert.equal(k.proAdmin, 1);
  assert.equal(k.pruebaActiva, 1);
  assert.equal(k.pruebaVencida, 1);
  assert.equal(k.basica, 1);
  assert.equal(k.activeToday, 2, "s1 y s5 hoy; s2 fue ayer en CDMX; s4 sin fecha no cuenta");
  assert.equal(k.activeWeek, 3);
  assert.equal(k.newWeek, 1);
  assert.equal(k.couponRedemptions, 2);
  assert.equal(k.stripeKnown, true);
  const kUnknown = m.computeStudentCounters(users, null, NOW);
  assert.equal(kUnknown.stripeKnown, false);
  assert.equal(kUnknown.proStripe, 0);
  assert.equal(kUnknown.proSinVerificar, 1);
  assert.equal(kUnknown.pro, 3, "el total Pro no depende de poder leer Stripe");

  /* ───────── Búsqueda y orden ───────── */
  assert.equal(m.matchesSearch("maria gonz", ["María González Ramírez", "x@y.com"]), true);
  assert.equal(m.matchesSearch("MARIA@", ["", "maria@email.com"]), true);
  assert.equal(m.matchesSearch("carlos", ["María"]), false);
  assert.equal(m.matchesSearch("   ", ["x"]), true);
  const rows = [
    { name: "B", createdAt: "2026-01-02", lastAccess: "", endsAt: "2026-12-10" },
    { name: "a", createdAt: "2026-01-03", lastAccess: "2026-12-01", endsAt: null },
    { name: "C", createdAt: "2026-01-01", lastAccess: "2026-12-02", endsAt: "2026-12-05" },
  ];
  const order = (key, dir) =>
    rows
      .slice()
      .sort((x, y) => m.compareStudents(x, y, key, dir))
      .map((r) => r.name);
  assert.deepEqual(order("registro", "desc"), ["a", "B", "C"]);
  assert.deepEqual(order("actividad", "desc"), ["C", "a", "B"], "sin fecha al final");
  assert.deepEqual(order("vencimiento", "asc"), ["C", "B", "a"], "sin vencimiento al final");
  assert.deepEqual(order("nombre", "asc"), ["a", "B", "C"]);

  /* ───────── Mejores scores por herramienta ───────── */
  const t = m.summarizeToolSessions([
    { mode: "practice", score: 91.4, date: "2026-11-01" },
    { mode: "exam", score: 70.6, date: "2026-11-05" },
    { mode: "simulacro", score: 80, date: "2026-11-03" },
  ]);
  assert.deepEqual(t, { sessions: 3, exams: 2, best: 91, bestExam: 80, last: "2026-11-05" });
  assert.deepEqual(m.summarizeToolSessions([]), {
    sessions: 0,
    exams: 0,
    best: null,
    bestExam: null,
    last: null,
  });

  /* ───────── Estado general (lista/alertas) con prueba vencida ───────── */
  const an = await esbuild.build({
    stdin: {
      contents: `export { studentGeneralState } from "@/lib/store/analytics";`,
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
        // Del store solo se necesita historial vacío: la etiqueta depende del perfil.
        name: "stub-store",
        setup(build) {
          build.onResolve({ filter: /^\.\/(domain|auth)$/ }, (args) =>
            args.importer.endsWith(path.join("store", "analytics.ts"))
              ? { path: args.path, namespace: "stub" }
              : undefined,
          );
          build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
            contents: `
              const none = () => [];
              export const getActivity = none, getBitacora = none, getClases = none,
                getClaseProgress = none, getFlashcards = none, getFlashSessions = none,
                getFlashStates = none, getQuizAttempts = none, getReports = none,
                getSimAttempts = none, getTemaProgress = none, getUsers = none;
              export const getStreak = () => 0, getStudyDays = () => ({}), getTotalStudyHours = () => 0;
            `,
            loader: "ts",
          }));
        },
      },
    ],
  });
  const amod = { exports: {} };
  new Function("module", "exports", "require", an.outputFiles[0].text)(
    amod,
    amod.exports,
    createRequire(path.join(root, "package.json")),
  );
  const gs = (u) =>
    amod.exports.studentGeneralState({
      id: "x",
      role: "student",
      lastAccess: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      fechaCiaac: null,
      deactivatedAt: null,
      ...u,
    });
  const ayer = new Date(Date.now() - DAY).toISOString();
  const manana = new Date(Date.now() + DAY).toISOString();
  assert.equal(gs({ plan: "paga", accessStatus: "prueba", accessEnd: ayer }), "Prueba vencida");
  assert.equal(gs({ plan: "paga", accessStatus: "prueba", accessEnd: manana }), "Acceso de prueba");
  assert.equal(gs({ plan: "paga", accessStatus: "cancelado" }), "Acceso cancelado");
  const shell = fs.readFileSync(path.join(root, "src/components/admin/AdminShell.tsx"), "utf8");
  assert.match(shell, /case "Prueba vencida":/, "AdminShell colorea la etiqueta nueva");
  assert.match(shell, /case "Acceso cancelado":/);

  /* ───────── Las pantallas admin no leen el plan crudo como "Pro" ───────── */
  for (const f of [
    "src/routes/admin/estudiantes/index.tsx",
    "src/routes/admin/estudiantes/vencimientos.tsx",
    "src/routes/admin/estudiantes/en-vivo.tsx",
    "src/routes/admin/comunicacion/avisos.tsx",
    "src/routes/admin/estudiantes/perfil.tsx",
  ]) {
    const src = fs.readFileSync(path.join(root, f), "utf8");
    // Única excepción: la etiqueta de respaldo cuando la cuenta no está cargada.
    const hits = src
      .split("\n")
      .filter((l) => /\.plan\s*===\s*"paga"/.test(l) && !/sin verificar/.test(l));
    assert.deepEqual(hits, [], `${f} decide "Pro" leyendo plan === "paga"`);
  }

  console.log(
    "PASS admin student status: Pro rule parity, sources, trials, counters (dedupe, admins, CDMX), search/sort, tool scores, expired-trial general state, no raw plan reads in admin screens.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
