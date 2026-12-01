/**
 * Sistema general de dificultad de AON.
 *
 * Cinco niveles seleccionables en Practice. En Exam la progresión es
 * predeterminada (no adaptativa): empieza en nivel 1, sube hasta el 5 y
 * cierra con una fase de reto final (nivel interno 6) ligeramente más
 * exigente que el nivel 5. Así las condiciones son comparables entre usuarios.
 */
import type { AonLevel } from "./types";

export const AON_LEVELS: { n: 1 | 2 | 3 | 4 | 5; name: string; summary: string }[] = [
  {
    n: 1,
    name: "Basic",
    summary:
      "Introducción a la mecánica. Pocos estímulos, instrucciones sencillas y más tiempo de respuesta.",
  },
  {
    n: 2,
    name: "Basic Intermediate",
    summary: "Más estímulos y un poco menos de tiempo. Aparecen distractores sencillos.",
  },
  {
    n: 3,
    name: "Intermediate",
    summary:
      "Mayor concentración, velocidad y precisión. Estímulos y patrones de dificultad media.",
  },
  {
    n: 4,
    name: "Advanced",
    summary: "Mayor velocidad, más elementos simultáneos y distractores parecidos.",
  },
  {
    n: 5,
    name: "Expert",
    summary: "Máxima dificultad de Practice: precisión, rapidez, memoria y atención sostenida.",
  },
];

export function levelName(level: number): string {
  if (level >= 6) return "Reto final";
  return AON_LEVELS[Math.max(0, Math.min(4, level - 1))].name;
}

/**
 * Reparto de la progresión de Exam: fracción acumulada del examen en la que
 * termina cada fase (niveles 1-5 y reto final).
 */
const EXAM_PHASE_ENDS = [0.14, 0.3, 0.48, 0.66, 0.85, 1] as const;

/**
 * Nivel de la fase de Exam para un avance `p` en [0, 1] (fracción de reactivos
 * o de tiempo transcurrido). Determinista: no depende de las respuestas.
 */
export function examLevelAt(p: number): AonLevel {
  const x = Math.max(0, Math.min(0.9999, p));
  const i = EXAM_PHASE_ENDS.findIndex((end) => x < end);
  return (i + 1) as AonLevel;
}

/** Nivel del reactivo `index` (0-based) de un examen de `total` reactivos. */
export function examLevelForItem(index: number, total: number): AonLevel {
  if (total <= 0) return 1;
  return examLevelAt((index + 0.5) / total);
}

/** Etiqueta corta de fase para el HUD del examen. */
export function examPhaseLabel(level: AonLevel): string {
  return level >= 6 ? "Reto final" : `Fase ${level}`;
}

/**
 * Interpola un parámetro numérico por nivel: `values` tiene 6 entradas
 * (niveles 1-5 + reto final). Útil para que cada ejercicio declare su tabla.
 */
export function byLevel<T>(values: readonly [T, T, T, T, T, T], level: number): T {
  return values[Math.max(0, Math.min(5, Math.round(level) - 1))];
}
