/**
 * Arte ilustrado de AON e INGLÉS (generado con Higgsfield; WebP en public/).
 * Todo es opcional: sin entrada, cada portada usa su escena vectorial.
 */
import type { AonExerciseId } from "@/modules/aon/types";
import type { EnglishExerciseId } from "@/modules/english/types";

export const AON_COVER_ART: Partial<Record<AonExerciseId, string>> = {
  calculos: "/aon/calculos.webp",
  conteo: "/aon/conteo.webp",
  figuras: "/aon/figuras.webp",
  flechas: "/aon/flechas.webp",
  instrumentos: "/aon/instrumentos.webp",
  multitarea: "/aon/multitarea.webp",
  tunel: "/aon/tunel.webp",
  memoria: "/aon/memoria.webp",
  sudoku: "/aon/sudoku.webp",
};

/** Fondo del escenario de los ejercicios AON. */
export const AON_STAGE_ART = "/aon/stage.webp";

/** Portadas de la sección Exercises de INGLÉS. */
export const ENGLISH_COVER_ART: Record<EnglishExerciseId | "mock", string> = {
  atc: "/ingles/atc.webp",
  completion: "/ingles/completion.webp",
  definitions: "/ingles/definitions.webp",
  grouping: "/ingles/grouping.webp",
  spelling: "/ingles/spelling.webp",
  mock: "/ingles/mock.webp",
};

/** Panel de radio VHF de cabina (fondo del reproductor de ATC Listening). */
export const ENGLISH_VHF_ART = "/ingles/vhf.webp";

/** Fondo del escenario de los ejercicios de INGLÉS. */
export const ENGLISH_STAGE_ART = "/ingles/stage.webp";

/** Insignias de alas por banda de puntuación (reporte de resultados). */
export const WINGS_ART = {
  gold: "/aon/wings-gold.webp",
  silver: "/aon/wings-silver.webp",
  bronze: "/aon/wings-bronze.webp",
} as const;

/**
 * Sprites renderizados desde modelos 3D (Higgsfield → Three.js, vista fija).
 * El avión cenital tiene la nariz hacia ARRIBA (0°): rotarlo con CSS/canvas da
 * orientaciones exactas. `planeTopFlat` no tiene sombra (útil cuando la sombra
 * desplazada podría confundir la lectura de la orientación).
 */
export const AON_SPRITES = {
  planeTop: "/aon/sprites/plane-top.webp",
  planeTopFlat: "/aon/sprites/plane-top-flat.webp",
  tree: "/aon/sprites/tree.webp",
  house: "/aon/sprites/house.webp",
  cloud: "/aon/sprites/cloud.webp",
  balloon: "/aon/sprites/balloon.webp",
  tower: "/aon/sprites/tower.webp",
  beacon: "/aon/sprites/beacon.webp",
} as const;

/** Texturas de los escenarios. */
export const AON_TEXTURES = {
  /** Pantalla de radar redonda con bisel (1024², el círculo útil ocupa ~72% central). */
  radar: "/aon/tex/radar.webp",
  /** Carcasa de instrumento de cabina vacía, fondo transparente (640²). */
  bezel: "/aon/tex/bezel.webp",
  /** Mapa nocturno cenital repetible en vertical (1024 de ancho). */
  terrain: "/aon/tex/terrain.webp",
  /** Paneles sci-fi repetibles para las paredes del túnel. */
  tunnelWall: "/aon/tex/tunnel-wall.webp",
  /** Núcleo de luz del fondo del túnel. */
  spaceCore: "/aon/tex/space-core.webp",
} as const;

/** Modelos 3D optimizados (meshopt + texturas WebP) para Three.js. */
export const AON_MODELS = {
  ship: "/aon/models/ship.glb",
  beacon: "/aon/models/beacon.glb",
} as const;
