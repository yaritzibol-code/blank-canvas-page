/**
 * AON · Dirección con flechas (spec 5.5 «Orientación direccional»).
 *
 * Un avión visto desde arriba empieza con una orientación (ARRIBA 0°,
 * DERECHA 90°, ABAJO 180°, IZQUIERDA 270°) y recibe flechas que son GIROS
 * RELATIVOS a su orientación actual:
 *   ↑ 0° (mantener) · → +90° · ← −90° · ↓ +180°.
 * Orientación final = (inicial + suma de giros) mod 360, normalizando los
 * negativos. El avión nunca gira en pantalla: el usuario rota mentalmente.
 */
import { deriveSeed, mulberry32, pick, randInt, type Rng } from "@/modules/compass/rng";
import { byLevel, examLevelForItem } from "./levels";
import type { AonLevel, AonRunMode } from "./types";

export type Heading = 0 | 90 | 180 | 270;
export type Arrow = "up" | "right" | "left" | "down";

export const HEADINGS: readonly Heading[] = [0, 90, 180, 270];
export const ARROWS: readonly Arrow[] = ["up", "right", "left", "down"];

export const ARROW_TURN: Record<Arrow, number> = { up: 0, right: 90, left: -90, down: 180 };
export const ARROW_GLYPH: Record<Arrow, string> = { up: "↑", right: "→", left: "←", down: "↓" };
export const ARROW_NAME: Record<Arrow, string> = {
  up: "mantener",
  right: "giro a la derecha",
  left: "giro a la izquierda",
  down: "media vuelta",
};
export const HEADING_LABEL: Record<Heading, string> = {
  0: "ARRIBA",
  90: "DERECHA",
  180: "ABAJO",
  270: "IZQUIERDA",
};

/** Normaliza cualquier ángulo (también negativo) a [0, 360). */
export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function toHeading(deg: number): Heading {
  const n = normalizeDeg(Math.round(deg / 90) * 90);
  return n as Heading;
}

/** Orientación final: (inicial + suma de giros) mod 360. */
export function finalHeading(initial: Heading, arrows: readonly Arrow[]): Heading {
  const sum = arrows.reduce((acc, a) => acc + ARROW_TURN[a], 0);
  return toHeading(initial + sum);
}

/** Orientación tras cada flecha (paso a paso, para la retroalimentación). */
export function stepHeadings(initial: Heading, arrows: readonly Arrow[]): Heading[] {
  const out: Heading[] = [];
  let h: number = initial;
  for (const a of arrows) {
    h = normalizeDeg(h + ARROW_TURN[a]);
    out.push(h as Heading);
  }
  return out;
}

export type Presentation = "all" | "sequential";

export interface FlechasParams {
  /** null = orientación inicial aleatoria; número = fija (nivel 1: ARRIBA). */
  fixedInitial: Heading | null;
  allowed: readonly Arrow[];
  minLen: number;
  maxLen: number;
  presentation: Presentation;
  /** Secuencial: tiempo que se ve cada flecha y pausa en blanco antes de la siguiente (s). */
  showSec: number;
  gapSec: number;
  /** Secuencial: tiempo que se ve el avión con su orientación inicial antes de las flechas (s). */
  introSec: number;
  /** Secuencial: el avión se oculta tras la orientación inicial (carga de memoria). */
  hideAircraft: boolean;
  /** Ventana de respuesta (s); null = sin límite por reactivo. */
  answerSec: number | null;
  /** Máximo de ↓ por secuencia. */
  maxDown: number;
}

const UPR: readonly Arrow[] = ["up", "right", "left"];
const ALL: readonly Arrow[] = ARROWS;

/**
 * Tabla por nivel (1-5 + reto final). Nivel 4: secuencial ≈1 s por flecha
 * (0.8 s visible + 0.2 s en blanco) con el avión atenuado como referencia;
 * nivel 5: ≈0.75 s y tiempo de respuesta limitado, avión oculto; reto final:
 * hasta 9 flechas, ≈0.6 s y menos tiempo para responder.
 */
export const FLECHAS_LEVELS: readonly [
  FlechasParams,
  FlechasParams,
  FlechasParams,
  FlechasParams,
  FlechasParams,
  FlechasParams,
] = [
  {
    fixedInitial: 0,
    allowed: UPR,
    minLen: 2,
    maxLen: 3,
    presentation: "all",
    showSec: 0,
    gapSec: 0,
    introSec: 0,
    hideAircraft: false,
    answerSec: null,
    maxDown: 0,
  },
  {
    fixedInitial: null,
    allowed: UPR,
    minLen: 3,
    maxLen: 4,
    presentation: "all",
    showSec: 0,
    gapSec: 0,
    introSec: 0,
    hideAircraft: false,
    answerSec: null,
    maxDown: 0,
  },
  {
    fixedInitial: null,
    allowed: ALL,
    minLen: 4,
    maxLen: 5,
    presentation: "all",
    showSec: 0,
    gapSec: 0,
    introSec: 0,
    hideAircraft: false,
    answerSec: null,
    maxDown: 2,
  },
  {
    fixedInitial: null,
    allowed: ALL,
    minLen: 5,
    maxLen: 6,
    presentation: "sequential",
    showSec: 0.8,
    gapSec: 0.2,
    introSec: 1.6,
    hideAircraft: false,
    answerSec: null,
    maxDown: 2,
  },
  {
    fixedInitial: null,
    allowed: ALL,
    minLen: 6,
    maxLen: 8,
    presentation: "sequential",
    showSec: 0.6,
    gapSec: 0.15,
    introSec: 1.3,
    hideAircraft: true,
    answerSec: 5,
    maxDown: 3,
  },
  {
    fixedInitial: null,
    allowed: ALL,
    minLen: 7,
    maxLen: 9,
    presentation: "sequential",
    showSec: 0.48,
    gapSec: 0.12,
    introSec: 1.1,
    hideAircraft: true,
    answerSec: 4,
    maxDown: 3,
  },
];

export function flechasParams(level: number): FlechasParams {
  return byLevel(FLECHAS_LEVELS, level);
}

export interface FlechasItem {
  index: number;
  level: AonLevel;
  initial: Heading;
  arrows: Arrow[];
  answer: Heading;
}

export function flechasLevelLabel(level: number): string {
  return level >= 6 ? "Reto final" : `Nivel ${level}`;
}

/** Giros efectivos (todo lo que no es ↑). */
export function turnCount(arrows: readonly Arrow[]): number {
  return arrows.filter((a) => a !== "up").length;
}

/** Pares adyacentes que se anulan (→← , ←→ , ↓↓). */
export function cancelPairs(arrows: readonly Arrow[]): number {
  let n = 0;
  for (let i = 1; i < arrows.length; i++) {
    const a = arrows[i - 1];
    const b = arrows[i];
    if (
      (a === "right" && b === "left") ||
      (a === "left" && b === "right") ||
      (a === "down" && b === "down")
    )
      n++;
  }
  return n;
}

function maxRunLength<T>(xs: readonly T[]): number {
  let best = 0;
  let run = 0;
  for (let i = 0; i < xs.length; i++) {
    run = i > 0 && xs[i] === xs[i - 1] ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

/**
 * Reglas anti-trivialidad de una secuencia (las comprueban también los tests):
 *  - sólo flechas permitidas por el nivel y longitud dentro del rango;
 *  - al menos max(2, ⌈len/2⌉) giros efectivos (nunca «todo ↑»);
 *  - sin más de 2 flechas idénticas seguidas;
 *  - como mucho un par adyacente que se anula (→←, ←→, ↓↓);
 *  - ↓ dentro del máximo del nivel.
 */
export function isAcceptableSequence(p: FlechasParams, arrows: readonly Arrow[]): boolean {
  const len = arrows.length;
  if (len < p.minLen || len > p.maxLen) return false;
  if (!arrows.every((a) => p.allowed.includes(a))) return false;
  if (turnCount(arrows) < Math.max(2, Math.ceil(len / 2))) return false;
  if (maxRunLength(arrows) > 2) return false;
  if (cancelPairs(arrows) > 1) return false;
  if (arrows.filter((a) => a === "down").length > p.maxDown) return false;
  return true;
}

function sameItem(
  a: { initial: Heading; arrows: readonly Arrow[] },
  b: { initial: Heading; arrows: readonly Arrow[] },
) {
  return (
    a.initial === b.initial &&
    a.arrows.length === b.arrows.length &&
    a.arrows.every((x, i) => x === b.arrows[i])
  );
}

/**
 * Genera un reactivo del nivel indicado. Además de `isAcceptableSequence`:
 * en niveles con ↓, ≈65 % de las secuencias incluyen al menos una media
 * vuelta (para poder comparar con/sin ↓ en el reporte); la respuesta sólo
 * coincide con la orientación inicial ≈1 de cada 4 veces; no se repite la
 * secuencia anterior ni la misma respuesta tres veces seguidas.
 */
export function generateFlechasItem(
  rng: Rng,
  index: number,
  level: AonLevel,
  history: readonly FlechasItem[] = [],
): FlechasItem {
  const p = flechasParams(level);
  const prev = history[history.length - 1];
  const prev2 = history[history.length - 2];
  const wantDown = p.maxDown > 0 && rng() < 0.65;
  let fallback: FlechasItem | null = null;
  for (let attempt = 0; attempt < 400; attempt++) {
    const initial: Heading = p.fixedInitial ?? pick(rng, HEADINGS);
    const len = randInt(rng, p.minLen, p.maxLen);
    const arrows: Arrow[] = [];
    for (let i = 0; i < len; i++) arrows.push(pick(rng, p.allowed));
    if (!isAcceptableSequence(p, arrows)) continue;
    const answer = finalHeading(initial, arrows);
    const item: FlechasItem = { index, level, initial, arrows, answer };
    fallback ??= item;
    const hasDown = arrows.includes("down");
    if (p.maxDown > 0 && hasDown !== wantDown && attempt < 200) continue;
    if (prev && sameItem(prev, item)) continue;
    if (answer === initial && rng() < 0.7) continue;
    if (prev && prev2 && prev.answer === answer && prev2.answer === answer) continue;
    return item;
  }
  // Prácticamente inalcanzable; aun así la secuencia de respaldo cumple las reglas base.
  return fallback ?? { index, level, initial: 0, arrows: ["right", "right"], answer: 180 };
}

export function flechasItemLevel(
  mode: AonRunMode,
  level: number,
  i: number,
  total: number,
): AonLevel {
  if (mode === "exam") return examLevelForItem(i, total);
  return Math.max(1, Math.min(5, Math.round(level) || 1)) as AonLevel;
}

/** Sesión completa determinista por seed. */
export function flechasSession(
  seed: number,
  mode: AonRunMode,
  level: number,
  items: number,
): FlechasItem[] {
  const rng = mulberry32(deriveSeed(seed, 0xf1ec));
  const out: FlechasItem[] = [];
  for (let i = 0; i < items; i++) {
    out.push(generateFlechasItem(rng, i, flechasItemLevel(mode, level, i, items), out));
  }
  return out;
}

/** Grupo «Longitud» del reporte. */
export function lengthBucket(len: number): string {
  if (len <= 3) return "2-3 flechas";
  if (len <= 5) return "4-5 flechas";
  return "6+ flechas";
}

/** Grupo «Giros» (cantidad de giros efectivos, sin contar ↑). */
export function turnsBucket(turns: number): string {
  if (turns <= 2) return "1-2 giros";
  if (turns <= 4) return "3-4 giros";
  return "5+ giros";
}

/* ── Ejemplos de la especificación (tutorial y validación) ── */

/**
 * Ejemplos literales de la spec 5.5. Se usan en el tutorial (todas las
 * flechas visibles, sin límite de tiempo) y en tests/aon-flechas.cjs.
 */
export const FLECHAS_SPEC_EXAMPLES: { initial: Heading; arrows: Arrow[]; answer: Heading }[] = [
  { initial: 0, arrows: ["right", "right"], answer: 180 },
  { initial: 180, arrows: ["left", "up", "right"], answer: 180 },
  { initial: 270, arrows: ["right", "down", "left"], answer: 90 },
  { initial: 90, arrows: ["left", "left", "down", "right", "left"], answer: 90 },
];

export const FLECHAS_TUTORIAL: FlechasItem[] = FLECHAS_SPEC_EXAMPLES.map((e, i) => ({
  index: i,
  level: 1,
  initial: e.initial,
  arrows: e.arrows,
  answer: e.answer,
}));

/** Parámetros de presentación del tutorial: visible, lento y sin límite. */
export const FLECHAS_TUTORIAL_PARAMS: FlechasParams = {
  ...FLECHAS_LEVELS[0],
  fixedInitial: null,
  allowed: ALL,
  minLen: 2,
  maxLen: 5,
  maxDown: 1,
};
