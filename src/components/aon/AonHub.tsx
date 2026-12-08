/**
 * Pantalla principal de AON (columna derecha): catálogo de ejercicios en una
 * cuadrícula de tres columnas, historial separado por modalidad y aviso de
 * dispositivo. La columna izquierda (información y progreso) la pinta el
 * briefing del FlightDeck (ver ModuleBriefing).
 */
import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import {
  AON_EXERCISES,
  AON_EXERCISE_MAP,
  aonDurationLabel,
  type AonExerciseDef,
} from "@/modules/aon/config";
import { levelName } from "@/modules/aon/levels";
import type { AonExerciseId, AonMode } from "@/modules/aon/types";
import type { AonExerciseStats, AonSessionRecord } from "@/lib/store";
import { AonCover } from "./AonCover";
import { HeroLoop } from "./HeroLoop";
import { SoundControl } from "./SoundControl";
import { LockGlyph } from "@/components/shared/PlanLockNote";
import "@/components/compass/compass-game.css";
import "./aon.css";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}

export function AonHub({
  stats,
  sessions,
  onOpen,
  onReport,
  examLocked = false,
  onLocked,
}: {
  stats: Record<AonExerciseId, AonExerciseStats>;
  sessions: AonSessionRecord[];
  onOpen: (id: AonExerciseId, mode: AonMode) => void;
  onReport: (record: AonSessionRecord) => void;
  /** Plan Básica: el Examen lleva candado y abre el popup de Pro. */
  examLocked?: boolean;
  onLocked?: (id: AonExerciseId) => void;
}) {
  return (
    <div className="ax-hub">
      <HeroLoop src="/media/loop-aon.mp4" poster="/media/loop-aon.webp" className="is-banner">
        <div className="ax-hero-tools">
          <SoundControl />
        </div>
        <span className="ax-hero-kicker">AON · {AON_EXERCISES.length} ejercicios</span>
        <h2>Ejercicios de selección</h2>
        <p>
          Cada ejercicio se inicia de forma independiente: entrena en <strong>Práctica</strong> con
          el nivel que elijas y mide tu desempeño en <strong>Examen</strong> con tiempo y progresión
          fija.
        </p>
      </HeroLoop>
      <div className="ax-grid">
        {AON_EXERCISES.map((def) => (
          <ExerciseCard
            key={def.id}
            def={def}
            stats={stats[def.id]}
            onPractice={() => onOpen(def.id, "practice")}
            onExam={() => (examLocked ? onLocked?.(def.id) : onOpen(def.id, "exam"))}
            examLocked={examLocked}
          />
        ))}
      </div>

      <History sessions={sessions} onReport={onReport} />

      <div className="ax-device">
        <strong>Recomendación de dispositivo.</strong> Estos ejercicios requieren atención visual,
        coordinación y, en algunos casos, varios controles a la vez: realízalos desde una
        computadora de escritorio o laptop.
      </div>
      <div className="ax-device" style={{ marginTop: 10 }}>
        <strong>Entrenamiento independiente.</strong> AON es el nombre de la evaluación. Los nombres
        de los ejercicios son descriptivos de FlightPath para identificar cada actividad; no se
        afirma que sean los nombres oficiales ni que reproduzcan la prueba. FlightPath no está
        afiliada a AON ni a ninguna aerolínea, y los resultados son métricas de entrenamiento, no
        una calificación oficial.
      </div>
    </div>
  );
}

function ExerciseCard({
  def,
  stats,
  onPractice,
  onExam,
  examLocked,
}: {
  def: AonExerciseDef;
  stats: AonExerciseStats;
  onPractice: () => void;
  onExam: () => void;
  examLocked: boolean;
}) {
  const sessions = stats.practiceSessions + stats.examSessions;
  return (
    <article className="cx-mcard ax-card">
      <div className="cx-mcard-cover">
        <AonCover id={def.id} />
        <span className="cx-mcard-icon">
          <Icon n={def.icon} size={17} />
        </span>
        {stats.lastExam !== null && (
          <span className="cx-mcard-score" title="Último examen">
            {stats.lastExam}
          </span>
        )}
      </div>
      <div className="cx-mcard-body">
        <h3 className="cx-mcard-title">{def.name}</h3>
        <div className="cx-mcard-apt">{def.skill}</div>
        <p className="cx-mcard-desc">{def.description}</p>
        <div className="cx-mcard-chips">
          <span className="cx-chip-mini">
            {sessions} {sessions === 1 ? "sesión" : "sesiones"}
          </span>
          <span className="cx-chip-mini">
            Nivel sug. {stats.suggestedLevel} · {levelName(stats.suggestedLevel)}
          </span>
          {stats.bestExam !== null && (
            <span className="cx-chip-mini">Mejor examen {stats.bestExam}</span>
          )}
        </div>
      </div>
      <div className="cx-mcard-actions">
        <button type="button" className="cx-btn is-gold" onClick={onPractice}>
          Práctica <small>{aonDurationLabel(def, "practice")}</small>
        </button>
        <button
          type="button"
          className={`cx-btn${examLocked ? " is-locked" : ""}`}
          onClick={onExam}
          aria-label={examLocked ? `Examen de ${def.name} (Pro)` : undefined}
        >
          {examLocked && <LockGlyph />}
          Examen <small>{examLocked ? "Pro" : aonDurationLabel(def, "exam")}</small>
        </button>
      </div>
    </article>
  );
}

function History({
  sessions,
  onReport,
}: {
  sessions: AonSessionRecord[];
  onReport: (record: AonSessionRecord) => void;
}) {
  const [mode, setMode] = useState<AonMode>("exam");
  const rows = useMemo(
    () => sessions.filter((s) => s.mode === mode).slice(0, 12),
    [sessions, mode],
  );
  if (sessions.length === 0) return null;
  return (
    <section className="cx-screen" style={{ marginTop: 22, padding: "18px 20px" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 8,
        }}
      >
        <span className="cx-eyebrow">Historial de intentos</span>
        <div className="ax-seg" role="group" aria-label="Modalidad del historial">
          <button type="button" aria-pressed={mode === "exam"} onClick={() => setMode("exam")}>
            Examen
          </button>
          <button
            type="button"
            aria-pressed={mode === "practice"}
            onClick={() => setMode("practice")}
          >
            Práctica
          </button>
        </div>
      </div>
      {rows.length === 0 ? (
        <p style={{ margin: "8px 0 0", fontSize: "0.82rem", color: "var(--cx-ink-3)" }}>
          Aún no tienes intentos en {mode === "exam" ? "Examen" : "Práctica"}.
        </p>
      ) : (
        <div className="ax-history">
          {rows.map((s) => (
            <button
              key={s.id}
              type="button"
              className="ax-history-row"
              onClick={() => onReport(s)}
              style={{
                background: "none",
                border: "none",
                borderBottom: "1px solid var(--cx-line)",
                textAlign: "left",
                cursor: "pointer",
                width: "100%",
              }}
            >
              <span
                style={{
                  fontFamily: "var(--cx-mono)",
                  fontSize: "0.68rem",
                  color: "var(--cx-ink-3)",
                  width: 52,
                }}
              >
                {fmtDate(s.date)}
              </span>
              <strong style={{ flex: "1 1 140px" }}>{AON_EXERCISE_MAP[s.exerciseId].name}</strong>
              <span className="cx-chip-mini">
                {s.mode === "exam" ? "Examen" : `Nivel ${s.level}`}
              </span>
              <span className="cx-chip-mini">{s.accuracy}% precisión</span>
              <span className="cx-chip-mini">{Math.round(s.durationSec / 60) || "<1"} min</span>
              <span
                className="ax-score"
                style={{
                  color:
                    s.score >= 75
                      ? "var(--cx-green)"
                      : s.score >= 45
                        ? "var(--cx-ink)"
                        : "var(--cx-red)",
                }}
              >
                {s.score}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
