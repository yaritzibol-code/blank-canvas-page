/**
 * AON · Memoria y simetría.
 *
 * Una MISIÓN usa un TABLERO FIJO de puntos blancos en posiciones libres (no
 * cuadrícula): los mismos puntos, en las mismas posiciones, desde la primera
 * imagen hasta la recuperación. Lo único que cambia en cada paso es cuál de
 * esos puntos se enciende en rojo. La misión repite N veces (N = puntos rojos
 * del nivel, mínimo 5):
 *  1. Memoriza: el tablero con uno de sus puntos en rojo, visible 2 s. Lo que
 *     se aprende es la posición del punto rojo.
 *  2. Tarea: un reto SÍ/NO de 7 s (10 s en nivel 1 y 9 s en nivel 2), de uno
 *     de tres tipos:
 *       · Simetría   — dos paneles 8 × 3 de círculos/cuadrados: ¿espejo?
 *       · Rotación   — panel 8 × 3 y panel 3 × 8: ¿girando el derecho 90° en
 *                      sentido horario se obtiene el izquierdo?
 *       · Ecuación   — cuadros 3 × 3 de puntos con segmentos: A ± B = resultado.
 *  Al final, 3. Recupera: el mismo tablero, todo en blanco (los N rojos + los
 *  distractores), donde se tocan los rojos EN EL ORDEN en que aparecieron (14 s,
 *  +2 s por cada rojo por encima de 5).
 *
 * En Práctica de los niveles 1-2 cada tarea termina con una explicación de por
 * qué la figura es (o no) simétrica, y se avanza cuando el usuario lo decide.
 *
 * Coordenadas del tablero: unidades 0-100 en ambos ejes (tablero cuadrado).
 * Paneles: matrices filas × columnas de 0 (círculo) / 1 (cuadrado).
 * Ecuación: puntos `fila * 3 + columna` en un 3 × 3; 20 segmentos posibles
 * entre puntos vecinos (horizontales, verticales y diagonales).
 *
 * Módulo puro: sin React ni DOM, apto para pruebas en Node.
 */
import { deriveSeed, mulberry32, pick, randInt, shuffle, type Rng } from "@/modules/compass/rng";
import { byLevel, examLevelAt, levelName } from "./levels";
import { fmtSec, mean, pct, tallyRow } from "./report";
import type { AonBreakdownRow, AonLevel, AonOutcome } from "./types";

// ── Tiempos fijados por la especificación ────────────────────────────────

/** Exposición de cada imagen de puntos (ms). */
export const MEMORIZE_MS = 2000;
/** Tiempo para responder cada tarea SÍ/NO (s) desde el nivel 3. */
export const TASK_SEC = 7;
/** Recuperación: 14 s para 5 rojos y +2 s por cada rojo adicional. */
export const RECALL_BASE_SEC = 14;
export const RECALL_EXTRA_SEC = 2;
/** Pausa con el tablero vacío antes de cada imagen (ms). */
export const LEAD_MS = 450;

export function recallSecFor(reds: number): number {
  return RECALL_BASE_SEC + RECALL_EXTRA_SEC * Math.max(0, reds - 5);
}

// ── Tipos ────────────────────────────────────────────────────────────────

export type TaskKind = "simetria" | "rotacion" | "ecuacion";

export const TASK_LABEL: Record<TaskKind, string> = {
  simetria: "Simetría",
  rotacion: "Rotación",
  ecuacion: "Ecuación gráfica",
};

export const TASK_QUESTION: Record<TaskKind, string> = {
  simetria: "¿Son simétricos?",
  rotacion: "¿Si giras el panel derecho 90° en sentido horario obtienes el izquierdo?",
  ecuacion: "¿El resultado es correcto?",
};

export interface Pt {
  x: number;
  y: number;
}

/** 0 = círculo, 1 = cuadrado. */
export type Shape = 0 | 1;
/** Matriz filas × columnas. */
export type Panel = Shape[][];

export interface SymmetryTask {
  kind: "simetria";
  /** 3 filas × 8 columnas. */
  left: Panel;
  right: Panel;
  isTrue: boolean;
  /** Celdas distintas respecto al espejo exacto (0 si es simétrico). */
  diffs: number;
}

export interface RotationTask {
  kind: "rotacion";
  /** 3 filas × 8 columnas (horizontal). */
  left: Panel;
  /** 8 filas × 3 columnas (vertical). */
  right: Panel;
  isTrue: boolean;
  /**
   * rotado = giro horario correcto; espejo = imagen especular girada;
   * sentido = girado en sentido contrario; alterado = 1-2 celdas cambiadas.
   */
  variant: "rotado" | "espejo" | "sentido" | "alterado";
  diffs: number;
}

export type EqOp = "+" | "-";

export interface EquationTask {
  kind: "ecuacion";
  /** Ids de segmento (ver `SEGMENTS`). */
  a: number[];
  b: number[];
  op: EqOp;
  shown: number[];
  isTrue: boolean;
  /** correcto | falta un segmento | sobra uno | uno desplazado. */
  variant: "correcto" | "falta" | "sobra" | "desplazado";
}

export type MemTask = SymmetryTask | RotationTask | EquationTask;

export interface MemStep {
  /**
   * Puntos de la imagen; `dots[redIndex]` es el rojo. En las misiones
   * generadas es SIEMPRE el tablero fijo de la misión (= `pool`).
   */
  dots: Pt[];
  redIndex: number;
  task: MemTask;
}

export interface MemMission {
  level: AonLevel;
  steps: MemStep[];
  /** Tablero fijo de la misión y pool de recuperación (rojos + distractores, mezclados). */
  pool: Pt[];
  /** Índices del pool de los puntos rojos, en el orden en que aparecieron. */
  target: number[];
  memorizeMs: number;
  /** null = sin límite (tutorial). */
  taskSec: number | null;
  /** Límite para N rojos; null = sin límite (tutorial). */
  recallSec: number | null;
  leadMs: number;
}

// ── Parámetros por nivel (1-5 + reto final) ──────────────────────────────

type Six<T> = readonly [T, T, T, T, T, T];
type Range = readonly [number, number];
type RotFalse = Exclude<RotationTask["variant"], "rotado">;

export const MEM_LEVEL_PARAMS: {
  reds: Six<number>;
  poolExtra: Six<number>;
  taskSec: Six<number>;
  kinds: Six<readonly TaskKind[]>;
  symDiffs: Six<Range>;
  rotFalse: Six<readonly RotFalse[]>;
  rotDiffs: Six<Range>;
  eqOps: Six<readonly EqOp[]>;
  eqSegs: Six<Range>;
} = {
  /** Puntos rojos por misión (= imágenes y tareas). */
  reds: [5, 5, 5, 6, 7, 7],
  /**
   * Puntos del tablero que nunca se encienden (distractores). Tablero fijo =
   * rojos + distractores: 10, 10, 11, 12, 14 y 15 puntos.
   */
  poolExtra: [5, 5, 6, 6, 7, 8],
  /** Segundos para cada tarea SÍ/NO: más calma en los niveles 1-2. */
  taskSec: [10, 9, 7, 7, 7, 7],
  kinds: [
    ["simetria"],
    ["simetria", "rotacion"],
    ["simetria", "rotacion", "ecuacion"],
    ["simetria", "rotacion", "ecuacion"],
    ["simetria", "rotacion", "ecuacion"],
    ["simetria", "rotacion", "ecuacion"],
  ],
  /** Celdas cambiadas en los pares NO simétricos (menos = más difícil). */
  symDiffs: [
    [2, 3],
    [2, 3],
    [1, 2],
    [1, 2],
    [1, 1],
    [1, 1],
  ],
  rotFalse: [
    ["espejo"],
    ["espejo"],
    ["espejo", "alterado"],
    ["espejo", "sentido", "alterado"],
    ["espejo", "sentido", "alterado"],
    ["espejo", "sentido", "alterado"],
  ],
  rotDiffs: [
    [2, 2],
    [2, 2],
    [1, 2],
    [1, 2],
    [1, 1],
    [1, 1],
  ],
  eqOps: [["+"], ["+"], ["+"], ["+", "-"], ["+", "-"], ["+", "-"]],
  /** Segmentos por operando. */
  eqSegs: [
    [1, 2],
    [1, 2],
    [1, 2],
    [2, 3],
    [2, 3],
    [2, 4],
  ],
};

const P = MEM_LEVEL_PARAMS;

/** Puntos del tablero fijo de una misión del nivel (rojos + distractores). */
export function boardDotsFor(level: AonLevel): number {
  return byLevel(P.reds, level) + byLevel(P.poolExtra, level);
}

/** Segundos para responder cada tarea SÍ/NO en el nivel. */
export function taskSecFor(level: AonLevel): number {
  return byLevel(P.taskSec, level);
}

/**
 * Práctica de niveles 1-2: tras cada tarea se explica por qué la respuesta es
 * correcta (qué celdas rompen el espejo) y se espera a que el usuario
 * continúe. Niveles 3-5 y Examen conservan el ritmo continuo.
 */
export const EXPLAIN_MAX_LEVEL = 2;
export function explainsTasks(level: AonLevel): boolean {
  return level <= EXPLAIN_MAX_LEVEL;
}

// ── Geometría del tablero ────────────────────────────────────────────────

/** Margen al borde del tablero (unidades). */
export const DOT_MARGIN = 8;
/** Separación mínima entre centros de puntos de una misma imagen o del pool. */
export const MIN_DOT_DIST = 14;
/** Separación mínima entre los puntos rojos de una misión. */
export const RED_MIN_DIST = 20;

export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
const round1 = (v: number) => Math.round(v * 10) / 10;

function randPt(rng: Rng): Pt {
  const span = 100 - 2 * DOT_MARGIN;
  return { x: round1(DOT_MARGIN + rng() * span), y: round1(DOT_MARGIN + rng() * span) };
}

/** Coloca `count` puntos nuevos separados entre sí y de `existing`. null si no cabe. */
function placePoints(rng: Rng, count: number, existing: readonly Pt[], minDist: number) {
  const out: Pt[] = [];
  for (let tries = 0; out.length < count && tries < 4000; tries++) {
    const p = randPt(rng);
    if (existing.every((q) => dist(p, q) >= minDist) && out.every((q) => dist(p, q) >= minDist))
      out.push(p);
  }
  return out.length === count ? out : null;
}

function placeOrThrow(rng: Rng, count: number, existing: readonly Pt[], minDist: number): Pt[] {
  for (let k = 0; k < 20; k++) {
    const pts = placePoints(rng, count, existing, minDist);
    if (pts) return pts;
  }
  throw new Error(`memoria: no caben ${count} puntos`);
}

/** Separación mínima de una lista de puntos (Infinity si hay < 2). */
export function minSeparation(pts: readonly Pt[]): number {
  let m = Infinity;
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) m = Math.min(m, dist(pts[i], pts[j]));
  return m;
}

// ── Paneles de círculos y cuadrados ──────────────────────────────────────

export const PANEL_ROWS = 3;
export const PANEL_COLS = 8;

export const clonePanel = (p: Panel): Panel => p.map((row) => row.slice());

export function randomPanel(rng: Rng, rows = PANEL_ROWS, cols = PANEL_COLS): Panel {
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => (rng() < 0.5 ? 0 : 1) as Shape),
  );
}

/** Espejo respecto al eje vertical (izquierda ↔ derecha). */
export function mirrorLR(p: Panel): Panel {
  return p.map((row) => row.slice().reverse());
}

/** Giro de 90° en sentido horario: h × w → w × h. */
export function rotCW(p: Panel): Panel {
  const h = p.length;
  const w = p[0].length;
  return Array.from({ length: w }, (_, i) => Array.from({ length: h }, (_, j) => p[h - 1 - j][i]));
}

/** Giro de 90° en sentido antihorario: h × w → w × h. */
export function rotCCW(p: Panel): Panel {
  const h = p.length;
  const w = p[0].length;
  return Array.from({ length: w }, (_, i) => Array.from({ length: h }, (_, j) => p[j][w - 1 - i]));
}

export function panelsEqual(a: Panel, b: Panel): boolean {
  return (
    a.length === b.length &&
    a.every((row, r) => row.length === b[r].length && row.every((v, c) => v === b[r][c]))
  );
}

/** Celdas distintas entre dos paneles del mismo tamaño. */
export function panelDiff(a: Panel, b: Panel): number {
  let d = 0;
  a.forEach((row, r) => row.forEach((v, c) => (d += v === b[r][c] ? 0 : 1)));
  return d;
}

/** Cambia la figura de `k` celdas distintas. */
function flipCells(rng: Rng, p: Panel, k: number): Panel {
  const out = clonePanel(p);
  const cells = shuffle(
    rng,
    Array.from({ length: p.length * p[0].length }, (_, i) => i),
  ).slice(0, k);
  const w = p[0].length;
  for (const cell of cells) {
    const r = Math.floor(cell / w);
    const c = cell % w;
    out[r][c] = (1 - out[r][c]) as Shape;
  }
  return out;
}

/** Panel 3 × 8 sin simetría especular ni de 180° (evita respuestas ambiguas). */
function asymmetricPanel(rng: Rng): Panel {
  for (;;) {
    const p = randomPanel(rng);
    if (!panelsEqual(mirrorLR(p), p) && !panelsEqual(rotCW(rotCW(p)), p)) return p;
  }
}

export function genSymmetry(rng: Rng, level: AonLevel, isTrue: boolean): SymmetryTask {
  const left = asymmetricPanel(rng);
  const mirror = mirrorLR(left);
  if (isTrue) return { kind: "simetria", left, right: mirror, isTrue: true, diffs: 0 };
  const [lo, hi] = byLevel(P.symDiffs, level);
  const diffs = randInt(rng, lo, hi);
  return { kind: "simetria", left, right: flipCells(rng, mirror, diffs), isTrue: false, diffs };
}

export function genRotation(rng: Rng, level: AonLevel, isTrue: boolean): RotationTask {
  const left = asymmetricPanel(rng);
  // Panel derecho tal que girarlo 90° en sentido horario da el izquierdo.
  const exact = rotCCW(left);
  if (isTrue)
    return { kind: "rotacion", left, right: exact, isTrue: true, variant: "rotado", diffs: 0 };
  const variant = pick(rng, byLevel(P.rotFalse, level));
  if (variant === "espejo")
    return {
      kind: "rotacion",
      left,
      right: rotCCW(mirrorLR(left)),
      isTrue: false,
      variant,
      diffs: 0,
    };
  if (variant === "sentido")
    return { kind: "rotacion", left, right: rotCW(left), isTrue: false, variant, diffs: 0 };
  const [lo, hi] = byLevel(P.rotDiffs, level);
  const diffs = randInt(rng, lo, hi);
  return {
    kind: "rotacion",
    left,
    right: flipCells(rng, exact, diffs),
    isTrue: false,
    variant,
    diffs,
  };
}

// ── Ecuación gráfica (cuadros 3 × 3 de puntos) ───────────────────────────

export type SegKind = "h" | "v" | "d1" | "d2";

export interface Segment {
  id: number;
  kind: SegKind;
  /** Celda de anclaje (fila, columna) de la esquina superior izquierda. */
  r: number;
  c: number;
  /** Puntos extremos (`fila * 3 + columna`). */
  p: number;
  q: number;
}

const pt3 = (r: number, c: number) => r * 3 + c;

/** Los 20 segmentos entre puntos vecinos de una cuadrícula 3 × 3. */
export const SEGMENTS: readonly Segment[] = (() => {
  const out: Segment[] = [];
  const add = (kind: SegKind, r: number, c: number, p: number, q: number) =>
    out.push({ id: out.length, kind, r, c, p, q });
  for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) add("h", r, c, pt3(r, c), pt3(r, c + 1));
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) add("v", r, c, pt3(r, c), pt3(r + 1, c));
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 2; c++) add("d1", r, c, pt3(r, c), pt3(r + 1, c + 1));
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 2; c++) add("d2", r, c, pt3(r + 1, c), pt3(r, c + 1));
  return out;
})();

export function segId(kind: SegKind, r: number, c: number): number {
  const s = SEGMENTS.find((x) => x.kind === kind && x.r === r && x.c === c);
  if (!s) throw new Error(`memoria: segmento inexistente ${kind} ${r},${c}`);
  return s.id;
}

export const normSegs = (ids: Iterable<number>): number[] =>
  Array.from(new Set(ids)).sort((x, y) => x - y);
export const sameSegs = (a: readonly number[], b: readonly number[]): boolean =>
  normSegs(a).join(",") === normSegs(b).join(",");

/** Mismo tipo de segmento, desplazado una posición (arriba/abajo/izquierda/derecha). */
export function shiftNeighbors(id: number): number[] {
  const s = SEGMENTS[id];
  return SEGMENTS.filter(
    (t) => t.kind === s.kind && Math.abs(t.r - s.r) + Math.abs(t.c - s.c) === 1,
  ).map((t) => t.id);
}

const touches = (a: Segment, b: Segment) =>
  a.p === b.p || a.p === b.q || a.q === b.p || a.q === b.q;

/** + = unión de segmentos; − = A sin los segmentos de B. */
export function applyEq(op: EqOp, a: readonly number[], b: readonly number[]): number[] {
  if (op === "+") return normSegs([...a, ...b]);
  const B = new Set(b);
  return normSegs(a.filter((x) => !B.has(x)));
}

const ALL_SEGS = SEGMENTS.map((s) => s.id);

export function genEquation(rng: Rng, level: AonLevel, isTrue: boolean): EquationTask {
  const op = pick(rng, byLevel(P.eqOps, level));
  const [lo, hi] = byLevel(P.eqSegs, level);
  let a: number[];
  let b: number[];
  if (op === "+") {
    const ka = randInt(rng, lo, hi);
    const kb = randInt(rng, lo, hi);
    const segs = shuffle(rng, ALL_SEGS);
    a = normSegs(segs.slice(0, ka));
    b = normSegs(segs.slice(ka, ka + kb));
  } else {
    // A con más segmentos; B ⊆ A, y el resultado nunca queda vacío.
    const kb = randInt(rng, lo, hi);
    const ka = kb + randInt(rng, Math.max(1, lo), hi);
    a = normSegs(shuffle(rng, ALL_SEGS).slice(0, ka));
    b = normSegs(shuffle(rng, a).slice(0, kb));
  }
  const truth = applyEq(op, a, b);
  if (isTrue)
    return { kind: "ecuacion", a, b, op, shown: truth, isTrue: true, variant: "correcto" };

  const variants: EquationTask["variant"][] = ["falta", "sobra", "desplazado"];
  for (const variant of shuffle(rng, variants)) {
    if (variant === "falta" && truth.length >= 2) {
      const drop = pick(rng, truth);
      return {
        kind: "ecuacion",
        a,
        b,
        op,
        shown: truth.filter((x) => x !== drop),
        isTrue: false,
        variant,
      };
    }
    if (variant === "sobra") {
      // Errores plausibles: en − olvidar restar un segmento de B; en + un vecino.
      const pool =
        op === "-"
          ? b
          : ALL_SEGS.filter(
              (x) => !truth.includes(x) && truth.some((t) => touches(SEGMENTS[t], SEGMENTS[x])),
            );
      const free = pool.filter((x) => !truth.includes(x));
      if (free.length)
        return {
          kind: "ecuacion",
          a,
          b,
          op,
          shown: normSegs([...truth, pick(rng, free)]),
          isTrue: false,
          variant,
        };
    }
    if (variant === "desplazado") {
      const movable = truth.filter((t) => shiftNeighbors(t).some((x) => !truth.includes(x)));
      if (movable.length) {
        const from = pick(rng, movable);
        const to = pick(
          rng,
          shiftNeighbors(from).filter((x) => !truth.includes(x)),
        );
        return {
          kind: "ecuacion",
          a,
          b,
          op,
          shown: normSegs([...truth.filter((x) => x !== from), to]),
          isTrue: false,
          variant,
        };
      }
    }
  }
  // Inalcanzable en la práctica: siempre hay un segmento libre que agregar.
  const extra = ALL_SEGS.find((x) => !truth.includes(x)) as number;
  return {
    kind: "ecuacion",
    a,
    b,
    op,
    shown: normSegs([...truth, extra]),
    isTrue: false,
    variant: "sobra",
  };
}

export function genTask(rng: Rng, kind: TaskKind, level: AonLevel, isTrue: boolean): MemTask {
  if (kind === "simetria") return genSymmetry(rng, level, isTrue);
  if (kind === "rotacion") return genRotation(rng, level, isTrue);
  return genEquation(rng, level, isTrue);
}

/** Verdad de una tarea recalculada desde sus datos (independiente del flag). */
export function taskTruth(t: MemTask): boolean {
  if (t.kind === "simetria") return panelsEqual(t.right, mirrorLR(t.left));
  if (t.kind === "rotacion") return panelsEqual(rotCW(t.right), t.left);
  return sameSegs(t.shown, applyEq(t.op, t.a, t.b));
}

// ── Misiones ─────────────────────────────────────────────────────────────

/** Tipos de tarea de la misión: recorre los permitidos en bloques mezclados. */
function taskKinds(rng: Rng, kinds: readonly TaskKind[], n: number): TaskKind[] {
  const out: TaskKind[] = [];
  while (out.length < n) {
    const block = shuffle(rng, kinds);
    // Evita repetir tipo en la unión de bloques cuando hay alternativa.
    if (out.length && block.length > 1 && block[0] === out[out.length - 1])
      block.push(block.shift() as TaskKind);
    out.push(...block);
  }
  return out.slice(0, n);
}

/** Respuestas SÍ/NO equilibradas (mitad y mitad; el impar se sortea). */
function balancedTruths(rng: Rng, n: number): boolean[] {
  const yes = Math.floor(n / 2) + (n % 2 === 1 && rng() < 0.5 ? 1 : 0);
  return shuffle(
    rng,
    Array.from({ length: n }, (_, i) => i < yes),
  );
}

export function buildMission(rng: Rng, level: AonLevel): MemMission {
  const n = byLevel(P.reds, level);
  const reds = placeOrThrow(rng, n, [], RED_MIN_DIST);
  const extras = placeOrThrow(rng, byLevel(P.poolExtra, level), reds, MIN_DOT_DIST);
  // Tablero fijo de toda la misión: mismas posiciones en cada imagen y en la
  // recuperación; en la imagen i sólo se enciende en rojo `pool[target[i]]`.
  const pool = shuffle(rng, [...reds, ...extras]);
  const target = reds.map((r) => pool.indexOf(r));
  const kinds = taskKinds(rng, byLevel(P.kinds, level), n);
  const truths = balancedTruths(rng, n);
  const steps: MemStep[] = target.map((redIndex, i) => ({
    dots: pool,
    redIndex,
    task: genTask(rng, kinds[i], level, truths[i]),
  }));
  return {
    level,
    steps,
    pool,
    target,
    memorizeMs: MEMORIZE_MS,
    taskSec: taskSecFor(level),
    recallSec: recallSecFor(n),
    leadMs: LEAD_MS,
  };
}

/** Misión `index` de una sesión: determinista por seed, índice y nivel. */
export function missionFor(seed: number, index: number, level: AonLevel): MemMission {
  return buildMission(mulberry32(deriveSeed(seed, 0x3e30 + index * 7919 + level)), level);
}

/** Práctica: 2 misiones (o `missions`) en el nivel elegido. */
export function buildPracticeMissions(seed: number, level: number, missions = 2): MemMission[] {
  const lv = Math.max(1, Math.min(5, Math.round(level))) as AonLevel;
  return Array.from({ length: Math.max(1, missions) }, (_, i) => missionFor(seed, i, lv));
}

/** Examen: el nivel de cada misión depende del tiempo transcurrido al empezarla. */
export function examMissionLevel(elapsedSec: number, examSec: number): AonLevel {
  return examLevelAt(examSec > 0 ? elapsedSec / examSec : 0);
}

/** Duración aproximada de una misión con respuestas al límite (s). */
export function missionMaxSec(m: MemMission): number {
  const per = (m.leadMs + m.memorizeMs) / 1000 + (m.taskSec ?? 0);
  return m.steps.length * per + (m.recallSec ?? 0);
}

/**
 * Examen: tras la tarea de la imagen `done` (rojos ya mostrados), ¿conviene
 * pasar ya a la recuperación porque no alcanza el tiempo para otra imagen y su
 * recuperación? Requiere al menos 3 rojos aprendidos.
 */
export function shouldRecallEarly(
  done: number,
  remainingSec: number,
  taskSec: number = TASK_SEC,
): boolean {
  if (done < 3) return false;
  const nextStep = (LEAD_MS + MEMORIZE_MS) / 1000 + taskSec;
  return remainingSec < nextStep + recallSecFor(done + 1);
}

/**
 * Tiempo mínimo para empezar otra misión de examen: 3 imágenes con respuestas
 * de ≈3 s más una recuperación de 14 s (≈30 s). Con menos, el examen termina
 * en vez de iniciar una misión cuya recuperación cortaría el reloj.
 */
export const EXAM_MIN_MISSION_SEC = 30;

export function canStartExamMission(remainingSec: number): boolean {
  return remainingSec >= EXAM_MIN_MISSION_SEC;
}

// ── Tutorial: ejemplo fijo, separado del generador ───────────────────────

/** Panel desde texto: «o» = círculo, «s» = cuadrado. */
export function parsePanel(rows: readonly string[]): Panel {
  return rows.map((row) => Array.from(row, (ch) => (ch === "s" ? 1 : 0) as Shape));
}

const TUT_SYM_LEFT = parsePanel(["oossosoo", "sooossos", "ossoooss"]);
const TUT_ROT_LEFT = parsePanel(["ssooosoo", "oosossso", "sooososs"]);
const TUT_R1: Pt = { x: 24, y: 30 };
const TUT_R2: Pt = { x: 70, y: 66 };
const TUT_R3: Pt = { x: 62, y: 22 };

/**
 * Tablero fijo del tutorial (8 puntos): el mismo en las tres imágenes y en la
 * recuperación; en cada imagen sólo cambia cuál se enciende en rojo.
 */
const TUT_BOARD: Pt[] = [
  { x: 45, y: 45 },
  TUT_R2,
  { x: 20, y: 75 },
  TUT_R1,
  { x: 86, y: 24 },
  TUT_R3,
  { x: 78, y: 88 },
  { x: 12, y: 50 },
];
/** Índices de los rojos en el tablero, en el orden en que se encienden. */
const TUT_TARGET = [3, 1, 5];

/**
 * Demostración: 3 rojos sobre un tablero fijo de 8 puntos y una tarea de cada
 * tipo — simetría (SÍ), rotación (NO: es un espejo) y la ecuación del
 * ejemplo del responsable (línea vertical + línea horizontal = ambas juntas:
 * SÍ). Tiempos relajados: imagen 4 s, tareas y recuperación sin límite.
 */
export const MEM_TUTORIAL_MISSION: MemMission = {
  level: 1,
  memorizeMs: 4000,
  taskSec: null,
  recallSec: null,
  leadMs: 800,
  steps: [
    {
      dots: TUT_BOARD,
      redIndex: TUT_TARGET[0],
      task: {
        kind: "simetria",
        left: TUT_SYM_LEFT,
        right: mirrorLR(TUT_SYM_LEFT),
        isTrue: true,
        diffs: 0,
      },
    },
    {
      dots: TUT_BOARD,
      redIndex: TUT_TARGET[1],
      task: {
        kind: "rotacion",
        left: TUT_ROT_LEFT,
        right: rotCCW(mirrorLR(TUT_ROT_LEFT)),
        isTrue: false,
        variant: "espejo",
        diffs: 0,
      },
    },
    {
      dots: TUT_BOARD,
      redIndex: TUT_TARGET[2],
      task: {
        kind: "ecuacion",
        a: normSegs([segId("v", 0, 1), segId("v", 1, 1)]),
        b: normSegs([segId("h", 1, 0), segId("h", 1, 1)]),
        op: "+",
        shown: normSegs([segId("v", 0, 1), segId("v", 1, 1), segId("h", 1, 0), segId("h", 1, 1)]),
        isTrue: true,
        variant: "correcto",
      },
    },
  ],
  pool: TUT_BOARD,
  target: TUT_TARGET,
};

// ── Evaluación ───────────────────────────────────────────────────────────

export interface RecallScore {
  /** Rojos a recuperar. */
  n: number;
  /** Toques en la posición correcta y en su turno. */
  orderHits: number;
  /** Rojos tocados en cualquier turno. */
  locationHits: number;
  /** Rojos tocados fuera de su turno. */
  outOfOrder: number;
  /** Toques en puntos blancos. */
  wrongPicks: number;
  /** Rojos no tocados. */
  missed: number;
  /** Turnos sin toque. */
  emptySlots: number;
  /** Puntos de recuperación: orden = 1, posición fuera de orden = 0.5. */
  points: number;
}

/** Peso de un rojo bien ubicado pero en otro turno. */
export const OUT_OF_ORDER_CREDIT = 0.5;

export function scoreRecall(target: readonly number[], picks: readonly number[]): RecallScore {
  const uniq = picks.filter((x, i) => picks.indexOf(x) === i).slice(0, target.length);
  const set = new Set(target);
  const orderHits = target.filter((t, i) => uniq[i] === t).length;
  const locationHits = uniq.filter((x) => set.has(x)).length;
  const outOfOrder = locationHits - orderHits;
  return {
    n: target.length,
    orderHits,
    locationHits,
    outOfOrder,
    wrongPicks: uniq.length - locationHits,
    missed: target.length - locationHits,
    emptySlots: target.length - uniq.length,
    points: orderHits + OUT_OF_ORDER_CREDIT * outOfOrder,
  };
}

export interface TaskRecord {
  kind: TaskKind;
  /** null = sin respuesta (tiempo agotado). */
  answer: boolean | null;
  ok: boolean;
  timeSec: number | null;
}

export interface MissionRecord {
  level: AonLevel;
  tasks: TaskRecord[];
  recall: RecallScore | null;
  recallTimeSec: number | null;
}

/** Ponderación del score 0-100. */
export const RECALL_WEIGHT = 0.65;
export const TASK_WEIGHT = 0.35;

/**
 * Score 0-100 = 65 % recuperación + 35 % tareas.
 * Recuperación = Σ puntos (orden 1, fuera de orden 0.5) / Σ rojos pedidos.
 * Tareas = aciertos / tareas presentadas (las omitidas cuentan como fallo).
 */
export function memoriaScore(records: readonly MissionRecord[]): number {
  let pts = 0;
  let reds = 0;
  let ok = 0;
  let tasks = 0;
  for (const r of records) {
    if (r.recall) {
      pts += r.recall.points;
      reds += r.recall.n;
    }
    tasks += r.tasks.length;
    ok += r.tasks.filter((t) => t.ok).length;
  }
  const recallRate = reds > 0 ? pts / reds : 0;
  const taskRate = tasks > 0 ? ok / tasks : 0;
  return Math.round(100 * (RECALL_WEIGHT * recallRate + TASK_WEIGHT * taskRate));
}

/** Celda del panel derecho que no coincide con el reflejo del izquierdo. */
export interface MirrorDiff {
  /** Fila y columna (0-based) en el panel DERECHO. */
  r: number;
  c: number;
  /** Columna (0-based) de su pareja en el panel izquierdo (espejo). */
  leftC: number;
  /** Figura que hay en el panel derecho. */
  shown: Shape;
  /** Figura que debería haber (la de su pareja). */
  expected: Shape;
}

/** Celdas del panel derecho que rompen el espejo (vacío si es simétrico). */
export function symmetryDiffCells(t: Pick<SymmetryTask, "left" | "right">): MirrorDiff[] {
  const mirror = mirrorLR(t.left);
  const out: MirrorDiff[] = [];
  t.right.forEach((row, r) =>
    row.forEach((v, c) => {
      if (v !== mirror[r][c])
        out.push({ r, c, leftC: row.length - 1 - c, shown: v, expected: mirror[r][c] });
    }),
  );
  return out;
}

const SHAPE_NAME: Record<Shape, string> = { 0: "un círculo", 1: "un cuadrado" };

/** Explicación de una tarea (tutorial y Práctica de niveles 1-2). */
export function explainTask(t: MemTask): string {
  if (t.kind === "simetria") {
    if (t.isTrue)
      return "SÍ: cada fila del panel derecho es la del izquierdo leída al revés (columna 1 ↔ 8, 2 ↔ 7…): todas las figuras coinciden con su reflejo a la misma distancia del eje.";
    const cells = symmetryDiffCells(t);
    const list = cells
      .map(
        (d) =>
          `fila ${d.r + 1}, columna ${d.c + 1} del panel derecho tiene ${SHAPE_NAME[d.shown]}, pero su pareja (columna ${d.leftC + 1} del izquierdo) es ${SHAPE_NAME[d.expected]}`,
      )
      .join("; ");
    return `NO: ${cells.length === 1 ? "una celda rompe" : `${cells.length} celdas rompen`} el espejo (marcadas): ${list}.`;
  }
  if (t.kind === "rotacion") {
    if (t.isTrue)
      return "SÍ: al girar el panel derecho 90° en sentido horario, su columna izquierda pasa a ser la fila superior y queda igual al izquierdo.";
    if (t.variant === "espejo")
      return "NO: el panel derecho está girado, pero además reflejado en espejo; ningún giro lo hace coincidir.";
    if (t.variant === "sentido")
      return "NO: el panel derecho está girado en sentido contrario; con 90° horario quedaría de cabeza.";
    return `NO: tras el giro, ${t.diffs === 1 ? "una celda cambia" : `${t.diffs} celdas cambian`}.`;
  }
  const rule =
    t.op === "+" ? "+ junta los segmentos de A y de B" : "− quita a A los segmentos de B";
  if (t.isTrue) return `SÍ: ${rule}, y el resultado los muestra exactamente.`;
  const detail =
    t.variant === "falta"
      ? "falta un segmento"
      : t.variant === "sobra"
        ? "sobra un segmento"
        : "un segmento está desplazado";
  return `NO: ${rule}; en el resultado ${detail}.`;
}

/**
 * Resultado de la sesión.
 *
 * Reactivos de `AonOutcome`: cada rojo pedido en una recuperación (correcto si
 * se tocó en su turno; incorrecto si en su turno se tocó otro punto; omitido
 * si el turno quedó vacío) y cada tarea presentada (omitida si se agotó el
 * tiempo). Misiones interrumpidas por el reloj del examen antes de la
 * recuperación sólo aportan sus tareas. `score` = 65 % recuperación + 35 %
 * tareas (ver `memoriaScore`).
 */
export function memoriaOutcome(
  records: readonly MissionRecord[],
  opts: { durationSec: number; interruptions: number },
): AonOutcome {
  let total = 0;
  let correct = 0;
  let incorrect = 0;
  let omitted = 0;
  let reds = 0;
  let orderHits = 0;
  let locationHits = 0;
  let wrongPicks = 0;
  let points = 0;
  let recalls = 0;
  let taskOmitted = 0;
  const responseTimesSec: number[] = [];
  const recallTimes: number[] = [];
  const breakdown: AonBreakdownRow[] = [];
  const tally: Record<TaskKind, { ok: number; total: number }> = {
    simetria: { ok: 0, total: 0 },
    rotacion: { ok: 0, total: 0 },
    ecuacion: { ok: 0, total: 0 },
  };

  for (const rec of records) {
    for (const t of rec.tasks) {
      total++;
      tally[t.kind].total++;
      if (t.answer === null) {
        omitted++;
        taskOmitted++;
      } else if (t.ok) {
        correct++;
        tally[t.kind].ok++;
      } else incorrect++;
      if (t.answer !== null && t.timeSec !== null) responseTimesSec.push(t.timeSec);
    }
    const s = rec.recall;
    if (s) {
      recalls++;
      total += s.n;
      correct += s.orderHits;
      incorrect += s.n - s.emptySlots - s.orderHits;
      omitted += s.emptySlots;
      reds += s.n;
      orderHits += s.orderHits;
      locationHits += s.locationHits;
      wrongPicks += s.wrongPicks;
      points += s.points;
      if (rec.recallTimeSec !== null) recallTimes.push(rec.recallTimeSec);
    }
  }

  if (reds > 0) {
    breakdown.push({ group: "Recuperación", label: "En orden", correct: orderHits, total: reds });
    breakdown.push({
      group: "Recuperación",
      label: "Posición (cualquier orden)",
      correct: locationHits,
      total: reds,
    });
  }
  (Object.keys(tally) as TaskKind[]).forEach((k) => {
    const t = tally[k];
    for (let j = 0; j < t.total; j++) tallyRow(breakdown, "Tarea", TASK_LABEL[k], j < t.ok);
  });

  const levelReached = (records.length ? Math.max(...records.map((r) => r.level)) : 1) as AonLevel;
  const taskTotal = tally.simetria.total + tally.rotacion.total + tally.ecuacion.total;
  const taskOk = tally.simetria.ok + tally.rotacion.ok + tally.ecuacion.ok;
  const kindMetric = (k: TaskKind) =>
    tally[k].total > 0 ? `${tally[k].ok}/${tally[k].total}` : "—";
  const score = memoriaScore(records);

  return {
    total,
    correct,
    incorrect,
    omitted,
    responseTimesSec,
    durationSec: opts.durationSec,
    levelReached,
    score,
    metrics: [
      {
        key: "recall_order",
        label: "En orden",
        value: `${pct(orderHits, reds)}%`,
        hint: `Recuperación en orden: ${orderHits} de ${reds} puntos rojos tocados en su posición y en su turno.`,
        higherIsBetter: true,
      },
      {
        key: "recall_location",
        label: "Posiciones",
        value: `${pct(locationHits, reds)}%`,
        hint: `Sin importar el orden: ${locationHits} de ${reds} puntos rojos localizados (fuera de turno valen medio punto).`,
        higherIsBetter: true,
      },
      {
        key: "wrong_picks",
        label: "Toques en blanco",
        value: String(wrongPicks),
        hint: "Posiciones del pool que nunca fueron rojas.",
        higherIsBetter: false,
      },
      {
        key: "task_accuracy",
        label: "Tareas",
        value: `${pct(taskOk, taskTotal)}%`,
        hint: `${taskOk} de ${taskTotal} tareas de simetría, rotación y ecuación.`,
        higherIsBetter: true,
      },
      {
        key: "task_simetria",
        label: "Simetría",
        value: kindMetric("simetria"),
        higherIsBetter: true,
      },
      {
        key: "task_rotacion",
        label: "Rotación",
        value: kindMetric("rotacion"),
        higherIsBetter: true,
      },
      {
        key: "task_ecuacion",
        label: "Ecuación",
        value: kindMetric("ecuacion"),
        higherIsBetter: true,
      },
      {
        key: "task_omitted",
        label: "Tareas omitidas",
        value: String(taskOmitted),
        hint: `Se agotaron los ${TASK_SEC} s sin respuesta.`,
        higherIsBetter: false,
      },
      {
        key: "task_time",
        label: "Tiempo por tarea",
        value: fmtSec(mean(responseTimesSec)),
        hint: "Promedio de las tareas respondidas.",
        higherIsBetter: false,
      },
      {
        key: "recall_time",
        label: "Tiempo recup.",
        hint: "Tiempo medio por recuperación.",
        value: fmtSec(mean(recallTimes)),
        higherIsBetter: false,
      },
      {
        key: "missions",
        label: "Misiones",
        value: String(recalls),
        hint: `${recalls} completadas de ${records.length} iniciadas.`,
      },
      { key: "level", label: "Nivel", value: levelName(levelReached) },
    ],
    breakdown,
    interruptions: opts.interruptions,
    raw: {
      total,
      correct,
      incorrect,
      omitted,
      score,
      missionsStarted: records.length,
      missionsCompleted: recalls,
      reds,
      recallOrderHits: orderHits,
      recallLocationHits: locationHits,
      recallPoints: points,
      wrongPicks,
      taskTotal,
      taskCorrect: taskOk,
      taskOmitted,
      symmetryCorrect: tally.simetria.ok,
      symmetryTotal: tally.simetria.total,
      rotationCorrect: tally.rotacion.ok,
      rotationTotal: tally.rotacion.total,
      equationCorrect: tally.ecuacion.ok,
      equationTotal: tally.ecuacion.total,
      meanTaskSec: mean(responseTimesSec) ?? -1,
      meanRecallSec: mean(recallTimes) ?? -1,
      levelReached,
    },
  };
}
