/**
 * AON · Dirección con flechas — un solo viaje continuo (memoria de trabajo).
 *
 * Paso 0: el avión renderizado en 3D aparece en el dial con su orientación y
 * se pregunta hacia dónde mira. Después el avión NO vuelve a mostrarse: cada
 * paso enseña UNA sola flecha (giro relativo a la orientación actual:
 * ↑ mantener · → derecha · ← izquierda · ↓ media vuelta) y se pregunta la nueva
 * orientación. El usuario mantiene el rumbo en mente y le suma cada giro.
 *
 * La orientación real siempre avanza con la flecha, responda lo que responda
 * el usuario; cada paso se califica contra ella. Los niveles cambian qué
 * flechas aparecen, cuánto tiempo se ve la flecha y la ventana de respuesta.
 * En Examen la progresión 1→5→reto final recorre el MISMO viaje (no se
 * reinicia la orientación ni se vuelve a ver el avión).
 *
 * Respuesta: ARRIBA / DERECHA / ABAJO / IZQUIERDA con clic o flechas del
 * teclado. Práctica: tras cada paso se revela brevemente la orientación
 * correcta (para resincronizar) y el viaje sigue solo. Tutorial: explicación
 * de cada paso y avance manual. Examen: confirmación neutra, sin revelar.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ARROW_GLYPH,
  ARROW_NAME,
  FLECHAS_GAP_SEC,
  FLECHAS_TUTORIAL,
  FLECHAS_TUTORIAL_PARAMS,
  HEADING_LABEL,
  flechasLevelLabel,
  flechasParams,
  flechasTrip,
  longestStreak,
  stepKindLabel,
  type Arrow,
  type FlechasParams,
  type FlechasStep,
  type Heading,
} from "@/modules/aon/flechas";
import { fmtSec, mean, pct, tallyRow } from "@/modules/aon/report";
import type { AonBreakdownRow, AonLevel, AonRunProps } from "@/modules/aon/types";
import { AON_SPRITES } from "../art";
import { useAonFx } from "../fx";
import { AonFrame, FeedbackBox, useElapsed, useExamClock, useInterruptions, useKeys } from "../kit";
import "./flechas.css";

/** answer = estímulo y teclas activas · feedback = revelado (Práctica/Tutorial) · gap = pausa en blanco. */
type Phase = "answer" | "feedback" | "gap";

interface Rec {
  step: FlechasStep;
  chosen: Heading | null;
  rt: number | null;
  ok: boolean;
  /** El paso anterior fue un error u omisión (¿se resincronizó?). */
  afterMiss: boolean;
}

const ARROW_ROT: Record<Arrow, number> = { up: 0, right: 90, down: 180, left: 270 };
const KEY_TO_HEADING: Record<string, Heading> = {
  ArrowUp: 0,
  ArrowRight: 90,
  ArrowDown: 180,
  ArrowLeft: 270,
};
const PAD: { h: Heading; area: string; arrow: Arrow }[] = [
  { h: 0, area: "up", arrow: "up" },
  { h: 270, area: "left", arrow: "left" },
  { h: 90, area: "right", arrow: "right" },
  { h: 180, area: "down", arrow: "down" },
];
/** Práctica: duración del revelado antes del paso siguiente (ms). */
const REVEAL_OK_MS = 450;
const REVEAL_MISS_MS = 1300;

/** Silueta vectorial de respaldo (nariz hacia arriba, 0°) si el sprite no carga. */
const PLANE_BODY =
  "M0,-42 C5,-42 7,-35 7,-26 L7,-10 L42,8 L42,16 L7,8 L6,26 L17,34 L17,40 L0,36 L-17,40 L-17,34 L-6,26 L-7,8 L-42,16 L-42,8 L-7,-10 L-7,-26 C-7,-35 -5,-42 0,-42 Z";

/**
 * Avión renderizado en 3D visto desde arriba. El sprite tiene la nariz hacia
 * ARRIBA a 0°, así que rotarlo exactamente `heading` grados da la orientación
 * exacta. Nunca se anima la rotación (el avión no gira en pantalla).
 */
function Plane({ heading, className }: { heading: Heading; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) {
    return (
      <svg viewBox="-50 -50 100 100" className={className} aria-hidden="true">
        <g transform={`rotate(${heading})`}>
          <path d={PLANE_BODY} className="ax-flechas-plane-body" />
        </g>
      </svg>
    );
  }
  return (
    <img
      src={AON_SPRITES.planeTop}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
      className={`${className ?? ""} is-sprite`}
      style={{ transform: `rotate(${heading}deg)` }}
      onError={() => setBroken(true)}
    />
  );
}

/** Flecha de instrucción (glifo de pantalla). */
function ArrowIcon({ arrow, className }: { arrow: Arrow; className?: string }) {
  return (
    <svg viewBox="-50 -50 100 100" className={className} aria-hidden="true">
      <path
        d="M0,-38 L28,-6 L11,-6 L11,36 L-11,36 L-11,-6 L-28,-6 Z"
        transform={`rotate(${ARROW_ROT[arrow]})`}
        className="ax-flechas-arrow-shape"
      />
    </svg>
  );
}

function Dial({
  children,
  label,
  pulse,
  active,
}: {
  children: ReactNode;
  label: string;
  /** Cambia en cada estímulo nuevo: dispara el pulso de luz del anillo. */
  pulse: string;
  /** Anillo encendido (hay estímulo en pantalla). */
  active: boolean;
}) {
  const ticks = [];
  for (let d = 0; d < 360; d += 10) {
    const a = (d * Math.PI) / 180;
    const major = d % 90 === 0;
    const mid = d % 30 === 0;
    const r1 = 46;
    const r2 = major ? 40.5 : mid ? 43 : 44.4;
    ticks.push(
      <line
        key={d}
        x1={Math.sin(a) * r1}
        y1={-Math.cos(a) * r1}
        x2={Math.sin(a) * r2}
        y2={-Math.cos(a) * r2}
        className={major ? "is-major" : mid ? "is-mid" : undefined}
      />,
    );
  }
  return (
    <div className={`ax-flechas-dial${active ? " is-active" : ""}`} role="img" aria-label={label}>
      <i className="ax-flechas-dial-halo" aria-hidden="true" />
      <svg viewBox="-50 -50 100 100" className="ax-flechas-dial-ring" aria-hidden="true">
        <defs>
          <radialGradient id="ax-flechas-face-grad" cx="50%" cy="38%" r="65%">
            <stop offset="0%" stopColor="#0d2f52" />
            <stop offset="70%" stopColor="#061a33" />
            <stop offset="100%" stopColor="#030c1c" />
          </radialGradient>
        </defs>
        {/* Corchetes exteriores (sin significado direccional: los cuatro iguales). */}
        {[45, 135, 225, 315].map((d) => (
          <path
            key={d}
            d="M-9,-49.2 A49.2,49.2 0 0 1 9,-49.2"
            transform={`rotate(${d})`}
            className="ax-flechas-dial-bracket"
          />
        ))}
        <circle r="46.6" className="ax-flechas-dial-outer" />
        <circle r="38" className="ax-flechas-dial-face" />
        <circle r="30" className="ax-flechas-dial-inner" />
        <circle r="38" className="ax-flechas-dial-glow" />
        <circle key={pulse} r="38" className="ax-flechas-dial-pulse" />
        {ticks}
      </svg>
      <div className="ax-flechas-dial-content">{children}</div>
    </div>
  );
}

export function FlechasExercise(props: AonRunProps) {
  const { mode, level, seed, examSec, items, onFinish, onQuit } = props;
  const exam = mode === "exam";
  const tutorial = mode === "tutorial";
  const fx = useAonFx();
  const trip = useMemo(
    () => (tutorial ? FLECHAS_TUTORIAL : flechasTrip(seed, mode, level, Math.max(2, items || 20))),
    [tutorial, seed, mode, level, items],
  );
  const steps = trip.steps;
  const paramsOf = useCallback(
    (st: FlechasStep): FlechasParams =>
      tutorial ? FLECHAS_TUTORIAL_PARAMS : flechasParams(st.level),
    [tutorial],
  );

  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>("answer");
  const [arrowShown, setArrowShown] = useState(true);
  const [choice, setChoice] = useState<Heading | null>(null);
  /** Tecla recién pulsada (anima la pulsación también con el teclado). */
  const [pressed, setPressed] = useState<Heading | null>(null);
  const keyEls = useRef<Partial<Record<Heading, HTMLButtonElement | null>>>({});

  const step = steps[idx];
  const p = paramsOf(step);
  const idxRef = useRef(0);
  const phaseRef = useRef<Phase>("answer");
  const answerStart = useRef(performance.now());
  const records = useRef<Rec[]>([]);
  const maxLevel = useRef<AonLevel>(steps[0].level);
  const finished = useRef(false);
  const elapsed = useElapsed();
  const interruptions = useInterruptions();

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    const recs = records.current;
    const total = steps.length;
    const answered = recs.filter((r) => r.chosen !== null);
    const correct = recs.filter((r) => r.ok).length;
    const incorrect = answered.length - correct;
    const omitted = total - correct - incorrect;
    const rts = answered.map((r) => r.rt ?? 0);
    const breakdown: AonBreakdownRow[] = [];
    for (const r of recs) tallyRow(breakdown, "Nivel", flechasLevelLabel(r.step.level), r.ok);
    for (const r of recs) tallyRow(breakdown, "Instrucción", stepKindLabel(r.step.arrow), r.ok);
    for (const r of recs) {
      if (r.step.index === 0) continue;
      tallyRow(
        breakdown,
        "Continuidad",
        r.afterMiss ? "Paso tras un error u omisión" : "Paso tras un acierto",
        r.ok,
      );
    }
    const acc = (f: (r: Rec) => boolean) => {
      const sub = recs.filter(f);
      return sub.length
        ? `${pct(sub.filter((r) => r.ok).length, sub.length)}% (${sub.length})`
        : "—";
    };
    const streak = longestStreak(recs.map((r) => r.ok));
    const afterMiss = recs.filter((r) => r.afterMiss);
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
          key: "accuracy",
          label: "Precisión general",
          value: `${pct(correct, total)}%`,
          higherIsBetter: true,
        },
        {
          key: "correct",
          label: "Pasos correctos",
          value: `${correct}/${total}`,
          higherIsBetter: true,
        },
        {
          key: "streak",
          label: "Racha máxima",
          value: `${streak} pasos`,
          hint: "Pasos consecutivos con la orientación correcta: mide cuánto sostienes el rumbo en mente.",
          higherIsBetter: true,
        },
        {
          key: "acc_after_miss",
          label: "Precisión tras un error",
          value: acc((r) => r.afterMiss),
          hint: "Pasos justo después de un error u omisión: capacidad de recuperar el rumbo real.",
          higherIsBetter: true,
        },
        { key: "incorrect", label: "Incorrectas", value: String(incorrect), higherIsBetter: false },
        {
          key: "omitted",
          label: "Omisiones",
          value: String(omitted),
          hint: "Sin respuesta dentro de la ventana o pasos no alcanzados.",
          higherIsBetter: false,
        },
        {
          key: "rt",
          label: "Tiempo de respuesta",
          value: fmtSec(mean(rts)),
          hint: "Desde que aparece la flecha hasta tu respuesta.",
          higherIsBetter: false,
        },
        {
          key: "acc_half_turns",
          label: "Precisión · medias vueltas (↓)",
          value: acc((r) => r.step.arrow === "down"),
          higherIsBetter: true,
        },
        {
          key: "acc_hidden",
          label: "Precisión · flecha ya oculta",
          value: acc((r) => r.step.arrow !== null && paramsOf(r.step).arrowSec !== null),
          hint: "Pasos en los que la flecha se apaga antes de responder.",
          higherIsBetter: true,
        },
      ],
      breakdown,
      interruptions: interruptions.current,
      raw: {
        steps: total,
        presented: recs.length,
        answered: answered.length,
        timeouts: recs.length - answered.length,
        unreached: total - recs.length,
        initialHeading: trip.initial,
        longestStreak: streak,
        afterMissSteps: afterMiss.length,
        afterMissCorrect: afterMiss.filter((r) => r.ok).length,
        halfTurnSteps: recs.filter((r) => r.step.arrow === "down").length,
      },
    });
  }, [steps, trip.initial, onFinish, elapsed, interruptions, paramsOf]);

  const remaining = useExamClock(exam ? examSec : null, finish);

  const startStep = useCallback(
    (i: number) => {
      const st = steps[i];
      idxRef.current = i;
      if (st.level > maxLevel.current) maxLevel.current = st.level;
      answerStart.current = performance.now();
      phaseRef.current = "answer";
      setIdx(i);
      setChoice(null);
      setPressed(null);
      setArrowShown(true);
      setPhase("answer");
    },
    [steps],
  );

  const next = useCallback(() => {
    if (finished.current) return;
    const i = idxRef.current + 1;
    if (i >= steps.length) finish();
    else startStep(i);
  }, [steps.length, finish, startStep]);

  const resolve = useCallback(
    (h: Heading | null) => {
      if (phaseRef.current !== "answer" || finished.current) return;
      const st = steps[idxRef.current];
      const prev = records.current[records.current.length - 1];
      const ok = h === st.heading;
      records.current.push({
        step: st,
        chosen: h,
        rt: h === null ? null : (performance.now() - answerStart.current) / 1000,
        ok,
        afterMiss: !!prev && !prev.ok,
      });
      const ph: Phase = exam ? "gap" : "feedback";
      phaseRef.current = ph;
      setChoice(h);
      setPhase(ph);
      // Sonido y efectos: `fx.feedback` ya es neutro en Examen.
      if (h === null) {
        fx.feedback("timeout");
      } else {
        setPressed(h);
        fx.sfx("ui_select");
        fx.feedback(ok ? "correct" : "wrong", keyEls.current[h]);
      }
    },
    [steps, exam, fx],
  );

  // Refs a las acciones vigentes: un re-render del padre no reinicia los temporizadores.
  const resolveRef = useRef(resolve);
  resolveRef.current = resolve;
  const nextRef = useRef(next);
  nextRef.current = next;

  const rec = phase === "feedback" ? records.current[records.current.length - 1] : null;
  const lastOk = rec?.ok ?? false;

  // Temporización: flecha visible, ventana de respuesta, revelado y pausa entre pasos.
  useEffect(() => {
    if (finished.current) return;
    const ids: number[] = [];
    if (phase === "answer") {
      if (step.arrow !== null && p.arrowSec !== null) {
        ids.push(window.setTimeout(() => setArrowShown(false), p.arrowSec * 1000));
      }
      if (p.answerSec !== null) {
        ids.push(window.setTimeout(() => resolveRef.current(null), p.answerSec * 1000));
      }
    } else if (phase === "gap") {
      ids.push(window.setTimeout(() => nextRef.current(), FLECHAS_GAP_SEC * 1000));
    } else if (phase === "feedback" && !tutorial) {
      ids.push(window.setTimeout(() => nextRef.current(), lastOk ? REVEAL_OK_MS : REVEAL_MISS_MS));
    }
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [phase, idx, step.arrow, p, tutorial, lastOk]);

  // Banner de fase del examen cuando cambia el nivel del paso.
  useEffect(() => {
    fx.phase(step.level);
  }, [fx, step.level]);

  // Cada estímulo nuevo (avión o flecha) suena.
  useEffect(() => {
    fx.sfx("arrow_blip", { rate: idx === 0 ? 0.85 : 1 });
  }, [fx, idx]);

  useKeys((e) => {
    const h = KEY_TO_HEADING[e.key];
    if (h !== undefined) {
      e.preventDefault();
      // Mantener la tecla pulsada no debe responder los pasos siguientes.
      if (phase === "answer" && !e.repeat) resolve(h);
    } else if (tutorial && phase === "feedback" && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      next();
    }
  });

  const last = idx === steps.length - 1;
  const prevHeading: Heading = idx === 0 ? trip.initial : steps[idx - 1].heading;

  let caption: string;
  let dialLabel: string;
  let dialContent: ReactNode = null;
  if (step.arrow === null) {
    caption = "ORIENTACIÓN INICIAL";
    dialLabel =
      phase === "answer" ? `Avión mirando hacia ${HEADING_LABEL[trip.initial]}` : "Dial vacío";
    if (phase === "answer") {
      // El envoltorio aparece con escala/opacidad; la rotación del sprite es fija.
      dialContent = (
        <span className="ax-flechas-plane-wrap">
          <Plane heading={trip.initial} className="ax-flechas-plane" />
        </span>
      );
    }
  } else {
    caption = `INSTRUCCIÓN ${idx}`;
    if (phase !== "answer") {
      dialLabel = "Dial vacío";
    } else if (arrowShown) {
      dialLabel = `Instrucción ${idx}: ${ARROW_NAME[step.arrow]}`;
      dialContent = (
        <ArrowIcon key={`a-${idx}`} arrow={step.arrow} className="ax-flechas-arrow is-big" />
      );
    } else {
      dialLabel = "Flecha oculta: responde de memoria";
      dialContent = (
        <span key={`q-${idx}`} className="ax-flechas-qmark">
          ?
        </span>
      );
    }
  }

  const tag = exam
    ? "EXAMEN · ORIENTACIÓN RELATIVA"
    : tutorial
      ? `TUTORIAL · PASO ${idx + 1} DE ${steps.length}`
      : `PRÁCTICA · NIVEL ${step.level}`;

  // Práctica: línea breve de revelado (no bloquea; el viaje sigue solo).
  let result: ReactNode = null;
  if (rec && !tutorial) {
    const real = HEADING_LABEL[rec.step.heading];
    result = (
      <p className={`ax-flechas-result ${rec.ok ? "is-ok" : "is-bad"}`} role="status">
        {rec.ok
          ? `Correcto · ${real}`
          : `${rec.chosen === null ? "Tiempo agotado" : "Incorrecto"} · el avión mira hacia ${real}: sigue desde ahí`}
      </p>
    );
  }

  return (
    <AonFrame
      title="Dirección con flechas"
      mode={mode}
      badge={exam ? `PASO ${idx + 1}` : `PASO ${idx + 1}/${steps.length}`}
      remainingSec={remaining}
      totalSec={examSec}
      tag={tag}
      hint="Suma cada flecha al rumbo que llevas en mente · Responde con ↑ ↓ ← → o con clic"
      onQuit={onQuit}
    >
      <div className="ax-flechas">
        <div className="ax-flechas-caption">{caption}</div>
        <div className="ax-flechas-top">
          <Dial label={dialLabel} pulse={String(idx)} active={dialContent !== null}>
            {dialContent}
          </Dial>
        </div>
        <p className="ax-flechas-q">
          {step.arrow === null ? "¿Hacia dónde mira el avión?" : "¿Hacia dónde apunta ahora?"}
        </p>
        <div className="ax-flechas-timebar" aria-hidden="true">
          {phase === "answer" && p.answerSec !== null && (
            <i key={idx} style={{ animationDuration: `${p.answerSec}s` }} />
          )}
        </div>
        <div className="ax-flechas-pad" role="group" aria-label="Orientación">
          {PAD.map(({ h, area, arrow }) => {
            let cls = `cx-key ax-flechas-key is-${area}`;
            if (rec) {
              if (h === rec.step.heading) cls += " is-correct";
              else if (h === rec.chosen) cls += " is-wrong";
              else cls += " is-dim";
            } else if (phase === "gap" && h === choice) cls += " is-selected";
            if (pressed === h) cls += " is-pressed";
            return (
              <button
                key={h}
                ref={(el) => {
                  keyEls.current[h] = el;
                }}
                type="button"
                className={cls}
                disabled={phase !== "answer"}
                onClick={() => resolve(h)}
                aria-label={HEADING_LABEL[h]}
              >
                <ArrowIcon arrow={arrow} className="ax-flechas-key-icon" />
                <span>{HEADING_LABEL[h]}</span>
                <i className="ax-flechas-key-ripple" aria-hidden="true" />
              </button>
            );
          })}
        </div>
        {!tutorial && !exam && <div className="ax-flechas-result-slot">{result}</div>}
        {rec && tutorial && (
          <FeedbackBox
            ok={rec.ok}
            title={
              rec.chosen === null
                ? `Sin respuesta · era ${HEADING_LABEL[rec.step.heading]}`
                : rec.ok
                  ? `Correcto · ${HEADING_LABEL[rec.step.heading]}`
                  : `Incorrecto · era ${HEADING_LABEL[rec.step.heading]}`
            }
            onNext={next}
            nextLabel={last ? "Terminar (Enter)" : "Siguiente (Enter)"}
          >
            {rec.step.arrow === null ? (
              <>
                El avión mira hacia <strong>{HEADING_LABEL[rec.step.heading]}</strong>. A partir de
                ahora ya no lo verás: guarda esa orientación en mente y súmale cada flecha.
              </>
            ) : (
              <span className="ax-flechas-eq">
                <strong>{HEADING_LABEL[prevHeading]}</strong>
                <span>+</span>
                <ArrowIcon arrow={rec.step.arrow} className="ax-flechas-arrow is-step" />
                <small>
                  {ARROW_GLYPH[rec.step.arrow]} {ARROW_NAME[rec.step.arrow]}
                </small>
                <span>=</span>
                <strong>{HEADING_LABEL[rec.step.heading]}</strong>
              </span>
            )}
          </FeedbackBox>
        )}
      </div>
    </AonFrame>
  );
}
