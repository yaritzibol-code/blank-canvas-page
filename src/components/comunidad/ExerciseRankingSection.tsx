/**
 * Comunidad › Ranking por ejercicio.
 *
 * Selector de módulo (AON · Inglés · COMPASS) y de ejercicio con los nombres
 * de la config de cada módulo (más el Full Mock Test de Inglés). La tabla es
 * la misma `ExerciseLeaderboard` que aparece al terminar un examen. Abierta
 * a todos los planes: quien está en Básica la ve en modo lectura.
 */
import { useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import {
  EXERCISE_ACCENT,
  EXERCISE_MODULES,
  exerciseOptions,
  type ExerciseModule,
} from "@/lib/fp/exercise-ranking";
import { ExerciseLeaderboard } from "./ExerciseLeaderboard";

export function ExerciseRankingSection() {
  const [module, setModule] = useState<ExerciseModule>("aon");
  const opciones = exerciseOptions(module);
  const [porModulo, setPorModulo] = useState<Record<ExerciseModule, string>>({
    aon: exerciseOptions("aon")[0]!.id,
    english: exerciseOptions("english")[0]!.id,
    compass: exerciseOptions("compass")[0]!.id,
  });
  const exerciseId = porModulo[module];
  const idx = EXERCISE_MODULES.findIndex((m) => m.id === module);

  return (
    <section
      className="cm-card cm-rise p-4 sm:p-6"
      style={{ ["--cm-acento" as string]: EXERCISE_ACCENT[module], animationDelay: "160ms" }}
      aria-labelledby="ranking-ejercicio-titulo"
      data-testid="ranking-por-ejercicio"
    >
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className="cm-rank-icon">
          <Icon n="target" size={18} sw={1.8} />
        </span>
        <div className="min-w-0 flex-[1_1_200px]">
          <h2
            id="ranking-ejercicio-titulo"
            className="cm-display cm-ink text-[20px] leading-tight sm:text-[22px]"
          >
            Ranking por ejercicio
          </h2>
          <p className="cm-muted text-[12.5px]">
            La tabla de posiciones de cada examen. Cuenta el mejor examen de cada piloto.
          </p>
        </div>
      </div>

      <div className="xl-picker">
        <div
          className="cm-seg"
          role="tablist"
          aria-label="Módulo"
          style={{
            ["--cm-n" as string]: EXERCISE_MODULES.length,
            ["--cm-i" as string]: idx,
            maxWidth: 420,
          }}
        >
          <span className="cm-seg-thumb" aria-hidden="true" />
          {EXERCISE_MODULES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={module === m.id}
              onClick={() => setModule(m.id)}
              className="cm-seg-btn"
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="xl-chips" role="group" aria-label="Ejercicio">
          {opciones.map((e) => (
            <button
              key={e.id}
              type="button"
              className="xl-chip"
              aria-pressed={exerciseId === e.id}
              onClick={() => setPorModulo((p) => ({ ...p, [module]: e.id }))}
            >
              {e.name}
            </button>
          ))}
        </div>
      </div>

      <ExerciseLeaderboard module={module} exerciseId={exerciseId} variant="comunidad" lang="es" />
    </section>
  );
}
