/**
 * AON · Conteo en movimiento.
 *
 * Un anillo cian con N puntos lima que se mueven a la vez, rebotan en el
 * borde y cambian de dirección (física en `@/modules/aon/conteo`, paso fijo
 * vía use-game-loop, canvas escalado por devicePixelRatio). Al terminar la
 * observación los puntos desaparecen y se habilitan cinco cápsulas con
 * totales (clic o teclas 1-5 según la posición). La ventana de respuesta es
 * limitada: sin respuesta, la ronda cuenta como omitida.
 *
 * Práctica/Tutorial: tras cada ronda se revelan los puntos congelados, el
 * total real y la diferencia. Examen: reloj global, 10 rondas con progresión
 * fija (1,2,2,3,3,4,4,5,reto,reto), sin retroalimentación.
 *
 * Presentación: pantalla de radar (textura CRT con bisel) cuyo círculo verde
 * coincide con el círculo de rebote de la física; barrido giratorio dibujado
 * SIEMPRE debajo de los puntos (nunca los tapa) y puntos como ecos de fósforo
 * con estela corta y cónica (sin cabeza: no parece otro punto). Sonidos y
 * efectos vía `useAonFx` (en Examen no revelan aciertos).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  CONTEO_TUTORIAL,
  conteoLevelLabel,
  conteoSession,
  stepDots,
  type ConteoRound,
  type Dot,
} from "@/modules/aon/conteo";
import { mulberry32, type Rng } from "@/modules/compass/rng";
import { fmtSec, mean, pct, tallyRow } from "@/modules/aon/report";
import type { AonBreakdownRow, AonLevel, AonRunProps } from "@/modules/aon/types";
import { useGameLoop } from "@/components/compass/use-game-loop";
import { AonFrame, FeedbackBox, useElapsed, useExamClock, useInterruptions, useKeys } from "../kit";
import { useAonFx } from "../fx";
import { AON_TEXTURES } from "../art";
import { useImages } from "../use-image";
import "./conteo.css";

type Phase = "observe" | "answer" | "feedback" | "gap";

interface Rec {
  level: AonLevel;
  count: number;
  chosen: number | null;
  rt: number | null;
  ok: boolean;
}

interface Sim {
  dots: Dot[];
  rng: Rng;
  t: number;
  phase: Phase;
  answerStart: number;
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
/** Pausa extra en Examen cuando cambia el nivel: el banner de fase se ve sin tapar puntos. */
const PHASE_GAP_MS = 1900;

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
    phase: "observe",
    answerStart: 0,
  };
}

export function ConteoExercise(props: AonRunProps) {
  const { mode, level, seed, examSec, items, onFinish, onQuit } = props;
  const exam = mode === "exam";
  const tutorial = mode === "tutorial";
  const rounds = useMemo(
    () => (tutorial ? CONTEO_TUTORIAL : conteoSession(seed, mode, level, Math.max(1, items || 6))),
    [tutorial, seed, mode, level, items],
  );

  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>("observe");
  const [choice, setChoice] = useState<number | null>(null);
  const [size, setSize] = useState(340);
  const round = rounds[idx];

  const idxRef = useRef(0);
  const sim = useRef<Sim>(makeSim(rounds[0]));
  const records = useRef<Rec[]>([]);
  const maxLevel = useRef<AonLevel>(rounds[0].level);
  const finished = useRef(false);
  const gapTimer = useRef<number | null>(null);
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
  /** Inicio (performance.now) de la observación actual, para el pulso de inicio. */
  const roundStartAt = useRef(performance.now());

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    if (gapTimer.current !== null) window.clearTimeout(gapTimer.current);
    const recs = records.current;
    const total = rounds.length;
    const answered = recs.filter((r) => r.chosen !== null);
    const correct = recs.filter((r) => r.ok).length;
    const incorrect = answered.length - correct;
    const omitted = total - correct - incorrect;
    const rts = answered.map((r) => r.rt ?? 0);
    const diffs = answered.map((r) => (r.chosen ?? 0) - r.count);
    const absMean = mean(diffs.map((d) => Math.abs(d)));
    const signed = mean(diffs);
    const breakdown: AonBreakdownRow[] = [];
    for (const r of recs) tallyRow(breakdown, "Nivel", conteoLevelLabel(r.level), r.ok);
    const avgRt = mean(rts);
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
      metrics: [
        {
          key: "correct",
          label: "Respuestas correctas",
          value: `${correct}/${total}`,
          higherIsBetter: true,
        },
        {
          key: "mean_diff",
          label: "Diferencia media",
          value: absMean === null ? "—" : `${absMean.toFixed(1)} puntos`,
          hint: "Distancia promedio entre el total elegido y el real.",
          higherIsBetter: false,
        },
        { key: "incorrect", label: "Incorrectas", value: String(incorrect), higherIsBetter: false },
        {
          key: "omitted",
          label: "Omisiones",
          value: String(omitted),
          hint: "Rondas sin respuesta dentro de la ventana o no alcanzadas.",
          higherIsBetter: false,
        },
        { key: "rt", label: "Tiempo de respuesta", value: fmtSec(avgRt), higherIsBetter: false },
        {
          key: "accuracy",
          label: "Precisión general",
          value: `${pct(correct, total)}%`,
          higherIsBetter: true,
        },
        { key: "bias", label: "Tendencia", value: bias, hint: "Signo medio del error de conteo." },
      ],
      breakdown,
      interruptions: interruptions.current,
      raw: {
        rounds: total,
        presented: recs.length,
        answered: answered.length,
        timeouts: recs.length - answered.length,
        unreached: total - recs.length,
        sumAbsDiff: diffs.reduce((a, d) => a + Math.abs(d), 0),
        meanSignedDiff: signed ?? 0,
        over: diffs.filter((d) => d > 0).length,
        under: diffs.filter((d) => d < 0).length,
      },
    });
  }, [rounds, onFinish, elapsed, interruptions]);

  const remaining = useExamClock(exam ? examSec : null, finish);

  const startRound = useCallback(
    (i: number) => {
      const r = rounds[i];
      idxRef.current = i;
      sim.current = makeSim(r);
      if (r.level > maxLevel.current) maxLevel.current = r.level;
      setIdx(i);
      setChoice(null);
      setPhase("observe");
    },
    [rounds],
  );

  const next = useCallback(() => {
    if (finished.current) return;
    const i = idxRef.current + 1;
    if (i >= rounds.length) finish();
    else startRound(i);
  }, [rounds.length, finish, startRound]);

  const resolve = useCallback(
    (opt: number | null) => {
      const s = sim.current;
      if (s.phase !== "answer" || finished.current) return;
      const i = idxRef.current;
      const r = rounds[i];
      const chosen = opt === null ? null : r.options[opt];
      records.current.push({
        level: r.level,
        count: r.count,
        chosen,
        rt: opt === null ? null : (performance.now() - s.answerStart) / 1000,
        ok: chosen === r.count,
      });
      // Respuesta: en Examen `fx` sólo confirma (sin color ni sonido de acierto).
      if (opt === null) fxRef.current.feedback("timeout", wrapRef.current);
      else fxRef.current.feedback(chosen === r.count ? "correct" : "wrong", capRefs.current[opt]);
      s.phase = exam ? "gap" : "feedback";
      setChoice(opt);
      setPhase(s.phase);
      if (exam) {
        // Cambio de nivel: el banner de fase se anuncia en la pausa entre rondas.
        const nxt = rounds[i + 1];
        const levelChange = !!nxt && nxt.level !== r.level;
        if (levelChange) fxRef.current.phase(nxt.level);
        gapTimer.current = window.setTimeout(next, levelChange ? PHASE_GAP_MS : 450);
      }
    },
    [rounds, exam, next],
  );

  useEffect(
    () => () => {
      if (gapTimer.current !== null) window.clearTimeout(gapTimer.current);
    },
    [],
  );

  // Fase inicial (registra el nivel 1 sin banner: lo anuncia el conteo de inicio).
  useEffect(() => {
    fxRef.current.phase(rounds[0].level);
  }, [rounds]);

  // Inicio de cada ronda: ping del radar.
  useEffect(() => {
    roundStartAt.current = performance.now();
    fxRef.current.sfx("radar_ping", { volume: 0.7 });
  }, [idx]);

  const onStep = useCallback(
    (_t: number, dt: number) => {
      const s = sim.current;
      const r = rounds[idxRef.current];
      if (s.phase === "observe") {
        stepDots(s.dots, dt, r.params, s.rng);
        s.t += dt;
        if (s.t >= r.params.observeSec) {
          s.phase = "answer";
          s.t = 0;
          s.answerStart = performance.now();
          fxRef.current.sfx("freeze", { volume: 0.7 });
          setPhase("answer");
        }
      } else if (s.phase === "answer") {
        s.t += dt;
        if (r.params.answerSec !== null && s.t >= r.params.answerSec) resolve(null);
      }
    },
    [rounds, resolve],
  );

  // Tamaño cuadrado responsivo.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const byH = Math.max(260, Math.round(window.innerHeight * 0.56));
      setSize(Math.max(240, Math.min(460, el.clientWidth, byH)));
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
    const r = rounds[idxRef.current];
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
    if (!reduced && (s.phase === "observe" || s.phase === "answer")) {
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
    if (s.phase === "observe" && sinceStart < 0.7 && !reduced) {
      const k = sinceStart / 0.7;
      ctx.strokeStyle = `rgba(170,255,200,${(0.45 * (1 - k)).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c, c, inner * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Ventana de respuesta: arco dorado que se vacía (en el aro oscuro del CRT).
    if (s.phase === "answer" && r.params.answerSec !== null) {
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

    const showDots = s.phase === "observe" || s.phase === "feedback";
    if (showDots) {
      const dr = Math.max(3.2, r.params.dotR * inner);
      const moving = s.phase === "observe";
      // 1) Estelas cónicas (debajo de todos los puntos, sin cabeza redonda).
      if (moving) {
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
      }
      // 2) Halo de fósforo (aditivo) y 3) núcleo nítido.
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const d of s.dots) {
        const x = c + d.x * inner;
        const y = c + d.y * inner;
        const hr = dr * 2.6;
        const g = ctx.createRadialGradient(x, y, dr * 0.6, x, y, hr);
        g.addColorStop(0, moving ? "rgba(200,245,96,0.42)" : "rgba(200,245,96,0.3)");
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
        ctx.globalAlpha = moving ? 1 : 0.9;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, dr, 0, Math.PI * 2);
        ctx.fill();
        if (!moving) {
          // Revisión (Práctica): aro fino alrededor de cada punto congelado.
          ctx.strokeStyle = "rgba(244,255,214,0.55)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(x, y, dr + 3, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    } else if (s.phase === "answer") {
      ctx.save();
      ctx.shadowColor = "rgba(150,255,190,0.8)";
      ctx.shadowBlur = 16;
      ctx.fillStyle = "rgba(190,255,210,0.8)";
      ctx.font = `400 ${Math.round(inner * 0.5)}px 'Instrument Serif', serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", c, c + inner * 0.03);
      ctx.restore();
    }
  }, [size, rounds]);

  useGameLoop({ running: phase === "observe" || phase === "answer", onStep, onFrame: draw });
  useEffect(() => draw(), [draw, phase, idx, imgs]);

  useKeys((e) => {
    if (phase === "answer" && /^[1-5]$/.test(e.key)) {
      e.preventDefault();
      choose(Number(e.key) - 1);
    } else if (phase === "feedback" && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      next();
    }
  });

  function choose(i: number) {
    if (sim.current.phase !== "answer") return;
    const el = capRefs.current[i];
    if (el) {
      el.classList.remove("is-press");
      void el.offsetWidth;
      el.classList.add("is-press");
    }
    fxRef.current.sfx("ui_select", { volume: 0.6 });
    resolve(i);
  }

  const rec = phase === "feedback" ? records.current[records.current.length - 1] : null;
  const last = idx === rounds.length - 1;
  const status =
    phase === "observe"
      ? "Observa y cuenta los puntos…"
      : phase === "answer"
        ? "¿Cuántos puntos había? Elige el total (teclas 1-5)."
        : "";

  const tag = exam
    ? "EXAMEN · CONTEO EN MOVIMIENTO"
    : tutorial
      ? `TUTORIAL · RONDA ${idx + 1} DE ${rounds.length}`
      : `PRÁCTICA · NIVEL ${round.level}`;

  return (
    <AonFrame
      title="Conteo en movimiento"
      mode={mode}
      badge={exam ? `RONDA ${idx + 1}` : `RONDA ${idx + 1}/${rounds.length}`}
      remainingSec={remaining}
      totalSec={examSec}
      tag={tag}
      hint="Cuenta los puntos en movimiento y selecciona el total · Clic o teclado numérico (1-5)"
      onQuit={onQuit}
    >
      <div className="ax-conteo">
        <div ref={wrapRef} className="ax-conteo-field">
          <canvas
            ref={canvasRef}
            className="ax-conteo-canvas"
            style={{ width: size, height: size }}
            role="img"
            aria-label={
              phase === "observe"
                ? "Círculo con puntos en movimiento"
                : phase === "feedback"
                  ? `Había ${round.count} puntos`
                  : "Círculo sin puntos visibles"
            }
          />
        </div>
        <p className="ax-conteo-status" aria-live="polite">
          {status}
        </p>
        <div className="ax-conteo-caps" role="group" aria-label="Opciones de total">
          {round.options.map((v, i) => {
            const reveal = phase !== "observe";
            let cls = "ax-conteo-cap";
            if (phase === "feedback") {
              if (i === round.answerIndex) cls += " is-correct";
              else if (i === choice) cls += " is-wrong";
              else cls += " is-dim";
            } else if (phase === "gap" && i === choice) cls += " is-selected";
            return (
              <button
                key={`${idx}-${i}`}
                ref={(el) => {
                  capRefs.current[i] = el;
                }}
                type="button"
                className={cls}
                style={{ "--i": i } as CSSProperties}
                disabled={phase !== "answer"}
                onClick={() => choose(i)}
                aria-label={
                  reveal
                    ? `${v} puntos (tecla ${i + 1})`
                    : `Opción ${i + 1}, disponible al terminar la observación`
                }
              >
                <span className="ax-conteo-cap-n" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="ax-conteo-cap-v">{reveal ? v : "·"}</span>
              </button>
            );
          })}
        </div>
        {rec && (
          <FeedbackBox
            ok={rec.chosen === null ? false : rec.ok}
            title={rec.chosen === null ? "Sin respuesta" : rec.ok ? "Correcto" : "Incorrecto"}
            onNext={next}
            nextLabel={
              last
                ? tutorial
                  ? "Terminar (Enter)"
                  : "Ver resultados (Enter)"
                : "Siguiente (Enter)"
            }
          >
            Había <strong>{rec.count}</strong> puntos.{" "}
            {rec.chosen === null
              ? "Se agotó la ventana de respuesta: la ronda cuenta como omitida."
              : rec.ok
                ? `Elegiste ${rec.chosen}: conteo exacto.`
                : `Elegiste ${rec.chosen}: diferencia de ${Math.abs(rec.chosen - rec.count)} ${
                    Math.abs(rec.chosen - rec.count) === 1 ? "punto" : "puntos"
                  } (${rec.chosen > rec.count ? "de más" : "de menos"}).`}
          </FeedbackBox>
        )}
      </div>
    </AonFrame>
  );
}
