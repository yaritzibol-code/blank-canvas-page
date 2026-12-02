/**
 * Reporte de resultados de la sección EXERCISES: puntuación, aciertos,
 * errores, precisión, tiempo, nivel alcanzado, reproducciones (ATC),
 * desglose por nivel o por ejercicio, historial y evolución.
 */
import { useEffect, useMemo, useState } from "react";
import { Confetti } from "@/components/shared/Confetti";
import { gameAudio } from "@/lib/game-audio";
import { WINGS_ART } from "@/components/aon/art";
import { HeroLoop } from "@/components/aon/HeroLoop";
import { useCountUp, wingsTier } from "@/components/aon/AonReport";
import { ENGLISH_EXERCISE_MAP, ENGLISH_LEVELS } from "@/modules/english/config";
import type { EnglishExerciseId } from "@/modules/english/types";
import type { EnglishSessionRecord } from "@/lib/store";
import { MetricChip, ScoreRing } from "@/components/compass/ui";
import { CButton, CCard, Eyebrow, GOLD, GREEN, RED } from "@/components/aon/kit";
import {
  ExerciseLeaderboard,
  ExerciseLeaderboardToggle,
} from "@/components/comunidad/ExerciseLeaderboard";

function fmtTime(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m ? `${m} min ${s} s` : `${s} s`;
}

export function englishSessionName(id: EnglishExerciseId | "mock") {
  return id === "mock" ? "Full Mock Test" : ENGLISH_EXERCISE_MAP[id].name;
}

const TIER_LABEL = { gold: "Gold wings", silver: "Silver wings", bronze: "Bronze wings" } as const;

export function EnglishReport({
  record,
  fresh = false,
  history,
  onRepeat,
  onHub,
}: {
  record: EnglishSessionRecord;
  /** true al llegar desde una sesión recién terminada (anima y celebra). */
  fresh?: boolean;
  /** Intentos previos del mismo ejercicio y modalidad (recientes primero). */
  history: EnglishSessionRecord[];
  onRepeat: () => void;
  onHub: () => void;
}) {
  const exam = record.mode === "exam";
  const shown = useCountUp(record.score, fresh);
  const tier = wingsTier(record.score);
  const [revealed, setRevealed] = useState(!fresh);
  useEffect(() => {
    if (!fresh) return;
    const t = window.setTimeout(
      () => {
        setRevealed(true);
        gameAudio.play(
          tier === "gold" ? "result_good" : tier === "silver" ? "result_ok" : "result_low",
        );
      },
      950 + record.score * 8,
    );
    return () => window.clearTimeout(t);
  }, [fresh, record.score, tier]);
  const prev = history.filter((h) => h.id !== record.id);
  const delta = prev[0] ? record.score - prev[0].score : null;

  const rows = useMemo(() => {
    const byKey = new Map<string, { label: string; correct: number; total: number }>();
    record.answers.forEach((a) => {
      const label =
        record.exerciseId === "mock"
          ? ENGLISH_EXERCISE_MAP[a.exerciseId].name
          : `Level ${a.level} · ${ENGLISH_LEVELS[a.level - 1]?.cefr ?? ""}`;
      const r = byKey.get(label) ?? { label, correct: 0, total: 0 };
      r.total++;
      if (a.correct) r.correct++;
      byKey.set(label, r);
    });
    return [...byKey.values()];
  }, [record]);

  const avg = (() => {
    const answered = record.answers.filter((a) => a.choice !== null);
    return answered.length ? answered.reduce((s, a) => s + a.timeSec, 0) / answered.length : null;
  })();

  const kpis = [
    { key: "score", label: "Score", value: `${record.score}`, higherIsBetter: true },
    { key: "ok", label: "Correct answers", value: String(record.correct), higherIsBetter: true },
    {
      key: "bad",
      label: "Incorrect answers",
      value: String(record.incorrect),
      higherIsBetter: false,
    },
    { key: "om", label: "Unanswered", value: String(record.omitted), higherIsBetter: false },
    {
      key: "acc",
      label: "Accuracy",
      value: `${record.accuracy}%`,
      higherIsBetter: true,
      hint: "Of the answered questions",
    },
    { key: "time", label: "Time used", value: fmtTime(record.durationSec), higherIsBetter: false },
    {
      key: "avg",
      label: "Avg. per question",
      value: avg === null ? "—" : `${avg.toFixed(1)} s`,
      higherIsBetter: false,
    },
    {
      key: "lvl",
      label: "Level reached",
      value: record.levelReached
        ? `Level ${record.levelReached} · ${ENGLISH_LEVELS[record.levelReached - 1].cefr}`
        : "—",
      higherIsBetter: true,
    },
    ...(record.playsUsed !== undefined
      ? [
          {
            key: "plays",
            label: "Audio plays used",
            value: String(record.playsUsed),
            higherIsBetter: false,
          },
        ]
      : []),
  ];

  return (
    <>
      <CCard style={{ padding: "26px 24px", marginBottom: 14 }}>
        <div
          className="ax-report-hero"
          style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center" }}
        >
          <ScoreRing score={shown} label="Score" />
          <figure
            className={`ax-wings is-${tier}${revealed ? " is-on" : ""}`}
            title={TIER_LABEL[tier]}
          >
            <img src={WINGS_ART[tier]} alt={TIER_LABEL[tier]} />
            <figcaption>{TIER_LABEL[tier]}</figcaption>
          </figure>
          {fresh && revealed && tier === "gold" && <Confetti count={150} duration={4200} />}
          <div style={{ flex: "1 1 260px", minWidth: 0 }}>
            <Eyebrow>
              Results · {englishSessionName(record.exerciseId)} ·{" "}
              {exam ? "Exam" : `Practice · Level ${record.level}`}
            </Eyebrow>
            <div className="en-report-title">
              {record.score >= 85
                ? "Strong performance."
                : record.score >= 60
                  ? "Solid base, clear room to grow."
                  : "A learning session — here’s your map."}
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <span className="cx-chip-mini">{exam ? "Exam result" : "Practice result"}</span>
              {delta !== null && (
                <span
                  className="cx-chip-mini"
                  style={{ color: delta > 0 ? GREEN : delta < 0 ? RED : undefined }}
                >
                  {delta > 0 ? "▲" : delta < 0 ? "▼" : "="} {Math.abs(delta)} vs previous attempt
                </span>
              )}
              {prev.length === 0 && <span className="cx-chip-mini">First attempt</span>}
            </div>
          </div>
        </div>
      </CCard>

      {/* Exercise leaderboard: opens by itself only right after an exam. */}
      {exam && fresh ? (
        <ExerciseLeaderboard module="english" exerciseId={record.exerciseId} fresh />
      ) : (
        <ExerciseLeaderboardToggle module="english" exerciseId={record.exerciseId} />
      )}

      <CCard style={{ padding: "22px 24px", marginBottom: 14 }}>
        <Eyebrow>Summary</Eyebrow>
        <div className="ax-kpis">
          {kpis.map((m) => (
            <MetricChip key={m.key} m={m} />
          ))}
        </div>
      </CCard>

      {rows.length > 1 && (
        <CCard style={{ padding: "22px 24px", marginBottom: 14 }}>
          <Eyebrow>
            {record.exerciseId === "mock" ? "Performance by exercise" : "Performance by level"}
          </Eyebrow>
          <div className="ax-bars">
            {rows.map((r) => {
              const p = r.total ? Math.round((r.correct / r.total) * 100) : 0;
              return (
                <div className="ax-bar" key={r.label}>
                  <span>{r.label}</span>
                  <div>
                    <i
                      style={{ width: `${p}%`, background: p >= 75 ? GREEN : p >= 50 ? GOLD : RED }}
                    />
                  </div>
                  <span>
                    {r.correct}/{r.total} · {p}%
                  </span>
                </div>
              );
            })}
          </div>
        </CCard>
      )}

      {prev.length > 0 && (
        <CCard style={{ padding: "20px 22px", marginBottom: 18 }}>
          <Eyebrow>Attempt history · {exam ? "Exam" : "Practice"}</Eyebrow>
          <div className="ax-history">
            {[record, ...prev].slice(0, 8).map((h) => (
              <div className="ax-history-row" key={h.id}>
                <span className="ax-muted" style={{ width: 70 }}>
                  {new Date(h.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                </span>
                <strong style={{ flex: "1 1 120px" }}>
                  {h.id === record.id ? "This attempt" : englishSessionName(h.exerciseId)}
                </strong>
                {h.mode === "practice" && <span className="cx-chip-mini">Level {h.level}</span>}
                <span className="cx-chip-mini">
                  {h.correct}/{h.total}
                </span>
                <span className="ax-score">{h.score}</span>
              </div>
            ))}
          </div>
        </CCard>
      )}

      <div
        className="ax-report-actions"
        style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}
      >
        <CButton variant="ghost" onClick={onHub}>
          Back to exercises
        </CButton>
        <CButton onClick={onRepeat}>{exam ? "Retake exam" : "Practice again"}</CButton>
      </div>
    </>
  );
}
