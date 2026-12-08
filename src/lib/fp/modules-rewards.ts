/**
 * FlightPoints de AON e Inglés — lógica pura (sin servidor ni React).
 *
 * Las sesiones ya se sincronizan a `user_state` (`aon_sessions` y
 * `english_sessions`), las mismas filas que usa el ranking por ejercicio. Aquí
 * sólo se decide si una sesión es elegible y qué reglas de `fp_rules` le
 * corresponden; el monto SIEMPRE sale de la regla, nunca del navegador.
 *
 * Importante: esto alimenta únicamente el saldo general de FP. El ranking por
 * ejercicio (`exercise-ranking.ts`) no se toca y sigue mostrando sólo el
 * puntaje de examen.
 *
 * Llaves de evento (idempotentes, una por sesión):
 *   aon:<sessionId> / aonbonus:<sessionId>
 *   ingles:<sessionId> / inglesbonus:<sessionId>
 */
import { AON_EXERCISES } from "@/modules/aon/config";
import { ENGLISH_EXERCISES, ENGLISH_MOCK } from "@/modules/english/config";

type Row = Record<string, unknown>;

/* ───────────────────────── Clasificación ───────────────────────── */

export type AonFpGroup = "a" | "b" | "c" | "d";

/**
 * Grupo de dificultad de cada ejercicio AON (define la tabla de FP).
 * A fácil · B intermedio · C difícil · D top.
 *
 * `razonamiento` aún no está clasificado por producto: se trata como B
 * provisionalmente. Cambiarlo aquí basta; las reglas por grupo viven en `fp_rules`.
 */
export const AON_FP_GROUP: Record<string, AonFpGroup> = {
  figuras: "a",
  tunel: "a",
  calculos: "b",
  sudoku: "b",
  conteo: "c",
  flechas: "c",
  instrumentos: "c",
  multitarea: "c",
  memoria: "d",
  razonamiento: "b",
};

/** Los nueve ejercicios AON originales (logros 87, 92 y 99 se miden sobre ellos). */
export const AON_NUEVE: readonly string[] = [
  "calculos",
  "conteo",
  "figuras",
  "flechas",
  "instrumentos",
  "multitarea",
  "tunel",
  "memoria",
  "sudoku",
];

/** Módulos de alta presión (logro 89). */
export const AON_ALTA_PRESION: readonly string[] = [
  "conteo",
  "flechas",
  "instrumentos",
  "multitarea",
];

export const ENGLISH_IDS: readonly string[] = ENGLISH_EXERCISES.map((e) => e.id as string);

/* ───────────────────────── Reglas ───────────────────────── */

export interface ModRule {
  enabled: boolean;
  value: Record<string, number>;
}

export type ModRules = Map<string, ModRule>;

function fpRegla(rules: ModRules, key: string): number | null {
  const r = rules.get(key);
  if (!r || !r.enabled) return null;
  const fp = Number(r.value?.["fp"] ?? 0);
  return Number.isFinite(fp) && fp > 0 ? Math.round(fp) : null;
}

function campo(rules: ModRules, key: string, nombre: string, fallback: number): number {
  const v = Number(rules.get(key)?.value?.[nombre]);
  return Number.isFinite(v) ? v : fallback;
}

/** Sufijos de las reglas de examen por desempeño (de mayor a menor umbral). */
export const TRAMOS_EXAMEN = [
  { sufijo: "100", pct: 100 },
  { sufijo: "90", pct: 90 },
  { sufijo: "80", pct: 80 },
  { sufijo: "completado", pct: 0 },
] as const;

/** Regla de examen que corresponde a un puntaje (la de umbral más alto alcanzado y activa). */
export function reglaExamen(
  rules: ModRules,
  prefijo: string,
  score: number,
): { key: string; fp: number } | null {
  for (const t of TRAMOS_EXAMEN) {
    const key = `${prefijo}_${t.sufijo}`;
    const fp = fpRegla(rules, key);
    if (fp && score >= campo(rules, key, "min_pct", t.pct)) return { key, fp };
  }
  return null;
}

/* ───────────────────────── Validación de sesiones ───────────────────────── */

const FECHA_MINIMA = Date.parse("2024-01-01T00:00:00Z");
const DESFASE_MS = 10 * 60 * 1000;
/** Holgura sobre el reloj del examen (cierres por tiempo, recargas). */
const HOLGURA_EXAMEN_SEC = 120;

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const entero = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0;

export interface SesionValida {
  id: string;
  modulo: "aon" | "ingles";
  exerciseId: string;
  mode: "practice" | "exam";
  /** Nivel 1-5 en práctica; 0 en examen. */
  level: number;
  score: number;
  date: string;
  durationSec: number;
  /** Respondidos (aciertos + errores). */
  answered: number;
  /** Señal anti-farming: se registra en 0 FP y genera alerta. */
  sospecha?: string;
}

function base(rec: unknown, ownerId: string | null, nowMs: number): Row | null {
  if (!rec || typeof rec !== "object") return null;
  const r = rec as Row;
  if (ownerId && r["userId"] !== undefined && r["userId"] !== ownerId) return null;
  if (typeof r["id"] !== "string" || !r["id"]) return null;
  if (r["mode"] !== "practice" && r["mode"] !== "exam") return null;
  const score = num(r["score"]);
  const dur = num(r["durationSec"]);
  if (score === null || score < 0 || score > 100) return null;
  if (dur === null || dur <= 0 || dur > 4 * 3600) return null;
  if (typeof r["date"] !== "string") return null;
  const t = Date.parse(r["date"]);
  if (!Number.isFinite(t) || t < FECHA_MINIMA || t > nowMs + DESFASE_MS) return null;
  const { correct, incorrect, omitted, total } = r;
  if (![correct, incorrect, omitted, total].every(entero)) return null;
  if ((correct as number) + (incorrect as number) + (omitted as number) !== total) return null;
  if ((total as number) <= 0) return null;
  return r;
}

/**
 * Sesión AON elegible para FP, o null. En práctica exige la sesión concluida:
 * todos los reactivos/rondas planeados (o el tiempo completo en las tareas
 * continuas). Una sesión abandonada nunca se guarda en el historial.
 */
export function validarSesionAon(
  rec: unknown,
  ownerId: string | null,
  nowMs: number,
): SesionValida | null {
  const r = base(rec, ownerId, nowMs);
  if (!r) return null;
  const exerciseId = String(r["exerciseId"] ?? "");
  if (!AON_FP_GROUP[exerciseId]) return null;
  const def = AON_EXERCISES.find((e) => (e.id as string) === exerciseId);
  const mode = r["mode"] as "practice" | "exam";
  const total = r["total"] as number;
  const answered = (r["correct"] as number) + (r["incorrect"] as number);
  const durationSec = r["durationSec"] as number;
  let level = 0;
  if (mode === "practice") {
    level = Number(r["level"]);
    if (!Number.isInteger(level) || level < 1 || level > 5) return null;
    if (answered < 1) return null;
    if (def) {
      if (def.practiceItems > 0 && total < def.practiceItems) return null;
      if (def.practiceItems === 0 && durationSec < def.practiceSec - 3) return null;
    }
  } else {
    if (answered < 1 && Number(r["score"]) <= 0) return null;
    if (def && durationSec > def.examSec + HOLGURA_EXAMEN_SEC) return null;
  }
  // Menos de medio segundo por respuesta no es una sesión real.
  const sospecha =
    durationSec < answered * 0.5 ? "Sesión AON resuelta demasiado rápido" : undefined;
  return {
    id: String(r["id"]),
    modulo: "aon",
    exerciseId,
    mode,
    level,
    score: Number(r["score"]),
    date: new Date(Date.parse(String(r["date"]))).toISOString(),
    durationSec,
    answered,
    sospecha,
  };
}

/**
 * Sesión de Inglés elegible para FP, o null. Practice: 10 preguntas del nivel
 * elegido, todas respondidas. Exam/Full Mock Test: cerrado (por tiempo o
 * terminado) con participación real.
 */
export function validarSesionIngles(
  rec: unknown,
  ownerId: string | null,
  nowMs: number,
): SesionValida | null {
  const r = base(rec, ownerId, nowMs);
  if (!r) return null;
  const exerciseId = String(r["exerciseId"] ?? "");
  const mode = r["mode"] as "practice" | "exam";
  const total = r["total"] as number;
  const answered = (r["correct"] as number) + (r["incorrect"] as number);
  const durationSec = r["durationSec"] as number;
  const answers = Array.isArray(r["answers"]) ? (r["answers"] as unknown[]) : null;
  let level = 0;
  if (exerciseId === "mock") {
    if (mode !== "exam") return null;
    if (answered < 1) return null;
    if (durationSec > ENGLISH_MOCK.totalSec + HOLGURA_EXAMEN_SEC) return null;
  } else {
    const def = ENGLISH_EXERCISES.find((e) => (e.id as string) === exerciseId);
    if (!def) return null;
    if (mode === "practice") {
      level = Number(r["level"]);
      if (!Number.isInteger(level) || level < 1 || level > 5) return null;
      if (total < def.practiceItems) return null;
      if ((r["omitted"] as number) !== 0 || answered !== total) return null;
      if (answers && answers.length !== total) return null;
    } else {
      if (answered < 1) return null;
      if (durationSec > def.examSec + HOLGURA_EXAMEN_SEC) return null;
    }
  }
  // Mismo criterio que los cuestionarios: < 2 s por pregunta respondida.
  const sospecha =
    durationSec < answered * 2 ? "Sesión de Inglés resuelta demasiado rápido" : undefined;
  return {
    id: String(r["id"]),
    modulo: "ingles",
    exerciseId,
    mode,
    level,
    score: Number(r["score"]),
    date: new Date(Date.parse(String(r["date"]))).toISOString(),
    durationSec,
    answered,
    sospecha,
  };
}

/* ───────────────────────── Eventos ───────────────────────── */

export interface EventoModulo {
  eventKey: string;
  ruleKey: string;
  kind: "base" | "bonus";
  amount: number;
  program: "GENERAL";
  activityType: "aon" | "ingles";
  activityId: string;
  activityLabel: string;
  detail: string;
  occurredAt: string;
  sospecha?: string;
}

/** Reglas que aplican a una sesión válida (base/tramo + bonus de práctica). */
export function eventosDeSesion(s: SesionValida, rules: ModRules, nombre: string): EventoModulo[] {
  const out: EventoModulo[] = [];
  const pref = s.modulo === "aon" ? "aon" : "ingles";
  const comun = {
    program: "GENERAL" as const,
    activityType: s.modulo,
    activityId: s.id,
    occurredAt: s.date,
    sospecha: s.sospecha,
  };
  const modulo = s.modulo === "aon" ? "AON" : "Inglés";

  if (s.mode === "exam") {
    let prefijo: string;
    if (s.modulo === "aon") prefijo = `aon_examen_${AON_FP_GROUP[s.exerciseId]}`;
    else prefijo = s.exerciseId === "mock" ? "ingles_mock" : "ingles_examen";
    const regla = reglaExamen(rules, prefijo, s.score);
    if (!regla) return out;
    const etiqueta = s.exerciseId === "mock" ? "Inglés · Full Mock Test" : `${modulo} · Examen`;
    out.push({
      ...comun,
      eventKey: `${pref}:${s.id}`,
      ruleKey: regla.key,
      kind: "base",
      amount: regla.fp,
      activityLabel: etiqueta,
      detail: `${nombre} · ${Math.round(s.score)}%`,
    });
    return out;
  }

  const baseKey =
    s.modulo === "aon"
      ? `aon_practica_${AON_FP_GROUP[s.exerciseId]}_n${s.level}`
      : `ingles_practica_n${s.level}`;
  const baseFp = fpRegla(rules, baseKey);
  if (!baseFp) return out;
  out.push({
    ...comun,
    eventKey: `${pref}:${s.id}`,
    ruleKey: baseKey,
    kind: "base",
    amount: baseFp,
    activityLabel: `${modulo} · Práctica nivel ${s.level}`,
    detail: `${nombre} · ${Math.round(s.score)}%`,
  });
  if (s.sospecha) return out;
  const bonusKey =
    s.modulo === "aon"
      ? `aon_practica_${AON_FP_GROUP[s.exerciseId]}_bonus`
      : `ingles_practica_bonus_n${s.level}`;
  const bonusFp = fpRegla(rules, bonusKey);
  const minPct = campo(rules, bonusKey, "min_pct", s.modulo === "aon" ? 80 : 85);
  if (bonusFp && s.score >= minPct) {
    out.push({
      ...comun,
      eventKey: `${pref}bonus:${s.id}`,
      ruleKey: bonusKey,
      kind: "bonus",
      amount: bonusFp,
      activityLabel: `Bonus ${modulo}: ${minPct}% o más`,
      detail: `${nombre} · ${Math.round(s.score)}%`,
    });
  }
  return out;
}

function nombreAon(id: string): string {
  return AON_EXERCISES.find((e) => (e.id as string) === id)?.name ?? id;
}

function nombreIngles(id: string): string {
  if (id === "mock") return "Full Mock Test";
  return ENGLISH_EXERCISES.find((e) => (e.id as string) === id)?.name ?? id;
}

/** Todos los eventos de FP de las sesiones AON e Inglés de un usuario. */
export function derivarEventosModulos(
  aon: unknown[],
  ingles: unknown[],
  rules: ModRules,
  nowMs: number,
): EventoModulo[] {
  const out: EventoModulo[] = [];
  const vistos = new Set<string>();
  aon.forEach((rec) => {
    const s = validarSesionAon(rec, null, nowMs);
    if (!s || vistos.has(`aon:${s.id}`)) return;
    vistos.add(`aon:${s.id}`);
    out.push(...eventosDeSesion(s, rules, nombreAon(s.exerciseId)));
  });
  ingles.forEach((rec) => {
    const s = validarSesionIngles(rec, null, nowMs);
    if (!s || vistos.has(`ingles:${s.id}`)) return;
    vistos.add(`ingles:${s.id}`);
    out.push(...eventosDeSesion(s, rules, nombreIngles(s.exerciseId)));
  });
  return out;
}
