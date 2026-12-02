/**
 * Ranking por ejercicio — puente del navegador.
 *
 * Con nube: sube primero lo pendiente de la colección (para que el intento
 * recién terminado ya esté en el servidor) y pide la tabla al servidor.
 * Sin nube (modo demo, variables de Supabase vacías) no hay servidor: se arma
 * una tabla de muestra con las sesiones guardadas en este navegador, con la
 * misma lógica pura y la misma regla de privacidad. Nunca truena: a lo sumo
 * devuelve "no disponible".
 */
import { cloudEnabled, cloudSessionActive, flushCloudWrites, type User } from "@/lib/store";
import { read } from "@/lib/store/db";
import { identidadPorDefecto } from "./community-display";
import {
  EXERCISE_COLLECTION,
  buildBestIndex,
  buildLeaderboard,
  leaderboardNoDisponible,
  rankAttempts,
  type ExerciseLeaderboardData,
  type ExerciseModule,
  type UserStateRow,
} from "./exercise-ranking";
import { getExerciseLeaderboard } from "./fp.functions";

export interface CargaRanking {
  module: ExerciseModule;
  exerciseId: string;
  viewerId: string;
  /** Recién terminó un examen: sube la colección antes de consultar. */
  fresh?: boolean;
  limit?: number;
}

/** Tabla de muestra con las sesiones locales (sólo modo demo). */
function rankingDemo(c: CargaRanking): ExerciseLeaderboardData {
  const now = Date.now();
  const registros = read<{ userId?: string }[]>(EXERCISE_COLLECTION[c.module], []);
  const porUsuario = new Map<string, unknown[]>();
  registros.forEach((r) => {
    if (!r?.userId) return;
    const list = porUsuario.get(r.userId) ?? [];
    list.push(r);
    porUsuario.set(r.userId, list);
  });
  const rows: UserStateRow[] = [...porUsuario].map(([user_id, data]) => ({ user_id, data }));
  const usuarios = read<User[]>("users", []);
  const admins = new Set(usuarios.filter((u) => u.role === "admin").map((u) => u.id));
  const mejores = buildBestIndex(c.module, rows, now).get(c.exerciseId) ?? new Map();
  const ranked = rankAttempts(mejores.values(), admins);
  // Sin perfiles de Comunidad locales: todos con la privacidad por defecto (indicativo).
  const identidades = new Map(ranked.map((r) => [r.userId, identidadPorDefecto(r.userId)]));
  return {
    ...buildLeaderboard({
      module: c.module,
      exerciseId: c.exerciseId,
      ranked,
      viewerId: c.viewerId,
      limit: c.limit,
      identidades,
      esAdmin: admins.has(c.viewerId),
      miMejorPropio: mejores.get(c.viewerId) ?? null,
      nowMs: now,
    }),
    demo: true,
  };
}

/** Devuelve el ranking del ejercicio; lanza sólo si el servidor falla. */
export async function cargarRankingEjercicio(c: CargaRanking): Promise<ExerciseLeaderboardData> {
  if (typeof window === "undefined") return leaderboardNoDisponible(c.module, c.exerciseId);
  if (!cloudEnabled()) {
    try {
      return rankingDemo(c);
    } catch {
      return leaderboardNoDisponible(c.module, c.exerciseId);
    }
  }
  if (!cloudSessionActive()) return leaderboardNoDisponible(c.module, c.exerciseId);
  if (c.fresh) await flushCloudWrites([EXERCISE_COLLECTION[c.module]]).catch(() => false);
  return getExerciseLeaderboard({
    data: {
      module: c.module,
      exerciseId: c.exerciseId,
      ...(c.limit ? { limit: c.limit } : {}),
      ...(c.fresh ? { fresh: true } : {}),
    },
  });
}
