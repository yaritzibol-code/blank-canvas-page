/**
 * AON · Multitarea (spec 5.7) — lógica pura, sin React.
 *
 * Tres tareas simultáneas:
 *  - OPERACIÓN: cadena de sumas/restas con un resultado mostrado; el usuario
 *    decide si es correcto (J) o incorrecto (K).
 *  - FIGURAS: conjunto de símbolos; ¿hay alguno repetido? (Espacio / B).
 *  - VUELO: mapa cenital; la aeronave se mueve en X para esquivar obstáculos.
 *
 * Todo estímulo sale de un RNG con seed (`createMtSource`): la misma seed y la
 * misma secuencia de niveles producen exactamente la misma sesión. El tutorial
 * usa una fuente aparte (`createMtTutorialSource`) con ejemplos fijos.
 *
 * Coordenadas del vuelo: x ∈ [-1, 1] (ancho del mapa), y ∈ [0, 1] (alto, 0 =
 * borde superior). El mapa tiene proporción fija `MT_MAP_ASPECT` (ancho/alto)
 * para que la geometría de colisión no dependa del tamaño de pantalla.
 */
import { mulberry32, pick, randInt, shuffle, type Rng } from "@/modules/compass/rng";
import { byLevel } from "./levels";
import { fmtSec, mean, pct } from "./report";
import type { AonBreakdownRow, AonLevel, AonMetric, AonOutcome } from "./types";

/* ───────────────────────────── Parámetros por nivel ───────────────────── */

export type MtDistractor =
  | { kind: "offset"; min: number; max: number }
  | { kind: "near" }
  | { kind: "tough" };

export interface MtCalcParams {
  /** Número de operaciones (signos) de la cadena: 4 − 5 + 7 + 9 − 2 → 4. */
  opsMin: number;
  opsMax: number;
  operandMin: number;
  operandMax: number;
  /** false = ningún resultado parcial ni el mostrado bajan de 0. */
  allowNegative: boolean;
  distractor: MtDistractor;
  /** Ventana de respuesta (s) y pausa antes de la siguiente operación (s). */
  windowSec: number;
  gapSec: number;
}

export interface MtSymbolParams {
  count: number;
  /** Fracción del conjunto tomada de variantes giradas (figuras asimétricas). */
  rotatedShare: number;
  /** Todos los símbolos del mismo color (sin pista cromática). */
  mono: boolean;
  /** Incluye pares parecidos (cuadrado/rombo, hexágono/pentágono…). */
  nearPairs: boolean;
  /** El duplicado nunca queda junto a su original. */
  spreadRepeat: boolean;
  windowSec: number;
  gapSec: number;
}

export interface MtFlightParams {
  /** Velocidad de avance de los obstáculos (altos de mapa por segundo). */
  speed: number;
  /** Intervalo medio entre oleadas (s); se aplica ±20% de variación. */
  spawnSec: number;
  /** Probabilidad de oleada doble (dos obstáculos con un paso entre ellos). */
  pairProb: number;
  /** Semiancho de cada obstáculo (unidades de x). */
  obstacleHalf: number;
  /** Paso libre mínimo entre los dos obstáculos de una oleada doble (x). */
  minGap: number;
}

export interface MtLevelParams {
  calc: MtCalcParams;
  sym: MtSymbolParams;
  flight: MtFlightParams;
}

type Six<T> = readonly [T, T, T, T, T, T];

/**
 * Tabla de cálculo (niveles 1-5 + reto final 6).
 * L1 3-4 ops sencillas · L2 4-5 · L3 5 con operandos de dos cifras ·
 * L4 5-6 con resultados mostrados cercanos (±1/±2/±10) · L5 6 con distractores
 * de error típico · L6 6-7 ops, operandos mayores y menos tiempo.
 */
export const MT_CALC: Six<MtCalcParams> = [
  {
    opsMin: 3,
    opsMax: 4,
    operandMin: 1,
    operandMax: 9,
    allowNegative: false,
    distractor: { kind: "offset", min: 3, max: 6 },
    windowSec: 10,
    gapSec: 1.2,
  },
  {
    opsMin: 4,
    opsMax: 5,
    operandMin: 1,
    operandMax: 9,
    allowNegative: false,
    distractor: { kind: "offset", min: 2, max: 5 },
    windowSec: 9,
    gapSec: 1.0,
  },
  {
    opsMin: 5,
    opsMax: 5,
    operandMin: 2,
    operandMax: 15,
    allowNegative: false,
    distractor: { kind: "offset", min: 1, max: 4 },
    windowSec: 8.5,
    gapSec: 0.9,
  },
  {
    opsMin: 5,
    opsMax: 6,
    operandMin: 2,
    operandMax: 19,
    allowNegative: true,
    distractor: { kind: "near" },
    windowSec: 8,
    gapSec: 0.8,
  },
  {
    opsMin: 6,
    opsMax: 6,
    operandMin: 3,
    operandMax: 25,
    allowNegative: true,
    distractor: { kind: "tough" },
    windowSec: 7.5,
    gapSec: 0.7,
  },
  {
    opsMin: 6,
    opsMax: 7,
    operandMin: 3,
    operandMax: 29,
    allowNegative: true,
    distractor: { kind: "tough" },
    windowSec: 6.5,
    gapSec: 0.5,
  },
];

/**
 * Tabla de símbolos. L1 pocos y con color por figura (repetición evidente) ·
 * L2 más símbolos y pares parecidos · L3 monocromo y duplicado separado ·
 * L4 variantes giradas · L5 más símbolos y casi todo girado · L6 menos tiempo.
 */
export const MT_SYMBOLS: Six<MtSymbolParams> = [
  {
    count: 4,
    rotatedShare: 0,
    mono: false,
    nearPairs: false,
    spreadRepeat: false,
    windowSec: 6.5,
    gapSec: 1.0,
  },
  {
    count: 5,
    rotatedShare: 0,
    mono: false,
    nearPairs: true,
    spreadRepeat: false,
    windowSec: 6,
    gapSec: 0.9,
  },
  {
    count: 6,
    rotatedShare: 0.2,
    mono: true,
    nearPairs: true,
    spreadRepeat: true,
    windowSec: 5.5,
    gapSec: 0.8,
  },
  {
    count: 7,
    rotatedShare: 0.6,
    mono: true,
    nearPairs: true,
    spreadRepeat: true,
    windowSec: 5,
    gapSec: 0.7,
  },
  {
    count: 8,
    rotatedShare: 0.75,
    mono: true,
    nearPairs: true,
    spreadRepeat: true,
    windowSec: 4.6,
    gapSec: 0.6,
  },
  {
    count: 9,
    rotatedShare: 0.8,
    mono: true,
    nearPairs: true,
    spreadRepeat: true,
    windowSec: 4,
    gapSec: 0.5,
  },
];

/**
 * Tabla de vuelo. L1 lento y espaciado · L2 moderado y más frecuente ·
 * L3 más rápido, aparecen oleadas dobles · L4 frecuentes y menos margen ·
 * L5 alta velocidad · L6 algo más rápido y con pasos más estrechos.
 */
export const MT_FLIGHT: Six<MtFlightParams> = [
  { speed: 0.22, spawnSec: 2.6, pairProb: 0, obstacleHalf: 0.15, minGap: 0.9 },
  { speed: 0.28, spawnSec: 2.0, pairProb: 0, obstacleHalf: 0.17, minGap: 0.85 },
  { speed: 0.34, spawnSec: 1.7, pairProb: 0.15, obstacleHalf: 0.18, minGap: 0.8 },
  { speed: 0.4, spawnSec: 1.4, pairProb: 0.35, obstacleHalf: 0.2, minGap: 0.62 },
  { speed: 0.47, spawnSec: 1.15, pairProb: 0.5, obstacleHalf: 0.2, minGap: 0.54 },
  { speed: 0.52, spawnSec: 1.0, pairProb: 0.55, obstacleHalf: 0.21, minGap: 0.5 },
];

export function mtLevelParams(level: number): MtLevelParams {
  return {
    calc: byLevel(MT_CALC, level),
    sym: byLevel(MT_SYMBOLS, level),
    flight: byLevel(MT_FLIGHT, level),
  };
}

/** Parámetros lentos y fijos del tutorial (independientes de las tablas). */
export const MT_TUTORIAL_PARAMS: MtLevelParams = {
  calc: { ...MT_CALC[0], windowSec: 12, gapSec: 1.5 },
  sym: { ...MT_SYMBOLS[0], windowSec: 9, gapSec: 1.5 },
  flight: { speed: 0.18, spawnSec: 3.2, pairProb: 0, obstacleHalf: 0.15, minGap: 0.9 },
};

/* ───────────────────────────── Vuelo: geometría ──────────────────────── */

/** Ancho/alto del mapa de vuelo (fijo). */
export const MT_MAP_ASPECT = 1.6;
/** Línea de la aeronave (y) y su semiancho/semialto en unidades de x. */
export const MT_PLANE_Y = 0.8;
export const MT_PLANE_HALF = 0.09;
/** Velocidad lateral máxima de la aeronave (unidades de x por segundo). */
export const MT_PLANE_SPEED = 1.9;
/** Primera posición y de un obstáculo recién creado (por encima del mapa). */
export const MT_SPAWN_Y = -0.12;

/** Convierte un semitamaño en unidades de x a unidades de y (mapa fijo). */
export function mtXToY(dx: number): number {
  return (dx * MT_MAP_ASPECT) / 2;
}

export type MtObstacleKind = "house" | "tree" | "cloud" | "tower" | "balloon";

export interface MtObstacle {
  x: number;
  /** Semiancho de la caja de colisión (unidades de x). */
  half: number;
  /**
   * Semialto de la caja como fracción de `half`, medido en pantalla (1 = caja
   * cuadrada). Opcional: sin valor, la caja es cuadrada.
   */
  depth?: number;
  kind: MtObstacleKind;
}

/**
 * Huella de colisión de cada tipo de obstáculo, medida sobre su sprite 3D:
 * `w` multiplica el semiancho del nivel (`obstacleHalf`) y `depth` es la
 * proporción alto/ancho de la caja en pantalla. La caja cubre la base/el
 * cuerpo visible (copa del árbol, casa, nube, globo, base de la antena), nunca
 * la sombra ni partes finas (punta, cesta): no hay choques «invisibles».
 */
export const MT_OBSTACLE_SHAPE: Record<MtObstacleKind, { w: number; depth: number }> = {
  tree: { w: 0.85, depth: 0.87 },
  house: { w: 1.05, depth: 0.79 },
  cloud: { w: 1.1, depth: 0.79 },
  balloon: { w: 0.9, depth: 0.8 },
  tower: { w: 0.3, depth: 2.2 },
};

export interface MtWave {
  obstacles: MtObstacle[];
  /** Segundos hasta la siguiente oleada. */
  nextInSec: number;
}

/** Bolsa ponderada de tipos (árboles, casas y nubes más frecuentes). */
const OBSTACLE_KINDS: readonly MtObstacleKind[] = [
  "tree",
  "house",
  "cloud",
  "tree",
  "balloon",
  "house",
  "cloud",
  "tower",
];

/** Obstáculo del tipo `kind` con su caja de colisión para el nivel. */
export function mtObstacle(kind: MtObstacleKind, x: number, levelHalf: number): MtObstacle {
  const shape = MT_OBSTACLE_SHAPE[kind];
  return { x, half: levelHalf * shape.w, depth: shape.depth, kind };
}

/**
 * Oleada de obstáculos. Simple: un obstáculo en x ∈ [-0.85, 0.85]. Doble:
 * dos obstáculos con un paso libre (borde a borde de sus cajas) ≥ `minGap`,
 * siempre mayor que el ancho de la aeronave: nunca hay oleadas imposibles.
 */
export function generateWave(rng: Rng, p: MtFlightParams): MtWave {
  const nextInSec = p.spawnSec * (0.8 + rng() * 0.4);
  if (rng() < p.pairProb) {
    const gap = Math.max(p.minGap, 2 * MT_PLANE_HALF + 0.2) + rng() * 0.15;
    const gc = (rng() * 2 - 1) * 0.55;
    const a = mtObstacle(pick(rng, OBSTACLE_KINDS), 0, p.obstacleHalf);
    const b = mtObstacle(pick(rng, OBSTACLE_KINDS), 0, p.obstacleHalf);
    a.x = gc - gap / 2 - a.half;
    b.x = gc + gap / 2 + b.half;
    return { nextInSec, obstacles: [a, b] };
  }
  const kind = pick(rng, OBSTACLE_KINDS);
  return {
    nextInSec,
    obstacles: [mtObstacle(kind, (rng() * 2 - 1) * 0.85, p.obstacleHalf)],
  };
}

/** Paso libre (borde a borde) entre los obstáculos de una oleada doble. */
export function waveGap(w: MtWave): number | null {
  if (w.obstacles.length < 2) return null;
  const [a, b] = [...w.obstacles].sort((m, n) => m.x - n.x);
  return b.x - b.half - (a.x + a.half);
}

/** Semialto (unidades de y) de la caja de un obstáculo. */
export function mtObstacleHalfY(ob: { half: number; depth?: number }): number {
  return mtXToY(ob.half * (ob.depth ?? 1));
}

/**
 * ¿La aeronave en `planeX` toca el obstáculo situado en `obY`? La aeronave es
 * una caja cuadrada de semiancho `MT_PLANE_HALF`; el obstáculo, una caja de
 * semiancho `half` y semialto `half · depth` (en pantalla).
 */
export function mtCollides(
  planeX: number,
  ob: { x: number; y: number; half: number; depth?: number },
): boolean {
  const dx = Math.abs(planeX - ob.x);
  const dy = Math.abs(MT_PLANE_Y - ob.y);
  return dx < ob.half + MT_PLANE_HALF && dy < mtObstacleHalfY(ob) + mtXToY(MT_PLANE_HALF);
}

/** El obstáculo ya rebasó por completo la línea de la aeronave. */
export function mtPassedPlane(obY: number, half: number, depth = 1): boolean {
  return obY - mtXToY(half * depth) > MT_PLANE_Y + mtXToY(MT_PLANE_HALF);
}

/**
 * Holgura lateral (unidades de x) entre la aeronave y un obstáculo: < 0 si las
 * cajas se solapan en x. Sirve para el «zumbido» de paso cercano.
 */
export function mtClearance(planeX: number, ob: { x: number; half: number }): number {
  return Math.abs(planeX - ob.x) - ob.half - MT_PLANE_HALF;
}

/* ───────────────────────────── Cálculo ───────────────────────────────── */

export interface MtStep {
  sign: 1 | -1;
  value: number;
}

export interface MtOperation {
  first: number;
  steps: MtStep[];
  correct: number;
  shown: number;
  /** true = el resultado mostrado es el correcto. */
  isCorrect: boolean;
}

export function evalOperation(first: number, steps: readonly MtStep[]): number {
  return steps.reduce((acc, s) => acc + s.sign * s.value, first);
}

function fmtNum(n: number): string {
  return n < 0 ? `−${Math.abs(n)}` : String(n);
}

/** «4 − 5 + 7 + 9 − 2 = 13» (signo menos tipográfico). */
export function formatOperation(op: Pick<MtOperation, "first" | "steps" | "shown">): string {
  const chain = op.steps.map((s) => `${s.sign > 0 ? "+" : "−"} ${s.value}`).join(" ");
  return `${op.first} ${chain} = ${fmtNum(op.shown)}`;
}

/** Candidatos de resultado incorrecto según el tipo de distractor. */
export function wrongResult(
  rng: Rng,
  p: MtCalcParams,
  first: number,
  steps: readonly MtStep[],
): number {
  const correct = evalOperation(first, steps);
  const sgn = () => (rng() < 0.5 ? -1 : 1);
  const cands: number[] = [];
  const d = p.distractor;
  if (d.kind === "offset") {
    cands.push(correct + sgn() * randInt(rng, d.min, d.max));
  } else {
    const near = [1, -1, 2, -2, 10, -10];
    cands.push(correct + pick(rng, near));
    if (d.kind === "tough") {
      // Error de signo: una resta tomada como suma (o al revés).
      const s = pick(rng, steps);
      cands.push(correct - 2 * s.sign * s.value);
      // Olvido del último término.
      const last = steps[steps.length - 1];
      cands.push(correct - last.sign * last.value);
      // Cifras traspuestas (31 ↔ 13).
      const abs = Math.abs(correct);
      if (abs >= 10 && abs < 100 && abs % 10 !== Math.floor(abs / 10)) {
        const swapped = (abs % 10) * 10 + Math.floor(abs / 10);
        cands.push(correct < 0 ? -swapped : swapped);
      }
      cands.push(correct + pick(rng, near));
    }
  }
  const valid = cands.filter((c) => c !== correct && (p.allowNegative || c >= 0));
  if (valid.length > 0) return pick(rng, valid);
  // Respaldo: desplazamiento positivo pequeño (siempre ≠ correcto y ≥ 0).
  return correct + randInt(rng, 1, 3);
}

/** Genera una cadena con exactamente `isCorrect` como verdad. */
export function generateOperation(rng: Rng, p: MtCalcParams, isCorrect: boolean): MtOperation {
  const ops = randInt(rng, p.opsMin, p.opsMax);
  const signs: (1 | -1)[] = Array.from({ length: ops }, () => (rng() < 0.5 ? -1 : 1));
  // Siempre mezcla sumas y restas.
  if (ops >= 2 && signs.every((s) => s === signs[0])) {
    const i = randInt(rng, 0, ops - 1);
    signs[i] = signs[i] === 1 ? -1 : 1;
  }
  const first = randInt(rng, p.operandMin, p.operandMax);
  let total = first;
  const steps: MtStep[] = signs.map((sign) => {
    let value = randInt(rng, p.operandMin, p.operandMax);
    let s = sign;
    if (!p.allowNegative && s < 0 && total - value < 0) {
      if (total >= p.operandMin) value = randInt(rng, p.operandMin, total);
      else s = 1;
    }
    total += s * value;
    return { sign: s, value };
  });
  const correct = total;
  const shown = isCorrect ? correct : wrongResult(rng, p, first, steps);
  return { first, steps, correct, shown, isCorrect };
}

/* ───────────────────────────── Símbolos ──────────────────────────────── */

export type MtShape =
  | "circle"
  | "ring"
  | "square"
  | "diamond"
  | "cross"
  | "star"
  | "hexagon"
  | "pentagon"
  | "triangle"
  | "arrow"
  | "ell"
  | "half"
  | "flag"
  | "chevron";

export type MtRot = 0 | 90 | 180 | 270;

export interface MtSymbol {
  shape: MtShape;
  rot: MtRot;
}

/** Figuras básicas (siempre sin giro). */
export const MT_BASIC_SHAPES: readonly MtShape[] = [
  "circle",
  "ring",
  "square",
  "diamond",
  "cross",
  "star",
  "hexagon",
  "pentagon",
  "triangle",
];
/** Figuras asimétricas: cada giro de 90° es un símbolo distinto. */
export const MT_ROT_SHAPES: readonly MtShape[] = [
  "triangle",
  "arrow",
  "ell",
  "half",
  "flag",
  "chevron",
];
const ROTS: readonly MtRot[] = [0, 90, 180, 270];
/** Pares visualmente parecidos (distractores sencillos). */
const NEAR_PAIRS: readonly [MtShape, MtShape][] = [
  ["square", "diamond"],
  ["hexagon", "pentagon"],
  ["circle", "ring"],
  ["star", "cross"],
];
const ROTATION_SENSITIVE = new Set<MtShape>(["arrow", "ell", "half", "flag", "chevron"]);

/** Identidad de un símbolo: forma + orientación (si la orientación importa). */
export function symbolKey(s: MtSymbol): string {
  if (ROTATION_SENSITIVE.has(s.shape) || (s.shape === "triangle" && s.rot !== 0)) {
    return `${s.shape}@${s.rot}`;
  }
  return s.shape;
}

export function hasDuplicate(symbols: readonly MtSymbol[]): boolean {
  const seen = new Set<string>();
  for (const s of symbols) {
    const k = symbolKey(s);
    if (seen.has(k)) return true;
    seen.add(k);
  }
  return false;
}

export interface MtSymbolSet {
  symbols: MtSymbol[];
  hasRepeat: boolean;
}

/**
 * Genera un conjunto con o sin exactamente un símbolo repetido. En niveles con
 * variantes giradas, toma familias completas (p. ej. 3 giros de la misma
 * flecha) para que los distractores sean parecidos de verdad.
 */
export function generateSymbolSet(rng: Rng, p: MtSymbolParams, hasRepeat: boolean): MtSymbolSet {
  const distinct = hasRepeat ? p.count - 1 : p.count;
  const rotatedCount = Math.min(distinct, Math.round(distinct * p.rotatedShare));
  const chosen: MtSymbol[] = [];
  const keys = new Set<string>();
  const add = (s: MtSymbol) => {
    const k = symbolKey(s);
    if (keys.has(k) || chosen.length >= distinct) return;
    keys.add(k);
    chosen.push(s);
  };
  if (rotatedCount > 0) {
    const families = shuffle(rng, MT_ROT_SHAPES).slice(0, Math.max(1, Math.ceil(rotatedCount / 3)));
    const variants = shuffle(
      rng,
      families.flatMap((shape) => ROTS.map((rot) => ({ shape, rot }))),
    ).filter((s) => s.shape !== "triangle" || s.rot !== 0);
    for (const v of variants) {
      if (chosen.length >= rotatedCount) break;
      add(v);
    }
  }
  const basics = shuffle(rng, MT_BASIC_SHAPES);
  if (p.nearPairs) {
    const [a, b] = pick(rng, NEAR_PAIRS);
    add({ shape: a, rot: 0 });
    add({ shape: b, rot: 0 });
  }
  for (const shape of basics) add({ shape, rot: 0 });
  // Si aún faltan (conjuntos muy grandes), completa con variantes giradas.
  for (const shape of MT_ROT_SHAPES) for (const rot of ROTS) add({ shape, rot });

  let symbols = shuffle(rng, chosen);
  if (hasRepeat) {
    const dup = symbols[randInt(rng, 0, symbols.length - 1)];
    const pos = randInt(rng, 0, symbols.length);
    symbols.splice(pos, 0, { ...dup });
    if (p.spreadRepeat) symbols = spreadDuplicate(symbols);
  }
  return { symbols, hasRepeat };
}

/** Separa el par repetido si quedó adyacente: lleva la copia al extremo opuesto. */
function spreadDuplicate(symbols: MtSymbol[]): MtSymbol[] {
  const out = symbols.slice();
  for (let i = 0; i < out.length - 1; i++) {
    if (symbolKey(out[i]) !== symbolKey(out[i + 1])) continue;
    const [copy] = out.splice(i + 1, 1);
    if (i >= out.length / 2) out.unshift(copy);
    else out.push(copy);
    break;
  }
  return out;
}

/* ───────────────────────────── Fuentes de estímulos ──────────────────── */

/**
 * Bolsa equilibrada: cada 4 extracciones hay exactamente 2 verdaderas y 2
 * falsas, en orden aleatorio. Garantiza ~50% sin patrón alterno predecible.
 */
export function createBalancedBag(rng: Rng): () => boolean {
  let bag: boolean[] = [];
  return () => {
    if (bag.length === 0) bag = shuffle(rng, [true, true, false, false]);
    return bag.pop() as boolean;
  };
}

export interface MtSource {
  params(level: number): MtLevelParams;
  nextOperation(level: number): MtOperation;
  nextSymbols(level: number): MtSymbolSet;
  nextWave(level: number): MtWave;
}

/** Fuente real: tres RNG independientes derivados de la seed. */
export function createMtSource(seed: number): MtSource {
  const calcRng = mulberry32(seed ^ 0x1a2b3c4d);
  const symRng = mulberry32(seed ^ 0x5e6f7a8b);
  const flightRng = mulberry32(seed ^ 0x13579bdf);
  const calcBag = createBalancedBag(calcRng);
  const symBag = createBalancedBag(symRng);
  return {
    params: mtLevelParams,
    nextOperation: (level) => generateOperation(calcRng, byLevel(MT_CALC, level), calcBag()),
    nextSymbols: (level) => generateSymbolSet(symRng, byLevel(MT_SYMBOLS, level), symBag()),
    nextWave: (level) => generateWave(flightRng, byLevel(MT_FLIGHT, level)),
  };
}

const st = (sign: 1 | -1, value: number): MtStep => ({ sign, value });

/** Ejemplos fijos del tutorial (no salen del generador real). */
export const MT_TUTORIAL_OPERATIONS: readonly MtOperation[] = [
  {
    first: 4,
    steps: [st(-1, 5), st(1, 7), st(1, 9), st(-1, 2)],
    correct: 13,
    shown: 13,
    isCorrect: true,
  },
  { first: 6, steps: [st(1, 3), st(-1, 4)], correct: 5, shown: 7, isCorrect: false },
  { first: 8, steps: [st(-1, 2), st(1, 5), st(-1, 1)], correct: 10, shown: 10, isCorrect: true },
  { first: 3, steps: [st(1, 6), st(-1, 2), st(1, 4)], correct: 11, shown: 14, isCorrect: false },
];

export const MT_TUTORIAL_SYMBOLS: readonly MtSymbolSet[] = [
  {
    hasRepeat: true,
    symbols: [
      { shape: "triangle", rot: 0 },
      { shape: "circle", rot: 0 },
      { shape: "square", rot: 0 },
      { shape: "triangle", rot: 0 },
    ],
  },
  {
    hasRepeat: false,
    symbols: [
      { shape: "star", rot: 0 },
      { shape: "diamond", rot: 0 },
      { shape: "hexagon", rot: 0 },
      { shape: "circle", rot: 0 },
    ],
  },
  {
    hasRepeat: true,
    symbols: [
      { shape: "cross", rot: 0 },
      { shape: "ring", rot: 0 },
      { shape: "cross", rot: 0 },
      { shape: "pentagon", rot: 0 },
    ],
  },
  {
    hasRepeat: false,
    symbols: [
      { shape: "square", rot: 0 },
      { shape: "triangle", rot: 0 },
      { shape: "ring", rot: 0 },
      { shape: "star", rot: 0 },
    ],
  },
];

const TUTORIAL_OBSTACLE_X: readonly [number, MtObstacleKind][] = [
  [0, "tree"],
  [-0.55, "house"],
  [0.5, "cloud"],
  [-0.2, "tower"],
  [0.65, "balloon"],
  [-0.7, "cloud"],
];

/** Fuente del tutorial: recorre los ejemplos fijos en bucle, ritmo lento. */
export function createMtTutorialSource(): MtSource {
  let iOp = 0;
  let iSym = 0;
  let iWave = 0;
  const P = MT_TUTORIAL_PARAMS;
  return {
    params: () => P,
    nextOperation: () => MT_TUTORIAL_OPERATIONS[iOp++ % MT_TUTORIAL_OPERATIONS.length],
    nextSymbols: () => MT_TUTORIAL_SYMBOLS[iSym++ % MT_TUTORIAL_SYMBOLS.length],
    nextWave: () => {
      const [x, kind] = TUTORIAL_OBSTACLE_X[iWave++ % TUTORIAL_OBSTACLE_X.length];
      return {
        obstacles: [mtObstacle(kind, x, P.flight.obstacleHalf)],
        nextInSec: P.flight.spawnSec,
      };
    },
  };
}

/* ───────────────────────────── Puntuación ────────────────────────────── */

export interface MtTally {
  calcCorrect: number;
  calcIncorrect: number;
  calcOmitted: number;
  symCorrect: number;
  symIncorrect: number;
  symOmitted: number;
  /** Conjuntos con repetición presentados y los identificados como «Repetida». */
  repeatSets: number;
  repeatHits: number;
  /** Obstáculos que llegaron a la línea de la aeronave y choques (uno por obstáculo). */
  obstacles: number;
  collisions: number;
}

export function emptyMtTally(): MtTally {
  return {
    calcCorrect: 0,
    calcIncorrect: 0,
    calcOmitted: 0,
    symCorrect: 0,
    symIncorrect: 0,
    symOmitted: 0,
    repeatSets: 0,
    repeatHits: 0,
    obstacles: 0,
    collisions: 0,
  };
}

export const MT_WEIGHTS = { calc: 0.4, sym: 0.3, flight: 0.3 } as const;

export interface MtScore {
  /** Fracciones 0-1 de cada tarea (null = la tarea no tuvo eventos). */
  calc: number | null;
  sym: number | null;
  flight: number | null;
  /** 0-100. */
  score: number;
  /** Tarea con peor desempeño (para el consejo del reporte). */
  weakest: "calc" | "sym" | "flight" | null;
}

/**
 * Score de atención dividida (0-100):
 *   calc   = aciertos de cálculo / operaciones presentadas (errores y omisiones restan)
 *   sym    = aciertos de símbolos / conjuntos presentados
 *   flight = obstáculos superados sin choque / obstáculos encontrados
 *   score  = 100 · (0.40·calc + 0.30·sym + 0.30·flight)
 * Si una tarea no tuvo eventos (sesión abortada muy pronto), su peso se
 * reparte entre las demás. No hay bonificación por velocidad: el tiempo de
 * reacción se informa como métrica aparte.
 */
export function scoreMultitarea(t: MtTally): MtScore {
  const calcN = t.calcCorrect + t.calcIncorrect + t.calcOmitted;
  const symN = t.symCorrect + t.symIncorrect + t.symOmitted;
  const calc = calcN > 0 ? t.calcCorrect / calcN : null;
  const sym = symN > 0 ? t.symCorrect / symN : null;
  const flight = t.obstacles > 0 ? Math.max(0, t.obstacles - t.collisions) / t.obstacles : null;
  const parts: [keyof typeof MT_WEIGHTS, number | null][] = [
    ["calc", calc],
    ["sym", sym],
    ["flight", flight],
  ];
  let wSum = 0;
  let acc = 0;
  let weakest: MtScore["weakest"] = null;
  let weakestVal = Infinity;
  for (const [k, v] of parts) {
    if (v === null) continue;
    wSum += MT_WEIGHTS[k];
    acc += MT_WEIGHTS[k] * v;
    if (v < weakestVal) {
      weakestVal = v;
      weakest = k;
    }
  }
  const score = wSum > 0 ? Math.round((100 * acc) / wSum) : 0;
  return { calc, sym, flight, score: Math.max(0, Math.min(100, score)), weakest };
}

const TASK_NAME = {
  calc: "Cálculo mental",
  sym: "Símbolos",
  flight: "Control de aeronave",
} as const;

export interface MtOutcomeInput {
  tally: MtTally;
  rtCalc: number[];
  rtSym: number[];
  durationSec: number;
  levelReached: AonLevel;
  interruptions: number;
  /** Filas extra del desglose (p. ej. «Nivel» en Examen). */
  extraRows?: AonBreakdownRow[];
}

/**
 * Convierte el conteo de la sesión en `AonOutcome`. total/correct/incorrect/
 * omitted cubren cálculo + símbolos; las colisiones van en métricas y en la
 * fila «Control de aeronave» (superados sin choque / encontrados).
 */
export function buildMtOutcome(input: MtOutcomeInput): AonOutcome {
  const t = input.tally;
  const sc = scoreMultitarea(t);
  const calcN = t.calcCorrect + t.calcIncorrect + t.calcOmitted;
  const symN = t.symCorrect + t.symIncorrect + t.symOmitted;
  const clean = Math.max(0, t.obstacles - t.collisions);
  const metrics: AonMetric[] = [
    {
      key: "calc_accuracy",
      label: "Precisión en cálculo",
      value: `${pct(t.calcCorrect, calcN)}%`,
      hint: `${t.calcCorrect}/${calcN} correctas · ${t.calcIncorrect} errores · ${t.calcOmitted} omisiones`,
      higherIsBetter: true,
    },
    {
      key: "symbol_accuracy",
      label: "Identificación de símbolos",
      value: `${pct(t.symCorrect, symN)}%`,
      hint: `${t.symCorrect}/${symN} correctas · ${t.symIncorrect} errores · ${t.symOmitted} omisiones`,
      higherIsBetter: true,
    },
    {
      key: "repeat_hits",
      label: "Repetidas detectadas",
      value: `${t.repeatHits}/${t.repeatSets}`,
      hint: "Conjuntos con símbolo repetido identificados como «Repetida».",
      higherIsBetter: true,
    },
    {
      key: "errors",
      label: "Errores (cálculo + símbolos)",
      value: String(t.calcIncorrect + t.symIncorrect),
      hint: `Cálculo ${t.calcIncorrect} · Símbolos ${t.symIncorrect}`,
      higherIsBetter: false,
    },
    {
      key: "omissions",
      label: "Omisiones (cálculo + símbolos)",
      value: String(t.calcOmitted + t.symOmitted),
      hint: `Cálculo ${t.calcOmitted} · Símbolos ${t.symOmitted}`,
      higherIsBetter: false,
    },
    {
      key: "collisions",
      label: "Colisiones",
      value: String(t.collisions),
      hint: `${clean}/${t.obstacles} obstáculos superados sin choque`,
      higherIsBetter: false,
    },
    {
      key: "rt_calc",
      label: "Tiempo de reacción · cálculo",
      value: fmtSec(mean(input.rtCalc)),
      hint: "Media desde que aparece la operación hasta tu respuesta.",
      higherIsBetter: false,
    },
    {
      key: "rt_symbols",
      label: "Tiempo de reacción · símbolos",
      value: fmtSec(mean(input.rtSym)),
      hint: "Media desde que aparece el conjunto hasta tu respuesta.",
      higherIsBetter: false,
    },
    {
      key: "divided_attention",
      label: "Atención dividida (global)",
      value: `${sc.score}/100`,
      hint: sc.weakest
        ? `40% cálculo · 30% símbolos · 30% vuelo. Tarea más débil: ${TASK_NAME[sc.weakest]}.`
        : "40% cálculo · 30% símbolos · 30% vuelo.",
      higherIsBetter: true,
    },
  ];
  const breakdown: AonBreakdownRow[] = [
    { group: "Tarea", label: TASK_NAME.calc, correct: t.calcCorrect, total: calcN },
    { group: "Tarea", label: TASK_NAME.sym, correct: t.symCorrect, total: symN },
    { group: "Tarea", label: TASK_NAME.flight, correct: clean, total: t.obstacles },
    ...(input.extraRows ?? []),
  ];
  return {
    total: calcN + symN,
    correct: t.calcCorrect + t.symCorrect,
    incorrect: t.calcIncorrect + t.symIncorrect,
    omitted: t.calcOmitted + t.symOmitted,
    responseTimesSec: [...input.rtCalc, ...input.rtSym],
    durationSec: input.durationSec,
    levelReached: input.levelReached,
    metrics,
    breakdown,
    score: sc.score,
    interruptions: input.interruptions,
    raw: {
      ...t,
      calcScore: Math.round((sc.calc ?? 0) * 100),
      symScore: Math.round((sc.sym ?? 0) * 100),
      flightScore: Math.round((sc.flight ?? 0) * 100),
      meanRtCalc: mean(input.rtCalc) ?? -1,
      meanRtSym: mean(input.rtSym) ?? -1,
    },
  };
}
