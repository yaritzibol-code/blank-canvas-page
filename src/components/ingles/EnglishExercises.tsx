/**
 * Módulo INGLÉS · sección EXERCISES.
 *
 * Cinco ejercicios (ATC Listening, Sentence Completion, Definitions, Word
 * Grouping y Spelling) con Practice y Exam, más un Full Mock Test que los
 * integra. Los textos visibles para el usuario están en inglés.
 *
 * Practice y Exam se guardan y se muestran por separado. Un examen en curso
 * se recupera tras recargar la página con el tiempo y las reproducciones que
 * ya llevaba; si el tiempo se agotó mientras tanto, se cierra y se reporta.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import {
  getEnglishSessions,
  loadEnglishExam,
  saveEnglishSession,
  storeEnglishExam,
  useSessionUser,
  useStore,
  type EnglishAnswerRecord,
  type EnglishExamState,
  type EnglishSessionRecord,
} from "@/lib/store";
import {
  ENGLISH_EXERCISES,
  ENGLISH_EXERCISE_MAP,
  ENGLISH_LEVELS,
  ENGLISH_MOCK,
  type EnglishExerciseDef,
} from "@/modules/english/config";
import { examPlan, mockPlan, practicePlan, type PlanItem } from "@/modules/english/session";
import type { EnglishExerciseId, EnglishMode } from "@/modules/english/types";
import { newSeed } from "@/modules/compass/rng";
import { CButton, CCard, Eyebrow } from "@/components/aon/kit";
import { gameAudio } from "@/lib/game-audio";
import { HeroLoop } from "@/components/aon/HeroLoop";
import { SoundControl } from "@/components/aon/SoundControl";
import { ENGLISH_COVER_ART } from "@/components/aon/art";
import { EnglishRun } from "./EnglishRun";
import { EnglishReport, englishSessionName } from "./EnglishReport";
import "@/components/compass/compass-game.css";
import "@/components/aon/aon.css";
import "./english.css";

type SessionId = EnglishExerciseId | "mock";

type Fase =
  | { t: "hub" }
  | { t: "brief"; id: SessionId; mode: EnglishMode }
  | {
      t: "run";
      id: SessionId;
      mode: EnglishMode;
      level: number;
      plan: PlanItem[];
      resume?: EnglishExamState | null;
      key: number;
    }
  | { t: "report"; record: EnglishSessionRecord; fresh?: boolean };

export function EnglishExercises({ onBusyChange }: { onBusyChange?: (busy: boolean) => void }) {
  const user = useSessionUser();
  const sessions = useStore(() => (user ? getEnglishSessions(user.id) : []));
  const [fase, setFase] = useState<Fase>({ t: "hub" });
  const [level, setLevel] = useState(1);

  // Recupera un examen en curso (recarga de página). Sólo una vez por montaje.
  const restored = useRef(false);
  useEffect(() => {
    if (!user || restored.current) return;
    restored.current = true;
    const saved = loadEnglishExam(user.id);
    if (!saved) return;
    const elapsed = saved.startedAt === null ? 0 : (Date.now() - saved.startedAt) / 1000;
    if (saved.startedAt !== null && elapsed >= saved.totalSec) {
      // El tiempo se agotó mientras la página estaba cerrada: se cierra el examen.
      storeEnglishExam(null);
      const record = finishSession(
        user.id,
        saved.exerciseId,
        "exam",
        0,
        saved.plan,
        saved.answers,
        saved.totalSec,
      );
      setFase({ t: "report", record });
      return;
    }
    setFase({
      t: "run",
      id: saved.exerciseId,
      mode: "exam",
      level: 0,
      plan: saved.plan,
      resume: saved,
      key: Date.now(),
    });
  }, [user]);

  useEffect(() => {
    onBusyChange?.(fase.t === "run" && fase.mode === "exam");
  }, [fase, onBusyChange]);

  // Música por pantalla (la radio de ATC la atenúa automáticamente).
  const runMode = fase.t === "run" ? fase.mode : null;
  useEffect(() => {
    gameAudio.music(runMode === "exam" ? "exam" : runMode === "practice" ? "practice" : "hub");
  }, [runMode]);
  useEffect(() => () => gameAudio.music(null), []);

  useEffect(() => {
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }, [fase.t]);

  if (!user) return null;

  const lastSeen = (id: SessionId, lvl: number) => {
    const prev = sessions.find(
      (s) => s.exerciseId === id && s.mode === "practice" && s.level === lvl,
    );
    return new Set(prev?.answers.map((a) => a.itemId) ?? []);
  };

  const start = (id: SessionId, mode: EnglishMode, lvl: number) => {
    const seed = newSeed();
    const avoid = id === "mock" ? new Set<string>() : lastSeen(id, lvl);
    const plan =
      id === "mock"
        ? mockPlan(seed)
        : mode === "exam"
          ? examPlan(id, seed)
          : practicePlan(id, lvl, seed, avoid);
    setFase({ t: "run", id, mode, level: lvl, plan, key: Date.now() });
  };

  if (fase.t === "run") {
    const totalSec =
      fase.mode === "exam"
        ? fase.id === "mock"
          ? ENGLISH_MOCK.totalSec
          : ENGLISH_EXERCISE_MAP[fase.id].examSec
        : null;
    return (
      <EnglishRun
        key={fase.key}
        userId={user.id}
        title={englishSessionName(fase.id)}
        sessionId={fase.id}
        mode={fase.mode}
        plan={fase.plan}
        totalSec={totalSec}
        resume={fase.resume}
        onQuit={() => setFase({ t: "brief", id: fase.id, mode: fase.mode })}
        onFinish={(answers, dur) => {
          const record = finishSession(
            user.id,
            fase.id,
            fase.mode,
            fase.level,
            fase.plan,
            answers,
            dur,
          );
          if (fase.mode === "exam") gameAudio.play("exam_end");
          setFase({ t: "report", record, fresh: true });
        }}
      />
    );
  }

  if (fase.t === "report") {
    const r = fase.record;
    return (
      <div className="en-wrap">
        <EnglishReport
          record={r}
          fresh={fase.fresh}
          history={sessions.filter((s) => s.exerciseId === r.exerciseId && s.mode === r.mode)}
          onHub={() => setFase({ t: "hub" })}
          onRepeat={() => start(r.exerciseId, r.mode, r.level || 1)}
        />
      </div>
    );
  }

  if (fase.t === "brief") {
    return (
      <div className="en-wrap">
        <Brief
          id={fase.id}
          mode={fase.mode}
          level={level}
          setLevel={setLevel}
          onBack={() => setFase({ t: "hub" })}
          onStart={() => start(fase.id, fase.mode, level)}
        />
      </div>
    );
  }

  return (
    <Hub
      sessions={sessions}
      onOpen={(id, mode) => {
        const prev = sessions.find((s) => s.exerciseId === id && s.mode === "practice");
        setLevel(prev?.level || 1);
        setFase({ t: "brief", id, mode });
      }}
      onReport={(record) => setFase({ t: "report", record })}
    />
  );
}

function finishSession(
  userId: string,
  id: SessionId,
  mode: EnglishMode,
  level: number,
  plan: PlanItem[],
  answers: EnglishAnswerRecord[],
  durationSec: number,
) {
  // Completa los no alcanzados como sin responder (examen cerrado por tiempo).
  const filled = [
    ...answers,
    ...plan.slice(answers.length).map((p) => ({
      itemId: p.itemId,
      level: p.level,
      exerciseId: p.exerciseId,
      choice: null,
      correct: false,
      timeSec: 0,
      plays: p.exerciseId === "atc" ? 0 : undefined,
    })),
  ];
  return saveEnglishSession({
    userId,
    exerciseId: id,
    mode,
    level,
    durationSec,
    answers: filled,
    planned: plan.length,
  });
}

/* ── Hub ─────────────────────────────────────────────────────────────── */

function Hub({
  sessions,
  onOpen,
  onReport,
}: {
  sessions: EnglishSessionRecord[];
  onOpen: (id: SessionId, mode: EnglishMode) => void;
  onReport: (r: EnglishSessionRecord) => void;
}) {
  const [histMode, setHistMode] = useState<EnglishMode>("exam");
  const hist = useMemo(
    () => sessions.filter((s) => s.mode === histMode).slice(0, 10),
    [sessions, histMode],
  );
  return (
    <div className="en-wrap is-hub">
      <HeroLoop src="/media/loop-ingles.mp4" poster="/media/loop-ingles.webp" className="is-banner">
        <div className="ax-hero-tools">
          <SoundControl labels="en" />
        </div>
        <span className="ax-hero-kicker">English · B1 → C1</span>
        <h2>English exercises</h2>
        <p>
          Five exercises with aviation vocabulary and real controller voices. Train freely in{" "}
          <strong>Practice</strong> (10 questions, any level, instant feedback) or measure yourself
          in a timed <strong>Exam</strong> that moves from Level 1 to Level 5.
        </p>
      </HeroLoop>
      <div className="ax-grid">
        {ENGLISH_EXERCISES.map((def) => (
          <ExerciseCard key={def.id} def={def} sessions={sessions} onOpen={onOpen} />
        ))}
        <article className="cx-mcard ax-card en-mock">
          <div className="cx-mcard-cover">
            <img
              className="cx-cover"
              src={ENGLISH_COVER_ART.mock}
              alt=""
              loading="lazy"
              decoding="async"
            />
            <span className="cx-mcard-icon">
              <Icon n="timer" size={17} />
            </span>
          </div>
          <div className="cx-mcard-body">
            <span className="cx-mcard-apt">
              All five exercises · ~{Math.round(ENGLISH_MOCK.totalSec / 60)} min
            </span>
            <h3 className="cx-mcard-title">Full Mock Test</h3>
            <p className="cx-mcard-desc">
              ATC Listening, Sentence Completion, Definitions, Word Grouping and Spelling in one
              timed session, each one from Level 1 to Level 5. No feedback until the final report.
            </p>
            <div className="cx-mcard-chips">
              <span className="cx-chip-mini">
                {sessions.filter((s) => s.exerciseId === "mock").length} attempts
              </span>
            </div>
          </div>
          <div className="cx-mcard-actions">
            <button type="button" className="cx-btn is-gold" onClick={() => onOpen("mock", "exam")}>
              Start mock test
            </button>
          </div>
        </article>
      </div>

      <section className="cx-screen" style={{ marginTop: 22, padding: "18px 20px" }}>
        <span className="cx-eyebrow">Levels · CEFR reference</span>
        <div className="en-levels">
          {ENGLISH_LEVELS.map((l) => (
            <div key={l.n}>
              <strong>
                Level {l.n} <em>{l.cefr}</em>
              </strong>
              <small>{l.summary}</small>
            </div>
          ))}
        </div>
        <p className="ax-muted" style={{ margin: "10px 0 0" }}>
          FlightPath design bands referenced to the CEFR. They are not an official CEFR or ICAO
          certification.
        </p>
      </section>

      {sessions.length > 0 && (
        <section className="cx-screen" style={{ marginTop: 16, padding: "18px 20px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
              marginBottom: 6,
            }}
          >
            <span className="cx-eyebrow">Attempt history</span>
            <div className="ax-seg" role="group" aria-label="History mode">
              <button
                type="button"
                aria-pressed={histMode === "exam"}
                onClick={() => setHistMode("exam")}
              >
                Exam
              </button>
              <button
                type="button"
                aria-pressed={histMode === "practice"}
                onClick={() => setHistMode("practice")}
              >
                Practice
              </button>
            </div>
          </div>
          {hist.length === 0 ? (
            <p className="ax-muted">No {histMode} attempts yet.</p>
          ) : (
            <div className="ax-history">
              {hist.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="ax-history-row en-row"
                  onClick={() => onReport(s)}
                >
                  <span className="ax-muted" style={{ width: 60 }}>
                    {new Date(s.date).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                  <strong style={{ flex: "1 1 140px" }}>{englishSessionName(s.exerciseId)}</strong>
                  {s.mode === "practice" && <span className="cx-chip-mini">Level {s.level}</span>}
                  <span className="cx-chip-mini">{s.accuracy}% accuracy</span>
                  {s.playsUsed !== undefined && (
                    <span className="cx-chip-mini">{s.playsUsed} plays</span>
                  )}
                  <span className="ax-score">{s.score}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function ExerciseCard({
  def,
  sessions,
  onOpen,
}: {
  def: EnglishExerciseDef;
  sessions: EnglishSessionRecord[];
  onOpen: (id: SessionId, mode: EnglishMode) => void;
}) {
  const mine = sessions.filter((s) => s.exerciseId === def.id);
  const lastExam = mine.find((s) => s.mode === "exam");
  const examItems = def.examPerLevel.reduce((a, b) => a + b, 0);
  return (
    <article className="cx-mcard ax-card">
      <div className="cx-mcard-cover">
        <img
          className="cx-cover"
          src={ENGLISH_COVER_ART[def.id]}
          alt=""
          loading="lazy"
          decoding="async"
        />
        <span className="cx-mcard-icon">
          <Icon n={def.icon} size={17} />
        </span>
        {lastExam && (
          <span className="cx-mcard-score" title="Last exam score">
            {lastExam.score}
          </span>
        )}
      </div>
      <div className="cx-mcard-body">
        <h3 className="cx-mcard-title">{def.name}</h3>
        <div className="cx-mcard-apt">{def.skill}</div>
        <p className="cx-mcard-desc">{def.description}</p>
        <div className="cx-mcard-chips">
          <span className="cx-chip-mini">
            {mine.length} {mine.length === 1 ? "session" : "sessions"}
          </span>
          <span className="cx-chip-mini">5 levels · B1–C1</span>
        </div>
      </div>
      <div className="cx-mcard-actions">
        <button type="button" className="cx-btn is-gold" onClick={() => onOpen(def.id, "practice")}>
          Practice <small>{def.practiceItems} Q</small>
        </button>
        <button type="button" className="cx-btn" onClick={() => onOpen(def.id, "exam")}>
          Exam{" "}
          <small>
            {Math.round(def.examSec / 60)}′ · {examItems} Q
          </small>
        </button>
      </div>
    </article>
  );
}

/* ── Briefing ────────────────────────────────────────────────────────── */

function Brief({
  id,
  mode,
  level,
  setLevel,
  onBack,
  onStart,
}: {
  id: SessionId;
  mode: EnglishMode;
  level: number;
  setLevel: (n: number) => void;
  onBack: () => void;
  onStart: () => void;
}) {
  const def = id === "mock" ? null : ENGLISH_EXERCISE_MAP[id];
  const practice = mode === "practice";
  const totalSec = id === "mock" ? ENGLISH_MOCK.totalSec : (def?.examSec ?? 300);
  return (
    <>
      <button type="button" className="ax-back" onClick={onBack}>
        <Icon n="chevL" size={14} /> Back to exercises
      </button>
      <CCard style={{ padding: "clamp(20px, 3vw, 30px)" }}>
        <Eyebrow>
          Briefing · {englishSessionName(id)} · {practice ? "Practice" : "Exam"}
        </Eyebrow>
        <h2 className="ax-tut-title">{def ? def.skill : "Five exercises, one session"}</h2>
        <p className="ax-tut-text">
          {def
            ? def.description
            : "ATC Listening, Sentence Completion, Definitions, Word Grouping and Spelling, each from Level 1 to Level 5."}
        </p>

        <div className="ax-info-grid">
          <div className="ax-info">
            <small>How it works</small>
            <ul>
              {id === "atc" || id === "mock" ? (
                <>
                  <li>ATC: listen first — the options stay hidden. Use the play counter wisely.</li>
                  <li>Press CONTINUE to see four similar transmissions; pick the one you heard.</li>
                  <li>Once the options appear, the audio is gone and you can’t go back.</li>
                </>
              ) : (
                <li>{def?.instruction} Four options, only one is correct.</li>
              )}
              <li>Click an option or press A–D, then confirm with Enter.</li>
            </ul>
          </div>
          <div className="ax-info">
            <small>{practice ? "Practice mode" : "Exam mode"}</small>
            <ul>
              {practice ? (
                <>
                  <li>
                    {def?.practiceItems ?? 10} questions at the level you choose. No strict time
                    limit.
                  </li>
                  <li>After each answer you’ll see if it was right and why.</li>
                  <li>Practice results are stored separately from your exams.</li>
                </>
              ) : (
                <>
                  <li>
                    {Math.round(totalSec / 60)} minutes. Questions go from Level 1 to Level 5 (fixed
                    order).
                  </li>
                  <li>No feedback during the exam and no going back to previous questions.</li>
                  {(id === "atc" || id === "mock") && (
                    <li>
                      The timer starts with the first audio and keeps running while you listen.
                    </li>
                  )}
                  <li>Reloading the page does not reset the timer or your audio plays.</li>
                </>
              )}
            </ul>
          </div>
        </div>

        {practice && def && (
          <div style={{ marginBottom: 20 }}>
            <Eyebrow>Difficulty level</Eyebrow>
            <div className="cx-levels" role="radiogroup" aria-label="Difficulty level">
              {ENGLISH_LEVELS.map((l) => (
                <button
                  key={l.n}
                  type="button"
                  role="radio"
                  aria-checked={l.n === level}
                  className={`cx-key${l.n === level ? " is-on" : ""}`}
                  onClick={() => setLevel(l.n)}
                  title={`Level ${l.n} · ${l.cefr}`}
                >
                  {l.n}
                </button>
              ))}
            </div>
            <div className="ax-level-note">
              <strong>
                Level {level} · {ENGLISH_LEVELS[level - 1].cefr}:
              </strong>{" "}
              {def.levelNotes[level - 1]}
            </div>
          </div>
        )}

        <div className="ax-brief-actions">
          <span className="ax-spacer" />
          <CButton variant="ghost" onClick={onBack}>
            Cancel
          </CButton>
          <CButton onClick={onStart}>{practice ? "Start practice" : "START exam"}</CButton>
        </div>
      </CCard>
    </>
  );
}
