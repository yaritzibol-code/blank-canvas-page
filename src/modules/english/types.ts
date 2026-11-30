/**
 * Módulo INGLÉS — tipos compartidos de la sección EXERCISES.
 *
 * La documentación interna está en español; todo texto visible para el
 * usuario dentro de los ejercicios (enunciados, opciones, explicaciones y
 * botones) va en inglés.
 *
 * Los niveles 1-5 son bandas de diseño de FlightPath alineadas como
 * referencia con el MCER/CEFR (B1, B1+, B2, B2+, C1). No son una
 * certificación oficial.
 */

export type EnglishExerciseId = "atc" | "completion" | "definitions" | "grouping" | "spelling";

export type EnglishMode = "practice" | "exam";

export type EnglishLevel = 1 | 2 | 3 | 4 | 5;

/** Reactivo de opción múltiple (Sentence Completion, Definitions, Word Grouping, Spelling). */
export interface EnglishItem {
  /** Id estable y único dentro de su banco ("sc-1-01"). */
  id: string;
  level: EnglishLevel;
  /**
   * Instrucción corta en inglés ("Choose the word that best completes the sentence.").
   * Si se omite, el ejercicio usa su instrucción por defecto.
   */
  prompt?: string;
  /**
   * Cuerpo del reactivo. Sentence Completion: la oración con "_____" en el hueco.
   * Definitions: la definición. Word Grouping: "Runway – Taxiway – Apron – _____".
   * Spelling: vacío o una pista opcional.
   */
  stem: string;
  /** Exactamente cuatro opciones (A-D). */
  options: [string, string, string, string];
  /** Índice 0-3 de la opción correcta. */
  answer: 0 | 1 | 2 | 3;
  /** Explicación en inglés (se muestra en Practice tras responder). */
  explanation: string;
  /** Tema o categoría ("Past perfect", "Aviation English", "Synonyms"…). */
  category: string;
  /** Ejemplo de uso en una oración (Definitions; opcional en otros). */
  example?: string;
}

/** Banco de reactivos de un ejercicio. */
export type EnglishBank = readonly EnglishItem[];
