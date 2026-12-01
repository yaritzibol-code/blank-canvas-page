/**
 * Historial de la sección EXERCISES del módulo INGLÉS.
 *
 * Cada intento (Practice, Exam por ejercicio o Full Mock Test) se guarda de
 * forma independiente. Practice y Exam se almacenan y muestran por separado
 * para que el entrenamiento no altere los resultados de evaluación. Se
 * sincroniza con la nube como colección por usuario (`english_sessions`).
 *
 * El estado de un examen en curso (para que recargar la página no reinicie el
 * tiempo ni las reproducciones de ATC Listening) vive aparte en localStorage
 * del navegador: es efímero y no se sincroniza.
 */
import { read, update, uid, nowISO } from "./db";
import { logActivity } from "./domain";
import type { EnglishExerciseId, EnglishMode } from "@/modules/english/types";

export interface EnglishAnswerRecord {
  itemId: string;
  level: number;
  exerciseId: EnglishExerciseId;
  /** Índice elegido; null = sin responder. */
  choice: number | null;
  correct: boolean;
  /** Segundos desde que apareció el reactivo hasta responder. */
  timeSec: number;
  /** ATC Listening: reproducciones usadas. */
  plays?: number;
}

export interface EnglishSessionRecord {
  id: string;
  userId: string;
  date: string;
  /** "mock" = Full Mock Test (integra los cinco ejercicios). */
  exerciseId: EnglishExerciseId | "mock";
  mode: EnglishMode;
  /** Nivel elegido en Practice; 0 en Exam (progresión fija 1→5). */
  level: number;
  /** Nivel más alto alcanzado. */
  levelReached: number;
  score: number;
  correct: number;
  incorrect: number;
  omitted: number;
  total: number;
  accuracy: number;
  durationSec: number;
  /** ATC Listening: reproducciones totales usadas. */
  playsUsed?: number;
  answers: EnglishAnswerRecord[];
}

const KEY = "english_sessions";

export function getEnglishSessions(userId: string): EnglishSessionRecord[] {
  return read<EnglishSessionRecord[]>(KEY, [])
    .filter((s) => s.userId === userId)
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function saveEnglishSession(input: {
  userId: string;
  exerciseId: EnglishExerciseId | "mock";
  mode: EnglishMode;
  level: number;
  durationSec: number;
  answers: EnglishAnswerRecord[];
  /** Reactivos planeados (los no alcanzados cuentan como sin responder). */
  planned: number;
}): EnglishSessionRecord {
  const answered = input.answers.filter((a) => a.choice !== null);
  const correct = input.answers.filter((a) => a.correct).length;
  const total = Math.max(input.planned, input.answers.length);
  const omitted = total - answered.length;
  const plays = input.answers.reduce((a, x) => a + (x.plays ?? 0), 0);
  const row: EnglishSessionRecord = {
    id: uid("eng"),
    userId: input.userId,
    date: nowISO(),
    exerciseId: input.exerciseId,
    mode: input.mode,
    level: input.mode === "exam" ? 0 : input.level,
    levelReached: input.answers.reduce((m, a) => Math.max(m, a.level), 0),
    score: total > 0 ? Math.round((correct / total) * 100) : 0,
    correct,
    incorrect: answered.length - correct,
    omitted,
    total,
    accuracy: answered.length > 0 ? Math.round((correct / answered.length) * 100) : 0,
    durationSec: Math.round(input.durationSec),
    playsUsed: input.answers.some((a) => a.plays !== undefined) ? plays : undefined,
    answers: input.answers,
  };
  update<EnglishSessionRecord[]>(KEY, [], (all) => [...all, row]);
  logActivity({
    userId: input.userId,
    kind: "ingles",
    label: `Inglés — ${input.exerciseId === "mock" ? "Full Mock Test" : input.exerciseId} (${input.mode})`,
    score: row.score,
    durationMin: Math.max(1, Math.round(input.durationSec / 60)),
  });
  return row;
}

export interface EnglishOverview {
  completed: number;
  answered: number;
}

export function englishOverview(userId: string): EnglishOverview {
  const s = getEnglishSessions(userId);
  return {
    completed: s.length,
    answered: s.reduce((a, x) => a + x.correct + x.incorrect, 0),
  };
}

/* ── Examen en curso (resistente a recargas) ───────────────────────────── */

export interface EnglishExamState {
  userId: string;
  exerciseId: EnglishExerciseId | "mock";
  /** Ids de reactivo planeados, en orden (cada uno con su ejercicio). */
  plan: { exerciseId: EnglishExerciseId; itemId: string; level: number; seed?: number }[];
  index: number;
  /** epoch ms en que empezó a correr el reloj (null = aún no arranca). */
  startedAt: number | null;
  totalSec: number;
  answers: EnglishAnswerRecord[];
  /** ATC: reproducciones usadas del reactivo actual y si ya pasó a opciones. */
  plays: number;
  atcStage: "audio" | "options";
  /** epoch ms en que se mostró el reactivo actual. */
  itemShownAt: number | null;
}

const EXAM_KEY = "fp.english.exam";

function examStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadEnglishExam(userId: string): EnglishExamState | null {
  try {
    const raw = examStorage()?.getItem(EXAM_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as EnglishExamState;
    return s.userId === userId ? s : null;
  } catch {
    return null;
  }
}

export function storeEnglishExam(state: EnglishExamState | null): void {
  try {
    const st = examStorage();
    if (!st) return;
    if (state) st.setItem(EXAM_KEY, JSON.stringify(state));
    else st.removeItem(EXAM_KEY);
  } catch {
    /* sin almacenamiento: el examen sigue en memoria */
  }
}
