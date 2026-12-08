/**
 * AON · Memoria y simetría.
 *
 * Misión = N × (Memoriza 2 s: tablero FIJO de puntos blancos con uno en rojo →
 * Tarea SÍ/NO de 7 s, 10 s en N1 y 9 s en N2: simetría, rotación o ecuación
 * gráfica) → Recupera (14 s): tocar en orden los N puntos rojos sobre el mismo
 * tablero, ya todo en blanco. Los puntos blancos no se mueven, ni aparecen o
 * desaparecen, en toda la misión: sólo cambia cuál se enciende en rojo.
 *
 * Práctica: 2 misiones al nivel elegido; en niveles 1-2 cada tarea termina con
 * una explicación (qué celdas rompen el espejo) y se continúa con Enter o el
 * botón; en niveles 3-5, marca de acierto breve (≈380 ms). Revisión de la
 * recuperación. Examen: misiones hasta que
 * se agota el reloj, nivel según el tiempo transcurrido (1→5 + reto final),
 * retroalimentación neutra y sin revisión. Tutorial: misión fija de 3 rojos,
 * imagen 4 s, tareas y recuperación sin límite, con explicación.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  SEGMENTS,
  TASK_LABEL,
  TASK_QUESTION,
  MEM_TUTORIAL_MISSION,
  buildPracticeMissions,
  canStartExamMission,
  examMissionLevel,
  explainTask,
  explainsTasks,
  memoriaOutcome,
  missionFor,
  recallSecFor,
  scoreRecall,
  shouldRecallEarly,
  symmetryDiffCells,
  type EquationTask,
  type MemMission,
  type MemTask,
  type MissionRecord,
  type Panel,
  type Pt,
  type RecallScore,
} from "@/modules/aon/memoria";
import { levelName } from "@/modules/aon/levels";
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
import "./memoria.css";

type Phase = "lead" | "memorize" | "task" | "recall" | "review";
type Mark = "ok" | "bad" | "timeout";

/** Marca de acierto en Práctica antes de pasar a la siguiente imagen (ms). */
const PRACTICE_MARK_MS = 380;

const PHASE_LABEL: Record<Phase, string> = {
  lead: "Memoriza",
  memorize: "Memoriza",
  task: "Tarea",
  recall: "Recupera",
  review: "Revisión",
};

// ── Indicador de fases ────────────────────────────────────────────────────

function PhaseSteps({
  phase,
  step,
  total,
  recallN,
}: {
  phase: Phase;
  step: number;
  total: number;
  recallN: number;
}) {
  const stage = phase === "lead" || phase === "memorize" ? 0 : phase === "task" ? 1 : 2;
  const seen = stage === 2 ? recallN : step + (phase === "lead" ? 0 : 1);
  const cls = (i: number) => (i === stage ? "is-now" : i < stage ? "is-done" : "is-next");
  return (
    <div className="ax-memoria-hud">
      <ol className="ax-memoria-steps" aria-label="Fases de la misión">
        <li
          className={stage === 2 ? "is-done" : cls(0)}
          aria-current={stage === 0 ? "step" : undefined}
        >
          <b>1</b>
          <span>Memoriza</span>
        </li>
        <li
          className={stage === 2 ? "is-done" : cls(1)}
          aria-current={stage === 1 ? "step" : undefined}
        >
          <b>2</b>
          <span>Tarea</span>
        </li>
        <li className={`ax-memoria-loop${stage < 2 ? " is-live" : " is-done"}`}>
          <span aria-hidden="true">↻</span>
          <em>
            {stage < 2 ? step + 1 : recallN}/{total}
          </em>
        </li>
        <li className={cls(2)} aria-current={stage === 2 ? "step" : undefined}>
          <b>3</b>
          <span>Recupera</span>
        </li>
      </ol>
      <div
        className="ax-memoria-reds"
        role="img"
        aria-label={`Puntos rojos aprendidos: ${seen} de ${total}`}
      >
        {Array.from({ length: total }, (_, i) => (
          <i
            key={i}
            className={
              i < seen
                ? i === seen - 1 && stage < 2
                  ? "is-now"
                  : "is-on"
                : stage === 2 && i >= recallN
                  ? "is-skip"
                  : undefined
            }
          />
        ))}
      </div>
    </div>
  );
}

/** Barra de cuenta regresiva de la fase actual (se reinicia con `key`). */
function Countdown({ ms, paused = false }: { ms: number | null; paused?: boolean }) {
  const [left, setLeft] = useState(ms ?? 0);
  const startRef = useRef(performance.now());
  useEffect(() => {
    // Una vez en pausa (tarea respondida) la fase termina: no se reanuda.
    if (ms === null || paused) return;
    const start = startRef.current;
    const iv = window.setInterval(() => {
      const l = Math.max(0, ms - (performance.now() - start));
      setLeft(l);
      if (l <= 0) window.clearInterval(iv);
    }, 100);
    return () => window.clearInterval(iv);
  }, [ms, paused]);
  if (ms === null)
    return (
      <div className="ax-memoria-timer is-free">
        <b>Sin límite de tiempo</b>
      </div>
    );
  const sec = left / 1000;
  return (
    <div
      className={`ax-memoria-timer${sec <= Math.min(3, ms / 3000) ? " is-low" : ""}${paused ? " is-paused" : ""}`}
      role="timer"
      aria-label={`Quedan ${Math.ceil(sec)} segundos`}
    >
      <i
        style={
          {
            animationDuration: `${ms}ms`,
            "--ax-steps": Math.max(1, Math.round(ms / 1000)),
          } as React.CSSProperties
        }
      />
      <b>{sec < 10 ? sec.toFixed(1) : Math.ceil(sec)} s</b>
    </div>
  );
}

// ── Tablero de puntos ─────────────────────────────────────────────────────

function Field({
  children,
  label,
  role = "img",
  fieldRef,
  className = "",
}: {
  children: ReactNode;
  label: string;
  role?: "img" | "group";
  fieldRef?: React.Ref<HTMLDivElement>;
  className?: string;
}) {
  return (
    <div ref={fieldRef} className={`ax-memoria-field ${className}`} role={role} aria-label={label}>
      {children}
    </div>
  );
}

const at = (p: Pt) => ({ left: `${p.x}%`, top: `${p.y}%` });

// ── Visuales de las tareas ────────────────────────────────────────────────

function PanelSvg({
  panel,
  label,
  className,
  marks,
}: {
  panel: Panel;
  label: string;
  className: string;
  /** Celdas «fila-columna» a resaltar (explicación de la simetría). */
  marks?: ReadonlySet<string>;
}) {
  const rows = panel.length;
  const cols = panel[0].length;
  const S = 10;
  return (
    <svg
      viewBox={`-2 -2 ${cols * S + 4} ${rows * S + 4}`}
      className={`ax-memoria-panel ${className}`}
      role="img"
      aria-label={label}
    >
      <rect
        x={-1.5}
        y={-1.5}
        width={cols * S + 3}
        height={rows * S + 3}
        rx={2}
        className="ax-memoria-panel-bg"
      />
      {marks &&
        Array.from(marks, (k) => {
          const [r, c] = k.split("-").map(Number);
          return (
            <rect
              key={`m-${k}`}
              x={c * S + 0.4}
              y={r * S + 0.4}
              width={S - 0.8}
              height={S - 0.8}
              rx={1.6}
              className="ax-memoria-panel-mark"
            />
          );
        })}
      {panel.map((row, r) =>
        row.map((v, c) =>
          v === 0 ? (
            <circle key={`${r}-${c}`} cx={c * S + 5} cy={r * S + 5} r={3.4} />
          ) : (
            <rect
              key={`${r}-${c}`}
              x={c * S + 1.8}
              y={r * S + 1.8}
              width={6.4}
              height={6.4}
              rx={0.6}
            />
          ),
        ),
      )}
    </svg>
  );
}

const P3 = [12, 50, 88];

function EqGrid({ segs, tone, label }: { segs: readonly number[]; tone: string; label: string }) {
  return (
    <svg viewBox="0 0 100 100" className={`ax-memoria-eq is-${tone}`} role="img" aria-label={label}>
      <rect x="2" y="2" width="96" height="96" rx="8" className="ax-memoria-eq-bg" />
      {segs.map((id) => {
        const s = SEGMENTS[id];
        return (
          <line
            key={id}
            x1={P3[s.p % 3]}
            y1={P3[Math.floor(s.p / 3)]}
            x2={P3[s.q % 3]}
            y2={P3[Math.floor(s.q / 3)]}
          />
        );
      })}
      {Array.from({ length: 9 }, (_, i) => (
        <circle key={i} cx={P3[i % 3]} cy={P3[Math.floor(i / 3)]} r="4.5" />
      ))}
    </svg>
  );
}

function EquationVisual({ t }: { t: EquationTask }) {
  return (
    <div className="ax-memoria-eqwrap">
      <div className="ax-memoria-eqrow">
        <EqGrid segs={t.a} tone="a" label={`Cuadro A con ${t.a.length} segmentos`} />
        <span className="ax-memoria-op" aria-label={t.op === "+" ? "más" : "menos"}>
          {t.op === "+" ? "+" : "−"}
        </span>
        <EqGrid segs={t.b} tone="b" label={`Cuadro B con ${t.b.length} segmentos`} />
      </div>
      <div className="ax-memoria-eqrow is-result">
        <span className="ax-memoria-op" aria-label="igual a">
          =
        </span>
        <EqGrid segs={t.shown} tone="r" label={`Resultado con ${t.shown.length} segmentos`} />
      </div>
    </div>
  );
}

function TaskVisual({ t, explain = false }: { t: MemTask; explain?: boolean }) {
  if (t.kind === "ecuacion") return <EquationVisual t={t} />;
  if (t.kind === "simetria") {
    // Explicación: se marcan las celdas que rompen el espejo y sus parejas.
    const diffs = explain ? symmetryDiffCells(t) : [];
    const rightMarks = diffs.length ? new Set(diffs.map((d) => `${d.r}-${d.c}`)) : undefined;
    const leftMarks = diffs.length ? new Set(diffs.map((d) => `${d.r}-${d.leftC}`)) : undefined;
    return (
      <div className={`ax-memoria-symwrap${explain ? " is-explained" : ""}`}>
        <PanelSvg
          panel={t.left}
          label="Panel izquierdo de 8 por 3"
          className="is-wide"
          marks={leftMarks}
        />
        <span className="ax-memoria-axis" aria-hidden="true" />
        <PanelSvg
          panel={t.right}
          label={
            diffs.length
              ? `Panel derecho de 8 por 3; ${diffs.length} ${diffs.length === 1 ? "celda marcada" : "celdas marcadas"} rompen el espejo`
              : "Panel derecho de 8 por 3"
          }
          className="is-wide"
          marks={rightMarks}
        />
      </div>
    );
  }
  return (
    <div className="ax-memoria-rotwrap">
      <figure className="is-left">
        <PanelSvg
          panel={t.left}
          label="Panel izquierdo horizontal de 8 por 3"
          className="is-wide"
        />
        <figcaption>Izquierdo</figcaption>
      </figure>
      <figure className="is-right">
        <PanelSvg panel={t.right} label="Panel derecho vertical de 3 por 8" className="is-tall" />
        <figcaption>
          <span aria-hidden="true">↻</span> 90°
        </figcaption>
      </figure>
    </div>
  );
}

// ── Ejercicio ─────────────────────────────────────────────────────────────

export function MemoriaExercise(props: AonRunProps) {
  const { mode, onFinish, onQuit, seed } = props;
  const isExam = mode === "exam";
  const isTutorial = mode === "tutorial";
  const examSec = props.examSec ?? 0;
  const fx = useAonFx();
  const fxRef = useRef(fx);
  fxRef.current = fx;
  const elapsed = useElapsed();
  const interruptions = useInterruptions();
  const fieldRef = useRef<HTMLDivElement>(null);
  const yesNoEls = useRef<(HTMLButtonElement | null)[]>([]);

  const [missions, setMissions] = useState<MemMission[]>(() =>
    isTutorial
      ? [MEM_TUTORIAL_MISSION]
      : isExam
        ? [missionFor(seed, 0, examMissionLevel(0, examSec))]
        : buildPracticeMissions(seed, props.level, Math.max(1, props.items || 2)),
  );
  const [mIdx, setMIdx] = useState(0);
  const [sIdx, setSIdx] = useState(0);
  const [phase, setPhaseState] = useState<Phase>("lead");
  const [mark, setMark] = useState<{ m: Mark; yes: boolean | null } | null>(null);
  const [picks, setPicksState] = useState<number[]>([]);
  const [recallN, setRecallN] = useState(missions[0].steps.length);
  const [review, setReview] = useState<RecallScore | null>(null);

  const mission = missions[Math.min(mIdx, missions.length - 1)];
  const step = mission.steps[Math.min(sIdx, mission.steps.length - 1)];
  const N = mission.steps.length;
  /**
   * Tras cada tarea se muestra la explicación y se espera a que el usuario
   * continúe: tutorial y Práctica de niveles 1-2 (nunca en Examen).
   */
  const explains = isTutorial || (!isExam && explainsTasks(mission.level));

  const records = useRef<MissionRecord[]>([]);
  const finished = useRef(false);
  const phaseRef = useRef<Phase>("lead");
  const picksRef = useRef<number[]>([]);
  const answeredRef = useRef(false);
  const phaseStart = useRef(performance.now());
  const timers = useRef(new Set<number>());

  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
  };
  const clearTimers = () => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current.clear();
  };
  useEffect(() => () => clearTimers(), []);

  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    phaseStart.current = performance.now();
    setPhaseState(p);
  };
  const setPicks = (p: number[]) => {
    picksRef.current = p;
    setPicksState(p);
  };
  const record = (): MissionRecord => {
    let r = records.current[mIdx];
    if (!r) {
      r = { level: mission.level, tasks: [], recall: null, recallTimeSec: null };
      records.current[mIdx] = r;
    }
    return r;
  };

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current.clear();
    onFinish(
      memoriaOutcome(records.current.filter(Boolean), {
        durationSec: elapsed(),
        interruptions: interruptions.current,
      }),
    );
  }, [onFinish, elapsed, interruptions]);

  // Reloj del examen: una recuperación interrumpida sólo cuenta si ya estaban
  // todos los toques (sin confirmar); si no, la misión aporta sólo sus tareas.
  const onExamExpire = () => {
    if (phaseRef.current === "recall" && picksRef.current.length >= recallN) {
      const r = record();
      if (!r.recall) {
        r.recall = scoreRecall(mission.target.slice(0, recallN), picksRef.current);
        r.recallTimeSec = (performance.now() - phaseStart.current) / 1000;
      }
    }
    finish();
  };
  const expireRef = useRef(onExamExpire);
  expireRef.current = onExamExpire;
  const remaining = useExamClock(isExam ? props.examSec : null, () => expireRef.current());

  // ── Transiciones ───────────────────────────────────────────────────────
  const showDots = () => {
    if (finished.current) return;
    record();
    setPhase("memorize");
    fxRef.current.sfx("dot_light", { rate: 1 + 0.04 * sIdx });
  };

  const goTask = () => {
    if (finished.current) return;
    answeredRef.current = false;
    setMark(null);
    setPhase("task");
  };

  const goRecall = (k: number) => {
    setRecallN(k);
    setPicks([]);
    setMark(null);
    setPhase("recall");
  };

  const advance = () => {
    if (finished.current || phaseRef.current !== "task") return;
    const done = sIdx + 1;
    if (done < N) {
      if (isExam && shouldRecallEarly(done, examSec - elapsed(), mission.taskSec ?? undefined)) {
        goRecall(done);
        return;
      }
      setSIdx(done);
      setMark(null);
      setPhase("lead");
    } else goRecall(N);
  };

  const afterTask = (m: Mark, yes: boolean | null) => {
    if (isExam) {
      advance();
      return;
    }
    setMark({ m, yes });
    if (!explains) later(() => act.current.advance(), PRACTICE_MARK_MS);
  };

  const answer = (yes: boolean, el?: Element | null) => {
    if (finished.current || phaseRef.current !== "task" || answeredRef.current) return;
    answeredRef.current = true;
    const ok = yes === step.task.isTrue;
    record().tasks.push({
      kind: step.task.kind,
      answer: yes,
      ok,
      timeSec: (performance.now() - phaseStart.current) / 1000,
    });
    fx.sfx("ui_select", { volume: 0.7 });
    // Examen: sin señal de acierto (el clic de selección basta como confirmación).
    if (!isExam) fx.feedback(ok ? "correct" : "wrong", el ?? null);
    afterTask(ok ? "ok" : "bad", yes);
  };

  const timeoutTask = () => {
    if (finished.current || phaseRef.current !== "task" || answeredRef.current) return;
    answeredRef.current = true;
    record().tasks.push({ kind: step.task.kind, answer: null, ok: false, timeSec: null });
    fx.feedback("timeout", null);
    afterTask("timeout", null);
  };

  const nextMission = () => {
    if (finished.current) return;
    let next: MemMission;
    if (isExam) {
      if (!canStartExamMission(examSec - elapsed())) {
        finish();
        return;
      }
      next = missionFor(seed, mIdx + 1, examMissionLevel(elapsed(), examSec));
      setMissions((ms) => [...ms, next]);
    } else if (mIdx + 1 < missions.length) {
      next = missions[mIdx + 1];
    } else {
      finish();
      return;
    }
    setMIdx(mIdx + 1);
    setSIdx(0);
    setRecallN(next.steps.length);
    setReview(null);
    setPicks([]);
    setMark(null);
    setPhase("lead");
  };

  const submitRecall = () => {
    if (finished.current || phaseRef.current !== "recall") return;
    const r = record();
    if (r.recall) return;
    const s = scoreRecall(mission.target.slice(0, recallN), picksRef.current);
    r.recall = s;
    r.recallTimeSec = (performance.now() - phaseStart.current) / 1000;
    const perfect = s.orderHits === s.n;
    // Examen: `feedback` es un clic neutro; nunca suena «secuencia correcta».
    fx.feedback(perfect ? "correct" : "wrong", fieldRef.current);
    if (isExam) {
      nextMission();
      return;
    }
    if (perfect) later(() => fxRef.current.sfx("sequence_ok"), 220);
    setReview(s);
    setPhase("review");
  };

  const act = useRef({ showDots, goTask, timeoutTask, submitRecall, advance });
  act.current = { showDots, goTask, timeoutTask, submitRecall, advance };

  // Temporizadores de cada fase.
  const recallLimit = mission.recallSec === null ? null : recallSecFor(recallN);
  useEffect(() => {
    if (finished.current) return;
    let id = 0;
    if (phase === "lead") id = window.setTimeout(() => act.current.showDots(), mission.leadMs);
    else if (phase === "memorize")
      id = window.setTimeout(() => act.current.goTask(), mission.memorizeMs);
    else if (phase === "task" && mission.taskSec !== null)
      id = window.setTimeout(() => act.current.timeoutTask(), mission.taskSec * 1000);
    else if (phase === "recall" && recallLimit !== null)
      id = window.setTimeout(() => act.current.submitRecall(), recallLimit * 1000);
    return () => window.clearTimeout(id);
  }, [phase, mIdx, sIdx, mission, recallLimit]);

  // Banner de fase del examen cuando cambia el nivel.
  useEffect(() => {
    fx.phase(mission.level);
  }, [fx, mission.level]);

  // ── Recuperación ───────────────────────────────────────────────────────
  const undo = () => {
    const cur = picksRef.current;
    if (phaseRef.current !== "recall" || cur.length === 0) return;
    fx.sfx("ui_back", { volume: 0.7 });
    setPicks(cur.slice(0, -1));
  };
  const tap = (i: number) => {
    if (phaseRef.current !== "recall") return;
    const cur = picksRef.current;
    if (cur.includes(i)) {
      if (cur[cur.length - 1] === i) undo();
      return;
    }
    if (cur.length >= recallN) return;
    fx.sfx("tap", { rate: 1 + 0.05 * cur.length });
    setPicks([...cur, i]);
  };

  useKeys((e) => {
    const onButton = e.target instanceof HTMLElement && e.target.closest("button") !== null;
    const k = e.key.toLowerCase();
    if (phase === "task") {
      if (!answeredRef.current) {
        if (k === "s") answer(true, yesNoEls.current[0]);
        else if (k === "n") answer(false, yesNoEls.current[1]);
      } else if (explains && e.key === "Enter" && !onButton) {
        e.preventDefault();
        advance();
      }
    } else if (phase === "recall") {
      if (e.key === "Backspace") {
        e.preventDefault();
        undo();
      } else if (e.key === "Enter" && !onButton) {
        e.preventDefault();
        submitRecall();
      }
    } else if (phase === "review" && e.key === "Enter" && !onButton) {
      e.preventDefault();
      nextMission();
    }
  });

  // ── Render ─────────────────────────────────────────────────────────────
  const lv = mission.level;
  const tag = isExam
    ? lv >= 6
      ? "EXAMEN · RETO FINAL"
      : `EXAMEN · NIVEL ${lv}`
    : isTutorial
      ? "TUTORIAL · DEMOSTRACIÓN GUIADA"
      : `PRÁCTICA · NIVEL ${lv} · ${levelName(lv).toUpperCase()}`;
  const hint =
    phase === "task"
      ? mark && explains
        ? "Lee la explicación · Enter para continuar"
        : "S = sí · N = no · o usa los botones"
      : phase === "recall"
        ? "Toca los puntos rojos en orden · Retroceso deshace · Enter confirma"
        : phase === "review"
          ? "Enter para continuar"
          : "Aprende la posición del punto rojo";
  const isLast = !isExam && mIdx + 1 >= missions.length;

  let timerMs: number | null = null;
  if (phase === "memorize") timerMs = mission.memorizeMs;
  else if (phase === "task") timerMs = mission.taskSec === null ? null : mission.taskSec * 1000;
  else if (phase === "recall") timerMs = recallLimit === null ? null : recallLimit * 1000;
  const showTimer = phase === "memorize" || phase === "task" || phase === "recall";

  let body: ReactNode;
  if (phase === "lead" || phase === "memorize") {
    const shown = phase === "memorize";
    body = (
      <>
        <div className="ax-memoria-head">
          <h3>Memoriza el punto rojo</h3>
          <p>
            Punto rojo {sIdx + 1} de {N}
          </p>
        </div>
        <Field
          label={
            shown
              ? `${step.dots.length} puntos; uno es rojo. Memoriza su posición.`
              : `${step.dots.length} puntos blancos: en un momento uno se encenderá en rojo.`
          }
          className={shown ? "is-shown" : "is-ready"}
        >
          {/* Tablero fijo: los mismos puntos y posiciones en toda la misión;
              sólo cambia cuál se enciende en rojo. */}
          {step.dots.map((p, i) => (
            <span
              key={i}
              className={`ax-memoria-dot${shown && i === step.redIndex ? " is-red" : ""}`}
              style={at(p)}
            />
          ))}
        </Field>
      </>
    );
  } else if (phase === "task") {
    const t = step.task;
    const answered = mark !== null;
    body = (
      <>
        <div className="ax-memoria-chhead">
          <span>
            Tarea {sIdx + 1} de {N}
          </span>
          <strong>{TASK_LABEL[t.kind]}</strong>
        </div>
        <p className="ax-memoria-question">{TASK_QUESTION[t.kind]}</p>
        <div className="ax-memoria-visual">
          <TaskVisual t={t} explain={explains && answered} />
        </div>
        <div className="ax-memoria-yesno">
          {([true, false] as const).map((yes) => {
            const fb =
              !answered || isExam
                ? ""
                : yes === t.isTrue
                  ? " is-correct"
                  : yes === mark.yes
                    ? " is-wrong"
                    : " is-dim";
            return (
              <button
                key={String(yes)}
                ref={(el) => {
                  yesNoEls.current[yes ? 0 : 1] = el;
                }}
                type="button"
                className={`cx-key is-row ax-memoria-ynkey${fb}`}
                onClick={(e) => answer(yes, e.currentTarget)}
                disabled={answered}
              >
                <span className="cx-key-n">{yes ? "S" : "N"}</span>
                <span className="ax-memoria-yn">{yes ? "SÍ" : "NO"}</span>
              </button>
            );
          })}
          {mark && !explains && (
            <span className={`ax-memoria-mark is-${mark.m}`} role="status">
              {mark.m === "ok"
                ? "✓ Correcto"
                : mark.m === "bad"
                  ? "✗ Incorrecto"
                  : "⏱ Sin respuesta"}
            </span>
          )}
        </div>
        {mark && explains && (
          <FeedbackBox
            ok={mark.m === "ok"}
            title={mark.m === "ok" ? "Correcto" : mark.m === "bad" ? "Incorrecto" : "Sin respuesta"}
            onNext={advance}
            nextLabel={
              sIdx + 1 < N ? "Siguiente punto rojo (Enter)" : "Ir a la recuperación (Enter)"
            }
          >
            {explainTask(t)}
          </FeedbackBox>
        )}
      </>
    );
  } else {
    const isReview = phase === "review";
    const target = mission.target.slice(0, recallN);
    body = (
      <>
        <div className="ax-memoria-head">
          <h3>{isReview ? "Revisión" : "Recupera los puntos rojos"}</h3>
          <p>
            {isReview
              ? "Número grande = orden real · número pequeño = tu toque."
              : `Toca las ${recallN} posiciones rojas en el orden en que aparecieron.`}
          </p>
        </div>
        <Field
          fieldRef={fieldRef}
          role="group"
          label={isReview ? "Revisión de la recuperación" : "Pool de recuperación"}
          className={isReview ? "is-review" : "is-recall"}
        >
          {mission.pool.map((p, i) => {
            const pickIdx = picks.indexOf(i);
            const truthIdx = target.indexOf(i);
            let cls = "ax-memoria-pick";
            let main: string | null = null;
            let small: string | null = null;
            if (isReview) {
              if (truthIdx >= 0) {
                main = String(truthIdx + 1);
                cls += picks[truthIdx] === i ? " is-ok" : pickIdx >= 0 ? " is-order" : " is-missed";
                if (pickIdx >= 0 && pickIdx !== truthIdx) small = String(pickIdx + 1);
              } else if (pickIdx >= 0) {
                cls += " is-wrong";
                main = "✗";
                small = String(pickIdx + 1);
              } else cls += " is-idle";
            } else if (pickIdx >= 0) {
              cls += " is-picked";
              main = String(pickIdx + 1);
            }
            return (
              <button
                key={i}
                type="button"
                className={cls}
                style={at(p)}
                onClick={() => tap(i)}
                disabled={isReview}
                aria-label={`Punto ${i + 1}${pickIdx >= 0 ? `, tu toque ${pickIdx + 1}` : ""}${
                  isReview && truthIdx >= 0 ? `, rojo número ${truthIdx + 1}` : ""
                }`}
              >
                {main}
                {small && <small>{small}</small>}
              </button>
            );
          })}
        </Field>
        {!isReview && (
          <div className="ax-memoria-recallbar">
            <span className="ax-memoria-count">
              {picks.length} / {recallN}
            </span>
            <button
              type="button"
              className="cx-btn ax-memoria-undo"
              onClick={undo}
              disabled={picks.length === 0}
            >
              ← Deshacer
            </button>
            <NextButton onClick={submitRecall}>Confirmar →</NextButton>
          </div>
        )}
        {isReview && review && (
          <FeedbackBox
            ok={review.orderHits === review.n}
            title={`En orden ${review.orderHits}/${review.n} · Posiciones ${review.locationHits}/${review.n}`}
            onNext={nextMission}
            nextLabel={
              isLast ? (isTutorial ? "Terminar" : "Ver resultados") : "Siguiente misión (Enter)"
            }
          >
            <p className="ax-memoria-legend">
              <i className="is-ok" /> en su turno · <i className="is-order" /> otro turno (½ punto)
              · <i className="is-wrong" /> punto blanco · <i className="is-missed" /> no tocado
            </p>
          </FeedbackBox>
        )}
      </>
    );
  }

  return (
    <AonFrame
      title="Memoria y simetría"
      mode={mode}
      badge={`Misión ${mIdx + 1}${isExam ? "" : ` de ${missions.length}`} · ${PHASE_LABEL[phase]}`}
      remainingSec={isExam ? remaining : null}
      totalSec={isExam ? props.examSec : null}
      tag={tag}
      hint={hint}
      onQuit={onQuit}
    >
      <div className={`ax-memoria is-${phase}`}>
        <PhaseSteps phase={phase} step={sIdx} total={N} recallN={recallN} />
        <div className="ax-memoria-timerrow" aria-live="off">
          {showTimer ? (
            <Countdown
              key={`${mIdx}-${sIdx}-${phase}`}
              ms={timerMs}
              paused={phase === "task" && mark !== null}
            />
          ) : (
            <div className="ax-memoria-timer is-blank" aria-hidden="true" />
          )}
        </div>
        <div
          key={`${mIdx}-${phase === "review" ? "recall" : phase === "lead" ? "memorize" : phase}-${phase === "task" || phase === "lead" || phase === "memorize" ? sIdx : ""}`}
          className="ax-memoria-stage"
        >
          {body}
        </div>
      </div>
    </AonFrame>
  );
}
