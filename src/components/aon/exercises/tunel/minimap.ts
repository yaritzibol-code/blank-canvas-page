/**
 * AON · Túnel 3D — minimapa del HUD: la sección del túnel vista de frente,
 * con la posición de la nave y, tenues, las aberturas de la siguiente
 * compuerta. Se dibuja en un SVG con viewBox centrado en el eje (radio 1) y y
 * hacia ABAJO (SVG), así que cada punto (x, y) del túnel va a (x, −y).
 */
import { sectorCenterAt, type TunelObstacle } from "@/modules/aon/tunel";

/** viewBox del minimapa (deja margen para el borde). */
export const MINIMAP_VIEWBOX = "-1.12 -1.12 2.24 2.24";

function f(n: number): string {
  return n.toFixed(3);
}

/**
 * Trazado SVG de las aberturas de `ob` en el instante de rotación `rotT`
 * (mismo reloj que la colisión). Sectores = cuñas desde el eje; huecos =
 * círculos.
 */
export function minimapOpeningsPath(
  ob: Pick<TunelObstacle, "sectors" | "holes">,
  rotT: number,
): string {
  let d = "";
  for (const sec of ob.sectors) {
    const c = sectorCenterAt(sec, rotT);
    const a0 = c - sec.aperture / 2;
    const a1 = c + sec.aperture / 2;
    const large = sec.aperture > Math.PI ? 1 : 0;
    // Ángulo creciente = antihorario en pantalla con y invertida → sweep 0.
    d += `M0 0L${f(Math.cos(a0))} ${f(-Math.sin(a0))}A1 1 0 ${large} 0 ${f(Math.cos(a1))} ${f(-Math.sin(a1))}Z`;
  }
  for (const h of ob.holes) {
    const x = h.x;
    const y = -h.y;
    d += `M${f(x - h.r)} ${f(y)}a${f(h.r)} ${f(h.r)} 0 1 0 ${f(2 * h.r)} 0a${f(h.r)} ${f(h.r)} 0 1 0 ${f(-2 * h.r)} 0Z`;
  }
  return d;
}
