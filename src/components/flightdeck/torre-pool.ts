/**
 * Streams de torre "pre-sintonizados" en el navegador.
 *
 * Conectar a un stream de LiveATC tarda unos segundos (redirección al
 * servidor de audio + búfer inicial). Para que al alumno le suene al instante:
 *
 *  - El stream del aeropuerto elegido empieza a sintonizarse en silencio
 *    (`muted`) en cuanto se abre el home. Los navegadores sí permiten
 *    reproducir audio silenciado sin un gesto, así que cuando el alumno toca
 *    la pantalla sólo se le sube el volumen: ya está en vivo.
 *  - Al pasar el cursor o enfocar otro destino se pre-sintoniza también.
 *  - Al cambiar de aeropuerto, el anterior se queda sintonizado en silencio un
 *    rato, por si regresa.
 *
 * Se limita a pocas conexiones y se sueltan las que llevan tiempo sin usarse.
 */

interface Entrada {
  audio: HTMLAudioElement;
  ultimoUso: number;
  enUso: boolean;
}

const MAX_STREAMS = 1;
/** Un stream sin usar se suelta pasado este tiempo. */
const INACTIVO_MS = 90_000;

const pool = new Map<string, Entrada>();
let limpieza = 0;

/** Corta el stream del todo (p. ej. con la radio apagada). */
export function soltar(url: string) {
  const e = pool.get(url);
  if (!e) return;
  pool.delete(url);
  e.audio.pause();
  e.audio.removeAttribute("src");
  e.audio.load();
}

function programarLimpieza() {
  if (limpieza || typeof window === "undefined") return;
  limpieza = window.setInterval(() => {
    const ahora = Date.now();
    for (const [url, e] of pool) {
      if (!e.enUso && ahora - e.ultimoUso > INACTIVO_MS) soltar(url);
    }
    if (pool.size === 0) {
      window.clearInterval(limpieza);
      limpieza = 0;
    }
  }, 15_000);
}

function hacerEspacio() {
  if (pool.size < MAX_STREAMS) return;
  const libres = [...pool.entries()].filter(([, e]) => !e.enUso);
  libres.sort((a, b) => a[1].ultimoUso - b[1].ultimoUso);
  if (libres[0]) soltar(libres[0][0]);
}

function caido(audio: HTMLAudioElement | undefined): boolean {
  return !!audio && (audio.error !== null || audio.ended || audio.networkState === 3);
}

/** Abre (o reutiliza) el stream y lo deja sonando en silencio. */
export function sintonizar(url: string): HTMLAudioElement | null {
  if (typeof window === "undefined" || !url) return null;
  if (document.visibilityState === "hidden") return null;
  if (caido(pool.get(url)?.audio)) soltar(url);
  let e = pool.get(url);
  if (!e) {
    hacerEspacio();
    const audio = new Audio();
    audio.preload = "auto";
    audio.muted = true;
    audio.src = url;
    e = { audio, ultimoUso: Date.now(), enUso: false };
    pool.set(url, e);
    programarLimpieza();
  }
  e.ultimoUso = Date.now();
  if (e.audio.paused) void e.audio.play().catch(() => {});
  return e.audio;
}

/** ¿Ya está sonando (en silencio o no) y listo para oírse al instante? */
export function estaSintonizado(url: string): boolean {
  const e = pool.get(url);
  return !!e && !e.audio.paused && e.audio.readyState >= 3;
}

/** El stream deja de oírse pero sigue sintonizado un rato. */
export function liberar(url: string) {
  const e = pool.get(url);
  if (!e) return;
  e.enUso = false;
  e.ultimoUso = Date.now();
  e.audio.muted = true;
}

export function marcarEnUso(url: string) {
  const e = pool.get(url);
  if (e) e.enUso = true;
}

/** Pestaña oculta: se cortan todos para no gastar datos. */
export function pausarTodos() {
  for (const url of [...pool.keys()]) soltar(url);
}

/** Pide al navegador abrir la conexión con LiveATC antes de necesitarla. */
export function preconectar(url: string) {
  if (typeof document === "undefined" || !url) return;
  try {
    const origen = new URL(url).origin;
    if (document.querySelector(`link[rel="preconnect"][href="${origen}"]`)) return;
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = origen;
    document.head.appendChild(link);
  } catch {
    /* URL inválida: nada que preconectar */
  }
}
