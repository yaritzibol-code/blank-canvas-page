/**
 * AON · Memoria y simetría (lógica tipo «Grid Challenge").
 *
 * Cada ronda:
 *  1. Memorización: puntos que se iluminan uno a uno en una cuadrícula n × n
 *     (posición, cantidad y ORDEN).
 *  2. Retos intermedios SÍ/NO: simetría (espejo), figuras rotadas y
 *     razonamiento gráfico (operaciones entre conjuntos de celdas).
 *  3. Recuperación: marcar las celdas en el orden original.
 *
 * Las celdas se codifican como índice `fila * n + columna` (0-based). Los
 * patrones son listas de índices ordenadas y sin repetidos.
 *
 * Módulo puro: sin React ni DOM, apto para pruebas en Node.
 */
import { deriveSeed, mulberry32, pick, randInt, shuffle, type Rng } from "@/modules/compass/rng";
import { byLevel, examLevelForItem } from "./levels";
import { fmtSec, mean, pct, tallyRow } from "./report";
import type { AonBreakdownRow, AonLevel, AonOutcome, AonRunMode } from "./types";

export type ChallengeKind = "simetria" | "rotacion" | "razonamiento";
export type RotationAngle = 90 | 180 | 270;
export type ReasoningOp = "union" | "resta" | "interseccion" | "xor";

export const CHALLENGE_LABEL: Record<ChallengeKind, string> = {
  simetria: "Simetría",
  rotacion: "Figuras rotadas",
  razonamiento: "Razonamiento gráfico",
};

export const OP_INFO: Record<ReasoningOp, { symbol: string; name: string; rule: string }> = {
  union: { symbol: "+", name: "Superponer", rule: "todas las celdas de A y de B" },
  resta: { symbol: "−", name: "Restar", rule: "las celdas de A que no están en B" },
  interseccion: {
    symbol: "∩",
    name: "Coincidencias",
    rule: "sólo las celdas que están en A y en B",
  },
  xor: { symbol: "⊕", name: "Diferencias", rule: "las celdas que están sólo en A o sólo en B" },
};

export interface SymmetryChallenge {
  kind: "simetria";
  n: number;
  left: number[];
  right: number[];
  isMatch: boolean;
  /** espejo = reflejo correcto; copia = sin reflejar; vertical = reflejo arriba-abajo; alterado = una celda movida. */
  variant: "espejo" | "copia" | "vertical" | "alterado";
}

export interface RotationChallenge {
  kind: "rotacion";
  n: number;
  left: number[];
  right: number[];
  isMatch: boolean;
  angle: RotationAngle;
  /** rotado = misma figura girada; espejo = imagen especular girada; alterado = una celda movida. */
  variant: "rotado" | "espejo" | "alterado";
}

export interface ReasoningChallenge {
  kind: "razonamiento";
  n: number;
  a: number[];
  b: number[];
  op: ReasoningOp;
  shown: number[];
  isMatch: boolean;
}

export type MemChallenge = SymmetryChallenge | RotationChallenge | ReasoningChallenge;

export interface MemRound {
  level: AonLevel;
  /** Lado de la cuadrícula de memoria. */
  n: number;
  /** Celdas en orden de aparición (distintas). */
  sequence: number[];
  exposureMs: number;
  gapMs: number;
  challenges: MemChallenge[];
  /** Tiempo límite de recuperación (s) o null. */
  recallSec: number | null;
}

export interface RecallScore {
  /** Puntos recordados en cualquier posición de la secuencia. */
  locationHits: number;
  /** Puntos marcados en su posición exacta de la secuencia. */
  orderHits: number;
  /** Celdas marcadas que no eran puntos. */
  wrongPicks: number;
  /** Puntos no recordados. */
  missed: number;
  /** Ubicados pero en otro orden (errores de secuencia). */
  sequenceErrors: number;
}

export interface MemChallengeRecord {
  kind: ChallengeKind;
  ok: boolean;
  timeSec: number;
}

export interface MemRoundRecord {
  challenges: MemChallengeRecord[];
  recall: RecallScore | null;
  memorizeSec: number;
  recallTimeSec: number | null;
}

// ── Transformaciones de celdas ───────────────────────────────────────────

const rc = (cell: number, n: number): [number, number] => [Math.floor(cell / n), cell % n];
const at = (r: number, c: number, n: number) => r * n + c;
export const norm = (cells: Iterable<number>): number[] =>
  Array.from(new Set(cells)).sort((x, y) => x - y);
export const sameCells = (a: readonly number[], b: readonly number[]): boolean =>
  norm(a).join(",") === norm(b).join(",");

/** Espejo izquierda-derecha (eje vertical). */
export function mirrorH(cells: readonly number[], n: number): number[] {
  return norm(
    cells.map((x) => {
      const [r, c] = rc(x, n);
      return at(r, n - 1 - c, n);
    }),
  );
}

/** Espejo arriba-abajo (eje horizontal). */
export function mirrorV(cells: readonly number[], n: number): number[] {
  return norm(
    cells.map((x) => {
      const [r, c] = rc(x, n);
      return at(n - 1 - r, c, n);
    }),
  );
}

/** Giro horario alrededor del centro de la cuadrícula. */
export function rotateCells(cells: readonly number[], n: number, angle: RotationAngle): number[] {
  let out = norm(cells);
  for (let k = 0; k < angle / 90; k++) {
    out = norm(
      out.map((x) => {
        const [r, c] = rc(x, n);
        return at(c, n - 1 - r, n);
      }),
    );
  }
  return out;
}

/** Forma normalizada (trasladada al origen) para comparar figuras sin importar su posición. */
function shapeKey(cells: readonly number[], n: number): string {
  const pts = cells.map((x) => rc(x, n));
  const r0 = Math.min(...pts.map((p) => p[0]));
  const c0 = Math.min(...pts.map((p) => p[1]));
  return pts
    .map(([r, c]) => `${r - r0}:${c - c0}`)
    .sort()
    .join(",");
}

/** ¿`b` es `a` girada 90°, 180° o 270° (como forma, sin importar traslación)? */
export function isRotationOf(a: readonly number[], b: readonly number[], n: number): boolean {
  const kb = shapeKey(b, n);
  return ([90, 180, 270] as const).some((ang) => shapeKey(rotateCells(a, n, ang), n) === kb);
}

/** Igual a sí misma tras algún giro (90/180/270): no sirve para retos de rotación. */
function hasRotationalSymmetry(cells: readonly number[], n: number): boolean {
  const k = shapeKey(cells, n);
  return ([90, 180, 270] as const).some((ang) => shapeKey(rotateCells(cells, n, ang), n) === k);
}

export function applyOp(op: ReasoningOp, a: readonly number[], b: readonly number[]): number[] {
  const A = new Set(a);
  const B = new Set(b);
  if (op === "union") return norm([...A, ...B]);
  if (op === "resta") return norm([...A].filter((x) => !B.has(x)));
  if (op === "interseccion") return norm([...A].filter((x) => B.has(x)));
  return norm([...[...A].filter((x) => !B.has(x)), ...[...B].filter((x) => !A.has(x))]);
}

function neighbors4(cell: number, n: number): number[] {
  const [r, c] = rc(cell, n);
  const out: number[] = [];
  if (r > 0) out.push(at(r - 1, c, n));
  if (r < n - 1) out.push(at(r + 1, c, n));
  if (c > 0) out.push(at(r, c - 1, n));
  if (c < n - 1) out.push(at(r, c + 1, n));
  return out;
}

function isConnected(cells: readonly number[], n: number): boolean {
  if (cells.length === 0) return true;
  const set = new Set(cells);
  const seen = new Set([cells[0]]);
  const stack = [cells[0]];
  while (stack.length) {
    const x = stack.pop() as number;
    for (const y of neighbors4(x, n)) {
      if (set.has(y) && !seen.has(y)) {
        seen.add(y);
        stack.push(y);
      }
    }
  }
  return seen.size === set.size;
}

function randomCells(rng: Rng, n: number, k: number): number[] {
  return norm(
    shuffle(
      rng,
      Array.from({ length: n * n }, (_, i) => i),
    ).slice(0, k),
  );
}

/** Poliominó conectado de `size` celdas por crecimiento aleatorio. */
function randomPolyomino(rng: Rng, n: number, size: number): number[] {
  const cells = new Set([randInt(rng, 0, n * n - 1)]);
  while (cells.size < size) {
    const frontier = norm([...cells].flatMap((x) => neighbors4(x, n)).filter((y) => !cells.has(y)));
    if (!frontier.length) break;
    cells.add(pick(rng, frontier));
  }
  return norm(cells);
}

/** Mueve una celda del patrón a una celda vacía (adyacente si `near`). */
function moveOneCell(rng: Rng, cells: readonly number[], n: number, near: boolean): number[] {
  const set = new Set(cells);
  for (let tries = 0; tries < 60; tries++) {
    const from = pick(rng, cells);
    const empties = near
      ? neighbors4(from, n).filter((y) => !set.has(y))
      : Array.from({ length: n * n }, (_, i) => i).filter((y) => !set.has(y));
    if (!empties.length) continue;
    const to = pick(rng, empties);
    return norm([...cells.filter((x) => x !== from), to]);
  }
  return norm(cells);
}

/** Cambia la pertenencia de una celda (agrega o quita). */
function toggleCell(cells: readonly number[], cell: number): number[] {
  return cells.includes(cell) ? norm(cells.filter((x) => x !== cell)) : norm([...cells, cell]);
}

// ── Parámetros por nivel (1-5 + reto final) ──────────────────────────────

type Six<T> = readonly [T, T, T, T, T, T];
type Range = readonly [number, number];

export const MEM_LEVEL_PARAMS: {
  gridSize: Six<number>;
  dots: Six<Range>;
  exposureMs: Six<number>;
  gapMs: Six<number>;
  recallSec: Six<number | null>;
  challenges: Six<number>;
  kinds: Six<readonly ChallengeKind[]>;
  symCells: Six<Range>;
  rotSize: Six<number>;
  opCells: Six<Range>;
  ops: Six<readonly ReasoningOp[]>;
} = {
  gridSize: [4, 4, 4, 5, 5, 5],
  dots: [
    [3, 3],
    [3, 4],
    [4, 4],
    [4, 5],
    [5, 6],
    [6, 7],
  ],
  exposureMs: [1300, 1150, 1000, 900, 800, 650],
  gapMs: [350, 320, 280, 250, 220, 200],
  /** Recuperación con límite desde el nivel 3. */
  recallSec: [null, null, 30, 25, 20, 15],
  challenges: [2, 2, 2, 3, 3, 3],
  kinds: [
    ["simetria"],
    ["simetria", "rotacion"],
    ["simetria", "rotacion", "razonamiento"],
    ["simetria", "rotacion", "razonamiento"],
    ["simetria", "rotacion", "razonamiento"],
    ["simetria", "rotacion", "razonamiento"],
  ],
  /** Celdas de los patrones de simetría. */
  symCells: [
    [3, 4],
    [4, 5],
    [4, 6],
    [5, 7],
    [6, 8],
    [7, 9],
  ],
  /** Tamaño de las figuras rotadas. */
  rotSize: [4, 4, 5, 5, 6, 7],
  /** Celdas de A y B en razonamiento gráfico. */
  opCells: [
    [3, 4],
    [3, 4],
    [3, 5],
    [4, 6],
    [5, 7],
    [6, 8],
  ],
  ops: [
    ["union"],
    ["union"],
    ["union", "resta"],
    ["union", "resta", "interseccion"],
    ["union", "resta", "interseccion", "xor"],
    ["union", "resta", "interseccion", "xor"],
  ],
};

const P = MEM_LEVEL_PARAMS;
const challengeGrid = (level: AonLevel) => (level >= 4 ? 5 : 4);

// ── Generadores de retos ─────────────────────────────────────────────────

export function genSymmetry(rng: Rng, level: AonLevel, forceMatch?: boolean): SymmetryChallenge {
  const n = challengeGrid(level);
  const [lo, hi] = byLevel(P.symCells, level);
  let left = randomCells(rng, n, randInt(rng, lo, hi));
  // Asimétrico (respecto a ambos ejes y a 180°) para que «copia» y «vertical» sean un NO claro.
  for (let i = 0; i < 200; i++) {
    const m = mirrorH(left, n);
    if (
      !sameCells(m, left) &&
      !sameCells(mirrorV(left, n), m) &&
      !sameCells(mirrorV(left, n), left)
    )
      break;
    left = randomCells(rng, n, randInt(rng, lo, hi));
  }
  const mirror = mirrorH(left, n);
  const isMatch = forceMatch ?? rng() < 0.5;
  if (isMatch)
    return { kind: "simetria", n, left, right: mirror, isMatch: true, variant: "espejo" };
  const variants: SymmetryChallenge["variant"][] =
    level <= 1
      ? ["copia", "vertical"]
      : level <= 3
        ? ["copia", "vertical", "alterado"]
        : ["alterado", "alterado", "vertical"];
  const variant = pick(rng, variants);
  let right =
    variant === "copia"
      ? norm(left)
      : variant === "vertical"
        ? mirrorV(left, n)
        : moveOneCell(rng, mirror, n, level >= 4);
  if (sameCells(right, mirror)) right = moveOneCell(rng, mirror, n, false);
  return { kind: "simetria", n, left, right, isMatch: sameCells(right, mirror), variant };
}

export function genRotation(rng: Rng, level: AonLevel, forceMatch?: boolean): RotationChallenge {
  const n = challengeGrid(level);
  const size = byLevel(P.rotSize, level);
  let fig = randomPolyomino(rng, n, size);
  for (let i = 0; i < 300; i++) {
    const chiral =
      !isRotationOf(fig, mirrorH(fig, n), n) && shapeKey(mirrorH(fig, n), n) !== shapeKey(fig, n);
    if (fig.length === size && chiral && !hasRotationalSymmetry(fig, n)) break;
    fig = randomPolyomino(rng, n, size);
  }
  const angles: RotationAngle[] = level <= 2 ? [180, 90] : [90, 180, 270];
  const angle = pick(rng, angles);
  const isMatch = forceMatch ?? rng() < 0.5;
  const rotated = rotateCells(fig, n, angle);
  if (isMatch) {
    return {
      kind: "rotacion",
      n,
      left: fig,
      right: rotated,
      isMatch: true,
      angle,
      variant: "rotado",
    };
  }
  let variant: RotationChallenge["variant"] = level >= 4 && rng() < 0.5 ? "alterado" : "espejo";
  let right = rotateCells(mirrorH(fig, n), n, angle);
  if (variant === "alterado") {
    let found: number[] | null = null;
    for (let i = 0; i < 60 && !found; i++) {
      const cand = moveOneCell(rng, rotated, n, true);
      if (
        isConnected(cand, n) &&
        !isRotationOf(fig, cand, n) &&
        shapeKey(cand, n) !== shapeKey(fig, n)
      )
        found = cand;
    }
    if (found) right = found;
    else variant = "espejo";
  }
  const match = isRotationOf(fig, right, n) || shapeKey(fig, n) === shapeKey(right, n);
  return { kind: "rotacion", n, left: fig, right, isMatch: match, angle, variant };
}

export function genReasoning(rng: Rng, level: AonLevel, forceMatch?: boolean): ReasoningChallenge {
  const n = level >= 5 ? 5 : 4;
  const [lo, hi] = byLevel(P.opCells, level);
  const op = pick(rng, byLevel(P.ops, level));
  let a = randomCells(rng, n, randInt(rng, lo, hi));
  let b = randomCells(rng, n, randInt(rng, lo, hi));
  for (let i = 0; i < 200; i++) {
    const common = a.filter((x) => b.includes(x)).length;
    const res = applyOp(op, a, b);
    // Al menos una coincidencia (excepto en «superponer», donde puede no haberla) y resultado no vacío.
    if (res.length > 0 && (op === "union" ? common <= 1 : common >= 1) && !sameCells(a, b)) break;
    a = randomCells(rng, n, randInt(rng, lo, hi));
    b = randomCells(rng, n, randInt(rng, lo, hi));
  }
  const truth = applyOp(op, a, b);
  const isMatch = forceMatch ?? rng() < 0.5;
  if (isMatch) return { kind: "razonamiento", n, a, b, op, shown: truth, isMatch: true };
  // Error plausible: una celda de A o B cuya pertenencia al resultado se invierte.
  const plausible = norm([...a, ...b]);
  const cell = pick(rng, plausible);
  let shown = toggleCell(truth, cell);
  if (shown.length === 0)
    shown = toggleCell(
      truth,
      pick(
        rng,
        plausible.filter((x) => x !== cell),
      ),
    );
  return { kind: "razonamiento", n, a, b, op, shown, isMatch: sameCells(shown, truth) };
}

function genChallenge(rng: Rng, kind: ChallengeKind, level: AonLevel): MemChallenge {
  if (kind === "simetria") return genSymmetry(rng, level);
  if (kind === "rotacion") return genRotation(rng, level);
  return genReasoning(rng, level);
}

/** Verdad de un reto recalculada desde sus datos (independiente del flag). */
export function challengeTruth(ch: MemChallenge): boolean {
  if (ch.kind === "simetria") return sameCells(ch.right, mirrorH(ch.left, ch.n));
  if (ch.kind === "rotacion") return isRotationOf(ch.left, ch.right, ch.n);
  return sameCells(ch.shown, applyOp(ch.op, ch.a, ch.b));
}

// ── Rondas ───────────────────────────────────────────────────────────────

function chebyshev(a: number, b: number, n: number): number {
  const [ra, ca] = rc(a, n);
  const [rb, cb] = rc(b, n);
  return Math.max(Math.abs(ra - rb), Math.abs(ca - cb));
}

function genSequence(rng: Rng, n: number, count: number, level: AonLevel): number[] {
  const all = Array.from({ length: n * n }, (_, i) => i);
  for (let tries = 0; tries < 400; tries++) {
    const seq = shuffle(rng, all).slice(0, count);
    // Niveles 1-2: posiciones sencillas (ningún par de puntos adyacente).
    if (level <= 2 && seq.some((a, i) => seq.some((b, j) => i < j && chebyshev(a, b, n) < 2)))
      continue;
    // Nivel 4+: posiciones menos intuitivas (nunca en orden de lectura).
    if (level >= 4 && seq.every((x, i) => i === 0 || x > seq[i - 1])) continue;
    return seq;
  }
  return shuffle(rng, all).slice(0, count);
}

export function buildMemRound(rng: Rng, level: AonLevel): MemRound {
  const n = byLevel(P.gridSize, level);
  const [lo, hi] = byLevel(P.dots, level);
  const sequence = genSequence(rng, n, randInt(rng, lo, hi), level);
  const count = byLevel(P.challenges, level);
  const kinds = byLevel(P.kinds, level);
  // Variedad: recorre los tipos disponibles en orden aleatorio.
  const order = shuffle(rng, kinds);
  const challenges = Array.from({ length: count }, (_, i) =>
    genChallenge(rng, order[i % order.length], level),
  );
  return {
    level,
    n,
    sequence,
    exposureMs: byLevel(P.exposureMs, level),
    gapMs: byLevel(P.gapMs, level),
    challenges,
    recallSec: byLevel(P.recallSec, level),
  };
}

/** Rondas de una sesión: Práctica en el nivel elegido; Examen 1→5 + reto final. */
export function buildMemSession(
  seed: number,
  mode: AonRunMode,
  level: number,
  rounds: number,
): MemRound[] {
  if (mode === "tutorial") return MEM_TUTORIAL_ROUNDS.slice(0, Math.max(1, rounds));
  const rng = mulberry32(deriveSeed(seed, 0x3e30));
  const practiceLevel = Math.max(1, Math.min(5, Math.round(level))) as AonLevel;
  return Array.from({ length: Math.max(1, rounds) }, (_, i) =>
    buildMemRound(rng, mode === "exam" ? examLevelForItem(i, rounds) : practiceLevel),
  );
}

// ── Tutorial: ejemplos fijos, separados del generador ───────────────────

/**
 * Ronda 1: 3 puntos + un reto de simetría (SÍ). Ronda 2: 3 puntos + figuras
 * rotadas (NO: imagen especular) + razonamiento gráfico (SÍ).
 */
export const MEM_TUTORIAL_ROUNDS: readonly MemRound[] = [
  {
    level: 1,
    n: 4,
    sequence: [1, 11, 12],
    exposureMs: 1400,
    gapMs: 400,
    recallSec: null,
    challenges: [
      {
        kind: "simetria",
        n: 4,
        left: [0, 4, 5, 9],
        right: [3, 6, 7, 10],
        isMatch: true,
        variant: "espejo",
      },
    ],
  },
  {
    level: 1,
    n: 4,
    sequence: [5, 15, 2],
    exposureMs: 1400,
    gapMs: 400,
    recallSec: null,
    challenges: [
      {
        kind: "rotacion",
        n: 4,
        left: [1, 5, 9, 10],
        right: [5, 9, 10, 11],
        isMatch: false,
        angle: 90,
        variant: "espejo",
      },
      {
        kind: "razonamiento",
        n: 4,
        a: [0, 1, 5],
        b: [5, 10, 15],
        op: "union",
        shown: [0, 1, 5, 10, 15],
        isMatch: true,
      },
    ],
  },
];

// ── Evaluación ───────────────────────────────────────────────────────────

/** Separa errores de ubicación (puntos olvidados/celdas equivocadas) de errores de orden. */
export function scoreRecall(sequence: readonly number[], picks: readonly number[]): RecallScore {
  const uniq = picks.filter((x, i) => picks.indexOf(x) === i);
  const seqSet = new Set(sequence);
  const locationHits = uniq.filter((x) => seqSet.has(x)).length;
  const orderHits = sequence.filter((x, i) => uniq[i] === x).length;
  const wrongPicks = uniq.length - locationHits;
  return {
    locationHits,
    orderHits,
    wrongPicks,
    missed: sequence.length - locationHits,
    sequenceErrors: locationHits - orderHits,
  };
}

const cellName = (cell: number, n: number) => {
  const [r, c] = rc(cell, n);
  return `fila ${r + 1}, columna ${c + 1}`;
};

/** Explicación de Práctica para un reto. */
export function explainChallenge(ch: MemChallenge): string {
  if (ch.kind === "simetria") {
    if (ch.isMatch)
      return "SÍ: cada celda de la derecha está a la misma distancia del eje que su pareja de la izquierda.";
    if (ch.variant === "copia") return "NO: el patrón derecho es una copia sin reflejar.";
    if (ch.variant === "vertical")
      return "NO: está reflejado de arriba abajo, no de izquierda a derecha.";
    const mirror = mirrorH(ch.left, ch.n);
    const extra = ch.right.find((x) => !mirror.includes(x));
    return extra !== undefined
      ? `NO: la celda de la ${cellName(extra, ch.n)} no corresponde al reflejo.`
      : "NO: una celda no corresponde al reflejo.";
  }
  if (ch.kind === "rotacion") {
    if (ch.isMatch) {
      const turn =
        ch.angle === 180 ? "180°" : ch.angle === 90 ? "90° a la derecha" : "90° a la izquierda";
      return `SÍ: la figura derecha es la izquierda girada ${turn}.`;
    }
    if (ch.variant === "espejo")
      return "NO: es la imagen en espejo de la figura; ningún giro la hace coincidir.";
    return "NO: una celda está desplazada; ningún giro hace coincidir ambas figuras.";
  }
  const info = OP_INFO[ch.op];
  const truth = applyOp(ch.op, ch.a, ch.b);
  if (ch.isMatch) return `SÍ: «${info.name}» deja ${info.rule} (${truth.length} celdas).`;
  const extra = ch.shown.find((x) => !truth.includes(x));
  const missing = truth.find((x) => !ch.shown.includes(x));
  const detail =
    extra !== undefined
      ? `sobra la celda de la ${cellName(extra, ch.n)}`
      : missing !== undefined
        ? `falta la celda de la ${cellName(missing, ch.n)}`
        : "el resultado no coincide";
  return `NO: «${info.name}» deja ${info.rule}; ${detail}.`;
}

/**
 * Resultado de la sesión.
 *
 * Conteo para `AonOutcome`: cada punto memorizado es un reactivo de UBICACIÓN
 * (correcto si se marcó en cualquier posición de la secuencia) y cada reto
 * intermedio es un reactivo. Así `total = puntos + retos` y
 * `correct = puntos ubicados + retos acertados`.
 *  - Punto no recordado: «incorrecto» si en su lugar se marcó una celda
 *    equivocada (min(olvidados, selecciones erróneas)); el resto, «omitido».
 *  - Rondas/retos no alcanzados (examen) cuentan como omitidos.
 * La precisión del ORDEN va aparte, en métricas y desglose («Memoria · Orden»).
 * `responseTimesSec` contiene los tiempos de respuesta de los retos SÍ/NO; los
 * tiempos de recuperación van en métricas.
 */
export function memoriaOutcome(
  rounds: readonly MemRound[],
  records: readonly (MemRoundRecord | undefined)[],
  opts: { durationSec: number; interruptions: number; roundsStarted: number },
): AonOutcome {
  let total = 0;
  let correct = 0;
  let incorrect = 0;
  let omitted = 0;
  let points = 0;
  let locHits = 0;
  let ordHits = 0;
  let wrongPicks = 0;
  let missedPts = 0;
  let seqErrors = 0;
  let recalledPoints = 0;
  const responseTimesSec: number[] = [];
  const recallTimes: number[] = [];
  const memorizeTimes: number[] = [];
  const breakdown: AonBreakdownRow[] = [];
  const chTally: Record<ChallengeKind, { ok: number; total: number }> = {
    simetria: { ok: 0, total: 0 },
    rotacion: { ok: 0, total: 0 },
    razonamiento: { ok: 0, total: 0 },
  };

  rounds.forEach((round, i) => {
    const rec = records[i];
    const len = round.sequence.length;
    total += len + round.challenges.length;
    points += len;
    if (rec) {
      if (rec.memorizeSec > 0) memorizeTimes.push(rec.memorizeSec);
      rec.challenges.forEach((c) => {
        if (c.ok) correct++;
        else incorrect++;
        responseTimesSec.push(c.timeSec);
        chTally[c.kind].total++;
        if (c.ok) chTally[c.kind].ok++;
      });
      omitted += round.challenges.length - rec.challenges.length;
    } else {
      omitted += round.challenges.length;
    }
    if (rec?.recall) {
      const s = rec.recall;
      recalledPoints += len;
      correct += s.locationHits;
      const wrongForMissed = Math.min(s.missed, s.wrongPicks);
      incorrect += wrongForMissed;
      omitted += s.missed - wrongForMissed;
      locHits += s.locationHits;
      ordHits += s.orderHits;
      wrongPicks += s.wrongPicks;
      missedPts += s.missed;
      seqErrors += s.sequenceErrors;
      if (rec.recallTimeSec !== null) recallTimes.push(rec.recallTimeSec);
    } else {
      omitted += len;
    }
  });

  // Desglose: Memoria (por punto de rondas con recuperación) y Retos (respondidos).
  if (recalledPoints > 0) {
    breakdown.push({
      group: "Memoria",
      label: "Ubicación",
      correct: locHits,
      total: recalledPoints,
    });
    breakdown.push({ group: "Memoria", label: "Orden", correct: ordHits, total: recalledPoints });
  }
  (Object.keys(chTally) as ChallengeKind[]).forEach((k) => {
    const t = chTally[k];
    for (let j = 0; j < t.total; j++) tallyRow(breakdown, "Retos", CHALLENGE_LABEL[k], j < t.ok);
  });

  const started = Math.max(1, Math.min(rounds.length, opts.roundsStarted));
  const levelReached = Math.max(...rounds.slice(0, started).map((r) => r.level)) as AonLevel;
  const chMetric = (k: ChallengeKind) =>
    chTally[k].total > 0 ? `${chTally[k].ok}/${chTally[k].total}` : "—";

  return {
    total,
    correct,
    incorrect,
    omitted,
    responseTimesSec,
    durationSec: opts.durationSec,
    levelReached,
    metrics: [
      {
        key: "location",
        label: "Ubicación",
        value: `${pct(locHits, points)}%`,
        hint: `${locHits} de ${points} puntos recordados (sin importar el orden).`,
        higherIsBetter: true,
      },
      {
        key: "order",
        label: "Orden",
        value: `${pct(ordHits, points)}%`,
        hint: `${ordHits} de ${points} puntos en su posición exacta de la secuencia.`,
        higherIsBetter: true,
      },
      {
        key: "location_errors",
        label: "Errores de ubicación",
        value: String(missedPts),
        hint: "Puntos olvidados o sustituidos por otra celda.",
        higherIsBetter: false,
      },
      {
        key: "sequence_errors",
        label: "Errores de secuencia",
        value: String(seqErrors),
        hint: "Puntos bien ubicados pero recuperados en otro orden.",
        higherIsBetter: false,
      },
      {
        key: "wrong_picks",
        label: "Selecciones erróneas",
        value: String(wrongPicks),
        hint: "Celdas marcadas que no eran puntos.",
        higherIsBetter: false,
      },
      { key: "symmetry", label: "Simetría", value: chMetric("simetria"), higherIsBetter: true },
      {
        key: "rotation",
        label: "Figuras rotadas",
        value: chMetric("rotacion"),
        higherIsBetter: true,
      },
      {
        key: "reasoning",
        label: "Razonamiento gráfico",
        value: chMetric("razonamiento"),
        higherIsBetter: true,
      },
      {
        key: "memorize_time",
        label: "Fase de memorización",
        value: fmtSec(mean(memorizeTimes)),
        hint: "Exposición media por ronda.",
      },
      {
        key: "challenge_time",
        label: "Fase de retos",
        value: fmtSec(mean(responseTimesSec)),
        hint: "Tiempo medio por respuesta SÍ/NO.",
        higherIsBetter: false,
      },
      {
        key: "recall_time",
        label: "Fase de recuperación",
        value: fmtSec(mean(recallTimes)),
        hint: "Tiempo medio por ronda para recuperar la secuencia.",
        higherIsBetter: false,
      },
    ],
    breakdown,
    interruptions: opts.interruptions,
    raw: {
      total,
      correct,
      incorrect,
      omitted,
      points,
      locationHits: locHits,
      orderHits: ordHits,
      wrongPicks,
      missedPoints: missedPts,
      sequenceErrors: seqErrors,
      symmetryCorrect: chTally.simetria.ok,
      symmetryTotal: chTally.simetria.total,
      rotationCorrect: chTally.rotacion.ok,
      rotationTotal: chTally.rotacion.total,
      reasoningCorrect: chTally.razonamiento.ok,
      reasoningTotal: chTally.razonamiento.total,
      meanChallengeSec: mean(responseTimesSec) ?? -1,
      meanRecallSec: mean(recallTimes) ?? -1,
      meanMemorizeSec: mean(memorizeTimes) ?? -1,
    },
  };
}
