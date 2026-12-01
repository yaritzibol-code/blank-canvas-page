/**
 * Historial del módulo AON.
 *
 * Cada intento se guarda de forma independiente con ejercicio, modalidad,
 * nivel, fecha, resultado y tiempo. Practice y Exam permanecen separados:
 * el entrenamiento nunca modifica ni sustituye el historial de evaluaciones.
 * El tutorial se registra por usuario y por ejercicio.
 *
 * Ambas colecciones se sincronizan con la nube como el resto de colecciones
 * por usuario (`aon_sessions` y `aon_tutorials` en `sync.ts`).
 */
import { read, update, uid, nowISO } from "./db";
import { logActivity } from "./domain";
import { AON_ENGINE_VERSION, AON_EXERCISE_MAP, AON_EXERCISES } from "@/modules/aon/config";
import { summarizeOutcome } from "@/modules/aon/report";
import type {
  AonBreakdownRow,
  AonExerciseId,
  AonLevel,
  AonMetric,
  AonMode,
  AonOutcome,
} from "@/modules/aon/types";

export interface AonSessionRecord {
  id: string;
  userId: string;
  date: string; // ISO
  exerciseId: AonExerciseId;
  mode: AonMode;
  /** Nivel elegido (Practice). En Exam es 0: la progresión es fija. */
  level: number;
  /** Nivel más alto presentado (6 = reto final del examen). */
  levelReached: AonLevel;
  seed: number;
  engineVersion: number;
  score: number;
  accuracy: number;
  correct: number;
  incorrect: number;
  omitted: number;
  total: number;
  avgResponseSec: number | null;
  durationSec: number;
  metrics: AonMetric[];
  breakdown: AonBreakdownRow[];
  advice: string;
  interruptions: number;
  raw?: Record<string, number>;
}

export interface AonTutorialRecord {
  id: string;
  userId: string;
  exerciseId: AonExerciseId;
  completedAt: string;
}

const KEY = "aon_sessions";
const TUTORIAL_KEY = "aon_tutorials";

export function getAonSessions(userId: string): AonSessionRecord[] {
  return read<AonSessionRecord[]>(KEY, [])
    .filter((s) => s.userId === userId)
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function saveAonSession(input: {
  userId: string;
  exerciseId: AonExerciseId;
  mode: AonMode;
  level: number;
  seed: number;
  outcome: AonOutcome;
}): AonSessionRecord {
  const { outcome } = input;
  const summary = summarizeOutcome(outcome);
  const row: AonSessionRecord = {
    id: uid("aon"),
    userId: input.userId,
    date: nowISO(),
    exerciseId: input.exerciseId,
    mode: input.mode,
    level: input.mode === "exam" ? 0 : input.level,
    levelReached: outcome.levelReached,
    seed: input.seed,
    engineVersion: AON_ENGINE_VERSION,
    score: summary.score,
    accuracy: summary.accuracy,
    correct: outcome.correct,
    incorrect: outcome.incorrect,
    omitted: outcome.omitted,
    total: outcome.total,
    avgResponseSec:
      summary.avgResponseSec === null ? null : Number(summary.avgResponseSec.toFixed(2)),
    durationSec: Math.round(outcome.durationSec),
    metrics: outcome.metrics,
    breakdown: outcome.breakdown,
    advice: summary.advice,
    interruptions: outcome.interruptions,
    raw: outcome.raw,
  };
  update<AonSessionRecord[]>(KEY, [], (all) => [...all, row]);
  logActivity({
    userId: input.userId,
    kind: "aon",
    label: `AON — ${AON_EXERCISE_MAP[input.exerciseId].name} (${input.mode === "exam" ? "examen" : `práctica N${input.level}`})`,
    score: row.score,
    durationMin: Math.max(1, Math.round(outcome.durationSec / 60)),
  });
  return row;
}

/** Intentos previos comparables: mismo ejercicio, modalidad, nivel y versión del motor. */
export function aonPreviousAttempts(
  userId: string,
  record: Pick<AonSessionRecord, "id" | "exerciseId" | "mode" | "level">,
): AonSessionRecord[] {
  return getAonSessions(userId).filter(
    (s) =>
      s.id !== record.id &&
      s.exerciseId === record.exerciseId &&
      s.mode === record.mode &&
      s.level === record.level &&
      s.engineVersion === AON_ENGINE_VERSION,
  );
}

export function hasCompletedAonTutorial(userId: string, exerciseId: AonExerciseId): boolean {
  return read<AonTutorialRecord[]>(TUTORIAL_KEY, []).some(
    (t) => t.userId === userId && t.exerciseId === exerciseId,
  );
}

export function markAonTutorialCompleted(userId: string, exerciseId: AonExerciseId): void {
  if (hasCompletedAonTutorial(userId, exerciseId)) return;
  update<AonTutorialRecord[]>(TUTORIAL_KEY, [], (all) => [
    ...all,
    { id: uid("aont"), userId, exerciseId, completedAt: nowISO() },
  ]);
}

export interface AonExerciseStats {
  exerciseId: AonExerciseId;
  practiceSessions: number;
  examSessions: number;
  bestExam: number | null;
  lastExam: number | null;
  lastPractice: number | null;
  /** Nivel sugerido para Practice: sube tras 2 prácticas ≥80, baja tras 2 <45. */
  suggestedLevel: number;
  tutorialDone: boolean;
}

export function aonExerciseStats(userId: string, exerciseId: AonExerciseId): AonExerciseStats {
  const all = getAonSessions(userId).filter((s) => s.exerciseId === exerciseId);
  const practice = all.filter((s) => s.mode === "practice");
  const exams = all.filter((s) => s.mode === "exam");
  let suggestedLevel = practice[0]?.level ?? 1;
  const sameLevel = practice.filter((s) => s.level === suggestedLevel);
  if (sameLevel.length >= 2 && sameLevel[0].score >= 80 && sameLevel[1].score >= 80) {
    suggestedLevel = Math.min(5, suggestedLevel + 1);
  } else if (sameLevel.length >= 2 && sameLevel[0].score < 45 && sameLevel[1].score < 45) {
    suggestedLevel = Math.max(1, suggestedLevel - 1);
  }
  return {
    exerciseId,
    practiceSessions: practice.length,
    examSessions: exams.length,
    bestExam: exams.length ? Math.max(...exams.map((s) => s.score)) : null,
    lastExam: exams[0]?.score ?? null,
    lastPractice: practice[0]?.score ?? null,
    suggestedLevel,
    tutorialDone: hasCompletedAonTutorial(userId, exerciseId),
  };
}

export interface AonOverview {
  /** Sesiones terminadas (Practice + Exam). */
  completed: number;
  /** Reactivos respondidos (aciertos + errores). */
  answered: number;
  /** Ejercicios distintos con al menos una sesión. */
  exercisesTried: number;
  totalExercises: number;
  minutes: number;
}

export function aonOverview(userId: string): AonOverview {
  const sessions = getAonSessions(userId);
  return {
    completed: sessions.length,
    answered: sessions.reduce((a, s) => a + s.correct + s.incorrect, 0),
    exercisesTried: new Set(sessions.map((s) => s.exerciseId)).size,
    totalExercises: AON_EXERCISES.length,
    minutes: Math.round(sessions.reduce((a, s) => a + s.durationSec, 0) / 60),
  };
}
