/**
 * AON · Memoria y simetría.
 *
 * Ronda = memorización (puntos que se iluminan en orden) → retos SÍ/NO
 * (simetría, figuras rotadas, razonamiento gráfico) → recuperación de la
 * secuencia (clic en celdas en el orden original, con «Deshacer»).
 *
 * Práctica/Tutorial: retroalimentación tras cada reto y tras la recuperación
 * (se muestra la secuencia real). Examen: reloj global, progresión fija por
 * ronda (1→5 + reto final), sin retroalimentación.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CHALLENGE_LABEL,
  OP_INFO,
  buildMemSession,
  explainChallenge,
  memoriaOutcome,
  scoreRecall,
  type MemChallenge,
  type MemRoundRecord,
  type RecallScore,
} from "@/modules/aon/memoria";
import { levelName } from "@/modules/aon/levels";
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
import "./memoria.css";

type Phase = "memorize" | "challenge" | "recall" | "review";

const PHASE_LABEL: Record<Phase, string> = {
  memorize: "Fase de memoria",
  challenge: "Retos",
  recall: "Recuperación",
  review: "Recuperación",
};

/** Pausa antes del primer punto (ms). */
const LEAD_IN_MS = 900;

function MiniGrid({
  n,
  cells,
  tone,
  label,
}: {
  n: number;
  cells: readonly number[];
  tone: "cyan" | "amber" | "ink";
  label: string;
}) {
  const s = 100 / n;
  const lines = [];
  for (let i = 1; i < n; i++) {
    lines.push(<line key={`v${i}`} x1={i * s} y1={0} x2={i * s} y2={100} />);
    lines.push(<line key={`h${i}`} x1={0} y1={i * s} x2={100} y2={i * s} />);
  }
  return (
    <svg
      viewBox="0 0 100 100"
      className={`ax-memoria-mini is-${tone}`}
      role="img"
      aria-label={label}
    >
      <rect x="0.5" y="0.5" width="99" height="99" rx="3" className="ax-memoria-mini-bg" />
      <g className="ax-memoria-mini-lines">{lines}</g>
      {cells.map((c) => (
        <rect
          key={c}
          x={(c % n) * s + s * 0.12}
          y={Math.floor(c / n) * s + s * 0.12}
          width={s * 0.76}
          height={s * 0.76}
          rx={s * 0.12}
          className="ax-memoria-mini-cell"
        />
      ))}
    </svg>
  );
}

function questionFor(ch: MemChallenge): string {
  if (ch.kind === "simetria")
    return "¿El patrón de la derecha es el reflejo exacto (en espejo) del de la izquierda?";
  if (ch.kind === "rotacion")
    return "¿Las dos figuras son el mismo patrón girado 90° o 180° (en cualquier sentido)?";
  const info = OP_INFO[ch.op];
  return `${info.name} (A ${info.symbol} B): ${info.rule}. ¿El resultado mostrado es correcto?`;
}

function ChallengeVisual({ ch }: { ch: MemChallenge }) {
  if (ch.kind === "razonamiento") {
    const info = OP_INFO[ch.op];
    return (
      <div className="ax-memoria-visual is-op">
        <figure>
          <MiniGrid n={ch.n} cells={ch.a} tone="cyan" label="Conjunto A" />
          <figcaption>A</figcaption>
        </figure>
        <span className="ax-memoria-sym" aria-hidden="true">
          {info.symbol}
        </span>
        <figure>
          <MiniGrid n={ch.n} cells={ch.b} tone="amber" label="Conjunto B" />
          <figcaption>B</figcaption>
        </figure>
        <span className="ax-memoria-sym" aria-hidden="true">
          =
        </span>
        <figure>
          <MiniGrid n={ch.n} cells={ch.shown} tone="ink" label="Resultado mostrado" />
          <figcaption>Resultado</figcaption>
        </figure>
      </div>
    );
  }
  const isSym = ch.kind === "simetria";
  return (
    <div className={`ax-memoria-visual${isSym ? " is-sym" : ""}`}>
      <figure>
        <MiniGrid n={ch.n} cells={ch.left} tone="cyan" label="Patrón izquierdo" />
        <figcaption>{isSym ? "Original" : "Figura 1"}</figcaption>
      </figure>
      {isSym ? (
        <span className="ax-memoria-axis" aria-hidden="true" />
      ) : (
        <span className="ax-memoria-sym" aria-hidden="true">
          ↻
        </span>
      )}
      <figure>
        <MiniGrid n={ch.n} cells={ch.right} tone="cyan" label="Patrón derecho" />
        <figcaption>{isSym ? "¿Espejo?" : "Figura 2"}</figcaption>
      </figure>
    </div>
  );
}

export function MemoriaExercise(props: AonRunProps) {
  const { mode, onFinish, onQuit } = props;
  const isExam = mode === "exam";
  const rounds = useMemo(
    () => buildMemSession(props.seed, mode, props.level, Math.max(1, props.items || 1)),
    [props.seed, mode, props.level, props.items],
  );

  const [roundIdx, setRoundIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>("memorize");
  const [lit, setLit] = useState(-1);
  const [shownCount, setShownCount] = useState(0);
  const [chIdx, setChIdx] = useState(0);
  const [chAnswer, setChAnswer] = useState<boolean | null>(null);
  const [picks, setPicks] = useState<number[]>([]);
  const [review, setReview] = useState<RecallScore | null>(null);
  const [recallLeft, setRecallLeft] = useState<number | null>(null);

  const records = useRef<MemRoundRecord[]>([]);
  const finished = useRef(false);
  const phaseStart = useRef(performance.now());
  const roundRef = useRef(0);
  roundRef.current = roundIdx;
  const picksRef = useRef<number[]>([]);
  picksRef.current = picks;
  const elapsed = useElapsed();
  const interruptions = useInterruptions();

  const round = rounds[Math.min(roundIdx, rounds.length - 1)];
  const record = (): MemRoundRecord => {
    let r = records.current[roundIdx];
    if (!r) {
      r = { challenges: [], recall: null, memorizeSec: 0, recallTimeSec: null };
      records.current[roundIdx] = r;
    }
    return r;
  };

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    onFinish(
      memoriaOutcome(rounds, records.current, {
        durationSec: elapsed(),
        interruptions: interruptions.current,
        roundsStarted: roundRef.current + 1,
      }),
    );
  }, [rounds, onFinish, elapsed, interruptions]);

  const remaining = useExamClock(isExam ? props.examSec : null, finish);

  const startPhase = (p: Phase) => {
    phaseStart.current = performance.now();
    setPhase(p);
  };

  // ── Fase 1: memorización ───────────────────────────────────────────────
  const endMemorize = (sec: number) => {
    if (finished.current) return;
    record().memorizeSec = sec;
    setLit(-1);
    setChIdx(0);
    setChAnswer(null);
    setPicks([]);
    startPhase(round.challenges.length > 0 ? "challenge" : "recall");
  };
  const endMemorizeRef = useRef(endMemorize);
  endMemorizeRef.current = endMemorize;

  useEffect(() => {
    if (phase !== "memorize") return;
    const timers: number[] = [];
    const step = round.exposureMs + round.gapMs;
    setLit(-1);
    setShownCount(0);
    round.sequence.forEach((_, i) => {
      const t = LEAD_IN_MS + i * step;
      timers.push(
        window.setTimeout(() => {
          setLit(i);
          setShownCount(i + 1);
        }, t),
      );
      timers.push(window.setTimeout(() => setLit(-1), t + round.exposureMs));
    });
    const exposure = round.sequence.length * step;
    timers.push(
      window.setTimeout(() => endMemorizeRef.current(exposure / 1000), LEAD_IN_MS + exposure),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [phase, round]);

  // ── Fase 2: retos SÍ/NO ────────────────────────────────────────────────
  const challenge = round.challenges[Math.min(chIdx, round.challenges.length - 1)];

  const goRecall = () => {
    setChAnswer(null);
    setPicks([]);
    startPhase("recall");
  };

  const nextChallenge = () => {
    if (phase !== "challenge" || record().challenges.length <= chIdx) return;
    setChAnswer(null);
    if (chIdx + 1 < round.challenges.length) {
      setChIdx(chIdx + 1);
      phaseStart.current = performance.now();
    } else {
      goRecall();
    }
  };

  const answer = (yes: boolean) => {
    if (finished.current || phase !== "challenge" || chAnswer !== null) return;
    const r = record();
    if (r.challenges.length > chIdx) return;
    r.challenges.push({
      kind: challenge.kind,
      ok: yes === challenge.isMatch,
      timeSec: (performance.now() - phaseStart.current) / 1000,
    });
    if (isExam) {
      if (chIdx + 1 < round.challenges.length) {
        setChIdx(chIdx + 1);
        phaseStart.current = performance.now();
      } else goRecall();
      return;
    }
    setChAnswer(yes);
  };

  // ── Fase 3: recuperación ───────────────────────────────────────────────
  const nextRound = () => {
    if (finished.current) return;
    if (!records.current[roundIdx]?.recall) return;
    if (roundIdx + 1 >= rounds.length) {
      finish();
      return;
    }
    setRoundIdx(roundIdx + 1);
    setReview(null);
    setPicks([]);
    setChIdx(0);
    setChAnswer(null);
    startPhase("memorize");
  };

  const submitRecall = () => {
    if (finished.current || phase !== "recall") return;
    const r = record();
    if (r.recall) return;
    r.recall = scoreRecall(round.sequence, picksRef.current);
    r.recallTimeSec = (performance.now() - phaseStart.current) / 1000;
    if (isExam) {
      if (roundIdx + 1 >= rounds.length) finish();
      else {
        setRoundIdx(roundIdx + 1);
        setPicks([]);
        setChIdx(0);
        startPhase("memorize");
      }
      return;
    }
    setReview(r.recall);
    startPhase("review");
  };
  const submitRef = useRef(submitRecall);
  submitRef.current = submitRecall;

  const recallLimit = round.recallSec;
  useEffect(() => {
    if (phase !== "recall" || recallLimit === null) {
      setRecallLeft(null);
      return;
    }
    const start = phaseStart.current;
    setRecallLeft(recallLimit);
    const iv = window.setInterval(() => {
      const rem = recallLimit - (performance.now() - start) / 1000;
      setRecallLeft(Math.max(0, rem));
      if (rem <= 0) {
        window.clearInterval(iv);
        submitRef.current();
      }
    }, 200);
    return () => window.clearInterval(iv);
  }, [phase, roundIdx, recallLimit]);

  const seqLen = round.sequence.length;
  const clickCell = (cell: number) => {
    if (phase !== "recall") return;
    setPicks((p) => {
      if (p.includes(cell)) return p[p.length - 1] === cell ? p.slice(0, -1) : p;
      return p.length >= seqLen ? p : [...p, cell];
    });
  };
  const undo = () => setPicks((p) => p.slice(0, -1));

  useKeys((e) => {
    const onButton = e.target instanceof HTMLElement && e.target.closest("button") !== null;
    const k = e.key.toLowerCase();
    if (phase === "challenge") {
      if (chAnswer === null) {
        if (k === "s") answer(true);
        else if (k === "n") answer(false);
      } else if (e.key === "Enter" && !onButton) {
        e.preventDefault();
        nextChallenge();
      }
    } else if (phase === "recall") {
      if (e.key === "Backspace") {
        e.preventDefault();
        undo();
      } else if (e.key === "Enter" && !onButton && picks.length > 0) {
        e.preventDefault();
        submitRecall();
      }
    } else if (phase === "review" && e.key === "Enter" && !onButton) {
      e.preventDefault();
      nextRound();
    }
  });

  // ── Render ─────────────────────────────────────────────────────────────
  const tag =
    mode === "exam"
      ? round.level >= 6
        ? "EXAMEN · RETO FINAL"
        : `EXAMEN · NIVEL ${round.level}`
      : mode === "tutorial"
        ? "TUTORIAL · DEMOSTRACIÓN GUIADA"
        : `PRÁCTICA · NIVEL ${round.level} · ${levelName(round.level).toUpperCase()}`;
  const isLast = roundIdx + 1 >= rounds.length;
  const n = round.n;
  const cells = Array.from({ length: n * n }, (_, i) => i);
  const hint =
    phase === "challenge"
      ? "Responde con S (sí) / N (no) o con los botones · Mantén la secuencia en mente"
      : phase === "recall"
        ? "Clic en las celdas en el orden original · Retroceso deshace · Enter confirma"
        : phase === "review"
          ? "Enter para continuar"
          : "Observa el patrón secuencial antes de que desaparezca";

  let body;
  if (phase === "memorize") {
    const litCell = lit >= 0 ? round.sequence[lit] : -1;
    body = (
      <>
        <div className="ax-memoria-head">
          <h3>Memoriza la posición</h3>
          <p>Observa y recuerda qué punto se ilumina y en qué orden.</p>
        </div>
        <div
          className="ax-memoria-board"
          style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}
          role="img"
          aria-label={`Cuadrícula de ${n} por ${n} con puntos que se iluminan en secuencia`}
        >
          {cells.map((c) => (
            <span key={c} className={`ax-memoria-dot${c === litCell ? " is-lit" : ""}`} />
          ))}
        </div>
        <div className="ax-memoria-progress" aria-live="polite">
          <span>{shownCount === 0 ? "Preparado…" : `Punto ${shownCount} de ${seqLen}`}</span>
          <div aria-hidden="true">
            {round.sequence.map((_, i) => (
              <i
                key={i}
                className={i === lit ? "is-now" : i < shownCount ? "is-done" : undefined}
              />
            ))}
          </div>
        </div>
      </>
    );
  } else if (phase === "challenge") {
    const ok = chAnswer !== null && chAnswer === challenge.isMatch;
    body = (
      <>
        <div className="ax-memoria-chhead">
          <span>
            Reto {chIdx + 1} de {round.challenges.length}
          </span>
          <strong>{CHALLENGE_LABEL[challenge.kind]}</strong>
        </div>
        <p className="ax-memoria-question">{questionFor(challenge)}</p>
        <ChallengeVisual key={`${roundIdx}-${chIdx}`} ch={challenge} />
        <div className="ax-memoria-yesno">
          {([true, false] as const).map((yes) => {
            const fb =
              chAnswer === null
                ? ""
                : yes === challenge.isMatch
                  ? " is-correct"
                  : yes === chAnswer
                    ? " is-wrong"
                    : " is-dim";
            return (
              <button
                key={String(yes)}
                type="button"
                className={`cx-key is-row${fb}`}
                onClick={() => answer(yes)}
                disabled={chAnswer !== null}
              >
                <span className="cx-key-n">{yes ? "S" : "N"}</span>
                <span className="ax-memoria-yn">{yes ? "SÍ" : "NO"}</span>
              </button>
            );
          })}
        </div>
        {chAnswer !== null && (
          <FeedbackBox
            ok={ok}
            title={ok ? "Correcto" : "Incorrecto"}
            onNext={nextChallenge}
            nextLabel={
              chIdx + 1 < round.challenges.length
                ? "Siguiente reto (Enter)"
                : "Recuperar secuencia (Enter)"
            }
          >
            {explainChallenge(challenge)}
          </FeedbackBox>
        )}
      </>
    );
  } else {
    const isReview = phase === "review";
    const seqPos = new Map(round.sequence.map((c, i) => [c, i]));
    body = (
      <>
        <div className="ax-memoria-head">
          <h3>{isReview ? "Secuencia real" : "Recupera la secuencia"}</h3>
          <p>
            {isReview
              ? "Los números indican el orden en que aparecieron los puntos."
              : "Marca las celdas en el mismo orden en que se iluminaron."}
          </p>
        </div>
        <div
          className="ax-memoria-board is-recall"
          style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}
          role="group"
          aria-label="Cuadrícula de recuperación"
        >
          {cells.map((c) => {
            const pickIdx = picks.indexOf(c);
            const truthIdx = seqPos.get(c);
            let cls = "ax-memoria-cell";
            let label: string | null = pickIdx >= 0 ? String(pickIdx + 1) : null;
            if (isReview) {
              if (truthIdx !== undefined) {
                label = String(truthIdx + 1);
                cls += picks[truthIdx] === c ? " is-ok" : pickIdx >= 0 ? " is-order" : " is-missed";
              } else if (pickIdx >= 0) {
                cls += " is-wrong";
                label = "✗";
              }
            } else if (pickIdx >= 0) {
              cls += " is-picked";
            }
            const r = Math.floor(c / n) + 1;
            const col = (c % n) + 1;
            return (
              <button
                key={c}
                type="button"
                className={cls}
                onClick={() => clickCell(c)}
                disabled={isReview}
                aria-label={`Fila ${r}, columna ${col}${pickIdx >= 0 ? `, selección ${pickIdx + 1}` : ""}`}
              >
                {label}
              </button>
            );
          })}
        </div>
        {!isReview && (
          <div className="ax-memoria-recallbar">
            <span className="ax-memoria-count">
              {picks.length} / {seqLen} seleccionadas
            </span>
            {recallLeft !== null && recallLimit !== null && (
              <span
                className={`ax-memoria-timer${recallLeft <= 5 ? " is-low" : ""}`}
                aria-label={`Tiempo de recuperación: ${Math.ceil(recallLeft)} segundos`}
              >
                <i style={{ width: `${(recallLeft / recallLimit) * 100}%` }} />
                <b>{Math.ceil(recallLeft)} s</b>
              </span>
            )}
            <button
              type="button"
              className="cx-btn ax-memoria-undo"
              onClick={undo}
              disabled={picks.length === 0}
            >
              ← Deshacer
            </button>
            <NextButton onClick={submitRecall} disabled={picks.length === 0}>
              Confirmar →
            </NextButton>
          </div>
        )}
        {isReview && review && (
          <FeedbackBox
            ok={review.locationHits === seqLen && review.orderHits === seqLen}
            title={`Ubicación ${review.locationHits}/${seqLen} · Orden ${review.orderHits}/${seqLen}`}
            onNext={nextRound}
            nextLabel={
              isLast
                ? mode === "tutorial"
                  ? "Terminar"
                  : "Ver resultados"
                : "Siguiente ronda (Enter)"
            }
          >
            <p className="ax-memoria-legend">
              <i className="is-ok" /> posición y orden correctos · <i className="is-order" /> celda
              correcta en otro orden · <i className="is-wrong" /> celda equivocada ·{" "}
              <i className="is-missed" /> punto olvidado
            </p>
            {review.sequenceErrors > 0 && review.missed === 0 && review.wrongPicks === 0 && (
              <p>Recordaste todas las ubicaciones, pero no el orden: es un error de secuencia.</p>
            )}
            {review.missed > 0 && (
              <p>
                Olvidaste {review.missed} punto{review.missed > 1 ? "s" : ""}: es un error de
                ubicación.
              </p>
            )}
          </FeedbackBox>
        )}
      </>
    );
  }

  return (
    <AonFrame
      title="Memoria y simetría"
      mode={mode}
      badge={`Ronda ${roundIdx + 1} de ${rounds.length} · ${PHASE_LABEL[phase]}`}
      remainingSec={isExam ? remaining : null}
      totalSec={isExam ? props.examSec : null}
      tag={tag}
      hint={hint}
      onQuit={onQuit}
    >
      <div className={`ax-memoria is-${phase}`}>{body}</div>
    </AonFrame>
  );
}
