/**
 * Arquitectura de navegación del panel admin: 8 módulos en 2 grupos (+ Ajustes).
 *
 * Fase 2 del rediseño: los módulos apuntan a las rutas que ya existen. Cada
 * ruta sigue declarando su `AdminNavKey`; aquí se decide a qué módulo
 * pertenece (para resaltar el menú) y qué "pestañas" enlaza `ModuleTabs`.
 * En la fase 3 las rutas se moverán bajo cada módulo sin cambiar esta forma.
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
  | "gamificacion";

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
      keywords: ["alumnas", "buscar estudiante", "perfil"],
    },
    {
      key: "accesos",
      label: "Vencimientos",
      path: "/admin/accesos",
      keywords: ["accesos y membresías", "vencen", "extender", "pausar", "cancelar acceso"],
    },
    {
      key: "usuarios_activos",
      label: "En vivo",
      path: "/admin/usuarios-activos",
      keywords: ["usuarios activos", "presencia", "conectados ahora"],
    },
  ],
};

const COMUNICACION: AdminModule = {
  id: "comunicacion",
  label: "Comunicación",
  icon: "headset",
  path: "/admin/soporte",
  tabs: [
    {
      key: "soporte",
      label: "Bandeja",
      path: "/admin/soporte",
      keywords: ["soporte y feedback", "reportes", "bandeja"],
    },
    {
      key: "notificaciones",
      label: "Avisos",
      path: "/admin/notificaciones",
      keywords: ["notificaciones", "transmisión", "enviar aviso"],
    },
    {
      key: "whatsapp",
      label: "WhatsApp",
      path: "/admin/whatsapp",
      keywords: ["recordatorios", "whatsapp y recordatorios"],
    },
  ],
};

const INGRESOS: AdminModule = {
  id: "ingresos",
  label: "Ingresos",
  icon: "gauge",
  path: "/admin/operaciones",
  tabs: [
    {
      key: "operaciones",
      label: "Resumen",
      path: "/admin/operaciones",
      keywords: ["panel de control", "mrr", "suscripciones", "operaciones"],
    },
    {
      key: "operaciones_stripe",
      label: "Stripe",
      path: "/admin/operaciones/stripe",
      keywords: ["eventos de stripe", "webhooks", "pagos"],
    },
    {
      key: "operaciones_disputas",
      label: "Disputas",
      path: "/admin/operaciones/disputas",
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
      path: "/admin/activity-ratio",
      keywords: ["activity ratio", "rebote", "bounce", "embudo", "onboarding"],
    },
    {
      key: "auditoria",
      label: "Respuestas",
      path: "/admin/auditoria",
      keywords: ["auditoría de cuestionarios", "intentos", "simuladores"],
    },
  ],
};

const CONTENIDO: AdminModule = {
  id: "contenido",
  label: "Contenido",
  icon: "book",
  path: "/admin/banco",
  tabs: [
    {
      key: "banco",
      label: "Banco",
      path: "/admin/banco",
      keywords: ["banco de preguntas", "reactivos", "preguntas"],
    },
    {
      key: "contenido",
      label: "Clases y materiales",
      path: "/admin/contenido",
      keywords: ["clases", "materiales", "biblioteca", "pdf"],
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
  path: "/admin/yaris-chats",
  tabs: [
    {
      key: "yaris_chats",
      label: "Conversaciones",
      path: "/admin/yaris-chats",
      keywords: ["conversaciones con yaris", "tutora"],
    },
    {
      key: "operaciones_yaris",
      label: "Prompt y voces",
      path: "/admin/operaciones/yaris",
      keywords: ["yaris & ia", "prompt", "límites", "topes"],
    },
  ],
};

const AJUSTES: AdminModule = {
  id: "ajustes",
  label: "Ajustes",
  icon: "settings",
  path: "/admin/configuracion",
  tabs: [
    {
      key: "configuracion",
      label: "General",
      path: "/admin/configuracion",
      keywords: ["configuración interna", "precios", "mensajes", "salud de los datos"],
    },
    {
      key: "gamificacion",
      label: "FlightPoints",
      path: "/admin/gamificacion",
      keywords: ["gamificación", "puntos", "fp"],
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
  enVivo: "Con la app abierta y con interacción en los últimos 5 minutos.",
  sesiones: "Sesiones registradas en la app (Comportamiento): mide uso, no estudiantes únicos.",
} as const;
