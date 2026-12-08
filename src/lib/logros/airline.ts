/**
 * Logros Elite de Evaluación de Línea Aérea (86–99) — contexto puro.
 *
 * Se calcula con el historial de AON (`aon_sessions`) e Inglés
 * (`english_sessions`). Es puro a propósito: el navegador lo usa para
 * desbloquear el logro y el servidor lo recalcula con las filas sincronizadas
 * antes de pagar sus FlightPoints (no basta con que el cliente diga "lo tengo").
 *
 * Se reutiliza la misma validación de sesión que las recompensas de FP: una
 * práctica sólo cuenta si se concluyó completa.
 */
import {
  AON_ALTA_PRESION,
  ENGLISH_IDS,
  validarSesionAon,
  validarSesionIngles,
  type SesionValida,
} from "@/lib/fp/modules-rewards";
import { diaMx } from "@/lib/fp/shared";

export interface AirlineCtx {
  /** Mejor puntaje de examen por ejercicio AON. */
  aonExamenMejor: Record<string, number>;
  /** Ejercicios AON con práctica Nivel 5 completa y ≥ 90 %. */
  aonPractica5de90: string[];
  /** Ejercicios AON con 100 % en examen. */
  aonExamen100: string[];
  /** Hubo un día (México) con ≥ 90 % en examen de los 4 módulos de alta presión. */
  aonAltaPresionMismoDia: boolean;
  /** Mayor racha de exámenes AON consecutivos con ≥ 90 %. */
  aonExamen90Consecutivos: number;
  /** Mejor puntaje de examen por ejercicio de Inglés (incluye "mock"). */
  inglesExamenMejor: Record<string, number>;
  /** Ejercicios de Inglés con Practice Level 5 completa y ≥ 90 %. */
  inglesPractica5de90: string[];
  /** Ejercicios de Inglés (sin Mock) con 100 % en Exam. */
  inglesExamen100: string[];
  /** Mayor racha de Full Mock Tests consecutivos con ≥ 85 %. */
  mock85Consecutivos: number;
  /** Fecha de la sesión válida más reciente (para fechar pagos del servidor). */
  ultimaFecha: string | null;
}

function racha(valores: number[], ok: (v: number) => boolean): number {
  let max = 0;
  let run = 0;
  for (const v of valores) {
    run = ok(v) ? run + 1 : 0;
    if (run > max) max = run;
  }
  return max;
}

function mejores(sesiones: SesionValida[]): Record<string, number> {
  const out: Record<string, number> = {};
  sesiones.forEach((s) => {
    out[s.exerciseId] = Math.max(out[s.exerciseId] ?? 0, s.score);
  });
  return out;
}

export function buildAirlineCtx(
  aonRecs: unknown[],
  inglesRecs: unknown[],
  nowMs: number = Date.now(),
): AirlineCtx {
  const porFecha = (a: SesionValida, b: SesionValida) => a.date.localeCompare(b.date);
  const aon = aonRecs
    .map((r) => validarSesionAon(r, null, nowMs))
    .filter((s): s is SesionValida => !!s && !s.sospecha)
    .sort(porFecha);
  const ingles = inglesRecs
    .map((r) => validarSesionIngles(r, null, nowMs))
    .filter((s): s is SesionValida => !!s && !s.sospecha)
    .sort(porFecha);

  const aonExamenes = aon.filter((s) => s.mode === "exam");
  const inglesExamenes = ingles.filter((s) => s.mode === "exam");
  const mocks = inglesExamenes.filter((s) => s.exerciseId === "mock");

  const altaPorDia = new Map<string, Set<string>>();
  aonExamenes.forEach((s) => {
    if (s.score < 90 || !AON_ALTA_PRESION.includes(s.exerciseId)) return;
    const d = diaMx(s.date);
    if (!altaPorDia.has(d)) altaPorDia.set(d, new Set());
    altaPorDia.get(d)!.add(s.exerciseId);
  });

  const ultima =
    [...aon, ...ingles]
      .map((s) => s.date)
      .sort()
      .at(-1) ?? null;
  const unicos = (xs: string[]) => [...new Set(xs)];

  return {
    aonExamenMejor: mejores(aonExamenes),
    aonPractica5de90: unicos(
      aon
        .filter((s) => s.mode === "practice" && s.level === 5 && s.score >= 90)
        .map((s) => s.exerciseId),
    ),
    aonExamen100: unicos(aonExamenes.filter((s) => s.score >= 100).map((s) => s.exerciseId)),
    aonAltaPresionMismoDia: [...altaPorDia.values()].some((set) =>
      AON_ALTA_PRESION.every((id) => set.has(id)),
    ),
    aonExamen90Consecutivos: racha(
      aonExamenes.map((s) => s.score),
      (v) => v >= 90,
    ),
    inglesExamenMejor: mejores(inglesExamenes),
    inglesPractica5de90: unicos(
      ingles
        .filter((s) => s.mode === "practice" && s.level === 5 && s.score >= 90)
        .map((s) => s.exerciseId),
    ),
    inglesExamen100: unicos(
      inglesExamenes
        .filter(
          (s) => s.exerciseId !== "mock" && s.score >= 100 && ENGLISH_IDS.includes(s.exerciseId),
        )
        .map((s) => s.exerciseId),
    ),
    mock85Consecutivos: racha(
      mocks.map((s) => s.score),
      (v) => v >= 85,
    ),
    ultimaFecha: ultima,
  };
}

export function airlineCtxVacio(): AirlineCtx {
  return buildAirlineCtx([], []);
}
