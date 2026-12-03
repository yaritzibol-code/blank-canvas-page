/** Formatos puros de las páginas de Comunicación del panel admin. */

const DIAS_LARGO = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

/** Resumen legible de los días activos ("L a V", "diario", "lunes, miércoles"). */
export function diasTexto(dias: boolean[]): string {
  const on = dias.map((d, i) => (d ? i : -1)).filter((i) => i >= 0);
  if (on.length === 0) return "sin días";
  if (on.length === 7) return "todos los días";
  if (on.length === 5 && on.every((d, i) => d === i)) return "lunes a viernes";
  if (on.length === 2 && on[0] === 5 && on[1] === 6) return "fines de semana";
  return on.map((i) => DIAS_LARGO[i]).join(", ");
}
