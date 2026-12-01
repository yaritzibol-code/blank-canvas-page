/**
 * AON · Dirección con flechas.
 *
 * Un avión visto desde arriba (nariz dorada, estabilizadores en la cola) con
 * su orientación inicial y una secuencia de flechas que son GIROS RELATIVOS
 * al avión. El avión nunca se mueve ni gira en pantalla.
 *
 * Niveles 1-3: avión y todas las flechas visibles en una fila horizontal.
 * Niveles 4-5 y reto final: se muestra la orientación inicial, luego cada
 * flecha sola en el dial (desaparece antes de la siguiente). Nivel 4 conserva
 * una miniatura del avión inicial como referencia; nivel 5 y reto la ocultan.
 * Respuesta: ARRIBA / DERECHA / ABAJO / IZQUIERDA con clic o flechas del
 * teclado. Nivel 5 y reto final tienen ventana de respuesta limitada.
 *
 * Práctica/Tutorial: retroalimentación con la orientación final correcta y el
 * paso a paso. Examen: reloj global, sin retroalimentación.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  ARROW_NAME,
  FLECHAS_TUTORIAL,
  FLECHAS_TUTORIAL_PARAMS,
  HEADING_LABEL,
  flechasLevelLabel,
  flechasParams,
  flechasSession,
  lengthBucket,
  stepHeadings,
  turnCount,
  turnsBucket,
  type Arrow,
  type FlechasItem,
  type FlechasParams,
  type Heading,
} from "@/modules/aon/flechas";
import { fmtSec, mean, pct, tallyRow } from "@/modules/aon/report";
import type { AonBreakdownRow, AonLevel, AonRunProps } from "@/modules/aon/types";
import { AON_SPRITES } from "../art";
import { useAonFx } from "../fx";
import { AonFrame, FeedbackBox, useElapsed, useExamClock, useInterruptions, useKeys } from "../kit";
import "./flechas.css";

type Phase = "intro" | "seq" | "answer" | "feedback" | "gap";

interface Rec {
  item: FlechasItem;
  chosen: Heading | null;
  rt: number | null;
  ok: boolean;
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

/** Silueta vectorial de respaldo (nariz hacia arriba, 0°) si el sprite no carga. */
const PLANE_BODY =
  "M0,-42 C5,-42 7,-35 7,-26 L7,-10 L42,8 L42,16 L7,8 L6,26 L17,34 L17,40 L0,36 L-17,40 L-17,34 L-6,26 L-7,8 L-42,16 L-42,8 L-7,-10 L-7,-26 C-7,-35 -5,-42 0,-42 Z";

/**
 * Avión renderizado en 3D visto desde arriba. El sprite tiene la nariz hacia
 * ARRIBA a 0°, así que rotarlo exactamente `heading` grados da la orientación
 * exacta. Nunca se anima la rotación (el avión no gira en pantalla).
 */
function Plane({
  heading,
  className,
  flat = false,
}: {
  heading: Heading;
  className?: string;
  flat?: boolean;
}) {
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
      src={flat ? AON_SPRITES.planeTopFlat : AON_SPRITES.planeTop}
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
  const fx = useAonFx();
  const tutorial = mode === "tutorial";
  const list = useMemo(
    () =>
      tutorial ? FLECHAS_TUTORIAL : flechasSession(seed, mode, level, Math.max(1, items || 8)),
    [tutorial, seed, mode, level, items],
  );
  const paramsOf = useCallback(
    (it: FlechasItem): FlechasParams =>
      tutorial ? FLECHAS_TUTORIAL_PARAMS : flechasParams(it.level),
    [tutorial],
  );

  const firstPhase = (it: FlechasItem): Phase =>
    paramsOf(it).presentation === "all" ? "answer" : "intro";
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>(() => firstPhase(list[0]));
  const [step, setStep] = useState(0);
  const [choice, setChoice] = useState<Heading | null>(null);
  /** Tecla recién pulsada (anima la pulsación también con el teclado). */
  const [pressed, setPressed] = useState<Heading | null>(null);
  const keyEls = useRef<Partial<Record<Heading, HTMLButtonElement | null>>>({});

  const item = list[idx];
  const p = paramsOf(item);
  const idxRef = useRef(0);
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const answerStart = useRef(performance.now());
  const records = useRef<Rec[]>([]);
  const maxLevel = useRef<AonLevel>(list[0].level);
  const finished = useRef(false);
  const elapsed = useElapsed();
  const interruptions = useInterruptions();

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    const recs = records.current;
    const total = list.length;
    const answered = recs.filter((r) => r.chosen !== null);
    const correct = recs.filter((r) => r.ok).length;
    const incorrect = answered.length - correct;
    const omitted = total - correct - incorrect;
    const rts = answered.map((r) => r.rt ?? 0);
    const breakdown: AonBreakdownRow[] = [];
    for (const r of recs) {
      const it = r.item;
      tallyRow(
        breakdown,
        "Orientación inicial",
        it.initial === 0 ? "Inicio ARRIBA" : "Otra orientación inicial",
        r.ok,
      );
      tallyRow(
        breakdown,
        "Medias vueltas",
        it.arrows.includes("down") ? "Con ↓ (media vuelta)" : "Sin ↓",
        r.ok,
      );
      tallyRow(breakdown, "Longitud", lengthBucket(it.arrows.length), r.ok);
      tallyRow(breakdown, "Giros", turnsBucket(turnCount(it.arrows)), r.ok);
      tallyRow(breakdown, "Nivel", flechasLevelLabel(it.level), r.ok);
    }
    const acc = (f: (r: Rec) => boolean) => {
      const sub = recs.filter(f);
      return sub.length
        ? `${pct(sub.filter((r) => r.ok).length, sub.length)}% (${sub.length})`
        : "—";
    };
    const avgRt = mean(rts);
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
          label: "Respuestas correctas",
          value: `${correct}/${total}`,
          higherIsBetter: true,
        },
        { key: "incorrect", label: "Incorrectas", value: String(incorrect), higherIsBetter: false },
        {
          key: "omitted",
          label: "Omisiones",
          value: String(omitted),
          hint: "Sin respuesta a tiempo o reactivos no alcanzados.",
          higherIsBetter: false,
        },
        { key: "rt", label: "Tiempo de respuesta", value: fmtSec(avgRt), higherIsBetter: false },
        {
          key: "acc_initial_up",
          label: "Precisión · inicio ARRIBA",
          value: acc((r) => r.item.initial === 0),
          higherIsBetter: true,
        },
        {
          key: "acc_initial_other",
          label: "Precisión · otra orientación inicial",
          value: acc((r) => r.item.initial !== 0),
          higherIsBetter: true,
        },
        {
          key: "acc_half_turns",
          label: "Precisión · con medias vueltas",
          value: acc((r) => r.item.arrows.includes("down")),
          higherIsBetter: true,
        },
        {
          key: "acc_long",
          label: "Precisión · secuencias de 6+",
          value: acc((r) => r.item.arrows.length >= 6),
          higherIsBetter: true,
        },
      ],
      breakdown,
      interruptions: interruptions.current,
      raw: {
        items: total,
        presented: recs.length,
        answered: answered.length,
        timeouts: recs.length - answered.length,
        unreached: total - recs.length,
        meanLength: mean(recs.map((r) => r.item.arrows.length)) ?? 0,
        initialUpCount: recs.filter((r) => r.item.initial === 0).length,
        halfTurnItems: recs.filter((r) => r.item.arrows.includes("down")).length,
      },
    });
  }, [list, onFinish, elapsed, interruptions]);

  const remaining = useExamClock(exam ? examSec : null, finish);

  const startItem = useCallback(
    (i: number) => {
      const it = list[i];
      idxRef.current = i;
      if (it.level > maxLevel.current) maxLevel.current = it.level;
      const ph = paramsOf(it).presentation === "all" ? "answer" : "intro";
      if (ph === "answer") answerStart.current = performance.now();
      phaseRef.current = ph;
      setIdx(i);
      setStep(0);
      setChoice(null);
      setPressed(null);
      setPhase(ph);
    },
    [list, paramsOf],
  );

  const next = useCallback(() => {
    if (finished.current) return;
    const i = idxRef.current + 1;
    if (i >= list.length) finish();
    else startItem(i);
  }, [list.length, finish, startItem]);

  const resolve = useCallback(
    (h: Heading | null) => {
      if (phaseRef.current !== "answer" || finished.current) return;
      const it = list[idxRef.current];
      records.current.push({
        item: it,
        chosen: h,
        rt: h === null ? null : (performance.now() - answerStart.current) / 1000,
        ok: h === it.answer,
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
        fx.feedback(h === it.answer ? "correct" : "wrong", keyEls.current[h]);
      }
    },
    [list, exam, fx],
  );

  // Refs a las acciones vigentes: un re-render del padre no reinicia los temporizadores.
  const resolveRef = useRef(resolve);
  resolveRef.current = resolve;
  const nextRef = useRef(next);
  nextRef.current = next;

  // Temporización de la presentación secuencial, la ventana de respuesta y la pausa entre reactivos.
  useEffect(() => {
    if (finished.current) return;
    let ms: number | null = null;
    let fn: (() => void) | null = null;
    if (phase === "intro") {
      ms = p.introSec * 1000;
      fn = () => {
        setStep(0);
        setPhase("seq");
      };
    } else if (phase === "seq") {
      const visible = step % 2 === 0;
      const k = Math.floor(step / 2);
      ms = (visible ? p.showSec : p.gapSec) * 1000;
      fn = () => {
        if (!visible && k + 1 >= item.arrows.length) {
          answerStart.current = performance.now();
          setPhase("answer");
        } else setStep(step + 1);
      };
    } else if (phase === "answer" && p.answerSec !== null) {
      ms = p.answerSec * 1000;
      fn = () => resolveRef.current(null);
    } else if (phase === "gap") {
      ms = 350;
      fn = () => nextRef.current();
    }
    if (ms === null || !fn) return;
    const id = window.setTimeout(fn, ms);
    return () => window.clearTimeout(id);
  }, [phase, step, idx, p, item]);

  // Banner de fase del examen cuando cambia el nivel presentado.
  useEffect(() => {
    fx.phase(item.level);
  }, [fx, item.level]);

  // Cada flecha de la presentación secuencial suena con un tono que sube un poco.
  useEffect(() => {
    if (phase !== "seq" || step % 2 !== 0) return;
    const k = Math.floor(step / 2);
    fx.sfx("arrow_blip", { rate: Math.min(1.35, 1 + k * 0.045) });
  }, [fx, phase, step]);

  useKeys((e) => {
    const h = KEY_TO_HEADING[e.key];
    if (h !== undefined) {
      e.preventDefault();
      if (phase === "answer") resolve(h);
    } else if (phase === "feedback" && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      next();
    }
  });

  const sequential = p.presentation === "sequential";
  const rec = phase === "feedback" ? records.current[records.current.length - 1] : null;
  const shownArrow: Arrow | null =
    phase === "seq" && step % 2 === 0 ? item.arrows[Math.floor(step / 2)] : null;
  const last = idx === list.length - 1;

  let dialLabel: string;
  let dialContent: ReactNode;
  let caption: string;
  // El envoltorio aparece con escala/opacidad; la rotación del sprite es fija.
  const bigPlane = (
    <span key={`plane-${idx}`} className="ax-flechas-plane-wrap">
      <Plane heading={item.initial} className="ax-flechas-plane" />
    </span>
  );
  if (!sequential || phase === "intro") {
    caption = "ORIENTACIÓN INICIAL";
    dialLabel = `Avión mirando hacia ${HEADING_LABEL[item.initial]}`;
    dialContent = bigPlane;
  } else if (phase === "seq") {
    const k = Math.floor(step / 2);
    caption = `INSTRUCCIÓN ${k + 1}`;
    dialLabel = shownArrow
      ? `Instrucción ${k + 1}: ${ARROW_NAME[shownArrow]}`
      : "Instrucción siguiente";
    dialContent = shownArrow ? (
      <ArrowIcon key={step} arrow={shownArrow} className="ax-flechas-arrow is-big" />
    ) : null;
  } else {
    caption = "SECUENCIA TERMINADA";
    dialLabel = "Secuencia terminada";
    dialContent = (
      <span key={`q-${idx}`} className="ax-flechas-qmark">
        ?
      </span>
    );
  }
  const showRef = sequential && !p.hideAircraft && phase !== "intro";

  const tag = exam
    ? "EXAMEN · ORIENTACIÓN RELATIVA"
    : tutorial
      ? `TUTORIAL · EJEMPLO ${idx + 1} DE ${list.length}`
      : `PRÁCTICA · NIVEL ${item.level}`;

  const steps = rec ? stepHeadings(rec.item.initial, rec.item.arrows) : [];

  return (
    <AonFrame
      title="Dirección con flechas"
      mode={mode}
      badge={exam ? `PASO ${idx + 1}` : `PASO ${idx + 1}/${list.length}`}
      remainingSec={remaining}
      totalSec={examSec}
      tag={tag}
      hint="Usa las flechas del teclado ↑ ↓ ← → o haz clic para responder"
      onQuit={onQuit}
    >
      <div className="ax-flechas">
        <div className="ax-flechas-caption">{caption}</div>
        <div className="ax-flechas-top">
          {showRef && (
            <div
              className="ax-flechas-ref"
              aria-label={`Referencia: inicio ${HEADING_LABEL[item.initial]}`}
              role="img"
            >
              <Plane heading={item.initial} className="ax-flechas-plane is-mini" />
              <small>INICIO</small>
            </div>
          )}
          <Dial
            label={dialLabel}
            pulse={`${idx}-${phase === "seq" ? step : phase === "intro" || !sequential ? "p" : phase}`}
            active={phase !== "gap" && dialContent !== null}
          >
            {phase === "gap" ? null : dialContent}
          </Dial>
        </div>
        {!sequential && (
          <ol className="ax-flechas-seq" aria-label="Secuencia de giros">
            {item.arrows.map((a, i) => (
              <li
                key={`${idx}-${i}`}
                aria-label={`${i + 1}: ${ARROW_NAME[a]}`}
                style={{ "--ax-i": i } as CSSProperties}
              >
                <ArrowIcon arrow={a} className="ax-flechas-arrow" />
              </li>
            ))}
          </ol>
        )}
        <p className="ax-flechas-q">¿Hacia dónde apunta ahora?</p>
        {phase === "answer" && p.answerSec !== null && (
          <div className="ax-flechas-timebar" aria-hidden="true">
            <i key={idx} style={{ animationDuration: `${p.answerSec}s` }} />
          </div>
        )}
        <div className="ax-flechas-pad" role="group" aria-label="Orientación final">
          {PAD.map(({ h, area, arrow }) => {
            let cls = `cx-key ax-flechas-key is-${area}`;
            if (rec) {
              if (h === rec.item.answer) cls += " is-correct";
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
        {rec && (
          <FeedbackBox
            ok={rec.ok}
            title={
              rec.chosen === null
                ? `Tiempo agotado · era ${HEADING_LABEL[rec.item.answer]}`
                : rec.ok
                  ? `Correcto · ${HEADING_LABEL[rec.item.answer]}`
                  : `Incorrecto · era ${HEADING_LABEL[rec.item.answer]}`
            }
            onNext={next}
            nextLabel={
              last
                ? tutorial
                  ? "Terminar (Enter)"
                  : "Ver resultados (Enter)"
                : "Siguiente (Enter)"
            }
          >
            <ol className="ax-flechas-steps" aria-label="Paso a paso">
              <li>
                <Plane heading={rec.item.initial} className="ax-flechas-plane is-step" flat />
                <span>
                  <small>INICIO</small>
                  {HEADING_LABEL[rec.item.initial]}
                </span>
              </li>
              {rec.item.arrows.map((a, i) => (
                <li key={i} style={{ "--ax-i": i + 1 } as CSSProperties}>
                  <ArrowIcon arrow={a} className="ax-flechas-arrow is-step" />
                  <Plane heading={steps[i]} className="ax-flechas-plane is-step" flat />
                  <span>
                    <small>{ARROW_NAME[a]}</small>
                    {HEADING_LABEL[steps[i]]}
                  </span>
                </li>
              ))}
            </ol>
          </FeedbackBox>
        )}
      </div>
    </AonFrame>
  );
}
