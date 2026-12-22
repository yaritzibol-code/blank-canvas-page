/**
 * Reglas de acceso por suscripción y desbloqueo progresivo.
 *
 * Reglas vigentes (2026-08):
 *  - Plan **básica**: pool fijo de 10 preguntas por materia CIAAC y por
 *    manual de Línea Aérea (`basicaPool`); cuestionarios y simulador sólo
 *    salen de ese pool (cuestionarios sin tope de intentos). Simulador: 1 por
 *    mes calendario. Yaris IA sólo con las respuestas de cortesía.
 *    Inglés · Exercises: Practice en Level 1. AON: tutorial + Práctica en
 *    Nivel 1. COMPASS: Práctica en Nivel 1. Entrevista de Inglés: Pro.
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
/**
 * Tamaño del pool fijo de preguntas por materia en modo básica. En CIAAC la
 * "materia" es la materia del examen; en Línea Aérea es cada manual (`fuente`:
 * ATP, PHAK, JEPP, LEG, ANX10 y la guía oficial LAOF). Ninguna pantalla, banco,
 * capítulo, filtro ni parámetro de URL entrega preguntas fuera de ese pool.
 */
export const BASICA_QUESTIONS_PER_MATERIA = 10;
/**
 * Preguntas por materia pensadas para cada sesión de cuestionario en básica.
 * Hoy la sesión real la acota `FREE_CIAAC_MAX` (25, repartidas por turnos
 * entre las materias elegidas); ambas salen siempre del pool fijo.
 */
export const BASICA_SESSION_PER_MATERIA = 2;
/** Inglés · Exercises: el plan básica sólo hace Practice hasta este nivel. */
export const BASICA_ENGLISH_MAX_LEVEL = 1;
/** AON: el plan básica sólo hace Práctica hasta este nivel (más el tutorial). */
export const BASICA_AON_MAX_LEVEL = 1;
/** COMPASS: el plan básica sólo hace Práctica hasta este nivel. */
export const BASICA_COMPASS_MAX_LEVEL = 1;

export function isPaid(user: User | null): boolean {
  if (!user) return false;
  if (user.role === "admin") return true;
  // Misma regla que el servidor; los accesos de prueba vencen en accessEnd.
  return hasPaidAccess(user);
}

export function isSubscriber(user: User | null): boolean {
  return isPaid(user) && (user?.role === "admin" || user?.accessStatus !== "prueba");
}

/** Nombre del plan de la cuenta gratuita, tal como se muestra en la app. */
export const BASICA_PLAN_LABEL = "Básica (gratis)";

/**
 * Nombre del plan para mostrar (insignias, perfil). Si el acceso de pago ya no
 * está vigente —p. ej. la prueba de 14 días de 14FLYFREE venció— se muestra
 * Básica aunque el perfil siga diciendo "Acceso de prueba".
 */
export function planLabel(user: User | null): string {
  if (!user) return "";
  if (user.role === "admin") return user.planNombre || "Administradora";
  return isPaid(user) ? user.planNombre : BASICA_PLAN_LABEL;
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

/**
 * Pool fijo del plan básica: las primeras `perGroup` preguntas de cada grupo
 * (materia en CIAAC, manual en Línea Aérea) en orden estable por id. Es la
 * misma selección que pide el cliente al servidor con `ordered: true`, así que
 * cambiar de capítulo, de semilla o de filtro nunca da un pool distinto.
 */
export function basicaPool<T extends { id: string }>(
  questions: readonly T[],
  groupOf: (q: T) => string,
  perGroup: number = BASICA_QUESTIONS_PER_MATERIA,
): T[] {
  const sorted = questions.slice().sort((a, b) => a.id.localeCompare(b.id));
  const taken = new Map<string, number>();
  const out: T[] = [];
  for (const q of sorted) {
    const g = groupOf(q);
    const n = taken.get(g) ?? 0;
    if (n >= perGroup) continue;
    taken.set(g, n + 1);
    out.push(q);
  }
  return out;
}

/** Grupo del pool básica: el manual en Línea Aérea, la materia en CIAAC. */
export function basicaPoolGroup(q: { materia: string; fuente?: string | null }): string {
  return q.fuente ? `la:${q.fuente}` : `ciaac:${q.materia}`;
}

/* ───────── Módulos de entrenamiento (Inglés, AON, COMPASS) ───────── */

const UPGRADE_HINT = "Actualiza a FlightPath Pro para desbloquearlo.";

/**
 * Inglés · Exercises. Básica: sólo Practice en Level 1 de cada ejercicio;
 * los Levels 2-5, el Exam y el Full Mock Test son de Pro.
 */
export function canStartEnglish({
  user,
  mode,
  level,
}: {
  user: User | null;
  mode: "practice" | "exam" | "mock";
  level?: number;
}): GateResult {
  if (!user) return { allowed: false, reason: "Inicia sesión para practicar." };
  if (isPaid(user)) return { allowed: true };
  if (mode === "mock")
    return { allowed: false, reason: `El Full Mock Test es parte de Pro. ${UPGRADE_HINT}` };
  if (mode === "exam")
    return { allowed: false, reason: `El modo Exam es parte de Pro. ${UPGRADE_HINT}` };
  const lvl = Number(level);
  if (!Number.isInteger(lvl) || lvl < 1 || lvl > BASICA_ENGLISH_MAX_LEVEL)
    return {
      allowed: false,
      reason: `Tu plan Básica incluye Practice en Level ${BASICA_ENGLISH_MAX_LEVEL}. ${UPGRADE_HINT}`,
      limit: BASICA_ENGLISH_MAX_LEVEL,
    };
  return { allowed: true, limit: BASICA_ENGLISH_MAX_LEVEL };
}

/**
 * AON. Básica: el tutorial de cada ejercicio y la Práctica en Nivel 1; el
 * Examen y los niveles 2-5 son de Pro. (El tutorial no pasa por aquí.)
 */
export function canStartAon({
  user,
  mode,
  level,
}: {
  user: User | null;
  mode: "practice" | "exam";
  level?: number;
}): GateResult {
  if (!user) return { allowed: false, reason: "Inicia sesión para entrenar." };
  if (isPaid(user)) return { allowed: true };
  if (mode === "exam")
    return { allowed: false, reason: `El Examen de AON es parte de Pro. ${UPGRADE_HINT}` };
  const lvl = Number(level);
  if (!Number.isInteger(lvl) || lvl < 1 || lvl > BASICA_AON_MAX_LEVEL)
    return {
      allowed: false,
      reason: `Tu plan Básica incluye la Práctica en Nivel ${BASICA_AON_MAX_LEVEL}. ${UPGRADE_HINT}`,
      limit: BASICA_AON_MAX_LEVEL,
    };
  return { allowed: true, limit: BASICA_AON_MAX_LEVEL };
}

/**
 * COMPASS. Básica: Práctica en Nivel 1 de cada módulo; el examen de módulo,
 * el simulacro compacto y los niveles 2-5 son de Pro.
 */
export function canStartCompass({
  user,
  mode,
  level,
}: {
  user: User | null;
  mode: "practica" | "examen" | "simulacro";
  level?: number;
}): GateResult {
  if (!user) return { allowed: false, reason: "Inicia sesión para entrenar." };
  if (isPaid(user)) return { allowed: true };
  if (mode === "simulacro")
    return { allowed: false, reason: `El simulacro compacto es parte de Pro. ${UPGRADE_HINT}` };
  if (mode === "examen")
    return { allowed: false, reason: `El examen de módulo es parte de Pro. ${UPGRADE_HINT}` };
  const lvl = Number(level);
  if (!Number.isInteger(lvl) || lvl < 1 || lvl > BASICA_COMPASS_MAX_LEVEL)
    return {
      allowed: false,
      reason: `Tu plan Básica incluye la Práctica en Nivel ${BASICA_COMPASS_MAX_LEVEL}. ${UPGRADE_HINT}`,
      limit: BASICA_COMPASS_MAX_LEVEL,
    };
  return { allowed: true, limit: BASICA_COMPASS_MAX_LEVEL };
}

/** Nivel más alto que el plan deja elegir (Infinity para Pro/admin). */
export function maxPlanLevel(user: User | null, basicaMax: number): number {
  return isPaid(user) ? Infinity : basicaMax;
}

/** Los cuestionarios no tienen tope de intentos: el plan básica ya está
 *  acotado por su pool fijo de 10 preguntas por materia. */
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
