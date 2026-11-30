/**
 * Registro de componentes de ejercicio AON. Cada uno se carga bajo demanda
 * para que el hub no descargue el código de los nueve ejercicios.
 */
import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { AonExerciseId, AonRunProps } from "@/modules/aon/types";

type ExerciseComponent = LazyExoticComponent<ComponentType<AonRunProps>>;

export const AON_EXERCISE_COMPONENTS: Record<AonExerciseId, ExerciseComponent> = {
  calculos: lazy(() => import("./CalculosExercise").then((m) => ({ default: m.CalculosExercise }))),
  conteo: lazy(() => import("./ConteoExercise").then((m) => ({ default: m.ConteoExercise }))),
  figuras: lazy(() => import("./FigurasExercise").then((m) => ({ default: m.FigurasExercise }))),
  flechas: lazy(() => import("./FlechasExercise").then((m) => ({ default: m.FlechasExercise }))),
  instrumentos: lazy(() =>
    import("./InstrumentosExercise").then((m) => ({ default: m.InstrumentosExercise })),
  ),
  multitarea: lazy(() =>
    import("./MultitareaExercise").then((m) => ({ default: m.MultitareaExercise })),
  ),
  tunel: lazy(() => import("./TunelExercise").then((m) => ({ default: m.TunelExercise }))),
  memoria: lazy(() => import("./MemoriaExercise").then((m) => ({ default: m.MemoriaExercise }))),
  sudoku: lazy(() => import("./SudokuExercise").then((m) => ({ default: m.SudokuExercise }))),
};
