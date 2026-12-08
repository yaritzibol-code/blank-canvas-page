/**
 * Tipos compartidos del módulo AON (pruebas cognitivas de selección).
 *
 * AON es el nombre de la evaluación; los nombres de los ejercicios son
 * descriptivos de FlightPath y no se presentan como nombres oficiales.
 *
 * Contrato común: cada ejercicio es un componente que recibe `AonRunProps`
 * y, al terminar, entrega un `AonOutcome`. El runner convierte ese resultado
 * en un reporte (`AonReport`) y lo guarda separando PRÁCTICA de EXAMEN.
 */

export type AonExerciseId =
  | "calculos"
  | "conteo"
  | "figuras"
  | "flechas"
  | "instrumentos"
  | "multitarea"
  | "tunel"
  | "memoria"
  | "sudoku"
  | "razonamiento";

/** practice = el usuario elige nivel; exam = progresión fija 1→5 + reto final. */
export type AonMode = "practice" | "exam";

/**
 * Cómo corre una instancia del ejercicio. `tutorial` usa ejemplos propios
 * (separados del banco real), sin reloj y sin afectar estadísticas.
 */
export type AonRunMode = AonMode | "tutorial";

/** Nivel 1-5 seleccionable; 6 = fase de reto final (sólo dentro de Exam). */
export type AonLevel = 1 | 2 | 3 | 4 | 5 | 6;

export interface AonMetric {
  /** Clave estable ("collisions", "mean_diff"…). */
  key: string;
  label: string;
  /** Valor ya formateado ("82%", "1.4 s", "3"). */
  value: string;
  /** Lectura corta de la métrica. */
  hint?: string;
  /** Orienta el color: true = más alto es mejor; false = más bajo es mejor. */
  higherIsBetter?: boolean;
}

/**
 * Desglose por categoría/habilidad/nivel. `group` agrupa filas en el reporte
 * ("Categoría", "Tarea", "Nivel", "Giros"…); `label` es la fila.
 */
export interface AonBreakdownRow {
  group: string;
  label: string;
  correct: number;
  total: number;
}

/** Lo que cada componente de ejercicio entrega al terminar. */
export interface AonOutcome {
  /** Reactivos/eventos contabilizados. */
  total: number;
  correct: number;
  incorrect: number;
  /** Sin responder (tiempo agotado, coincidencias no detectadas…). */
  omitted: number;
  /** Tiempos de respuesta (s) de los reactivos respondidos. */
  responseTimesSec: number[];
  /** Duración efectiva de la sesión (s). */
  durationSec: number;
  /** Nivel más alto presentado (6 = reto final). */
  levelReached: AonLevel;
  /** Métricas propias del ejercicio, ya formateadas. */
  metrics: AonMetric[];
  breakdown: AonBreakdownRow[];
  /**
   * Score 0-100 cuando el ejercicio no se reduce a % de aciertos (Túnel,
   * Multitarea). Si se omite, score = aciertos / total.
   */
  score?: number;
  /** Salidas de foco / cambios de pestaña durante la sesión. */
  interruptions: number;
  /** Datos crudos numéricos por si el scoring se recalcula. */
  raw?: Record<string, number>;
}

/** Props que el runner entrega a cada ejercicio. */
export interface AonRunProps {
  mode: AonRunMode;
  /** Nivel elegido en Practice (1-5). En Exam se ignora: manda la progresión. */
  level: number;
  seed: number;
  /** Exam: reloj global visible en segundos. null en Practice/Tutorial (sin presión). */
  examSec: number | null;
  /** Duración de la sesión en tareas continuas (s). 0 en tareas por reactivos. */
  sessionSec: number;
  /** Reactivos/rondas planeados (0 = tarea continua por tiempo). */
  items: number;
  onFinish: (outcome: AonOutcome) => void;
  onQuit: () => void;
}
