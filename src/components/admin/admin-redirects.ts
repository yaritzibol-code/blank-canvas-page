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
  /**
   * Anclas de la pantalla vieja que se mudaron a OTRA pantalla:
   * `"ancla-vieja": "/ruta/nueva#ancla-nueva"`. Las demás anclas se conservan
   * tal cual en `to`.
   */
  hashes?: Readonly<Record<string, string>>;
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
  {
    from: "/admin/configuracion",
    to: "/admin/ajustes",
    label: "Configuración interna",
    // Identidad, mensajes y operación siguen en Ajustes con la misma ancla;
    // estas secciones se mudaron junto a lo que controlan.
    hashes: {
      "cfg-recordatorios": "/admin/comunicacion/whatsapp#wa-sugeridos",
      "cfg-ia": "/admin/yaris/consumo#cfg-ia",
      "cfg-soporte": "/admin/comunicacion#cfg-soporte",
    },
  },
] as const satisfies readonly AdminRedirect[];

export type AdminRedirectFrom = (typeof ADMIN_REDIRECTS)[number]["from"];

export function adminRedirectTarget(from: AdminRedirectFrom): string {
  const hit = ADMIN_REDIRECTS.find((r) => r.from === from);
  if (!hit) throw new Error(`Sin redirección para ${from}`);
  return hit.to;
}

/**
 * Destino de una ruta vieja para un ancla dada (con o sin `#`): la ruta y el
 * ancla nuevas si esa sección se mudó (`hashes`), o `to` con la misma ancla.
 */
export function adminRedirectHashTarget(
  from: AdminRedirectFrom,
  hash: string | undefined,
): { to: string; hash: string | undefined } {
  const hit = ADMIN_REDIRECTS.find((r) => r.from === from) as AdminRedirect | undefined;
  if (!hit) throw new Error(`Sin redirección para ${from}`);
  const h = (hash ?? "").replace(/^#/, "");
  const moved = h ? hit.hashes?.[h] : undefined;
  if (moved) {
    const [to, nh] = moved.split("#");
    return { to, hash: nh || undefined };
  }
  return { to: hit.to, hash: h || undefined };
}

/**
 * Para la pantalla canónica `path`: si `hash` es un ancla vieja que se mudó a
 * otra pantalla, la URL nueva (`/ruta#ancla`); si no, `null`. Hace falta en el
 * cliente porque el ancla no viaja al servidor: al abrir
 * `/admin/configuracion#cfg-recordatorios` en una pestaña nueva, el servidor
 * redirige a `/admin/ajustes` y el navegador conserva `#cfg-recordatorios`.
 */
export function movedHashUrl(path: string, hash: string | undefined): string | null {
  const h = (hash ?? "").replace(/^#/, "");
  if (!h) return null;
  for (const r of ADMIN_REDIRECTS as readonly AdminRedirect[]) {
    if (r.to === path && r.hashes?.[h]) return r.hashes[h];
  }
  return null;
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
    const dest = adminRedirectHashTarget(r.from, m[3]);
    let to: string = dest.to;
    names.forEach((n, i) => {
      to = to.replace(`$${n}`, hit[i + 1]);
    });
    return to + (m[2] ?? "") + (dest.hash ? `#${dest.hash}` : "");
  }
  return null;
}
