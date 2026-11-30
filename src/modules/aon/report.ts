/**
 * Reporte de resultados AON: convierte el `AonOutcome` de un ejercicio en el
 * resumen que se muestra y se guarda (puntuación, precisión, tiempos, errores,
 * áreas a reforzar). Reglas deterministas y explicables, sin IA.
 */
import type { AonBreakdownRow, AonOutcome } from "./types";

export interface AonSummary {
  score: number;
  /** 0-100 sobre los reactivos contabilizados. */
  accuracy: number;
  avgResponseSec: number | null;
  /** Filas del desglose con peor desempeño (para "áreas a reforzar"). */
  weakAreas: AonBreakdownRow[];
  advice: string;
}

export function pct(correct: number, total: number): number {
  return total > 0 ? Math.round((correct / total) * 100) : 0;
}

export function mean(xs: number[]): number | null {
  if (xs.length === 0) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function fmtSec(sec: number | null | undefined, digits = 1): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return "—";
  if (sec >= 90) return `${Math.floor(sec / 60)} min ${Math.round(sec % 60)} s`;
  return `${sec.toFixed(digits)} s`;
}

export function summarizeOutcome(o: AonOutcome): AonSummary {
  const accuracy = pct(o.correct, o.total);
  const score = Math.max(0, Math.min(100, Math.round(o.score ?? accuracy)));
  const avg = mean(o.responseTimesSec);
  const weakAreas = o.breakdown
    .filter((r) => r.total >= 1 && r.correct / r.total < 0.7)
    .sort((a, b) => a.correct / a.total - b.correct / b.total)
    .slice(0, 3);
  let advice: string;
  if (o.total === 0) {
    advice = "No hubo reactivos suficientes para evaluar. Repite la sesión completa.";
  } else if (score >= 85) {
    advice =
      "Desempeño sólido. Sube un nivel en Práctica o mide tu consistencia con otro Examen en unos días.";
  } else if (score >= 60) {
    advice = weakAreas.length
      ? `Base estable. Refuerza «${weakAreas[0].label}» en Práctica antes de tu siguiente examen.`
      : "Base estable. Repite este nivel en Práctica para ganar velocidad sin perder precisión.";
  } else {
    advice = weakAreas.length
      ? `Sesión de aprendizaje. Empieza por «${weakAreas[0].label}» en un nivel más bajo y repasa el tutorial si lo necesitas.`
      : "Sesión de aprendizaje. Baja un nivel en Práctica y prioriza la precisión antes que la velocidad.";
  }
  if (o.omitted > 0 && o.omitted >= Math.max(2, o.total * 0.2)) {
    advice += ` Dejaste ${o.omitted} sin responder: administra mejor el tiempo.`;
  }
  return { score, accuracy, avgResponseSec: avg, weakAreas, advice };
}

/** Agrega/actualiza una fila de desglose en una lista mutable. */
export function tallyRow(rows: AonBreakdownRow[], group: string, label: string, ok: boolean): void {
  let row = rows.find((r) => r.group === group && r.label === label);
  if (!row) {
    row = { group, label, correct: 0, total: 0 };
    rows.push(row);
  }
  row.total++;
  if (ok) row.correct++;
}
