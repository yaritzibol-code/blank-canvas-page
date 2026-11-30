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

/** Fondo del escenario de los ejercicios de INGLÉS. */
export const ENGLISH_STAGE_ART = "/ingles/stage.webp";
