/**
 * AON · Razonamiento (matrices progresivas tipo Raven).
 *
 * Matriz de 3 × 3 con la casilla [3,3] oculta («?»). El usuario elige la
 * figura que falta entre 4-6 opciones con un clic/toque o con el teclado
 * (1-6 o A-F). Puntuación binaria: 1 por acierto, 0 por error u omisión; se
 * registra el tiempo de respuesta de cada matriz.
 *
 * Modalidades:
 *  - practice: nivel elegido; al responder se marca la opción correcta, se
 *    revela la figura en la matriz y se explica la regla antes de «Siguiente».
 *  - exam: reloj global, progresión fija (niveles 1→5 + reto final) y avance
 *    inmediato sin retroalimentación; «Saltar» deja la matriz sin responder.
 *  - tutorial: dos matrices fijas (`RAZONAMIENTO_TUTORIAL`) con explicación.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { examLevelForItem } from "@/modules/aon/levels";
import {
  buildRazonamientoOutcome,
  describeCell,
  generateRazonamientoSession,
  RAZONAMIENTO_TUTORIAL,
  rzLevelLabel,
  type RzAnswer,
  type RzCell,
  type RzItem,
} from "@/modules/aon/razonamiento";
import type { AonRunProps } from "@/modules/aon/types";
import { useAonFx } from "../fx";
import { AonFrame, FeedbackBox, useElapsed, useExamClock, useInterruptions, useKeys } from "../kit";
import "./razonamiento.css";

// ── Dibujo de una casilla (SVG 100 × 100) ────────────────────────────────

const LETTERS = ["A", "B", "C", "D", "E", "F"] as const;

/** Centros (en unidades del área interior, ±1) y tamaño de casilla por cantidad. */
const LAYOUTS: Record<number, { pts: [number, number][]; slot: number }> = {
  1: { pts: [[0, 0]], slot: 52 },
  2: {
    pts: [
      [-0.5, 0],
      [0.5, 0],
    ],
    slot: 28,
  },
  3: {
    pts: [
      [0, -0.48],
      [-0.5, 0.42],
      [0.5, 0.42],
    ],
    slot: 26,
  },
  4: {
    pts: [
      [-0.5, -0.5],
      [0.5, -0.5],
      [-0.5, 0.5],
      [0.5, 0.5],
    ],
    slot: 26,
  },
  5: {
    pts: [
      [-0.58, -0.58],
      [0.58, -0.58],
      [0, 0],
      [-0.58, 0.58],
      [0.58, 0.58],
    ],
    slot: 22,
  },
  6: {
    pts: [
      [-0.66, -0.42],
      [0, -0.42],
      [0.66, -0.42],
      [-0.66, 0.42],
      [0, 0.42],
      [0.66, 0.42],
    ],
    slot: 18,
  },
};
const INNER = 30;
const SIZE_FACTOR = [0.55, 0.78, 1] as const;

/** Puntos del borde (sentido horario desde arriba-izquierda). */
const MARKER_POS: [number, number][] = [
  [12, 12],
  [50, 8],
  [88, 12],
  [92, 50],
  [88, 88],
  [50, 92],
  [12, 88],
  [8, 50],
];

/** Segmentos de trazo (mismo orden que `RZ_SEGMENTS`). */
const SEGMENTS: [number, number, number, number][] = [
  [24, 24, 76, 24],
  [76, 24, 76, 76],
  [24, 76, 76, 76],
  [24, 24, 24, 76],
  [24, 24, 76, 76],
  [76, 24, 24, 76],
  [24, 50, 76, 50],
  [50, 24, 50, 76],
];

const poly = (pts: [number, number][], r: number) =>
  pts.map(([x, y]) => `${(x * r).toFixed(2)},${(y * r).toFixed(2)}`).join(" ");

const ARROW: [number, number][] = [
  [0, -1],
  [0.72, -0.18],
  [0.28, -0.18],
  [0.28, 0.95],
  [-0.28, 0.95],
  [-0.28, -0.18],
  [-0.72, -0.18],
];
const TRIANGLE: [number, number][] = [
  [0, -1],
  [0.9, 0.62],
  [-0.9, 0.62],
];
const DIAMOND: [number, number][] = [
  [0, -1.02],
  [1.02, 0],
  [0, 1.02],
  [-1.02, 0],
];
const PENNANT: [number, number][] = [
  [-0.5, -1],
  [0.8, -0.58],
  [-0.5, -0.16],
];

function Glyph({ cell, cx, cy, r }: { cell: RzCell; cx: number; cy: number; r: number }) {
  const fillProps =
    cell.fill === 0
      ? { fill: "none" }
      : cell.fill === 1
        ? { fill: "currentColor", fillOpacity: 0.32 }
        : { fill: "currentColor" };
  const transform = `translate(${cx} ${cy}) rotate(${cell.rot * 45})${cell.mirror ? " scale(-1 1)" : ""}`;
  let body: ReactNode = null;
  switch (cell.shape) {
    case "circle":
      body = <circle r={r * 0.92} {...fillProps} />;
      break;
    case "dot":
      body = <circle r={Math.max(3.2, r * 0.42)} fill="currentColor" />;
      break;
    case "square":
      body = <rect x={-r * 0.72} y={-r * 0.72} width={r * 1.44} height={r * 1.44} {...fillProps} />;
      break;
    case "diamond":
      body = <polygon points={poly(DIAMOND, r)} {...fillProps} />;
      break;
    case "triangle":
      body = <polygon points={poly(TRIANGLE, r)} {...fillProps} />;
      break;
    case "arrow":
      body = <polygon points={poly(ARROW, r)} {...fillProps} />;
      break;
    case "flag":
      body = (
        <>
          <line x1={-r * 0.5} y1={-r} x2={-r * 0.5} y2={r} />
          <polygon points={poly(PENNANT, r)} {...fillProps} />
        </>
      );
      break;
    default:
      body = null;
  }
  return <g transform={transform}>{body}</g>;
}

function Bars({ cell }: { cell: RzCell }) {
  const n = cell.count;
  const spacing = Math.min(13, 54 / n);
  const len = [26, 38, 50][cell.size] ?? 50;
  return (
    <g transform={`rotate(${cell.rot * 45} 50 50)`}>
      {Array.from({ length: n }, (_, i) => {
        const x = 50 + (i - (n - 1) / 2) * spacing;
        return <line key={i} x1={x} y1={50 - len / 2} x2={x} y2={50 + len / 2} />;
      })}
    </g>
  );
}

export function RzFigure({ cell, guides }: { cell: RzCell; guides: RzItem["guides"] }) {
  const layout = LAYOUTS[cell.count];
  return (
    <svg
      viewBox="0 0 100 100"
      className="ax-rz-fig"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {guides.strokes && (
        <g className="ax-rz-guide">
          {SEGMENTS.map(([x1, y1, x2, y2], i) => (
            <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />
          ))}
        </g>
      )}
      {guides.marker && (
        <g className="ax-rz-guide-dots">
          {MARKER_POS.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={1.6} />
          ))}
        </g>
      )}
      {cell.strokes !== 0 && (
        <g className="ax-rz-strokes" strokeWidth={3.4}>
          {SEGMENTS.map(([x1, y1, x2, y2], i) =>
            cell.strokes & (1 << i) ? <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} /> : null,
          )}
        </g>
      )}
      {cell.shape === "bar" ? (
        <Bars cell={cell} />
      ) : (
        cell.shape !== null &&
        layout &&
        layout.pts.map(([x, y], i) => (
          <Glyph
            key={i}
            cell={cell}
            cx={50 + x * INNER}
            cy={50 + y * INNER}
            r={(layout.slot / 2) * (SIZE_FACTOR[cell.size] ?? 1)}
          />
        ))
      )}
      {cell.marker >= 0 && (
        <circle
          className="ax-rz-marker"
          cx={MARKER_POS[cell.marker][0]}
          cy={MARKER_POS[cell.marker][1]}
          r={5.2}
          stroke="none"
        />
      )}
    </svg>
  );
}

// ── Componente ───────────────────────────────────────────────────────────

export function RazonamientoExercise(props: AonRunProps) {
  const { mode, seed, level, items, examSec, onFinish, onQuit } = props;
  const isExam = mode === "exam";
  const isTutorial = mode === "tutorial";
  const fx = useAonFx();
  const targetRef = useRef<HTMLDivElement>(null);

  const matrices = useMemo<readonly RzItem[]>(() => {
    if (isTutorial) {
      const k =
        items > 0 ? Math.min(items, RAZONAMIENTO_TUTORIAL.length) : RAZONAMIENTO_TUTORIAL.length;
      return RAZONAMIENTO_TUTORIAL.slice(0, k);
    }
    const count = Math.max(1, items);
    const practiceLevel = Math.max(1, Math.min(5, Math.round(level) || 1));
    const levels = Array.from({ length: count }, (_, i) =>
      isExam ? examLevelForItem(i, count) : practiceLevel,
    );
    return generateRazonamientoSession(seed, levels);
  }, [isTutorial, isExam, items, level, seed]);

  const [idx, setIdx] = useState(0);
  /** Respuesta en revisión (sólo Práctica/Tutorial). */
  const [review, setReview] = useState<RzAnswer | null>(null);

  const answers = useRef<RzAnswer[]>([]);
  const shownAt = useRef(performance.now());
  const finished = useRef(false);
  const promptRef = useRef<HTMLParagraphElement>(null);
  const firstRender = useRef(true);
  const elapsed = useElapsed();
  const interruptions = useInterruptions();
  const promptId = useId();

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    onFinish(
      buildRazonamientoOutcome(matrices, answers.current, {
        exam: isExam,
        presented: Math.min(matrices.length, answers.current.length + 1),
        durationSec: elapsed(),
        interruptions: interruptions.current,
      }),
    );
  }, [matrices, isExam, elapsed, interruptions, onFinish]);

  const remaining = useExamClock(isExam ? examSec : null, finish);

  // Al cambiar de matriz, el foco vuelve a la consigna.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    promptRef.current?.focus({ preventScroll: true });
  }, [idx]);

  const item = matrices[Math.min(idx, matrices.length - 1)];
  const isLast = idx >= matrices.length - 1;

  // Banner de fase del examen cuando cambia el nivel presentado.
  useEffect(() => {
    fx.phase(item.level);
  }, [fx, item.level]);

  const advance = () => {
    if (finished.current) return;
    setReview(null);
    if (answers.current.length >= matrices.length) {
      finish();
      return;
    }
    setIdx(answers.current.length);
    shownAt.current = performance.now();
  };

  /** Selección única: el clic/tecla responde directamente. */
  const record = (choice: number | null) => {
    if (finished.current || review) return;
    if (choice !== null) {
      const ok = choice === item.answer;
      fx.feedback(ok ? "correct" : "wrong", targetRef.current);
    } else if (!isExam) {
      fx.sfx("ui_back", { volume: 0.7 });
    }
    const answer: RzAnswer = {
      index: idx,
      choice,
      sec: (performance.now() - shownAt.current) / 1000,
    };
    answers.current.push(answer);
    if (isExam) advance();
    else setReview(answer);
  };

  useKeys((e) => {
    if (finished.current || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (target?.closest(".cx-overlay")) return;
    if (e.key === "Enter") {
      // Enter sobre una opción enfocada la activa el propio botón.
      if (target?.closest("button")) return;
      if (review) {
        e.preventDefault();
        advance();
      }
      return;
    }
    if (review) return;
    const n = Number(e.key);
    let choice = -1;
    if (Number.isInteger(n) && n >= 1 && n <= item.options.length) choice = n - 1;
    else if (e.key.length === 1) {
      const l = LETTERS.indexOf(e.key.toUpperCase() as (typeof LETTERS)[number]);
      if (l >= 0 && l < item.options.length) choice = l;
    }
    if (choice >= 0) {
      e.preventDefault();
      record(choice);
    }
  });

  const tag = isExam
    ? "EXAMEN · RAZONAMIENTO ABSTRACTO"
    : isTutorial
      ? "TUTORIAL · EJEMPLO GUIADO"
      : `PRÁCTICA · ${rzLevelLabel(item.level).toUpperCase()}`;
  const last = LETTERS[item.options.length - 1];
  const hint = (
    <>
      1 – {item.options.length} o A – {last} eligen la figura
      {isExam ? " · «Saltar» deja la matriz sin responder" : " · Enter avanza tras la explicación"}
    </>
  );

  const reviewOk = review !== null && review.choice === item.answer;
  const answerLetter = LETTERS[item.answer];

  return (
    <AonFrame
      title="Razonamiento"
      mode={mode}
      badge={`MATRIZ ${idx + 1} DE ${matrices.length}`}
      remainingSec={isExam ? remaining : null}
      totalSec={isExam ? examSec : null}
      tag={tag}
      hint={hint}
      onQuit={onQuit}
    >
      <div className="ax-rz">
        <span className="ax-rz-count">
          Matriz {idx + 1} / {matrices.length}
        </span>
        <p id={promptId} ref={promptRef} tabIndex={-1} className="ax-rz-prompt">
          Descubre la regla de filas, columnas o diagonales y elige la figura que completa la
          casilla <strong>«?»</strong>.
        </p>

        <div className="ax-rz-layout">
          <div
            key={item.id}
            className="ax-rz-board"
            role="table"
            aria-label="Matriz de 3 × 3"
            aria-describedby={promptId}
          >
            {[0, 1, 2].map((r) => (
              <div key={r} role="row" className="ax-rz-row">
                {[0, 1, 2].map((c) => {
                  const i = r * 3 + c;
                  const isTarget = i === 8;
                  const classes = ["ax-rz-cell"];
                  let content: ReactNode;
                  let label: string;
                  if (!isTarget) {
                    content = <RzFigure cell={item.cells[i]} guides={item.guides} />;
                    label = describeCell(item.cells[i]);
                  } else if (review) {
                    classes.push("is-target", reviewOk ? "is-correct" : "is-wrong");
                    content = (
                      <span className="ax-rz-reveal">
                        <RzFigure cell={item.cells[8]} guides={item.guides} />
                      </span>
                    );
                    label = `Casilla «?»: ${describeCell(item.cells[8])}`;
                  } else {
                    classes.push("is-target");
                    content = (
                      <>
                        <i className="ax-rz-ring" aria-hidden="true" />
                        <span className="ax-rz-q">?</span>
                      </>
                    );
                    label = "Casilla «?»: por resolver";
                  }
                  return (
                    <div
                      key={c}
                      ref={isTarget ? targetRef : undefined}
                      role="cell"
                      className={classes.join(" ")}
                      aria-label={`Fila ${r + 1}, columna ${c + 1}: ${label}`}
                    >
                      {content}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          <div
            className="ax-rz-options"
            role="radiogroup"
            aria-label="Opciones para la casilla «?»"
            data-n={item.options.length}
          >
            {item.options.map((opt, i) => {
              let state = "";
              if (review) {
                if (i === item.answer) state = " is-correct";
                else if (i === review.choice) state = " is-wrong";
                else state = " is-dim";
              }
              return (
                <button
                  key={`${item.id}-${i}`}
                  type="button"
                  role="radio"
                  aria-checked={review ? review.choice === i : false}
                  aria-label={`Opción ${LETTERS[i]}: ${describeCell(opt)}`}
                  className={`ax-rz-opt${state}`}
                  disabled={review !== null}
                  onClick={() => record(i)}
                  style={{ animationDelay: `${i * 0.04}s` }}
                >
                  <span className="ax-rz-key" aria-hidden="true">
                    {LETTERS[i]}
                  </span>
                  <RzFigure cell={opt} guides={item.guides} />
                </button>
              );
            })}
          </div>
        </div>

        {review ? (
          <FeedbackBox
            ok={reviewOk}
            title={
              reviewOk
                ? "Correcto · la regla es"
                : review.choice === null
                  ? `Sin responder · era la opción ${answerLetter}`
                  : `Incorrecto · era la opción ${answerLetter}`
            }
            onNext={advance}
            nextLabel={
              isLast
                ? isTutorial
                  ? "Terminar (Enter)"
                  : "Ver resultados (Enter)"
                : "Siguiente (Enter)"
            }
          >
            <ul className="ax-rz-rules">
              {item.explanation.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </FeedbackBox>
        ) : (
          !isTutorial && (
            <div className="ax-actions ax-rz-actions">
              <button type="button" className="ax-rz-skip" onClick={() => record(null)}>
                Saltar
              </button>
            </div>
          )
        )}
      </div>
    </AonFrame>
  );
}
