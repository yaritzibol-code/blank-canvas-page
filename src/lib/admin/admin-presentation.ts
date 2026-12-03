/**
 * Helpers PUROS de presentación del panel admin (sin React ni store).
 *
 * No cambian ninguna regla de negocio: agrupan fechas que ya existen en series
 * diarias para las mini-gráficas, traducen los colores heredados del panel a la
 * paleta semántica única y dan formato a números e iniciales.
 * Las reglas de plan/acceso siguen viviendo en `student-status.ts`.
 */
import { mxDayKey } from "./student-status";

export type AdminTone = "success" | "warning" | "danger" | "info" | "neutral" | "gold" | "violet";

const DAY = 86_400_000;

/**
 * Colores heredados (hex) → tono semántico. Los badges antiguos reciben un
 * color arbitrario (`SEGMENT_COLOR`, `generalStateColor`, `ACCESS_COLOR`…); así
 * todos acaban en la misma paleta sin tocar esas tablas.
 */
const HEX_TONE: Record<string, AdminTone> = {
  "#2ecc71": "success",
  "#7be3a6": "success",
  "#25d366": "success",
  "#f39c12": "warning",
  "#e67e22": "warning",
  "#f3c26b": "warning",
  "#e74c3c": "danger",
  "#ff8a7d": "danger",
  "#a98be0": "violet",
  "#8e6cc0": "violet",
  "#c7a052": "gold",
  "#e2c990": "gold",
  "#e3c98a": "gold",
  "#6c0820": "info",
  "#5a86cb": "info",
  "#93a4bf": "neutral",
  "#b8c5da": "neutral",
  "#8fa3c2": "neutral",
};

/** Hex de cada tono (para SVG, donde `var()` no siempre funciona). Igual que admin.css. */
export const TONE_HEX: Record<AdminTone, string> = {
  success: "#7fd6a4",
  warning: "#f3c969",
  danger: "#f0826e",
  info: "#8fd3f4",
  neutral: "#a3b3cc",
  gold: "#e3c98a",
  violet: "#b9a6f5",
};

/** Tono semántico de un color heredado; `null` si no está en la tabla. */
export function toneFromColor(color: string | null | undefined): AdminTone | null {
  if (!color) return null;
  return HEX_TONE[color.trim().toLowerCase()] ?? null;
}

/** Iniciales (máx. 2) de un nombre; "?" si no hay nombre. */
export function initialsOf(name: string | null | undefined): string {
  const parts = String(name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  return parts
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");
}

/** Número con separadores de miles en es-MX ("—" si no es finito). */
export function formatCount(n: number | null | undefined): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  return n.toLocaleString("es-MX");
}

export interface DayBucket {
  /** YYYY-MM-DD (día calendario CDMX). */
  day: string;
  value: number;
}

/** Las claves de día CDMX de los últimos `days` días, de la más antigua a hoy. */
export function lastDayKeys(days: number, now: number = Date.now()): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  // Se avanza en pasos de 1 día desde el mediodía para no saltar días por DST.
  for (let i = days - 1; i >= 0; i--) {
    const k = mxDayKey(now - i * DAY);
    if (k && !seen.has(k)) {
      seen.add(k);
      keys.push(k);
    }
  }
  return keys;
}

/** Cuántas fechas caen en cada uno de los últimos `days` días (CDMX). */
export function countByDay(
  dates: readonly unknown[],
  days: number,
  now: number = Date.now(),
): DayBucket[] {
  const keys = lastDayKeys(days, now);
  const counts = new Map(keys.map((k) => [k, 0]));
  for (const d of dates) {
    if (typeof d !== "string" || !d) continue;
    const k = mxDayKey(d);
    if (k && counts.has(k)) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return keys.map((day) => ({ day, value: counts.get(day) ?? 0 }));
}

/** Personas distintas con al menos un evento en cada uno de los últimos `days` días. */
export function uniqueByDay(
  events: readonly { userId: string; date: string }[],
  days: number,
  now: number = Date.now(),
): DayBucket[] {
  const keys = lastDayKeys(days, now);
  const sets = new Map(keys.map((k) => [k, new Set<string>()]));
  for (const e of events) {
    if (!e || !e.userId) continue;
    const k = mxDayKey(e.date);
    if (k) sets.get(k)?.add(e.userId);
  }
  return keys.map((day) => ({ day, value: sets.get(day)?.size ?? 0 }));
}

/** Serie acumulada (p. ej. altas → total de cuentas), partiendo de `start`. */
export function cumulative(series: readonly DayBucket[], start = 0): DayBucket[] {
  let acc = start;
  return series.map((b) => {
    acc += b.value;
    return { day: b.day, value: acc };
  });
}

/** Suma de los valores de una serie. */
export function sumSeries(series: readonly DayBucket[]): number {
  return series.reduce((s, b) => s + b.value, 0);
}

/** "3 dic" a partir de "2026-12-03". */
export function shortDayLabel(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return day;
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${Number(m[3])} ${MES[Number(m[2]) - 1] ?? ""}`.trim();
}

/** Fecha corta para tablas: "21 nov 2026" ("—" si no hay fecha válida). */
export function shortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00`) : new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${d.getDate()} ${MES[d.getMonth()]} ${d.getFullYear()}`;
}

/** Tono del aviso de vencimiento: vencido → danger, ≤3 días → warning, ≤7 → gold. */
export function daysLeftTone(daysLeft: number | null): AdminTone {
  if (daysLeft === null) return "neutral";
  if (daysLeft < 0) return "danger";
  if (daysLeft <= 3) return "warning";
  if (daysLeft <= 7) return "gold";
  return "neutral";
}

/** Tono de un porcentaje de aciertos (mismos cortes que `scoreColor`). */
export function scoreTone(score: number | null | undefined): AdminTone {
  if (score === null || score === undefined) return "neutral";
  if (score >= 70) return "success";
  if (score >= 50) return "warning";
  return "danger";
}

/** Saludo según la hora en CDMX. */
export function greetingFor(now: number = Date.now()): string {
  const h = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Mexico_City",
      hour: "numeric",
      hour12: false,
    }).format(new Date(now)),
  );
  if (h < 12) return "Buenos días";
  if (h < 19) return "Buenas tardes";
  return "Buenas noches";
}

/** "JUEVES 3 DIC" en CDMX, para eyebrows. */
export function todayEyebrow(now: number = Date.now()): string {
  const parts = new Intl.DateTimeFormat("es-MX", {
    timeZone: "America/Mexico_City",
    weekday: "long",
    day: "numeric",
    month: "short",
  }).format(new Date(now));
  return parts.replace(/[.,]/g, "").toUpperCase();
}
