/**
 * Arquitectura de navegación del panel admin: 8 módulos en 2 grupos (+ Ajustes).
 *
 * Desde la fase 3 cada módulo es una carpeta de rutas con layout propio
 * (`src/routes/admin/<módulo>/route.tsx`) que pinta `ModuleTabs` una sola vez.
 * El módulo y la pestaña activos salen de la URL (`moduleForPath`,
 * `isTabActive`); las páginas siguen declarando su `AdminNavKey` como respaldo.
 * Las URLs viejas redirigen con `./admin-redirects.ts`.
 */
import type { FPIconName } from "@/components/ui/fp-icon";

/** Clave de cada pantalla existente (la pasa cada ruta a `AdminShell`). */
export type AdminNavKey =
  | "resumen"
  | "estudiantes"
  | "accesos"
  | "analitica"
  | "banco"
  | "contenido"
  | "soporte"
  | "notificaciones"
  | "whatsapp"
  | "configuracion"
  | "operaciones"
  | "operaciones_stripe"
  | "operaciones_yaris"
  | "operaciones_disputas"
  | "usuarios_activos"
  | "auditoria"
  | "yaris_chats"
  | "activity_ratio"
  | "gamificacion"
  | "contenido_materiales"
  | "ia_consumo"
  | "sistema";

export type AdminModuleId =
  | "hoy"
  | "estudiantes"
  | "comunicacion"
  | "ingresos"
  | "analitica"
  | "contenido"
  | "yaris"
  | "ajustes";

export interface AdminModuleTab {
  /** Pantalla que representa la pestaña (`null` = fuera del shell). */
  key: AdminNavKey | null;
  label: string;
  path: string;
  /** Ruta que exige recarga completa (revisión de Learning Paths). */
  reload?: boolean;
  /** Nombres anteriores o sinónimos para la búsqueda global. */
  keywords?: string[];
  /** Subpáginas que cuentan como esta pestaña (p. ej. el Perfil en Lista). */
  match?: string[];
}

export interface AdminModule {
  id: AdminModuleId;
  label: string;
  icon: FPIconName;
  /** Destino del módulo (su primera pestaña). */
  path: string;
  /** Pestañas; con una sola no se pinta la barra de pestañas. */
  tabs: AdminModuleTab[];
  keywords?: string[];
}

export interface AdminModuleGroup {
  label: string | null;
  modules: AdminModule[];
}

const HOY: AdminModule = {
  id: "hoy",
  label: "Hoy",
  icon: "home",
  path: "/admin",
  tabs: [{ key: "resumen", label: "Hoy", path: "/admin" }],
  keywords: ["resumen", "inicio", "atención", "tablero"],
};

const ESTUDIANTES: AdminModule = {
  id: "estudiantes",
  label: "Estudiantes",
  icon: "users",
  path: "/admin/estudiantes",
  tabs: [
    {
      key: "estudiantes",
      label: "Lista",
      path: "/admin/estudiantes",
      match: ["/admin/estudiantes/perfil"],
      keywords: ["alumnas", "buscar estudiante", "perfil"],
    },
    {
      key: "accesos",
      label: "Vencimientos",
      path: "/admin/estudiantes/vencimientos",
      keywords: ["accesos y membresías", "vencen", "extender", "pausar", "cancelar acceso"],
    },
    {
      key: "usuarios_activos",
      label: "En vivo",
      path: "/admin/estudiantes/en-vivo",
      keywords: ["usuarios activos", "presencia", "conectados ahora"],
    },
  ],
};

const COMUNICACION: AdminModule = {
  id: "comunicacion",
  label: "Comunicación",
  icon: "headset",
  path: "/admin/comunicacion",
  tabs: [
    {
      key: "soporte",
      label: "Bandeja",
      path: "/admin/comunicacion",
      keywords: ["soporte y feedback", "reportes", "bandeja"],
    },
    {
      key: "notificaciones",
      label: "Avisos",
      path: "/admin/comunicacion/avisos",
      keywords: ["notificaciones", "transmisión", "enviar aviso"],
    },
    {
      key: "whatsapp",
      label: "WhatsApp",
      path: "/admin/comunicacion/whatsapp",
      keywords: ["recordatorios", "whatsapp y recordatorios"],
    },
  ],
};

const INGRESOS: AdminModule = {
  id: "ingresos",
  label: "Ingresos",
  icon: "gauge",
  path: "/admin/ingresos",
  tabs: [
    {
      key: "operaciones",
      label: "Resumen",
      path: "/admin/ingresos",
      match: ["/admin/ingresos/dia/"],
      keywords: ["panel de control", "mrr", "suscripciones", "operaciones"],
    },
    {
      key: "operaciones_stripe",
      label: "Stripe",
      path: "/admin/ingresos/stripe",
      keywords: ["eventos de stripe", "webhooks", "pagos"],
    },
    {
      key: "operaciones_disputas",
      label: "Disputas",
      path: "/admin/ingresos/disputas",
      keywords: ["disputas y evidencias", "contracargos", "expediente de defensa"],
    },
  ],
};

const ANALITICA: AdminModule = {
  id: "analitica",
  label: "Analítica",
  icon: "stats",
  path: "/admin/analitica",
  tabs: [
    {
      key: "analitica",
      label: "Estudio",
      path: "/admin/analitica",
      keywords: ["analítica general", "materias", "desempeño"],
    },
    {
      key: "activity_ratio",
      label: "Comportamiento",
      path: "/admin/analitica/comportamiento",
      keywords: ["activity ratio", "rebote", "bounce", "embudo", "onboarding"],
    },
    {
      key: "auditoria",
      label: "Respuestas",
      path: "/admin/analitica/respuestas",
      keywords: ["auditoría de cuestionarios", "intentos", "simuladores"],
    },
  ],
};

const CONTENIDO: AdminModule = {
  id: "contenido",
  label: "Contenido",
  icon: "book",
  path: "/admin/contenido/banco",
  tabs: [
    {
      key: "banco",
      label: "Banco",
      path: "/admin/contenido/banco",
      keywords: ["banco de preguntas", "reactivos", "preguntas"],
    },
    {
      key: "contenido",
      label: "Clases",
      path: "/admin/contenido/clases",
      keywords: ["clases y materiales", "clases", "videos"],
    },
    {
      key: "contenido_materiales",
      label: "Materiales",
      path: "/admin/contenido/materiales",
      keywords: ["materiales", "biblioteca", "pdf"],
    },
    {
      key: null,
      label: "Learning Paths",
      path: "/admin/revision-learning-paths",
      reload: true,
      keywords: ["revisar learning paths", "lp"],
    },
  ],
};

const YARIS: AdminModule = {
  id: "yaris",
  label: "Yaris e IA",
  icon: "brain",
  path: "/admin/yaris",
  tabs: [
    {
      key: "yaris_chats",
      label: "Conversaciones",
      path: "/admin/yaris",
      keywords: ["conversaciones con yaris", "tutora"],
    },
    {
      key: "operaciones_yaris",
      label: "Prompt y voces",
      path: "/admin/yaris/prompt",
      keywords: ["yaris & ia", "prompt", "voces", "versiones"],
    },
    {
      key: "ia_consumo",
      label: "Consumo y límites",
      path: "/admin/yaris/consumo",
      keywords: ["costo ia", "consumo de ia", "límites", "topes", "tokens"],
    },
  ],
};

const AJUSTES: AdminModule = {
  id: "ajustes",
  label: "Ajustes",
  icon: "settings",
  path: "/admin/ajustes",
  tabs: [
    {
      key: "configuracion",
      label: "General",
      path: "/admin/ajustes",
      keywords: ["ajustes generales", "configuración interna", "precios", "mensajes", "parámetros"],
    },
    {
      key: "gamificacion",
      label: "FlightPoints",
      path: "/admin/ajustes/flightpoints",
      keywords: ["gamificación", "puntos", "fp"],
    },
    {
      key: "sistema",
      label: "Sistema",
      path: "/admin/ajustes/sistema",
      keywords: [
        "salud de los datos",
        "health checks",
        "ambiente de stripe",
        "sandbox",
        "láminas",
        "errores de cliente",
      ],
    },
  ],
};

/** Menú lateral. Ajustes vive aparte, al pie (`ADMIN_SETTINGS_MODULE`). */
export const ADMIN_MODULE_GROUPS: AdminModuleGroup[] = [
  { label: "Día a día", modules: [HOY, ESTUDIANTES, COMUNICACION] },
  { label: "Negocio y producto", modules: [INGRESOS, ANALITICA, CONTENIDO, YARIS] },
];

export const ADMIN_SETTINGS_MODULE = AJUSTES;

export const ADMIN_MODULES: AdminModule[] = [
  ...ADMIN_MODULE_GROUPS.flatMap((g) => g.modules),
  AJUSTES,
];

/** Módulo al que pertenece una pantalla. */
export function moduleOf(key: AdminNavKey): AdminModule | undefined {
  return ADMIN_MODULES.find((m) => m.tabs.some((t) => t.key === key));
}

function cleanPath(pathname: string): string {
  return pathname.replace(/\/+$/, "") || "/";
}

/** ¿La URL actual corresponde a esta pestaña? (ruta exacta o una de `match`). */
export function isTabActive(tab: AdminModuleTab, pathname: string): boolean {
  const p = cleanPath(pathname);
  if (p === tab.path) return true;
  return (tab.match ?? []).some((m) => (m.endsWith("/") ? p.startsWith(m) : p === m));
}

/** Módulo dueño de una URL: el de la pestaña activa o, si no, el prefijo más largo. */
export function moduleForPath(pathname: string): AdminModule | undefined {
  const p = cleanPath(pathname);
  const byTab = ADMIN_MODULES.find((m) => m.tabs.some((t) => isTabActive(t, p)));
  if (byTab) return byTab;
  let best: AdminModule | undefined;
  let bestLen = 0;
  for (const m of ADMIN_MODULES) {
    for (const t of m.tabs) {
      const base = t.path;
      if (base !== "/admin" && p.startsWith(base + "/") && base.length > bestLen) {
        best = m;
        bestLen = base.length;
      }
    }
  }
  return best;
}

/** Grupo (etiqueta del menú) de un módulo. */
export function groupOfModule(id: AdminModuleId): string | null {
  return ADMIN_MODULE_GROUPS.find((g) => g.modules.some((m) => m.id === id))?.label ?? null;
}

/** Entradas de la búsqueda global: cada módulo y cada una de sus pestañas. */
export interface AdminSearchEntry {
  label: string;
  path: string;
  icon: FPIconName;
  group: string;
  reload?: boolean;
  keywords: string[];
}

export function adminSearchEntries(): AdminSearchEntry[] {
  const out: AdminSearchEntry[] = [];
  for (const m of ADMIN_MODULES) {
    const first = m.tabs[0];
    out.push({
      label: m.label,
      path: m.path,
      icon: m.icon,
      group: m.tabs.length > 1 ? `Módulo · ${first.label}` : "Módulo",
      reload: first.reload,
      keywords: [...(m.keywords ?? []), ...(first.keywords ?? [])],
    });
    for (const t of m.tabs.slice(1)) {
      out.push({
        label: t.label,
        path: t.path,
        icon: m.icon,
        group: m.label,
        reload: t.reload,
        keywords: t.keywords ?? [],
      });
    }
  }
  return out;
}

/**
 * Qué cuenta como "activo" en cada pantalla. Son reglas distintas a propósito;
 * cada número lleva su etiqueta precisa y esta ayuda.
 */
export const ACTIVE_DEFINITIONS = {
  hoy: "Entraron hoy: su último acceso cae en el día de hoy, hora CDMX.",
  semana: "Su último acceso fue en los últimos 7 días calendario (incluye hoy), hora CDMX.",
  estudio:
    "Estudiantes con al menos un evento de estudio registrado ese día (cuestionario, simulador, clase, flashcards…).",
  enVivo: "Con la app a la vista en este momento y con interacción en los últimos 5 minutos.",
  sesiones: "Sesiones registradas en la app (Comportamiento): mide uso, no estudiantes únicos.",
} as const;
