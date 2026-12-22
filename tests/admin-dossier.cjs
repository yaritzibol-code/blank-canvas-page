/**
 * Expediente del estudiante (src/lib/admin/dossier.ts): normalización de
 * `user_state` (filtro por usuario, recortes y topes), tiempo por página,
 * sesiones de navegación, línea de tiempo unificada, filtros y KPIs.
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
    stdin: { contents: `export * from "@/lib/admin/dossier";`, resolveDir: root, loader: "ts" },
    tsconfig: path.join(root, "tsconfig.json"),
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
  });
  const mod = { exports: {} };
  new Function("module", "exports", "require", bundled.outputFiles[0].text)(
    mod,
    mod.exports,
    createRequire(path.join(root, "package.json")),
  );
  const m = mod.exports;
  const U = "11111111-1111-1111-1111-111111111111";
  const OTHER = "22222222-2222-2222-2222-222222222222";
  const NOW = Date.parse("2026-12-08T18:00:00Z");
  const iso = (minsAgo) => new Date(NOW - minsAgo * 60000).toISOString();

  /* ───────── Formato ───────── */
  assert.equal(m.fmtSecs(45), "45 s");
  assert.equal(m.fmtSecs(200), "3 min 20 s");
  assert.equal(m.fmtSecs(180), "3 min");
  assert.equal(m.fmtSecs(3900), "1 h 05 min");
  assert.equal(m.fmtSecs(null), "—");
  assert.equal(m.clip("abcdef", 3), "abc…");
  assert.equal(m.clip(undefined, 3), "");
  assert.equal(m.scoreTone(85), "success");
  assert.equal(m.scoreTone(60), "warning");
  assert.equal(m.scoreTone(10), "danger");
  assert.equal(m.scoreTone(null), "neutral");
  assert.equal(m.icaoTone(4), "success");
  assert.equal(m.icaoTone(3), "warning");
  assert.equal(m.icaoTone(2), "danger");
  assert.equal(m.compassModeLabel("examen", 0), "Examen");
  assert.equal(m.compassModeLabel("practica", 3), "Práctica nivel 3");

  /* ───────── Pantallas ───────── */
  assert.equal(m.cleanPath("/dashboard/aon/?x=1#y"), "/dashboard/aon");
  assert.equal(m.cleanPath(""), "/");
  assert.equal(m.screenName("/dashboard", "Dashboard"), "Dashboard");
  assert.equal(
    m.screenName("/dashboard/materias/meteorologia", "Detalle de materia"),
    "Detalle de materia · Meteorologia",
  );
  assert.equal(m.screenName("/dashboard/aon", "/dashboard/aon"), "Dashboard · AON");
  assert.equal(m.sectionName("/dashboard/rtari", ""), "RTARI");
  assert.equal(m.sectionName("/dashboard", ""), "Dashboard");
  assert.equal(m.sectionName("/cuestionario?m=x", "Cuestionario"), "Cuestionario");

  /* ───────── normalizeUserState ───────── */
  const quizzes = Array.from({ length: 405 }, (_, i) => ({
    id: `q${i}`,
    userId: U,
    date: iso(i * 60),
    materias: ["meteorologia"],
    total: 10,
    correct: 7,
    durationMin: 5,
    porMateria: {},
  }));
  const st = m.normalizeUserState(U, [
    {
      collection: "quiz_attempts",
      data: [...quizzes, { id: "ajeno", userId: OTHER, date: iso(1) }],
    },
    { collection: "sim_attempts", data: [{ id: "s-bad", userId: U, date: "no-date" }] },
    {
      collection: "compass_sessions",
      data: [
        { id: "c1", userId: U, date: iso(5), input: "mouse", raw: { a: 1 }, seed: 9, score: 70 },
      ],
    },
    {
      collection: "aon_sessions",
      data: [{ id: "a1", userId: U, date: iso(3), raw: { x: 1 }, seed: 3, score: 81 }],
    },
    {
      collection: "rtari_sessions",
      data: [
        {
          id: "r1",
          userId: U,
          date: iso(10),
          turns: [
            { role: "examiner", text: "Good morning", at: 0 },
            { role: "candidate", text: "x".repeat(3000), at: 5000 },
            { role: "weird", text: "?", at: 9000 },
          ],
          nivelGlobal: 4,
        },
      ],
    },
    {
      collection: "library_progress",
      data: [
        {
          id: "l1",
          userId: U,
          materialId: "mat1",
          lastPage: 4,
          furthestPage: 10,
          totalPages: 20,
          visitedPages: [1, 2, 3, 4],
          bookmarks: [2],
          updatedAt: iso(20),
        },
      ],
    },
    {
      collection: "flash_states",
      data: [{ state: "dominada" }, { state: "repasar" }, { state: "dominada" }],
    },
    {
      collection: "lp_started",
      data: [{ id: "x", userId: U, lpId: "atp-01", at: iso(500) }],
    },
    {
      collection: "lp_journey_state",
      data: [{ id: "y", userId: U, lpId: "atp-01", state: { huge: "x" }, updatedAt: iso(30) }],
    },
    { collection: "study_days", data: { "2026-12-08": 1800, "2026-12-07": 600, basura: 5 } },
    { collection: "bitacora", data: "no es arreglo" },
  ]);
  assert.equal(st.quizzes.length, 400, "tope de cuestionarios");
  assert.equal(st.truncated.quiz_attempts, 405);
  assert.ok(!st.quizzes.some((q) => q.id === "ajeno"), "nunca mezcla filas de otra cuenta");
  assert.equal(st.quizzes[0].id, "q0", "más nuevo primero");
  assert.equal(st.sims.length, 0, "fecha inválida se descarta");
  assert.equal(st.compass[0].input, undefined);
  assert.equal(st.compass[0].raw, undefined);
  assert.equal(st.aon[0].raw, undefined);
  assert.equal(st.aon[0].seed, undefined);
  assert.equal(st.rtari[0].turns.length, 3);
  assert.equal(st.rtari[0].turns[1].text.length, 2001, "turno recortado a 2000 + …");
  assert.equal(st.rtari[0].turns[2].role, "candidate", "rol desconocido se normaliza");
  assert.equal(st.library[0].visited, 4);
  assert.equal(st.library[0].bookmarks, 1);
  assert.equal(st.library[0].visitedPages, undefined);
  assert.equal(st.flashDominadas, 2);
  assert.equal(st.flashRepasar, 1);
  assert.deepEqual(st.lp, [{ lpId: "atp-01", startedAt: iso(500), updatedAt: iso(30) }]);
  assert.deepEqual(st.studyDays, { "2026-12-08": 1800, "2026-12-07": 600 });
  assert.deepEqual(st.bitacora, []);

  // study_days guardado como mapa global { userId: {...} }
  const st2 = m.normalizeUserState(U, [
    {
      collection: "study_days",
      data: { [U]: { "2026-12-01": 60 }, [OTHER]: { "2026-12-01": 999 } },
    },
  ]);
  assert.deepEqual(st2.studyDays, { "2026-12-01": 60 });

  /* ───────── Vistas: tiempo por página y sesiones ───────── */
  const views = [
    {
      id: "v1",
      at: iso(120),
      path: "/dashboard",
      label: "Dashboard",
      durationMs: 60000,
      sessionId: "s1",
    },
    {
      id: "v2",
      at: iso(119),
      path: "/dashboard/aon",
      label: "/dashboard/aon",
      durationMs: 300000,
      sessionId: "s1",
    },
    {
      id: "v3",
      at: iso(114),
      path: "/dashboard",
      label: "Dashboard",
      durationMs: 30000,
      sessionId: "s1",
    },
    // Pestaña olvidada: cuenta como 90 min.
    {
      id: "v4",
      at: iso(60),
      path: "/cuestionario",
      label: "Cuestionario",
      durationMs: 4 * 3600000,
      sessionId: "s2",
    },
  ];
  const byRoute = m.pageStats(views, "ruta");
  assert.equal(byRoute[0].key, "/cuestionario");
  assert.equal(byRoute[0].totalMs, m.VIEW_CAP_MS);
  assert.equal(byRoute[0].capped, 1);
  const dash = byRoute.find((r) => r.key === "/dashboard");
  assert.equal(dash.visits, 2);
  assert.equal(dash.totalMs, 90000);
  assert.equal(dash.avgMs, 45000);
  assert.equal(dash.lastAt, iso(114));
  const bySection = m.pageStats(views, "seccion");
  assert.deepEqual(
    bySection.map((r) => [r.key, r.visits]),
    [
      ["Cuestionario", 1],
      ["AON", 1],
      ["Dashboard", 2],
    ],
  );

  const sessions = m.groupViewSessions(views);
  assert.equal(sessions.length, 2, "cambia de sesión del tracker → nueva sesión");
  assert.equal(sessions[0].views[0].id, "v4", "más nueva primero");
  assert.deepEqual(
    sessions[1].views.map((v) => v.id),
    ["v1", "v2", "v3"],
    "vistas en orden cronológico",
  );
  assert.equal(sessions[1].totalMs, 390000);
  // Hueco grande dentro de la misma sesión del tracker → se parte.
  const gap = m.groupViewSessions([
    { id: "a", at: iso(300), path: "/", label: "Portada", durationMs: 1000, sessionId: null },
    { id: "b", at: iso(100), path: "/", label: "Portada", durationMs: 1000, sessionId: null },
  ]);
  assert.equal(gap.length, 2);

  /* ───────── Línea de tiempo ───────── */
  const d = {
    ...m.emptyDossier(U, iso(180 * 1440)),
    quizzes: [
      {
        id: "q1",
        userId: U,
        date: iso(30),
        materias: ["meteorologia"],
        total: 10,
        correct: 9,
        durationMin: 4,
        porMateria: {},
      },
    ],
    sims: [
      {
        id: "s1",
        userId: U,
        date: iso(2000),
        total: 100,
        correct: 55,
        scorePct: 55,
        passed: false,
        durationSecs: 5400,
        porMateria: {},
        answers: [],
      },
    ],
    aon: [
      {
        id: "a1",
        userId: U,
        date: iso(40),
        exerciseId: "calculos",
        mode: "exam",
        level: 0,
        levelReached: 6,
        engineVersion: 1,
        score: 72,
        accuracy: 80,
        correct: 8,
        incorrect: 2,
        omitted: 0,
        total: 10,
        avgResponseSec: 2.1,
        durationSec: 300,
        metrics: [],
        breakdown: [],
        advice: "",
        interruptions: 0,
      },
    ],
    rtari: [
      {
        id: "r1",
        serverSessionId: "srv1",
        userId: U,
        date: iso(50),
        durationSec: 600,
        nivel: "exigente",
        voice: "marin",
        questionIds: ["q"],
        turns: [
          { role: "examiner", text: "Hello", at: 0 },
          { role: "candidate", text: "Hi, roger", at: 900 },
        ],
        debrief: null,
        nivelGlobal: 3,
      },
      {
        id: "ex1",
        serverSessionId: "srvEx",
        userId: U,
        date: iso(70),
        durationSec: 480,
        nivel: "exigente",
        voice: "marin",
        modo: "examen",
        questionIds: [],
        turns: [],
        clips: [
          { n: 1, ext: "webm", seg: 20, voz: true },
          { n: 2, ext: "webm", seg: 4, voz: false },
        ],
        debrief: {
          version: 2,
          niveles: {},
          noEvaluable: { motivo: "muestra", mensaje: "x" },
          items: [
            { n: 1, transcripcion: "the hydraulic failure", cumplio: "si", logrado: [], falto: [] },
          ],
        },
        nivelGlobal: null,
      },
    ],
    recordings: [
      {
        id: "g1",
        at: iso(50),
        durationSec: 600,
        nivel: "exigente",
        nivelGlobal: 3,
        localSessionId: null,
        sessionId: "srv1",
        audioUrl: "https://x/a.webm",
      },
      {
        id: "g2",
        at: iso(4000),
        durationSec: 100,
        nivel: null,
        nivelGlobal: null,
        localSessionId: "zzz",
        sessionId: null,
        audioUrl: null,
      },
    ],
    bitacora: [
      {
        id: "b1",
        userId: U,
        date: iso(70),
        emotionIcon: "😊",
        moodLabel: "Motivada",
        motiv: 4,
        conc: 3,
        conf: 0,
        materias: [],
        text: "Hoy estudié meteorología",
        pathyMsg: "¡Bien!",
      },
    ],
    fp: [
      {
        id: "f1",
        at: iso(31),
        amount: 25,
        kind: "base",
        label: "Cuestionario",
        activityType: "quiz",
        ruleKey: "quiz",
        detail: null,
        status: "posted",
      },
    ],
    logros: [{ id: "l1", logroId: "primer-vuelo", at: iso(31) }],
    activityLog: [
      { id: "x1", userId: U, date: iso(5), kind: "login", label: "", score: null, durationMin: 0 },
      { id: "x2", userId: U, date: iso(6), kind: "quiz", label: "dup", score: 90, durationMin: 4 },
    ],
    views,
  };
  const tl = m.buildTimeline(d, {
    aon: (id) => (id === "calculos" ? "Cálculos" : undefined),
    materia: (s) => (s === "meteorologia" ? "Meteorología" : undefined),
    logro: () => "Primer vuelo",
  });
  for (let i = 1; i < tl.length; i++) assert.ok(tl[i - 1].at >= tl[i].at, "orden descendente");
  const kinds = m.countByKind(tl);
  assert.equal(kinds.paginas, 2);
  assert.equal(kinds.quiz, 1);
  assert.equal(kinds.otros, 1, "el log genérico solo aporta lo que no tiene colección propia");
  assert.equal(kinds.rtari, 3, "entrevista + examen + grabación huérfana");
  const examen = tl.find((e) => e.id === "rtari-ex1");
  assert.equal(examen.title, "RTARI · examen de práctica");
  assert.equal(examen.group, "rtari:examen");
  assert.ok(
    examen.subtitle.startsWith("1 respuesta del estudiante"),
    "sólo cuentan las que tienen voz",
  );
  assert.ok(examen.subtitle.endsWith("no evaluable"));
  assert.deepEqual(
    m.filterTimeline(tl, { q: "hydraulic" }).map((e) => e.id),
    ["rtari-ex1"],
    "se busca en lo que contestó",
  );
  const q = tl.find((e) => e.kind === "quiz");
  assert.equal(q.title, "Cuestionario · Meteorología");
  assert.equal(q.groupLabel, "Meteorología");
  assert.equal(q.scoreText, "90%");
  assert.equal(q.tone, "success");
  assert.equal(q.durationSec, 240);
  const a = tl.find((e) => e.kind === "aon");
  assert.equal(a.title, "AON · Cálculos");
  assert.equal(a.tone, "warning");
  const r = tl.find((e) => e.id === "rtari-r1");
  assert.equal(r.detail.recording.id, "g1", "grabación enlazada por sesión del servidor");
  assert.equal(r.scoreText, "Nivel 3");
  assert.equal(r.tone, "warning");
  const sim = tl.find((e) => e.kind === "sim");
  assert.equal(sim.tone, "danger");
  assert.equal(tl.find((e) => e.kind === "logro").title, "Logro · Primer vuelo");
  assert.equal(tl.find((e) => e.kind === "fp").scoreText, "+25 FP");

  // Búsqueda en lo que dijo / escribió, filtro por tipo y periodo.
  assert.deepEqual(
    m.filterTimeline(tl, { q: "roger" }).map((e) => e.id),
    ["rtari-r1"],
  );
  assert.deepEqual(
    m.filterTimeline(tl, { q: "meteorología estudié" }).map((e) => e.kind),
    ["bitacora"],
  );
  assert.equal(m.filterTimeline(tl, { kinds: new Set(["aon", "quiz"]) }).length, 2);
  const lastHour = m.filterTimeline(tl, { sinceMs: NOW - 60 * 60000 });
  assert.ok(lastHour.every((e) => Date.parse(e.at) >= NOW - 60 * 60000));
  assert.ok(lastHour.length > 0 && lastHour.length < tl.length);

  // Agrupación por día.
  const groups = m.groupByDay(tl);
  assert.equal(
    groups.reduce((n, g) => n + g.entries.length, 0),
    tl.length,
  );
  assert.ok(groups.every((g) => g.entries.every((e) => m.dayKey(e.at) === g.day)));

  /* ───────── KPIs ───────── */
  d.sessions = [
    {
      id: "s1",
      startedAt: iso(120),
      lastSeenAt: iso(110),
      endedAt: null,
      engagedMs: 400000,
      screenCount: 3,
      device: "desktop",
      entryLabel: null,
      exitLabel: null,
    },
  ];
  d.studyDays = { [m.dayKey(new Date(NOW).toISOString())]: 1200 };
  const k = m.dossierKpis(d, tl, NOW - 7 * 86400000, NOW);
  assert.equal(k.engagedMs, 400000);
  assert.equal(k.sessions, 1);
  assert.equal(k.quizCount, 1);
  assert.equal(k.quizAvg, 90);
  assert.equal(k.simCount, 1, "simulacro de hace ~33 h dentro de 7 días");
  assert.equal(k.simBest, 55);
  assert.equal(k.aonAvg, 72);
  assert.equal(k.rtariLast, 3);
  assert.equal(k.studySec, 1200);
  assert.equal(k.lastActivity, tl[0].at);
  assert.equal(k.dailyMinutes.length, 30);
  assert.ok(k.activeDays >= 1);
  const kAll = m.dossierKpis(d, tl, null, NOW);
  assert.ok(kAll.activeDays >= k.activeDays);

  const ss = m.dossierStudyStats(d);
  assert.equal(ss.quizCount, 1);
  assert.equal(ss.simCount, 1);
  assert.equal(ss.avgScore, Math.round((64 / 110) * 100));
  assert.equal(ss.answered, 110);
  assert.equal(ss.bestSim, 55);

  /* ───────── Ejercicios por módulo ───────── */
  const aonEntries = ["a", "b", "c"].map((id, i) => ({
    id,
    kind: "aon",
    at: iso(i * 60),
    score: [80, 60, 70][i],
    group: "aon:calculos",
    groupLabel: "Cálculos",
    title: "x",
  }));
  aonEntries.push({
    id: "d",
    kind: "aon",
    at: iso(10),
    score: 40,
    group: "aon:memoria",
    groupLabel: "Memoria",
    title: "y",
  });
  aonEntries.push({ id: "e", kind: "quiz", at: iso(5), score: 99, group: "quiz:x", title: "z" });
  const ex = m.exerciseRows(aonEntries, ["aon"]);
  assert.deepEqual(
    ex.map((r) => r.key),
    ["aon:calculos", "aon:memoria"],
    "más reciente primero",
  );
  const calc = ex[0];
  assert.equal(calc.count, 3);
  assert.equal(calc.last, 80);
  assert.equal(calc.best, 80);
  assert.equal(calc.avg, 70);
  assert.deepEqual(calc.series, [70, 60, 80], "serie cronológica");
  assert.equal(calc.trend, 15, "80 vs. promedio previo 65");
  assert.equal(ex[1].trend, null, "un solo intento: sin tendencia");

  /* ───────── Fechas consistentes ───────── */
  const ref = new Date(2026, 11, 8, 18, 30);
  assert.equal(m.fmtWhen(new Date(2026, 11, 8, 9, 5).toISOString(), ref), "hoy 09:05");
  assert.equal(m.fmtWhen(new Date(2026, 11, 7, 23, 59).toISOString(), ref), "ayer 23:59");
  assert.match(m.fmtWhen(new Date(2026, 11, 3, 14, 0).toISOString(), ref), /^3 dic 14:00$/);
  assert.match(m.fmtWhen(new Date(2025, 0, 3, 14, 0).toISOString(), ref), /2025/);
  assert.equal(m.fmtWhen(null, ref), "—");

  assert.equal(m.attemptTrack([{ fuente: "ATP" }, {}]), "mixto");
  assert.equal(m.attemptTrack([{ fuente: "ATP" }]), "la");
  assert.equal(m.attemptTrack([]), "ciaac");

  console.log("admin-dossier: ok");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
