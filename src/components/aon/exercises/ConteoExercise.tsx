/**
 * AON · Conteo en movimiento.
 *
 * Un anillo de radar con N puntos lima que se mueven a la vez, rebotan en el
 * borde y cambian de dirección (física en `@/modules/aon/conteo`, paso fijo
 * vía use-game-loop, canvas escalado por devicePixelRatio).
 *
 * Se califica por rapidez: desde el primer cuadro de cada ronda se ven los
 * puntos en movimiento Y las cinco cápsulas con totales (clic o teclas 1-5),
 * y la ventana de respuesta (arco dorado) corre de inmediato. Los puntos no se
 * detienen ni se ocultan. Al responder o al agotarse la ventana empieza la
 * ronda siguiente sin descanso:
 *  - Práctica/Tutorial: destello/partículas de `fx` y marca breve en la
 *    cápsula (si fallas, también se marca la correcta); la ronda siguiente
 *    entra a los ≈0.2 s (≈0.4 s tras un error u omisión). Una línea discreta
 *    resume la ronda anterior sin bloquear.
 *  - Examen: continuo hasta que se acaba el reloj, confirmación neutra y la
 *    ronda siguiente al instante. El nivel lo fija el tiempo transcurrido
 *    (1→5→reto final); el banner de fase se superpone arriba sin pausar.
 *
 * Presentación: pantalla de radar (textura CRT con bisel) cuyo círculo verde
 * coincide con el círculo de rebote de la física; barrido giratorio dibujado
 * SIEMPRE debajo de los puntos (nunca los tapa) y puntos como ecos de fósforo
 * con estela corta y cónica (sin cabeza: no parece otro punto).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  CONTEO_MIN_CREDIT,
  CONTEO_TUTORIAL,
  conteoCredit,
  conteoExamRound,
  conteoLevelLabel,
  conteoScore,
  conteoSession,
  stepDots,
  type ConteoRound,
  type Dot,
} from "@/modules/aon/conteo";
import { mulberry32, type Rng } from "@/modules/compass/rng";
import { fmtSec, mean, pct, tallyRow } from "@/modules/aon/report";
import type { AonBreakdownRow, AonLevel, AonRunProps } from "@/modules/aon/types";
import { useGameLoop } from "@/components/compass/use-game-loop";
import { AonFrame, useElapsed, useExamClock, useInterruptions, useKeys } from "../kit";
import { useAonFx } from "../fx";
import { AON_TEXTURES } from "../art";
import { useImages } from "../use-image";
import "./conteo.css";

/** run = ronda en curso · mark = marca breve de Práctica antes de la siguiente · done = terminado. */
type SimPhase = "run" | "mark" | "done";

interface Rec {
  level: AonLevel;
  count: number;
  chosen: number | null;
  rt: number | null;
  ok: boolean;
  /** Crédito por rapidez (0-1). */
  credit: number;
  /** Acierto dentro del tiempo de crédito completo. */
  fast: boolean;
}

interface Sim {
  dots: Dot[];
  rng: Rng;
  /** Segundos simulados desde el primer cuadro de la ronda. */
  t: number;
  phase: SimPhase;
}

interface Mark {
  /** Índice de la cápsula elegida (null = sin respuesta). */
  chosen: number | null;
  ok: boolean;
}

const CYAN = "#5fd4e6";
const LIME = "#c8f560";
const GOLD = "#e3c98a";

/**
 * Textura del radar (1024²): radio del borde de la pantalla verde y radio
 * exterior del bisel, en px de la textura (medidos sobre la imagen). El
 * círculo de rebote (`inner`) se hace coincidir con `SCREEN_R`.
 */
const RADAR_TEX = { size: 1024, screenR: 334, bezelR: 452 };
/** Periodo del barrido del radar (s). */
const SWEEP_SEC = 3.6;
/** Práctica: pausa hasta la ronda siguiente tras un acierto / error u omisión (ms). */
const BEAT_OK_MS = 220;
const BEAT_MISS_MS = 400;
/** Práctica/Tutorial: tras la última ronda, la marca se ve un instante antes del reporte. */
const LAST_BEAT_MS = 700;
/** Examen sin `examSec` (no debería ocurrir): duración de respaldo. */
const EXAM_FALLBACK_SEC = 150;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

function makeSim(r: ConteoRound): Sim {
  return {
    dots: r.dots.map((d) => ({ ...d })),
    rng: mulberry32(r.simSeed),
    t: 0,
    phase: "run",
  };
}

export function ConteoExercise(props: AonRunProps) {
  const { mode, level, seed, examSec, sessionSec, items, onFinish, onQuit } = props;
  const exam = mode === "exam";
  const tutorial = mode === "tutorial";
  const examLen = examSec ?? (sessionSec > 0 ? sessionSec : EXAM_FALLBACK_SEC);
  /** Rondas planeadas (Práctica/Tutorial). En Examen se generan al vuelo: null. */
  const planned = useMemo(
    () =>
      tutorial
        ? CONTEO_TUTORIAL
        : exam
          ? null
          : conteoSession(seed, level, Math.max(1, items || 10)),
    [tutorial, exam, seed, level, items],
  );
  const firstRound = useMemo(
    () => (planned ? planned[0] : conteoExamRound(seed, 0, 0, examLen)),
    [planned, seed, examLen],
  );

  const [idx, setIdx] = useState(0);
  const [round, setRound] = useState<ConteoRound>(firstRound);
  const [mark, setMark] = useState<Mark | null>(null);
  const [last, setLast] = useState<Rec | null>(null);
  const [size, setSize] = useState(340);

  const idxRef = useRef(0);
  const roundRef = useRef<ConteoRound>(firstRound);
  const sim = useRef<Sim>(makeSim(firstRound));
  const records = useRef<Rec[]>([]);
  const maxLevel = useRef<AonLevel>(firstRound.level);
  const finished = useRef(false);
  const beatTimer = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const elapsed = useElapsed();
  const interruptions = useInterruptions();
  const fx = useAonFx();
  const fxRef = useRef(fx);
  fxRef.current = fx;
  const imgs = useImages({ radar: AON_TEXTURES.radar });
  const radarImg = useRef<HTMLImageElement | undefined>(undefined);
  radarImg.current = imgs.radar;
  const reducedMotion = useRef(prefersReducedMotion());
  const capRefs = useRef<(HTMLButtonElement | null)[]>([]);
  /** Inicio (performance.now) de la ronda actual, para el pulso de inicio. */
  const roundStartAt = useRef(performance.now());

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    // Examen: la ronda que corta el reloj no se contabiliza (no se agotó su ventana).
    const cutoff = sim.current.phase === "run" && records.current.length === idxRef.current ? 1 : 0;
    sim.current.phase = "done";
    if (beatTimer.current !== null) window.clearTimeout(beatTimer.current);
    const recs = records.current;
    const total = planned ? planned.length : recs.length;
    const answered = recs.filter((r) => r.chosen !== null);
    const hits = recs.filter((r) => r.ok);
    const correct = hits.length;
    const incorrect = answered.length - correct;
    const omitted = total - correct - incorrect;
    const timeouts = recs.length - answered.length;
    const rts = answered.map((r) => r.rt ?? 0);
    const hitRts = hits.map((r) => r.rt ?? 0);
    const fastHits = hits.filter((r) => r.fast).length;
    const credits = recs.map((r) => r.credit);
    const score = conteoScore(credits, total);
    const speedIndex = mean(hits.map((r) => r.credit));
    const diffs = answered.map((r) => (r.chosen ?? 0) - r.count);
    const absMean = mean(diffs.map((d) => Math.abs(d)));
    const signed = mean(diffs);
    const breakdown: AonBreakdownRow[] = [];
    for (const r of recs) tallyRow(breakdown, "Nivel", conteoLevelLabel(r.level), r.ok);
    for (const r of recs)
      tallyRow(breakdown, "Respuesta rápida", conteoLevelLabel(r.level), r.ok && r.fast);
    const avgHitRt = mean(hitRts);
    const bias =
      signed === null || Math.abs(signed) < 0.25
        ? "Sin sesgo"
        : signed > 0
          ? `Sobrestimas (+${signed.toFixed(1)})`
          : `Subestimas (${signed.toFixed(1)})`;
    onFinish({
      total,
      correct,
      incorrect,
      omitted,
      responseTimesSec: rts,
      durationSec: elapsed(),
      levelReached: maxLevel.current,
      score,
      metrics: [
        {
          key: "rt_correct",
          label: "Tiempo en aciertos",
          value: fmtSec(avgHitRt),
          hint: "Promedio desde que aparece la ronda hasta tu respuesta correcta.",
          higherIsBetter: false,
        },
        {
          key: "accuracy",
          label: "Precisión",
          value: `${pct(correct, total)}%`,
          higherIsBetter: true,
        },
        {
          key: "speed_index",
          label: "Índice de rapidez",
          value: speedIndex === null ? "—" : `${Math.round(speedIndex * 100)}%`,
          hint: `Crédito medio de tus aciertos: 100 % si respondes rápido, ${Math.round(
            CONTEO_MIN_CREDIT * 100,
          )} % al final de la ventana.`,
          higherIsBetter: true,
        },
        {
          key: "fast_hits",
          label: "Aciertos rápidos",
          value: `${fastHits}/${correct}`,
          hint: "Aciertos con crédito completo (dentro del tiempo rápido del nivel).",
          higherIsBetter: true,
        },
        {
          key: "omitted",
          label: "Omisiones",
          value: String(omitted),
          hint: "Rondas en las que se agotó la ventana sin responder.",
          higherIsBetter: false,
        },
        ...(exam
          ? [
              {
                key: "rounds",
                label: "Rondas completadas",
                value: String(total),
                hint: "El examen es continuo: responder rápido permite completar más rondas.",
                higherIsBetter: true,
              },
            ]
          : []),
        {
          key: "mean_diff",
          label: "Diferencia media",
          value: absMean === null ? "—" : `${absMean.toFixed(1)} puntos`,
          hint: "Distancia promedio entre el total elegido y el real.",
          higherIsBetter: false,
        },
        { key: "bias", label: "Tendencia", value: bias, hint: "Signo medio del error de conteo." },
      ],
      breakdown,
      interruptions: interruptions.current,
      raw: {
        rounds: total,
        answered: answered.length,
        timeouts,
        cutoff,
        sumCredit: credits.reduce((a, c) => a + c, 0),
        minCredit: CONTEO_MIN_CREDIT,
        meanRtCorrect: avgHitRt ?? 0,
        fastCorrect: fastHits,
        sumAbsDiff: diffs.reduce((a, d) => a + Math.abs(d), 0),
        meanSignedDiff: signed ?? 0,
        over: diffs.filter((d) => d > 0).length,
        under: diffs.filter((d) => d < 0).length,
      },
    });
  }, [planned, exam, onFinish, elapsed, interruptions]);

  const remaining = useExamClock(exam ? examLen : null, finish);

  const startRound = useCallback((i: number, r: ConteoRound) => {
    idxRef.current = i;
    roundRef.current = r;
    sim.current = makeSim(r);
    if (r.level > maxLevel.current) maxLevel.current = r.level;
    roundStartAt.current = performance.now();
    // Examen: el banner de fase (si cambia el nivel) se superpone sin pausar la ronda.
    fxRef.current.phase(r.level);
    fxRef.current.sfx("radar_ping", { volume: 0.6 });
    setIdx(i);
    setRound(r);
    setMark(null);
  }, []);

  const advance = useCallback(() => {
    beatTimer.current = null;
    if (finished.current) return;
    const i = idxRef.current + 1;
    if (planned) {
      if (i >= planned.length) finish();
      else startRound(i, planned[i]);
    } else {
      startRound(i, conteoExamRound(seed, i, elapsed(), examLen, roundRef.current));
    }
  }, [planned, finish, startRound, seed, elapsed, examLen]);

  const resolve = useCallback(
    (opt: number | null) => {
      const s = sim.current;
      if (s.phase !== "run" || finished.current) return;
      const r = roundRef.current;
      const chosen = opt === null ? null : r.options[opt];
      const ok = chosen === r.count;
      const rt = opt === null ? null : Math.min(s.t, r.params.answerSec ?? Infinity);
      const credit = conteoCredit(ok, rt, r.params);
      const rec: Rec = {
        level: r.level,
        count: r.count,
        chosen,
        rt,
        ok,
        credit,
        fast: ok && credit >= 1,
      };
      records.current.push(rec);
      // Respuesta: en Examen `fx` sólo confirma (sin color ni sonido de acierto).
      if (opt === null) fxRef.current.feedback("timeout", wrapRef.current);
      else fxRef.current.feedback(ok ? "correct" : "wrong", capRefs.current[opt]);
      if (exam) {
        // Sin descanso: la ronda siguiente empieza en este mismo cuadro.
        advance();
        return;
      }
      s.phase = "mark";
      setMark({ chosen: opt, ok });
      setLast(rec);
      const isLast = !!planned && idxRef.current >= planned.length - 1;
      beatTimer.current = window.setTimeout(
        advance,
        isLast ? LAST_BEAT_MS : ok ? BEAT_OK_MS : BEAT_MISS_MS,
      );
    },
    [exam, planned, advance],
  );

  useEffect(
    () => () => {
      if (beatTimer.current !== null) window.clearTimeout(beatTimer.current);
    },
    [],
  );

  // Primera ronda: registra el nivel inicial (sin banner: lo anuncia el conteo de inicio) y ping.
  useEffect(() => {
    roundStartAt.current = performance.now();
    fxRef.current.phase(firstRound.level);
    fxRef.current.sfx("radar_ping", { volume: 0.6 });
  }, [firstRound]);

  const onStep = useCallback(
    (_t: number, dt: number) => {
      const s = sim.current;
      if (s.phase === "done") return;
      const r = roundRef.current;
      // Los puntos nunca se detienen: siguen moviéndose mientras respondes.
      stepDots(s.dots, dt, r.params, s.rng);
      s.t += dt;
      if (s.phase === "run" && r.params.answerSec !== null && s.t >= r.params.answerSec) {
        resolve(null);
      }
    },
    [resolve],
  );

  // Tamaño cuadrado responsivo.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const byH = Math.max(250, Math.round(window.innerHeight * 0.52));
      setSize(Math.max(230, Math.min(440, el.clientWidth, byH)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(size * dpr) || canvas.height !== Math.round(size * dpr)) {
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    const s = sim.current;
    const r = roundRef.current;
    const c = size / 2;
    const img = radarImg.current;
    const reduced = reducedMotion.current;
    const now = performance.now();
    // En pantallas chicas se recorta más bisel para que el campo sea grande.
    const bezelK = img ? (size >= 380 ? RADAR_TEX.bezelR / RADAR_TEX.screenR : 1.2) : 1;
    // `inner` = radio del círculo de rebote = borde de la pantalla verde.
    const inner = img ? c / bezelK - 1 : size / 2 - 23;

    if (img) {
      // Instrumento: sombra, textura recortada en círculo y aro exterior.
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.75)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = "#05080c";
      ctx.beginPath();
      ctx.arc(c, c, inner * bezelK - 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.arc(c, c, inner * bezelK - 1, 0, Math.PI * 2);
      ctx.clip();
      const tex = (inner * RADAR_TEX.size) / RADAR_TEX.screenR;
      ctx.drawImage(img, c - tex / 2, c - tex / 2, tex, tex);
      ctx.restore();
      ctx.strokeStyle = "rgba(0,0,0,0.6)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(c, c, inner * bezelK - 1.5, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Respaldo vectorial (sin textura).
      const R = inner + 3;
      const bg = ctx.createRadialGradient(c, c, 0, c, c, R);
      bg.addColorStop(0, "rgba(20,70,90,0.35)");
      bg.addColorStop(1, "rgba(3,10,24,0.2)");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(c, c, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.shadowColor = CYAN;
      ctx.shadowBlur = 18;
      ctx.strokeStyle = CYAN;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(c, c, R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // ── Capa de pantalla (recortada al círculo verde): barrido y pulso de inicio.
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, inner, 0, Math.PI * 2);
    ctx.clip();
    if (!reduced) {
      const a = ((now / 1000) * Math.PI * 2) / SWEEP_SEC;
      const wedge = 1.25;
      const conic = typeof ctx.createConicGradient === "function";
      if (conic) {
        const g = ctx.createConicGradient(a - wedge, c, c);
        const f = wedge / (Math.PI * 2);
        g.addColorStop(0, "rgba(120,255,170,0)");
        g.addColorStop(f * 0.85, "rgba(120,255,170,0.10)");
        g.addColorStop(f, "rgba(150,255,190,0.24)");
        g.addColorStop(f + 0.001, "rgba(120,255,170,0)");
        g.addColorStop(1, "rgba(120,255,170,0)");
        ctx.fillStyle = g;
        ctx.fillRect(c - inner, c - inner, inner * 2, inner * 2);
      } else {
        for (let k = 0; k < 10; k++) {
          ctx.fillStyle = `rgba(120,255,170,${(0.022 * (k + 1)).toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(c, c);
          ctx.arc(c, c, inner, a - wedge + (k * wedge) / 10, a - wedge + ((k + 1) * wedge) / 10);
          ctx.closePath();
          ctx.fill();
        }
      }
      // Borde de ataque del barrido.
      ctx.strokeStyle = "rgba(170,255,200,0.35)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.lineTo(c + Math.cos(a) * inner, c + Math.sin(a) * inner);
      ctx.stroke();
    }
    const sinceStart = (now - roundStartAt.current) / 1000;
    if (sinceStart < 0.7 && !reduced) {
      const k = sinceStart / 0.7;
      ctx.strokeStyle = `rgba(170,255,200,${(0.45 * (1 - k)).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c, c, inner * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Ventana de respuesta: arco dorado que se vacía (en el aro oscuro del CRT).
    if (s.phase === "run" && r.params.answerSec !== null) {
      const frac = Math.max(0, 1 - s.t / r.params.answerSec);
      const ar = img ? inner * 1.065 : inner + 15;
      ctx.save();
      ctx.strokeStyle = "rgba(227,201,138,0.16)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(c, c, ar, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowColor = frac < 0.3 ? "#f0826e" : GOLD;
      ctx.shadowBlur = 10;
      ctx.strokeStyle = frac < 0.3 ? "#f3a37f" : GOLD;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(c, c, ar, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Puntos siempre visibles y en movimiento (también mientras respondes).
    const dr = Math.max(3.2, r.params.dotR * inner);
    // 1) Estelas cónicas (debajo de todos los puntos, sin cabeza redonda).
    for (const d of s.dots) {
      const x = c + d.x * inner;
      const y = c + d.y * inner;
      const sp = Math.hypot(d.vx, d.vy) || 1;
      const len = Math.min(dr * 4.5, sp * inner * 0.16);
      const ux = d.vx / sp;
      const uy = d.vy / sp;
      const tx = x - ux * len;
      const ty = y - uy * len;
      const g = ctx.createLinearGradient(x, y, tx, ty);
      g.addColorStop(0, "rgba(200,245,96,0.34)");
      g.addColorStop(1, "rgba(200,245,96,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - uy * dr * 0.8, y + ux * dr * 0.8);
      ctx.lineTo(x + uy * dr * 0.8, y - ux * dr * 0.8);
      ctx.lineTo(tx, ty);
      ctx.closePath();
      ctx.fill();
    }
    // 2) Halo de fósforo (aditivo) y 3) núcleo nítido.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const d of s.dots) {
      const x = c + d.x * inner;
      const y = c + d.y * inner;
      const hr = dr * 2.6;
      const g = ctx.createRadialGradient(x, y, dr * 0.6, x, y, hr);
      g.addColorStop(0, "rgba(200,245,96,0.42)");
      g.addColorStop(1, "rgba(200,245,96,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, hr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    for (const d of s.dots) {
      const x = c + d.x * inner;
      const y = c + d.y * inner;
      const g = ctx.createRadialGradient(x - dr * 0.3, y - dr * 0.3, 0, x, y, dr);
      g.addColorStop(0, "#fbffe8");
      g.addColorStop(0.5, LIME);
      g.addColorStop(1, "#86b52a");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, dr, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [size]);

  useGameLoop({ running: true, onStep, onFrame: draw });
  useEffect(() => draw(), [draw, round, imgs]);

  useKeys((e) => {
    if (/^[1-5]$/.test(e.key)) {
      e.preventDefault();
      // Mantener la tecla pulsada no debe responder las rondas siguientes.
      if (!e.repeat) choose(Number(e.key) - 1);
    }
  });

  function choose(i: number) {
    if (sim.current.phase !== "run" || finished.current) return;
    const el = capRefs.current[i];
    if (el) {
      el.classList.remove("is-press");
      void el.offsetWidth;
      el.classList.add("is-press");
    }
    fxRef.current.sfx("ui_select", { volume: 0.6 });
    resolve(i);
  }

  const total = planned ? planned.length : null;
  let status: string;
  let statusTone = "";
  if (exam || !last) {
    status = exam
      ? "Cuenta y responde: la ronda siguiente empieza al instante."
      : "Cuenta los puntos y elige el total cuanto antes (teclas 1-5).";
  } else if (last.chosen === null) {
    status = `Anterior: sin respuesta · eran ${last.count}`;
    statusTone = " is-miss";
  } else if (last.ok) {
    status = `Anterior: ✓ ${last.count} · ${fmtSec(last.rt)} · crédito ${Math.round(last.credit * 100)} %`;
    statusTone = " is-ok";
  } else {
    status = `Anterior: ✗ elegiste ${last.chosen} · eran ${last.count}`;
    statusTone = " is-bad";
  }

  const tag = exam
    ? "EXAMEN · CONTEO EN MOVIMIENTO"
    : tutorial
      ? `TUTORIAL · RONDA ${idx + 1} DE ${total ?? 0}`
      : `PRÁCTICA · NIVEL ${round.level}`;

  return (
    <AonFrame
      title="Conteo en movimiento"
      mode={mode}
      badge={total === null ? `RONDA ${idx + 1}` : `RONDA ${idx + 1}/${total}`}
      remainingSec={remaining}
      totalSec={exam ? examLen : null}
      tag={tag}
      hint="Cuenta los puntos en movimiento y elige el total cuanto antes · Clic o teclas 1-5"
      onQuit={onQuit}
    >
      <div className="ax-conteo">
        <div ref={wrapRef} className="ax-conteo-field">
          <canvas
            ref={canvasRef}
            className="ax-conteo-canvas"
            style={{ width: size, height: size }}
            role="img"
            aria-label="Círculo de radar con puntos en movimiento"
          />
        </div>
        <div className="ax-conteo-caps" role="group" aria-label="Opciones de total">
          {round.options.map((v, i) => {
            let cls = "ax-conteo-cap";
            if (mark) {
              if (i === mark.chosen) cls += mark.ok ? " is-correct" : " is-wrong";
              else if (!mark.ok && i === round.answerIndex) cls += " is-reveal";
              else cls += " is-dim";
            }
            return (
              <button
                key={i}
                ref={(el) => {
                  capRefs.current[i] = el;
                }}
                type="button"
                className={cls}
                style={{ "--i": i } as CSSProperties}
                disabled={mark !== null}
                onClick={() => choose(i)}
                aria-label={`${v} puntos (tecla ${i + 1})`}
              >
                <span className="ax-conteo-cap-n" aria-hidden="true">
                  {i + 1}
                </span>
                <span key={idx} className="ax-conteo-cap-v">
                  {v}
                </span>
              </button>
            );
          })}
        </div>
        <p className={`ax-conteo-status${statusTone}`} aria-live="polite">
          {status}
        </p>
      </div>
    </AonFrame>
  );
}
