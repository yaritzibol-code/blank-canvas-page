/**
 * AON · Cálculos (spec 5.2) — problemas de texto con tres opciones A/B/C.
 *
 * Modalidades:
 *  - practice: nivel elegido; tras responder se muestra si acertó y el
 *    procedimiento completo de resolución. Sin reloj.
 *  - exam: reloj global (16 min, 20 preguntas), progresión fija por reactivo
 *    (`examLevelForItem`: niveles 1→5 y reto final), sin retroalimentación.
 *    Se selecciona una opción y se confirma con «Siguiente →»; «Saltar» deja la
 *    pregunta sin responder.
 *  - tutorial: ejemplos fijos (`CALC_TUTORIAL`), con procedimiento y sin reloj.
 *
 * Teclado: A/B/C o 1/2/3 seleccionan, ↑/↓ cambian la selección, Enter confirma
 * (o avanza tras la retroalimentación).
 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  buildCalcOutcome,
  CALC_CATEGORY_LABEL,
  CALC_TUTORIAL,
  calcLevelLabel,
  generateCalcSession,
  type CalcAnswer,
  type CalcProblem,
} from "@/modules/aon/calculos";
import { examLevelForItem } from "@/modules/aon/levels";
import type { AonRunProps } from "@/modules/aon/types";
import { useAonFx } from "../fx";
import {
  AonFrame,
  FeedbackBox,
  NextButton,
  useElapsed,
  useExamClock,
  useInterruptions,
  useKeys,
} from "../kit";
import "./calculos.css";

const LETTERS = ["A", "B", "C"] as const;
const KEY_TO_OPTION: Record<string, number> = { a: 0, b: 1, c: 2, "1": 0, "2": 1, "3": 2 };

export function CalculosExercise(props: AonRunProps) {
  const { mode, seed, level, items, examSec, onFinish, onQuit } = props;
  const isExam = mode === "exam";
  const isTutorial = mode === "tutorial";
  const fx = useAonFx();
  const optionEls = useRef<(HTMLButtonElement | null)[]>([]);

  // Banco de la sesión: fijo por seed (el tutorial usa sus propios ejemplos).
  const problems = useMemo<readonly CalcProblem[]>(() => {
    if (isTutorial) {
      const k = items > 0 ? Math.min(items, CALC_TUTORIAL.length) : CALC_TUTORIAL.length;
      return CALC_TUTORIAL.slice(0, k);
    }
    const count = Math.max(1, items);
    const practiceLevel = Math.max(1, Math.min(5, Math.round(level) || 1));
    const levels = Array.from({ length: count }, (_, i) =>
      isExam ? examLevelForItem(i, count) : practiceLevel,
    );
    return generateCalcSession(seed, levels);
  }, [isTutorial, isExam, items, level, seed]);

  const [idx, setIdx] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  /** Respuesta en revisión (sólo Práctica/Tutorial). */
  const [review, setReview] = useState<CalcAnswer | null>(null);

  const answers = useRef<CalcAnswer[]>([]);
  const shownAt = useRef(performance.now());
  const finished = useRef(false);
  const questionRef = useRef<HTMLParagraphElement>(null);
  const firstRender = useRef(true);
  const elapsed = useElapsed();
  const interruptions = useInterruptions();
  const questionId = useId();

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    const presented = Math.min(problems.length, answers.current.length + 1);
    onFinish(
      buildCalcOutcome(problems, answers.current, {
        exam: isExam,
        presented,
        durationSec: elapsed(),
        interruptions: interruptions.current,
        examSec,
      }),
    );
  }, [problems, isExam, elapsed, interruptions, examSec, onFinish]);

  const remaining = useExamClock(isExam ? examSec : null, finish);

  // Al cambiar de reactivo, el foco va al enunciado (lectores de pantalla).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    questionRef.current?.focus({ preventScroll: true });
  }, [idx]);

  const problem = problems[Math.min(idx, problems.length - 1)];
  const isLast = idx >= problems.length - 1;

  const advance = () => {
    if (finished.current) return;
    setReview(null);
    setSelected(null);
    if (answers.current.length >= problems.length) {
      finish();
      return;
    }
    fx.sfx("page_turn", { volume: 0.35 });
    setIdx(answers.current.length);
    shownAt.current = performance.now();
  };

  /** Selecciona una opción (clic o teclado). */
  const select = (i: number) => {
    if (review || finished.current) return;
    fx.sfx("ui_select");
    setSelected(i);
  };

  // Banner de fase del examen cuando cambia el nivel presentado.
  useEffect(() => {
    fx.phase(problem.level);
  }, [fx, problem.level]);

  /** Registra la respuesta (null = saltada) y avanza o muestra la revisión. */
  const record = (choice: number | null) => {
    if (finished.current || review) return;
    const answer: CalcAnswer = {
      index: idx,
      choice,
      sec: (performance.now() - shownAt.current) / 1000,
    };
    answers.current.push(answer);
    if (choice !== null) {
      // Examen: clic neutro (sin acierto/error). Práctica: efectos completos.
      fx.feedback(choice === problem.correctIndex ? "correct" : "wrong", optionEls.current[choice]);
    } else if (!isExam) {
      fx.sfx("ui_back", { volume: 0.7 });
    }
    if (isExam) advance();
    else setReview(answer);
  };

  const confirm = () => {
    if (selected !== null) record(selected);
  };

  useKeys((e) => {
    if (finished.current || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    // El diálogo de salida del marco maneja su propio teclado.
    if (target?.closest(".cx-overlay")) return;
    const onOption = target?.dataset.calcOption !== undefined;
    const onOtherButton = !onOption && !!target?.closest("button");

    if (e.key === "Enter") {
      // Los demás botones (Saltar, Salir, Siguiente) conservan su Enter nativo.
      if (onOtherButton) return;
      e.preventDefault();
      if (review) {
        advance();
      } else if (selected === null && onOption) {
        select(Number(target?.dataset.calcOption));
      } else {
        confirm();
      }
      return;
    }
    if (review) return;
    const key = e.key.toLowerCase();
    if (key in KEY_TO_OPTION) {
      e.preventDefault();
      select(KEY_TO_OPTION[key]);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const dir = e.key === "ArrowDown" ? 1 : -1;
      select(selected === null ? (dir > 0 ? 0 : 2) : (selected + dir + 3) % 3);
    }
  });

  const tag = isExam
    ? "EXAMEN · SIN CALCULADORA"
    : isTutorial
      ? "TUTORIAL · EJEMPLO GUIADO"
      : "PRÁCTICA · SIN CALCULADORA";
  const hint = (
    <>
      A · B · C o 1 · 2 · 3 seleccionan · ↑ ↓ cambian · Enter confirma
      {isExam ? " · «Saltar» deja la pregunta sin responder" : " · después verás el procedimiento"}
    </>
  );

  const reviewOk = review !== null && review.choice === problem.correctIndex;
  const correctLetter = LETTERS[problem.correctIndex];

  return (
    <AonFrame
      title="Cálculos"
      mode={mode}
      badge={`PREGUNTA ${idx + 1} DE ${problems.length}`}
      remainingSec={isExam ? remaining : null}
      totalSec={isExam ? examSec : null}
      tag={tag}
      hint={hint}
      onQuit={onQuit}
    >
      <div className="ax-calc">
        <div className="ax-calc-meta">
          <span className="ax-calc-count">
            Pregunta {idx + 1} / {problems.length}
          </span>
          {/* En Examen no se anticipa la categoría ni la fase. */}
          {!isExam && (
            <>
              <span>{CALC_CATEGORY_LABEL[problem.category]}</span>
              {!isTutorial && <span>{calcLevelLabel(problem.level)}</span>}
            </>
          )}
        </div>

        <p
          key={`${problem.id}-${idx}`}
          id={questionId}
          ref={questionRef}
          tabIndex={-1}
          className="ax-question ax-calc-question"
        >
          {problem.statement}
        </p>

        <div
          key={`opts-${problem.id}-${idx}`}
          className="ax-options ax-calc-options"
          role="radiogroup"
          aria-labelledby={questionId}
        >
          {problem.options.map((text, i) => {
            let state = "";
            if (review) {
              if (i === problem.correctIndex) state = " is-correct";
              else if (i === review.choice) state = " is-wrong";
            } else if (selected === i) {
              state = " is-selected";
            }
            return (
              <button
                key={i}
                ref={(el) => {
                  optionEls.current[i] = el;
                }}
                style={{ "--ax-i": i } as CSSProperties}
                type="button"
                role="radio"
                aria-checked={review ? review.choice === i : selected === i}
                aria-label={`Opción ${LETTERS[i]}: ${text}`}
                data-calc-option={i}
                className={`ax-option${state}`}
                disabled={review !== null}
                onClick={() => select(i)}
              >
                <span className="ax-option-letter">{LETTERS[i]}</span>
                <span className="ax-option-text">{text}</span>
              </button>
            );
          })}
        </div>

        {review ? (
          <FeedbackBox
            ok={reviewOk}
            title={
              reviewOk
                ? "Correcto · así se resuelve"
                : review.choice === null
                  ? `Sin responder · la respuesta era ${correctLetter}`
                  : `Incorrecto · la respuesta era ${correctLetter}`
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
            <ol className="ax-calc-steps">
              {problem.steps.map((s, i) => (
                <li key={i} style={{ "--ax-i": i } as CSSProperties}>
                  {s}
                </li>
              ))}
            </ol>
          </FeedbackBox>
        ) : (
          <div className="ax-actions ax-calc-actions">
            {!isTutorial && (
              <button type="button" className="ax-calc-skip" onClick={() => record(null)}>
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
