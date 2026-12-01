/**
 * AON · Túnel 3D — geometría procedural de las compuertas, generada a partir de
 * los mismos datos que usa la lógica de colisión (modules/aon/tunel.ts).
 *
 * Correspondencia exacta con `passesObstacle`:
 *  - Sector (Abertura / Rotación / Hélice): la abertura es la cuña desde el eje
 *    [centro − apertura/2, centro + apertura/2]. Se dibuja como pared SÓLO el
 *    complemento angular (porciones de tarta desde el eje), de modo que el hueco
 *    visible es exactamente la cuña. Las piezas giran con `sectorCenterAt`.
 *  - Hueco (Aro / Huecos): disco con agujeros circulares del radio exacto.
 *  - La nave nunca supera |p| + r ≤ 0.99 (clampShip), por eso el collar
 *    estructural empieza en r = 1: nunca tapa una posición alcanzable.
 *  - Bordes y brillos se colocan del lado de la PARED (nunca invaden el hueco).
 *
 * Unidades: radio de juego = 1 (igual que la lógica). y hacia arriba.
 */
import * as THREE from "three";
import { wrapAngle, type TunelObstacle } from "@/modules/aon/tunel";

/** Radio interior del collar = límite visible del área de juego. */
export const PLAY_R = 1;
/** Radio de la pared del túnel. */
export const TUNNEL_R = 1.32;
/** Espesor del disco de la compuerta y del collar. */
export const GATE_T = 0.05;
export const COLLAR_T = 0.16;
/** Ancho del borde neón y de su halo. */
const RIM_W = 0.022;
const GLOW_W = 0.12;
/** Segmentos de los círculos (error de cuerda < 0.0003 en r = 0.7). */
const CIRCLE_SEG = 128;

type V2 = [number, number];

/** Acumulador de cintas planas (posiciones + uv) en una sola geometría. */
class RibbonBuilder {
  pos: number[] = [];
  uv: number[] = [];
  idx: number[] = [];

  /**
   * Cinta a lo largo de `pts`, desplazada `width` según `normals` (hacia la
   * pared). v = 0 en el borde exacto, v = 1 en el extremo exterior.
   */
  add(pts: V2[], normals: V2[], width: number, z: number) {
    const base = this.pos.length / 3;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const [x, y] = pts[i];
      const [nx, ny] = normals[i];
      const u = n > 1 ? i / (n - 1) : 0;
      this.pos.push(x, y, z, x + nx * width, y + ny * width, z);
      this.uv.push(u, 0, u, 1);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = base + i * 2;
      this.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  /** Circunferencia completa con normal hacia fuera (`sign` = 1) o hacia dentro (−1). */
  circle(cx: number, cy: number, r: number, width: number, z: number, sign = 1) {
    const pts: V2[] = [];
    const nrm: V2[] = [];
    for (let i = 0; i <= CIRCLE_SEG; i++) {
      const a = (i / CIRCLE_SEG) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pts.push([cx + c * r, cy + s * r]);
      nrm.push([c * sign, s * sign]);
    }
    this.add(pts, nrm, width, z);
  }

  /** Rayo desde el eje en el ángulo `a`, desde `t0` hasta `t1`, desplazado hacia `side`. */
  ray(a: number, t0: number, t1: number, sideAngle: number, width: number, z: number) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const n: V2 = [Math.cos(sideAngle), Math.sin(sideAngle)];
    this.add(
      [
        [c * t0, s * t0],
        [c * t1, s * t1],
      ],
      [n, n],
      width,
      z,
    );
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** Intervalos angulares sólidos [a0, a1] (a1 > a0) del complemento de las cuñas. */
export function solidIntervals(
  sectors: readonly { center0: number; aperture: number }[],
  ref: number,
): [number, number][] {
  const open = sectors
    .map((s) => {
      const c = wrapAngle(s.center0 - ref);
      return [c - s.aperture / 2, c + s.aperture / 2] as [number, number];
    })
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (let i = 0; i < open.length; i++) {
    const end = open[i][1];
    const nextStart = i + 1 < open.length ? open[i + 1][0] : open[0][0] + Math.PI * 2;
    if (nextStart - end > 1e-6) out.push([end, nextStart]);
  }
  return out;
}

export interface GateGeometry {
  /** Pared (disco con aberturas), extruida y centrada en z = 0. */
  wall: THREE.BufferGeometry;
  /** Bordes exactos de las aberturas (cara frontal). */
  rim: THREE.BufferGeometry;
  /** Halo suave de los bordes, del lado de la pared. */
  glow: THREE.BufferGeometry;
  /** true si las piezas giran (la rotación se aplica al grupo con sectorCenterAt). */
  rotating: boolean;
  /** Ángulo de referencia: el grupo rota a sectorCenterAt(sectors[0], t). */
  hasSectors: boolean;
}

/** Construye la geometría de una compuerta en su marco local. */
export function buildGateGeometry(ob: Pick<TunelObstacle, "sectors" | "holes">): GateGeometry {
  const zf = GATE_T / 2 + 0.004;
  const extrude = { depth: GATE_T, bevelEnabled: false, curveSegments: CIRCLE_SEG };
  const rim = new RibbonBuilder();
  const glow = new RibbonBuilder();
  let wall: THREE.BufferGeometry;
  const R = PLAY_R + 0.03; // se solapa con el collar: sin juntas visibles

  if (ob.sectors.length > 0) {
    const ref = ob.sectors[0].center0;
    const shapes: THREE.Shape[] = [];
    for (const [a0, a1] of solidIntervals(ob.sectors, ref)) {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.lineTo(Math.cos(a0) * R, Math.sin(a0) * R);
      sh.absarc(0, 0, R, a0, a1, false);
      sh.lineTo(0, 0);
      shapes.push(sh);
      // Bordes sobre los rayos, desplazados hacia el interior de la porción
      // sólida. Cerca del eje se recortan para no cruzar al otro lado.
      const slice = a1 - a0;
      const t0r = slice < Math.PI / 2 ? RIM_W / Math.tan(slice) : 0;
      const t0g = slice < Math.PI / 2 ? GLOW_W / Math.tan(slice) : 0;
      rim.ray(a0, t0r, PLAY_R, a0 + Math.PI / 2, RIM_W, zf);
      rim.ray(a1, t0r, PLAY_R, a1 - Math.PI / 2, RIM_W, zf);
      glow.ray(a0, t0g, PLAY_R, a0 + Math.PI / 2, GLOW_W, zf + 0.001);
      glow.ray(a1, t0g, PLAY_R, a1 - Math.PI / 2, GLOW_W, zf + 0.001);
    }
    wall = new THREE.ExtrudeGeometry(shapes, extrude);
  } else {
    const sh = new THREE.Shape();
    sh.absarc(0, 0, R, 0, Math.PI * 2, false);
    for (const h of ob.holes) {
      const p = new THREE.Path();
      p.absarc(h.x, h.y, h.r, 0, Math.PI * 2, true);
      sh.holes.push(p);
      rim.circle(h.x, h.y, h.r, RIM_W, zf);
      glow.circle(h.x, h.y, h.r, GLOW_W, zf + 0.001);
    }
    wall = new THREE.ExtrudeGeometry(sh, extrude);
  }
  wall.translate(0, 0, -GATE_T / 2);
  return {
    wall,
    rim: rim.build(),
    glow: glow.build(),
    rotating: ob.sectors.some((s) => s.omega !== 0),
    hasSectors: ob.sectors.length > 0,
  };
}

export interface CollarGeometry {
  /** Anillo estructural extruido entre PLAY_R y la pared del túnel. */
  body: THREE.BufferGeometry;
  /** Borde neón interior (r = 1) y luces de posición del collar. */
  rim: THREE.BufferGeometry;
  glow: THREE.BufferGeometry;
}

/** Geometría compartida del collar (igual en todas las compuertas). */
export function buildCollarGeometry(): CollarGeometry {
  const sh = new THREE.Shape();
  sh.absarc(0, 0, TUNNEL_R + 0.02, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, PLAY_R, 0, Math.PI * 2, true);
  sh.holes.push(hole);
  const body = new THREE.ExtrudeGeometry(sh, {
    depth: COLLAR_T,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: CIRCLE_SEG,
  });
  body.translate(0, 0, -COLLAR_T / 2);
  const zf = COLLAR_T / 2 + 0.016;
  const rim = new RibbonBuilder();
  rim.circle(0, 0, PLAY_R, RIM_W * 0.9, zf);
  // Luces de posición: 16 marcas cortas en el collar.
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + Math.PI / 16;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const t: V2 = [-s, c];
    const r0 = PLAY_R + 0.1;
    const half = i % 4 === 0 ? 0.06 : 0.03;
    rim.add(
      [
        [c * r0 - t[0] * half, s * r0 - t[1] * half],
        [c * r0 + t[0] * half, s * r0 + t[1] * half],
      ],
      [
        [c, s],
        [c, s],
      ],
      0.022,
      zf,
    );
  }
  const glow = new RibbonBuilder();
  glow.circle(0, 0, PLAY_R, GLOW_W * 1.1, zf + 0.001);
  return { body, rim: rim.build(), glow: glow.build() };
}

/** Círculo de línea (huella de la nave, guía del tutorial). */
export function buildCircleLine(r: number, seg = 64): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}
