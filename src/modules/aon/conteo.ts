/**
 * AON · Conteo en movimiento (spec 5.3 «Monitoreo de puntos»).
 *
 * Lógica pura: tabla de niveles, generación determinista de rondas (cantidad,
 * posiciones/velocidades iniciales y cinco opciones), la física de los puntos
 * que rebotan dentro del círculo y la puntuación por rapidez. El componente
 * sólo dibuja y mide tiempos.
 *
 * Flujo (se califica por rapidez): los puntos en movimiento y las cinco
 * opciones aparecen JUNTOS desde el primer cuadro de cada ronda y la ventana
 * de respuesta corre de inmediato. Al responder (bien o mal) o al agotarse la
 * ventana empieza la ronda siguiente sin pausa. No hay fase de observación
 * separada ni se congelan/ocultan los puntos.
 *
 * Coordenadas normalizadas: el círculo tiene radio 1 y centro (0, 0). Los
 * puntos tienen radio `dotR` (fracción del radio), así que su centro siempre
 * queda dentro de `1 - dotR`.
 *
 * La dificultad no depende sólo de la cantidad: también suben la velocidad,
 * la frecuencia de cambios de dirección y el sesgo de rebote hacia el centro
 * (más cruces), y baja el tiempo disponible por punto.
 */
import { deriveSeed, mulberry32, randInt, shuffle, type Rng } from "@/modules/compass/rng";
import { byLevel, examLevelAt } from "./levels";
import type { AonLevel } from "./types";

export interface ConteoParams {
  minDots: number;
  maxDots: number;
  /** Velocidad media en radios por segundo (cada punto varía ±25 %). */
  speed: number;
  /** Cambios de dirección espontáneos por punto y segundo. */
  turnRate: number;
  /** Giro máximo de un cambio espontáneo (grados). */
  turnMaxDeg: number;
  /** 0-1: al rebotar, cuánto se orienta la nueva dirección hacia el centro (más cruces). */
  crossBias: number;
  /**
   * Ventana de respuesta (s) desde el primer cuadro de la ronda (los puntos y
   * las opciones se ven a la vez); null = sin límite (sólo tutorial).
   */
  answerSec: number | null;
  /** Respuesta correcta con crédito completo hasta este tiempo (s); luego decae. */
  fastSec: number;
  /** Radio de cada punto como fracción del radio del círculo. */
  dotR: number;
}

/**
 * Tabla por nivel (1-5 + reto final de Exam). La ventana crece un poco con la
 * cantidad de puntos (hay que contarlos mientras se mueven), pero el tiempo
 * disponible POR PUNTO baja de ≈1.2 s (nivel 1) a ≈0.45 s (reto final).
 */
export const CONTEO_LEVELS: readonly [
  ConteoParams,
  ConteoParams,
  ConteoParams,
  ConteoParams,
  ConteoParams,
  ConteoParams,
] = [
  {
    minDots: 4,
    maxDots: 6,
    speed: 0.22,
    turnRate: 0.12,
    turnMaxDeg: 50,
    crossBias: 0,
    answerSec: 6,
    fastSec: 2.2,
    dotR: 0.055,
  },
  {
    minDots: 6,
    maxDots: 8,
    speed: 0.3,
    turnRate: 0.3,
    turnMaxDeg: 70,
    crossBias: 0.25,
    answerSec: 6.5,
    fastSec: 2.8,
    dotR: 0.05,
  },
  {
    minDots: 8,
    maxDots: 11,
    speed: 0.4,
    turnRate: 0.5,
    turnMaxDeg: 90,
    crossBias: 0.45,
    answerSec: 7,
    fastSec: 3.4,
    dotR: 0.046,
  },
  {
    minDots: 11,
    maxDots: 14,
    speed: 0.5,
    turnRate: 0.7,
    turnMaxDeg: 110,
    crossBias: 0.6,
    answerSec: 7.5,
    fastSec: 4,
    dotR: 0.042,
  },
  {
    minDots: 14,
    maxDots: 17,
    speed: 0.6,
    turnRate: 0.9,
    turnMaxDeg: 120,
    crossBias: 0.75,
    answerSec: 8,
    fastSec: 4.6,
    dotR: 0.039,
  },
  {
    minDots: 16,
    maxDots: 19,
    speed: 0.68,
    turnRate: 1.05,
    turnMaxDeg: 130,
    crossBias: 0.85,
    answerSec: 8,
    fastSec: 4.8,
    dotR: 0.036,
  },
];

/** Crédito mínimo de un acierto dado justo al final de la ventana. */
export const CONTEO_MIN_CREDIT = 0.4;

/**
 * Crédito (0-1) de una ronda: 0 si es incorrecta u omitida; si es correcta,
 * 1 hasta `fastSec` y decae linealmente hasta `CONTEO_MIN_CREDIT` al final de
 * la ventana de respuesta.
 */
export function conteoCredit(
  ok: boolean,
  rtSec: number | null,
  p: Pick<ConteoParams, "answerSec" | "fastSec">,
): number {
  if (!ok || rtSec === null) return 0;
  if (p.answerSec === null || rtSec <= p.fastSec) return 1;
  const span = Math.max(1e-6, p.answerSec - p.fastSec);
  const k = Math.max(0, Math.min(1, (rtSec - p.fastSec) / span));
  return 1 - (1 - CONTEO_MIN_CREDIT) * k;
}

/**
 * Puntuación 0-100: suma de créditos / rondas contabilizadas. Precisión y
 * rapidez cuentan a la vez (un error u omisión vale 0).
 */
export function conteoScore(credits: readonly number[], total: number): number {
  if (total <= 0) return 0;
  const sum = credits.reduce((a, c) => a + Math.max(0, Math.min(1, c)), 0);
  return Math.max(0, Math.min(100, Math.round((sum / total) * 100)));
}

export function conteoParams(level: number): ConteoParams {
  return byLevel(CONTEO_LEVELS, level);
}

export interface Dot {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface ConteoRound {
  index: number;
  level: AonLevel;
  params: ConteoParams;
  count: number;
  /** Estado inicial (el componente clona antes de simular). */
  dots: Dot[];
  /** Cinco valores distintos, ya mezclados; las teclas 1-5 siguen este orden. */
  options: number[];
  answerIndex: number;
  /** Semilla del RNG de la física (cambios de dirección). */
  simSeed: number;
}

export function conteoLevelLabel(level: number): string {
  return level >= 6 ? "Reto final" : `Nivel ${level}`;
}

/**
 * Cinco opciones: una ventana de cinco enteros consecutivos que contiene la
 * respuesta en una posición aleatoria (para que la mediana no la delate) y en
 * orden mezclado, como en la maqueta (7 · 11 · 9 · 8 · 10).
 */
export function conteoOptions(rng: Rng, count: number): { options: number[]; answerIndex: number } {
  const k = randInt(rng, 0, 4);
  const start = Math.max(1, count - k);
  const window = [0, 1, 2, 3, 4].map((d) => start + d);
  const options = shuffle(rng, window);
  return { options, answerIndex: options.indexOf(count) };
}

/** Posiciones dentro del círculo con separación mínima y rumbos aleatorios. */
export function spawnDots(rng: Rng, count: number, p: ConteoParams): Dot[] {
  const lim = 1 - p.dotR - 0.04;
  const minSep = p.dotR * 2.6;
  const dots: Dot[] = [];
  for (let i = 0; i < count; i++) {
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 60; tries++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * lim;
      x = Math.cos(a) * r;
      y = Math.sin(a) * r;
      if (dots.every((d) => Math.hypot(d.x - x, d.y - y) >= minSep)) break;
    }
    const heading = rng() * Math.PI * 2;
    const speed = p.speed * (0.75 + rng() * 0.5);
    dots.push({ x, y, vx: Math.cos(heading) * speed, vy: Math.sin(heading) * speed });
  }
  return dots;
}

function rotate(d: Dot, ang: number) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const vx = d.vx * c - d.vy * s;
  d.vy = d.vx * s + d.vy * c;
  d.vx = vx;
}

/**
 * Avanza la física `dt` segundos (muta `dots`). Cada punto puede girar
 * espontáneamente y rebota en el borde del círculo (reflexión especular sobre
 * la normal, mezclada con un rumbo hacia el centro según `crossBias`). La
 * rapidez de cada punto se conserva. Devuelve los rebotes de este paso.
 */
export function stepDots(
  dots: Dot[],
  dt: number,
  p: Pick<ConteoParams, "turnRate" | "turnMaxDeg" | "crossBias" | "dotR">,
  rng: Rng,
): number {
  const lim = 1 - p.dotR;
  let bounces = 0;
  for (const d of dots) {
    if (p.turnRate > 0 && rng() < p.turnRate * dt) {
      const mag = ((20 + rng() * Math.max(0, p.turnMaxDeg - 20)) * Math.PI) / 180;
      rotate(d, rng() < 0.5 ? -mag : mag);
    }
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    const dist = Math.hypot(d.x, d.y);
    if (dist > lim) {
      const nx = d.x / dist;
      const ny = d.y / dist;
      const vn = d.vx * nx + d.vy * ny;
      if (vn > 0) {
        const speed = Math.hypot(d.vx, d.vy);
        let rx = d.vx - 2 * vn * nx;
        let ry = d.vy - 2 * vn * ny;
        if (p.crossBias > 0) {
          // Rumbo hacia el centro con algo de dispersión: más cruces por el medio.
          const jitter = (rng() - 0.5) * 1.2;
          const ca = Math.cos(jitter);
          const sa = Math.sin(jitter);
          const tx = -nx * ca + ny * sa;
          const ty = -nx * sa - ny * ca;
          rx = rx / speed + (tx - rx / speed) * p.crossBias;
          ry = ry / speed + (ty - ry / speed) * p.crossBias;
          const m = Math.hypot(rx, ry) || 1;
          rx = (rx / m) * speed;
          ry = (ry / m) * speed;
        }
        d.vx = rx;
        d.vy = ry;
        bounces++;
      }
      d.x = nx * lim;
      d.y = ny * lim;
    }
  }
  return bounces;
}

/** Ronda `index` de una sesión con su nivel. Determinista por seed. */
export function conteoRound(
  seed: number,
  index: number,
  level: AonLevel,
  avoidCount?: number,
): ConteoRound {
  const params = conteoParams(level);
  const rng = mulberry32(deriveSeed(seed, 1000 + index));
  let count = randInt(rng, params.minDots, params.maxDots);
  if (avoidCount !== undefined && count === avoidCount && params.maxDots > params.minDots) {
    // La cantidad exacta varía entre rondas consecutivas del mismo rango.
    count = count === params.maxDots ? count - 1 : count + 1;
  }
  const { options, answerIndex } = conteoOptions(rng, count);
  const dots = spawnDots(rng, count, params);
  return {
    index,
    level,
    params,
    count,
    dots,
    options,
    answerIndex,
    simSeed: deriveSeed(seed, 5000 + index),
  };
}

/** Nivel de Práctica: fijo (1-5) durante toda la sesión. */
export function conteoPracticeLevel(level: number): AonLevel {
  return Math.max(1, Math.min(5, Math.round(level) || 1)) as AonLevel;
}

/**
 * Nivel de la ronda que empieza en el segundo `elapsedSec` de un examen de
 * `examSec`: el examen es continuo (rondas sin pausa hasta que se acaba el
 * reloj) y la progresión 1→5→reto final depende sólo del tiempo transcurrido,
 * nunca de las respuestas.
 */
export function conteoExamLevel(elapsedSec: number, examSec: number): AonLevel {
  if (examSec <= 0) return 1;
  return examLevelAt(elapsedSec / examSec);
}

/** Sesión de Práctica: `items` rondas del nivel elegido. Determinista por seed. */
export function conteoSession(seed: number, level: number, items: number): ConteoRound[] {
  const lv = conteoPracticeLevel(level);
  const out: ConteoRound[] = [];
  for (let i = 0; i < items; i++) {
    const prev = out[i - 1];
    out.push(conteoRound(seed, i, lv, prev ? prev.count : undefined));
  }
  return out;
}

/**
 * Siguiente ronda del examen continuo: su nivel lo fija el tiempo transcurrido
 * al empezarla. Misma seed + mismo índice + mismo nivel = misma ronda.
 */
export function conteoExamRound(
  seed: number,
  index: number,
  elapsedSec: number,
  examSec: number,
  prev?: ConteoRound,
): ConteoRound {
  const lv = conteoExamLevel(elapsedSec, examSec);
  return conteoRound(seed, index, lv, prev && prev.level === lv ? prev.count : undefined);
}

/* ── Tutorial: tres rondas lentas escritas a mano (fuera del generador) ── */

const TUTORIAL_PARAMS: ConteoParams = {
  minDots: 5,
  maxDots: 9,
  speed: 0.18,
  turnRate: 0,
  turnMaxDeg: 0,
  crossBias: 0,
  answerSec: null,
  fastSec: 0,
  dotR: 0.06,
};

export const CONTEO_TUTORIAL: ConteoRound[] = [
  {
    index: 0,
    level: 1,
    params: TUTORIAL_PARAMS,
    count: 5,
    dots: [
      { x: -0.45, y: -0.3, vx: 0.15, vy: 0.08 },
      { x: 0.35, y: -0.45, vx: -0.06, vy: 0.17 },
      { x: 0.5, y: 0.25, vx: -0.16, vy: -0.05 },
      { x: -0.1, y: 0.55, vx: 0.07, vy: -0.16 },
      { x: -0.55, y: 0.2, vx: 0.12, vy: 0.12 },
    ],
    options: [6, 4, 5, 7, 3],
    answerIndex: 2,
    simSeed: 11,
  },
  {
    index: 1,
    level: 1,
    params: { ...TUTORIAL_PARAMS, speed: 0.22, crossBias: 0.2 },
    count: 7,
    dots: [
      { x: -0.5, y: -0.4, vx: 0.18, vy: 0.06 },
      { x: 0.1, y: -0.6, vx: -0.05, vy: 0.2 },
      { x: 0.55, y: -0.15, vx: -0.19, vy: 0.04 },
      { x: 0.4, y: 0.45, vx: -0.1, vy: -0.17 },
      { x: -0.15, y: 0.6, vx: 0.12, vy: -0.16 },
      { x: -0.6, y: 0.15, vx: 0.2, vy: -0.03 },
      { x: 0.05, y: 0.05, vx: 0.14, vy: 0.14 },
    ],
    options: [8, 6, 9, 7, 5],
    answerIndex: 3,
    simSeed: 23,
  },
  {
    index: 2,
    level: 2,
    params: { ...TUTORIAL_PARAMS, speed: 0.26, turnRate: 0.2, turnMaxDeg: 60, crossBias: 0.3 },
    count: 9,
    dots: [
      { x: -0.55, y: -0.35, vx: 0.2, vy: 0.1 },
      { x: -0.05, y: -0.65, vx: 0.04, vy: 0.24 },
      { x: 0.5, y: -0.4, vx: -0.2, vy: 0.12 },
      { x: 0.62, y: 0.1, vx: -0.22, vy: -0.06 },
      { x: 0.3, y: 0.55, vx: -0.08, vy: -0.22 },
      { x: -0.25, y: 0.6, vx: 0.15, vy: -0.18 },
      { x: -0.65, y: 0.12, vx: 0.24, vy: 0.02 },
      { x: 0.08, y: -0.1, vx: -0.17, vy: 0.17 },
      { x: -0.2, y: 0.2, vx: 0.1, vy: -0.22 },
    ],
    options: [10, 8, 11, 7, 9],
    answerIndex: 4,
    simSeed: 37,
  },
];
