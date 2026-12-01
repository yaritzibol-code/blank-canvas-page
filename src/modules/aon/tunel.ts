/**
 * AON · Túnel 3D (spec 5.8) — geometría, generador y puntuación (sin React).
 *
 * Sistema de coordenadas: la sección del túnel es el disco unidad (radio 1)
 * centrado en el eje; la nave es un círculo de radio `TUNEL_SHIP_RADIUS` en
 * (x, y) con y hacia ARRIBA. Los obstáculos son paredes perpendiculares al eje
 * situadas en la posición de pista `s`; la nave avanza por la pista y, cuando
 * su posición alcanza `s`, se comprueba si está dentro de alguna abertura.
 *
 * Tipos de abertura:
 *  - sector (cuña desde el eje): centro angular, apertura y velocidad angular
 *    (0 = estática). Cubre «Abertura», «Rotación» y «Hélice» (dos cuñas).
 *  - hueco circular: centro (x, y) y radio. Cubre «Aro» (uno grande) y
 *    «Huecos» (dos pequeños).
 *
 * Ángulos en radianes, medidos desde +x en sentido antihorario.
 */
import type { AonBreakdownRow, AonLevel, AonMetric, AonOutcome } from "./types";
import { fmtSec } from "./report";
import { mulberry32, type Rng } from "@/modules/compass/rng";
import { byLevel } from "./levels";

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

/** Limita la nave al disco permitido. */
export function clampShip(x: number, y: number): [number, number] {
  const r = Math.hypot(x, y);
  if (r <= TUNEL_SHIP_MAX_R) return [x, y];
  const k = TUNEL_SHIP_MAX_R / r;
  return [x * k, y * k];
}

/* ───────────────────────────── Niveles ───────────────────────────────── */

export interface TunelLevelParams {
  /** Velocidad de avance (unidades de pista / s). */
  speed: number;
  /** Separación temporal normal entre obstáculos y en secuencias (s). */
  spacingSec: number;
  seqSpacingSec: number;
  /** Probabilidad de que el siguiente obstáculo llegue en secuencia. */
  seqProb: number;
  /** Apertura de los sectores (grados). Hélice usa 0.6× por cuña. */
  apertureDeg: readonly [number, number];
  /** Radio del aro y de los huecos (unidades de túnel). */
  aroR: readonly [number, number];
  holeR: readonly [number, number];
  /** Desplazamiento máximo del centro del aro respecto al eje. */
  aroOffsetMax: number;
  /** Velocidad de rotación (grados/s). */
  omegaDeg: readonly [number, number];
  /** Máximo cambio de posición angular entre obstáculos (grados). */
  maxShiftDeg: number;
  /** Pesos relativos de cada tipo. */
  kinds: Readonly<Record<TunelKind, number>>;
}

/** Proporción de apertura de cada cuña de la hélice respecto a `apertureDeg`. */
export const HELICE_APERTURE_FACTOR = 0.6;

/**
 * Tabla de niveles (1-5 + reto final 6). Aperturas ≈180° → ≈90° (L5),
 * velocidad creciente, rotaciones desde L3, secuencias consecutivas desde L3.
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
    speed: 4.0,
    spacingSec: 2.6,
    seqSpacingSec: 2.6,
    seqProb: 0,
    apertureDeg: [160, 180],
    aroR: [0.6, 0.7],
    holeR: [0.34, 0.38],
    aroOffsetMax: 0.15,
    omegaDeg: [0, 0],
    maxShiftDeg: 60,
    kinds: { aro: 0.5, abertura: 0.5, rotacion: 0, huecos: 0, helice: 0 },
  },
  {
    speed: 4.8,
    spacingSec: 2.2,
    seqSpacingSec: 2.2,
    seqProb: 0,
    apertureDeg: [140, 165],
    aroR: [0.52, 0.62],
    holeR: [0.32, 0.36],
    aroOffsetMax: 0.25,
    omegaDeg: [0, 0],
    maxShiftDeg: 100,
    kinds: { aro: 0.4, abertura: 0.6, rotacion: 0, huecos: 0, helice: 0 },
  },
  {
    speed: 5.6,
    spacingSec: 1.9,
    seqSpacingSec: 1.1,
    seqProb: 0.1,
    apertureDeg: [120, 150],
    aroR: [0.45, 0.55],
    holeR: [0.3, 0.36],
    aroOffsetMax: 0.35,
    omegaDeg: [20, 35],
    maxShiftDeg: 150,
    kinds: { aro: 0.25, abertura: 0.35, rotacion: 0.25, huecos: 0.15, helice: 0 },
  },
  {
    speed: 6.4,
    spacingSec: 1.6,
    seqSpacingSec: 0.9,
    seqProb: 0.3,
    apertureDeg: [100, 130],
    aroR: [0.4, 0.48],
    holeR: [0.27, 0.32],
    aroOffsetMax: 0.45,
    omegaDeg: [35, 55],
    maxShiftDeg: 180,
    kinds: { aro: 0.15, abertura: 0.25, rotacion: 0.35, huecos: 0.15, helice: 0.1 },
  },
  {
    speed: 7.2,
    spacingSec: 1.4,
    seqSpacingSec: 0.75,
    seqProb: 0.4,
    apertureDeg: [90, 110],
    aroR: [0.34, 0.42],
    holeR: [0.24, 0.28],
    aroOffsetMax: 0.55,
    omegaDeg: [50, 75],
    maxShiftDeg: 180,
    kinds: { aro: 0.1, abertura: 0.15, rotacion: 0.35, huecos: 0.15, helice: 0.25 },
  },
  {
    speed: 7.8,
    spacingSec: 1.3,
    seqSpacingSec: 0.7,
    seqProb: 0.45,
    apertureDeg: [85, 100],
    aroR: [0.32, 0.38],
    holeR: [0.22, 0.26],
    aroOffsetMax: 0.55,
    omegaDeg: [55, 85],
    maxShiftDeg: 180,
    kinds: { aro: 0.1, abertura: 0.15, rotacion: 0.35, huecos: 0.15, helice: 0.25 },
  },
];

export function tunelLevel(level: number): TunelLevelParams {
  return byLevel(TUNEL_LEVELS, level);
}

/* ───────────────────────────── Generador ─────────────────────────────── */

/** Posición de pista del primer obstáculo (deja ~2 s de entrada). */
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
      if (!first) s += (seq ? p.seqSpacingSec : p.spacingSec) * p.speed;
      first = false;
      prevSeq = seq;
      angle = wrapAngle(angle + (rng() * 2 - 1) * degToRad(p.maxShiftDeg));
      const kind = weightedKind(rng, p.kinds);
      return { id: id++, kind, level, s, sequence: seq, ...buildObstacle(rng, p, kind, angle) };
    },
  };
}

/** Recorrido fijo del tutorial (lento, aberturas amplias). */
export const TUNEL_TUTORIAL_SPEED = 3.2;
export const TUNEL_TUTORIAL_SPACING_SEC = 3.2;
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
  { kind: "aro", sectors: [], holes: [{ x: -0.3, y: -0.15, r: 0.6 }] },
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

/** Obstáculo `i` del tutorial (recorre el circuito fijo en bucle). */
export function tutorialObstacle(i: number): TunelObstacle {
  const c = TUNEL_TUTORIAL_COURSE[i % TUNEL_TUTORIAL_COURSE.length];
  return {
    id: i,
    kind: c.kind,
    level: 1,
    s: TUNEL_FIRST_S + i * TUNEL_TUTORIAL_SPACING_SEC * TUNEL_TUTORIAL_SPEED,
    sequence: false,
    sectors: c.sectors.map((x) => ({ ...x })),
    holes: c.holes.map((x) => ({ ...x })),
  };
}

/* ───────────────────────────── Puntuación ────────────────────────────── */

export interface TunelTally {
  encountered: number;
  clean: number;
  collisions: number;
  /** Suma de desvíos normalizados (choques cuentan 1). */
  offsetSum: number;
}

export const TUNEL_WEIGHTS = { clean: 0.7, precision: 0.3 } as const;

/**
 * Score de coordinación (0-100):
 *   cleanRate = obstáculos superados sin choque / obstáculos encontrados
 *   precision = 1 − media(desvío normalizado al cruzar), con desvío ∈ [0, 1]
 *               (0 = centro de la abertura, 1 = borde; cada choque cuenta 1)
 *   score     = 100 · (0.70·cleanRate + 0.30·precision)
 */
export function scoreTunel(t: TunelTally): { cleanRate: number; precision: number; score: number } {
  if (t.encountered <= 0) return { cleanRate: 0, precision: 0, score: 0 };
  const cleanRate = t.clean / t.encountered;
  const precision = Math.max(0, 1 - t.offsetSum / t.encountered);
  const score = Math.round(
    100 * (TUNEL_WEIGHTS.clean * cleanRate + TUNEL_WEIGHTS.precision * precision),
  );
  return { cleanRate, precision, score: Math.max(0, Math.min(100, score)) };
}

export interface TunelOutcomeInput {
  tally: TunelTally;
  /** Mayor tramo (s) sin colisión, incluido el tramo final. */
  longestCleanSec: number;
  durationSec: number;
  levelReached: AonLevel;
  interruptions: number;
  /** Filas «Nivel» y «Obstáculo» acumuladas con `tallyRow`. */
  rows: AonBreakdownRow[];
}

/**
 * AonOutcome del túnel: total = obstáculos encontrados, correct = superados
 * sin choque, incorrect = colisiones, omitted = 0.
 */
export function buildTunelOutcome(input: TunelOutcomeInput): AonOutcome {
  const t = input.tally;
  const sc = scoreTunel(t);
  const metrics: AonMetric[] = [
    {
      key: "travel_time",
      label: "Tiempo de recorrido",
      value: fmtSec(input.durationSec, 0),
      higherIsBetter: true,
    },
    {
      key: "passed",
      label: "Obstáculos superados",
      value: `${t.clean}/${t.encountered}`,
      hint: `${Math.round(sc.cleanRate * 100)}% sin choque`,
      higherIsBetter: true,
    },
    {
      key: "collisions",
      label: "Colisiones",
      value: String(t.collisions),
      higherIsBetter: false,
    },
    {
      key: "longest_clean",
      label: "Mayor tramo sin colisión",
      value: fmtSec(input.longestCleanSec),
      higherIsBetter: true,
    },
    {
      key: "precision",
      label: "Precisión de movimiento",
      value: `${Math.round(sc.precision * 100)}%`,
      hint: "100% = cruzar siempre por el centro de la abertura; cada choque cuenta como borde.",
      higherIsBetter: true,
    },
    {
      key: "coordination",
      label: "Coordinación global",
      value: `${sc.score}/100`,
      hint: "70% obstáculos sin choque · 30% precisión.",
      higherIsBetter: true,
    },
  ];
  return {
    total: t.encountered,
    correct: t.clean,
    incorrect: t.collisions,
    omitted: 0,
    responseTimesSec: [],
    durationSec: input.durationSec,
    levelReached: input.levelReached,
    metrics,
    breakdown: input.rows,
    score: sc.score,
    interruptions: input.interruptions,
    raw: {
      encountered: t.encountered,
      clean: t.clean,
      collisions: t.collisions,
      meanOffset: t.encountered > 0 ? t.offsetSum / t.encountered : -1,
      cleanRate: sc.cleanRate,
      precision: sc.precision,
      longestCleanSec: input.longestCleanSec,
    },
  };
}
