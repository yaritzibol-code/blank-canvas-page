/**
 * AON · Sudoku de figuras (spec 5.10) — deduce la figura de la celda «?».
 *
 * Formato de referencia: se responde sólo la celda objetivo eligiendo una de
 * las cinco figuras de la paleta inferior (clic o teclas 1-5) y se confirma con
 * «Siguiente»/Enter. La variante «completar toda la cuadrícula» se puede
 * agregar reutilizando `SudokuPuzzle.solution` (ver comentario en
 * `@/modules/aon/sudoku`): bastaría con hacer editables todas las celdas vacías.
 *
 * Modalidades:
 *  - practice: nivel elegido; al responder se muestra la figura correcta, la
 *    fila/columna del objetivo resaltadas y la cadena de deducciones.
 *  - exam: reloj global, progresión fija por cuadrícula (niveles 1→5 + reto
 *    final), sin retroalimentación; «Saltar» deja la cuadrícula sin responder.
 *  - tutorial: dos cuadrículas fijas (`SUDOKU_TUTORIAL`), con explicación.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { examLevelForItem } from "@/modules/aon/levels";
import {
  buildSudokuOutcome,
  generateSudokuSession,
  SUDOKU_SHAPES,
  SUDOKU_TUTORIAL,
  sudokuLevelLabel,
  type SudokuAnswer,
  type SudokuPuzzle,
} from "@/modules/aon/sudoku";
import type { AonRunProps } from "@/modules/aon/types";
import {
  AonFrame,
  FeedbackBox,
  NextButton,
  useElapsed,
  useExamClock,
  useInterruptions,
  useKeys,
} from "../kit";
import "./sudoku.css";

// ── Figuras en SVG (líneas neón sobre fondo oscuro) ──────────────────────

const STAR_POINTS = Array.from({ length: 10 }, (_, k) => {
  const a = ((-90 + k * 36) * Math.PI) / 180;
  const rad = k % 2 === 0 ? 8.8 : 3.7;
  return `${(12 + rad * Math.cos(a)).toFixed(2)},${(12.6 + rad * Math.sin(a)).toFixed(2)}`;
}).join(" ");

function ShapeGlyph({ shape }: { shape: number }) {
  const key = SUDOKU_SHAPES[shape]?.key;
  return (
    <svg
      viewBox="0 0 24 24"
      className="ax-sudoku-glyph"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {key === "circulo" && <circle cx="12" cy="12" r="7.5" />}
      {key === "triangulo" && <polygon points="12,3.8 20.6,19 3.4,19" />}
      {key === "cuadrado" && <rect x="5" y="5" width="14" height="14" rx="1" />}
      {key === "cruz" && <path d="M12 4v16M4 12h16" strokeWidth={2.6} />}
      {key === "estrella" && <polygon points={STAR_POINTS} />}
    </svg>
  );
}

// ── Componente ───────────────────────────────────────────────────────────

export function SudokuExercise(props: AonRunProps) {
  const { mode, seed, level, items, examSec, onFinish, onQuit } = props;
  const isExam = mode === "exam";
  const isTutorial = mode === "tutorial";

  const puzzles = useMemo<readonly SudokuPuzzle[]>(() => {
    if (isTutorial) {
      const k = items > 0 ? Math.min(items, SUDOKU_TUTORIAL.length) : SUDOKU_TUTORIAL.length;
      return SUDOKU_TUTORIAL.slice(0, k);
    }
    const count = Math.max(1, items);
    const practiceLevel = Math.max(1, Math.min(5, Math.round(level) || 1));
    const levels = Array.from({ length: count }, (_, i) =>
      isExam ? examLevelForItem(i, count) : practiceLevel,
    );
    return generateSudokuSession(seed, levels);
  }, [isTutorial, isExam, items, level, seed]);

  const [idx, setIdx] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  /** Respuesta en revisión (sólo Práctica/Tutorial). */
  const [review, setReview] = useState<SudokuAnswer | null>(null);

  const answers = useRef<SudokuAnswer[]>([]);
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
      buildSudokuOutcome(puzzles, answers.current, {
        exam: isExam,
        presented: Math.min(puzzles.length, answers.current.length + 1),
        durationSec: elapsed(),
        interruptions: interruptions.current,
      }),
    );
  }, [puzzles, isExam, elapsed, interruptions, onFinish]);

  const remaining = useExamClock(isExam ? examSec : null, finish);

  // Al cambiar de cuadrícula, el foco vuelve a la consigna.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    promptRef.current?.focus({ preventScroll: true });
  }, [idx]);

  const puzzle = puzzles[Math.min(idx, puzzles.length - 1)];
  const isLast = idx >= puzzles.length - 1;

  const advance = () => {
    if (finished.current) return;
    setReview(null);
    setSelected(null);
    if (answers.current.length >= puzzles.length) {
      finish();
      return;
    }
    setIdx(answers.current.length);
    shownAt.current = performance.now();
  };

  const record = (choice: number | null) => {
    if (finished.current || review) return;
    const answer: SudokuAnswer = {
      index: idx,
      choice,
      sec: (performance.now() - shownAt.current) / 1000,
    };
    answers.current.push(answer);
    if (isExam) advance();
    else setReview(answer);
  };

  const confirm = () => {
    if (selected !== null) record(selected);
  };

  useKeys((e) => {
    if (finished.current || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (target?.closest(".cx-overlay")) return;
    const onOption = target?.dataset.sudokuOption !== undefined;
    const onOtherButton = !onOption && !!target?.closest("button");

    if (e.key === "Enter") {
      if (onOtherButton) return;
      e.preventDefault();
      if (review) advance();
      else if (selected === null && onOption) setSelected(Number(target?.dataset.sudokuOption));
      else confirm();
      return;
    }
    if (review) return;
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= SUDOKU_SHAPES.length) {
      e.preventDefault();
      setSelected(n - 1);
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const dir = e.key === "ArrowRight" ? 1 : -1;
      const len = SUDOKU_SHAPES.length;
      setSelected((s) => (s === null ? (dir > 0 ? 0 : len - 1) : (s + dir + len) % len));
    }
  });

  // Celdas de la cadena auxiliar (para mostrarlas en la revisión).
  const auxSteps = useMemo(() => {
    const m = new Map<string, { value: number; step: number }>();
    puzzle.chain
      .slice(0, -1)
      .forEach((d, i) => m.set(`${d.r}-${d.c}`, { value: d.value, step: i + 1 }));
    return m;
  }, [puzzle]);

  const tag = isExam
    ? "EXAMEN · RAZONAMIENTO LÓGICO"
    : isTutorial
      ? "TUTORIAL · EJEMPLO GUIADO"
      : `PRÁCTICA · ${sudokuLevelLabel(puzzle.level).toUpperCase()}`;
  const hint = (
    <>
      1 – 5 eligen figura · ← → cambian · Enter confirma
      {isExam ? " · «Saltar» deja la cuadrícula sin responder" : " · después verás la deducción"}
    </>
  );

  const { r: tr, c: tc } = puzzle.target;
  const reviewOk = review !== null && review.choice === puzzle.answer;
  const answerName = SUDOKU_SHAPES[puzzle.answer].name.toLowerCase();

  return (
    <AonFrame
      title="Sudoku de figuras"
      mode={mode}
      badge={`CUADRÍCULA ${idx + 1} DE ${puzzles.length}`}
      remainingSec={isExam ? remaining : null}
      totalSec={isExam ? examSec : null}
      tag={tag}
      hint={hint}
      onQuit={onQuit}
    >
      <div className="ax-sudoku">
        <span className="ax-sudoku-count">
          Cuadrícula {idx + 1} / {puzzles.length}
        </span>
        <p id={promptId} ref={promptRef} tabIndex={-1} className="ax-sudoku-prompt">
          ¿Qué figura va en la celda <strong>«?»</strong>? Cada fila y cada columna contiene cada
          figura una sola vez.
        </p>

        <div
          key={puzzle.id}
          className="ax-sudoku-board"
          role="table"
          aria-label="Cuadrícula de 5 × 5"
          aria-describedby={promptId}
        >
          {puzzle.givens.map((row, r) => (
            <div key={r} role="row" className="ax-sudoku-row">
              {row.map((v, c) => {
                const isTarget = r === tr && c === tc;
                const aux = review ? auxSteps.get(`${r}-${c}`) : undefined;
                const classes = ["ax-sudoku-cell"];
                let content: ReactNode = null;
                let label: string;
                if (isTarget) {
                  classes.push("is-target");
                  if (review) {
                    classes.push(reviewOk ? "is-correct" : "is-wrong");
                    content = <ShapeGlyph shape={puzzle.answer} />;
                    label = `Celda «?»: ${answerName}`;
                  } else if (selected !== null) {
                    classes.push("is-preview");
                    content = <ShapeGlyph shape={selected} />;
                    label = `Celda «?»: elegiste ${SUDOKU_SHAPES[selected].name.toLowerCase()}`;
                  } else {
                    content = <span className="ax-sudoku-q">?</span>;
                    label = "Celda «?»: por resolver";
                  }
                } else if (v !== null) {
                  content = <ShapeGlyph shape={v} />;
                  label = SUDOKU_SHAPES[v].name;
                } else if (aux) {
                  classes.push("is-aux");
                  content = (
                    <>
                      <span className="ax-sudoku-step">{aux.step}</span>
                      <ShapeGlyph shape={aux.value} />
                    </>
                  );
                  label = `Paso ${aux.step}: ${SUDOKU_SHAPES[aux.value].name.toLowerCase()}`;
                } else {
                  classes.push("is-empty");
                  label = "Vacía";
                }
                if (review && !isTarget && (r === tr || c === tc)) classes.push("is-line");
                return (
                  <div
                    key={c}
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

        <div className="ax-sudoku-palette" role="radiogroup" aria-label="Figura para la celda «?»">
          {SUDOKU_SHAPES.map((s, i) => {
            let state = "";
            if (review) {
              if (i === puzzle.answer) state = " is-correct";
              else if (i === review.choice) state = " is-wrong";
            } else if (selected === i) {
              state = " is-selected";
            }
            return (
              <button
                key={s.key}
                type="button"
                role="radio"
                aria-checked={review ? review.choice === i : selected === i}
                aria-label={`${i + 1}: ${s.name}`}
                data-sudoku-option={i}
                className={`ax-sudoku-pick${state}`}
                disabled={review !== null}
                onClick={() => setSelected(i)}
              >
                <span className="ax-sudoku-key" aria-hidden="true">
                  {i + 1}
                </span>
                <ShapeGlyph shape={i} />
                <span className="ax-sudoku-pick-name">{s.name}</span>
              </button>
            );
          })}
        </div>

        {review ? (
          <FeedbackBox
            ok={reviewOk}
            title={
              reviewOk
                ? "Correcto · así se deduce"
                : review.choice === null
                  ? `Sin responder · era ${answerName}`
                  : `Incorrecto · era ${answerName}`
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
            <ol className="ax-sudoku-steps">
              {puzzle.explanation.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ol>
          </FeedbackBox>
        ) : (
          <div className="ax-actions ax-sudoku-actions">
            {!isTutorial && (
              <button type="button" className="ax-sudoku-skip" onClick={() => record(null)}>
                Saltar
              </button>
            )}
            <NextButton onClick={confirm} disabled={selected === null}>
              {isExam ? "Siguiente →" : "Responder →"}
            </NextButton>
          </div>
        )}
      </div>
    </AonFrame>
  );
}
