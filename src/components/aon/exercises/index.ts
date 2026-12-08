/**
 * Registro de componentes de ejercicio AON. Cada uno se carga bajo demanda
 * para que el hub no descargue el código de todos los ejercicios.
 */
import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { AonExerciseId, AonRunProps } from "@/modules/aon/types";

type ExerciseComponent = LazyExoticComponent<ComponentType<AonRunProps>>;
type Loader = () => Promise<{ default: ComponentType<AonRunProps> }>;

const LOADERS: Record<AonExerciseId, Loader> = {
  calculos: () => import("./CalculosExercise").then((m) => ({ default: m.CalculosExercise })),
  conteo: () => import("./ConteoExercise").then((m) => ({ default: m.ConteoExercise })),
  figuras: () => import("./FigurasExercise").then((m) => ({ default: m.FigurasExercise })),
  flechas: () => import("./FlechasExercise").then((m) => ({ default: m.FlechasExercise })),
  instrumentos: () =>
    import("./InstrumentosExercise").then((m) => ({ default: m.InstrumentosExercise })),
  multitarea: () => import("./MultitareaExercise").then((m) => ({ default: m.MultitareaExercise })),
  tunel: () => import("./TunelExercise").then((m) => ({ default: m.TunelExercise })),
  memoria: () => import("./MemoriaExercise").then((m) => ({ default: m.MemoriaExercise })),
  sudoku: () => import("./SudokuExercise").then((m) => ({ default: m.SudokuExercise })),
  razonamiento: () =>
    import("./RazonamientoExercise").then((m) => ({ default: m.RazonamientoExercise })),
};

export const AON_EXERCISE_COMPONENTS = Object.fromEntries(
  (Object.keys(LOADERS) as AonExerciseId[]).map((id) => [id, lazy(LOADERS[id])]),
) as Record<AonExerciseId, ExerciseComponent>;

/**
 * Descarga por adelantado el código de un ejercicio (p. ej. al abrir su
 * briefing) para que al terminar el conteo no haya pantalla de carga. El
 * Túnel 3D incluye Three.js, así que conviene adelantarlo.
 */
export function preloadAonExercise(id: AonExerciseId): void {
  void LOADERS[id]().catch(() => {});
}
