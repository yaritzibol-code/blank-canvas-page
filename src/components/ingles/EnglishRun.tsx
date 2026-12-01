/**
 * Runner de la sección EXERCISES (Practice, Exam y Full Mock Test).
 *
 * Practice: sin límite estricto de tiempo; tras cada respuesta muestra si fue
 * correcta, la respuesta correcta y la explicación.
 * Exam: cronómetro visible, sin retroalimentación y sin regreso a preguntas
 * anteriores. El estado se persiste en cada paso para que recargar la página
 * no reinicie el tiempo ni las reproducciones de ATC Listening.
 *
 * ATC Listening respeta la mecánica de dos pasos: (1) audio con contador de
 * reproducciones y CONTINUE, sin opciones visibles; (2) cuatro opciones, ya sin
 * audio y sin poder regresar. En Exam el tiempo corre durante el audio y
 * comienza con la primera reproducción.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ATC_PLAYS,
  ATC_RATE,
  ENGLISH_EXERCISE_MAP,
  ENGLISH_LEVELS,
} from "@/modules/english/config";
import { resolveItem, type PlanItem } from "@/modules/english/session";
import type { EnglishExerciseId, EnglishMode } from "@/modules/english/types";
import { storeEnglishExam, type EnglishAnswerRecord, type EnglishExamState } from "@/lib/store";
import "@/components/compass/compass-game.css";
import "@/components/aon/aon.css";
import "./english.css";
import { ENGLISH_STAGE_ART, ENGLISH_VHF_ART } from "@/components/aon/art";
import { gameAudio, type RadioHandle } from "@/lib/game-audio";
import { SoundControl } from "@/components/aon/SoundControl";

const LETTERS = ["A", "B", "C", "D"];

function fmtClock(sec: number) {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function EnglishRun({
  userId,
  title,
  sessionId,
  mode,
  plan,
  totalSec,
  resume,
  onFinish,
  onQuit,
}: {
  userId: string;
  title: string;
  /** Ejercicio o "mock" (para persistir el examen en curso). */
  sessionId: EnglishExerciseId | "mock";
  mode: EnglishMode;
  plan: PlanItem[];
  /** Exam: duración total (s). Practice: null. */
  totalSec: number | null;
  /** Examen recuperado tras recargar la página. */
  resume?: EnglishExamState | null;
  onFinish: (answers: EnglishAnswerRecord[], durationSec: number) => void;
  onQuit: () => void;
}) {
  const exam = mode === "exam";
  const [index, setIndex] = useState(resume?.index ?? 0);
  const [answers, setAnswers] = useState<EnglishAnswerRecord[]>(resume?.answers ?? []);
  const [plays, setPlays] = useState(resume?.plays ?? 0);
  const [atcStage, setAtcStage] = useState<"audio" | "options">(resume?.atcStage ?? "audio");
  const [startedAt, setStartedAt] = useState<number | null>(resume?.startedAt ?? null);
  const [itemShownAt, setItemShownAt] = useState<number | null>(resume?.itemShownAt ?? null);
  const [selected, setSelected] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [confirmQuit, setConfirmQuit] = useState(false);
  const mountedAt = useRef(Date.now());
  const finished = useRef(false);

  const planItem = plan[index];
  const item = useMemo(() => (planItem ? resolveItem(planItem) : null), [planItem]);
  const isAtc = item?.exerciseId === "atc";
  const level = item?.level ?? 1;
  const maxPlays = ATC_PLAYS[mode][level - 1];

  // Arranque del reloj: en ATC con la primera reproducción; en el resto al montar.
  useEffect(() => {
    if (startedAt === null && !isAtc) setStartedAt(Date.now());
  }, [startedAt, isAtc]);
  useEffect(() => {
    if (itemShownAt === null && (!isAtc || atcStage === "options" || plays > 0))
      setItemShownAt(Date.now());
  }, [itemShownAt, isAtc, atcStage, plays]);

  // Persistencia del examen en curso.
  useEffect(() => {
    if (!exam || finished.current) return;
    storeEnglishExam({
      userId,
      exerciseId: sessionId,
      plan,
      index,
      startedAt,
      totalSec: totalSec ?? 0,
      answers,
      plays,
      atcStage,
      itemShownAt,
    });
  }, [
    exam,
    userId,
    sessionId,
    plan,
    index,
    startedAt,
    totalSec,
    answers,
    plays,
    atcStage,
    itemShownAt,
  ]);

  const remaining =
    exam && totalSec !== null
      ? startedAt === null
        ? totalSec
        : totalSec - (now - startedAt) / 1000
      : null;

  const finish = useCallback(
    (final: EnglishAnswerRecord[]) => {
      if (finished.current) return;
      finished.current = true;
      window.speechSynthesis?.cancel();
      if (exam) storeEnglishExam(null);
      const dur =
        exam && startedAt !== null && totalSec !== null
          ? Math.min(totalSec, (Date.now() - startedAt) / 1000)
          : (Date.now() - (startedAt ?? mountedAt.current)) / 1000;
      // Los reactivos no alcanzados se registran como sin responder.
      const rest = plan.slice(final.length).map((p) => ({
        itemId: p.itemId,
        level: p.level,
        exerciseId: p.exerciseId,
        choice: null,
        correct: false,
        timeSec: 0,
        plays: p.exerciseId === "atc" ? 0 : undefined,
      }));
      onFinish([...final, ...rest], dur);
    },
    [exam, onFinish, plan, startedAt, totalSec],
  );

  useEffect(() => {
    if (!exam) return;
    const iv = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(iv);
  }, [exam]);
  useEffect(() => {
    if (remaining !== null && remaining <= 0) finish(answers);
  }, [remaining, answers, finish]);

  const confirm = () => {
    if (!item || selected === null || (exam && revealed)) return;
    if (!exam) {
      if (!revealed) {
        // Practice: se revela con sonido de acierto o error.
        gameAudio.play(selected === item.answer ? "correct" : "wrong");
        setRevealed(true);
        return;
      }
    } else {
      // Exam: confirmación neutra, nunca revela si fue correcta.
      gameAudio.play("ui_confirm", { volume: 0.7 });
    }
    advance(selected);
  };

  const advance = (choice: number | null) => {
    if (!item || !planItem) return;
    const rec: EnglishAnswerRecord = {
      itemId: planItem.itemId,
      level: planItem.level,
      exerciseId: planItem.exerciseId,
      choice,
      correct: choice !== null && choice === item.answer,
      timeSec: Math.round(((Date.now() - (itemShownAt ?? Date.now())) / 1000) * 10) / 10,
      plays: isAtc ? plays : undefined,
    };
    const next = [...answers, rec];
    setAnswers(next);
    window.speechSynthesis?.cancel();
    if (index + 1 >= plan.length) {
      finish(next);
      return;
    }
    gameAudio.play("page_turn", { volume: 0.5 });
    setIndex(index + 1);
    setSelected(null);
    setRevealed(false);
    setPlays(0);
    setAtcStage("audio");
    setItemShownAt(null);
  };

  // Teclado: A-D / 1-4 eligen, Enter confirma.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!item || (isAtc && atcStage === "audio") || confirmQuit) return;
      const k = e.key.toUpperCase();
      const n = LETTERS.indexOf(k) >= 0 ? LETTERS.indexOf(k) : ["1", "2", "3", "4"].indexOf(k);
      if (n >= 0 && !revealed) {
        e.preventDefault();
        gameAudio.play("ui_select");
        setSelected(n);
      } else if (e.key === "Enter" && selected !== null) {
        e.preventDefault();
        confirm();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!item) return null;
  const def = ENGLISH_EXERCISE_MAP[item.exerciseId];
  const ok = revealed && selected === item.answer;

  return (
    <section
      className="cx-stage ax-stage ex-stage"
      data-mode={mode}
      data-art=""
      style={{ "--cx-art": `url("${ENGLISH_STAGE_ART}")` } as React.CSSProperties}
    >
      <div className="cx-corners" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <header className="ax-topbar">
        <div className="ax-topbar-left">
          <button
            type="button"
            className="ax-exit"
            onClick={() => (exam ? setConfirmQuit(true) : onQuit())}
          >
            ← Exit
          </button>
          <span className="ax-title">
            English · <strong>{title}</strong>
            <i className="ax-live" aria-hidden="true" />
          </span>
        </div>
        <span className="ax-badge">
          Question {index + 1} / {plan.length}
        </span>
        <div className="ax-topbar-right">
          {remaining !== null ? (
            <span
              className={`ax-clock${remaining <= 30 ? " is-low" : ""}`}
              aria-label="Time remaining"
            >
              {fmtClock(remaining)}
            </span>
          ) : (
            <span className="ax-mode-chip">Practice</span>
          )}
          <SoundControl labels="en" />
        </div>
      </header>
      <div className="ax-progress" aria-hidden="true">
        <i style={{ width: `${(index / plan.length) * 100}%` }} />
      </div>

      <div className="ax-screen">
        <i className="ax-bracket is-tl" aria-hidden="true" />
        <i className="ax-bracket is-tr" aria-hidden="true" />
        <i className="ax-bracket is-bl" aria-hidden="true" />
        <i className="ax-bracket is-br" aria-hidden="true" />
        <span className="ax-tag">
          {exam ? "Exam" : "Practice"} · {def.name} · Level {level} (
          {ENGLISH_LEVELS[level - 1].cefr})
        </span>

        {isAtc && atcStage === "audio" ? (
          <AtcAudio
            key={item.key}
            speech={item.atc?.speech ?? ""}
            transcript={item.atc?.transcript ?? ""}
            audio={item.atc?.audio}
            degrade={item.atc?.degrade}
            degradeSeed={item.atc?.degradeSeed}
            rate={ATC_RATE[level - 1]}
            plays={plays}
            maxPlays={maxPlays}
            onPlay={() => {
              setPlays((p) => p + 1);
              if (startedAt === null) setStartedAt(Date.now());
            }}
            onContinue={() => setAtcStage("options")}
          />
        ) : (
          <>
            <p className="en-prompt">{item.prompt}</p>
            {item.stem && <Stem text={item.stem} exerciseId={item.exerciseId} />}
            <div className="ax-options" role="radiogroup" aria-label="Answer options">
              {item.options.map((o, i) => {
                const state = revealed
                  ? i === item.answer
                    ? " is-correct"
                    : i === selected
                      ? " is-wrong"
                      : ""
                  : i === selected
                    ? " is-selected"
                    : "";
                return (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={i === selected}
                    className={`ax-option${state}${isAtc ? " is-long" : ""}`}
                    onClick={() => {
                      if (revealed) return;
                      gameAudio.play("ui_select");
                      setSelected(i);
                    }}
                    disabled={revealed}
                  >
                    <span className="ax-option-letter">{LETTERS[i]}</span>
                    <span className="ax-option-text">{o}</span>
                  </button>
                );
              })}
            </div>

            {revealed && (
              <div className={`cx-feedback ${ok ? "is-ok" : "is-bad"}`} role="status">
                <div className={`ax-feedback-title ${ok ? "is-ok" : "is-bad"}`}>
                  {ok ? "Correct" : `Incorrect — the answer is ${LETTERS[item.answer]}`}
                </div>
                <div className="ax-feedback-body">
                  {item.explanation}
                  {item.example && (
                    <div style={{ marginTop: 6 }}>
                      <em>Example:</em> {item.example}
                    </div>
                  )}
                  {item.atc && (
                    <div style={{ marginTop: 6 }}>
                      <em>Transcript:</em> “{item.atc.transcript}”
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="ax-actions">
              {exam && (
                <span className="ax-muted" style={{ marginRight: "auto", alignSelf: "center" }}>
                  You can’t go back to previous questions.
                </span>
              )}
              <button
                type="button"
                className="ax-next-btn"
                onClick={confirm}
                disabled={selected === null}
              >
                {!exam && !revealed
                  ? "Check answer"
                  : index + 1 >= plan.length
                    ? "Finish →"
                    : "Next →"}
              </button>
            </div>
          </>
        )}
      </div>
      <p className="cx-hint">
        {isAtc && atcStage === "audio"
          ? "Listen to the full transmission, then press CONTINUE. The options appear only after the audio."
          : "Click an option or press A–D · Enter to confirm"}
      </p>

      {confirmQuit && (
        <div className="cx-overlay" role="dialog" aria-label="Leave exam">
          <div className="ax-confirm">
            <strong>Leave the exam?</strong>
            <p>The exam can’t be paused. If you leave now, this attempt won’t be saved.</p>
            <div>
              <button type="button" className="cx-btn" onClick={() => setConfirmQuit(false)}>
                Keep going
              </button>
              <button
                type="button"
                className="cx-btn is-gold"
                onClick={() => {
                  finished.current = true;
                  window.speechSynthesis?.cancel();
                  storeEnglishExam(null);
                  onQuit();
                }}
              >
                Leave without saving
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/** Enunciado: en Sentence Completion resalta el hueco. */
function Stem({ text, exerciseId }: { text: string; exerciseId: EnglishExerciseId }) {
  if (exerciseId === "completion" && text.includes("_____")) {
    const [a, b] = text.split("_____");
    return (
      <p className="ax-question">
        {a}
        <span className="en-blank" aria-label="blank">
          _____
        </span>
        {b}
      </p>
    );
  }
  return <p className={`ax-question${exerciseId === "grouping" ? " en-group" : ""}`}>{text}</p>;
}

/* ── ATC: paso 1, audio ──────────────────────────────────────────────── */

function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  return (
    voices.find(
      (v) => /en[-_]US/i.test(v.lang) && /Google|Microsoft|Samantha|Alex/i.test(v.name),
    ) ??
    voices.find((v) => /en[-_](US|GB)/i.test(v.lang)) ??
    voices.find((v) => /^en/i.test(v.lang)) ??
    null
  );
}

function AtcAudio({
  speech,
  transcript,
  audio,
  degrade = 0,
  degradeSeed,
  rate,
  plays,
  maxPlays,
  onPlay,
  onContinue,
}: {
  speech: string;
  transcript: string;
  /** Grabación con voz real (si existe); si falla, se usa la voz sintética. */
  audio?: string;
  /** Estática y cortes breves (0-1) para grabaciones de IA desde nivel 3. */
  degrade?: number;
  /** Semilla de esa degradación: cada repetición suena igual. */
  degradeSeed?: number;
  rate: number;
  plays: number;
  maxPlays: number;
  onPlay: () => void;
  onContinue: () => void;
}) {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const [speaking, setSpeaking] = useState(false);
  const [heardOnce, setHeardOnce] = useState(plays > 0);
  const [reading, setReading] = useState(false);
  const left = Math.max(0, maxPlays - plays);
  const radio = useRef<RadioHandle | null>(null);
  const bars = useRef<HTMLDivElement>(null);
  const freq = useMemo(() => {
    const m = transcript.match(/on (\d{3}\.\d{1,3})/);
    return m ? m[1].padEnd(7, "0") : "121.500";
  }, [transcript]);

  useEffect(
    () => () => {
      radio.current?.stop();
      window.speechSynthesis?.cancel();
    },
    [],
  );

  // Ondas del LCD: nivel real de la voz (grabación) o animación (voz sintética).
  useEffect(() => {
    if (!speaking) return;
    let raf = 0;
    let t = 0;
    const tick = () => {
      t += 1;
      const lvl = audio && !reading ? gameAudio.radioLevel() : 0.35 + 0.3 * Math.sin(t / 5);
      const el = bars.current;
      if (el) {
        const kids = el.children;
        for (let i = 0; i < kids.length; i++) {
          const k = kids[i] as HTMLElement;
          const shape = 0.35 + 0.65 * Math.abs(Math.sin(i * 0.9 + t * 0.21));
          k.style.transform = `scaleY(${Math.max(0.06, Math.min(1, lvl * shape * 1.4))})`;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [speaking, audio, reading]);

  const finished = () => {
    setSpeaking(false);
    setHeardOnce(true);
  };

  const speakSynthetic = () => {
    if (!supported) {
      // Sin voz: modo lectura breve que también consume la reproducción.
      setReading(true);
      setSpeaking(true);
      const ms = Math.max(3500, (transcript.split(" ").length * 420) / rate);
      window.setTimeout(() => {
        setReading(false);
        finished();
      }, ms);
      return;
    }
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(speech);
    const v = pickVoice();
    if (v) u.voice = v;
    u.lang = v?.lang ?? "en-US";
    u.rate = rate;
    u.pitch = 0.95;
    u.onend = finished;
    u.onerror = finished;
    setSpeaking(true);
    synth.speak(u);
  };

  const play = () => {
    if (speaking || left <= 0) return;
    onPlay();
    if (!audio) {
      speakSynthetic();
      return;
    }
    setSpeaking(true);
    radio.current = gameAudio.playRadio(audio, {
      // Las grabaciones ya tienen ritmo natural: se ajusta poco por nivel.
      rate: 0.92 + (rate - 0.86) * 0.6,
      degrade,
      seed: degradeSeed,
      onEnd: finished,
      onError: () => speakSynthetic(),
    });
  };

  return (
    <div className="en-audio">
      <p className="en-prompt">Step 1 of 2 · Listen to the transmission</p>
      <div
        className={`en-vhf${speaking ? " is-on" : ""}`}
        style={{ backgroundImage: `url("${ENGLISH_VHF_ART}")` }}
      >
        <div className="en-vhf-lcd" aria-hidden="true">
          <div className="en-vhf-top">
            <span>COM 1</span>
            <span className={speaking ? "is-rx" : ""}>{speaking ? "RX" : "STBY"}</span>
          </div>
          <div className="en-vhf-freq">{freq}</div>
          <div className="en-vhf-bars" ref={bars}>
            {Array.from({ length: 32 }, (_, i) => (
              <i key={i} />
            ))}
          </div>
        </div>
      </div>
      <div className="en-vhf-controls">
        <button
          type="button"
          className="en-play"
          onClick={play}
          disabled={speaking || left <= 0}
          aria-label={speaking ? "Playing" : "Play transmission"}
        >
          {speaking ? "❚❚" : "▶"}
        </button>
        <div className="en-plays" aria-live="polite">
          <strong>{left}</strong>
          <small>
            {left === 1 ? "play" : "plays"} left of {maxPlays}
          </small>
        </div>
        <p className="ax-muted en-vhf-note">
          The answer options are hidden while you listen. Once you continue, the audio is no longer
          available.
        </p>
        <button
          type="button"
          className="ax-next-btn"
          onClick={() => {
            gameAudio.play("ui_confirm", { volume: 0.7 });
            onContinue();
          }}
          disabled={!heardOnce || speaking}
        >
          CONTINUE →
        </button>
      </div>
      {reading && (
        <p className="en-reading" role="status">
          Audio isn’t available in this browser — reading mode: “{transcript}”
        </p>
      )}
    </div>
  );
}
