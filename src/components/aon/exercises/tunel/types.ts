/**
 * AON · Túnel 3D — contrato entre la simulación (TunelExercise) y los
 * renderizadores (Three.js y el respaldo Canvas 2D).
 *
 * La simulación es la única autoridad: posición de la nave, recorrido, tiempo
 * y colisiones (`passesObstacle` en modules/aon/tunel.ts). Un renderizador sólo
 * dibuja ese estado y traduce el puntero a coordenadas del túnel.
 */
import type { TunelObstacle } from "@/modules/aon/tunel";

/** Profundidad de pista visible por delante de la nave (unidades de túnel). */
export const VIEW_DEPTH = 16;

/** Estado que la simulación entrega en cada frame (mutable, reutilizado). */
export interface TunelFrame {
  /** Tiempo simulado (s): reloj de los efectos (choque, paso). */
  t: number;
  /**
   * Reloj de rotación: los sectores se dibujan con `sectorCenterAt(sec, rotT)`,
   * el mismo valor con el que la simulación evalúa los choques.
   */
  rotT: number;
  /** Posición de la nave en la pista. */
  sPos: number;
  /** Velocidad de avance real (unidades / s, ≥ 0): 0 durante el rebote. */
  speed: number;
  /** Velocidad nominal (la de la barra SPEED), para normalizar efectos. */
  baseSpeed: number;
  /** Centro de la nave en el disco unidad (y hacia arriba). Autoritativo. */
  x: number;
  y: number;
  vx: number;
  /** Obstáculos por delante (orden de pista). */
  obs: readonly TunelObstacle[];
  /** Último choque / último paso limpio (tiempo simulado). */
  hitAt: number;
  passAt: number;
  /** Práctica / tutorial: se permite retroalimentación de acierto. */
  feedbackOn: boolean;
  /** Tutorial: marca dónde cruzará la nave la próxima compuerta. */
  showGuide: boolean;
}

export interface TunelRenderer {
  readonly kind: "webgl" | "canvas2d";
  /** Tamaño CSS del lienzo. */
  resize(w: number, h: number): void;
  render(frame: TunelFrame): void;
  /** Centro de la nave en píxeles CSS relativos al lienzo. */
  shipScreen(): { x: number; y: number };
  /** Paso limpio por la compuerta (efecto neutro, permitido en Examen). */
  gatePassed(ob: TunelObstacle, x: number, y: number): void;
  /** Choque con la compuerta: retroceso de cámara (sin sacudida con movimiento reducido). */
  gateHit(ob: TunelObstacle, x: number, y: number): void;
  dispose(): void;
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * ¿Hay WebGL2? (Three.js r187 lo requiere.) Se prueba con un lienzo
 * desechable para no ensuciar la consola con los errores del renderizador.
 */
export function hasWebGL2(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2");
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}
