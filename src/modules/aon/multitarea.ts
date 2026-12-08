/**
 * AON · Multitarea (versión B) — lógica pura, sin React.
 *
 * Réplica del formato «Multi-tasking Capability» (tres tareas simultáneas):
 *  - ATERRIZAJE: un avión llega desde la izquierda hacia una franja vertical
 *    oscura; el usuario mueve la PISTA (segmento claro) arriba/abajo para que
 *    el avión toque la pista al llegar. Cada avión es un evento: aterriza
 *    (dentro de la pista) o no.
 *  - OPERACIÓN: igualdad aritmética («8 + 4 + 7 + 5 = 24»); el usuario decide
 *    si es correcta o incorrecta.
 *  - LETRAS: cadena de letras («O P M U I Q U»); es CORRECTA si alguna letra
 *    aparece dos veces e INCORRECTA si todas son distintas.
 *
 * Operación y letras son a ritmo propio: al responder aparece el siguiente
 * reactivo; si no se responde dentro de la ventana, cuenta como omisión.
 *
 * Todo sale de un RNG con seed (`createMtSource`): misma seed + misma
 * secuencia de niveles = misma sesión. El tutorial usa `createMtTutorialSource`
 * con ejemplos fijos.
 *
 * Coordenadas del aterrizaje: y ∈ [0, 1] (0 = arriba) para avión y pista;
 * el avión avanza con progreso p ∈ [0, 1] (0 = borde izquierdo, 1 = franja).
 */
import { mulberry32, pick, randInt, shuffle, type Rng } from "@/modules/compass/rng";
import { byLevel } from "./levels";
import { fmtSec, mean, pct } from "./report";
import type { AonBreakdownRow, AonLevel, AonMetric, AonOutcome } from "./types";

type Six<T> = readonly [T, T, T, T, T, T];

/* ───────────────────────────── Parámetros por nivel ───────────────────── */

export type MtExprKind = "sum" | "mixed" | "mul" | "both";

export interface MtCalcParams {
  /**
   * sum   = sólo sumas («8 + 4 + 7 = 19») ·
   * mixed = sumas y restas ·
   * mul   = un producto con suma/resta («(9 − 4) × 6 = 30») ·
   * both  = expresión a ambos lados («(11 − 5) × 8 = 7 + 41»).
   */
  kind: MtExprKind;
  /** Términos de la cadena (sum/mixed). */
  termsMin: number;
  termsMax: number;
  operandMax: number;
  /** Diferencias posibles del resultado mostrado cuando es incorrecto. */
  wrongDeltas: readonly number[];
  /** Ventana de respuesta (s): sin respuesta → omisión. */
  windowSec: number;
}

export interface MtLetterParams {
  length: number;
  /** Incluye letras parecidas (O/Q, P/R, E/F…) como distractores. */
  similar: boolean;
  /** Distancia mínima entre las dos letras repetidas (posiciones). */
  minRepeatGap: number;
  windowSec: number;
}

export interface MtLandingParams {
  /** Segundos que tarda un avión en cruzar desde la izquierda hasta la franja. */
  approachSec: number;
  /** Semialto de la pista (fracción del alto de la franja). */
  runwayHalf: number;
  /** Deriva vertical máxima del avión (alto de franja por segundo). */
  drift: number;
  /** Probabilidad de que el avión cambie de rumbo vertical a mitad del trayecto. */
  turnProb: number;
  /** Pausa entre un avión y el siguiente (s). */
  gapSec: number;
}

export interface MtLevelParams {
  calc: MtCalcParams;
  letters: MtLetterParams;
  landing: MtLandingParams;
}

/** Pausa tras responder antes del siguiente reactivo (s). */
export const MT_ITEM_GAP_SEC = 0.35;

/**
 * Operación. L1 3 sumandos de una cifra · L2 4 sumandos (como «8+4+7+5=24») ·
 * L3 sumas y restas con dos cifras · L4 un producto · L5 expresión a ambos
 * lados · L6 ambos lados con números mayores y menos tiempo.
 */
export const MT_CALC: Six<MtCalcParams> = [
  {
    kind: "sum",
    termsMin: 3,
    termsMax: 3,
    operandMax: 9,
    wrongDeltas: [2, 3, 4, 5],
    windowSec: 9,
  },
  {
    kind: "sum",
    termsMin: 4,
    termsMax: 4,
    operandMax: 9,
    wrongDeltas: [1, 2, 3, 4],
    windowSec: 9,
  },
  {
    kind: "mixed",
    termsMin: 4,
    termsMax: 5,
    operandMax: 15,
    wrongDeltas: [1, 2, 3, 10],
    windowSec: 9.5,
  },
  {
    kind: "mul",
    termsMin: 2,
    termsMax: 2,
    operandMax: 12,
    wrongDeltas: [1, 2, 3, 10],
    windowSec: 10,
  },
  {
    kind: "both",
    termsMin: 2,
    termsMax: 2,
    operandMax: 14,
    wrongDeltas: [1, 2, 10],
    windowSec: 11,
  },
  {
    kind: "both",
    termsMin: 2,
    termsMax: 2,
    operandMax: 19,
    wrongDeltas: [1, 2, 10],
    windowSec: 10,
  },
];

/**
 * Letras. L1 5 letras muy distintas · L2 6 · L3 7 con letras parecidas ·
 * L4 8 con la repetición separada · L5 9 · L6 9 con menos tiempo.
 */
export const MT_LETTERS: Six<MtLetterParams> = [
  { length: 5, similar: false, minRepeatGap: 1, windowSec: 7 },
  { length: 6, similar: false, minRepeatGap: 1, windowSec: 7 },
  { length: 7, similar: true, minRepeatGap: 2, windowSec: 7 },
  { length: 8, similar: true, minRepeatGap: 3, windowSec: 7 },
  { length: 9, similar: true, minRepeatGap: 3, windowSec: 7 },
  { length: 9, similar: true, minRepeatGap: 4, windowSec: 6 },
];

/**
 * Aterrizaje. L1 lento, pista ancha y vuelo recto · L2 algo de deriva ·
 * L3 más rápido · L4 cambios de rumbo · L5 pista corta y rumbos frecuentes ·
 * L6 aún más rápido.
 */
export const MT_LANDING: Six<MtLandingParams> = [
  { approachSec: 6, runwayHalf: 0.14, drift: 0, turnProb: 0, gapSec: 0.8 },
  { approachSec: 5.2, runwayHalf: 0.12, drift: 0.05, turnProb: 0, gapSec: 0.7 },
  { approachSec: 4.6, runwayHalf: 0.11, drift: 0.08, turnProb: 0.25, gapSec: 0.6 },
  { approachSec: 4, runwayHalf: 0.1, drift: 0.11, turnProb: 0.5, gapSec: 0.5 },
  { approachSec: 3.5, runwayHalf: 0.09, drift: 0.14, turnProb: 0.65, gapSec: 0.45 },
  { approachSec: 3.1, runwayHalf: 0.085, drift: 0.16, turnProb: 0.75, gapSec: 0.4 },
];

export function mtLevelParams(level: number): MtLevelParams {
  return {
    calc: byLevel(MT_CALC, level),
    letters: byLevel(MT_LETTERS, level),
    landing: byLevel(MT_LANDING, level),
  };
}

/** Parámetros lentos y fijos del tutorial. */
export const MT_TUTORIAL_PARAMS: MtLevelParams = {
  calc: { ...MT_CALC[1], windowSec: 14 },
  letters: { ...MT_LETTERS[2], windowSec: 12 },
  landing: { approachSec: 7, runwayHalf: 0.15, drift: 0, turnProb: 0, gapSec: 1.2 },
};

/* ───────────────────────────── Aterrizaje ────────────────────────────── */

/** Límites verticales del avión (deja margen con los bordes de la franja). */
export const MT_Y_MIN = 0.08;
export const MT_Y_MAX = 0.92;
/** Velocidad de la pista con teclado / botones (alto de franja por segundo). */
export const MT_RUNWAY_KEY_SPEED = 0.95;
/** Velocidad máxima de la pista siguiendo al puntero (ratón / dedo). */
export const MT_RUNWAY_POINTER_SPEED = 3.2;

export interface MtPlane {
  /** Altura inicial (y en [MT_Y_MIN, MT_Y_MAX]). */
  y0: number;
  /** Deriva vertical (y por segundo); 0 = vuelo recto. */
  vy: number;
  /** Progreso (0-1) en el que cambia el rumbo; null = sin cambio. */
  turnAt: number | null;
  /** Deriva tras el cambio de rumbo. */
  vy2: number;
  approachSec: number;
}

/** Refleja `y` dentro de [MT_Y_MIN, MT_Y_MAX] (rebote en los bordes). */
export function reflectY(y: number): number {
  const lo = MT_Y_MIN;
  const span = MT_Y_MAX - MT_Y_MIN;
  let r = (y - lo) % (2 * span);
  if (r < 0) r += 2 * span;
  return lo + (r <= span ? r : 2 * span - r);
}

/** Altura del avión en el progreso `p` (0-1) de su aproximación. */
export function planeY(plane: MtPlane, p: number): number {
  const q = Math.max(0, Math.min(1, p));
  const T = plane.approachSec;
  let y: number;
  if (plane.turnAt === null || q <= plane.turnAt) {
    y = plane.y0 + plane.vy * T * q;
  } else {
    y = plane.y0 + plane.vy * T * plane.turnAt + plane.vy2 * T * (q - plane.turnAt);
  }
  return reflectY(y);
}

export function generatePlane(rng: Rng, p: MtLandingParams): MtPlane {
  const y0 = MT_Y_MIN + 0.04 + rng() * (MT_Y_MAX - MT_Y_MIN - 0.08);
  const vy = p.drift > 0 ? (rng() < 0.5 ? -1 : 1) * p.drift * (0.5 + rng() * 0.5) : 0;
  let turnAt: number | null = null;
  let vy2 = vy;
  if (p.drift > 0 && rng() < p.turnProb) {
    turnAt = 0.4 + rng() * 0.35;
    vy2 = -Math.sign(vy || 1) * p.drift * (0.6 + rng() * 0.4);
  }
  return { y0, vy, turnAt, vy2, approachSec: p.approachSec };
}

/** Limita el centro de la pista para que no se salga de la franja. */
export function clampRunway(y: number, half: number): number {
  return Math.max(half, Math.min(1 - half, y));
}

/** ¿El avión a la altura `py` toca la pista centrada en `ry`? */
export function landsOn(py: number, ry: number, half: number): boolean {
  return Math.abs(py - ry) <= half;
}

/* ───────────────────────────── Operación ─────────────────────────────── */

export interface MtEquation {
  left: string;
  right: string;
  leftValue: number;
  rightValue: number;
  /** true = la igualdad se cumple. */
  isCorrect: boolean;
}

const MINUS = "−";
const TIMES = "×";

export function formatEquation(eq: Pick<MtEquation, "left" | "right">): string {
  return `${eq.left} = ${eq.right}`;
}

/** Expresión del lado izquierdo con su valor (siempre ≥ 0). */
function leftExpression(rng: Rng, p: MtCalcParams): { text: string; value: number } {
  if (p.kind === "sum" || p.kind === "mixed") {
    const n = randInt(rng, p.termsMin, p.termsMax);
    const first = randInt(rng, 1, p.operandMax);
    let total = first;
    let text = String(first);
    let hasMinus = false;
    for (let i = 1; i < n; i++) {
      let v = randInt(rng, 1, p.operandMax);
      let minus = p.kind === "mixed" && rng() < 0.45;
      // En «mixed» fuerza al menos una resta (en el último término si hace falta).
      if (p.kind === "mixed" && !hasMinus && i === n - 1) minus = true;
      if (minus && total - v < 0) {
        if (total >= 1) v = randInt(rng, 1, total);
        else minus = false;
      }
      if (minus) hasMinus = true;
      total += minus ? -v : v;
      text += ` ${minus ? MINUS : "+"} ${v}`;
    }
    return { text, value: total };
  }
  // Producto con suma/resta: cuatro patrones.
  const pattern = randInt(rng, 0, 3);
  const c = randInt(rng, 2, 9);
  if (pattern === 0) {
    const a = randInt(rng, 1, p.operandMax);
    const b = randInt(rng, 1, Math.max(1, Math.round(p.operandMax / 2)));
    return { text: `(${a} + ${b}) ${TIMES} ${c}`, value: (a + b) * c };
  }
  if (pattern === 1) {
    const a = randInt(rng, 3, p.operandMax);
    const b = randInt(rng, 1, a - 1);
    return { text: `(${a} ${MINUS} ${b}) ${TIMES} ${c}`, value: (a - b) * c };
  }
  const a = randInt(rng, 2, Math.min(12, p.operandMax));
  const prod = a * c;
  const d = randInt(rng, 1, p.operandMax);
  if (pattern === 2 || d > prod) {
    return { text: `${a} ${TIMES} ${c} + ${d}`, value: prod + d };
  }
  return { text: `${a} ${TIMES} ${c} ${MINUS} ${d}`, value: prod - d };
}

/** Lado derecho: número (o suma de dos números en «both») que vale `value`. */
function rightExpression(rng: Rng, p: MtCalcParams, value: number): string {
  if (p.kind !== "both" || value < 4) return String(value);
  const a = randInt(rng, 1, value - 1);
  const b = value - a;
  return `${a} + ${b}`;
}

/** Genera una igualdad cuya verdad es exactamente `isCorrect`. */
export function generateEquation(rng: Rng, p: MtCalcParams, isCorrect: boolean): MtEquation {
  const left = leftExpression(rng, p);
  let rightValue = left.value;
  if (!isCorrect) {
    const d = pick(rng, p.wrongDeltas);
    const sign = rng() < 0.5 || left.value - d < 0 ? 1 : -1;
    rightValue = left.value + sign * d;
  }
  return {
    left: left.text,
    right: rightExpression(rng, p, rightValue),
    leftValue: left.value,
    rightValue,
    isCorrect,
  };
}

/* ───────────────────────────── Letras ────────────────────────────────── */

/** Alfabeto base (sin Ñ: formato original en inglés). */
export const MT_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
/** Grupos de letras visualmente parecidas (distractores en L3+). */
export const MT_SIMILAR_GROUPS: readonly string[][] = [
  ["O", "Q", "C", "G", "D"],
  ["P", "R", "B"],
  ["E", "F"],
  ["M", "N", "W"],
  ["I", "J", "L", "T"],
  ["U", "V", "Y"],
  ["K", "X"],
];

export interface MtLetterSet {
  letters: string[];
  /** true = hay una letra repetida → la respuesta correcta es «Correcto». */
  hasRepeat: boolean;
}

export function hasRepeatedLetter(letters: readonly string[]): boolean {
  return new Set(letters).size !== letters.length;
}

/**
 * Cadena de `length` letras. Con repetición: exactamente una letra aparece dos
 * veces, separada al menos `minRepeatGap` posiciones. Con `similar`, incluye
 * parte de un grupo de letras parecidas (p. ej. O y Q) sin repetirlas.
 */
export function generateLetterSet(rng: Rng, p: MtLetterParams, hasRepeat: boolean): MtLetterSet {
  const distinct = hasRepeat ? p.length - 1 : p.length;
  const chosen: string[] = [];
  const used = new Set<string>();
  const add = (l: string) => {
    if (used.has(l) || chosen.length >= distinct) return;
    used.add(l);
    chosen.push(l);
  };
  if (p.similar) {
    const group = shuffle(rng, pick(rng, MT_SIMILAR_GROUPS));
    for (const l of group.slice(0, Math.min(3, Math.max(2, Math.floor(distinct / 3))))) add(l);
  }
  for (const l of shuffle(rng, MT_ALPHABET)) add(l);
  const letters = shuffle(rng, chosen);
  if (hasRepeat) {
    // Coloca la copia a ≥ minRepeatGap posiciones del original.
    const gap = Math.min(p.minRepeatGap, letters.length);
    const i = randInt(rng, 0, letters.length - 1);
    const slots: number[] = [];
    for (let pos = 0; pos <= letters.length; pos++) {
      // Insertar en `pos` deja la copia a distancia |pos − i| (o |pos − i| + 1 si pos > i).
      const dist = pos > i ? pos - i : i + 1 - pos;
      if (dist >= gap) slots.push(pos);
    }
    const pos = slots.length > 0 ? pick(rng, slots) : letters.length;
    letters.splice(pos, 0, letters[i]);
  }
  return { letters, hasRepeat };
}

/** Distancia (en posiciones) entre las dos apariciones de la letra repetida. */
export function repeatGap(letters: readonly string[]): number | null {
  const seen = new Map<string, number>();
  for (let i = 0; i < letters.length; i++) {
    const prev = seen.get(letters[i]);
    if (prev !== undefined) return i - prev;
    seen.set(letters[i], i);
  }
  return null;
}

/* ───────────────────────────── Fuentes de estímulos ──────────────────── */

/** Bolsa equilibrada: cada 4 extracciones, 2 verdaderas y 2 falsas. */
export function createBalancedBag(rng: Rng): () => boolean {
  let bag: boolean[] = [];
  return () => {
    if (bag.length === 0) bag = shuffle(rng, [true, true, false, false]);
    return bag.pop() as boolean;
  };
}

export interface MtSource {
  params(level: number): MtLevelParams;
  nextEquation(level: number): MtEquation;
  nextLetters(level: number): MtLetterSet;
  nextPlane(level: number): MtPlane;
}

/** Fuente real: tres RNG independientes derivados de la seed. */
export function createMtSource(seed: number): MtSource {
  const calcRng = mulberry32(seed ^ 0x1a2b3c4d);
  const letterRng = mulberry32(seed ^ 0x5e6f7a8b);
  const planeRng = mulberry32(seed ^ 0x13579bdf);
  const calcBag = createBalancedBag(calcRng);
  const letterBag = createBalancedBag(letterRng);
  return {
    params: mtLevelParams,
    nextEquation: (level) => generateEquation(calcRng, byLevel(MT_CALC, level), calcBag()),
    nextLetters: (level) => generateLetterSet(letterRng, byLevel(MT_LETTERS, level), letterBag()),
    nextPlane: (level) => generatePlane(planeRng, byLevel(MT_LANDING, level)),
  };
}

const eq = (left: string, right: number): MtEquation => {
  // Evalúa sólo sumas/restas simples de los ejemplos fijos.
  const tokens = left.split(" ");
  let v = Number(tokens[0]);
  for (let i = 1; i < tokens.length; i += 2) {
    const n = Number(tokens[i + 1]);
    v += tokens[i] === "+" ? n : -n;
  }
  return { left, right: String(right), leftValue: v, rightValue: right, isCorrect: v === right };
};

/** Ejemplos fijos del tutorial (no salen del generador real). */
export const MT_TUTORIAL_EQUATIONS: readonly MtEquation[] = [
  eq("8 + 4 + 7 + 5", 24),
  eq("6 + 3 + 9", 17),
  eq("5 + 2 + 8 + 1", 16),
  eq("9 + 6 + 4", 21),
];

export const MT_TUTORIAL_LETTERS: readonly MtLetterSet[] = [
  { letters: "OPMUIQU".split(""), hasRepeat: true },
  { letters: "KTRAZE".split(""), hasRepeat: false },
  { letters: "BHSBNL".split(""), hasRepeat: true },
  { letters: "WCYFDJ".split(""), hasRepeat: false },
];

const TUTORIAL_PLANE_Y = [0.5, 0.25, 0.75, 0.4, 0.82, 0.18];

/** Fuente del tutorial: recorre los ejemplos fijos en bucle, ritmo lento. */
export function createMtTutorialSource(): MtSource {
  let iEq = 0;
  let iLet = 0;
  let iPlane = 0;
  const P = MT_TUTORIAL_PARAMS;
  return {
    params: () => P,
    nextEquation: () => MT_TUTORIAL_EQUATIONS[iEq++ % MT_TUTORIAL_EQUATIONS.length],
    nextLetters: () => MT_TUTORIAL_LETTERS[iLet++ % MT_TUTORIAL_LETTERS.length],
    nextPlane: () => ({
      y0: TUTORIAL_PLANE_Y[iPlane++ % TUTORIAL_PLANE_Y.length],
      vy: 0,
      turnAt: null,
      vy2: 0,
      approachSec: P.landing.approachSec,
    }),
  };
}

/* ───────────────────────────── Puntuación ────────────────────────────── */

export interface MtTally {
  calcCorrect: number;
  calcIncorrect: number;
  calcOmitted: number;
  letCorrect: number;
  letIncorrect: number;
  letOmitted: number;
  /** Cadenas con letra repetida presentadas y las marcadas «Correcto». */
  repeatSets: number;
  repeatHits: number;
  /** Aviones que llegaron a la franja y los que tocaron la pista. */
  planes: number;
  landed: number;
}

export function emptyMtTally(): MtTally {
  return {
    calcCorrect: 0,
    calcIncorrect: 0,
    calcOmitted: 0,
    letCorrect: 0,
    letIncorrect: 0,
    letOmitted: 0,
    repeatSets: 0,
    repeatHits: 0,
    planes: 0,
    landed: 0,
  };
}

export const MT_WEIGHTS = { landing: 0.4, calc: 0.3, letters: 0.3 } as const;

/**
 * Crédito de rapidez de una respuesta correcta: 1 si se respondió en el primer
 * 25% de la ventana; baja linealmente hasta 0 al final de la ventana.
 */
export function speedCredit(rtSec: number, windowSec: number): number {
  if (windowSec <= 0) return 0;
  return Math.max(0, Math.min(1, (windowSec - rtSec) / (0.75 * windowSec)));
}

export interface MtScore {
  landing: number | null;
  calc: number | null;
  letters: number | null;
  /** 0-100. */
  score: number;
  weakest: keyof typeof MT_WEIGHTS | null;
}

/**
 * Puntuación de una tarea de juicio: precisión × (0.7 + 0.3 · rapidez), con
 * precisión = aciertos / presentados (errores y omisiones restan) y rapidez =
 * media del `speedCredit` de los aciertos.
 */
export function judgementScore(correct: number, presented: number, credits: number[]): number {
  if (presented <= 0) return 0;
  const acc = correct / presented;
  const speed = credits.length > 0 ? (mean(credits) ?? 0) : 0;
  return acc * (0.7 + 0.3 * speed);
}

/**
 * Score de atención dividida (0-100):
 *   landing = aviones aterrizados / aviones que llegaron a la franja
 *   calc    = judgementScore(operación)
 *   letters = judgementScore(letras)
 *   score   = 100 · (0.40·landing + 0.30·calc + 0.30·letters)
 * Tareas sin eventos reparten su peso entre las demás.
 */
export function scoreMultitarea(
  t: MtTally,
  creditsCalc: number[] = [],
  creditsLet: number[] = [],
): MtScore {
  const calcN = t.calcCorrect + t.calcIncorrect + t.calcOmitted;
  const letN = t.letCorrect + t.letIncorrect + t.letOmitted;
  const landing = t.planes > 0 ? t.landed / t.planes : null;
  const calc = calcN > 0 ? judgementScore(t.calcCorrect, calcN, creditsCalc) : null;
  const letters = letN > 0 ? judgementScore(t.letCorrect, letN, creditsLet) : null;
  const parts: [keyof typeof MT_WEIGHTS, number | null][] = [
    ["landing", landing],
    ["calc", calc],
    ["letters", letters],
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
  return { landing, calc, letters, score: Math.max(0, Math.min(100, score)), weakest };
}

const TASK_NAME = {
  landing: "Aterrizaje",
  calc: "Operaciones",
  letters: "Letras",
} as const;

export interface MtOutcomeInput {
  tally: MtTally;
  rtCalc: number[];
  rtLet: number[];
  /** Créditos de rapidez de los aciertos (ver `speedCredit`). */
  creditsCalc: number[];
  creditsLet: number[];
  /** Desvío |avión − centro de pista| / semialto de pista, por avión. */
  landingErrors: number[];
  durationSec: number;
  levelReached: AonLevel;
  interruptions: number;
  extraRows?: AonBreakdownRow[];
}

/**
 * Convierte el conteo en `AonOutcome`. total/correct/incorrect/omitted cubren
 * operaciones + letras; el aterrizaje va en su fila del desglose y en métricas.
 */
export function buildMtOutcome(input: MtOutcomeInput): AonOutcome {
  const t = input.tally;
  const sc = scoreMultitarea(t, input.creditsCalc, input.creditsLet);
  const calcN = t.calcCorrect + t.calcIncorrect + t.calcOmitted;
  const letN = t.letCorrect + t.letIncorrect + t.letOmitted;
  const meanErr = mean(input.landingErrors);
  const metrics: AonMetric[] = [
    {
      key: "landing_rate",
      label: "Aterrizajes en pista",
      value: `${pct(t.landed, t.planes)}%`,
      hint: `${t.landed}/${t.planes} aviones aterrizados · ${t.planes - t.landed} fuera de pista`,
      higherIsBetter: true,
    },
    {
      key: "landing_error",
      label: "Desvío medio de pista",
      value: meanErr === null ? "—" : `${Math.round(meanErr * 100)}%`,
      hint: "Distancia media del avión al centro de la pista (100% = justo en el borde).",
      higherIsBetter: false,
    },
    {
      key: "calc_accuracy",
      label: "Precisión en operaciones",
      value: `${pct(t.calcCorrect, calcN)}%`,
      hint: `${t.calcCorrect}/${calcN} correctas · ${t.calcIncorrect} errores · ${t.calcOmitted} omisiones`,
      higherIsBetter: true,
    },
    {
      key: "letters_accuracy",
      label: "Precisión en letras",
      value: `${pct(t.letCorrect, letN)}%`,
      hint: `${t.letCorrect}/${letN} correctas · ${t.letIncorrect} errores · ${t.letOmitted} omisiones`,
      higherIsBetter: true,
    },
    {
      key: "repeat_hits",
      label: "Repeticiones detectadas",
      value: `${t.repeatHits}/${t.repeatSets}`,
      hint: "Cadenas con una letra repetida marcadas como «Correcto».",
      higherIsBetter: true,
    },
    {
      key: "rt_calc",
      label: "Tiempo de respuesta · operaciones",
      value: fmtSec(mean(input.rtCalc)),
      hint: "Media desde que aparece la operación hasta tu respuesta.",
      higherIsBetter: false,
    },
    {
      key: "rt_letters",
      label: "Tiempo de respuesta · letras",
      value: fmtSec(mean(input.rtLet)),
      hint: "Media desde que aparece la cadena hasta tu respuesta.",
      higherIsBetter: false,
    },
    {
      key: "divided_attention",
      label: "Atención dividida (global)",
      value: `${sc.score}/100`,
      hint: sc.weakest
        ? `40% aterrizaje · 30% operaciones · 30% letras. Tarea más débil: ${TASK_NAME[sc.weakest]}.`
        : "40% aterrizaje · 30% operaciones · 30% letras.",
      higherIsBetter: true,
    },
  ];
  const breakdown: AonBreakdownRow[] = [
    { group: "Tarea", label: TASK_NAME.landing, correct: t.landed, total: t.planes },
    { group: "Tarea", label: TASK_NAME.calc, correct: t.calcCorrect, total: calcN },
    { group: "Tarea", label: TASK_NAME.letters, correct: t.letCorrect, total: letN },
    ...(input.extraRows ?? []),
  ];
  return {
    total: calcN + letN,
    correct: t.calcCorrect + t.letCorrect,
    incorrect: t.calcIncorrect + t.letIncorrect,
    omitted: t.calcOmitted + t.letOmitted,
    responseTimesSec: [...input.rtCalc, ...input.rtLet],
    durationSec: input.durationSec,
    levelReached: input.levelReached,
    metrics,
    breakdown,
    score: sc.score,
    interruptions: input.interruptions,
    raw: {
      ...t,
      landingScore: Math.round((sc.landing ?? 0) * 100),
      calcScore: Math.round((sc.calc ?? 0) * 100),
      lettersScore: Math.round((sc.letters ?? 0) * 100),
      meanRtCalc: mean(input.rtCalc) ?? -1,
      meanRtLetters: mean(input.rtLet) ?? -1,
      meanLandingError: meanErr ?? -1,
    },
  };
}
