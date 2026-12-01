/**
 * AON · Dirección con flechas (spec 5.5 «Orientación direccional»).
 *
 * UN SOLO VIAJE CONTINUO por sesión (memoria de trabajo):
 *  - Paso 0: se muestra el avión visto desde arriba con su orientación
 *    (ARRIBA 0°, DERECHA 90°, ABAJO 180°, IZQUIERDA 270°) y se pregunta hacia
 *    dónde mira.
 *  - Pasos 1…N: el avión ya no vuelve a mostrarse. Cada paso enseña UNA sola
 *    flecha, que es un GIRO RELATIVO a la orientación actual, y se pregunta la
 *    nueva orientación:
 *      ↑ 0° (mantener) · → +90° · ← −90° · ↓ +180° (media vuelta).
 *    El usuario debe mantener la orientación en mente y sumarle cada giro.
 *
 * La orientación real SIEMPRE avanza con la flecha, responda lo que responda
 * el usuario; cada paso se califica contra esa orientación real.
 */
import { deriveSeed, mulberry32, pick, type Rng } from "@/modules/compass/rng";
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

/** Aplica una flecha (giro relativo) a una orientación. */
export function applyArrow(h: Heading, a: Arrow): Heading {
  return toHeading(h + ARROW_TURN[a]);
}

/** Orientación final: (inicial + suma de giros) mod 360. */
export function finalHeading(initial: Heading, arrows: readonly Arrow[]): Heading {
  const sum = arrows.reduce((acc, a) => acc + ARROW_TURN[a], 0);
  return toHeading(initial + sum);
}

/** Orientación tras cada flecha (paso a paso). */
export function stepHeadings(initial: Heading, arrows: readonly Arrow[]): Heading[] {
  const out: Heading[] = [];
  let h: Heading = initial;
  for (const a of arrows) {
    h = applyArrow(h, a);
    out.push(h);
  }
  return out;
}

export interface FlechasParams {
  /** Flechas que pueden aparecer en este nivel. */
  allowed: readonly Arrow[];
  /**
   * Tiempo que la flecha permanece visible (s). null = visible hasta responder.
   * Con valor, la flecha se apaga y el usuario responde de memoria.
   */
  arrowSec: number | null;
  /** Ventana de respuesta desde que aparece la flecha (s); null = sin límite (tutorial). */
  answerSec: number | null;
}

const LR: readonly Arrow[] = ["right", "left"];
const LRU: readonly Arrow[] = ["right", "left", "up"];
const ALL: readonly Arrow[] = ARROWS;

/**
 * Tabla por nivel (1-5 + reto final). Nivel 1: sólo giros ← →, la flecha se
 * queda a la vista y hay tiempo de sobra. Nivel 2 añade ↑ (mantener) y nivel
 * 3 la media vuelta ↓. Desde el nivel 3 la flecha se apaga antes de responder
 * y, nivel a nivel, se ve menos tiempo y la ventana se acorta.
 */
export const FLECHAS_LEVELS: readonly [
  FlechasParams,
  FlechasParams,
  FlechasParams,
  FlechasParams,
  FlechasParams,
  FlechasParams,
] = [
  { allowed: LR, arrowSec: null, answerSec: 7 },
  { allowed: LRU, arrowSec: null, answerSec: 6 },
  { allowed: ALL, arrowSec: 1.5, answerSec: 5 },
  { allowed: ALL, arrowSec: 1, answerSec: 4.5 },
  { allowed: ALL, arrowSec: 0.75, answerSec: 4 },
  { allowed: ALL, arrowSec: 0.55, answerSec: 3.5 },
];

/** Pausa en blanco entre pasos (s): dos flechas iguales seguidas se perciben como dos. */
export const FLECHAS_GAP_SEC = 0.3;

export function flechasParams(level: number): FlechasParams {
  return byLevel(FLECHAS_LEVELS, level);
}

export function flechasLevelLabel(level: number): string {
  return level >= 6 ? "Reto final" : `Nivel ${level}`;
}

/** Un paso del viaje. El paso 0 no tiene flecha: se ve el avión. */
export interface FlechasStep {
  index: number;
  level: AonLevel;
  /** null en el paso 0 (orientación inicial visible). */
  arrow: Arrow | null;
  /** Orientación real DESPUÉS de este paso (la respuesta correcta). */
  heading: Heading;
}

export interface FlechasTrip {
  initial: Heading;
  steps: FlechasStep[];
}

/** Peso relativo de cada flecha al sortear (los giros dominan; ↑ y ↓ salpican). */
const ARROW_WEIGHT: Record<Arrow, number> = { right: 1, left: 1, up: 0.35, down: 0.55 };

/**
 * Reglas anti-trivialidad de la flecha siguiente dada la anterior (las
 * comprueban también los tests):
 *  - sólo flechas permitidas por el nivel;
 *  - nunca tres flechas idénticas seguidas;
 *  - nunca ↑↑ (la orientación no se queda igual tres pasos) ni ↓↓ (vuelta completa).
 */
export function isAcceptableNext(p: FlechasParams, prev: readonly Arrow[], next: Arrow): boolean {
  if (!p.allowed.includes(next)) return false;
  const a = prev[prev.length - 1];
  const b = prev[prev.length - 2];
  if (a === next && b === next) return false;
  if (next === a && (next === "up" || next === "down")) return false;
  return true;
}

/** Sortea la flecha siguiente (ponderada) respetando `isAcceptableNext`. */
export function generateArrow(rng: Rng, p: FlechasParams, prev: readonly Arrow[]): Arrow {
  const options = p.allowed.filter((a) => isAcceptableNext(p, prev, a));
  const pool = options.length ? options : p.allowed;
  const total = pool.reduce((s, a) => s + ARROW_WEIGHT[a], 0);
  let x = rng() * total;
  for (const a of pool) {
    x -= ARROW_WEIGHT[a];
    if (x < 0) return a;
  }
  return pool[pool.length - 1];
}

/** Nivel del paso `i`: fijo en Practice; progresión predeterminada en Exam. */
export function flechasStepLevel(
  mode: AonRunMode,
  level: number,
  i: number,
  total: number,
): AonLevel {
  if (mode === "exam") return examLevelForItem(i, total);
  return Math.max(1, Math.min(5, Math.round(level) || 1)) as AonLevel;
}

/**
 * Viaje completo determinista por seed: orientación inicial al azar y
 * `steps - 1` flechas. En Examen los niveles avanzan a lo largo del MISMO
 * viaje (no se reinicia la orientación ni se vuelve a mostrar el avión).
 */
export function flechasTrip(
  seed: number,
  mode: AonRunMode,
  level: number,
  steps: number,
): FlechasTrip {
  const rng = mulberry32(deriveSeed(seed, 0xf1ec));
  const n = Math.max(1, Math.round(steps));
  const initial = pick(rng, HEADINGS);
  const out: FlechasStep[] = [
    { index: 0, level: flechasStepLevel(mode, level, 0, n), arrow: null, heading: initial },
  ];
  const arrows: Arrow[] = [];
  let h = initial;
  for (let i = 1; i < n; i++) {
    const lv = flechasStepLevel(mode, level, i, n);
    const a = generateArrow(rng, flechasParams(lv), arrows);
    arrows.push(a);
    h = applyArrow(h, a);
    out.push({ index: i, level: lv, arrow: a, heading: h });
  }
  return { initial, steps: out };
}

/**
 * Califica las respuestas de un viaje: cada paso se compara con la
 * orientación REAL de ese paso, sin importar las respuestas anteriores (un
 * error no arrastra la referencia). null = sin respuesta (omisión).
 */
export function gradeTrip(
  trip: FlechasTrip,
  answers: readonly (Heading | null)[],
): { ok: boolean[]; correct: number; incorrect: number; omitted: number } {
  const ok = trip.steps.map((s, i) => answers[i] !== undefined && answers[i] === s.heading);
  const answered = trip.steps.filter((_, i) => answers[i] !== undefined && answers[i] !== null);
  const correct = ok.filter(Boolean).length;
  const incorrect = answered.length - correct;
  return { ok, correct, incorrect, omitted: trip.steps.length - correct - incorrect };
}

/** Racha más larga de aciertos consecutivos. */
export function longestStreak(ok: readonly boolean[]): number {
  let best = 0;
  let run = 0;
  for (const x of ok) {
    run = x ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

/** Fila del desglose «Instrucción» de un paso. */
export function stepKindLabel(arrow: Arrow | null): string {
  if (arrow === null) return "Orientación inicial (avión visible)";
  return `${ARROW_GLYPH[arrow]} ${ARROW_NAME[arrow]}`;
}

/* ── Ejemplos de la especificación (tutorial y validación) ── */

/** Ejemplos literales de la spec 5.5 (validados en tests/aon-flechas.cjs). */
export const FLECHAS_SPEC_EXAMPLES: { initial: Heading; arrows: Arrow[]; answer: Heading }[] = [
  { initial: 0, arrows: ["right", "right"], answer: 180 },
  { initial: 180, arrows: ["left", "up", "right"], answer: 180 },
  { initial: 270, arrows: ["right", "down", "left"], answer: 90 },
  { initial: 90, arrows: ["left", "left", "down", "right", "left"], answer: 90 },
];

/**
 * Viaje del tutorial: el último ejemplo de la spec (inicio DERECHA y
 * ← ← ↓ → ←), con las cuatro flechas. Paso a paso: DERECHA → ARRIBA →
 * IZQUIERDA → DERECHA → ABAJO → DERECHA.
 */
const TUTORIAL_EXAMPLE = FLECHAS_SPEC_EXAMPLES[3];
export const FLECHAS_TUTORIAL: FlechasTrip = {
  initial: TUTORIAL_EXAMPLE.initial,
  steps: [
    { index: 0, level: 1, arrow: null, heading: TUTORIAL_EXAMPLE.initial },
    ...TUTORIAL_EXAMPLE.arrows.map((a, i) => ({
      index: i + 1,
      level: 1 as AonLevel,
      arrow: a,
      heading: stepHeadings(TUTORIAL_EXAMPLE.initial, TUTORIAL_EXAMPLE.arrows)[i],
    })),
  ],
};

/** Parámetros del tutorial: flecha visible y sin límite de tiempo. */
export const FLECHAS_TUTORIAL_PARAMS: FlechasParams = {
  allowed: ALL,
  arrowSec: null,
  answerSec: null,
};
