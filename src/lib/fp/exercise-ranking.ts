/**
 * Ranking por ejercicio (AON, Inglés y COMPASS) — lógica pura.
 *
 * Los intentos ya se sincronizan a `public.user_state` (una fila por usuario y
 * colección; `data` es el arreglo completo de intentos de esa persona). Aquí
 * sólo se decide qué intento cuenta y en qué orden:
 *
 *  - Sólo EXAMEN (AON/Inglés `mode = "exam"`, COMPASS `mode = "examen"`; el
 *    simulacro compacto usa otros formatos y no es comparable).
 *  - Sólo la versión vigente del motor: AON `engineVersion`, COMPASS
 *    `moduleVersion` + `scoringVersion`. Inglés no versiona sus intentos.
 *  - Filtro básico de cordura (los scores se calculan en el navegador): score
 *    0-100, duración > 0, fecha válida y no futura, conteos posibles.
 *  - Por persona cuenta su MEJOR intento: más score; empate → menos tiempo;
 *    empate → quien lo logró primero.
 *  - Las cuentas admin no participan; la privacidad de cada fila la decide
 *    `community-display.ts` (la misma regla que el ranking de FlightPoints).
 *
 * Sin imports de servidor ni de React: se prueba con `tests/exercise-ranking.cjs`.
 */
import { AON_ENGINE_VERSION, AON_EXERCISES } from "@/modules/aon/config";
import {
  COMPASS_MODULES,
  COMPASS_MODULE_VERSION,
  COMPASS_SCORING_VERSION,
} from "@/modules/compass/config";
import { ENGLISH_EXERCISES } from "@/modules/english/config";
import {
  identidadPorDefecto,
  identidadPublica,
  type IdentidadComunidad,
} from "./community-display";
import { FP_TOP_N, type FpRankingRow } from "./shared";

export type ExerciseModule = "aon" | "english" | "compass";

export const EXERCISE_MODULES: { id: ExerciseModule; label: string }[] = [
  { id: "aon", label: "AON" },
  { id: "english", label: "Inglés" },
  { id: "compass", label: "COMPASS" },
];

/** Acento visual por módulo (legible sobre fondo claro y oscuro). */
export const EXERCISE_ACCENT: Record<ExerciseModule, string> = {
  aon: "#B88A3B",
  english: "#4F7FC9",
  compass: "#2E8F7C",
};

/** Colección de `user_state` donde vive cada módulo. */
export const EXERCISE_COLLECTION: Record<ExerciseModule, string> = {
  aon: "aon_sessions",
  english: "english_sessions",
  compass: "compass_sessions",
};

/** Ejercicios de cada módulo con su nombre visible (de la config del módulo). */
export function exerciseOptions(module: ExerciseModule): { id: string; name: string }[] {
  if (module === "aon") return AON_EXERCISES.map((e) => ({ id: e.id, name: e.name }));
  if (module === "english")
    return [
      ...ENGLISH_EXERCISES.map((e) => ({ id: e.id as string, name: e.name })),
      { id: "mock", name: "Full Mock Test" },
    ];
  return COMPASS_MODULES.map((m) => ({ id: m.id, name: m.nombre }));
}

export function isExerciseModule(m: unknown): m is ExerciseModule {
  return m === "aon" || m === "english" || m === "compass";
}

export function isKnownExercise(module: ExerciseModule, exerciseId: unknown): boolean {
  return typeof exerciseId === "string" && exerciseOptions(module).some((e) => e.id === exerciseId);
}

export function exerciseName(module: ExerciseModule, exerciseId: string): string {
  return exerciseOptions(module).find((e) => e.id === exerciseId)?.name ?? exerciseId;
}

/* ───────────────────────── Entrada del servidor ───────────────────────── */

export interface ExerciseLeaderboardInput {
  module: ExerciseModule;
  exerciseId: string;
  limit?: number;
  /** Recién terminó un intento: su mejor marca propia se publica ya en la caché compartida. */
  fresh?: boolean;
}

export const EXERCISE_LIMIT_MAX = 25;

/** Valida la entrada de `getExerciseLeaderboard`; lanza si no es válida. */
export function parseLeaderboardInput(d: unknown): ExerciseLeaderboardInput {
  const o = (d ?? {}) as Record<string, unknown>;
  if (!isExerciseModule(o.module)) throw new Error("Módulo de ranking inválido");
  if (!isKnownExercise(o.module, o.exerciseId)) throw new Error("Ejercicio desconocido");
  let limit: number | undefined;
  if (o.limit !== undefined) {
    if (typeof o.limit !== "number" || !Number.isInteger(o.limit))
      throw new Error("Límite inválido");
    limit = Math.min(EXERCISE_LIMIT_MAX, Math.max(3, o.limit));
  }
  return {
    module: o.module,
    exerciseId: o.exerciseId as string,
    ...(limit !== undefined ? { limit } : {}),
    ...(o.fresh === true ? { fresh: true } : {}),
  };
}

/* ───────────────────────── Intentos ───────────────────────── */

export interface RankAttempt {
  userId: string;
  score: number;
  durationSec: number;
  /** ISO del intento. */
  date: string;
}

/** Fila de `user_state` tal como se lee (sólo `user_id` y `data`). */
export interface UserStateRow {
  user_id: string;
  data: unknown;
}

/** Fechas anteriores a esto no son de FlightPath (datos corruptos o inventados). */
const FECHA_MINIMA = Date.parse("2024-01-01T00:00:00Z");
/** Tolerancia por relojes desfasados del navegador. */
const DESFASE_MS = 10 * 60 * 1000;
/** Ningún examen dura más de esto. */
const DURACION_MAX_SEC = 4 * 60 * 60;

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const conteo = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Conteos imposibles (p. ej. correctas + incorrectas + omitidas > total). */
function conteosImposibles(r: Record<string, unknown>): boolean {
  const keys = ["correct", "incorrect", "omitted", "total"] as const;
  const presentes = keys.filter((k) => r[k] !== undefined && r[k] !== null);
  if (presentes.some((k) => !conteo(r[k]))) return true;
  if (presentes.includes("total")) {
    const suma = ["correct", "incorrect", "omitted"].reduce((s, k) => s + (num(r[k]) ?? 0), 0);
    if (suma > (r.total as number)) return true;
  }
  const raw = r.raw as Record<string, unknown> | undefined;
  if (raw && typeof raw === "object") {
    const { total, correct, omitted, gatesTotal, gatesClean, gatesTouch, gatesMiss } = raw;
    if (total !== undefined && (correct !== undefined || omitted !== undefined)) {
      if (![total, correct ?? 0, omitted ?? 0].every(conteo)) return true;
      if ((num(correct) ?? 0) + (num(omitted) ?? 0) > (total as number)) return true;
    }
    if (gatesTotal !== undefined) {
      if (![gatesTotal, gatesClean ?? 0, gatesTouch ?? 0, gatesMiss ?? 0].every(conteo))
        return true;
      if (
        (num(gatesClean) ?? 0) + (num(gatesTouch) ?? 0) + (num(gatesMiss) ?? 0) >
        (gatesTotal as number)
      )
        return true;
    }
  }
  return false;
}

/**
 * Convierte un registro sincronizado en un intento rankeable, o `null` si no
 * cuenta (otro ejercicio, práctica, otra versión del motor o datos imposibles).
 * `ownerId` es el `user_id` de la fila: manda sobre el `userId` del registro.
 */
export function sanitizeAttempt(
  module: ExerciseModule,
  exerciseId: string,
  ownerId: string,
  rec: unknown,
  nowMs: number,
): RankAttempt | null {
  if (!rec || typeof rec !== "object" || !ownerId) return null;
  const r = rec as Record<string, unknown>;
  if (r.userId !== undefined && r.userId !== ownerId) return null;

  if (module === "compass") {
    if (r.moduleId !== exerciseId || r.mode !== "examen") return null;
    if (r.moduleVersion !== COMPASS_MODULE_VERSION || r.scoringVersion !== COMPASS_SCORING_VERSION)
      return null;
  } else {
    if (r.exerciseId !== exerciseId || r.mode !== "exam") return null;
    if (module === "aon" && r.engineVersion !== AON_ENGINE_VERSION) return null;
  }

  const score = num(r.score);
  const durationSec = num(r.durationSec);
  if (score === null || score < 0 || score > 100) return null;
  if (durationSec === null || durationSec <= 0 || durationSec > DURACION_MAX_SEC) return null;
  if (typeof r.date !== "string") return null;
  const t = Date.parse(r.date);
  if (!Number.isFinite(t) || t < FECHA_MINIMA || t > nowMs + DESFASE_MS) return null;
  if (conteosImposibles(r)) return null;

  return { userId: ownerId, score, durationSec, date: new Date(t).toISOString() };
}

/** Orden del ranking: score ↓, tiempo ↑, fecha ↑ y, por estabilidad, id. */
export function compareAttempts(a: RankAttempt, b: RankAttempt): number {
  return (
    b.score - a.score ||
    a.durationSec - b.durationSec ||
    Date.parse(a.date) - Date.parse(b.date) ||
    (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0)
  );
}

/** ejercicio → usuario → mejor intento. */
export type BestIndex = Map<string, Map<string, RankAttempt>>;

/** Mejores intentos por ejercicio de UNA fila de `user_state`. */
export function bestOfRow(
  module: ExerciseModule,
  row: UserStateRow,
  nowMs: number,
): Map<string, RankAttempt> {
  const mejores = new Map<string, RankAttempt>();
  if (!row?.user_id || !Array.isArray(row.data)) return mejores;
  const ids = exerciseOptions(module).map((e) => e.id);
  for (const rec of row.data) {
    const id = (rec as Record<string, unknown> | null)?.[
      module === "compass" ? "moduleId" : "exerciseId"
    ];
    if (typeof id !== "string" || !ids.includes(id)) continue;
    const a = sanitizeAttempt(module, id, row.user_id, rec, nowMs);
    if (!a) continue;
    const prev = mejores.get(id);
    if (!prev || compareAttempts(a, prev) < 0) mejores.set(id, a);
  }
  return mejores;
}

/** Agrega filas al índice (mutándolo). Se usa por páginas para no retener `data`. */
export function indexRows(
  index: BestIndex,
  module: ExerciseModule,
  rows: UserStateRow[],
  nowMs: number,
): BestIndex {
  for (const row of rows) {
    bestOfRow(module, row, nowMs).forEach((a, id) => {
      let porUsuario = index.get(id);
      if (!porUsuario) index.set(id, (porUsuario = new Map()));
      const prev = porUsuario.get(a.userId);
      if (!prev || compareAttempts(a, prev) < 0) porUsuario.set(a.userId, a);
    });
  }
  return index;
}

export function buildBestIndex(
  module: ExerciseModule,
  rows: UserStateRow[],
  nowMs: number,
): BestIndex {
  return indexRows(new Map(), module, rows, nowMs);
}

/**
 * Reemplaza en el índice TODO lo de un usuario por su fila recién leída
 * (o lo borra si ya no tiene intentos válidos). Devuelve un índice nuevo.
 */
export function overlayUser(
  index: BestIndex,
  module: ExerciseModule,
  userId: string,
  row: UserStateRow | null,
  nowMs: number,
): BestIndex {
  const propios = row ? bestOfRow(module, { ...row, user_id: userId }, nowMs) : new Map();
  const next: BestIndex = new Map();
  const ids = new Set([...index.keys(), ...propios.keys()]);
  ids.forEach((id) => {
    const porUsuario = new Map(index.get(id) ?? []);
    const mio = propios.get(id);
    if (mio) porUsuario.set(userId, mio);
    else porUsuario.delete(userId);
    next.set(id, porUsuario);
  });
  return next;
}

export interface RankedAttempt extends RankAttempt {
  posicion: number;
}

/** Ordena los mejores intentos y excluye cuentas admin. */
export function rankAttempts(best: Iterable<RankAttempt>, adminIds: Set<string>): RankedAttempt[] {
  return [...best]
    .filter((a) => !adminIds.has(a.userId))
    .sort(compareAttempts)
    .map((a, i) => ({ ...a, posicion: i + 1 }));
}

/* ───────────────────────── Tabla pública ───────────────────────── */

export interface ExerciseRankingRow extends FpRankingRow {
  /** ISO del mejor intento. */
  fecha: string;
  durationSec: number;
}

export interface ExerciseLeaderboardData {
  module: ExerciseModule;
  exerciseId: string;
  top: ExerciseRankingRow[];
  /** Mi zona (2 arriba y 2 abajo) cuando estoy fuera del top. */
  yo: ExerciseRankingRow[];
  /** Personas rankeadas en este ejercicio. */
  total: number;
  miPosicion: number | null;
  /** Mi mejor score en examen (cuenta aunque yo sea admin y no participe). */
  miMejor: number | null;
  /** Puntos para superar al lugar de arriba (scores enteros: diferencia + 1). */
  faltan: number | null;
  posicionArriba: number | null;
  esAdmin: boolean;
  /** false cuando no hay servidor (modo demo sin nube) o la nube no está lista. */
  disponible: boolean;
  /** Datos de muestra construidos con las sesiones locales (sólo modo demo). */
  demo?: boolean;
  /** Momento de la foto de datos (ISO). */
  generado: string;
}

/** Cuántas posiciones se muestran arriba y abajo de mí fuera del top. */
export const VENTANA = 2;

function topN(limit: number | undefined): number {
  return Math.min(EXERCISE_LIMIT_MAX, Math.max(3, limit ?? FP_TOP_N));
}

/** Ids que se van a mostrar (top + mi zona): sólo de ellos se leen nombres y fotos. */
export function visibleUserIds(
  ranked: RankedAttempt[],
  viewerId: string,
  limit?: number,
): string[] {
  const n = topN(limit);
  const idx = ranked.findIndex((r) => r.userId === viewerId);
  const ids = ranked.slice(0, n).map((r) => r.userId);
  if (idx >= n)
    ranked.slice(Math.max(0, idx - VENTANA), idx + VENTANA + 1).forEach((r) => ids.push(r.userId));
  return [...new Set(ids)];
}

/** Arma la respuesta pública aplicando la regla de privacidad a cada fila. */
export function buildLeaderboard(opts: {
  module: ExerciseModule;
  exerciseId: string;
  ranked: RankedAttempt[];
  viewerId: string;
  limit?: number;
  identidades: Map<string, IdentidadComunidad>;
  fotos?: Map<string, string>;
  esAdmin: boolean;
  /** Mi mejor intento aunque no participe (p. ej. cuenta admin). */
  miMejorPropio?: RankAttempt | null;
  nowMs: number;
}): ExerciseLeaderboardData {
  const { ranked, viewerId, identidades } = opts;
  const fotos = opts.fotos ?? new Map<string, string>();
  const n = topN(opts.limit);
  const idx = ranked.findIndex((r) => r.userId === viewerId);
  const fila = (r: RankedAttempt): ExerciseRankingRow => ({
    ...identidadPublica(
      identidades.get(r.userId) ?? identidadPorDefecto(r.userId),
      viewerId,
      fotos,
    ),
    valor: r.score,
    posicion: r.posicion,
    fecha: r.date,
    durationSec: r.durationSec,
  });
  const top = ranked.slice(0, n).map(fila);
  const yo = idx >= n ? ranked.slice(Math.max(0, idx - VENTANA), idx + VENTANA + 1).map(fila) : [];
  const mio = idx >= 0 ? ranked[idx]! : null;
  const arriba = idx > 0 ? ranked[idx - 1]! : null;
  return {
    module: opts.module,
    exerciseId: opts.exerciseId,
    top,
    yo,
    total: ranked.length,
    miPosicion: mio ? mio.posicion : null,
    miMejor: mio ? mio.score : (opts.miMejorPropio?.score ?? null),
    faltan: mio && arriba ? Math.floor(arriba.score - mio.score) + 1 : null,
    posicionArriba: arriba ? arriba.posicion : null,
    esAdmin: opts.esAdmin,
    disponible: true,
    generado: new Date(opts.nowMs).toISOString(),
  };
}

/** Respuesta vacía para cuando no hay servidor o la nube no está lista. */
export function leaderboardNoDisponible(
  module: ExerciseModule,
  exerciseId: string,
): ExerciseLeaderboardData {
  return {
    module,
    exerciseId,
    top: [],
    yo: [],
    total: 0,
    miPosicion: null,
    miMejor: null,
    faltan: null,
    posicionArriba: null,
    esAdmin: false,
    disponible: false,
    generado: new Date().toISOString(),
  };
}
