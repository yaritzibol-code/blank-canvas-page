/**
 * AON · Coincidencia de figuras (spec 5.4 «Figuras iguales»).
 *
 * Dos figuras cambian a intervalo fijo; el usuario confirma (Espacio o
 * «IGUAL») sólo cuando son EXACTAMENTE iguales en forma y orientación.
 *
 * Cada figura es un polígono (coordenadas en una caja de 100 × 100 centrada
 * en 0,0, radio ≤ 42, así cualquier rotación cabe en el panel) más una
 * rotación en grados y un posible espejo horizontal. La igualdad se decide
 * geométricamente (`sameOutline`) comparando los contornos transformados,
 * de modo que una «diferencia» nunca puede ser invisible (p. ej. rotar 90°
 * un cuadrado) y una coincidencia siempre es idéntica.
 */
import { deriveSeed, mulberry32, pick, shuffle, type Rng } from "@/modules/compass/rng";
import { byLevel, examLevelAt } from "./levels";
import type { AonLevel } from "./types";

export type Pt = readonly [number, number];

function regular(n: number, r: number, phaseDeg = -90): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const a = ((phaseDeg + (360 / n) * i) * Math.PI) / 180;
    return [r * Math.cos(a), r * Math.sin(a)] as const;
  });
}

function star(points: number, outer: number, inner: number): Pt[] {
  return Array.from({ length: points * 2 }, (_, i) => {
    const r = i % 2 === 0 ? outer : inner;
    const a = ((-90 + (180 / points) * i) * Math.PI) / 180;
    return [r * Math.cos(a), r * Math.sin(a)] as const;
  });
}

/** Biblioteca de figuras (polígonos simples, y hacia abajo). */
export const SHAPES = {
  tri: regular(3, 38),
  square: [
    [-28, -28],
    [28, -28],
    [28, 28],
    [-28, 28],
  ],
  circle: regular(36, 32),
  hex: regular(6, 36),
  pent: regular(5, 36),
  star5: star(5, 40, 17),
  star6: star(6, 40, 19),
  cross: [
    [-9, -34],
    [9, -34],
    [9, -9],
    [34, -9],
    [34, 9],
    [9, 9],
    [9, 34],
    [-9, 34],
    [-9, 9],
    [-34, 9],
    [-34, -9],
    [-9, -9],
  ],
  arrow: [
    [0, -38],
    [22, -4],
    [6, -4],
    [6, 36],
    [-6, 36],
    [-6, -4],
    [-22, -4],
  ],
  arrowSlim: [
    [0, -38],
    [16, -8],
    [6, -8],
    [6, 36],
    [-6, 36],
    [-6, -8],
    [-16, -8],
  ],
  lshape: [
    [-20, -34],
    [-6, -34],
    [-6, 20],
    [22, 20],
    [22, 34],
    [-20, 34],
  ],
  lshort: [
    [-20, -34],
    [-6, -34],
    [-6, 20],
    [14, 20],
    [14, 34],
    [-20, 34],
  ],
  flag: [
    [-18, -36],
    [22, -36],
    [22, -8],
    [-10, -8],
    [-10, 36],
    [-18, 36],
  ],
  pennant: [
    [-18, -36],
    [24, -22],
    [-10, -8],
    [-10, 36],
    [-18, 36],
  ],
  chevron: [
    [0, -34],
    [32, -2],
    [32, 16],
    [0, -16],
    [-32, 16],
    [-32, -2],
  ],
  tshape: [
    [-30, -30],
    [30, -30],
    [30, -16],
    [7, -16],
    [7, 34],
    [-7, 34],
    [-7, -16],
    [-30, -16],
  ],
  house: [
    [0, -36],
    [27, -10],
    [27, 30],
    [-27, 30],
    [-27, -10],
  ],
  trap: [
    [-26, -24],
    [10, -24],
    [30, 24],
    [-26, 24],
  ],
  bolt: [
    [6, -38],
    [-20, 4],
    [-2, 4],
    [-8, 38],
    [20, -6],
    [2, -6],
  ],
  zshape: [
    [-34, -22],
    [11, -22],
    [11, 0],
    [34, 0],
    [34, 22],
    [-11, 22],
    [-11, 0],
    [-34, 0],
  ],
  notchA: [
    [-28, -28],
    [8, -28],
    [8, -14],
    [18, -14],
    [18, -28],
    [28, -28],
    [28, 28],
    [-28, 28],
  ],
  notchB: [
    [-28, -28],
    [6, -28],
    [6, -10],
    [18, -10],
    [18, -28],
    [28, -28],
    [28, 28],
    [-28, 28],
  ],
} satisfies Record<string, readonly Pt[]>;

export type ShapeId = keyof typeof SHAPES;

export interface Figure {
  shape: ShapeId;
  /** Grados en sentido horario (múltiplos de 45). */
  rot: number;
  /** Espejo horizontal aplicado antes de rotar. */
  mirror: boolean;
}

/** Tipo de estímulo: coincidencia o el tipo de diferencia. */
export type FigKind = "match" | "shape" | "rotation" | "mirror" | "twin";

export interface FigStim {
  index: number;
  startSec: number;
  durSec: number;
  level: AonLevel;
  left: Figure;
  right: Figure;
  match: boolean;
  kind: FigKind;
}

/** Contorno transformado (espejo → rotación), redondeado a 1e-3. */
export function outline(f: Figure): Pt[] {
  const pts = SHAPES[f.shape];
  const a = (f.rot * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const r = (v: number) => Math.round(v * 1000) / 1000 + 0;
  return pts.map(([x0, y]) => {
    const x = f.mirror ? -x0 : x0;
    return [r(x * c - y * s), r(x * s + y * c)] as const;
  });
}

/** SVG `points` de una figura. */
export function svgPoints(f: Figure): string {
  return outline(f)
    .map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" ");
}

/**
 * Igualdad geométrica exacta de dos figuras: mismo polígono como secuencia
 * cíclica de vértices (cualquier vértice inicial, en cualquier sentido).
 */
export function sameOutline(a: Figure, b: Figure): boolean {
  const pa = outline(a);
  const pb = outline(b);
  if (pa.length !== pb.length) return false;
  const n = pa.length;
  const eq = (p: Pt, q: Pt) => Math.abs(p[0] - q[0]) < 0.01 && Math.abs(p[1] - q[1]) < 0.01;
  for (let off = 0; off < n; off++) {
    let fwd = true;
    let rev = true;
    for (let i = 0; i < n && (fwd || rev); i++) {
      if (fwd && !eq(pa[i], pb[(off + i) % n])) fwd = false;
      if (rev && !eq(pa[i], pb[(off - i + n * 2) % n])) rev = false;
    }
    if (fwd || rev) return true;
  }
  return false;
}

/**
 * Orden de simetría rotacional de cada figura (0 = círculo: cualquier giro
 * es invisible). Sirve para descartar «diferencias» de orientación que no se
 * perciben, p. ej. una estrella de 5 puntas girada 90° sólo se inclina 18°.
 */
export const SYMMETRY: Record<ShapeId, number> = {
  tri: 3,
  square: 4,
  circle: 0,
  hex: 6,
  pent: 5,
  star5: 5,
  star6: 6,
  cross: 4,
  arrow: 1,
  arrowSlim: 1,
  lshape: 1,
  lshort: 1,
  flag: 1,
  pennant: 1,
  chevron: 1,
  tshape: 1,
  house: 1,
  trap: 1,
  bolt: 1,
  zshape: 2,
  notchA: 1,
  notchB: 1,
};

/** Giro mínimo (°) para que dos orientaciones de la misma figura se distingan. */
export const MIN_VISIBLE_ROT = 30;

/** Ángulo aparente entre dos orientaciones de una figura, según su simetría. */
export function visibleRotation(shape: ShapeId, deltaDeg: number): number {
  const n = SYMMETRY[shape];
  if (n === 0) return 0;
  const period = 360 / n;
  const m = ((deltaDeg % period) + period) % period;
  return Math.min(m, period - m);
}

/**
 * Diferencia perceptible: distinta forma o espejo con contorno distinto, o la
 * misma figura girada al menos MIN_VISIBLE_ROT grados aparentes.
 */
export function visiblyDifferent(a: Figure, b: Figure): boolean {
  if (sameOutline(a, b)) return false;
  if (a.shape === b.shape && a.mirror === b.mirror) {
    return visibleRotation(a.shape, b.rot - a.rot) >= MIN_VISIBLE_ROT;
  }
  return true;
}

/** Intervalo entre cambios (s) por nivel: 1.5 · 1.3 · 1.1 · 0.9 · 0.8 · reto 0.7. */
export const FIGURAS_INTERVALS = [1.5, 1.3, 1.1, 0.9, 0.8, 0.7] as const;

export function figurasInterval(level: number): number {
  return byLevel(FIGURAS_INTERVALS, level);
}

interface LevelDef {
  pool: readonly ShapeId[];
  /** Rotaciones base permitidas (grados). */
  rots: readonly number[];
  /** Pesos de los tipos de diferencia en los estímulos distintos. */
  kinds: readonly (readonly [Exclude<FigKind, "match">, number])[];
  /** Figuras base con espejo al azar (niveles sutiles). */
  mirrorBase: boolean;
}

const BASIC: readonly ShapeId[] = ["tri", "square", "circle", "star5", "cross", "hex"];
const L2: readonly ShapeId[] = [...BASIC, "arrow", "lshape", "flag", "chevron", "house"];
const L3: readonly ShapeId[] = [...L2, "tshape", "trap", "bolt", "pent"];
const L4: readonly ShapeId[] = [...L3, "zshape", "pennant", "notchA"];
const R90 = [0, 90, 180, 270] as const;
const R45 = [0, 45, 90, 135, 180, 225, 270, 315] as const;

/** Pares casi idénticos para el nivel 5 y el reto final. */
export const TWINS: readonly (readonly [ShapeId, ShapeId])[] = [
  ["star5", "star6"],
  ["arrow", "arrowSlim"],
  ["lshape", "lshort"],
  ["notchA", "notchB"],
  ["flag", "pennant"],
  ["hex", "pent"],
];
/** Figuras quirales: su espejo no equivale a ninguna rotación. */
const CHIRAL: readonly ShapeId[] = [
  "lshape",
  "lshort",
  "flag",
  "pennant",
  "trap",
  "bolt",
  "zshape",
  "notchA",
  "notchB",
];

const LEVELS: readonly [LevelDef, LevelDef, LevelDef, LevelDef, LevelDef, LevelDef] = [
  { pool: BASIC, rots: [0], kinds: [["shape", 1]], mirrorBase: false },
  {
    pool: L2,
    rots: R90,
    kinds: [
      ["shape", 0.5],
      ["rotation", 0.5],
    ],
    mirrorBase: false,
  },
  {
    pool: L3,
    rots: R90,
    kinds: [
      ["shape", 0.4],
      ["rotation", 0.6],
    ],
    mirrorBase: false,
  },
  {
    pool: L4,
    rots: R45,
    kinds: [
      ["shape", 0.3],
      ["rotation", 0.7],
    ],
    mirrorBase: false,
  },
  {
    pool: L4,
    rots: R90,
    kinds: [
      ["mirror", 0.35],
      ["twin", 0.35],
      ["rotation", 0.3],
    ],
    mirrorBase: true,
  },
  {
    pool: L4,
    rots: R45,
    kinds: [
      ["mirror", 0.4],
      ["twin", 0.4],
      ["rotation", 0.2],
    ],
    mirrorBase: true,
  },
];

function weighted<T>(rng: Rng, items: readonly (readonly [T, number])[]): T {
  const total = items.reduce((a, [, w]) => a + w, 0);
  let x = rng() * total;
  for (const [v, w] of items) {
    x -= w;
    if (x <= 0) return v;
  }
  return items[items.length - 1][0];
}

function baseFigure(rng: Rng, def: LevelDef, shapes: readonly ShapeId[] = def.pool): Figure {
  return {
    shape: pick(rng, shapes),
    rot: pick(rng, def.rots),
    mirror: def.mirrorBase && rng() < 0.5,
  };
}

/** Par distinto del tipo pedido (null si la figura base no admite ese tipo). */
function differentPair(
  rng: Rng,
  level: number,
  kind: Exclude<FigKind, "match">,
): [Figure, Figure] | null {
  const def = byLevel(LEVELS, level);
  const subtle = level >= 5;
  switch (kind) {
    case "shape": {
      const a = baseFigure(rng, def);
      const others = def.pool.filter((s) => s !== a.shape);
      return [a, { ...a, shape: pick(rng, others) }];
    }
    case "rotation": {
      const a = baseFigure(rng, def);
      // Sutil: sólo ±45° (o ±90° si el nivel no usa 45°); si no, cualquier otra rotación permitida.
      const deltas = subtle
        ? def.rots.includes(45)
          ? [45, -45]
          : [90, -90]
        : def.rots.filter((r) => r !== 0);
      const rot = (((a.rot + pick(rng, deltas)) % 360) + 360) % 360;
      return [a, { ...a, rot }];
    }
    case "mirror": {
      const a = baseFigure(rng, def, CHIRAL);
      return [a, { ...a, mirror: !a.mirror }];
    }
    case "twin": {
      const [s1, s2] = pick(rng, TWINS);
      const swap = rng() < 0.5;
      const a: Figure = {
        shape: swap ? s2 : s1,
        rot: pick(rng, def.rots),
        mirror: def.mirrorBase && rng() < 0.5,
      };
      return [a, { ...a, shape: swap ? s1 : s2 }];
    }
  }
}

/**
 * Genera el par de un estímulo. Garantías (verificadas en tests):
 *  - match: ambas figuras idénticas (misma forma, rotación y espejo);
 *  - distinto: `visiblyDifferent` (contorno distinto y, si sólo cambia la
 *    orientación, al menos 30° aparentes según la simetría de la figura).
 * `prevLeft` evita que la figura izquierda repita la del estímulo anterior
 * (así el cambio siempre se percibe).
 */
export function figurasPair(
  rng: Rng,
  level: number,
  match: boolean,
  prevLeft?: Figure,
): { left: Figure; right: Figure; kind: FigKind } {
  const def = byLevel(LEVELS, level);
  for (let attempt = 0; attempt < 80; attempt++) {
    if (match) {
      const a = baseFigure(rng, def);
      if (prevLeft && !visiblyDifferent(a, prevLeft)) continue;
      // Lado y orden de los objetos no importan: right es una copia exacta.
      return { left: a, right: { ...a }, kind: "match" };
    }
    const kind = weighted(rng, def.kinds);
    const pair = differentPair(rng, level, kind);
    if (!pair) continue;
    const [p, q] = rng() < 0.5 ? pair : [pair[1], pair[0]];
    if (!visiblyDifferent(p, q)) continue;
    if (prevLeft && !visiblyDifferent(p, prevLeft)) continue;
    return { left: p, right: q, kind };
  }
  // Respaldo determinista que siempre difiere.
  return match
    ? {
        left: { shape: "star5", rot: 0, mirror: false },
        right: { shape: "star5", rot: 0, mirror: false },
        kind: "match",
      }
    : {
        left: { shape: "tri", rot: 0, mirror: false },
        right: { shape: "square", rot: 0, mirror: false },
        kind: "shape",
      };
}

export const MATCH_PER_BLOCK = 3;
export const BLOCK = 10;
export const MAX_MATCH_RUN = 3;
export const MAX_NONMATCH_RUN = 8;

/**
 * Secuencia de coincidencias: bloques de 10 con exactamente 3 coincidencias
 * (30 %) en posiciones al azar, sin más de 3 coincidencias seguidas ni más de
 * 8 distintas seguidas, y el primer estímulo nunca es coincidencia.
 */
export function matchFlags(rng: Rng, n: number): boolean[] {
  const out: boolean[] = [];
  const runOk = (seq: boolean[]) => {
    let mr = 0;
    let nr = 0;
    for (const m of seq) {
      mr = m ? mr + 1 : 0;
      nr = m ? 0 : nr + 1;
      if (mr > MAX_MATCH_RUN || nr > MAX_NONMATCH_RUN) return false;
    }
    return seq[0] !== true;
  };
  const template = Array.from({ length: BLOCK }, (_, i) => i < MATCH_PER_BLOCK);
  while (out.length < n) {
    let block = shuffle(rng, template);
    for (let t = 0; t < 60 && !runOk([...out, ...block]); t++) block = shuffle(rng, template);
    out.push(...block);
  }
  return out.slice(0, n);
}

/** Inicio del primer estímulo (pausa breve para ubicarse). */
export const LEAD_IN_SEC = 0.6;

/**
 * Cronograma determinista de una sesión continua de `sessionSec` segundos.
 * Practice: nivel fijo. Exam: nivel por fracción de tiempo transcurrido
 * (`examLevelAt`) → 1..5 y reto final. Sólo entran estímulos que terminan
 * dentro de la sesión.
 */
export function buildFigurasSchedule(
  seed: number,
  mode: "practice" | "exam",
  level: number,
  sessionSec: number,
): FigStim[] {
  const rng = mulberry32(deriveSeed(seed, 0xf16a));
  const flags = matchFlags(rng, Math.ceil(sessionSec / 0.7) + BLOCK);
  const out: FigStim[] = [];
  let t = LEAD_IN_SEC;
  const fixed = Math.max(1, Math.min(5, Math.round(level) || 1)) as AonLevel;
  for (let i = 0; ; i++) {
    const lv = mode === "exam" ? examLevelAt(t / sessionSec) : fixed;
    const dur = figurasInterval(lv);
    if (t + dur > sessionSec + 1e-9) break;
    const match = flags[i];
    const { left, right, kind } = figurasPair(rng, lv, match, out[i - 1]?.left);
    out.push({ index: i, startSec: t, durSec: dur, level: lv, left, right, match, kind });
    t = Math.round((t + dur) * 1000) / 1000;
  }
  return out;
}

/**
 * Margen (s) en que una pulsación al inicio del estímulo siguiente todavía
 * cuenta para la coincidencia anterior. Regla:
 *  1. La pulsación se asigna al estímulo visible.
 *  2. Excepción: si ocurre en los primeros 150 ms y el estímulo anterior era
 *     una coincidencia aún sin respuesta, cuenta (tarde) para ese.
 *  3. Sólo cuenta la primera pulsación por estímulo; las repetidas se ignoran.
 *  4. Antes del primer estímulo no cuenta nada; tras el último, sólo dentro del margen.
 */
export const GRACE_SEC = 0.15;

export function attributePress(
  schedule: readonly FigStim[],
  tSec: number,
  responded: ReadonlySet<number>,
): number | null {
  if (schedule.length === 0 || tSec < schedule[0].startSec) return null;
  let i = schedule.findIndex((s) => tSec >= s.startSec && tSec < s.startSec + s.durSec);
  if (i < 0) {
    const last = schedule[schedule.length - 1];
    const end = last.startSec + last.durSec;
    if (tSec >= end && tSec < end + GRACE_SEC && last.match && !responded.has(last.index))
      return last.index;
    if (tSec >= end) return null;
    // Hueco por redondeo: el estímulo más reciente que ya empezó.
    i = schedule.reduce((acc, s, k) => (s.startSec <= tSec ? k : acc), 0);
  }
  const cur = schedule[i];
  if (i > 0 && tSec - cur.startSec < GRACE_SEC) {
    const prev = schedule[i - 1];
    if (prev.match && !responded.has(prev.index)) return prev.index;
  }
  if (responded.has(cur.index)) return null;
  return cur.index;
}

export interface FigTally {
  shown: number;
  hits: number;
  misses: number;
  falseAlarms: number;
  correctRejections: number;
  hitRts: number[];
}

/**
 * Cuenta resultados de los estímulos ya cerrados (terminados hace más de
 * GRACE_SEC o respondidos) hasta `untilSec`.
 */
export function tallyFiguras(
  schedule: readonly FigStim[],
  presses: ReadonlyMap<number, number>,
  untilSec: number,
): FigTally {
  const t: FigTally = {
    shown: 0,
    hits: 0,
    misses: 0,
    falseAlarms: 0,
    correctRejections: 0,
    hitRts: [],
  };
  for (const s of schedule) {
    const closed = s.startSec + s.durSec + GRACE_SEC <= untilSec + 1e-9;
    const pressedAt = presses.get(s.index);
    if (!closed && pressedAt === undefined) continue;
    t.shown++;
    if (s.match) {
      if (pressedAt !== undefined) {
        t.hits++;
        t.hitRts.push(pressedAt - s.startSec);
      } else t.misses++;
    } else if (pressedAt !== undefined) t.falseAlarms++;
    else t.correctRejections++;
  }
  return t;
}

/* ── Tutorial: estímulos escritos a mano, lentos (2 s), fuera del generador ── */

const F = (shape: ShapeId, rot = 0, mirror = false): Figure => ({ shape, rot, mirror });

const TUTORIAL_PAIRS: [Figure, Figure, FigKind][] = [
  [F("tri"), F("square"), "shape"],
  [F("star5"), F("star5"), "match"],
  [F("arrow"), F("arrow", 90), "rotation"],
  [F("circle"), F("hex"), "shape"],
  [F("cross"), F("cross"), "match"],
  [F("flag"), F("flag", 0, true), "mirror"],
  [F("chevron"), F("chevron", 180), "rotation"],
  [F("house"), F("house"), "match"],
  [F("star5"), F("star6"), "twin"],
  [F("lshape", 90), F("lshape", 90), "match"],
  [F("tshape"), F("tshape", 270), "rotation"],
];

export const FIGURAS_TUTORIAL_INTERVAL = 2;

export const FIGURAS_TUTORIAL: FigStim[] = TUTORIAL_PAIRS.map(([left, right, kind], i) => ({
  index: i,
  startSec: LEAD_IN_SEC + i * FIGURAS_TUTORIAL_INTERVAL,
  durSec: FIGURAS_TUTORIAL_INTERVAL,
  level: 1,
  left,
  right,
  match: kind === "match",
  kind,
}));

export const KIND_LABEL: Record<FigKind, string> = {
  match: "Coincidencia",
  shape: "Forma distinta",
  rotation: "Orientación distinta",
  mirror: "Imagen en espejo",
  twin: "Figura casi idéntica",
};

export function figurasLevelLabel(level: number): string {
  return level >= 6 ? "Reto final" : `Nivel ${level}`;
}
