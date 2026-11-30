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
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
      const r = rounds[idxRef.current];
      const chosen = opt === null ? null : r.options[opt];
      records.current.push({
        level: r.level,
        count: r.count,
        chosen,
        rt: opt === null ? null : (performance.now() - s.answerStart) / 1000,
        ok: chosen === r.count,
      });
      s.phase = exam ? "gap" : "feedback";
      setChoice(opt);
      setPhase(s.phase);
      if (exam) gapTimer.current = window.setTimeout(next, 450);
    },
    [rounds, exam, next],
  );

  useEffect(
    () => () => {
      if (gapTimer.current !== null) window.clearTimeout(gapTimer.current);
    },
    [],
  );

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
      const byH = Math.max(240, Math.round(window.innerHeight * 0.5));
      setSize(Math.max(220, Math.min(400, el.clientWidth, byH)));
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
    const s = sim.current;
    const r = rounds[idxRef.current];
    const c = size / 2;
    const R = size / 2 - 20;
    const inner = R - 3;

    // Fondo del instrumento.
    const bg = ctx.createRadialGradient(c, c, 0, c, c, R);
    bg.addColorStop(0, "rgba(20,70,90,0.35)");
    bg.addColorStop(1, "rgba(3,10,24,0.2)");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.fill();

    // Anillos y marcas exteriores tenues.
    ctx.strokeStyle = "rgba(95,212,230,0.14)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(c, c, R + 12, 0, Math.PI * 2);
    ctx.stroke();
    for (let d = 0; d < 360; d += 10) {
      const a = (d * Math.PI) / 180;
      const l = d % 30 === 0 ? 7 : 4;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * (R + 6), c + Math.sin(a) * (R + 6));
      ctx.lineTo(c + Math.cos(a) * (R + 6 + l), c + Math.sin(a) * (R + 6 + l));
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(95,212,230,0.08)";
    ctx.beginPath();
    ctx.moveTo(c - inner, c);
    ctx.lineTo(c + inner, c);
    ctx.moveTo(c, c - inner);
    ctx.lineTo(c, c + inner);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(c, c, inner * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    // Anillo principal neón.
    ctx.save();
    ctx.shadowColor = CYAN;
    ctx.shadowBlur = 18;
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Ventana de respuesta: arco dorado que se vacía.
    if (s.phase === "answer" && r.params.answerSec !== null) {
      const frac = Math.max(0, 1 - s.t / r.params.answerSec);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(c, c, R + 12, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.stroke();
      ctx.lineCap = "butt";
    }

    const showDots = s.phase === "observe" || s.phase === "feedback";
    if (showDots) {
      const dr = Math.max(3, r.params.dotR * inner);
      const moving = s.phase === "observe";
      for (const d of s.dots) {
        const x = c + d.x * inner;
        const y = c + d.y * inner;
        if (moving) {
          ctx.strokeStyle = "rgba(200,245,96,0.22)";
          ctx.lineWidth = dr * 1.3;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x - d.vx * inner * 0.14, y - d.vy * inner * 0.14);
          ctx.lineTo(x, y);
          ctx.stroke();
          ctx.lineCap = "butt";
        }
        ctx.save();
        ctx.shadowColor = LIME;
        ctx.shadowBlur = moving ? 12 : 6;
        const g = ctx.createRadialGradient(x - dr * 0.3, y - dr * 0.3, 0, x, y, dr);
        g.addColorStop(0, "#f4ffd6");
        g.addColorStop(0.55, LIME);
        g.addColorStop(1, "#7fae1e");
        ctx.globalAlpha = moving ? 1 : 0.85;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, dr, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (s.phase === "answer") {
      ctx.fillStyle = "rgba(95,212,230,0.55)";
      ctx.font = `700 ${Math.round(size * 0.2)}px 'Instrument Serif', serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", c, c);
    }
  }, [size, rounds]);

  useGameLoop({ running: phase === "observe" || phase === "answer", onStep, onFrame: draw });
  useEffect(() => draw(), [draw, phase, idx]);

  useKeys((e) => {
    if (phase === "answer" && /^[1-5]$/.test(e.key)) {
      e.preventDefault();
      resolve(Number(e.key) - 1);
    } else if (phase === "feedback" && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      next();
    }
  });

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
                type="button"
                className={cls}
                disabled={phase !== "answer"}
                onClick={() => resolve(i)}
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
