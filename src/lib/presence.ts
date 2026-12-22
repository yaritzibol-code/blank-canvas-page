/**
 * Presencia en vivo — quién está dentro de FlightPath ahora mismo.
 *
 * Usa el canal de Realtime Presence de la nube (`fp:presencia`): cada pestaña
 * autenticada publica un estado efímero (usuario, pantalla, actividad) y el
 * panel admin lo observa en tiempo real. No hay tabla ni migración: si la
 * pestaña se cierra, la presencia desaparece sola.
 */
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supa } from "@/lib/store/cloud";

export const PRESENCE_CHANNEL = "fp:presencia";
/** Sin interacción por más de esto, la persona se muestra como "inactiva". */
export const IDLE_MS = 5 * 60 * 1000;

export interface PresenceState {
  /** Id de pestaña (una persona puede tener varias). */
  tabId: string;
  userId: string;
  nombre: string;
  email: string;
  role: string;
  plan: string;
  avatarPath?: string | null;
  /** Ruta técnica actual (`/dashboard/banco`). */
  ruta: string;
  /** Nombre legible de la pantalla. */
  pantalla: string;
  /** Qué está haciendo, si el módulo lo reportó ("Simulador potenciado"). */
  actividad?: string | null;
  /** ISO de cuándo entró esta pestaña. */
  desde: string;
  /** ISO de la última interacción real (teclado, puntero, foco). */
  ultimaInteraccion: string;
  activo?: boolean;
}

let ultimaInteraccionMs = 0;

export function marcarInteraccion(): void {
  ultimaInteraccionMs = Date.now();
}

export function ultimaInteraccion(): number {
  return ultimaInteraccionMs;
}

function viendoVideo(): boolean {
  if (document.activeElement?.tagName === "IFRAME" && document.hasFocus()) return true;
  return [...document.querySelectorAll("video")].some((v) => !v.paused && !v.muted);
}

export function estaActivo(): boolean {
  if (typeof document === "undefined" || document.visibilityState !== "visible") return false;
  return Date.now() - ultimaInteraccionMs <= IDLE_MS || viendoVideo();
}

/* ---------------------------------------------------------------- actividad */

let actividadActual: string | null = null;
const listeners = new Set<() => void>();

/**
 * Reporta qué está haciendo la persona en esta pestaña. Pasa `null` al salir
 * de la actividad (por ejemplo, al desmontar el cuestionario).
 */
export function setPresenceActivity(actividad: string | null): void {
  if (actividadActual === actividad) return;
  actividadActual = actividad;
  listeners.forEach((fn) => fn());
}

export function getPresenceActivity(): string | null {
  return actividadActual;
}

export function onPresenceActivityChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* ------------------------------------------------------------ ruta legible */

const RUTAS: { test: RegExp; label: string }[] = [
  { test: /^\/dashboard\/?$/, label: "Dashboard" },
  { test: /^\/dashboard\/materias\/.+/, label: "Detalle de materia" },
  { test: /^\/dashboard\/materias/, label: "Materias" },
  { test: /^\/dashboard\/banco/, label: "Banco de preguntas" },
  { test: /^\/dashboard\/linea-aerea/, label: "Línea aérea" },
  { test: /^\/dashboard\/estudiemos/, label: "Estudiemos juntos" },
  { test: /^\/dashboard\/flashcards/, label: "Flashcards" },
  { test: /^\/dashboard\/clases/, label: "Clases grabadas" },
  { test: /^\/dashboard\/biblioteca/, label: "Biblioteca" },
  { test: /^\/dashboard\/analisis/, label: "Análisis de Pathy" },
  { test: /^\/dashboard\/bitacora/, label: "Bitácora" },
  { test: /^\/dashboard\/recordatorios/, label: "Recordatorios" },
  { test: /^\/dashboard\/facturacion/, label: "Facturación" },
  { test: /^\/dashboard\/planes/, label: "Planes" },
  { test: /^\/dashboard\/perfil/, label: "Mi perfil" },
  { test: /^\/dashboard\/configuracion/, label: "Configuración" },
  { test: /^\/cuestionario/, label: "Cuestionario" },
  { test: /^\/simulador/, label: "Simulador" },
  { test: /^\/ciaac/, label: "CIAAC" },
  { test: /^\/checkout/, label: "Checkout" },
  { test: /^\/gracias/, label: "Pago confirmado" },
  { test: /^\/precios/, label: "Precios" },
  { test: /^\/admin\/?$/, label: "Panel admin" },
  { test: /^\/admin\//, label: "Panel admin" },
  { test: /^\/$/, label: "Portada" },
];

export function nombrePantalla(ruta: string): string {
  const limpia = ruta.split("?")[0];
  return RUTAS.find((r) => r.test.test(limpia))?.label ?? limpia;
}

/* ----------------------------------------------------------------- canal ---
 * Un solo canal por pestaña: la nube no admite dos suscripciones al mismo
 * tema sobre la misma conexión (la segunda nunca recibe el estado). Tanto el
 * hook que publica como la pantalla admin que observa usan este singleton.
 */

// Se genera de forma perezosa: en el runtime del servidor no se permite
// generar valores aleatorios al cargar el módulo (sólo dentro de un handler).
let tabIdCache: string | null = null;
export function tabId(): string {
  if (tabIdCache) return tabIdCache;
  tabIdCache =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `tab_${Math.random().toString(36).slice(2)}`;
  return tabIdCache;
}

let canal: RealtimeChannel | null = null;
let reintento = 0;
let estadoPropio: PresenceState | null = null;
let estadoCanal = "idle";
const oyentes = new Set<() => void>();

function avisar(): void {
  oyentes.forEach((fn) => fn());
}

function asegurarCanal(): RealtimeChannel | null {
  if (canal) return canal;
  const client = supa();
  if (!client) return null;
  const c = client.channel(PRESENCE_CHANNEL, { config: { presence: { key: tabId() } } });
  canal = c;
  c.on("presence", { event: "sync" }, avisar)
    .on("presence", { event: "join" }, avisar)
    .on("presence", { event: "leave" }, avisar)
    .subscribe((status) => {
      if (canal !== c) return;
      estadoCanal = status;
      if (status === "CLOSED") {
        canal = null;
        window.clearTimeout(reintento);
        reintento = window.setTimeout(() => {
          if (estadoPropio || oyentes.size > 0) asegurarCanal();
        }, 5000);
      }
      if (status === "SUBSCRIBED" && estadoPropio) void c.track(estadoPropio);
      avisar();
    });
  return c;
}

/** Publica (o actualiza) la presencia de esta pestaña. */
export function publicarPresencia(estado: PresenceState): void {
  estadoPropio = estado;
  const c = asegurarCanal();
  if (c && estadoCanal === "SUBSCRIBED") void c.track(estado);
}

/** Deja de publicar la presencia de esta pestaña (sin cerrar el canal). */
export function retirarPresencia(): void {
  estadoPropio = null;
  if (canal && estadoCanal === "SUBSCRIBED") void canal.untrack();
}

/** Se engancha al canal compartido; devuelve la función para desengancharse. */
export function observarPresencia(fn: () => void): () => void {
  oyentes.add(fn);
  asegurarCanal();
  return () => {
    oyentes.delete(fn);
  };
}

/** Lista agregada por persona con el estado actual del canal. */
export function presenciaActual(): PresenciaUsuario[] {
  if (!canal) return [];
  return agruparPorUsuario(
    aplanarPresencia(canal.presenceState() as unknown as Record<string, unknown[]>),
  );
}

export function presenciaConectada(): boolean {
  return estadoCanal === "SUBSCRIBED";
}

/** Aplana el objeto de presencia de Supabase a una lista de estados. */
export function aplanarPresencia(raw: Record<string, unknown[]>): PresenceState[] {
  const out: PresenceState[] = [];
  for (const entradas of Object.values(raw ?? {})) {
    for (const entrada of entradas ?? []) {
      const e = entrada as Partial<PresenceState>;
      if (e && typeof e.userId === "string" && e.userId) out.push(e as PresenceState);
    }
  }
  return out;
}

/** Una persona (varias pestañas colapsadas en una fila). */
export interface PresenciaUsuario {
  userId: string;
  nombre: string;
  email: string;
  role: string;
  plan: string;
  avatarPath?: string | null;
  pantalla: string;
  ruta: string;
  actividad?: string | null;
  desde: string;
  ultimaInteraccion: string;
  pestanas: number;
  inactivo: boolean;
}

export function agruparPorUsuario(
  estados: PresenceState[],
  ahora = Date.now(),
): PresenciaUsuario[] {
  const mapa = new Map<string, PresenciaUsuario>();
  for (const e of estados) {
    const previo = mapa.get(e.userId);
    const inactivo =
      typeof e.activo === "boolean"
        ? !e.activo
        : ahora - new Date(e.ultimaInteraccion).getTime() > IDLE_MS;
    if (!previo) {
      mapa.set(e.userId, {
        userId: e.userId,
        nombre: e.nombre,
        email: e.email,
        role: e.role,
        plan: e.plan,
        avatarPath: e.avatarPath ?? null,
        pantalla: e.pantalla,
        ruta: e.ruta,
        actividad: e.actividad ?? null,
        desde: e.desde,
        ultimaInteraccion: e.ultimaInteraccion,
        pestanas: 1,
        inactivo,
      });
      continue;
    }
    previo.pestanas += 1;
    // Nos quedamos con la pestaña de interacción más reciente: es la que
    // realmente refleja qué está haciendo la persona.
    if (new Date(e.ultimaInteraccion) > new Date(previo.ultimaInteraccion)) {
      previo.pantalla = e.pantalla;
      previo.ruta = e.ruta;
      previo.actividad = e.actividad ?? null;
      previo.ultimaInteraccion = e.ultimaInteraccion;
    }
    previo.inactivo = previo.inactivo && inactivo;
    if (new Date(e.desde) < new Date(previo.desde)) previo.desde = e.desde;
  }
  return [...mapa.values()].sort(
    (a, b) => new Date(b.ultimaInteraccion).getTime() - new Date(a.ultimaInteraccion).getTime(),
  );
}

export const SENAL_ACTIVA_MS = 45_000;

export interface SenalActividad {
  userId: string;
  nombre: string;
  email: string;
  role: string;
  plan: string;
  ruta: string;
  pantalla: string;
  desde: string;
  haceMs: number;
}

export function combinarEnVivo(
  canalActual: PresenciaUsuario[],
  senales: SenalActividad[],
  ahora = Date.now(),
): PresenciaUsuario[] {
  const enCanal = new Set(canalActual.map((p) => p.userId));
  const extra = senales
    .filter((s) => !enCanal.has(s.userId) && s.haceMs <= SENAL_ACTIVA_MS)
    .map((s) => ({
      userId: s.userId,
      nombre: s.nombre || s.email || "Sin nombre",
      email: s.email,
      role: s.role,
      plan: s.plan,
      pantalla: s.pantalla,
      ruta: s.ruta,
      actividad: null,
      desde: s.desde,
      ultimaInteraccion: new Date(ahora - s.haceMs).toISOString(),
      pestanas: 1,
      inactivo: false,
    }));
  return [...canalActual, ...extra];
}
