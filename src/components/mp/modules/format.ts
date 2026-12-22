export function ago(iso: string): string {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const min = Math.floor(ms / 60000);
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.floor(h / 24)} d`;
}

export function untilText(ms: number): string {
  const min = Math.max(1, Math.ceil(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h >= 48) return `${Math.floor(h / 24)} días`;
  return `${h} h ${min % 60} min`;
}

export function daysLeft(endsAt: number): string {
  const d = Math.max(0, Math.ceil((endsAt - Date.now()) / 86400000));
  return d <= 1 ? "termina hoy" : `termina en ${d} días`;
}

export function dayLabel(iso: string): string {
  const fmt = (d: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(d);
  const day = fmt(new Date(iso));
  if (day === fmt(new Date())) return "Hoy";
  if (day === fmt(new Date(Date.now() - 86400000))) return "Ayer";
  return new Intl.DateTimeFormat("es-MX", {
    timeZone: "America/Mexico_City",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(iso));
}

export const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;

export const OUTCOME = { win: "Victoria", loss: "Derrota", draw: "Empate" } as const;
