/**
 * Helpers PUROS de presentación para las pantallas de Operaciones y Analítica
 * del panel admin (sin React ni store).
 *
 * No cambian ninguna regla de negocio ni lo que calculan las server functions:
 * traducen códigos técnicos (estados de Stripe, tipos de discrepancia, motivos
 * de disputa…) a etiquetas en español con su tono, dan formato a dinero,
 * duraciones y tokens, y agrupan filas que ya llegaron para resumirlas.
 * Probados en `tests/admin-ops-presentation.cjs`.
 */
import type { AdminTone } from "./admin-presentation";

const DAY = 86_400_000;

export interface ToneLabel {
  label: string;
  tone: AdminTone;
}

/* ───────────────────────── Números ───────────────────────── */

/** "$1,234 MXN" (sin decimales salvo que se pidan). "—" si no es finito. */
export function fmtMoney(n: number | null | undefined, currency = "MXN", decimals = 0): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  const abs = Math.abs(n).toLocaleString("es-MX", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${n < 0 ? "−" : ""}$${abs}${currency ? ` ${currency.toUpperCase()}` : ""}`;
}

/** Cifras grandes legibles: 1,250 → "1,250"; 1,250,000 → "1.3 M"; 12,400 → "12.4 k". */
export function fmtCompact(n: number | null | undefined): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  if (a >= 1_000_000)
    return `${(n / 1_000_000).toLocaleString("es-MX", { maximumFractionDigits: 1 })} M`;
  if (a >= 10_000) return `${(n / 1_000).toLocaleString("es-MX", { maximumFractionDigits: 1 })} k`;
  return n.toLocaleString("es-MX");
}

/** Duración legible a partir de milisegundos: "45s", "3m 20s", "1h 05m". */
export function fmtDuration(ms: number | null | undefined): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/** Porcentaje `part / total` (0–100) con `digits` decimales; `null` si total es 0. */
export function percent(part: number, total: number, digits = 0): number | null {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return null;
  const f = 10 ** digits;
  return Math.round((part / total) * 100 * f) / f;
}

/**
 * Media ponderada (p. ej. latencia media de 30 días ponderada por llamadas).
 * Antes se promediaban los promedios diarios: un día con 2 llamadas pesaba
 * igual que uno con 2,000. `null` si no hay peso.
 */
export function weightedMean(items: readonly { value: number; weight: number }[]): number | null {
  let sum = 0;
  let w = 0;
  for (const it of items) {
    if (!Number.isFinite(it.value) || !Number.isFinite(it.weight) || it.weight <= 0) continue;
    sum += it.value * it.weight;
    w += it.weight;
  }
  return w > 0 ? sum / w : null;
}

/* ───────────────────────── Fechas ───────────────────────── */

/** "28 nov · 14:05" (hora local del navegador). */
export function shortDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("es-MX", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Días completos desde `now` hasta `iso` (negativo si ya pasó). `null` sin fecha. */
export function daysUntil(iso: string | null | undefined, now: number = Date.now()): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.floor((t - now) / DAY);
}

/** ¿Es una clave de día válida "YYYY-MM-DD"? */
export function isDayKey(day: string | null | undefined): day is string {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(`${day}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

/** Día anterior / siguiente de una clave "YYYY-MM-DD". */
export function shiftDayKey(day: string, delta: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/* ───────────────────────── Stripe ───────────────────────── */

/** Estado de procesamiento de un webhook (`stripe_events.status`). */
export const STRIPE_EVENT_STATUS: Record<string, ToneLabel> = {
  processed: { label: "Procesado", tone: "success" },
  failed: { label: "Fallido", tone: "danger" },
  ignored: { label: "Ignorado", tone: "warning" },
  received: { label: "Pendiente", tone: "gold" },
};

export function stripeEventStatus(status: string | null | undefined): ToneLabel {
  return STRIPE_EVENT_STATUS[status ?? ""] ?? { label: status || "—", tone: "neutral" };
}

const STRIPE_TYPE_ES: Record<string, string> = {
  "checkout.session.completed": "Checkout completado",
  "checkout.session.expired": "Checkout expirado",
  "customer.created": "Cliente creado",
  "customer.updated": "Cliente actualizado",
  "customer.deleted": "Cliente eliminado",
  "customer.subscription.created": "Suscripción creada",
  "customer.subscription.updated": "Suscripción actualizada",
  "customer.subscription.deleted": "Suscripción terminada",
  "customer.subscription.paused": "Suscripción pausada",
  "customer.subscription.resumed": "Suscripción reanudada",
  "customer.subscription.trial_will_end": "Prueba por terminar",
  "invoice.created": "Factura creada",
  "invoice.finalized": "Factura emitida",
  "invoice.paid": "Factura pagada",
  "invoice.payment_succeeded": "Pago exitoso",
  "invoice.payment_failed": "Pago fallido",
  "invoice.upcoming": "Próxima factura",
  "payment_intent.succeeded": "Cobro exitoso",
  "payment_intent.payment_failed": "Cobro fallido",
  "charge.succeeded": "Cargo exitoso",
  "charge.failed": "Cargo fallido",
  "charge.refunded": "Cargo reembolsado",
  "charge.dispute.created": "Disputa abierta",
  "charge.dispute.updated": "Disputa actualizada",
  "charge.dispute.closed": "Disputa cerrada",
};

/** Nombre humano de un tipo de evento de Stripe (el código va aparte, en mono). */
export function stripeTypeLabel(type: string | null | undefined): string {
  if (!type) return "Evento";
  if (STRIPE_TYPE_ES[type]) return STRIPE_TYPE_ES[type];
  const last = type.split(".").slice(-2).join(" ").replace(/_/g, " ");
  return last.charAt(0).toUpperCase() + last.slice(1);
}

/** Estado de una suscripción de Stripe. */
export function subStatus(status: string | null | undefined): ToneLabel {
  switch (status) {
    case "active":
      return { label: "Activa", tone: "success" };
    case "trialing":
      return { label: "En prueba", tone: "violet" };
    case "past_due":
      return { label: "Pago vencido", tone: "warning" };
    case "unpaid":
      return { label: "Sin pagar", tone: "danger" };
    case "canceled":
      return { label: "Cancelada", tone: "danger" };
    case "incomplete":
    case "incomplete_expired":
      return { label: "Incompleta", tone: "neutral" };
    case "paused":
      return { label: "Pausada", tone: "neutral" };
    case null:
    case undefined:
    case "":
      return { label: "Sin suscripción", tone: "neutral" };
    default:
      return { label: status, tone: "neutral" };
  }
}

/** Tipos de `admin_plan_drift`. */
export const DRIFT_KIND: Record<string, { label: string; hint: string; tone: AdminTone }> = {
  active_sub_basica_profile: {
    label: "Paga en Stripe, perfil en Básica",
    hint: "Tiene suscripción vigente pero su perfil no dice Pro.",
    tone: "warning",
  },
  no_sub_paga_profile: {
    label: "Perfil Pro sin suscripción vigente",
    hint: "Su perfil dice Pro pero Stripe no tiene una suscripción activa.",
    tone: "danger",
  },
};

export function driftKind(kind: string | null | undefined) {
  return (
    DRIFT_KIND[kind ?? ""] ?? {
      label: kind || "Discrepancia",
      hint: "Plan del perfil y suscripción no coinciden.",
      tone: "neutral" as AdminTone,
    }
  );
}

/** Eventos de `billing_audit` (bitácora de facturación de la app). */
export const BILLING_EVENT: Record<string, ToneLabel> = {
  checkout_session_created: { label: "Checkout creado", tone: "gold" },
  checkout_session_failed: { label: "Checkout fallido", tone: "danger" },
  portal_session_created: { label: "Portal abierto", tone: "violet" },
  portal_session_failed: { label: "Portal fallido", tone: "danger" },
  plan_sync: { label: "Sincronización de plan", tone: "neutral" },
  plan_changed: { label: "Cambio de plan", tone: "success" },
  plan_switched: { label: "Cambio mensual/anual", tone: "success" },
  plan_switch_failed: { label: "Cambio de plan fallido", tone: "danger" },
  subscription_cancel_requested: { label: "Baja solicitada", tone: "warning" },
  subscription_cancel_failed: { label: "Baja fallida", tone: "danger" },
  subscription_resumed: { label: "Suscripción reactivada", tone: "success" },
  webhook_received: { label: "Webhook recibido", tone: "warning" },
  webhook_processed: { label: "Webhook procesado", tone: "success" },
  webhook_failed: { label: "Webhook fallido", tone: "danger" },
};

export function billingEvent(event: string | null | undefined): ToneLabel {
  return BILLING_EVENT[event ?? ""] ?? { label: event || "Evento", tone: "neutral" };
}

/* ───────────────────────── Disputas ───────────────────────── */

export const DISPUTE_REASON: Record<string, string> = {
  fraudulent: "Fraude",
  subscription_canceled: "Suscripción cancelada",
  product_not_received: "Producto no recibido",
  product_unacceptable: "Producto inaceptable",
  unrecognized: "Cargo no reconocido",
  duplicate: "Cargo duplicado",
  credit_not_processed: "Reembolso no procesado",
  general: "General",
};

export function disputeReason(reason: string | null | undefined): string {
  return DISPUTE_REASON[reason ?? ""] ?? (reason || "—");
}

/** Estado de una disputa y si sigue abierta (requiere trabajo). */
export function disputeStatus(status: string | null | undefined): ToneLabel & { open: boolean } {
  switch (status) {
    case "needs_response":
    case "warning_needs_response":
      return { label: "Requiere respuesta", tone: "danger", open: true };
    case "under_review":
    case "warning_under_review":
      return { label: "En revisión", tone: "info", open: true };
    case "won":
      return { label: "Ganada", tone: "success", open: false };
    case "lost":
      return { label: "Perdida", tone: "danger", open: false };
    case "warning_closed":
      return { label: "Aviso cerrado", tone: "neutral", open: false };
    case "charge_refunded":
      return { label: "Reembolsada", tone: "neutral", open: false };
    default:
      return { label: status || "—", tone: "neutral", open: !!status };
  }
}

/** Tono de una fecha límite: vencida o ≤2 días → danger, ≤7 → warning. */
export function deadlineTone(days: number | null): AdminTone {
  if (days === null) return "neutral";
  if (days <= 2) return "danger";
  if (days <= 7) return "warning";
  return "neutral";
}

/** "Vence hoy", "Vence en 3 días", "Venció hace 2 días". */
export function deadlineText(days: number | null): string {
  if (days === null) return "Sin fecha";
  if (days === 0) return "Vence hoy";
  if (days === 1) return "Vence mañana";
  if (days > 1) return `Vence en ${days} días`;
  return `Venció hace ${-days} ${days === -1 ? "día" : "días"}`;
}

/** Tono del score de ganabilidad del expediente (mismos cortes que antes). */
export function winScoreTone(pct: number): AdminTone {
  if (pct >= 60) return "success";
  if (pct >= 35) return "warning";
  return "danger";
}

/** Fuente de un evento del expediente → tono. */
export function dossierSourceTone(source: string): AdminTone {
  switch (source) {
    case "evidencia":
      return "gold";
    case "facturación":
      return "info";
    case "stripe":
      return "violet";
    case "soporte":
      return "warning";
    default:
      return "neutral";
  }
}

/* ───────────────────────── Actividad ───────────────────────── */

/** Tono del rebote: >55 % (umbral de siempre) danger; >40 % warning. */
export function bounceTone(rate: number | null | undefined): AdminTone {
  const r = Number(rate);
  if (!Number.isFinite(r)) return "neutral";
  if (r > 55) return "danger";
  if (r > 40) return "warning";
  return "success";
}

/** Colecciones de `user_state` que cuenta el detalle del día. */
export const COLLECTION_LABEL: Record<string, string> = {
  quiz_attempts: "Cuestionarios",
  sim_attempts: "Simuladores",
  activity: "Actividad",
  tema_progress: "Learning Paths",
  clase_progress: "Clases",
};

export function collectionLabel(c: string): string {
  return COLLECTION_LABEL[c] ?? c.replace(/_/g, " ");
}

/** Conteo por clave (p. ej. personas por pantalla), de mayor a menor. */
export function tally<T>(
  rows: readonly T[],
  keyOf: (row: T) => string,
): { key: string; count: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = keyOf(r);
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return Array.from(m, ([key, count]) => ({ key, count })).sort(
    (a, b) => b.count - a.count || a.key.localeCompare(b.key),
  );
}

/* ───────────────────────── Salud ───────────────────────── */

export interface HealthLike {
  check_key: string;
  ok: boolean;
  created_at: string;
  message: string | null;
}

/**
 * Último resultado de cada revisión (la bitácora trae varias corridas de la
 * misma revisión). Primero las que fallan; luego por nombre.
 */
export function latestHealthByKey<T extends HealthLike>(rows: readonly T[]): T[] {
  const latest = new Map<string, T>();
  for (const r of rows) {
    const cur = latest.get(r.check_key);
    if (!cur || r.created_at > cur.created_at) latest.set(r.check_key, r);
  }
  return Array.from(latest.values()).sort(
    (a, b) => Number(a.ok) - Number(b.ok) || a.check_key.localeCompare(b.check_key),
  );
}

/* ───────────────────────── FlightPoints ───────────────────────── */

/**
 * Diferencia legible entre dos snapshots JSON de una regla de FP
 * (`{"fp":10,"enabled":true}` → `{"fp":15,"enabled":false}`).
 */
export function fpRuleDiff(antes: string, despues: string): string[] {
  const parse = (s: string): Record<string, unknown> => {
    try {
      const v = JSON.parse(s) as unknown;
      return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  };
  const a = parse(antes);
  const b = parse(despues);
  const out: string[] = [];
  const keys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)]));
  for (const k of keys) {
    if (JSON.stringify(a[k]) === JSON.stringify(b[k])) continue;
    const fmt = (v: unknown) =>
      v === undefined || v === null
        ? "—"
        : typeof v === "boolean"
          ? v
            ? "activa"
            : "apagada"
          : String(v);
    const name = k === "fp" ? "FP" : k === "enabled" ? "Estado" : k;
    out.push(`${name}: ${fmt(a[k])} → ${fmt(b[k])}`);
  }
  return out;
}
