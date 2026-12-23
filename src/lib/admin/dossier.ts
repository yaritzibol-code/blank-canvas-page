/**
 * Expediente del estudiante (panel admin) — lógica pura.
 *
 * El servidor (`admin-dossier.functions.ts`) lee con la llave de servicio las
 * colecciones de `user_state`, los eventos de pantalla y demás tablas de UN
 * estudiante y las pasa por `normalizeUserState` para recortar campos pesados
 * y acotar el tamaño. La UI usa el resto (tiempo por página, sesiones de
 * navegación, línea de tiempo unificada, KPIs) sobre ese payload.
 *
 * Sin dependencias de runtime: solo tipos. Así se prueba en Node
 * (`tests/admin-dossier.cjs`) y se puede importar tanto en servidor como en
 * cliente sin arrastrar el store ni el cliente de Supabase.
 */
import type {
  ActivityEvent,
  BitacoraEntry,
  ClaseProgress,
  FlashSession,
  PathyReportEntry,
  QuizAttempt,
  SimAttempt,
  TemaProgress,
} from "@/lib/store/types";
import type { AonSessionRecord } from "@/lib/store/aon";
import type { EnglishSessionRecord } from "@/lib/store/english";
import type { CompassSessionRecord } from "@/lib/store/compass";
import { rubricaAnterior } from "@/modules/rtari/debrief";
import { esExamenRtari, type RtariSessionRecord } from "@/lib/store/rtari";
import type { LibraryReadingProgress } from "@/lib/store/library-progress";

/* ───────────────────────────── Tipos del payload ───────────────────────────── */

export type DossierAon = Omit<AonSessionRecord, "raw" | "seed">;
export type DossierCompass = Omit<CompassSessionRecord, "input" | "raw" | "seed">;
export type DossierLibrary = Omit<LibraryReadingProgress, "visitedPages" | "bookmarks"> & {
  visited: number;
  bookmarks: number;
};

export interface DossierView {
  id: string;
  at: string;
  path: string;
  label: string;
  durationMs: number;
  sessionId: string | null;
}

export interface DossierSession {
  id: string;
  startedAt: string;
  lastSeenAt: string;
  endedAt: string | null;
  engagedMs: number;
  screenCount: number;
  device: string;
  entryLabel: string | null;
  exitLabel: string | null;
}

export interface DossierFp {
  id: string;
  at: string;
  amount: number;
  kind: string;
  label: string;
  activityType: string;
  ruleKey: string;
  detail: string | null;
  status: string;
}

export interface DossierRecording {
  id: string;
  at: string;
  durationSec: number;
  nivel: string | null;
  nivelGlobal: number | null;
  localSessionId: string | null;
  sessionId: string | null;
  audioUrl: string | null;
}

export interface DossierYaris {
  id: string;
  at: string;
  pregunta: string;
  respuesta: string;
  materia: string | null;
  fuente: string | null;
  seccion: string | null;
  success: boolean;
}

export interface DossierLogro {
  id: string;
  logroId: string;
  at: string;
}

export interface DossierLp {
  lpId: string;
  startedAt: string | null;
  updatedAt: string | null;
}

/** Parte del expediente que sale de `user_state`. */
export interface DossierState {
  quizzes: QuizAttempt[];
  sims: SimAttempt[];
  aon: DossierAon[];
  english: EnglishSessionRecord[];
  compass: DossierCompass[];
  rtari: RtariSessionRecord[];
  bitacora: BitacoraEntry[];
  pathy: PathyReportEntry[];
  flash: FlashSession[];
  clases: ClaseProgress[];
  temas: TemaProgress[];
  library: DossierLibrary[];
  lp: DossierLp[];
  logros: DossierLogro[];
  activityLog: ActivityEvent[];
  /** Segundos de estudio por día ("YYYY-MM-DD"). */
  studyDays: Record<string, number>;
  flashDominadas: number;
  flashRepasar: number;
  /** Colección → total real cuando se recortó la lista. */
  truncated: Record<string, number>;
}

export interface StudentDossier extends DossierState {
  userId: string;
  generatedAt: string;
  /** Desde cuándo se leyeron vistas de pantalla, sesiones y chats (ISO). */
  since: string;
  views: DossierView[];
  sessions: DossierSession[];
  fp: DossierFp[];
  recordings: DossierRecording[];
  yaris: DossierYaris[];
  /** Fuentes que fallaron (el resto del expediente sigue siendo válido). */
  errors: string[];
}

/* ───────────────────────────── Utilidades ───────────────────────────── */

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
const num = (v: unknown, fallback = 0): number =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
const validDate = (v: unknown): v is string =>
  typeof v === "string" && v.length >= 10 && !Number.isNaN(Date.parse(v));

/** Recorta un texto largo y marca el corte. */
export function clip(text: unknown, max: number): string {
  const s = typeof text === "string" ? text : "";
  return s.length > max ? `${s.slice(0, max).trimEnd()}…` : s;
}

/** Ordena por fecha (más nueva primero) y acota; anota el total si recortó. */
function newestFirst<T>(
  list: T[],
  dateOf: (x: T) => string,
  cap: number,
  name: string,
  truncated: Record<string, number>,
): T[] {
  const sorted = list.slice().sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
  if (sorted.length > cap) {
    truncated[name] = sorted.length;
    return sorted.slice(0, cap);
  }
  return sorted;
}

/** Límites por colección: suficientes para un expediente, acotados para el payload. */
export const DOSSIER_CAPS = {
  quiz_attempts: 400,
  sim_attempts: 200,
  aon_sessions: 400,
  english_sessions: 300,
  compass_sessions: 300,
  rtari_sessions: 100,
  rtari_turns: 300,
  rtari_turn_chars: 2000,
  bitacora: 400,
  bitacora_chars: 5000,
  pathy_reports: 100,
  flash_sessions: 500,
  clase_progress: 500,
  tema_progress: 1000,
  library_progress: 300,
  logros: 500,
  activity: 1000,
} as const;

/** Colecciones de `user_state` que lee el expediente. */
export const DOSSIER_COLLECTIONS = [
  "activity",
  "quiz_attempts",
  "sim_attempts",
  "tema_progress",
  "bitacora",
  "clase_progress",
  "library_progress",
  "flash_states",
  "flash_sessions",
  "pathy_reports",
  "rtari_sessions",
  "compass_sessions",
  "aon_sessions",
  "english_sessions",
  "lp_started",
  "lp_journey_state",
  "logros",
  "study_days",
] as const;

/**
 * Normaliza las filas de `user_state` de un estudiante.
 *
 * Solo conserva filas cuyo `userId` interno coincida (o falte): aunque la
 * consulta ya filtra por `user_id`, un arreglo mal mezclado nunca debe
 * filtrar datos de otra cuenta. Quita campos pesados (input crudo de
 * COMPASS, semillas, páginas visitadas) y acota textos y listas.
 */
export function normalizeUserState(
  userId: string,
  rows: readonly { collection: string; data: unknown }[],
): DossierState {
  const truncated: Record<string, number> = {};
  const byCol = new Map<string, Obj[]>();
  let studyDays: Record<string, number> = {};

  for (const r of rows) {
    if (r.collection === "study_days") {
      if (isObj(r.data)) {
        // Por si se guardó el mapa global { userId: { día: segs } }.
        const inner = isObj(r.data[userId]) ? (r.data[userId] as Obj) : r.data;
        const out: Record<string, number> = {};
        for (const [k, v] of Object.entries(inner)) {
          if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === "number" && v > 0) out[k] = v;
        }
        studyDays = { ...studyDays, ...out };
      }
      continue;
    }
    if (!Array.isArray(r.data)) continue;
    const mine = (r.data as unknown[]).filter(
      (x): x is Obj => isObj(x) && (x.userId === undefined || x.userId === userId),
    );
    byCol.set(r.collection, [...(byCol.get(r.collection) ?? []), ...mine]);
  }
  const col = (name: string) => byCol.get(name) ?? [];
  const dated = (name: string, field = "date") => col(name).filter((x) => validDate(x[field]));

  const quizzes = newestFirst(
    dated("quiz_attempts") as unknown as QuizAttempt[],
    (x) => x.date,
    DOSSIER_CAPS.quiz_attempts,
    "quiz_attempts",
    truncated,
  );
  const sims = newestFirst(
    dated("sim_attempts") as unknown as SimAttempt[],
    (x) => x.date,
    DOSSIER_CAPS.sim_attempts,
    "sim_attempts",
    truncated,
  );
  const aon = newestFirst(
    dated("aon_sessions").map((x) => {
      const { raw: _raw, seed: _seed, ...rest } = x;
      return rest as unknown as DossierAon;
    }),
    (x) => x.date,
    DOSSIER_CAPS.aon_sessions,
    "aon_sessions",
    truncated,
  );
  const english = newestFirst(
    dated("english_sessions") as unknown as EnglishSessionRecord[],
    (x) => x.date,
    DOSSIER_CAPS.english_sessions,
    "english_sessions",
    truncated,
  );
  const compass = newestFirst(
    dated("compass_sessions").map((x) => {
      const { input: _i, raw: _r, seed: _s, ...rest } = x;
      return rest as unknown as DossierCompass;
    }),
    (x) => x.date,
    DOSSIER_CAPS.compass_sessions,
    "compass_sessions",
    truncated,
  );
  const rtari = newestFirst(
    dated("rtari_sessions").map((x) => {
      const turns = Array.isArray(x.turns) ? (x.turns as unknown[]) : [];
      return {
        ...x,
        questionIds: Array.isArray(x.questionIds) ? x.questionIds : [],
        turns: turns
          .filter(isObj)
          .slice(0, DOSSIER_CAPS.rtari_turns)
          .map((t) => ({
            role: t.role === "examiner" ? "examiner" : "candidate",
            text: clip(t.text, DOSSIER_CAPS.rtari_turn_chars),
            at: num(t.at),
          })),
      } as unknown as RtariSessionRecord;
    }),
    (x) => x.date,
    DOSSIER_CAPS.rtari_sessions,
    "rtari_sessions",
    truncated,
  );
  const bitacora = newestFirst(
    dated("bitacora").map(
      (x) =>
        ({
          ...x,
          text: clip(x.text, DOSSIER_CAPS.bitacora_chars),
          pathyMsg: clip(x.pathyMsg, DOSSIER_CAPS.bitacora_chars),
          materias: Array.isArray(x.materias) ? x.materias : [],
        }) as unknown as BitacoraEntry,
    ),
    (x) => x.date,
    DOSSIER_CAPS.bitacora,
    "bitacora",
    truncated,
  );
  const pathy = newestFirst(
    dated("pathy_reports").map(
      (x) =>
        ({
          ...x,
          diagnostico: x.diagnostico == null ? null : clip(x.diagnostico, 3000),
          puntos: Array.isArray(x.puntos) ? x.puntos.slice(0, 10) : [],
          confusiones: Array.isArray(x.confusiones) ? x.confusiones.slice(0, 10) : [],
          acciones: Array.isArray(x.acciones) ? x.acciones.slice(0, 10) : [],
        }) as unknown as PathyReportEntry,
    ),
    (x) => x.date,
    DOSSIER_CAPS.pathy_reports,
    "pathy_reports",
    truncated,
  );
  const flash = newestFirst(
    dated("flash_sessions") as unknown as FlashSession[],
    (x) => x.date,
    DOSSIER_CAPS.flash_sessions,
    "flash_sessions",
    truncated,
  );
  const clases = newestFirst(
    dated("clase_progress", "updatedAt") as unknown as ClaseProgress[],
    (x) => x.updatedAt,
    DOSSIER_CAPS.clase_progress,
    "clase_progress",
    truncated,
  );
  const temas = newestFirst(
    dated("tema_progress", "fecha") as unknown as TemaProgress[],
    (x) => x.fecha,
    DOSSIER_CAPS.tema_progress,
    "tema_progress",
    truncated,
  );
  const library = newestFirst(
    dated("library_progress", "updatedAt").map((x) => {
      const { visitedPages, bookmarks, ...rest } = x;
      return {
        ...rest,
        visited: Array.isArray(visitedPages) ? visitedPages.length : 0,
        bookmarks: Array.isArray(bookmarks) ? bookmarks.length : 0,
      } as unknown as DossierLibrary;
    }),
    (x) => x.updatedAt,
    DOSSIER_CAPS.library_progress,
    "library_progress",
    truncated,
  );

  const lpMap = new Map<string, DossierLp>();
  for (const x of col("lp_started")) {
    const lpId = str(x.lpId);
    if (!lpId) continue;
    const prev = lpMap.get(lpId) ?? { lpId, startedAt: null, updatedAt: null };
    if (validDate(x.at) && (!prev.startedAt || x.at < prev.startedAt)) prev.startedAt = x.at;
    lpMap.set(lpId, prev);
  }
  for (const x of col("lp_journey_state")) {
    const lpId = str(x.lpId);
    if (!lpId) continue;
    const prev = lpMap.get(lpId) ?? { lpId, startedAt: null, updatedAt: null };
    if (validDate(x.updatedAt) && (!prev.updatedAt || x.updatedAt > prev.updatedAt))
      prev.updatedAt = x.updatedAt;
    lpMap.set(lpId, prev);
  }
  const lp = Array.from(lpMap.values()).sort((a, b) =>
    (b.updatedAt ?? b.startedAt ?? "").localeCompare(a.updatedAt ?? a.startedAt ?? ""),
  );

  const logros = newestFirst(
    dated("logros", "at").map((x) => ({
      id: str(x.id, `${str(x.logroId)}-${str(x.at)}`),
      logroId: str(x.logroId),
      at: str(x.at),
    })),
    (x) => x.at,
    DOSSIER_CAPS.logros,
    "logros",
    truncated,
  );
  const activityLog = newestFirst(
    dated("activity") as unknown as ActivityEvent[],
    (x) => x.date,
    DOSSIER_CAPS.activity,
    "activity",
    truncated,
  );

  let flashDominadas = 0;
  let flashRepasar = 0;
  for (const x of col("flash_states")) {
    if (x.state === "dominada") flashDominadas++;
    else if (x.state === "repasar") flashRepasar++;
  }

  return {
    quizzes,
    sims,
    aon,
    english,
    compass,
    rtari,
    bitacora,
    pathy,
    flash,
    clases,
    temas,
    library,
    lp,
    logros,
    activityLog,
    studyDays,
    flashDominadas,
    flashRepasar,
    truncated,
  };
}

/** Payload vacío (sin datos todavía). */
export function emptyDossier(userId: string, since: string): StudentDossier {
  return {
    ...normalizeUserState(userId, []),
    userId,
    generatedAt: new Date(0).toISOString(),
    since,
    views: [],
    sessions: [],
    fp: [],
    recordings: [],
    yaris: [],
    errors: [],
  };
}

/* ───────────────────────────── Formato ───────────────────────────── */

/** "45 s", "3 min 20 s", "1 h 05 min". */
export function fmtSecs(sec: number | null | undefined): string {
  if (typeof sec !== "number" || !Number.isFinite(sec) || sec < 0) return "—";
  const s = Math.round(sec);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} min ${String(s % 60).padStart(2, "0")} s` : `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}

/** Clave de día local "YYYY-MM-DD". */
export function dayKey(iso: string): string {
  const d = new Date(iso);
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const da = String(d.getDate()).padStart(2, "0");
  return `${y}-${mo}-${da}`;
}

/** "Hoy", "Ayer" o "martes 3 de diciembre de 2026". */
export function dayLabel(key: string, now: Date = new Date()): string {
  const today = dayKey(now.toISOString());
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (key === today) return "Hoy";
  if (key === dayKey(y.toISOString())) return "Ayer";
  const d = new Date(`${key}T12:00:00`);
  return d.toLocaleDateString("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

export type ScoreTone = "success" | "warning" | "danger" | "neutral";

/** Tono de una calificación 0-100 (cortes 80 / 60, como la auditoría). */
export function scoreTone(pct: number | null | undefined): ScoreTone {
  if (typeof pct !== "number" || !Number.isFinite(pct)) return "neutral";
  if (pct >= 80) return "success";
  if (pct >= 60) return "warning";
  return "danger";
}

/** Tono de un nivel OACI (4 = operacional). */
export function icaoTone(level: number | null | undefined): ScoreTone {
  if (typeof level !== "number") return "neutral";
  if (level >= 4) return "success";
  if (level === 3) return "warning";
  return "danger";
}

/* ───────────────────────────── Pantallas ───────────────────────────── */

/** Duración máxima que cuenta una sola vista (una pestaña olvidada no suma horas). */
export const VIEW_CAP_MS = 90 * 60 * 1000;

const SEGMENT_NAMES: Record<string, string> = {
  dashboard: "Dashboard",
  materias: "Materias",
  banco: "Banco",
  "linea-aerea": "Línea Aérea",
  estudiemos: "Estudiemos juntos",
  flashcards: "Flashcards",
  clases: "Clases",
  biblioteca: "Biblioteca",
  analisis: "Análisis",
  bitacora: "Bitácora",
  aon: "AON",
  ingles: "Inglés",
  compass: "COMPASS",
  rtari: "RTARI",
  comunidad: "Comunidad",
  yaris: "Yaris",
};

/** "meteorologia-aeronautica" → "Meteorologia aeronautica". */
export function humanizeSlug(slug: string): string {
  const s = decodeURIComponent(slug).replace(/[-_]+/g, " ").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : slug;
}

/** Ruta sin query, hash ni barra final. */
export function cleanPath(path: string): string {
  const p = (path || "/").split(/[?#]/)[0].replace(/\/+$/, "");
  return p || "/";
}

/**
 * Nombre legible de una pantalla. Usa la etiqueta que guardó el tracker y,
 * cuando la ruta es más específica que esa etiqueta (detalle de materia,
 * ejercicio, capítulo…), le añade el último tramo de la ruta.
 */
export function screenName(path: string, label: string | null | undefined): string {
  const p = cleanPath(path);
  const segs = p.split("/").filter(Boolean);
  const base =
    label && label !== p
      ? label
      : segs.length > 0
        ? segs.map((s) => SEGMENT_NAMES[s] ?? humanizeSlug(s)).join(" · ")
        : "Portada";
  if (!label || label === p || segs.length < 2) return base;
  const last = segs[segs.length - 1];
  const lastName = SEGMENT_NAMES[last] ?? humanizeSlug(last);
  return base.toLowerCase().includes(lastName.toLowerCase()) ? base : `${base} · ${lastName}`;
}

/** Sección (etiqueta del tracker) de una vista. */
export function sectionName(path: string, label: string | null | undefined): string {
  if (label && label !== cleanPath(path)) return label;
  const segs = cleanPath(path).split("/").filter(Boolean);
  if (segs.length === 0) return "Portada";
  // "/dashboard/aon" sin etiqueta del tracker → "AON", no "Dashboard".
  const s = segs[0] === "dashboard" && segs[1] ? segs[1] : segs[0];
  return SEGMENT_NAMES[s] ?? humanizeSlug(s);
}

export interface PageStat {
  key: string;
  name: string;
  /** Rutas distintas agrupadas (ejemplo). */
  paths: string[];
  visits: number;
  totalMs: number;
  avgMs: number;
  maxMs: number;
  lastAt: string;
  /** Vistas que pasaron del tope (pestaña olvidada). */
  capped: number;
}

/** Tiempo por pantalla (ruta exacta) o por sección (etiqueta). */
export function pageStats(
  views: readonly DossierView[],
  groupBy: "ruta" | "seccion" = "ruta",
  capMs: number = VIEW_CAP_MS,
): PageStat[] {
  const map = new Map<string, PageStat>();
  for (const v of views) {
    const path = cleanPath(v.path);
    const key = groupBy === "ruta" ? path : sectionName(v.path, v.label);
    const name = groupBy === "ruta" ? screenName(v.path, v.label) : key;
    const raw = Math.max(0, num(v.durationMs));
    const ms = Math.min(raw, capMs);
    const s = map.get(key) ?? {
      key,
      name,
      paths: [],
      visits: 0,
      totalMs: 0,
      avgMs: 0,
      maxMs: 0,
      lastAt: v.at,
      capped: 0,
    };
    s.visits++;
    s.totalMs += ms;
    s.maxMs = Math.max(s.maxMs, ms);
    if (raw > capMs) s.capped++;
    if (v.at > s.lastAt) s.lastAt = v.at;
    if (s.paths.length < 5 && !s.paths.includes(path)) s.paths.push(path);
    map.set(key, s);
  }
  return Array.from(map.values())
    .map((s) => ({ ...s, avgMs: s.visits ? Math.round(s.totalMs / s.visits) : 0 }))
    .sort((a, b) => b.totalMs - a.totalMs || b.visits - a.visits);
}

export interface ViewSession {
  id: string;
  start: string;
  end: string;
  totalMs: number;
  /** En orden cronológico. */
  views: DossierView[];
}

/**
 * Agrupa vistas consecutivas en sesiones de navegación: mismo `sessionId`
 * del tracker y sin huecos mayores a `gapMs` entre el fin de una vista y el
 * inicio de la siguiente. Devuelve las sesiones de la más nueva a la más vieja.
 */
export function groupViewSessions(
  views: readonly DossierView[],
  gapMs = 30 * 60 * 1000,
  capMs: number = VIEW_CAP_MS,
): ViewSession[] {
  const asc = views
    .filter((v) => validDate(v.at))
    .slice()
    .sort((a, b) => a.at.localeCompare(b.at));
  const out: ViewSession[] = [];
  let cur: ViewSession | null = null;
  let curSession: string | null = null;
  let curEnd = 0;
  for (const v of asc) {
    const t = Date.parse(v.at);
    const ms = Math.min(Math.max(0, num(v.durationMs)), capMs);
    const sameSession = cur && (v.sessionId ?? null) === curSession && t - curEnd <= gapMs;
    if (!cur || !sameSession) {
      cur = { id: `vs-${v.id}`, start: v.at, end: v.at, totalMs: 0, views: [] };
      curSession = v.sessionId ?? null;
      out.push(cur);
      curEnd = t;
    }
    cur.views.push(v);
    cur.totalMs += ms;
    curEnd = Math.max(curEnd, t + ms);
    cur.end = new Date(curEnd).toISOString();
  }
  return out.reverse();
}

/* ───────────────────────────── Línea de tiempo ───────────────────────────── */

export type DossierKind =
  | "paginas"
  | "quiz"
  | "sim"
  | "aon"
  | "ingles"
  | "compass"
  | "rtari"
  | "flash"
  | "clase"
  | "lp"
  | "biblioteca"
  | "bitacora"
  | "pathy"
  | "yaris"
  | "fp"
  | "logro"
  | "otros";

export const DOSSIER_KIND_LABEL: Record<DossierKind, string> = {
  paginas: "Páginas",
  quiz: "Cuestionarios",
  sim: "Simuladores",
  aon: "AON",
  ingles: "Inglés",
  compass: "COMPASS",
  rtari: "RTARI",
  flash: "Flashcards",
  clase: "Clases",
  lp: "Learning Paths",
  biblioteca: "Biblioteca",
  bitacora: "Bitácora",
  pathy: "Pathy",
  yaris: "Yaris",
  fp: "FlightPoints",
  logro: "Logros",
  otros: "Otros",
};

export type DossierDetail =
  | { kind: "paginas"; session: ViewSession }
  | { kind: "quiz"; rec: QuizAttempt }
  | { kind: "sim"; rec: SimAttempt }
  | { kind: "aon"; rec: DossierAon }
  | { kind: "ingles"; rec: EnglishSessionRecord }
  | { kind: "compass"; rec: DossierCompass }
  | { kind: "rtari"; rec: RtariSessionRecord; recording: DossierRecording | null }
  | { kind: "flash"; rec: FlashSession }
  | { kind: "clase"; rec: ClaseProgress }
  | { kind: "lp"; tema?: TemaProgress; lp?: DossierLp }
  | { kind: "biblioteca"; rec: DossierLibrary }
  | { kind: "bitacora"; rec: BitacoraEntry }
  | { kind: "pathy"; rec: PathyReportEntry }
  | { kind: "yaris"; rec: DossierYaris }
  | { kind: "fp"; rec: DossierFp }
  | { kind: "logro"; rec: DossierLogro }
  | { kind: "otros"; rec: ActivityEvent };

export interface DossierEntry {
  id: string;
  kind: DossierKind;
  at: string;
  title: string;
  subtitle?: string;
  durationSec: number | null;
  /** Calificación 0-100 (o nivel OACI en RTARI, ver `scoreText`). */
  score: number | null;
  scoreText: string | null;
  tone: ScoreTone;
  detail: DossierDetail;
  /** Agrupa intentos del mismo ejercicio/cuestionario (vista "Ejercicios"). */
  group?: string;
  groupLabel?: string;
  /** Texto en minúsculas para la búsqueda. */
  search: string;
}

/** Resolutores de nombres (la UI pasa los catálogos reales). */
export interface DossierNames {
  aon?: (id: string) => string | undefined;
  english?: (id: string) => string | undefined;
  compass?: (id: string) => string | undefined;
  materia?: (slug: string) => string | undefined;
  logro?: (id: string) => string | undefined;
  clase?: (id: string) => string | undefined;
  material?: (id: string) => string | undefined;
}

const pct = (c: number, t: number) => (t > 0 ? Math.round((c * 100) / t) : null);

function entry(
  e: Omit<DossierEntry, "search" | "tone"> & { tone?: ScoreTone; extra?: string },
): DossierEntry {
  const { extra, ...rest } = e;
  return {
    ...rest,
    tone: e.tone ?? scoreTone(e.score),
    search: [e.title, e.subtitle, e.scoreText, extra, DOSSIER_KIND_LABEL[e.kind]]
      .filter(Boolean)
      .join(" ")
      .toLowerCase(),
  };
}

/** "Examen", "Simulacro" o "Práctica nivel N" (modos de COMPASS). */
export function compassModeLabel(mode: string, level: number): string {
  if (mode === "examen") return "Examen";
  if (mode === "simulacro") return "Simulacro";
  return `Práctica nivel ${level}`;
}

/** Actividades del log genérico que no tienen colección propia. */
const OTROS_KINDS = new Set(["login", "upgrade_prompt", "upgrade_click"]);

/** Une todo el expediente en una sola línea de tiempo (más nuevo primero). */
export function buildTimeline(d: StudentDossier, names: DossierNames = {}): DossierEntry[] {
  const out: DossierEntry[] = [];
  const mat = (slug: string) => names.materia?.(slug) ?? humanizeSlug(slug);

  for (const s of groupViewSessions(d.views)) {
    const n = s.views.length;
    const sections = Array.from(new Set(s.views.map((v) => sectionName(v.path, v.label))));
    out.push(
      entry({
        id: s.id,
        kind: "paginas",
        at: s.start,
        title: `Navegación · ${n} ${n === 1 ? "pantalla" : "pantallas"}`,
        subtitle: sections.slice(0, 4).join(" · ") + (sections.length > 4 ? "…" : ""),
        durationSec: Math.round(s.totalMs / 1000),
        score: null,
        scoreText: null,
        tone: "neutral",
        detail: { kind: "paginas", session: s },
        extra: s.views.map((v) => `${v.label} ${v.path}`).join(" "),
      }),
    );
  }

  for (const q of d.quizzes) {
    const p = pct(num(q.correct), num(q.total));
    const materias = Array.isArray(q.materias) ? q.materias : [];
    out.push(
      entry({
        id: `quiz-${q.id}`,
        kind: "quiz",
        at: q.date,
        title: `Cuestionario · ${q.titulo || (materias.length ? materias.map(mat).join(", ") : "general")}`,
        group: `quiz:${q.titulo || materias.slice().sort().join(",") || "cuestionario"}`,
        groupLabel: q.titulo || (materias.length ? materias.map(mat).join(", ") : "Cuestionario"),
        subtitle: `${num(q.correct)}/${num(q.total)} correctas`,
        durationSec: q.durationMin ? Math.round(q.durationMin * 60) : null,
        score: p,
        scoreText: p === null ? null : `${p}%`,
        detail: { kind: "quiz", rec: q },
      }),
    );
  }

  for (const s of d.sims) {
    const score = Math.round(num(s.scorePct, pct(num(s.correct), num(s.total)) ?? 0));
    out.push(
      entry({
        id: `sim-${s.id}`,
        kind: "sim",
        at: s.date,
        title: "Simulador de examen",
        group: "sim",
        groupLabel: "Simulador de examen",
        subtitle: `${num(s.correct)}/${num(s.total)} correctas · ${s.passed ? "aprobado" : "no aprobado"}`,
        durationSec: num(s.durationSecs) || null,
        score,
        scoreText: `${score}%`,
        detail: { kind: "sim", rec: s },
      }),
    );
  }

  for (const a of d.aon) {
    const name = names.aon?.(a.exerciseId) ?? humanizeSlug(a.exerciseId);
    out.push(
      entry({
        id: `aon-${a.id}`,
        kind: "aon",
        at: a.date,
        title: `AON · ${name}`,
        group: `aon:${a.exerciseId}`,
        groupLabel: name,
        subtitle: `${a.mode === "exam" ? "Examen" : `Práctica nivel ${a.level}`} · nivel alcanzado ${a.levelReached} · precisión ${Math.round(num(a.accuracy))}%`,
        durationSec: num(a.durationSec) || null,
        score: Math.round(num(a.score)),
        scoreText: `${Math.round(num(a.score))}`,
        detail: { kind: "aon", rec: a },
      }),
    );
  }

  for (const e of d.english) {
    const name =
      e.exerciseId === "mock"
        ? "Full Mock Test"
        : (names.english?.(e.exerciseId) ?? humanizeSlug(e.exerciseId));
    out.push(
      entry({
        id: `eng-${e.id}`,
        kind: "ingles",
        at: e.date,
        title: `Inglés · ${name}`,
        group: `ingles:${e.exerciseId}`,
        groupLabel: name,
        subtitle: `${e.mode === "exam" ? "Examen" : `Práctica nivel ${e.level}`} · ${num(e.correct)}/${num(e.total)} correctas`,
        durationSec: num(e.durationSec) || null,
        score: Math.round(num(e.score)),
        scoreText: `${Math.round(num(e.score))}%`,
        detail: { kind: "ingles", rec: e },
      }),
    );
  }

  for (const c of d.compass) {
    const name = names.compass?.(c.moduleId) ?? humanizeSlug(c.moduleId);
    out.push(
      entry({
        id: `cps-${c.id}`,
        kind: "compass",
        at: c.date,
        title: `COMPASS · ${name}`,
        group: `compass:${c.moduleId}`,
        groupLabel: name,
        subtitle: `${compassModeLabel(c.mode, c.level)}${c.simulacroId && c.mode !== "simulacro" ? " · simulacro" : ""}`,
        durationSec: num(c.durationSec) || null,
        score: Math.round(num(c.score)),
        scoreText: `${Math.round(num(c.score))}`,
        detail: { kind: "compass", rec: c },
      }),
    );
  }

  const recBy = new Map<string, DossierRecording>();
  for (const r of d.recordings) {
    if (r.localSessionId) recBy.set(`l:${r.localSessionId}`, r);
    if (r.sessionId) recBy.set(`s:${r.sessionId}`, r);
  }
  const usedRec = new Set<string>();
  for (const r of d.rtari) {
    const recording =
      recBy.get(`l:${r.id}`) ??
      (r.serverSessionId ? recBy.get(`s:${r.serverSessionId}`) : undefined) ??
      null;
    if (recording) usedRec.add(recording.id);
    const lvl = typeof r.nivelGlobal === "number" ? r.nivelGlobal : null;
    const examen = esExamenRtari(r);
    const said = examen
      ? (r.clips ?? []).filter((c) => c.voz).length
      : (r.turns ?? []).filter((t) => t.role === "candidate").length;
    const estado = !r.debrief
      ? " · sin evaluación"
      : r.debrief.noEvaluable
        ? " · no evaluable"
        : rubricaAnterior(r.debrief)
          ? " · rúbrica anterior"
          : "";
    out.push(
      entry({
        id: `rtari-${r.id}`,
        kind: "rtari",
        at: r.date,
        title: examen
          ? "RTARI · examen de práctica"
          : `RTARI · entrevista ${r.nivel === "exigente" ? "exigente" : "estándar"}`,
        group: examen
          ? "rtari:examen"
          : `rtari:${r.nivel === "exigente" ? "exigente" : "estandar"}`,
        groupLabel: examen
          ? "Examen de práctica"
          : `Entrevista ${r.nivel === "exigente" ? "exigente" : "estándar"}`,
        subtitle: `${said} ${said === 1 ? "respuesta" : "respuestas"} del estudiante${recording?.audioUrl ? " · con audio" : ""}${estado}`,
        durationSec: num(r.durationSec) || null,
        score: lvl,
        scoreText: lvl === null ? null : `Nivel ${lvl}`,
        tone: icaoTone(lvl),
        detail: { kind: "rtari", rec: r, recording },
        extra: [
          ...(r.turns ?? []).map((t) => t.text),
          ...(examen ? (r.debrief?.items ?? []).map((x) => x.transcripcion) : []),
        ].join(" "),
      }),
    );
  }
  // Grabaciones sin entrevista sincronizada (p. ej. se cerró el navegador).
  for (const g of d.recordings) {
    if (usedRec.has(g.id)) continue;
    out.push(
      entry({
        id: `rtrec-${g.id}`,
        kind: "rtari",
        at: g.at,
        title: "RTARI · grabación",
        group: `rtari:${g.nivel === "examen" ? "examen" : g.nivel === "exigente" ? "exigente" : "estandar"}`,
        groupLabel:
          g.nivel === "examen"
            ? "Examen de práctica"
            : `Entrevista ${g.nivel === "exigente" ? "exigente" : "estándar"}`,
        subtitle: "Grabación sin transcripción sincronizada",
        durationSec: g.durationSec || null,
        score: g.nivelGlobal,
        scoreText: g.nivelGlobal === null ? null : `Nivel ${g.nivelGlobal}`,
        tone: icaoTone(g.nivelGlobal),
        detail: {
          kind: "rtari",
          rec: {
            id: g.id,
            userId: d.userId,
            date: g.at,
            durationSec: g.durationSec,
            ...(g.nivel === "examen" ? { modo: "examen" as const } : {}),
            nivel: g.nivel === "exigente" ? "exigente" : "estandar",
            voice: "marin",
            questionIds: [],
            turns: [],
            debrief: null,
            nivelGlobal: g.nivelGlobal,
          },
          recording: g,
        },
      }),
    );
  }

  for (const f of d.flash) {
    const p = pct(num(f.knew), num(f.total));
    out.push(
      entry({
        id: `flash-${f.id}`,
        kind: "flash",
        at: f.date,
        title: `Flashcards · ${f.tema || mat(f.materia)}`,
        subtitle: `${num(f.knew)} sabía · ${num(f.review)} a repasar · ${mat(f.materia)}`,
        durationSec: null,
        score: p,
        scoreText: p === null ? null : `${p}%`,
        detail: { kind: "flash", rec: f },
      }),
    );
  }

  for (const c of d.clases) {
    const p = Math.round(num(c.pctVisto));
    out.push(
      entry({
        id: `clase-${c.claseId}-${c.updatedAt}`,
        kind: "clase",
        at: c.updatedAt,
        title: `Clase · ${names.clase?.(c.claseId) ?? humanizeSlug(c.claseId)}`,
        subtitle: `${p}% visto${c.completada ? " · completada" : ""}`,
        durationSec: num(c.tiempoVistoSecs) || null,
        score: p,
        scoreText: `${p}% visto`,
        tone: c.completada ? "success" : p >= 50 ? "warning" : "neutral",
        detail: { kind: "clase", rec: c },
      }),
    );
  }

  for (const t of d.temas) {
    out.push(
      entry({
        id: `tema-${t.temaId}-${t.fecha}`,
        kind: "lp",
        at: t.fecha,
        title: `Tema · ${humanizeSlug(t.temaId)}`,
        subtitle: `${t.completado ? "Completado" : "En curso"}${t.dificultad ? ` · dificultad percibida ${t.dificultad}/5` : ""}`,
        durationSec: null,
        score: null,
        scoreText: t.completado ? "Completado" : null,
        tone: t.completado ? "success" : "neutral",
        detail: { kind: "lp", tema: t },
      }),
    );
  }
  for (const l of d.lp) {
    const at = l.updatedAt ?? l.startedAt;
    if (!at) continue;
    out.push(
      entry({
        id: `lp-${l.lpId}`,
        kind: "lp",
        at,
        title: `Learning Path · ${humanizeSlug(l.lpId)}`,
        subtitle: l.updatedAt
          ? `Último avance guardado${l.startedAt ? ` · iniciado ${l.startedAt.slice(0, 10)}` : ""}`
          : "Iniciado",
        durationSec: null,
        score: null,
        scoreText: null,
        tone: "neutral",
        detail: { kind: "lp", lp: l },
      }),
    );
  }

  for (const b of d.library) {
    const p = pct(num(b.furthestPage), num(b.totalPages));
    out.push(
      entry({
        id: `lib-${b.materialId}`,
        kind: "biblioteca",
        at: b.updatedAt,
        title: `Biblioteca · ${names.material?.(b.materialId) ?? humanizeSlug(b.materialId)}`,
        subtitle: `Página ${num(b.lastPage)} de ${num(b.totalPages)} · ${num(b.visited)} páginas vistas`,
        durationSec: null,
        score: p,
        scoreText: p === null ? null : `${p}% leído`,
        tone: "neutral",
        detail: { kind: "biblioteca", rec: b },
      }),
    );
  }

  for (const b of d.bitacora) {
    out.push(
      entry({
        id: `bit-${b.id}`,
        kind: "bitacora",
        at: b.date,
        title: `Bitácora · ${b.moodLabel || "entrada"}`,
        subtitle: `Motivación ${num(b.motiv)}/5 · concentración ${num(b.conc)}/5${num(b.conf) ? ` · confianza ${num(b.conf)}/5` : ""}`,
        durationSec: null,
        score: null,
        scoreText: b.emotionIcon || null,
        tone: "neutral",
        detail: { kind: "bitacora", rec: b },
        extra: `${b.text} ${b.pathyMsg} ${(b.materias ?? []).join(" ")}`,
      }),
    );
  }

  for (const p of d.pathy) {
    const score = Math.round(num(p.scorePct));
    out.push(
      entry({
        id: `pathy-${p.id}`,
        kind: "pathy",
        at: p.date,
        title: `Informe de Pathy · ${p.titulo || p.origen}`,
        subtitle: `${num(p.answered)} respondidas · ${num(p.wrong)} errores`,
        durationSec: null,
        score,
        scoreText: `${score}%`,
        detail: { kind: "pathy", rec: p },
        extra: p.diagnostico ?? "",
      }),
    );
  }

  for (const y of d.yaris) {
    out.push(
      entry({
        id: `yaris-${y.id}`,
        kind: "yaris",
        at: y.at,
        title: `Yaris · ${clip(y.pregunta.replace(/\s+/g, " "), 90) || "pregunta"}`,
        subtitle: [y.materia ? mat(y.materia) : null, y.seccion, y.success ? null : "con error"]
          .filter(Boolean)
          .join(" · "),
        durationSec: null,
        score: null,
        scoreText: null,
        tone: y.success ? "neutral" : "danger",
        detail: { kind: "yaris", rec: y },
        extra: y.respuesta,
      }),
    );
  }

  for (const f of d.fp) {
    out.push(
      entry({
        id: `fp-${f.id}`,
        kind: "fp",
        at: f.at,
        title: `FlightPoints · ${f.label || f.ruleKey}`,
        subtitle: [f.activityType, f.status !== "posted" ? f.status : null, f.detail]
          .filter(Boolean)
          .join(" · "),
        durationSec: null,
        score: null,
        scoreText: `${f.amount > 0 ? "+" : ""}${f.amount} FP`,
        tone: f.amount > 0 ? "success" : f.amount < 0 ? "danger" : "neutral",
        detail: { kind: "fp", rec: f },
      }),
    );
  }

  for (const l of d.logros) {
    out.push(
      entry({
        id: `logro-${l.id}`,
        kind: "logro",
        at: l.at,
        title: `Logro · ${names.logro?.(l.logroId) ?? humanizeSlug(l.logroId)}`,
        durationSec: null,
        score: null,
        scoreText: null,
        tone: "success",
        detail: { kind: "logro", rec: l },
      }),
    );
  }

  for (const a of d.activityLog) {
    if (!OTROS_KINDS.has(a.kind)) continue;
    out.push(
      entry({
        id: `act-${a.id}`,
        kind: "otros",
        at: a.date,
        title:
          a.kind === "login"
            ? "Inicio de sesión"
            : a.kind === "upgrade_click"
              ? `Clic en mejorar plan${a.label ? ` · ${a.label}` : ""}`
              : `Vio invitación a Pro${a.label ? ` · ${a.label}` : ""}`,
        durationSec: null,
        score: null,
        scoreText: null,
        tone: "neutral",
        detail: { kind: "otros", rec: a },
      }),
    );
  }

  return out.filter((e) => validDate(e.at)).sort((a, b) => b.at.localeCompare(a.at));
}

export interface TimelineFilter {
  kinds?: ReadonlySet<DossierKind> | null;
  q?: string;
  sinceMs?: number | null;
}

export function filterTimeline(
  entries: readonly DossierEntry[],
  f: TimelineFilter,
): DossierEntry[] {
  const q = (f.q ?? "").trim().toLowerCase();
  const words = q ? q.split(/\s+/) : [];
  return entries.filter(
    (e) =>
      (!f.kinds || f.kinds.size === 0 || f.kinds.has(e.kind)) &&
      (!f.sinceMs || Date.parse(e.at) >= f.sinceMs) &&
      words.every((w) => e.search.includes(w)),
  );
}

export interface DayGroup {
  day: string;
  entries: DossierEntry[];
  /** Suma de duraciones conocidas del día (s). */
  totalSec: number;
}

/** Agrupa por día local, manteniendo el orden recibido. */
export function groupByDay(entries: readonly DossierEntry[]): DayGroup[] {
  const out: DayGroup[] = [];
  let cur: DayGroup | null = null;
  for (const e of entries) {
    const day = dayKey(e.at);
    if (!cur || cur.day !== day) {
      cur = { day, entries: [], totalSec: 0 };
      out.push(cur);
    }
    cur.entries.push(e);
    cur.totalSec += e.durationSec ?? 0;
  }
  return out;
}

export function countByKind(
  entries: readonly DossierEntry[],
): Partial<Record<DossierKind, number>> {
  const out: Partial<Record<DossierKind, number>> = {};
  for (const e of entries) out[e.kind] = (out[e.kind] ?? 0) + 1;
  return out;
}

/* ───────────────────────────── KPIs ───────────────────────────── */

export interface DossierKpis {
  /** Tiempo con la pestaña visible (sesiones del tracker), ms. */
  engagedMs: number;
  /** Tiempo en pantallas (suma de vistas, con tope por vista), ms. */
  screenMs: number;
  /** Segundos de estudio registrados por la app (study_days). */
  studySec: number;
  sessions: number;
  activeDays: number;
  lastActivity: string | null;
  quizCount: number;
  quizAvg: number | null;
  simCount: number;
  simBest: number | null;
  simAvg: number | null;
  answered: number;
  aonCount: number;
  aonAvg: number | null;
  englishCount: number;
  englishAvg: number | null;
  compassCount: number;
  compassAvg: number | null;
  rtariCount: number;
  rtariLast: number | null;
  rtariBest: number | null;
  /** Serie diaria de minutos (últimos `sparkDays` días) para mini-gráfica. */
  dailyMinutes: number[];
}

const avg = (xs: number[]) =>
  xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
const inWin = (iso: string, since: number | null) => !since || Date.parse(iso) >= since;

/** KPIs del expediente en la ventana `sinceMs` (null = todo). */
export function dossierKpis(
  d: StudentDossier,
  entries: readonly DossierEntry[],
  sinceMs: number | null,
  now: number = Date.now(),
  sparkDays = 30,
): DossierKpis {
  const quiz = d.quizzes.filter((q) => inWin(q.date, sinceMs));
  const sims = d.sims.filter((s) => inWin(s.date, sinceMs));
  const aon = d.aon.filter((s) => inWin(s.date, sinceMs));
  const eng = d.english.filter((s) => inWin(s.date, sinceMs));
  const cps = d.compass.filter((s) => inWin(s.date, sinceMs));
  const rt = d.rtari.filter((s) => inWin(s.date, sinceMs));
  const views = d.views.filter((v) => inWin(v.at, sinceMs));
  const sessions = d.sessions.filter((s) => inWin(s.startedAt, sinceMs));
  const win = entries.filter((e) => inWin(e.at, sinceMs));

  const days = new Set<string>(win.map((e) => dayKey(e.at)));
  let studySec = 0;
  for (const [k, v] of Object.entries(d.studyDays)) {
    if (!sinceMs || Date.parse(`${k}T23:59:59`) >= sinceMs) {
      studySec += v;
      if (v > 0) days.add(k);
    }
  }

  const quizPcts = quiz.map((q) => pct(num(q.correct), num(q.total))).filter((x) => x !== null);
  const simPcts = sims.map((s) => Math.round(num(s.scorePct)));
  const niveles = rt.map((r) => r.nivelGlobal).filter((n): n is number => typeof n === "number");

  // Minutos por día para la mini-gráfica: vistas de pantalla (con tope) o,
  // si no hay tracker, segundos de estudio de la app.
  const perDay = new Map<string, number>();
  for (const v of d.views)
    perDay.set(
      dayKey(v.at),
      (perDay.get(dayKey(v.at)) ?? 0) + Math.min(num(v.durationMs), VIEW_CAP_MS) / 60000,
    );
  if (perDay.size === 0) for (const [k, v] of Object.entries(d.studyDays)) perDay.set(k, v / 60);
  const dailyMinutes: number[] = [];
  for (let i = sparkDays - 1; i >= 0; i--) {
    const k = dayKey(new Date(now - i * 86400000).toISOString());
    dailyMinutes.push(Math.round(perDay.get(k) ?? 0));
  }

  return {
    engagedMs: sessions.reduce((a, s) => a + num(s.engagedMs), 0),
    screenMs: views.reduce((a, v) => a + Math.min(num(v.durationMs), VIEW_CAP_MS), 0),
    studySec,
    sessions: sessions.length,
    activeDays: days.size,
    lastActivity: entries[0]?.at ?? null,
    quizCount: quiz.length,
    quizAvg: avg(quizPcts as number[]),
    simCount: sims.length,
    simBest: simPcts.length ? Math.max(...simPcts) : null,
    simAvg: avg(simPcts),
    answered:
      quiz.reduce((a, q) => a + num(q.total), 0) +
      sims.reduce((a, s) => a + num(s.answered, num(s.total)), 0),
    aonCount: aon.length,
    aonAvg: avg(aon.map((s) => num(s.score))),
    englishCount: eng.length,
    englishAvg: avg(eng.map((s) => num(s.score))),
    compassCount: cps.length,
    compassAvg: avg(cps.map((s) => num(s.score))),
    rtariCount: rt.length,
    rtariLast: rt.find((r) => typeof r.nivelGlobal === "number")?.nivelGlobal ?? null,
    rtariBest: niveles.length ? Math.max(...niveles) : null,
    dailyMinutes,
  };
}

/* ───────────────────────────── Intentos → auditoría ───────────────────────────── */

/** Ruta de un intento según sus respuestas (igual que `audit.functions`). */
export function attemptTrack(
  answers: readonly { fuente?: string }[] | undefined,
): "ciaac" | "la" | "mixto" {
  let la = 0;
  let ciaac = 0;
  for (const a of answers ?? []) {
    if (a?.fuente) la++;
    else ciaac++;
  }
  if (la > 0 && ciaac > 0) return "mixto";
  return la > 0 ? "la" : "ciaac";
}

/**
 * Las mismas cifras que `studentStats` (store local) pero calculadas sobre el
 * expediente del servidor, para que la pestaña Actividad del perfil admin no
 * dependa de datos que el navegador de la admin no tiene.
 */
export function dossierStudyStats(d: DossierState) {
  let c = 0;
  let t = 0;
  let answered = 0;
  for (const q of d.quizzes) {
    c += num(q.correct);
    t += num(q.total);
    answered += num(q.total);
  }
  for (const s of d.sims) {
    c += num(s.correct);
    t += num(s.total);
    answered += num(s.answered, num(s.total));
  }
  const simPcts = d.sims.map((s) => Math.round(num(s.scorePct)));
  const studySec = Object.values(d.studyDays).reduce((a, v) => a + v, 0);
  return {
    quizCount: d.quizzes.length,
    simCount: d.sims.length,
    avgScore: t > 0 ? Math.round((c / t) * 100) : null,
    answered,
    bestSim: simPcts.length ? Math.max(...simPcts) : null,
    studyHours: Math.round(studySec / 3600),
    temasDone: d.temas.filter((x) => x.completado).length,
    clasesVistas: d.clases.filter((x) => x.completada).length,
    flashDominadas: d.flashDominadas,
  };
}

/* ───────────────────────────── Fechas consistentes ───────────────────────────── */

/** "hoy 18:02", "ayer 09:15", "3 dic 18:02" o "3 dic 2025 18:02". */
export function fmtWhen(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso || Number.isNaN(Date.parse(iso))) return "—";
  const d = new Date(iso);
  const t = d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });
  const k = dayKey(iso);
  if (k === dayKey(now.toISOString())) return `hoy ${t}`;
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (k === dayKey(y.toISOString())) return `ayer ${t}`;
  const date = d
    .toLocaleDateString("es-MX", {
      day: "numeric",
      month: "short",
      ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
    })
    .replace(/\./g, "");
  return `${date} ${t}`;
}

/* ───────────────────────────── Ejercicios por módulo ───────────────────────────── */

export interface ExerciseRow {
  key: string;
  label: string;
  kind: DossierKind;
  /** Intentos del más nuevo al más viejo. */
  attempts: DossierEntry[];
  count: number;
  best: number | null;
  last: number | null;
  avg: number | null;
  /** Calificaciones en orden cronológico (últimas 20) para la mini-gráfica. */
  series: number[];
  lastAt: string;
  /** Diferencia entre el último intento y el promedio de los anteriores. */
  trend: number | null;
}

/** Agrupa las entradas con `group` (ejercicio, cuestionario…) y resume cada una. */
export function exerciseRows(
  entries: readonly DossierEntry[],
  kinds: readonly DossierKind[],
): ExerciseRow[] {
  const map = new Map<string, DossierEntry[]>();
  for (const e of entries) {
    if (!e.group || !kinds.includes(e.kind)) continue;
    map.set(e.group, [...(map.get(e.group) ?? []), e]);
  }
  const rows: ExerciseRow[] = [];
  for (const [key, list] of map) {
    const attempts = list.slice().sort((a, b) => b.at.localeCompare(a.at));
    const scores = attempts.map((a) => a.score).filter((x): x is number => typeof x === "number");
    const prev = scores.slice(1);
    rows.push({
      key,
      label: attempts[0].groupLabel ?? attempts[0].title,
      kind: attempts[0].kind,
      attempts,
      count: attempts.length,
      best: scores.length ? Math.max(...scores) : null,
      last: scores[0] ?? null,
      avg: avg(scores),
      series: scores.slice(0, 20).reverse(),
      lastAt: attempts[0].at,
      trend: scores.length >= 2 && prev.length ? scores[0] - (avg(prev) ?? 0) : null,
    });
  }
  return rows.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}
