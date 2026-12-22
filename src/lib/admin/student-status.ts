/**
 * Panel admin — clasificación de estudiantes y contadores del tablero.
 *
 * Funciones puras (sin store, sin red) para poder probarlas con node
 * (`tests/admin-student-status.cjs`). Toda etiqueta de plan/estado que el
 * panel muestre sale de aquí, así la lista, el perfil y el resumen dicen lo
 * mismo y usan la MISMA regla de Pro que la app:
 *
 *   Pro = admin  ||  suscripción vigente en Stripe  ||  hasPaidAccess(perfil)
 *
 * (`loadRouteProfile` en el servidor, `isPaid` en el navegador). La suscripción
 * vigente replica `has_active_subscription`: status active/trialing con periodo
 * sin vencer, o `canceled` con periodo pagado aún vigente. `past_due` NO cuenta.
 */
import { hasPaidAccess } from "@/lib/access";
import { ACCESS_COUPONS } from "@/lib/coupons";
import { isFreeTrial } from "@/lib/free-trial";
import {
  isEnrollmentWaived,
  PRO_ANNUAL_FALLBACK,
  PRO_MONTHLY_FALLBACK,
  type PlanPrice,
} from "@/lib/pricing";

const DAY = 86_400_000;
/** Zona horaria del negocio: los "hoy" y "esta semana" del panel son de CDMX. */
export const ADMIN_TIMEZONE = "America/Mexico_City";

/* ───────────────────────── Tipos de entrada ───────────────────────── */

/** Lo que el panel necesita de un perfil (`profiles.data` + rol). */
export interface StudentLike {
  id: string;
  role?: string;
  plan?: unknown;
  planNombre?: unknown;
  accessStatus?: unknown;
  accessStart?: unknown;
  accessEnd?: unknown;
  inscripcionPagada?: unknown;
  cupones?: unknown;
  createdAt?: unknown;
  lastAccess?: unknown;
  deactivatedAt?: unknown;
}

/** Fila de `subscriptions` tal como la entrega `adminStudentSubscriptions`. */
export interface SubscriptionRow {
  user_id: string;
  status: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean | null;
  price_id: string | null;
  created_at: string | null;
}

/** Resumen de las suscripciones de UNA cuenta (puede tener varias filas). */
export interface SubscriptionSummary {
  /** Igual que `has_active_subscription`: alguna fila da Pro ahora. */
  grantsPro: boolean;
  /** Fila más reciente (la que se muestra). */
  status: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  priceId: string | null;
  /** Número de filas de suscripción de la cuenta. */
  rows: number;
}

/** ¿Esta fila de suscripción da Pro ahora? (réplica de `has_active_subscription`). */
export function subscriptionRowGrantsPro(
  row: Pick<SubscriptionRow, "status" | "current_period_end">,
  now: number = Date.now(),
): boolean {
  const end = row.current_period_end ? Date.parse(row.current_period_end) : null;
  const vigente = end === null || (Number.isFinite(end) && end > now);
  if (row.status === "active" || row.status === "trialing") return vigente;
  if (row.status === "canceled") return end !== null && Number.isFinite(end) && end > now;
  return false;
}

/**
 * Agrupa las filas de `subscriptions` por cuenta. Una cuenta con varias filas
 * (renovó, cambió de plan) cuenta UNA vez.
 */
export function summarizeSubscriptions(
  rows: readonly SubscriptionRow[],
  now: number = Date.now(),
): Map<string, SubscriptionSummary> {
  const byUser = new Map<string, SubscriptionRow[]>();
  for (const r of rows) {
    if (!r || !r.user_id) continue;
    const list = byUser.get(r.user_id) ?? [];
    list.push(r);
    byUser.set(r.user_id, list);
  }
  const out = new Map<string, SubscriptionSummary>();
  for (const [userId, list] of byUser) {
    const sorted = list
      .slice()
      .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
    const latest = sorted[0];
    const vigente = sorted.find((r) => subscriptionRowGrantsPro(r, now));
    const shown = vigente ?? latest;
    out.set(userId, {
      grantsPro: Boolean(vigente),
      status: shown.status,
      currentPeriodEnd: shown.current_period_end,
      cancelAtPeriodEnd: Boolean(shown.cancel_at_period_end),
      priceId: shown.price_id,
      rows: list.length,
    });
  }
  return out;
}

/* ───────────────────────── Clasificación ───────────────────────── */

/**
 * Segmentos de la lista de estudiantes. Son excluyentes: cada cuenta cae en
 * exactamente uno, en este orden de prioridad.
 */
export type StudentSegment =
  | "admin"
  | "pro_stripe"
  | "pro_admin"
  | "pro_sin_verificar"
  | "prueba_activa"
  | "prueba_vencida"
  | "cancelado_vencido"
  | "basica";

/** De dónde sale el acceso Pro (o por qué no lo tiene). */
export type AccessSource =
  | "admin_rol"
  | "stripe"
  | "admin_grant"
  | "cupon"
  | "prueba_3d"
  | "prueba_admin"
  | "perfil"
  | "ninguno";

export const SEGMENT_LABEL: Record<StudentSegment, string> = {
  admin: "Administración",
  pro_stripe: "Pro · Stripe",
  pro_admin: "Pro · otorgado por admin",
  pro_sin_verificar: "Pro · sin suscripción verificada",
  prueba_activa: "Prueba activa",
  prueba_vencida: "Prueba vencida",
  cancelado_vencido: "Cancelado / vencido",
  basica: "Básica",
};

/** Colores del set único de badges del panel. */
export const SEGMENT_COLOR: Record<StudentSegment, string> = {
  admin: "#C7A052",
  pro_stripe: "#2ecc71",
  pro_admin: "#E2C990",
  pro_sin_verificar: "#f39c12",
  prueba_activa: "#a98be0",
  prueba_vencida: "#e67e22",
  cancelado_vencido: "#e74c3c",
  basica: "#93A4BF",
};

export const SOURCE_LABEL: Record<AccessSource, string> = {
  admin_rol: "Rol de administración (acceso total y bypass de mantenimiento)",
  stripe: "Suscripción de Stripe",
  admin_grant: "Otorgado por la administración",
  cupon: "Cupón 14FLYFREE",
  prueba_3d: "Prueba gratis de 3 días",
  prueba_admin: "Prueba asignada por la administración",
  perfil: "Perfil marcado Pro, sin suscripción de Stripe verificada",
  ninguno: "Gratis (sin acceso Pro)",
};

/** Filtros de la lista: el segmento + agrupaciones útiles. */
export const SEGMENT_FILTERS: { value: StudentSegment | "todos" | "pro"; label: string }[] = [
  { value: "todos", label: "Todos los planes" },
  { value: "pro", label: "Con acceso Pro (cualquier fuente)" },
  { value: "basica", label: SEGMENT_LABEL.basica },
  { value: "pro_stripe", label: SEGMENT_LABEL.pro_stripe },
  { value: "pro_admin", label: SEGMENT_LABEL.pro_admin },
  { value: "pro_sin_verificar", label: SEGMENT_LABEL.pro_sin_verificar },
  { value: "prueba_activa", label: "Prueba gratis activa" },
  { value: "prueba_vencida", label: SEGMENT_LABEL.prueba_vencida },
  { value: "cancelado_vencido", label: SEGMENT_LABEL.cancelado_vencido },
];

export interface StudentClassification {
  segment: StudentSegment;
  source: AccessSource;
  /** Misma regla que la app: ¿hoy tiene funciones Pro? */
  isPro: boolean;
  label: string;
  color: string;
  /** Vencimiento relevante (perfil o periodo de Stripe), ISO o null. */
  endsAt: string | null;
  /** Días restantes hasta `endsAt` (negativo = ya pasó; null = sin fecha). */
  daysLeft: number | null;
  /** Avisos de datos inconsistentes que la admin debería revisar. */
  warnings: string[];
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** Días (redondeados hacia arriba) entre `now` y `iso`. */
export function daysUntil(iso: unknown, now: number = Date.now()): number | null {
  if (typeof iso !== "string" || !iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return Math.ceil((t - now) / DAY);
}

/** Códigos de cupón de acceso (vigentes y heredados como YARIS). */
export function accessCouponCodes(): string[] {
  return ACCESS_COUPONS.flatMap((c) => [c.code, ...(c.previousCodes ?? [])]);
}

export interface CouponRedemption {
  code: string;
  redeemedAt: string | null;
  days: number | null;
  /** Código anterior de la misma promoción (YARIS → 14FLYFREE). */
  legacy: boolean;
}

/** Cupones canjeados guardados en `profiles.data.cupones`. */
export function couponRedemptions(u: object): CouponRedemption[] {
  const raw = (u as StudentLike).cupones;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  const legacy = new Set(ACCESS_COUPONS.flatMap((c) => c.previousCodes ?? []));
  return Object.entries(raw as Record<string, unknown>)
    .filter(([, v]) => Boolean(v))
    .map(([code, v]) => {
      const d = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
      return {
        code,
        redeemedAt: typeof d.canjeadoEn === "string" ? d.canjeadoEn : null,
        days: typeof d.dias === "number" ? d.dias : null,
        legacy: legacy.has(code),
      };
    })
    .sort((a, b) => String(b.redeemedAt ?? "").localeCompare(String(a.redeemedAt ?? "")));
}

function usedAccessCoupon(u: StudentLike): boolean {
  const codes = new Set(accessCouponCodes());
  return couponRedemptions(u).some((c) => codes.has(c.code));
}

/**
 * Clasifica una cuenta.
 *
 * @param sub  Resumen de Stripe de la cuenta. `null` = se consultó y no tiene
 *             suscripción; `undefined` = no se pudo consultar (modo demo, error):
 *             entonces nunca se afirma "Stripe" ni "sin Stripe".
 */
export function classifyStudent(
  u: StudentLike,
  sub: SubscriptionSummary | null | undefined,
  now: number = Date.now(),
): StudentClassification {
  const status = str(u.accessStatus) || "activo";
  const paidProfile = hasPaidAccess(u, now);
  const warnings: string[] = [];
  const profileEnd = str(u.accessEnd) || null;

  const make = (
    segment: StudentSegment,
    source: AccessSource,
    isPro: boolean,
    endsAt: string | null,
  ): StudentClassification => ({
    segment,
    source,
    isPro,
    label: SEGMENT_LABEL[segment],
    color: SEGMENT_COLOR[segment],
    endsAt,
    daysLeft: daysUntil(endsAt, now),
    warnings,
  });

  if (u.role === "admin") return make("admin", "admin_rol", true, null);

  if (sub?.grantsPro) {
    if (u.plan !== "paga")
      warnings.push("Stripe tiene una suscripción vigente pero el perfil dice Básica.");
    if (sub.status === "canceled")
      warnings.push("Suscripción cancelada: conserva Pro hasta el fin del periodo pagado.");
    return make("pro_stripe", "stripe", true, sub.currentPeriodEnd);
  }
  if (sub && sub.status === "past_due")
    warnings.push(
      "Pago vencido en Stripe (past_due): la app ya no lo cuenta como suscripción vigente.",
    );

  if (status === "prueba") {
    const source: AccessSource = isFreeTrial(u)
      ? "prueba_3d"
      : usedAccessCoupon(u)
        ? "cupon"
        : "prueba_admin";
    if (u.plan === "paga" && paidProfile) return make("prueba_activa", source, true, profileEnd);
    return make("prueba_vencida", source, false, profileEnd);
  }

  if (status === "extendido" && paidProfile) {
    const d = daysUntil(profileEnd, now);
    if (d !== null && d <= 0)
      warnings.push(
        "El acceso extendido ya pasó su vencimiento, pero la app lo sigue tratando como Pro hasta que la administración lo cambie.",
      );
    return make("pro_admin", "admin_grant", true, profileEnd);
  }

  if (paidProfile) {
    // plan "paga" con estado "activo": el estado que escribe el webhook de Stripe.
    if (sub === null)
      warnings.push(
        "El perfil dice Pro activo pero no hay suscripción de Stripe. La app le da Pro igual; revisa si debe ser 'extendido' o Básica.",
      );
    return make("pro_sin_verificar", "perfil", true, profileEnd);
  }

  if (["cancelado", "vencido", "pausado"].includes(status) || u.plan === "paga")
    return make("cancelado_vencido", "ninguno", false, profileEnd);

  return make("basica", "ninguno", false, null);
}

/** Etiqueta corta del estado guardado (`accessStatus`), sin interpretar. */
export const ACCESS_STATUS_LABEL: Record<string, string> = {
  activo: "Activo",
  vencido: "Vencido",
  pausado: "Pausado",
  extendido: "Extendido",
  prueba: "Prueba",
  cancelado: "Cancelado",
};

/**
 * Estado que debe escribir la administración al activar/reactivar o asignar
 * un plan a mano. "activo" es el estado de Stripe; un Pro dado por la admin es
 * "extendido" (como `adminGrantPro`), para que el panel distinga la fuente.
 */
export function adminAccessStatusFor(
  planTier: string,
  isTrial = false,
): "activo" | "extendido" | "prueba" {
  if (isTrial) return "prueba";
  return planTier === "paga" ? "extendido" : "activo";
}

/* ───────────────────────── Inscripción ───────────────────────── */

export interface EnrollmentInfo {
  label: string;
  tone: "ok" | "neutral" | "warn";
  detail: string;
}

/**
 * Estado de la inscripción. `inscripcionPagada: true` significa "ya no se le
 * cobra": la pagó o se le exentó por la promoción (el webhook usa el mismo
 * campo para ambas). El perfil no permite distinguirlos; la bitácora de
 * facturación sí, cuando existe.
 */
export function enrollmentInfo(u: object, now: number = Date.now()): EnrollmentInfo {
  if ((u as StudentLike).inscripcionPagada === true)
    return {
      label: "Cubierta",
      tone: "ok",
      detail: "Pagada o exenta por la promoción (el perfil no distingue cuál).",
    };
  if (isEnrollmentWaived(now))
    return {
      label: "Sin cobro hoy",
      tone: "neutral",
      detail: "No pagada; si se suscribe antes del 12 de diciembre de 2026 queda exenta.",
    };
  return {
    label: "Pendiente",
    tone: "warn",
    detail:
      "No pagada; al suscribirse se cobra la inscripción vigente ($2,000, o $1,000/$500 con oferta).",
  };
}

/* ───────────────────────── Facturación ───────────────────────── */

/** Precio de lista (estimado) de un price de Stripe por su id/lookup. */
export function estimatedPlanPrice(priceId: string | null | undefined): PlanPrice {
  return /annual|anual|year/i.test(priceId ?? "") ? PRO_ANNUAL_FALLBACK : PRO_MONTHLY_FALLBACK;
}

/** Próximo cargo: solo si la suscripción se renovará. */
export function nextCharge(
  sub: SubscriptionSummary | null | undefined,
  now: number = Date.now(),
): { date: string; amount: PlanPrice } | null {
  if (!sub || !sub.currentPeriodEnd || sub.cancelAtPeriodEnd) return null;
  if (sub.status !== "active" && sub.status !== "trialing") return null;
  if (Date.parse(sub.currentPeriodEnd) <= now) return null;
  return { date: sub.currentPeriodEnd, amount: estimatedPlanPrice(sub.priceId) };
}

export const STRIPE_STATUS_LABEL: Record<string, string> = {
  active: "Activa",
  trialing: "En periodo de prueba",
  past_due: "Pago vencido",
  canceled: "Cancelada",
  unpaid: "Sin pagar",
  incomplete: "Incompleta",
  incomplete_expired: "Incompleta (expirada)",
  paused: "Pausada",
};

/* ───────────────────────── Fechas en CDMX ───────────────────────── */

const dayFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: ADMIN_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Día calendario (YYYY-MM-DD) en la Ciudad de México. */
export function mxDayKey(t: number | string | Date): string | null {
  const ms = t instanceof Date ? t.getTime() : typeof t === "number" ? t : Date.parse(t);
  if (!Number.isFinite(ms)) return null;
  return dayFmt.format(new Date(ms));
}

/** Días calendario CDMX transcurridos entre `iso` y `now` (0 = hoy). */
export function mxDaysAgo(iso: unknown, now: number = Date.now()): number | null {
  if (typeof iso !== "string" || !iso) return null;
  const a = mxDayKey(iso);
  const b = mxDayKey(now);
  if (!a || !b) return null;
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
}

/* ───────────────────────── Contadores del tablero ───────────────────────── */

export interface StudentCounters {
  /** Cuentas de estudiante únicas (sin admins ni bajas pendientes). */
  students: number;
  /** Con acceso Pro hoy (misma regla que la app). */
  pro: number;
  proStripe: number;
  proAdmin: number;
  proSinVerificar: number;
  pruebaActiva: number;
  pruebaVencida: number;
  canceladoVencido: number;
  basica: number;
  /** Con último acceso hoy (día calendario CDMX). */
  activeToday: number;
  /** Con último acceso en los últimos 7 días calendario CDMX (incluye hoy). */
  activeWeek: number;
  /** Altas en los últimos 7 días calendario CDMX. */
  newWeek: number;
  /** Cuentas que canjearon un cupón de acceso (14FLYFREE o YARIS). */
  couponRedemptions: number;
  /** Solicitudes de baja pendientes (excluidas del resto). */
  deactivated: number;
  /** Cuentas con avisos de datos inconsistentes. */
  withWarnings: number;
  /** `false` si no se pudo leer Stripe: los segmentos Stripe son aproximados. */
  stripeKnown: boolean;
}

/**
 * Contadores del resumen. Excluye admins, deduplica por id (si llega la misma
 * cuenta dos veces cuenta una) y usa días calendario de CDMX.
 */
export function computeStudentCounters(
  users: readonly StudentLike[],
  subs: Map<string, SubscriptionSummary> | null,
  now: number = Date.now(),
): StudentCounters {
  const seen = new Set<string>();
  const c: StudentCounters = {
    students: 0,
    pro: 0,
    proStripe: 0,
    proAdmin: 0,
    proSinVerificar: 0,
    pruebaActiva: 0,
    pruebaVencida: 0,
    canceladoVencido: 0,
    basica: 0,
    activeToday: 0,
    activeWeek: 0,
    newWeek: 0,
    couponRedemptions: 0,
    deactivated: 0,
    withWarnings: 0,
    stripeKnown: subs !== null,
  };
  const codes = new Set(accessCouponCodes());
  for (const u of users) {
    if (!u || !u.id || seen.has(u.id)) continue;
    seen.add(u.id);
    if (u.role === "admin") continue;
    if (u.deactivatedAt) {
      c.deactivated++;
      continue;
    }
    c.students++;
    const k = classifyStudent(u, subs ? (subs.get(u.id) ?? null) : undefined, now);
    if (k.isPro) c.pro++;
    if (k.warnings.length > 0) c.withWarnings++;
    switch (k.segment) {
      case "pro_stripe":
        c.proStripe++;
        break;
      case "pro_admin":
        c.proAdmin++;
        break;
      case "pro_sin_verificar":
        c.proSinVerificar++;
        break;
      case "prueba_activa":
        c.pruebaActiva++;
        break;
      case "prueba_vencida":
        c.pruebaVencida++;
        break;
      case "cancelado_vencido":
        c.canceladoVencido++;
        break;
      case "basica":
        c.basica++;
        break;
      default:
        break;
    }
    const last = mxDaysAgo(u.lastAccess, now);
    if (last !== null && last <= 0) c.activeToday++;
    if (last !== null && last <= 6) c.activeWeek++;
    const created = mxDaysAgo(u.createdAt, now);
    if (created !== null && created <= 6) c.newWeek++;
    if (couponRedemptions(u).some((r) => codes.has(r.code))) c.couponRedemptions++;
  }
  return c;
}

/* ───────────────────────── Búsqueda y orden ───────────────────────── */

/** Minúsculas sin acentos: "María" coincide con "maria". */
export function normalizeSearch(s: unknown): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/** ¿Algún campo contiene TODAS las palabras de la búsqueda? */
export function matchesSearch(query: string, fields: readonly unknown[]): boolean {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = fields.map(normalizeSearch).join(" ");
  return words.every((w) => hay.includes(w));
}

export type StudentSortKey = "registro" | "actividad" | "vencimiento" | "nombre";

export const SORT_LABEL: Record<StudentSortKey, string> = {
  actividad: "Última actividad",
  registro: "Fecha de registro",
  vencimiento: "Vencimiento del plan",
  nombre: "Nombre A–Z",
};

const ts = (v: unknown): number | null => {
  if (typeof v !== "string" || !v) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
};

/**
 * Ordena filas. Fechas: más reciente primero en `desc`; el vencimiento se
 * ordena por el más próximo primero en `asc`. Las filas sin fecha van al final.
 */
export function compareStudents(
  a: { name: string; createdAt: unknown; lastAccess: unknown; endsAt: unknown },
  b: { name: string; createdAt: unknown; lastAccess: unknown; endsAt: unknown },
  key: StudentSortKey,
  dir: "asc" | "desc",
): number {
  if (key === "nombre") {
    const r = a.name.localeCompare(b.name, "es", { sensitivity: "base" });
    return dir === "asc" ? r : -r;
  }
  const field = key === "registro" ? "createdAt" : key === "actividad" ? "lastAccess" : "endsAt";
  const x = ts(a[field]);
  const y = ts(b[field]);
  if (x === null && y === null) return 0;
  if (x === null) return 1;
  if (y === null) return -1;
  return dir === "asc" ? x - y : y - x;
}

/* ───────────────────────── Actividad por herramienta ───────────────────────── */

export interface ToolScoreSummary {
  sessions: number;
  exams: number;
  /** Mejor score en cualquier modo (null sin sesiones). */
  best: number | null;
  /** Mejor score en modo examen/simulacro (null si no hizo examen). */
  bestExam: number | null;
  last: string | null;
}

const EXAM_MODES = new Set(["exam", "examen", "simulacro"]);

/** Resumen de sesiones AON / Inglés / COMPASS: mejores scores y última fecha. */
export function summarizeToolSessions(
  sessions: readonly { mode?: string; score?: number; date?: string }[],
): ToolScoreSummary {
  let best: number | null = null;
  let bestExam: number | null = null;
  let exams = 0;
  let last: string | null = null;
  for (const s of sessions) {
    const score = typeof s.score === "number" && Number.isFinite(s.score) ? s.score : null;
    const exam = EXAM_MODES.has(String(s.mode ?? ""));
    if (exam) exams++;
    if (score !== null) {
      best = best === null ? score : Math.max(best, score);
      if (exam) bestExam = bestExam === null ? score : Math.max(bestExam, score);
    }
    if (s.date && (!last || s.date > last)) last = s.date;
  }
  return {
    sessions: sessions.length,
    exams,
    best: best === null ? null : Math.round(best),
    bestExam: bestExam === null ? null : Math.round(bestExam),
    last,
  };
}
