/**
 * AON · Túnel 3D (spec 5.8, modelo «Complex Control») — geometría, niveles,
 * modelo de velocidad, entrada relativa, simulación y puntuación (sin React).
 *
 * Sistema de coordenadas: la sección del túnel es el disco unidad (radio 1)
 * centrado en el eje; la nave es un círculo de radio `TUNEL_SHIP_RADIUS` en
 * (x, y) con y hacia ARRIBA. Los obstáculos son paredes perpendiculares al eje
 * situadas en la posición de pista `s`; la nave avanza por la pista y, cuando
 * su posición alcanza `s`, se comprueba si está dentro de alguna abertura.
 *
 * Dinámica (como la prueba real de vuelo por tubo):
 *  - La velocidad de avance es automática: sube un escalón por cada paso
 *    limpio y cae un 35 % al chocar (nunca por debajo de la base del nivel).
 *    El piloto puede además acelerar (hasta el tope) o frenar (hasta 0.6×base)
 *    con el teclado mientras mantiene la tecla (`TUNEL_THROTTLE`).
 *  - Las compuertas giratorias giran más deprisa cuanto mayor es la velocidad.
 *  - Choque = rebote: la nave se detiene, retrocede y repite la MISMA
 *    compuerta; no se puede saltar. El tiempo perdido es la penalización.
 *  - Puntuación = compuertas superadas en el tiempo, ajustada por choques.
 *
 * Tipos de abertura:
 *  - sector (cuña desde el eje): centro angular, apertura y velocidad angular
 *    (0 = estática). Cubre «Abertura», «Rotación» y «Hélice» (dos cuñas).
 *  - hueco circular: centro (x, y) y radio. Cubre «Aro» (uno grande) y
 *    «Huecos» (dos o tres pequeños).
 *
 * Ángulos en radianes, medidos desde +x en sentido antihorario. Los sectores
 * giratorios se evalúan con el reloj de rotación `rotT` (no con el tiempo
 * real): avanza a ritmo `rotationRate(velocidad)` y lo comparten la lógica y
 * los renderizadores, así lo que se ve y lo que choca coinciden siempre.
 */
import type { AonBreakdownRow, AonLevel, AonMetric, AonOutcome } from "./types";
import { fmtSec, tallyRow } from "./report";
import { mulberry32, type Rng } from "@/modules/compass/rng";
import { byLevel, levelName } from "./levels";

export const TUNEL_SHIP_RADIUS = 0.07;
/** La nave nunca sale de este radio (deja ver el borde del túnel). */
export const TUNEL_SHIP_MAX_R = 0.92;

export type TunelKind = "aro" | "abertura" | "rotacion" | "huecos" | "helice";

export const TUNEL_KIND_LABEL: Record<TunelKind, string> = {
  aro: "Aro",
  abertura: "Abertura",
  rotacion: "Rotación",
  huecos: "Huecos",
  helice: "Hélice",
};

export interface TunelSector {
  /** Centro angular en t = 0 (rad). */
  center0: number;
  /** Apertura total (rad). Siempre ≤ π (cuña convexa). */
  aperture: number;
  /** Velocidad angular (rad/s); 0 = estática. */
  omega: number;
}

export interface TunelHole {
  x: number;
  y: number;
  r: number;
}

export interface TunelObstacle {
  id: number;
  kind: TunelKind;
  /** Nivel con el que se generó (para el desglose «Nivel»). */
  level: AonLevel;
  /** Posición en la pista (unidades de túnel). */
  s: number;
  sectors: TunelSector[];
  holes: TunelHole[];
  /** Llega pegado al anterior (secuencia consecutiva). */
  sequence: boolean;
}

/* ───────────────────────────── Geometría ─────────────────────────────── */

const TAU = Math.PI * 2;

/** Normaliza a (-π, π]. */
export function wrapAngle(a: number): number {
  let x = a % TAU;
  if (x <= -Math.PI) x += TAU;
  else if (x > Math.PI) x -= TAU;
  return x;
}

/** Distancia angular mínima entre dos ángulos, en [0, π]. */
export function angDist(a: number, b: number): number {
  return Math.abs(wrapAngle(a - b));
}

export function degToRad(d: number): number {
  return (d * Math.PI) / 180;
}

/** Centro angular del sector en el instante t (gira con omega). */
export function sectorCenterAt(sec: TunelSector, t: number): number {
  return wrapAngle(sec.center0 + sec.omega * t);
}

/**
 * ¿El círculo (px, py, r) cabe entero en la cuña de centro `center` y
 * apertura `aperture` (≤ π)? Se exige que el centro esté dentro del ángulo y
 * que su distancia a cada rayo borde sea ≥ r (distancia al vértice cuando el
 * punto queda «detrás» del rayo). Funciona a través del corte ±π.
 */
export function circleInSector(
  px: number,
  py: number,
  r: number,
  center: number,
  aperture: number,
): boolean {
  const rho = Math.hypot(px, py);
  if (rho <= r || rho === 0) return false;
  const phi = Math.atan2(py, px);
  const half = aperture / 2;
  if (angDist(phi, center) > half) return false;
  for (const edge of [center - half, center + half]) {
    const delta = angDist(phi, edge);
    const dist = delta >= Math.PI / 2 ? rho : rho * Math.sin(delta);
    if (dist < r) return false;
  }
  return true;
}

export function circleInHole(px: number, py: number, r: number, h: TunelHole): boolean {
  return Math.hypot(px - h.x, py - h.y) + r <= h.r;
}

/** ¿La nave atraviesa el obstáculo sin tocarlo en el instante t? */
export function passesObstacle(
  ob: Pick<TunelObstacle, "sectors" | "holes">,
  px: number,
  py: number,
  t: number,
  r = TUNEL_SHIP_RADIUS,
): boolean {
  for (const sec of ob.sectors) {
    if (circleInSector(px, py, r, sectorCenterAt(sec, t), sec.aperture)) return true;
  }
  for (const h of ob.holes) if (circleInHole(px, py, r, h)) return true;
  return false;
}

/**
 * Desvío normalizado respecto al centro de la abertura más cercana:
 * 0 = centrado, 1 = en el borde (valores > 1 = fuera). Sector: desvío angular
 * respecto a la bisectriz / semiapertura. Hueco: distancia al centro / radio.
 */
export function openingOffset(
  ob: Pick<TunelObstacle, "sectors" | "holes">,
  px: number,
  py: number,
  t: number,
): number {
  let best = Infinity;
  const phi = Math.atan2(py, px);
  for (const sec of ob.sectors) {
    const d = angDist(phi, sectorCenterAt(sec, t)) / (sec.aperture / 2);
    if (d < best) best = d;
  }
  for (const h of ob.holes) {
    const d = Math.hypot(px - h.x, py - h.y) / h.r;
    if (d < best) best = d;
  }
  return best;
}

/** Limita un punto al disco de radio `maxR` (por defecto, el radio jugable). */
export function clampShip(x: number, y: number, maxR = TUNEL_SHIP_MAX_R): [number, number] {
  const r = Math.hypot(x, y);
  if (r <= maxR) return [x, y];
  const k = maxR / r;
  return [x * k, y * k];
}

/* ───────────────────────────── Niveles ───────────────────────────────── */

export interface TunelSpeedParams {
  /** Velocidad base del nivel (unidades de pista / s): suelo tras un choque. */
  baseSpeed: number;
  /** Incremento por cada paso limpio (u/s). */
  speedStep: number;
  /** Tope de velocidad del nivel (u/s). */
  speedCap: number;
  /** Separación entre compuertas (unidades de pista). */
  gap: number;
}

export interface TunelLevelParams extends TunelSpeedParams {
  /** Separación cuando la compuerta llega en secuencia (unidades de pista). */
  seqGap: number;
  /** Probabilidad de que la siguiente compuerta llegue en secuencia. */
  seqProb: number;
  /** Apertura de los sectores (grados). Hélice usa 0.6× por cuña. */
  apertureDeg: readonly [number, number];
  /** Radio del aro y de los huecos (unidades de túnel). */
  aroR: readonly [number, number];
  holeR: readonly [number, number];
  /** Número de huecos del tipo «Huecos» (más aberturas en niveles bajos). */
  holeCount: 2 | 3;
  /** Desplazamiento máximo del centro del aro respecto al eje. */
  aroOffsetMax: number;
  /** Velocidad de rotación a velocidad base (grados/s); crece con la velocidad. */
  omegaDeg: readonly [number, number];
  /** Máximo cambio de posición angular entre compuertas (grados). */
  maxShiftDeg: number;
  /** Pesos relativos de cada tipo. */
  kinds: Readonly<Record<TunelKind, number>>;
}

/** Proporción de apertura de cada cuña de la hélice respecto a `apertureDeg`. */
export const HELICE_APERTURE_FACTOR = 0.6;

/**
 * Tabla de niveles (1-5 + reto final 6). La dificultad crece por velocidad
 * base, escalón y tope; mezcla de obstáculos (tres huecos/aberturas amplias en
 * L1-L2 → aberturas de ≈90°, hélices y huecos pequeños en L5-L6); rotación y
 * separación entre compuertas.
 */
export const TUNEL_LEVELS: readonly [
  TunelLevelParams,
  TunelLevelParams,
  TunelLevelParams,
  TunelLevelParams,
  TunelLevelParams,
  TunelLevelParams,
] = [
  {
    baseSpeed: 3.2,
    speedStep: 0.1,
    speedCap: 4.8,
    gap: 11,
    seqGap: 11,
    seqProb: 0,
    apertureDeg: [160, 180],
    aroR: [0.6, 0.7],
    holeR: [0.36, 0.4],
    holeCount: 3,
    aroOffsetMax: 0.15,
    omegaDeg: [0, 0],
    maxShiftDeg: 60,
    kinds: { aro: 0.35, abertura: 0.4, rotacion: 0, huecos: 0.25, helice: 0 },
  },
  {
    baseSpeed: 3.8,
    speedStep: 0.11,
    speedCap: 5.8,
    gap: 10.5,
    seqGap: 10.5,
    seqProb: 0,
    apertureDeg: [140, 165],
    aroR: [0.52, 0.62],
    holeR: [0.34, 0.38],
    holeCount: 3,
    aroOffsetMax: 0.25,
    omegaDeg: [0, 0],
    maxShiftDeg: 100,
    kinds: { aro: 0.3, abertura: 0.45, rotacion: 0, huecos: 0.25, helice: 0 },
  },
  {
    baseSpeed: 4.4,
    speedStep: 0.12,
    speedCap: 6.8,
    gap: 10,
    seqGap: 5.5,
    seqProb: 0.1,
    apertureDeg: [120, 150],
    aroR: [0.45, 0.55],
    holeR: [0.3, 0.35],
    holeCount: 2,
    aroOffsetMax: 0.35,
    omegaDeg: [18, 30],
    maxShiftDeg: 150,
    kinds: { aro: 0.2, abertura: 0.3, rotacion: 0.3, huecos: 0.2, helice: 0 },
  },
  {
    baseSpeed: 5.0,
    speedStep: 0.13,
    speedCap: 7.8,
    gap: 9.5,
    seqGap: 5,
    seqProb: 0.25,
    apertureDeg: [100, 130],
    aroR: [0.4, 0.48],
    holeR: [0.27, 0.32],
    holeCount: 2,
    aroOffsetMax: 0.45,
    omegaDeg: [28, 45],
    maxShiftDeg: 180,
    kinds: { aro: 0.12, abertura: 0.22, rotacion: 0.36, huecos: 0.15, helice: 0.15 },
  },
  {
    baseSpeed: 5.6,
    speedStep: 0.14,
    speedCap: 8.8,
    gap: 9,
    seqGap: 4.6,
    seqProb: 0.35,
    apertureDeg: [90, 110],
    aroR: [0.34, 0.42],
    holeR: [0.24, 0.28],
    holeCount: 2,
    aroOffsetMax: 0.55,
    omegaDeg: [38, 58],
    maxShiftDeg: 180,
    kinds: { aro: 0.1, abertura: 0.15, rotacion: 0.35, huecos: 0.15, helice: 0.25 },
  },
  {
    baseSpeed: 6.2,
    speedStep: 0.15,
    speedCap: 9.6,
    gap: 8.5,
    seqGap: 4.4,
    seqProb: 0.4,
    apertureDeg: [85, 100],
    aroR: [0.32, 0.38],
    holeR: [0.22, 0.26],
    holeCount: 2,
    aroOffsetMax: 0.55,
    omegaDeg: [42, 64],
    maxShiftDeg: 180,
    kinds: { aro: 0.1, abertura: 0.15, rotacion: 0.35, huecos: 0.15, helice: 0.25 },
  },
];

export function tunelLevel(level: number): TunelLevelParams {
  return byLevel(TUNEL_LEVELS, level);
}

/* ─────────────────────────── Modelo de velocidad ─────────────────────── */

/** Fracción de la velocidad que se pierde al chocar (reinicio parcial). */
export const TUNEL_SPEED_DROP = 0.35;
/** Escala de pantalla: nudos («kt») por unidad de pista / s. */
export const TUNEL_KT_PER_UNIT = 50;
/** Fondo de escala de la barra SPEED (u/s): 500 kt. */
export const TUNEL_SPEED_DISPLAY_MAX = 10;

export function clampSpeed(v: number, p: TunelSpeedParams): number {
  return Math.max(p.baseSpeed, Math.min(p.speedCap, v));
}

/**
 * Acelerador / freno manual (teclado): mientras se mantiene la tecla, la
 * velocidad nominal sube o baja de forma continua. Acelerar llega como mucho
 * al tope del nivel; frenar puede bajar de la base hasta `minFactor`·base
 * (vuelo más prudente a costa de pasar menos compuertas en el tiempo).
 */
export const TUNEL_THROTTLE = {
  /** Segundos para ir de la base al tope manteniendo «acelerar». */
  accelSec: 1.6,
  /** Segundos para recorrer ese mismo tramo manteniendo «frenar». */
  brakeSec: 1.0,
  /** Velocidad mínima con freno, como fracción de la base del nivel. */
  minFactor: 0.6,
} as const;

/** Velocidad mínima alcanzable frenando (u/s). */
export function minThrottleSpeed(p: TunelSpeedParams): number {
  return p.baseSpeed * TUNEL_THROTTLE.minFactor;
}

/**
 * Aplica el acelerador durante `dt`: `throttle` > 0 acelera, < 0 frena
 * (−1…1). Sin entrada devuelve `v` tal cual.
 */
export function speedWithThrottle(
  v: number,
  throttle: number,
  dt: number,
  p: TunelSpeedParams,
): number {
  if (!throttle || !(dt > 0)) return v;
  const span = Math.max(0.1, p.speedCap - p.baseSpeed);
  const t = Math.max(-1, Math.min(1, throttle));
  const rate = t > 0 ? span / TUNEL_THROTTLE.accelSec : span / TUNEL_THROTTLE.brakeSec;
  const next = v + t * rate * dt;
  // Acelerar nunca reduce una velocidad ya alta (ni frenar la sube).
  if (t > 0) return Math.max(v, Math.min(p.speedCap, next));
  return Math.min(v, Math.max(minThrottleSpeed(p), next));
}

/** Paso limpio: +1 escalón, sin superar el tope del nivel (ni bajar del mínimo con freno). */
export function speedAfterPass(v: number, p: TunelSpeedParams): number {
  return Math.max(minThrottleSpeed(p), Math.min(p.speedCap, v + p.speedStep));
}

/**
 * Choque: pierde `TUNEL_SPEED_DROP` de la velocidad, nunca por debajo de la
 * base (si ya se volaba por debajo de la base frenando, se conserva).
 */
export function speedAfterCollision(v: number, p: TunelSpeedParams): number {
  const floor = Math.max(minThrottleSpeed(p), Math.min(v, p.baseSpeed));
  return Math.min(p.speedCap, Math.max(floor, v * (1 - TUNEL_SPEED_DROP)));
}

/**
 * Ritmo del reloj de rotación: las compuertas giran `omega` a velocidad base
 * y proporcionalmente más rápido al acelerar (hasta tope / base).
 */
export function rotationRate(v: number, p: TunelSpeedParams): number {
  return Math.max(1, Math.min(p.speedCap / p.baseSpeed, v / p.baseSpeed));
}

/** Velocidad en nudos de pantalla (0-999). */
export function speedKt(v: number): number {
  return Math.max(0, Math.min(999, Math.round(v * TUNEL_KT_PER_UNIT)));
}

/* ─────────────────────────── Entrada relativa ────────────────────────── */

/**
 * Control tipo «mouse-look»: el movimiento RELATIVO del mouse (o del dedo)
 * desplaza un punto de mira dentro de la sección; la nave lo sigue con un
 * suavizado corto y una velocidad máxima, así responde sin ser nerviosa.
 */
export const TUNEL_INPUT = {
  /** Mouse: unidades de túnel por píxel CSS (≈ 440 px cruzan el túnel). */
  mouseSens: 0.0042,
  /** Táctil: unidades por arrastre de una dimensión menor del visor. */
  touchSpan: 1.7,
  /** Suavizado de la nave hacia la mira (s). */
  smoothTau: 0.05,
  /** Velocidad máxima de la nave en la sección (u/s). */
  maxShipSpeed: 3.8,
  /** Teclado: velocidad de la mira (u/s). */
  keySpeed: 1.9,
  /** Respaldo sin Pointer Lock: «stick» virtual al acercar el cursor al borde. */
  stickSpeed: 1.5,
  /** Ancho de la franja de borde del stick (fracción de la dimensión menor). */
  stickEdge: 0.12,
  /** Delta máximo admitido por evento (px): más es un salto espurio. */
  spikePx: 280,
  /** Tras tomar/soltar el bloqueo, deltas > settlePx durante settleMs se descartan. */
  settleMs: 150,
  settlePx: 50,
} as const;

/**
 * Filtra los saltos espurios de `movementX/Y` (Chrome/Firefox los emiten al
 * tomar o soltar el Pointer Lock). Devuelve null si el evento se descarta.
 */
export function filterMouseDelta(
  dx: number,
  dy: number,
  msSinceLockChange: number,
): [number, number] | null {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  const m = Math.max(Math.abs(dx), Math.abs(dy));
  if (m > TUNEL_INPUT.spikePx) return null;
  if (
    msSinceLockChange >= 0 &&
    msSinceLockChange < TUNEL_INPUT.settleMs &&
    m > TUNEL_INPUT.settlePx
  ) {
    return null;
  }
  return [dx, dy];
}

/**
 * Desplaza la mira con un delta de pantalla (px, y hacia ABAJO como en el DOM):
 * mouse arriba → nave arriba (sin inversión). Limita al radio jugable.
 */
export function aimFromMouseDelta(
  aimX: number,
  aimY: number,
  dxPx: number,
  dyPx: number,
  sens: number = TUNEL_INPUT.mouseSens,
): [number, number] {
  return clampShip(aimX + dxPx * sens, aimY - dyPx * sens);
}

/** Avanza la nave hacia la mira (suavizado exponencial + velocidad máxima). */
export function stepShipToward(
  x: number,
  y: number,
  aimX: number,
  aimY: number,
  dt: number,
): [number, number] {
  const a = 1 - Math.exp(-dt / TUNEL_INPUT.smoothTau);
  let dx = (aimX - x) * a;
  let dy = (aimY - y) * a;
  const len = Math.hypot(dx, dy);
  const maxLen = TUNEL_INPUT.maxShipSpeed * dt;
  if (len > maxLen) {
    dx *= maxLen / len;
    dy *= maxLen / len;
  }
  return clampShip(x + dx, y + dy);
}

/**
 * Stick virtual del respaldo sin Pointer Lock: con el cursor (oculto) en la
 * franja de borde del visor, la mira deriva hacia ese lado. `px, py` en [0, 1]
 * relativos al visor (y hacia abajo). Devuelve velocidad (u/s, y hacia arriba).
 */
export function edgeStick(px: number, py: number, aspect = 1): [number, number] {
  const e = TUNEL_INPUT.stickEdge;
  const ex = e / Math.max(1, aspect);
  const ey = e * Math.min(1, aspect);
  const depth = (v: number, edge: number) =>
    v < edge ? -(1 - v / edge) : v > 1 - edge ? (v - (1 - edge)) / edge : 0;
  const sx = Math.max(-1, Math.min(1, depth(px, ex)));
  const sy = Math.max(-1, Math.min(1, depth(py, ey)));
  return [sx * TUNEL_INPUT.stickSpeed, -sy * TUNEL_INPUT.stickSpeed];
}

/* ───────────────────────────── Generador ─────────────────────────────── */

/** Posición de pista de la primera compuerta. */
export const TUNEL_FIRST_S = 9;

function range(rng: Rng, [a, b]: readonly [number, number]): number {
  return a + rng() * (b - a);
}

function weightedKind(rng: Rng, w: Readonly<Record<TunelKind, number>>): TunelKind {
  const entries = Object.entries(w) as [TunelKind, number][];
  const total = entries.reduce((a, [, v]) => a + v, 0);
  let x = rng() * total;
  for (const [k, v] of entries) {
    if (v <= 0) continue;
    if (x < v) return k;
    x -= v;
  }
  return "abertura";
}

/** Construye la geometría de un obstáculo de tipo `kind` orientado a `angle`. */
export function buildObstacle(
  rng: Rng,
  p: TunelLevelParams,
  kind: TunelKind,
  angle: number,
): Pick<TunelObstacle, "sectors" | "holes"> {
  const sign = () => (rng() < 0.5 ? -1 : 1);
  switch (kind) {
    case "aro": {
      const r = range(rng, p.aroR);
      const off = Math.min(rng() * p.aroOffsetMax, 0.97 - r);
      return {
        sectors: [],
        holes: [{ x: Math.cos(angle) * off, y: Math.sin(angle) * off, r }],
      };
    }
    case "huecos": {
      const r = range(rng, p.holeR);
      const rho = Math.min(0.55, 0.95 - r);
      if (p.holeCount === 3) {
        // Tres huecos a 120°: más aberturas entre las que elegir.
        return {
          sectors: [],
          holes: [0, 1, 2].map((i) => {
            const a = angle + (i * TAU) / 3;
            return { x: Math.cos(a) * rho, y: Math.sin(a) * rho, r };
          }),
        };
      }
      const second = angle + Math.PI + (rng() * 2 - 1) * 0.6;
      return {
        sectors: [],
        holes: [
          { x: Math.cos(angle) * rho, y: Math.sin(angle) * rho, r },
          { x: Math.cos(second) * rho, y: Math.sin(second) * rho, r },
        ],
      };
    }
    case "rotacion":
      return {
        holes: [],
        sectors: [
          {
            center0: wrapAngle(angle),
            aperture: degToRad(range(rng, p.apertureDeg)),
            omega: sign() * degToRad(range(rng, p.omegaDeg)),
          },
        ],
      };
    case "helice": {
      const aperture = degToRad(range(rng, p.apertureDeg) * HELICE_APERTURE_FACTOR);
      const omega = sign() * degToRad(range(rng, p.omegaDeg) * 0.8);
      return {
        holes: [],
        sectors: [
          { center0: wrapAngle(angle), aperture, omega },
          { center0: wrapAngle(angle + Math.PI), aperture, omega },
        ],
      };
    }
    case "abertura":
    default:
      return {
        holes: [],
        sectors: [
          { center0: wrapAngle(angle), aperture: degToRad(range(rng, p.apertureDeg)), omega: 0 },
        ],
      };
  }
}

export interface TunelGenerator {
  /** Siguiente obstáculo con los parámetros de `level`. */
  next(level: AonLevel): TunelObstacle;
}

/** Generador determinista: misma seed + misma secuencia de niveles = mismo recorrido. */
export function createTunelGenerator(seed: number): TunelGenerator {
  const rng = mulberry32(seed ^ 0x7e57ab1e);
  let id = 0;
  let s = TUNEL_FIRST_S;
  let angle = rng() * TAU;
  let prevSeq = false;
  let first = true;
  return {
    next(level) {
      const p = tunelLevel(level);
      const seq = !first && !prevSeq && rng() < p.seqProb;
      if (!first) s += seq ? p.seqGap : p.gap;
      first = false;
      prevSeq = seq;
      angle = wrapAngle(angle + (rng() * 2 - 1) * degToRad(p.maxShiftDeg));
      const kind = weightedKind(rng, p.kinds);
      return { id: id++, kind, level, s, sequence: seq, ...buildObstacle(rng, p, kind, angle) };
    },
  };
}

/* ───────────────────────────── Tutorial ──────────────────────────────── */

/** Tutorial: lento, con un escalón grande para que se note la aceleración. */
export const TUNEL_TUTORIAL_SPEED: TunelSpeedParams = {
  baseSpeed: 2.6,
  speedStep: 0.2,
  speedCap: 4.2,
  gap: 11,
};

/** Recorrido fijo del tutorial (aberturas amplias); termina al superarlo. */
export const TUNEL_TUTORIAL_COURSE: readonly {
  kind: TunelKind;
  sectors: TunelSector[];
  holes: TunelHole[];
}[] = [
  { kind: "aro", sectors: [], holes: [{ x: 0, y: 0, r: 0.7 }] },
  { kind: "abertura", sectors: [{ center0: 0, aperture: Math.PI, omega: 0 }], holes: [] },
  {
    kind: "abertura",
    sectors: [{ center0: Math.PI / 2, aperture: degToRad(170), omega: 0 }],
    holes: [],
  },
  {
    kind: "huecos",
    sectors: [],
    holes: [0, 1, 2].map((i) => {
      const a = Math.PI / 2 + (i * TAU) / 3;
      return { x: Math.cos(a) * 0.55, y: Math.sin(a) * 0.55, r: 0.4 };
    }),
  },
  { kind: "aro", sectors: [], holes: [{ x: -0.3, y: -0.15, r: 0.6 }] },
  {
    kind: "abertura",
    sectors: [{ center0: -Math.PI / 2, aperture: degToRad(170), omega: 0 }],
    holes: [],
  },
  {
    kind: "rotacion",
    sectors: [{ center0: Math.PI, aperture: degToRad(170), omega: degToRad(15) }],
    holes: [],
  },
  {
    kind: "huecos",
    sectors: [],
    holes: [
      { x: 0.45, y: 0.2, r: 0.4 },
      { x: -0.45, y: -0.2, r: 0.4 },
    ],
  },
];

/** Obstáculo `i` del tutorial (0 ≤ i < longitud del recorrido). */
export function tutorialObstacle(i: number): TunelObstacle {
  const c = TUNEL_TUTORIAL_COURSE[i % TUNEL_TUTORIAL_COURSE.length];
  return {
    id: i,
    kind: c.kind,
    level: 1,
    s: TUNEL_FIRST_S + i * TUNEL_TUTORIAL_SPEED.gap,
    sequence: false,
    sectors: c.sectors.map((x) => ({ ...x })),
    holes: c.holes.map((x) => ({ ...x })),
  };
}

/* ───────────────────────────── Simulación ────────────────────────────── */

/** Rebote tras un choque. */
export const TUNEL_BOUNCE = {
  /** Detención total (s): incluye el retroceso. */
  stopSec: 0.5,
  /** Retroceso por delante de la compuerta (unidades de pista). */
  distance: 2.2,
  /** Duración del retroceso dentro de la detención (s). */
  recoilSec: 0.28,
  /** Rampa de vuelta a la velocidad nominal al reanudar (s). */
  rampSec: 0.25,
} as const;

/** Profundidad de pista generada por delante de la nave. */
export const TUNEL_LOOKAHEAD = 16;

/**
 * Objetivo de compuertas por segundo de cada nivel para la puntuación: las
 * que pasa un piloto muy bueno volando a base + K·(tope − base) sin choques.
 */
export const TUNEL_TARGET_SPEED_K = 0.7;
/** Cada choque resta el equivalente a esta cantidad de compuertas superadas. */
export const TUNEL_COLLISION_COST = 1;

export function targetRate(p: TunelSpeedParams): number {
  return (p.baseSpeed + TUNEL_TARGET_SPEED_K * (p.speedCap - p.baseSpeed)) / p.gap;
}

export interface TunelSimState {
  /** Tiempo simulado (s). */
  t: number;
  /** Reloj de rotación de las compuertas (ver `rotationRate`). */
  rotT: number;
  /** Posición en la pista. */
  sPos: number;
  /** Velocidad nominal de avance (u/s), la que muestra la barra SPEED. */
  speed: number;
  /** Velocidad de avance real en este paso (negativa durante el retroceso). */
  motion: number;
  level: AonLevel;
  maxLevel: AonLevel;
  /** Nave y mira en la sección (disco unidad, y hacia arriba). */
  x: number;
  y: number;
  aimX: number;
  aimY: number;
  vx: number;
  obs: TunelObstacle[];
  /** "bounce": detenida y retrocediendo tras un choque. */
  phase: "fly" | "bounce";
  bounceAt: number;
  bounceFromS: number;
  rampAt: number;
  passed: number;
  collisions: number;
  streak: number;
  bestStreak: number;
  /** Choques acumulados en la compuerta actual (reintentos). */
  gateRetries: number;
  gatesWithRetry: number;
  maxRetries: number;
  peakSpeed: number;
  /** ∫ velocidad nominal dt (para la media). */
  speedTime: number;
  /** Compuertas objetivo acumuladas (puntuación). */
  target: number;
  hitAt: number;
  passAt: number;
  /** Tutorial: recorrido completo superado. */
  courseDone: boolean;
  /** Desglose «Nivel» y «Obstáculo» (por intento). */
  rows: AonBreakdownRow[];
}

export interface TunelSimEvent {
  type: "pass" | "hit";
  ob: TunelObstacle;
  x: number;
  y: number;
  /** Paso: reintentos que necesitó la compuerta. Choque: reintentos hasta ahora. */
  retries: number;
}

/** Velocidad de la mira por teclado / stick (u/s, y hacia arriba) y acelerador. */
export interface TunelSimInput {
  vx: number;
  vy: number;
  /** Acelerador manual: 1 = acelerar, −1 = frenar, 0 / ausente = automático. */
  throttle?: number;
}

export interface TunelSim {
  readonly state: TunelSimState;
  /** Desplaza la mira (unidades de túnel), limitada al radio jugable. */
  moveAim(dx: number, dy: number): void;
  /** Avanza un paso fijo con el nivel vigente; añade los eventos a `out`. */
  step(dt: number, level: AonLevel, input?: TunelSimInput, out?: TunelSimEvent[]): void;
}

function easeOutCubic(a: number): number {
  return 1 - Math.pow(1 - a, 3);
}

export function createTunelSim(opts: {
  seed: number;
  tutorial: boolean;
  level: AonLevel;
}): TunelSim {
  const gen = opts.tutorial ? null : createTunelGenerator(opts.seed);
  const paramsFor = (lvl: AonLevel): TunelSpeedParams =>
    opts.tutorial ? TUNEL_TUTORIAL_SPEED : tunelLevel(lvl);
  const p0 = paramsFor(opts.level);
  let tutorialIdx = 0;
  const st: TunelSimState = {
    t: 0,
    rotT: 0,
    sPos: 0,
    speed: p0.baseSpeed,
    motion: 0,
    level: opts.level,
    maxLevel: opts.level,
    x: 0,
    y: -0.45,
    aimX: 0,
    aimY: -0.45,
    vx: 0,
    obs: [],
    phase: "fly",
    bounceAt: -10,
    bounceFromS: 0,
    rampAt: 0,
    passed: 0,
    collisions: 0,
    streak: 0,
    bestStreak: 0,
    gateRetries: 0,
    gatesWithRetry: 0,
    maxRetries: 0,
    peakSpeed: p0.baseSpeed,
    speedTime: 0,
    target: 0,
    hitAt: -10,
    passAt: -10,
    courseDone: false,
    rows: [],
  };

  const refill = () => {
    const tail = () => st.obs[st.obs.length - 1];
    while (st.obs.length < 64 && (st.obs.length === 0 || tail().s - st.sPos < TUNEL_LOOKAHEAD)) {
      if (gen) st.obs.push(gen.next(st.level));
      else if (tutorialIdx < TUNEL_TUTORIAL_COURSE.length)
        st.obs.push(tutorialObstacle(tutorialIdx++));
      else break;
    }
  };

  const tally = (ob: TunelObstacle, ok: boolean) => {
    tallyRow(st.rows, "Nivel", levelName(ob.level), ok);
    tallyRow(st.rows, "Obstáculo", TUNEL_KIND_LABEL[ob.kind], ok);
  };

  return {
    state: st,
    moveAim(dx, dy) {
      [st.aimX, st.aimY] = clampShip(st.aimX + dx, st.aimY + dy);
    },
    step(dt, level, input, out) {
      st.t += dt;
      if (level !== st.level) {
        st.level = level;
        if (level > st.maxLevel) st.maxLevel = level;
        st.speed = clampSpeed(st.speed, paramsFor(level));
      }
      const p = paramsFor(st.level);

      // ── Nave: la mira se mueve por teclado/stick; la nave la sigue ──
      if (input && (input.vx !== 0 || input.vy !== 0)) {
        [st.aimX, st.aimY] = clampShip(st.aimX + input.vx * dt, st.aimY + input.vy * dt);
      }
      const prevX = st.x;
      [st.x, st.y] = stepShipToward(st.x, st.y, st.aimX, st.aimY, dt);
      st.vx = (st.x - prevX) / dt;

      // ── Acelerador / freno manual (teclado) ──
      if (input?.throttle) {
        st.speed = speedWithThrottle(st.speed, input.throttle, dt, p);
        if (st.speed > st.peakSpeed) st.peakSpeed = st.speed;
      }

      // ── Las compuertas giratorias siguen girando (también en el rebote) ──
      st.rotT += dt * rotationRate(st.speed, p);

      // ── Avance / rebote ──
      const prevS = st.sPos;
      if (st.phase === "bounce") {
        const tau = st.t - st.bounceAt;
        if (tau < TUNEL_BOUNCE.stopSec) {
          const k = easeOutCubic(Math.min(1, tau / TUNEL_BOUNCE.recoilSec));
          st.sPos = st.bounceFromS - TUNEL_BOUNCE.distance * k;
        } else {
          st.phase = "fly";
          st.sPos = st.bounceFromS - TUNEL_BOUNCE.distance;
          st.rampAt = st.t;
        }
      } else {
        const ramp = Math.min(1, (st.t - st.rampAt) / TUNEL_BOUNCE.rampSec);
        st.sPos += st.speed * ramp * dt;
      }
      st.motion = (st.sPos - prevS) / dt;
      st.speedTime += st.speed * dt;
      st.target += targetRate(p) * dt;

      refill();

      // ── Cruce del plano de la nave ──
      while (st.phase === "fly" && st.obs.length > 0 && st.obs[0].s <= st.sPos) {
        const ob = st.obs[0];
        const ok = passesObstacle(ob, st.x, st.y, st.rotT);
        tally(ob, ok);
        if (ok) {
          st.obs.shift();
          st.passed++;
          st.streak++;
          if (st.streak > st.bestStreak) st.bestStreak = st.streak;
          const retries = st.gateRetries;
          if (retries > 0) st.gatesWithRetry++;
          if (retries > st.maxRetries) st.maxRetries = retries;
          st.gateRetries = 0;
          st.speed = speedAfterPass(st.speed, p);
          if (st.speed > st.peakSpeed) st.peakSpeed = st.speed;
          st.passAt = st.t;
          out?.push({ type: "pass", ob, x: st.x, y: st.y, retries });
          if (opts.tutorial && tutorialIdx >= TUNEL_TUTORIAL_COURSE.length && st.obs.length === 0) {
            st.courseDone = true;
          }
        } else {
          // Rebote: contacto exacto en el plano, detención y retroceso; la
          // compuerta sigue siendo la siguiente (no se puede saltar).
          st.collisions++;
          st.gateRetries++;
          st.streak = 0;
          st.speed = speedAfterCollision(st.speed, p);
          st.phase = "bounce";
          st.bounceAt = st.t;
          st.bounceFromS = ob.s;
          st.sPos = ob.s;
          st.hitAt = st.t;
          out?.push({ type: "hit", ob, x: st.x, y: st.y, retries: st.gateRetries });
        }
      }
    },
  };
}

/* ───────────────────────────── Puntuación ────────────────────────────── */

export interface TunelStats {
  passed: number;
  collisions: number;
  /** Compuertas objetivo acumuladas según el nivel de cada tramo. */
  target: number;
  /** Tiempo de vuelo simulado (s). */
  flightSec: number;
  peakSpeed: number;
  /** ∫ velocidad dt (u). */
  speedTime: number;
  bestStreak: number;
  gatesWithRetry: number;
  maxRetries: number;
}

export function tunelStatsOf(st: TunelSimState): TunelStats {
  return {
    passed: st.passed,
    collisions: st.collisions,
    target: st.target,
    flightSec: st.t,
    peakSpeed: st.peakSpeed,
    speedTime: st.speedTime,
    bestStreak: st.bestStreak,
    gatesWithRetry: st.gatesWithRetry,
    maxRetries: st.maxRetries,
  };
}

/**
 * Score 0-100 = compuertas superadas en el tiempo, ajustadas por choques:
 *   target = Σ (tiempo en cada nivel × compuertas/s objetivo del nivel)
 *            con compuertas/s = (base + 0.7·(tope − base)) / separación
 *   score  = 100 · clamp((superadas − 1·choques) / target, 0, 1)
 * Cada choque cuesta además ≈1 s de rebote (menos compuertas en el tiempo).
 */
export function scoreTunel(s: Pick<TunelStats, "passed" | "collisions" | "target">): number {
  if (!(s.target > 0)) return 0;
  const net = (s.passed - TUNEL_COLLISION_COST * s.collisions) / s.target;
  return Math.round(100 * Math.max(0, Math.min(1, net)));
}

export interface TunelOutcomeInput {
  stats: TunelStats;
  durationSec: number;
  levelReached: AonLevel;
  interruptions: number;
  /** Filas «Nivel» y «Obstáculo» (por intento: correctas = pasos). */
  rows: AonBreakdownRow[];
}

/**
 * AonOutcome del túnel: total = intentos (pasos + choques), correct =
 * compuertas superadas, incorrect = colisiones, omitted = 0.
 */
export function buildTunelOutcome(input: TunelOutcomeInput): AonOutcome {
  const s = input.stats;
  const score = scoreTunel(s);
  const min = s.flightSec / 60;
  const perMin = min > 0 ? s.passed / min : 0;
  const avgSpeed = s.flightSec > 0 ? s.speedTime / s.flightSec : 0;
  const attempts = s.passed + s.collisions;
  const metrics: AonMetric[] = [
    {
      key: "passed",
      label: "Compuertas superadas",
      value: String(s.passed),
      hint: `${attempts > 0 ? Math.round((s.passed / attempts) * 100) : 0}% de los intentos sin choque`,
      higherIsBetter: true,
    },
    { key: "collisions", label: "Colisiones", value: String(s.collisions), higherIsBetter: false },
    {
      key: "gates_per_min",
      label: "Compuertas por minuto",
      value: perMin.toFixed(1),
      higherIsBetter: true,
    },
    {
      key: "peak_speed",
      label: "Velocidad máxima",
      value: `${speedKt(s.peakSpeed)} kt`,
      higherIsBetter: true,
    },
    {
      key: "avg_speed",
      label: "Velocidad media",
      value: `${speedKt(avgSpeed)} kt`,
      higherIsBetter: true,
    },
    {
      key: "best_streak",
      label: "Racha de pasos limpios",
      value: String(s.bestStreak),
      higherIsBetter: true,
    },
    {
      key: "retries",
      label: "Compuertas repetidas",
      value: String(s.gatesWithRetry),
      hint: s.maxRetries > 0 ? `Máx. ${s.maxRetries} reintentos en una compuerta.` : undefined,
      higherIsBetter: false,
    },
    {
      key: "level",
      label: "Nivel alcanzado",
      value: levelName(input.levelReached),
      higherIsBetter: true,
    },
    {
      key: "travel_time",
      label: "Tiempo de vuelo",
      value: fmtSec(input.durationSec, 0),
    },
    {
      key: "score",
      label: "Puntuación",
      value: `${score}/100`,
      hint: `Superadas − choques respecto al objetivo del nivel (${Math.round(s.target)} compuertas).`,
      higherIsBetter: true,
    },
  ];
  return {
    total: attempts,
    correct: s.passed,
    incorrect: s.collisions,
    omitted: 0,
    responseTimesSec: [],
    durationSec: input.durationSec,
    levelReached: input.levelReached,
    metrics,
    breakdown: input.rows,
    score,
    interruptions: input.interruptions,
    raw: {
      passed: s.passed,
      collisions: s.collisions,
      attempts,
      target: Math.round(s.target * 10) / 10,
      gatesPerMin: Math.round(perMin * 10) / 10,
      peakSpeedKt: speedKt(s.peakSpeed),
      avgSpeedKt: speedKt(avgSpeed),
      bestStreak: s.bestStreak,
      gatesWithRetry: s.gatesWithRetry,
      maxRetries: s.maxRetries,
      flightSec: Math.round(s.flightSec * 10) / 10,
    },
  };
}
