/**
 * Reglas de acceso por suscripción y desbloqueo progresivo.
 *
 * Reglas vigentes (2026-08):
 *  - Plan **básica**: pool fijo de 10 preguntas por materia (por semilla);
 *    cada sesión de Cuestionario toma 2 preguntas de cada materia elegida de
 *    ese pool (cuestionarios sin tope de intentos). Simulador: 1 por mes
 *    calendario. Sin IA (Yaris).
 *  - Plan **paga (Pro)**: acceso completo a cuestionario/simulador ilimitados
 *    y Yaris con IA.
 *  - Los módulos Learning Paths / Estudiemos Juntos / Flashcards / Clases
 *    Grabadas están gateados aparte (sólo admin) mediante `<UnderConstruction />`.
 */
import type { User } from "./types";
import {
  getClases,
  getClaseProgress,
  getTemaProgress,
  getSimAttempts,
  logActivity,
} from "./domain";
import { hasPaidAccess } from "@/lib/access";

export type GatedFeature =
  | "learning_path_tema"
  | "cuestionario_completo"
  | "simulador"
  | "estudiemos"
  | "biblioteca_completa"
  | "flashcards_tema"
  | "clase"
  | "recordatorios"
  | "analisis_completo"
  | "yaris_biblioteca"
  | "yaris_ia";

/** Simuladores por mes calendario incluidos en el plan básica. */
export const BASICA_SIMS_PER_MONTH = 1;
/** Tamaño del pool fijo de preguntas por materia en modo básica. */
export const BASICA_QUESTIONS_PER_MATERIA = 10;
/** Preguntas por materia que entran a cada sesión de cuestionario en básica. */
export const BASICA_SESSION_PER_MATERIA = 2;

export function isPaid(user: User | null): boolean {
  if (!user) return false;
  if (user.role === "admin") return true;
  // Misma regla que el servidor; los accesos de prueba vencen en accessEnd.
  return hasPaidAccess(user);
}

/** Yaris con IA sólo para plan Pro (o admin). */
export function canUseAI(user: User | null): boolean {
  return isPaid(user);
}

export interface GateResult {
  allowed: boolean;
  reason?: string;
  used?: number;
  limit?: number;
}

/** Simuladores del usuario dentro del mes calendario actual. */
export function simsThisMonth(userId: string): number {
  const now = new Date();
  return getSimAttempts(userId).filter((a) => {
    const d = new Date(a.date);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }).length;
}

export function canStartSimulator(user: User | null): GateResult {
  if (!user) return { allowed: false, reason: "Inicia sesión para usar el simulador." };
  if (isPaid(user)) return { allowed: true };
  const used = simsThisMonth(user.id);
  if (used >= BASICA_SIMS_PER_MONTH) {
    const next = new Date();
    next.setMonth(next.getMonth() + 1, 1);
    const fecha = next.toLocaleDateString("es-MX", { day: "numeric", month: "long" });
    return {
      allowed: false,
      reason:
        `Tu plan Básica incluye ${BASICA_SIMS_PER_MONTH} simulador al mes y ya usaste el de este mes. ` +
        `El siguiente estará disponible el ${fecha}. Actualiza a FlightPath Pro para simuladores ilimitados.`,
      used,
      limit: BASICA_SIMS_PER_MONTH,
    };
  }
  return { allowed: true, used, limit: BASICA_SIMS_PER_MONTH };
}

/** Los cuestionarios no tienen tope de intentos: el plan básica ya está
 *  acotado por su pool fijo de 10 preguntas por materia (2 por sesión). */
export function canStartQuiz(user: User | null): GateResult {
  if (!user) return { allowed: false, reason: "Inicia sesión para practicar." };
  return { allowed: true };
}

/**
 * Desbloqueo de Learning Paths:
 *  - básica: solo el primer tema (el resto, candado de plan);
 *  - todos: secuencial — no puedes abrir un tema sin completar el anterior.
 */
export function temaLockState(
  user: User | null,
  temaIds: string[],
  temaId: string,
): "open" | "locked_previo" | "locked_plan" {
  const idx = temaIds.indexOf(temaId);
  if (idx <= 0) return idx === 0 ? "open" : "locked_previo";
  if (!isPaid(user)) return "locked_plan";
  if (!user) return "locked_plan";
  const done = new Set(
    getTemaProgress(user.id)
      .filter((t) => t.completado)
      .map((t) => t.temaId),
  );
  return done.has(temaIds[idx - 1]) ? "open" : "locked_previo";
}

export function claseLockState(
  user: User | null,
  materiaSlug: string,
  claseId: string,
): "open" | "locked_previo" | "locked_plan" {
  const clases = getClases()
    .filter((c) => c.materia === materiaSlug && c.status === "publicada")
    .sort((a, b) => a.orden - b.orden);
  const idx = clases.findIndex((c) => c.id === claseId);
  if (idx <= 0) return idx === 0 ? "open" : "locked_previo";
  if (!isPaid(user)) return "locked_plan";
  if (!user) return "locked_plan";
  const done = new Set(
    getClaseProgress(user.id)
      .filter((p) => p.completada)
      .map((p) => p.claseId),
  );
  return done.has(clases[idx - 1].id) ? "open" : "locked_previo";
}

export function logUpgradePrompt(userId: string, feature: GatedFeature | string) {
  logActivity({ userId, kind: "upgrade_prompt", label: feature, durationMin: 0 });
}

export function logUpgradeClick(userId: string, cta: string) {
  logActivity({ userId, kind: "upgrade_click", label: cta, durationMin: 0 });
}
