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
        export * from "@/lib/mp/shared";
        export * from "@/lib/mp/rating";
        export * from "@/lib/mp/duel";
        export * from "@/lib/mp/bot";
        export * from "@/lib/mp/cards";
        export * from "@/lib/mp/royale";
      `,
      resolveDir: root,
      loader: "ts",
    },
    tsconfig: path.join(root, "tsconfig.json"),
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    plugins: [
      {
        name: "solo-puro",
        setup(b) {
          b.onResolve(
            { filter: /client\.server|auth-middleware|@tanstack|^react$|supabase-js/ },
            (a) => {
              throw new Error(`Import no puro: ${a.path} (desde ${a.importer})`);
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
    require,
  );
  const m = mod.exports;

  assert.equal(m.MP_RUBI_RP, 1500);
  assert.equal(m.rankFromRp(0).label, "Hierro 1");
  assert.equal(m.rankFromRp(99).rr, 99);
  assert.equal(m.rankFromRp(100).label, "Hierro 2");
  assert.equal(m.rankFromRp(300).label, "Bronce 1");
  assert.equal(m.rankFromRp(1499).label, "Diamante 3");
  assert.equal(m.rankFromRp(1500).label, "Rubí");
  assert.equal(m.rankFromRp(1742).rr, 242);
  assert.equal(m.queueDef("quiz:ciaac:full").total, 310);
  assert.equal(m.queueDef("quiz:ingles:full"), null);
  assert.equal(m.queueDef("quiz:linea:30").total, 30);
  assert.equal(m.queueDef("aon").kind, "score");
  assert.equal(m.queueDef("quiz:x:30"), null);

  const promo = m.applyResult({ mmr: 795, rp: 795 }, 795, 1);
  assert.ok(promo.rp >= 810, `ascenso con colchón ${promo.rp}`);
  const held = m.applyResult({ mmr: 805, rp: 805 }, 805, 0);
  assert.equal(held.rp, 800);
  const dropped = m.applyResult({ mmr: 800, rp: 800 }, 800, 0);
  assert.ok(dropped.rp <= 775 && dropped.rp >= 760, `descenso ${dropped.rp}`);
  const rubi = m.applyResult({ mmr: 1700, rp: 1700 }, 1700, 0);
  assert.ok(rubi.rp < 1700 && rubi.rp > 1660);
  {
    const fin = m.newDuelPlayer(0);
    const run = m.newDuelPlayer(0);
    for (let i = 0; i < 10; i++) m.answer(fin, i, i < 7, fin.qs + 1000, 10);
    assert.equal(m.clinched(fin, run, 10), false);
    for (let i = 0; i < 3; i++) m.answer(run, i, false, run.qs + 1000, 10);
    assert.equal(m.clinched(fin, run, 10), false);
    m.answer(run, 3, false, run.qs + 1000, 10);
    assert.equal(m.clinched(fin, run, 10), true);
    const ahead = m.newDuelPlayer(0);
    for (let i = 0; i < 8; i++) m.answer(ahead, i, true, ahead.qs + 1000, 10);
    assert.equal(m.clinched(fin, ahead, 10), true);
    assert.equal(m.clinched(ahead, run, 10), false);
  }
  {
    const rival = m.newDuelPlayer(0);
    const bot = m.newDuelPlayer(0);
    const brain = m.newBotBrain(7, 0, bot);
    const slow = brain.pace;
    for (let i = 0; i < 6; i++) m.answer(rival, i, true, rival.qs + 5000, 30);
    m.botPace(brain, rival, bot, 30);
    assert.ok(brain.pace < slow && brain.pace >= 2600 && brain.pace < 12000, `ritmo ${brain.pace}`);
  }

  const start = m.applyResult({ mmr: 0, rp: 0 }, 0, 1);
  assert.ok(start.dRr >= 18 && start.dRr <= 26, `primera victoria ${start.dRr}`);
  assert.ok(start.dMmr > 0);
  const lost = m.applyResult({ mmr: 0, rp: 0 }, 0, 0);
  assert.equal(lost.rp, 0);
  assert.equal(lost.mmr, 0);
  const upset = m.applyResult({ mmr: 600, rp: 600 }, 1000, 1);
  const routine = m.applyResult({ mmr: 600, rp: 600 }, 300, 1);
  assert.ok(upset.dRr > routine.dRr);
  assert.ok(upset.dMmr > routine.dMmr);
  const fall = m.applyResult({ mmr: 900, rp: 900 }, 500, 0);
  const expectedLoss = m.applyResult({ mmr: 900, rp: 900 }, 1300, 0);
  assert.ok(fall.dRr < expectedLoss.dRr);
  for (const mmr of [0, 200, 800, 1500, 2200]) {
    for (const opp of [0, 400, 1200, 2000]) {
      for (const o of [1, 0, 0.5]) {
        const r = m.applyResult({ mmr, rp: mmr }, opp, o, 0.5);
        assert.ok(r.mmr >= 0 && r.rp >= 0);
        if (o === 1) assert.ok(r.dRr >= 10 && r.dRr <= 40);
        if (o === 0) assert.ok(r.dRr <= 0 && r.dRr >= -32);
      }
    }
  }

  function climb(winRate, games, seed) {
    let s = seed;
    const rnd = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    let me = { mmr: 0, rp: 0 };
    for (let i = 0; i < games; i++) {
      const r = m.applyResult(me, me.mmr, rnd() < winRate ? 1 : 0, 0.2);
      me = { mmr: r.mmr, rp: r.rp };
    }
    return me;
  }
  const casual = climb(0.5, 200, 7);
  const strong = climb(0.65, 200, 7);
  const weak = climb(0.35, 200, 7);
  assert.ok(strong.rp > casual.rp && casual.rp > weak.rp, "el ranking ordena por habilidad");
  assert.ok(strong.rp >= m.MP_RUBI_RP * 0.6, `fuerte llega alto: ${strong.rp}`);
  assert.ok(casual.rp < m.MP_RUBI_RP, `50% no llega a Rubí: ${casual.rp}`);
  assert.ok(Math.abs(casual.rp - casual.mmr) < 200, "RR converge al MMR");

  const T0 = 1_000_000;
  const total = 12;
  const p = m.newDuelPlayer(T0);
  let t = T0;
  const earned = [];
  for (let i = 0; i < 10; i++) {
    t += 4000;
    const r = m.answer(p, i, true, t, total);
    assert.ok(r.accepted);
    if (r.earned) earned.push([i + 1, r.earned]);
  }
  assert.deepEqual(earned, [
    [3, "niebla"],
    [5, "turbulencia"],
    [6, "escudo"],
    [8, "combustible"],
    [10, "falla"],
  ]);
  assert.equal(p.inv.length, 3);
  assert.deepEqual(p.inv, ["escudo", "combustible", "falla"]);
  assert.equal(p.ladder, 10);
  assert.equal(p.streak, 10);
  {
    const big = m.newDuelPlayer(T0);
    const got = [];
    let bt = T0;
    for (let i = 0; i < 25; i++) {
      bt += 3000;
      const r = m.answer(big, i, true, bt, 40);
      if (r.earned && m.MP_POWERS[r.earned].big) got.push([i + 1, r.earned]);
    }
    assert.deepEqual(got, [
      [12, "tormenta"],
      [15, "descompresion"],
      [20, "cizalladura"],
      [25, "derribo"],
    ]);
    assert.equal(big.ladder, 0);
    assert.deepEqual(big.inv, ["descompresion", "cizalladura", "derribo"]);

    const hit = m.newDuelPlayer(T0);
    m.answer(hit, 0, true, T0 + 2000, 40);
    m.answer(hit, 1, true, T0 + 4000, 40);
    assert.equal(m.receive(hit, "cizalladura", T0 + 6000, 40), "hit");
    assert.equal(hit.idx, 3);
    assert.equal(hit.bad, 1);
    assert.equal(hit.streak, 0);
    assert.ok(hit.log.endsWith("x"));
    assert.equal(hit.qs, T0 + 6000);

    m.receive(hit, "descompresion", T0 + 6500, 40);
    m.answer(hit, 3, true, T0 + 8000, 40);
    assert.equal(hit.lim, 8000);
    assert.equal(hit.fx, "descompresion");

    m.receive(hit, "tormenta", T0 + 9000, 40);
    assert.equal(m.duelView(hit, T0 + 9100).vis[0].id, "tormenta");

    const safe = m.newDuelPlayer(T0);
    safe.shield = true;
    assert.equal(m.receive(safe, "derribo", T0 + 1000, 40), "blocked");
    assert.equal(safe.done, null);
    assert.equal(m.receive(safe, "derribo", T0 + 2000, 40), "hit");
    assert.equal(safe.done, T0 + 2000);
    assert.equal(m.duelView(safe, T0 + 2100).ko, true);
    assert.equal(m.answer(safe, 0, true, T0 + 3000, 40).accepted, false);
    const killer = m.newDuelPlayer(T0);
    assert.equal(m.clinched(killer, safe, 40), false);
    m.answer(killer, 0, true, T0 + 3000, 40);
    assert.equal(m.clinched(killer, safe, 40), true);

    const late = m.newDuelPlayer(T0);
    m.answer(late, 0, true, T0 + 1000, 40);
    assert.equal(late.lim, 30000);
    assert.equal(m.rush(late, T0 + 3000), true);
    assert.equal(late.lim, 17000);
    assert.equal(m.rush(late, T0 + 4000), false);
    m.answer(late, 1, true, T0 + 5000, 40);
    assert.equal(late.lim, m.MP_RUSH_MS);
    m.receive(late, "falla", T0 + 5500, 40);
    m.answer(late, 2, true, T0 + 6000, 40);
    assert.equal(late.lim, 5000);
    assert.equal(m.duelView(late, T0 + 6100).rush, true);
  }
  {
    const t = m.queueDef("quiz:ciaac:30:meteorologia");
    assert.equal(t.topic, "meteorologia");
    assert.equal(t.title, "CIAAC · Meteorología");
    assert.equal(t.total, 30);
    assert.equal(m.queueDef("quiz:ciaac:full:meteorologia"), null);
    assert.equal(m.queueDef("quiz:ciaac:30:inventada"), null);
    assert.equal(m.queueDef("quiz:linea:100:LAOF").topic, "LAOF");
    assert.equal(m.queueDef("quiz:ingles:30:spelling").title, "Inglés · Spelling");
    assert.equal(m.quizQueueKey("ciaac", "30", "navegacion"), "quiz:ciaac:30:navegacion");
    assert.equal(m.quizQueueKey("ciaac", "full", "navegacion"), "quiz:ciaac:full");
    assert.equal(m.quizQueueKey("linea", "100", null), "quiz:linea:100");
    assert.ok(m.MP_QUEUE_RE.test("quiz:linea:30:ANX10"));
    for (const n of ["10", "20", "30", "50", "100"]) {
      assert.equal(m.queueDef(`quiz:ciaac:${n}`).total, Number(n));
      assert.equal(m.rankedQueue(`quiz:ciaac:${n}`), true);
      assert.equal(m.queueDef(`royale:linea:${n}`).total, Number(n));
    }
    assert.equal(m.queueDef("quiz:ciaac:40"), null);
    assert.deepEqual(
      ["10", "20", "30", "50", "100"].map((n) => m.mpStake(`quiz:ciaac:${n}:meteorologia`)),
      [0.6, 0.8, 1, 1.25, 1.5],
    );
    assert.equal(m.mpStake("aon"), 1);
    assert.equal(m.MP_REAL_SEARCH_MS, 30000);
    {
      const base = { mmr: 700, rp: 640 };
      const w = [0.6, 0.8, 1, 1.25, 1.5].map((k) => m.applyResult(base, 700, 1, 0.5, k).dRr);
      const l = [0.6, 0.8, 1, 1.25, 1.5].map((k) => m.applyResult(base, 700, 0, 0.5, k).dRr);
      for (let i = 1; i < w.length; i++) {
        assert.ok(w[i] > w[i - 1], `más preguntas, más RR al ganar: ${w}`);
        assert.ok(l[i] <= l[i - 1], `y más en juego al perder: ${l}`);
      }
      assert.equal(m.applyResult(base, 700, 1, 0.5).dRr, w[2]);
      assert.ok(w[0] >= 6 && w[4] <= 60, `rango razonable: ${w}`);
    }
    assert.ok(!m.MP_QUEUE_RE.test("quiz:linea:30:a b"));
    assert.equal(m.rankedQueue("quiz:ciaac:30:meteorologia"), true);
    assert.equal(m.MP_TOPICS.ciaac.length, 12);
    assert.equal(
      m.queueDef("quiz:linea:30:FP_E190_2027").title,
      "Línea Aérea · Embraer 190 · Enero 2027",
    );
    assert.equal(m.queueDef("quiz:linea:100:FP_B737_DIC_2026").topic, "FP_B737_DIC_2026");
    assert.equal(m.MP_TOPICS.linea.length, 8);
    assert.deepEqual(
      m.aonLegs(8, 0).map((l) => l.items),
      [3, 3, 2],
    );
    assert.deepEqual(
      m.aonLegs(20, 0).map((l) => l.items),
      [7, 7, 6],
    );
    assert.deepEqual(
      m.aonLegs(2, 0).map((l) => l.items),
      [1, 1],
    );
    assert.deepEqual(
      m.aonLegs(1, 0).map((l) => l.items),
      [1],
    );
    assert.deepEqual(
      m.aonLegs(0, 120).map((l) => l.sessionSec),
      [40, 40, 40],
    );
    assert.deepEqual(
      m.aonLegs(0, 75).map((l) => l.sessionSec),
      [38, 38],
    );
    assert.deepEqual(
      m.aonLegs(0, 30).map((l) => l.sessionSec),
      [30],
    );
    assert.equal(m.aonLegScore(m.aonLegs(8, 0), [100, 50, 0]), 56);
    assert.equal(m.aonLegScore(m.aonLegs(0, 120), [90, 60, 30]), 60);
    assert.equal(m.aonLegScore(m.aonLegs(2, 0), [NaN, 80]), 80);
    assert.equal(m.aonLegScore([], []), 0);

    assert.equal(m.skillFromQuiz(2, 1), 0);
    assert.equal(m.skillFromQuiz(12, 18), 0);
    const mid = m.skillFromQuiz(21, 9);
    assert.ok(mid > 480 && mid < 600, `70% de aciertos ${mid}`);
    const high = m.skillFromQuiz(27, 3);
    assert.ok(high > 1300 && high <= 1500, `90% de aciertos ${high}`);
    assert.ok(
      m.skillFromScore(30) === 0 && m.skillFromScore(60) > 300 && m.skillFromScore(95) <= 1500,
    );
    const strong = m.placementMmr(
      Array.from({ length: 5 }, () => ({ skill: high, outcome: 1, quit: false })),
    );
    const weak = m.placementMmr(
      Array.from({ length: 5 }, () => ({ skill: 0, outcome: 0, quit: false })),
    );
    const quitter = m.placementMmr([
      { skill: high, outcome: 1, quit: false },
      { skill: high, outcome: 0, quit: true },
    ]);
    assert.equal(weak, 0);
    assert.ok(strong > 1300 && strong <= 1500);
    assert.ok(quitter < strong * 0.6);
    assert.equal(m.placementRp(0), 25);
    assert.equal(m.placementRp(1500), 1350);
    assert.equal(m.rankFromRp(m.placementRp(mid + 60)).tier.label, "Bronce");
    assert.equal(m.rankFromRp(m.placementRp(strong)).tier.label, "Diamante");

    for (let seed = 1; seed <= 40; seed++) {
      const total = seed % 2 ? 100 : 30;
      const lag = m.newDuelPlayer(T0);
      const br = m.newBotBrain(seed * 97, 300, lag);
      const t1 = T0 + 60000;
      m.botAdvance(lag, br, t1, total);
      assert.equal(lag.done, null);
      m.rush(lag, t1);
      assert.equal(m.botSprint(lag, br, t1, total), true);
      assert.equal(m.botSprint(lag, br, t1 + 500, total), false);
      let t = t1;
      while (lag.done === null && !lag.quit && t < t1 + 60000) {
        t += 1000;
        m.botAdvance(lag, br, t, total);
      }
      assert.ok(lag.quit, `con demasiadas preguntas pendientes el rival se rinde: ${seed}`);
      assert.ok(t <= t1 + 16000, `rendición ${seed}: ${(t - t1) / 1000}s`);
    }

    const lensOf = (n, chars) => Array.from({ length: n }, () => chars);
    const pace = (chars, seed) => {
      const b = m.newDuelPlayer(T0);
      const br = m.newBotBrain(seed, 900, b, lensOf(60, chars));
      let t = T0;
      while (b.done === null) {
        t += 500;
        m.botAdvance(b, br, t, 60);
      }
      return (b.done - T0) / 60;
    };
    let shortQ = 0;
    let longQ = 0;
    for (let seed = 1; seed <= 12; seed++) {
      shortQ += pace(60, seed);
      longQ += pace(420, seed);
    }
    assert.ok(longQ > shortQ * 1.25, `las preguntas largas toman más: ${shortQ} vs ${longQ}`);

    let near = 0;
    let finished = 0;
    let quits = 0;
    let fastest = Infinity;
    let okMs = 0;
    let okN = 0;
    let badMs = 0;
    let badN = 0;
    const RUNS = 60;
    for (let seed = 1; seed <= RUNS; seed++) {
      const total = seed % 3 === 0 ? 100 : 30;
      const human = m.newDuelPlayer(T0);
      const bot = m.newDuelPlayer(T0);
      const br = m.newBotBrain(
        seed * 131,
        200 + (seed % 7) * 180,
        bot,
        lensOf(total, 120 + (seed % 5) * 60),
      );
      const each = 5000 + (seed % 6) * 1500;
      let t = T0;
      let lastIdx = 0;
      let lastAt = T0;
      const watch = () => {
        while (lastIdx < bot.idx) {
          const mark = bot.log[lastIdx];
          const took = t - lastAt;
          if (mark === "1") {
            okMs += took;
            okN++;
          } else if (mark === "0") {
            badMs += took;
            badN++;
          }
          lastIdx++;
          lastAt = t;
        }
      };
      while (human.done === null) {
        for (let k = 0; k < each / 250; k++) {
          t += 250;
          m.botAdvance(bot, br, t, total);
          watch();
        }
        m.answer(human, human.idx, human.idx % 4 !== 0, t, total);
        m.botPace(br, human, bot, total);
      }
      const end = t;
      const pending = total - bot.idx;
      if (bot.done !== null || pending <= 10) near++;
      if (bot.done === null) {
        m.rush(bot, t);
        m.botSprint(bot, br, t, total);
        let prev = bot.idx;
        let prevAt = t;
        while (bot.done === null && !bot.quit && t < end + 40000) {
          t += 100;
          m.botAdvance(bot, br, t, total);
          if (bot.idx !== prev) {
            if (prev !== total - pending) fastest = Math.min(fastest, t - prevAt);
            prev = bot.idx;
            prevAt = t;
          }
        }
        assert.ok(bot.done !== null || bot.quit, `el rival cierra la partida: ${seed}`);
        assert.ok(t <= end + 30000, `cierre en 30 s: ${seed} ${(t - end) / 1000}s`);
        if (bot.quit) quits++;
        else finished++;
      }
    }
    assert.ok(near >= RUNS * 0.9, `el rival termina cerca del jugador: ${near}/${RUNS}`);
    assert.ok(quits <= RUNS * 0.1, `rendiciones raras: ${quits}`);
    assert.ok(finished > 5, `hay cierres jugados: ${finished}`);
    assert.ok(fastest >= 800, `nadie contesta en menos de 0.8 s: ${fastest}`);
    assert.ok(
      badMs / badN > (okMs / okN) * 1.15,
      `dudar toma más que saber: ${okMs / okN} vs ${badMs / badN}`,
    );

    const quick = m.newDuelPlayer(T0);
    const qb = m.newBotBrain(5, 1400, quick, lensOf(30, 400));
    let tq = T0;
    let lastQ = 0;
    let lastQAt = T0;
    let minGap = Infinity;
    qb.pace = 2600;
    while (quick.done === null) {
      tq += 100;
      m.botAdvance(quick, qb, tq, 30);
      if (quick.idx !== lastQ) {
        if (quick.log[lastQ] !== "t") minGap = Math.min(minGap, tq - lastQAt);
        lastQ = quick.idx;
        lastQAt = tq;
      }
    }
    assert.ok(minGap >= 4500, `una pregunta larga no se contesta sin leerla: ${minGap}`);
  }
  {
    assert.equal(m.queueDef("royale:ciaac:30").royale, true);
    assert.equal(
      m.queueDef("royale:ciaac:30:meteorologia#ABC234").title,
      "Battle Royale · CIAAC · Meteorología",
    );
    assert.equal(m.queueDef("royale:ciaac:full"), null);
    assert.equal(m.rankedQueue("royale:linea:100"), false);
    assert.equal(m.royaleBase("royale:ciaac:30#ABC234"), "royale:ciaac:30");
    assert.equal(m.royaleCode("royale:ciaac:30#ABC234"), "ABC234");
    assert.equal(m.royaleKey("ciaac", "full", null), "royale:ciaac:100");
    assert.ok(!m.MP_QUEUE_RE.test("royale:ciaac:30"));
    assert.ok(m.MP_ROYALE_RE.test("royale:ingles:30:spelling"));

    const S0 = 1000000;
    const mk = () => [m.newRoyaleState(), m.newRoyaleState(), m.newRoyaleState()];
    let st = mk();
    let tl = m.royaleTimeline(st, S0, S0 - 500, 30);
    assert.equal(tl.phase, "prestart");
    tl = m.royaleTimeline(st, S0, S0 + 1000, 30);
    assert.equal(tl.phase, "question");
    assert.equal(tl.round, 0);
    assert.equal(tl.limit, 20000);
    assert.deepEqual(
      tl.seats.map((x) => x.lives),
      [3, 3, 3],
    );
    st[0].ans["0"] = { c: 1, at: S0 + 3000, ch: 1 };
    st[1].ans["0"] = { c: 0, at: S0 + 4000, ch: 2 };
    tl = m.royaleTimeline(st, S0, S0 + 5000, 30);
    assert.equal(tl.phase, "question", "espera al tercero");
    assert.deepEqual(
      tl.seats.map((x) => x.answered),
      [true, true, false],
    );
    st[2].ans["0"] = { c: 1, at: S0 + 6000, ch: 1 };
    tl = m.royaleTimeline(st, S0, S0 + 6100, 30);
    assert.equal(tl.phase, "reveal", "todos contestaron: la ronda cierra sin esperar el reloj");
    assert.equal(tl.revealRound, 0);
    assert.equal(tl.nextAt, S0 + 6000 + m.ROYALE_REVEAL_MS);
    assert.deepEqual(
      tl.seats.map((x) => x.lives),
      [3, 2, 3],
    );
    assert.deepEqual(
      tl.seats.map((x) => x.lost),
      [false, true, false],
    );
    tl = m.royaleTimeline(st, S0, tl.nextAt + 10, 30);
    assert.equal(tl.phase, "question");
    assert.equal(tl.round, 1);

    st = mk();
    tl = m.royaleTimeline(st, S0, S0 + 20000 + m.ROYALE_GRACE_MS + 1, 30);
    assert.equal(tl.phase, "reveal", "nadie contestó: cierra por tiempo");
    assert.deepEqual(
      tl.seats.map((x) => x.lives),
      [2, 2, 2],
    );

    st = mk();
    let t = S0;
    let guard = 0;
    while (guard++ < 40) {
      tl = m.royaleTimeline(st, S0, t + 10, 30);
      if (tl.phase === "over") break;
      assert.equal(tl.phase, "question");
      const k = String(tl.round);
      st[0].ans[k] = { c: 1, at: t + 2000, ch: 1 };
      if (tl.seats[1].alive) st[1].ans[k] = { c: tl.round % 2 ? 1 : 0, at: t + 2500, ch: 0 };
      if (tl.seats[2].alive) st[2].ans[k] = { c: 0, at: t + 3000, ch: 0 };
      const done = m.royaleTimeline(st, S0, t + 3100, 30);
      t = done.phase === "over" ? t : done.nextAt;
    }
    assert.equal(tl.phase, "over");
    assert.deepEqual(
      tl.seats.map((x) => x.place),
      [1, 2, 3],
    );
    assert.equal(tl.seats[2].out, 2);
    assert.equal(tl.seats[1].out, 4);
    assert.equal(tl.seats[0].alive, true);
    assert.equal(tl.seats[0].ok, 5);

    st = mk();
    st[1].quit = S0 + 5000;
    st[0].ans["0"] = { c: 1, at: S0 + 2000, ch: 1 };
    st[2].ans["0"] = { c: 1, at: S0 + 2500, ch: 1 };
    tl = m.royaleTimeline(st, S0, S0 + 5100, 30);
    assert.equal(tl.seats[1].alive, false, "quien abandona queda eliminado y no detiene la ronda");
    assert.equal(tl.seats[1].quit, true);
    assert.equal(tl.phase, "reveal");

    st = [m.newRoyaleState(), m.newRoyaleState()];
    for (let k = 0; k < 3; k++) {
      st[0].ans[String(k)] = { c: 1, at: S0 + k * 6000 + 1000, ch: 1 };
      st[1].ans[String(k)] = { c: 1, at: S0 + k * 6000 + 1500, ch: 1 };
    }
    tl = m.royaleTimeline(st, S0, S0 + 60000, 3);
    assert.equal(tl.phase, "over", "se acaban las preguntas");
    assert.deepEqual(
      tl.seats.map((x) => x.place),
      [1, 2],
      "empate en vidas y aciertos: gana el más rápido",
    );
    st = [m.newRoyaleState(), m.newRoyaleState()];
    st[1].quit = S0 + 4000;
    tl = m.royaleTimeline(st, S0, S0 + 3000, 30);
    assert.equal(tl.phase, "question");
    tl = m.royaleTimeline(st, S0, S0 + 4100, 30);
    assert.equal(tl.phase, "over", "si solo queda un piloto, gana sin esperar el reloj");
    assert.deepEqual(
      tl.seats.map((x) => x.place),
      [1, 2],
    );
    assert.equal(tl.seats[1].quit, true);
    assert.equal(tl.endedAt, S0 + 4000);
    assert.equal(
      m.royaleTimeline(st, S0, S0 + 90000, 30).endedAt,
      S0 + 4000,
      "el cierre no cambia con el tiempo",
    );
    assert.equal(m.royaleLimit(0), 20000);
    assert.equal(m.royaleLimit(12), 15000);
    assert.equal(m.royaleLimit(25), 10000);
    tl = m.royaleTimeline([{}, {}], S0, S0 + 1000, 30);
    assert.equal(tl.phase, "question", "tolera estados vacíos");
  }
  assert.equal(m.rankedQueue("quiz:ciaac:100"), true);
  assert.equal(m.rankedQueue("quiz:ciaac:full"), false);
  assert.equal(m.rankedQueue("aon"), true);
  assert.equal(m.dailyBonus(1), 10);
  assert.equal(m.dailyBonus(3), 14);
  assert.equal(m.dailyBonus(40), 20);
  assert.equal(m.nextDays(null, 0, "2026-12-21"), 1);
  assert.equal(m.nextDays("2026-12-20", 3, "2026-12-21"), 4);
  assert.equal(m.nextDays("2026-12-21", 4, "2026-12-21"), 4);
  assert.equal(m.nextDays("2026-12-18", 9, "2026-12-21"), 1);
  assert.equal(m.dayBefore("2027-01-01"), "2026-12-31");
  assert.equal(m.seasonOf("2026-12-21").id, "2026-12");
  assert.equal(m.seasonOf("2026-12-21").label, "1 · Enero–Marzo 2027");
  assert.equal(m.seasonOf("2026-12-21").endsAt, Date.parse("2027-04-01T06:00:00Z"));
  assert.equal(m.seasonOf("2027-03-31").id, "2026-12");
  assert.equal(m.seasonOf("2027-04-01").id, "2027-06");
  assert.equal(m.seasonOf("2027-04-01").label, "2 · Abril–Junio 2027");
  assert.equal(m.seasonOf("2027-12-31").endsAt, Date.parse("2028-01-01T06:00:00Z"));
  assert.equal(m.seasonOf("2028-01-01").id, "2028-03");
  assert.equal(m.seasonLabel("2027-06"), "2 · Abril–Junio 2027");
  assert.equal(m.queueDef("aon:tunel").title, "AON · Túnel 3D");
  assert.equal(m.queueDef("aon:nada"), null);
  assert.equal(m.aonLevel(3), 2);
  assert.equal(m.aonLevel(4), 3);
  assert.equal(m.rankedFp("quiz:ciaac:30", "win", 1, false), 25);
  assert.equal(m.rankedFp("quiz:ciaac:30", "loss", 1, false), 15);
  assert.equal(m.rankedFp("quiz:ciaac:30", "win", 1, true), 0);
  assert.equal(m.rankedFp("quiz:ciaac:full", "win", 1, false), 0);
  assert.equal(m.MP_CARDS.length, 30);
  assert.equal(m.dailyCards("u", "2026-12-22", new Set()).length, 4);
  assert.equal(m.answer(p, 3, true, t + 100, total).accepted, false);

  const q = m.newDuelPlayer(T0);
  assert.equal(m.receive(q, "falla", T0 + 1000, 30), "hit");
  assert.equal(q.lim, m.MP_QUESTION_MS);
  m.answer(q, 0, true, T0 + 2000, total);
  assert.equal(q.lim, 5000);
  assert.equal(q.fx, "falla");
  m.settle(q, T0 + 2000 + 5000 + 1000, total);
  assert.equal(q.idx, 1, "dentro de la gracia no se agota");
  m.settle(q, T0 + 2000 + 5000 + m.MP_GRACE_MS + 1, total);
  assert.equal(q.idx, 2);
  assert.equal(q.bad, 1);
  assert.equal(q.log, "1t");
  assert.equal(q.lim, m.MP_QUESTION_MS);
  assert.equal(q.qs, T0 + 2000 + 5000);

  const c = m.newDuelPlayer(T0);
  m.receive(c, "combustible", T0, 30);
  m.answer(c, 0, false, T0 + 1000, total);
  assert.equal(c.lim, 15000);
  m.answer(c, 1, true, T0 + 3000, total);
  assert.equal(c.lim, 15000);
  m.answer(c, 2, true, T0 + 5000, total);
  assert.equal(c.lim, m.MP_QUESTION_MS);

  const s = m.newDuelPlayer(T0);
  s.inv.push("escudo");
  assert.ok(m.spend(s, "escudo"));
  assert.equal(m.spend(s, "escudo"), false);
  assert.equal(m.receive(s, "falla", T0, 30), "blocked");
  assert.equal(s.queue.length, 0);
  assert.equal(m.receive(s, "niebla", T0, 30), "hit");
  assert.equal(m.duelView(s, T0 + 100).vis.length, 1);
  assert.equal(m.duelView(s, T0 + 9000).vis.length, 0);

  const gone = m.newDuelPlayer(T0);
  m.settle(gone, T0 + 3 * (m.MP_QUESTION_MS + 10) + m.MP_GRACE_MS, 3);
  assert.ok(gone.done !== null);
  assert.equal(gone.bad, 3);

  const a = m.newDuelPlayer(T0);
  const b = m.newDuelPlayer(T0);
  a.ok = 8;
  b.ok = 6;
  assert.equal(m.decideDuel(a, b, 10).winner, 1);
  b.ok = 8;
  a.ms = 5000;
  b.ms = 4000;
  assert.deepEqual(m.decideDuel(a, b, 10), { winner: 2, reason: "time", margin: 0 });
  b.ms = 5000;
  assert.equal(m.decideDuel(a, b, 10).winner, 0);
  b.quit = true;
  assert.equal(m.decideDuel(a, b, 10).reason, "forfeit");

  function runBot(mmr, seed, n, stepMs) {
    const bot = m.newDuelPlayer(T0);
    const brain = m.newBotBrain(seed, mmr, bot);
    let now = T0;
    let fired = 0;
    let guard = 100000;
    while (bot.done === null && guard-- > 0) {
      now += stepMs;
      fired += m.botAdvance(bot, brain, now, n).fired.length;
    }
    return { bot, fired, elapsed: now - T0 };
  }
  const low = runBot(0, 11, 300, 1000);
  const high = runBot(1500, 11, 300, 1000);
  assert.equal(low.bot.ok + low.bot.bad, 300);
  const lowAcc = low.bot.ok / 300;
  const highAcc = high.bot.ok / 300;
  assert.ok(lowAcc > 0.3 && lowAcc < 0.52, `bot bajo ${lowAcc}`);
  assert.ok(highAcc > 0.78 && highAcc < 0.95, `bot alto ${highAcc}`);
  assert.ok(high.elapsed < low.elapsed);
  assert.ok(high.fired > 0, "el bot usa powerups");
  const perQ = low.elapsed / 300;
  assert.ok(perQ > 6000 && perQ < 24000, `ritmo humano ${perQ}`);

  const oneShot = runBot(700, 99, 30, 1000);
  const coarse = runBot(700, 99, 30, 7000);
  assert.equal(oneShot.bot.log, coarse.bot.log, "la simulación no depende del ritmo de sondeo");

  let fails = 0;
  for (let i = 0; i < 400; i++) {
    const fresh = m.newDuelPlayer(T0);
    const br = m.newBotBrain(1000 + i, 800, fresh);
    m.receive(fresh, "falla", T0, 30);
    m.botAdvance(fresh, br, T0 + 200000, 2);
    if (fresh.log[1] !== "1") fails++;
  }
  assert.ok(fails > 150 && fails < 330, `la falla de motor afecta al bot: ${fails}/400`);

  const plan = m.botScorePlan(3, 600, T0, 90);
  assert.ok(plan.score >= 8 && plan.score <= 99);
  assert.ok(plan.finishAt > T0 + 80000);
  let lowSum = 0;
  let highSum = 0;
  for (let i = 0; i < 200; i++) {
    lowSum += m.botScorePlan(i, 0, T0, 90).score;
    highSum += m.botScorePlan(i, 1500, T0, 90).score;
  }
  assert.ok(highSum / 200 > lowSum / 200 + 25);

  const prof = m.botProfile(42, 500, 480);
  assert.match(prof.callsign, /^\S+ \S+ #\d{4}$/u);
  assert.ok(Math.abs(prof.rp - 480) <= 70);
  assert.notEqual(m.botProfile(42, 500, 480, 1).callsign, prof.callsign);

  console.log("mp-engine: OK");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
