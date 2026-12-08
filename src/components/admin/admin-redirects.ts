/**
 * Mapa único de URLs viejas del panel admin → URL canónica (fase 3).
 *
 * Lo usan las rutas-stub que quedaron en las rutas viejas (`beforeLoad` →
 * `redirect`) y `tests/admin-routes.cjs`. Sin dependencias a propósito: el
 * test lo transpila y lo evalúa tal cual.
 *
 * Reglas: se conservan TODOS los parámetros de búsqueda y el hash; los
 * parámetros de ruta (`$day`) se copian con el mismo nombre.
 */

export interface AdminRedirect {
  /** Ruta vieja (patrón de TanStack Router). */
  from: string;
  /** Ruta canónica nueva (mismo patrón de parámetros). */
  to: string;
  /** Qué era: para el test y para documentar. */
  label: string;
}

export const ADMIN_REDIRECTS = [
  { from: "/admin/accesos", to: "/admin/estudiantes/vencimientos", label: "Accesos y membresías" },
  { from: "/admin/usuarios-activos", to: "/admin/estudiantes/en-vivo", label: "Usuarios activos" },
  { from: "/admin/perfil", to: "/admin/estudiantes/perfil", label: "Perfil de estudiante" },
  { from: "/admin/soporte", to: "/admin/comunicacion", label: "Soporte y feedback" },
  { from: "/admin/notificaciones", to: "/admin/comunicacion/avisos", label: "Notificaciones" },
  { from: "/admin/whatsapp", to: "/admin/comunicacion/whatsapp", label: "WhatsApp" },
  { from: "/admin/operaciones", to: "/admin/ingresos", label: "Panel de control" },
  {
    from: "/admin/operaciones/dia/$day",
    to: "/admin/ingresos/dia/$day",
    label: "Detalle del día",
  },
  { from: "/admin/operaciones/stripe", to: "/admin/ingresos/stripe", label: "Eventos de Stripe" },
  {
    from: "/admin/operaciones/disputas",
    to: "/admin/ingresos/disputas",
    label: "Disputas y evidencias",
  },
  { from: "/admin/operaciones/yaris", to: "/admin/yaris/prompt", label: "Yaris & IA" },
  { from: "/admin/yaris-chats", to: "/admin/yaris", label: "Conversaciones con Yaris" },
  {
    from: "/admin/activity-ratio",
    to: "/admin/analitica/comportamiento",
    label: "Activity Ratio",
  },
  {
    from: "/admin/auditoria",
    to: "/admin/analitica/respuestas",
    label: "Auditoría de cuestionarios",
  },
  { from: "/admin/banco", to: "/admin/contenido/banco", label: "Banco de preguntas" },
  { from: "/admin/contenido", to: "/admin/contenido/clases", label: "Clases y materiales" },
  { from: "/admin/gamificacion", to: "/admin/ajustes/flightpoints", label: "Gamificación" },
  { from: "/admin/configuracion", to: "/admin/ajustes", label: "Configuración interna" },
] as const satisfies readonly AdminRedirect[];

export type AdminRedirectFrom = (typeof ADMIN_REDIRECTS)[number]["from"];

export function adminRedirectTarget(from: AdminRedirectFrom): string {
  const hit = ADMIN_REDIRECTS.find((r) => r.from === from);
  if (!hit) throw new Error(`Sin redirección para ${from}`);
  return hit.to;
}

/**
 * Convierte una URL vieja concreta (con parámetros ya sustituidos, p. ej.
 * `/admin/operaciones/dia/2026-12-07?x=1#a`) en la nueva. Devuelve `null` si
 * no es una ruta vieja. Útil para enlaces guardados fuera de la app.
 */
export function canonicalAdminUrl(url: string): string | null {
  const m = /^([^?#]*)(\?[^#]*)?(#.*)?$/.exec(url);
  if (!m) return null;
  const path = m[1].replace(/\/$/, "") || "/";
  for (const r of ADMIN_REDIRECTS) {
    const names: string[] = [];
    const re = new RegExp(
      "^" +
        r.from.replace(/\$([a-zA-Z_]+)/g, (_s, n: string) => {
          names.push(n);
          return "([^/]+)";
        }) +
        "$",
    );
    const hit = re.exec(path);
    if (!hit) continue;
    let to: string = r.to;
    names.forEach((n, i) => {
      to = to.replace(`$${n}`, hit[i + 1]);
    });
    return to + (m[2] ?? "") + (m[3] ?? "");
  }
  return null;
}
