/**
 * AON · Razonamiento (matrices progresivas tipo Raven) — generador y verificador.
 *
 * Cada reactivo es una matriz de 3 × 3: las ocho primeras casillas siguen una o
 * varias reglas (por filas, por columnas o en diagonal) y la casilla [3,3] se
 * oculta con «?». El usuario elige la figura que falta entre 4-6 opciones del
 * mismo estilo visual; sólo una cumple todas las reglas.
 *
 * Modelo: una casilla (`RzCell`) es un vector de atributos visuales — forma,
 * cantidad, tamaño, relleno, orientación/espejo, posición de un punto en el
 * borde y trazos (segmentos) para las operaciones lógicas. Cada regla
 * (`Comp`) controla uno o dos atributos; las demás quedan constantes.
 *
 * Familias de reglas:
 *  - Progresión de cantidad (1 → 2 → 3 figuras, líneas o puntos).
 *  - Rotación (pasos de 45°, 90° o 135°), traslación de un punto alrededor de
 *    la casilla y reflejo en espejo (izquierda↔derecha / arriba↔abajo).
 *  - Cambio de atributo: forma, tamaño o relleno (vacío, sombreado, sólido),
 *    en progresión o distribuidos «uno de cada» en diagonal (cuadrado latino).
 *  - Operaciones lógicas: adición (1.ª + 2.ª = 3.ª, en puntos o trazos),
 *    sustracción y cancelación (se eliminan los trazos repetidos, XOR).
 *
 * Garantías (deterministas por seed):
 *  1. Las casillas se normalizan por simetría (un cuadrado girado 90° es el
 *     mismo cuadrado; uno girado 45° es un rombo; un círculo no tiene giro…),
 *     así dos casillas con la misma clave se ven idénticas y viceversa.
 *  2. Un verificador independiente prueba, atributo por atributo, una batería
 *     de reglas candidatas (constante, por fila/columna, diagonal, latino,
 *     progresión, suma/resta, operaciones de bits, reflejo) contra las ocho
 *     casillas visibles. Todas las reglas que encajan deben predecir el MISMO
 *     valor para la casilla oculta y esa predicción debe ser la respuesta; si
 *     no, la matriz se descarta y se genera otra.
 *  3. Las opciones son distintas entre sí (por clave visual) y los
 *     distractores son «casi aciertos»: rompen exactamente una regla
 *     (copiar la casilla vecina, un paso de más o de menos, otro relleno, la
 *     operación lógica equivocada…); en niveles altos se agregan dobles.
 */
import { deriveSeed, mulberry32, pick, randInt, shuffle, type Rng } from "@/modules/compass/rng";
import { levelName } from "./levels";
import { fmtSec, mean, pct, tallyRow } from "./report";
import type { AonBreakdownRow, AonLevel, AonMetric, AonOutcome } from "./types";

// ── Modelo de casilla ────────────────────────────────────────────────────

export type RzShape =
  "circle" | "square" | "triangle" | "diamond" | "arrow" | "flag" | "bar" | "dot";

export const RZ_SHAPES: readonly RzShape[] = [
  "circle",
  "square",
  "triangle",
  "diamond",
  "arrow",
  "flag",
  "bar",
  "dot",
];

export const RZ_SHAPE_NAMES: Record<RzShape, { one: string; many: string }> = {
  circle: { one: "círculo", many: "círculos" },
  square: { one: "cuadrado", many: "cuadrados" },
  triangle: { one: "triángulo", many: "triángulos" },
  diamond: { one: "rombo", many: "rombos" },
  arrow: { one: "flecha", many: "flechas" },
  flag: { one: "banderín", many: "banderines" },
  bar: { one: "línea", many: "líneas" },
  dot: { one: "punto", many: "puntos" },
};

export const RZ_FILL_NAMES = ["vacío", "sombreado", "sólido"] as const;
export const RZ_SIZE_NAMES = ["pequeño", "mediano", "grande"] as const;

/** Cantidad máxima de figuras en una casilla (hay disposición para 1-6). */
export const RZ_MAX_COUNT = 6;

/** Segmentos de trazo (máscara de 8 bits) para las operaciones lógicas. */
export const RZ_SEGMENTS = [
  "top",
  "right",
  "bottom",
  "left",
  "diag-down",
  "diag-up",
  "h-mid",
  "v-mid",
] as const;

export interface RzCell {
  /** Figura central; null = sin figura (casillas sólo de trazos). */
  shape: RzShape | null;
  /** Copias de la figura (1-6; 0 si no hay figura). */
  count: number;
  /** 0 pequeño · 1 mediano · 2 grande (relativo a la disposición). */
  size: number;
  /** 0 vacío · 1 sombreado · 2 sólido. */
  fill: number;
  /** Giro en pasos de 45° en sentido horario (0-7). */
  rot: number;
  /** Espejo izquierda↔derecha aplicado antes del giro. */
  mirror: boolean;
  /** Punto en el borde: -1 ninguno; 0-7 en sentido horario desde arriba-izquierda. */
  marker: number;
  /** Máscara de trazos (bits de `RZ_SEGMENTS`). */
  strokes: number;
}

const BLANK: RzCell = {
  shape: null,
  count: 0,
  size: 2,
  fill: 0,
  rot: 0,
  mirror: false,
  marker: -1,
  strokes: 0,
};

const mod8 = (n: number) => ((n % 8) + 8) % 8;

/**
 * Forma canónica según las simetrías de cada figura: dos casillas con la misma
 * normalización se dibujan idénticas.
 */
export function normalizeCell(input: RzCell): RzCell {
  const c: RzCell = { ...input, rot: mod8(input.rot), strokes: input.strokes & 0xff };
  if (c.marker < 0 || c.marker > 7) c.marker = -1;
  if (c.shape === null || c.count <= 0) {
    return { ...c, shape: null, count: 0, size: 2, fill: 0, rot: 0, mirror: false };
  }
  switch (c.shape) {
    case "circle":
      c.rot = 0;
      c.mirror = false;
      break;
    case "dot":
      c.rot = 0;
      c.mirror = false;
      c.size = 2;
      c.fill = 2;
      break;
    case "square":
    case "diamond":
      // Un cuadrado girado 45° es un rombo (y viceversa); simetría de 90°.
      if (c.rot % 2 === 1) c.shape = c.shape === "square" ? "diamond" : "square";
      c.rot = 0;
      c.mirror = false;
      break;
    case "bar":
      // Haz de líneas paralelas centrado: simetría de 180° y de espejo.
      if (c.mirror) c.rot = mod8(8 - c.rot);
      c.mirror = false;
      c.rot %= 4;
      c.fill = 0;
      break;
    case "triangle":
    case "arrow":
      // Simétricas respecto de su eje: el espejo equivale a girar al revés.
      if (c.mirror) c.rot = mod8(8 - c.rot);
      c.mirror = false;
      break;
    case "flag":
      // Sin simetrías: giro y espejo se conservan.
      break;
  }
  return c;
}

/** Clave visual de una casilla (igual clave ⇔ mismo dibujo). */
export function cellKey(cell: RzCell): string {
  const c = normalizeCell(cell);
  return [
    c.shape ?? "-",
    c.count,
    c.size,
    c.fill,
    c.rot,
    c.mirror ? 1 : 0,
    c.marker,
    c.strokes,
  ].join("|");
}

const MARKER_NAMES = [
  "arriba a la izquierda",
  "arriba",
  "arriba a la derecha",
  "a la derecha",
  "abajo a la derecha",
  "abajo",
  "abajo a la izquierda",
  "a la izquierda",
] as const;

/** Descripción breve en español de una casilla (lectores de pantalla). */
export function describeCell(cell: RzCell): string {
  const c = normalizeCell(cell);
  const parts: string[] = [];
  if (c.shape !== null) {
    const n = RZ_SHAPE_NAMES[c.shape];
    parts.push(`${c.count} ${c.count === 1 ? n.one : n.many}`);
    if (c.shape !== "dot" && c.shape !== "bar") parts.push(`relleno ${RZ_FILL_NAMES[c.fill]}`);
    if (c.shape !== "dot") parts.push(`tamaño ${RZ_SIZE_NAMES[c.size]}`);
    if (c.rot) parts.push(`girado ${c.rot * 45}°`);
    if (c.mirror) parts.push("en espejo");
  }
  if (c.strokes) {
    const n = popcount(c.strokes);
    parts.push(`${n} ${n === 1 ? "trazo" : "trazos"}`);
  }
  if (c.marker >= 0) parts.push(`punto ${MARKER_NAMES[c.marker]}`);
  return parts.join(", ");
}

/** Espejo izquierda↔derecha / arriba↔abajo de una orientación (rot, mirror). */
function poseLR(rot: number, mirror: boolean): [number, boolean] {
  return [mod8(8 - rot), !mirror];
}
function poseUD(rot: number, mirror: boolean): [number, boolean] {
  return [mod8(4 - rot), !mirror];
}
/** Espejo izquierda↔derecha de la posición del punto del borde. */
function markerLR(p: number): number {
  return mod8(2 - p);
}

// ── Verificador: reglas candidatas por atributo ──────────────────────────

type AttrKind = "shape" | "count" | "size" | "fill" | "pose" | "marker" | "strokes";
const ATTRS: readonly AttrKind[] = ["shape", "count", "size", "fill", "pose", "marker", "strokes"];

function attrValue(c: RzCell, a: AttrKind): number {
  switch (a) {
    case "shape":
      return c.shape === null ? -1 : RZ_SHAPES.indexOf(c.shape);
    case "count":
      return c.count;
    case "size":
      return c.size;
    case "fill":
      return c.fill;
    case "pose":
      return c.rot + (c.mirror ? 8 : 0);
    case "marker":
      return c.marker;
    case "strokes":
      return c.strokes;
  }
}

type G = readonly number[];
const V = (g: G, r: number, c: number) => g[r * 3 + c];
const transpose = (g: G): number[] =>
  [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => V(g, i % 3, (i / 3) | 0));

/** Reglas «por fila» (la columna se obtiene trasponiendo). Devuelven la predicción o null. */
type LineRule = (g: G) => number | null;

const lineConst: LineRule = (g) => {
  for (const r of [0, 1]) if (V(g, r, 0) !== V(g, r, 1) || V(g, r, 1) !== V(g, r, 2)) return null;
  return V(g, 2, 0) === V(g, 2, 1) ? V(g, 2, 0) : null;
};

function lineProg(cyclic: boolean): LineRule {
  return (g) => {
    const norm = (n: number) => (cyclic ? mod8(n) : n);
    const d = norm(V(g, 0, 1) - V(g, 0, 0));
    for (const r of [0, 1, 2]) {
      for (const c of r < 2 ? [1, 2] : [1]) {
        if (norm(V(g, r, c) - V(g, r, c - 1)) !== d) return null;
      }
    }
    return norm(V(g, 2, 1) + d);
  };
}

function lineOp(op: (a: number, b: number) => number): LineRule {
  return (g) => {
    for (const r of [0, 1]) if (op(V(g, r, 0), V(g, r, 1)) !== V(g, r, 2)) return null;
    return op(V(g, 2, 0), V(g, 2, 1));
  };
}

const lineReflect: LineRule = (g) => {
  const dec = (v: number): [number, boolean] => [v % 8, v >= 8];
  const enc = ([r, m]: [number, boolean]) => r + (m ? 8 : 0);
  for (const r of [0, 1, 2]) {
    const p = dec(V(g, r, 0));
    if (enc(poseLR(...p)) !== V(g, r, 1)) return null;
    if (r < 2 && enc(poseUD(...p)) !== V(g, r, 2)) return null;
  }
  return enc(poseUD(...dec(V(g, 2, 0))));
};

/** Todas iguales. */
const allSame = (g: G): number | null => (g.slice(0, 8).every((v) => v === g[0]) ? g[0] : null);

/** Constante en las diagonales «↘» (v depende de columna − fila). */
const diagConst = (g: G): number | null => {
  if (V(g, 0, 1) !== V(g, 1, 2) || V(g, 1, 0) !== V(g, 2, 1)) return null;
  return V(g, 0, 0) === V(g, 1, 1) ? V(g, 0, 0) : null;
};

/** Cuadrado latino: cada fila y columna tiene una vez cada uno de tres valores. */
const latin = (g: G): number | null => {
  const S = new Set([V(g, 0, 0), V(g, 0, 1), V(g, 0, 2)]);
  if (S.size !== 3) return null;
  const same = (vals: number[]) =>
    new Set(vals).size === vals.length && vals.every((v) => S.has(v));
  if (!same([V(g, 1, 0), V(g, 1, 1), V(g, 1, 2)])) return null;
  if (!same([V(g, 0, 0), V(g, 1, 0), V(g, 2, 0)])) return null;
  if (!same([V(g, 0, 1), V(g, 1, 1), V(g, 2, 1)])) return null;
  if (!same([V(g, 2, 0), V(g, 2, 1)]) || !same([V(g, 0, 2), V(g, 1, 2)])) return null;
  const rowMiss = [...S].find((v) => v !== V(g, 2, 0) && v !== V(g, 2, 1));
  const colMiss = [...S].find((v) => v !== V(g, 0, 2) && v !== V(g, 1, 2));
  return rowMiss !== undefined && rowMiss === colMiss ? rowMiss : null;
};

const BIT_OPS: ((a: number, b: number) => number)[] = [
  (a, b) => a | b,
  (a, b) => a ^ b,
  (a, b) => a & b,
  (a, b) => a & ~b & 0xff,
  (a, b) => b & ~a & 0xff,
];

/** Predicciones de todas las reglas candidatas que encajan con las 8 casillas. */
function predictAttr(g: G, a: AttrKind): Set<number> {
  const out = new Set<number>();
  const gT = transpose(g);
  const both = (rule: LineRule) => {
    for (const grid of [g, gT]) {
      const p = rule(grid);
      if (p !== null) out.add(p);
    }
  };
  for (const f of [allSame, diagConst, latin]) {
    const p = f(g);
    if (p !== null) out.add(p);
  }
  // La diagonal «↙» es la «↘» de la matriz reflejada; (2,2) no está en ella.
  both(lineConst);
  if (a === "count" || a === "size" || a === "fill") both(lineProg(false));
  if (a === "count") {
    both(lineOp((x, y) => x + y));
    both(lineOp((x, y) => x - y));
  }
  if (a === "marker" && g.slice(0, 8).every((v) => v >= 0)) both(lineProg(true));
  if (a === "pose") {
    const mirrors = new Set(g.slice(0, 8).map((v) => v >= 8));
    if (mirrors.size === 1) {
      const m = g[0] >= 8 ? 8 : 0;
      const rots = g.map((v) => v % 8);
      for (const grid of [rots, transpose(rots)]) {
        const p = lineProg(true)(grid);
        if (p !== null) out.add(p + m);
      }
    }
    both(lineReflect);
  }
  if (a === "strokes") for (const op of BIT_OPS) both(lineOp(op));
  return out;
}

export interface RzCheck {
  ok: boolean;
  /** Atributos con predicción ambigua (varias reglas encajan con respuestas distintas). */
  ambiguous: AttrKind[];
  /** Atributos sin ninguna regla que encaje. */
  unexplained: AttrKind[];
  /** Atributos donde la predicción única no coincide con la respuesta. */
  mismatched: AttrKind[];
}

/**
 * Verifica que las ocho casillas visibles determinen una sola casilla final y
 * que sea `answer`. `cells` tiene 9 entradas; la 9.ª se ignora.
 */
export function checkMatrix(cells: readonly RzCell[], answer: RzCell): RzCheck {
  const norm = cells.map(normalizeCell);
  const ans = normalizeCell(answer);
  const res: RzCheck = { ok: true, ambiguous: [], unexplained: [], mismatched: [] };
  for (const a of ATTRS) {
    const g = norm.map((c) => attrValue(c, a));
    g[8] = Number.NaN;
    const preds = predictAttr(g, a);
    if (preds.size === 0) res.unexplained.push(a);
    else if (preds.size > 1) res.ambiguous.push(a);
    else if ([...preds][0] !== attrValue(ans, a)) res.mismatched.push(a);
  }
  res.ok = !res.ambiguous.length && !res.unexplained.length && !res.mismatched.length;
  return res;
}

// ── Reglas generadoras ───────────────────────────────────────────────────

export type RzFamily =
  | "cantidad"
  | "adicion"
  | "sustraccion"
  | "cancelacion"
  | "rotacion"
  | "traslacion"
  | "reflejo"
  | "relleno"
  | "tamano"
  | "forma";

export const RZ_FAMILY_LABEL: Record<RzFamily, string> = {
  cantidad: "Progresión de cantidad",
  adicion: "Adición de elementos",
  sustraccion: "Sustracción",
  cancelacion: "Cancelación de trazos",
  rotacion: "Rotación",
  traslacion: "Traslación de posición",
  reflejo: "Reflejo (espejo)",
  relleno: "Cambio de relleno",
  tamano: "Cambio de tamaño",
  forma: "Cambio de forma",
};

type Dir = "row" | "col";
type Field = keyof RzCell;

interface Comp {
  family: RzFamily;
  fields: Field[];
  /** Escribe sus atributos en la casilla (r, c). */
  apply: (cell: RzCell, r: number, c: number) => void;
  explain: string;
  /** Variantes de la respuesta que rompen sólo esta regla. */
  misses: (answer: RzCell, grid: readonly RzCell[]) => RzCell[];
}

/** (línea, posición) de la casilla según la dirección de la regla. */
const lp = (dir: Dir, r: number, c: number) => (dir === "row" ? [r, c] : [c, r]);

const lead = (dir: Dir) =>
  dir === "row" ? "En cada fila, de izquierda a derecha," : "En cada columna, de arriba abajo,";
const third = (dir: Dir) =>
  dir === "row" ? "la 3.ª casilla de cada fila" : "la 3.ª casilla de cada columna";

function arrow(vals: readonly (string | number)[]): string {
  return vals.join(" → ");
}

/** Copia de `answer` con un cambio. */
const tweak = (answer: RzCell, patch: Partial<RzCell>): RzCell => ({ ...answer, ...patch });

/** Vecinas que el usuario puede copiar por error: izquierda y arriba de «?». */
const neighbors = (grid: readonly RzCell[]) => [grid[7], grid[5]];

function countComp(rng: Rng, level: number, dir: Dir, noun: string): Comp {
  const step = level >= 4 && rng() < 0.35 ? pick(rng, [2, -2]) : pick(rng, [1, -1]);
  const lineDelta = level >= 2 && Math.abs(step) === 1 ? pick(rng, [0, 1, step > 0 ? 1 : -1]) : 0;
  const val = (line: number, i: number, b: number) => b + lineDelta * line + step * i;
  // Base tal que las nueve cantidades queden entre 1 y RZ_MAX_COUNT.
  const bases = [1, 2, 3, 4, 5, 6].filter((b) =>
    [0, 1, 2].every((line) =>
      [0, 1, 2].every((i) => val(line, i, b) >= 1 && val(line, i, b) <= RZ_MAX_COUNT),
    ),
  );
  const b0 = bases.length ? pick(rng, bases) : step > 0 ? 1 : RZ_MAX_COUNT;
  const n = Math.abs(step);
  return {
    family: "cantidad",
    fields: ["count"],
    apply: (cell, r, c) => {
      const [line, i] = lp(dir, r, c);
      cell.count = val(line, i, b0);
    },
    explain: `${lead(dir)} el número de ${noun} ${step > 0 ? "aumenta" : "disminuye"} de ${n} en ${n} (${arrow([0, 1, 2].map((i) => val(0, i, b0)))}).`,
    misses: (a, grid) =>
      [
        tweak(a, { count: a.count + 1 }),
        tweak(a, { count: a.count - 1 }),
        tweak(a, { count: a.count + step }),
        ...neighbors(grid).map((g) => tweak(a, { count: g.count })),
      ].filter((m) => m.count >= 1 && m.count <= RZ_MAX_COUNT),
  };
}

function countOpComp(rng: Rng, dir: Dir, op: "sum" | "diff", shape: RzShape): Comp {
  const lines = [0, 1, 2].map(() => {
    if (op === "sum") {
      const x = randInt(rng, 1, RZ_MAX_COUNT - 1);
      const y = randInt(rng, 1, RZ_MAX_COUNT - x);
      return [x, y, x + y];
    }
    const x = randInt(rng, 2, RZ_MAX_COUNT);
    const y = randInt(rng, 1, x - 1);
    return [x, y, x - y];
  });
  const names = RZ_SHAPE_NAMES[shape];
  return {
    family: op === "sum" ? "adicion" : "sustraccion",
    fields: ["count"],
    apply: (cell, r, c) => {
      const [line, i] = lp(dir, r, c);
      cell.count = lines[line][i];
    },
    explain:
      op === "sum"
        ? `${third(dir)} reúne los ${names.many} de las dos anteriores: 1.ª + 2.ª = 3.ª (${lines[0][0]} + ${lines[0][1]} = ${lines[0][2]}).`
        : `${third(dir)} tiene los ${names.many} de la 1.ª menos los de la 2.ª (${lines[0][0]} − ${lines[0][1]} = ${lines[0][2]}).`,
    misses: (a) => {
      const [x, y] = lines[2];
      return [
        tweak(a, { count: a.count + 1 }),
        tweak(a, { count: a.count - 1 }),
        tweak(a, { count: op === "sum" ? Math.abs(x - y) : x + y }),
        tweak(a, { count: x }),
        tweak(a, { count: y }),
      ].filter((m) => m.count >= 1 && m.count <= RZ_MAX_COUNT);
    },
  };
}

function rotationComp(rng: Rng, level: number, dir: Dir): Comp {
  const unit = level <= 3 ? 2 : pick(rng, [1, 2, 3]);
  const cw = rng() < 0.6 || level === 1;
  const step = cw ? unit : -unit;
  const b0 = randInt(rng, 0, 7);
  const lineDelta = level >= 2 ? randInt(rng, 0, 7) : 0;
  const val = (line: number, i: number) => mod8(b0 + lineDelta * line + step * i);
  return {
    family: "rotacion",
    fields: ["rot"],
    apply: (cell, r, c) => {
      const [line, i] = lp(dir, r, c);
      cell.rot = val(line, i);
    },
    explain: `${lead(dir)} la figura gira ${unit * 45}° en sentido ${cw ? "horario" : "antihorario"} en cada paso.`,
    misses: (a, grid) => [
      tweak(a, { rot: a.rot + step }),
      tweak(a, { rot: a.rot - step }),
      tweak(a, { rot: a.rot + 4 }),
      tweak(a, { rot: a.rot + 1 }),
      tweak(a, { rot: a.rot - 1 }),
      tweak(a, { rot: mod8(8 - a.rot) }),
      tweak(a, { rot: mod8(8 - a.rot), mirror: !a.mirror }),
      ...neighbors(grid).map((g) => tweak(a, { rot: g.rot })),
    ],
  };
}

function markerComp(rng: Rng, level: number, dir: Dir): Comp {
  const unit = level <= 2 ? 1 : pick(rng, level >= 4 ? [1, 2, 3] : [1, 2]);
  const cw = rng() < 0.6 || level === 1;
  const step = cw ? unit : -unit;
  const b0 = randInt(rng, 0, 7);
  const lineDelta = level >= 2 ? randInt(rng, 0, 7) : 0;
  const val = (line: number, i: number) => mod8(b0 + lineDelta * line + step * i);
  const how = unit === 1 ? "una posición" : unit === 2 ? "dos posiciones" : "tres posiciones";
  return {
    family: "traslacion",
    fields: ["marker"],
    apply: (cell, r, c) => {
      const [line, i] = lp(dir, r, c);
      cell.marker = val(line, i);
    },
    explain: `${lead(dir)} el punto del borde avanza ${how} en sentido ${cw ? "horario" : "antihorario"} alrededor de la casilla.`,
    misses: (a, grid) => [
      tweak(a, { marker: mod8(a.marker + 1) }),
      tweak(a, { marker: mod8(a.marker - 1) }),
      tweak(a, { marker: mod8(a.marker + step) }),
      tweak(a, { marker: mod8(a.marker + 4) }),
      tweak(a, { marker: markerLR(a.marker) }),
      ...neighbors(grid).map((g) => tweak(a, { marker: g.marker })),
    ],
  };
}

function reflectComp(rng: Rng, dir: Dir): Comp {
  const bases = shuffle(rng, [0, 2, 4, 6]).map((rot): [number, boolean] => [rot, rng() < 0.5]);
  const val = (line: number, i: number): [number, boolean] => {
    const p = bases[line];
    return i === 0 ? p : i === 1 ? poseLR(...p) : poseUD(...p);
  };
  return {
    family: "reflejo",
    fields: ["rot", "mirror"],
    apply: (cell, r, c) => {
      const [line, i] = lp(dir, r, c);
      [cell.rot, cell.mirror] = val(line, i);
    },
    explain:
      dir === "row"
        ? "En cada fila, la 2.ª figura es el reflejo en espejo (izquierda ↔ derecha) de la 1.ª y la 3.ª es su reflejo de arriba ↔ abajo."
        : "En cada columna, la figura del centro es el reflejo en espejo (izquierda ↔ derecha) de la de arriba y la de abajo es su reflejo de arriba ↔ abajo.",
    misses: (a) => {
      const p = bases[2];
      const lr = poseLR(...p);
      return [
        tweak(a, { rot: p[0], mirror: p[1] }),
        tweak(a, { rot: lr[0], mirror: lr[1] }),
        tweak(a, { rot: p[0] + 4, mirror: p[1] }),
        tweak(a, { rot: a.rot + 2 }),
        tweak(a, { rot: a.rot - 2 }),
      ];
    },
  };
}

/** Relleno o tamaño: progresión o «uno de cada» en diagonal. */
function ordinalComp(rng: Rng, dir: Dir, field: "fill" | "size", latinMode: boolean): Comp {
  const order = latinMode ? shuffle(rng, [0, 1, 2]) : rng() < 0.6 ? [0, 1, 2] : [2, 1, 0];
  const k = pick(rng, [1, 2]);
  const val = (line: number, i: number) => (latinMode ? order[(i + k * line) % 3] : order[i]);
  const names = field === "fill" ? RZ_FILL_NAMES : RZ_SIZE_NAMES;
  const what = field === "fill" ? "el relleno" : "el tamaño";
  const explain = latinMode
    ? `Cada fila y cada columna tiene ${field === "fill" ? "un relleno" : "un tamaño"} ${names[0]}, uno ${names[1]} y uno ${names[2]} (se repiten en diagonal): falta el que no aparece en la última fila.`
    : `${lead(dir)} ${what} cambia de ${arrow(order.map((o) => names[o]))}.`;
  return {
    family: field === "fill" ? "relleno" : "tamano",
    fields: [field],
    apply: (cell, r, c) => {
      const [line, i] = lp(dir, r, c);
      cell[field] = val(line, i);
    },
    explain,
    misses: (a) =>
      [0, 1, 2]
        .filter((v) => v !== a[field])
        .map((v) => tweak(a, field === "fill" ? { fill: v } : { size: v })),
  };
}

function shapeComp(rng: Rng, set: readonly RzShape[], extra: RzShape): Comp {
  const order = shuffle(rng, set);
  const k = pick(rng, [1, 2]);
  const names = order.map((s) => RZ_SHAPE_NAMES[s].one);
  return {
    family: "forma",
    fields: ["shape"],
    apply: (cell, r, c) => {
      cell.shape = order[(c + k * r) % 3];
    },
    explain: `Cada fila y cada columna contiene una vez ${names[0]}, ${names[1]} y ${names[2]} (se repiten en diagonal): la forma que falta completa el trío.`,
    misses: (a) => [
      ...order.filter((s) => s !== a.shape).map((s) => tweak(a, { shape: s })),
      tweak(a, { shape: extra }),
    ],
  };
}

function popcount(m: number): number {
  let n = 0;
  for (let x = m; x; x &= x - 1) n++;
  return n;
}

function randomMask(rng: Rng, min: number, max: number): number {
  const n = randInt(rng, min, max);
  return shuffle(rng, [0, 1, 2, 3, 4, 5, 6, 7])
    .slice(0, n)
    .reduce((m, b) => m | (1 << b), 0);
}

function logicComp(rng: Rng, level: number, dir: Dir, op: "or" | "xor" | "diff"): Comp {
  const f = op === "or" ? BIT_OPS[0] : op === "xor" ? BIT_OPS[1] : BIT_OPS[3];
  const lines = [0, 1, 2].map(() => {
    for (let t = 0; t < 200; t++) {
      const a = randomMask(rng, 2, level >= 4 ? 4 : 3);
      const b = randomMask(rng, 2, level >= 4 ? 4 : 3);
      const both = a & b;
      const res = f(a, b);
      if (a === b || res === 0 || res === a || res === b) continue;
      if (op === "or" && (both === a || both === b)) continue;
      if ((op === "xor" || op === "diff") && both === 0) continue;
      if (popcount(res) > 6) continue;
      return [a, b, res];
    }
    return [0b00000011, 0b00000110, f(0b00000011, 0b00000110)];
  });
  const explain =
    op === "or"
      ? `${lead(dir)} ${third(dir)} superpone los trazos de las dos primeras (adición: 1.ª + 2.ª = 3.ª).`
      : op === "xor"
        ? `${lead(dir)} se superponen las dos primeras casillas y los trazos que se repiten en ambas se eliminan (cancelación).`
        : `${lead(dir)} ${third(dir)} conserva sólo los trazos de la 1.ª que no aparecen en la 2.ª (sustracción).`;
  return {
    family: op === "or" ? "adicion" : op === "xor" ? "cancelacion" : "sustraccion",
    fields: ["strokes"],
    apply: (cell, r, c) => {
      const [line, i] = lp(dir, r, c);
      cell.strokes = lines[line][i];
    },
    explain,
    misses: (a, grid) => {
      const [x, y] = lines[2];
      const out = BIT_OPS.map((g) => tweak(a, { strokes: g(x, y) }));
      for (const b of shuffle(rng, [0, 1, 2, 3, 4, 5, 6, 7]).slice(0, 3)) {
        out.push(tweak(a, { strokes: a.strokes ^ (1 << b) }));
      }
      out.push(...neighbors(grid).map((g) => tweak(a, { strokes: g.strokes })));
      return out.filter((m) => m.strokes !== 0);
    },
  };
}

// ── Plantillas por nivel ─────────────────────────────────────────────────

type Kind = "count" | "countOp" | "rot" | "mirror" | "marker" | "fill" | "size" | "shape" | "logic";

const TEMPLATES: Record<AonLevel, Kind[][]> = {
  1: [["count"], ["fill"], ["rot"], ["marker"], ["size"]],
  2: [
    ["count"],
    ["countOp"],
    ["fill"],
    ["size"],
    ["shape"],
    ["rot"],
    ["marker"],
    ["mirror"],
    ["logic"],
  ],
  3: [
    ["count", "fill"],
    ["count", "shape"],
    ["rot", "fill"],
    ["rot", "marker"],
    ["shape", "fill"],
    ["shape", "size"],
    ["marker", "fill"],
    ["marker", "count"],
    ["size", "fill"],
    ["mirror", "fill"],
    ["logic"],
    ["countOp"],
  ],
  4: [
    ["count", "fill"],
    ["count", "shape"],
    ["rot", "fill"],
    ["rot", "marker"],
    ["rot", "shape"],
    ["shape", "fill"],
    ["shape", "size"],
    ["marker", "fill"],
    ["marker", "count"],
    ["mirror", "marker"],
    ["countOp", "fill"],
    ["logic"],
    ["logic", "marker"],
  ],
  5: [
    ["count", "shape", "fill"],
    ["rot", "fill", "marker"],
    ["shape", "size", "fill"],
    ["rot", "shape", "fill"],
    ["marker", "count", "fill"],
    ["mirror", "fill", "marker"],
    ["shape", "fill", "marker"],
    ["size", "fill", "marker"],
    ["countOp", "fill", "marker"],
    ["logic", "marker"],
  ],
  6: [
    ["count", "shape", "fill", "marker"],
    ["rot", "shape", "fill", "marker"],
    ["shape", "size", "fill", "marker"],
    ["rot", "fill", "marker"],
    ["mirror", "fill", "marker"],
    ["countOp", "fill", "marker"],
    ["count", "shape", "fill"],
    ["logic", "marker"],
  ],
};

/** Opciones de respuesta por nivel (4 a 6). */
export const RZ_OPTIONS: Record<AonLevel, number> = { 1: 4, 2: 5, 3: 5, 4: 6, 5: 6, 6: 6 };

const BASIC_SHAPES: RzShape[] = ["circle", "square", "triangle", "diamond"];
const ORIENTABLE: RzShape[] = ["arrow", "triangle", "flag"];

interface Built {
  comps: Comp[];
  base: RzCell;
}

function buildComps(rng: Rng, level: AonLevel, kinds: Kind[]): Built {
  const has = (k: Kind) => kinds.includes(k);
  const dir = (): Dir => (level === 1 ? "row" : rng() < 0.6 ? "row" : "col");
  const base: RzCell = { ...BLANK, shape: "circle", count: 1, size: 2, fill: 0 };

  // Figura base compatible con las reglas elegidas.
  let shapeSet: RzShape[] | null = null;
  if (has("logic")) {
    base.shape = null;
    base.count = 0;
  } else if (has("mirror")) {
    base.shape = "flag";
  } else if (has("rot")) {
    base.shape = pick(rng, ORIENTABLE);
    if (has("shape")) shapeSet = ORIENTABLE;
  } else if (has("countOp")) {
    base.shape = has("fill") ? pick(rng, BASIC_SHAPES) : "dot";
  } else if (has("count") && !has("fill") && !has("shape") && rng() < 0.5) {
    base.shape = pick(rng, ["dot", "bar"] as RzShape[]);
  } else {
    base.shape = pick(rng, BASIC_SHAPES);
    if (has("shape")) shapeSet = shuffle(rng, BASIC_SHAPES).slice(0, 3);
  }
  if (base.shape === "bar") base.rot = pick(rng, [0, 2]);
  // Relleno/tamaño constantes cuando no hay regla sobre ellos.
  if (!has("fill") && base.shape !== null) base.fill = pick(rng, [0, 0, 1, 2]);
  if (!has("size") && (has("count") || has("countOp"))) base.size = 2;
  else if (!has("size")) base.size = pick(rng, [1, 2, 2]);
  if (
    !has("rot") &&
    !has("mirror") &&
    !has("shape") &&
    base.shape !== null &&
    base.shape !== "bar"
  ) {
    base.rot = pick(rng, [0, 0, 2, 4, 6]);
  }

  const comps: Comp[] = [];
  for (const k of kinds) {
    switch (k) {
      case "count":
        comps.push(
          countComp(
            rng,
            level,
            dir(),
            has("shape") ? "figuras" : RZ_SHAPE_NAMES[base.shape ?? "circle"].many,
          ),
        );
        break;
      case "countOp":
        comps.push(
          countOpComp(rng, dir(), level >= 3 && rng() < 0.45 ? "diff" : "sum", base.shape ?? "dot"),
        );
        break;
      case "rot":
        comps.push(rotationComp(rng, level, dir()));
        break;
      case "mirror":
        comps.push(reflectComp(rng, dir()));
        break;
      case "marker":
        comps.push(markerComp(rng, level, dir()));
        break;
      case "fill":
      case "size":
        comps.push(ordinalComp(rng, dir(), k, level >= 2 && rng() < (level >= 4 ? 0.6 : 0.4)));
        break;
      case "shape": {
        const set = shapeSet ?? shuffle(rng, BASIC_SHAPES).slice(0, 3);
        const extra = BASIC_SHAPES.find((s) => !set.includes(s)) ?? "diamond";
        comps.push(shapeComp(rng, set, extra));
        break;
      }
      case "logic": {
        const ops: ("or" | "xor" | "diff")[] =
          level <= 2 ? ["or"] : level === 3 ? ["or", "xor"] : ["or", "xor", "diff", "xor"];
        comps.push(logicComp(rng, level, level <= 2 ? "row" : dir(), pick(rng, ops)));
        break;
      }
    }
  }
  return { comps, base };
}

// ── Reactivo ─────────────────────────────────────────────────────────────

export interface RzItem {
  id: string;
  level: AonLevel;
  /** 9 casillas normalizadas; la 9.ª (índice 8) es la respuesta oculta. */
  cells: RzCell[];
  options: RzCell[];
  /** Índice de la opción correcta. */
  answer: number;
  families: RzFamily[];
  /** Una oración por regla. */
  explanation: string[];
  /** Guías tenues: posiciones del punto del borde / segmentos de trazo. */
  guides: { marker: boolean; strokes: boolean };
}

function bandLevel(level: number): AonLevel {
  return Math.max(1, Math.min(6, Math.round(level) || 1)) as AonLevel;
}

function renderGrid(built: Built): RzCell[] {
  return Array.from({ length: 9 }, (_, i) => {
    const cell: RzCell = { ...built.base };
    for (const comp of built.comps) comp.apply(cell, Math.floor(i / 3), i % 3);
    return normalizeCell(cell);
  });
}

/** Cada regla debe producir variación visible en la matriz. */
function rulesVisible(built: Built, cells: readonly RzCell[]): boolean {
  return built.comps.every((comp) => {
    const keys = new Set(
      cells.map((c) => comp.fields.map((f) => String(c[f as keyof RzCell])).join(",")),
    );
    return keys.size > 1;
  });
}

function pickDistractors(
  rng: Rng,
  built: Built,
  cells: readonly RzCell[],
  need: number,
): RzCell[] | null {
  const answer = cells[8];
  const seen = new Set([cellKey(answer)]);
  const out: RzCell[] = [];
  const valid = (c: RzCell) =>
    c.count <= RZ_MAX_COUNT &&
    (c.shape === null || c.count >= 1) &&
    (c.shape !== null || c.strokes !== 0);
  const take = (c: RzCell) => {
    if (out.length >= need || !valid(c)) return false;
    const n = normalizeCell(c);
    const k = cellKey(n);
    if (seen.has(k)) return false;
    seen.add(k);
    out.push(n);
    return true;
  };
  // 1) Casi aciertos que rompen una sola regla, en ronda entre reglas.
  const pools = built.comps.map((comp) => shuffle(rng, comp.misses(answer, cells)));
  for (let round = 0; out.length < need && pools.some((p) => p.length); round++) {
    for (const p of shuffle(rng, pools)) {
      while (p.length) {
        if (take(p.shift() as RzCell)) break;
      }
      if (out.length >= need) break;
    }
  }
  // 2) Niveles 3+: dobles (rompen dos reglas a la vez).
  if (out.length < need && built.comps.length >= 2) {
    const [a, b] = shuffle(rng, built.comps);
    for (const ma of shuffle(rng, a.misses(answer, cells))) {
      const mb = pick(rng, b.misses(answer, cells));
      if (!mb) continue;
      const mix: RzCell = { ...ma };
      for (const f of b.fields) (mix as unknown as Record<string, unknown>)[f] = mb[f];
      take(mix);
      if (out.length >= need) break;
    }
  }
  // 3) Romper un atributo constante (forma, relleno, tamaño o cantidad).
  const controlled = new Set(built.comps.flatMap((c) => c.fields));
  const gross: RzCell[] = [];
  if (answer.shape !== null) {
    if (!controlled.has("shape")) {
      for (const s of BASIC_SHAPES) gross.push(tweak(answer, { shape: s }));
      if (answer.shape === "flag" || answer.shape === "arrow" || answer.shape === "triangle") {
        for (const s of ORIENTABLE) gross.push(tweak(answer, { shape: s }));
      }
    }
    if (!controlled.has("fill")) for (const f of [0, 1, 2]) gross.push(tweak(answer, { fill: f }));
    if (!controlled.has("size")) for (const s of [0, 1, 2]) gross.push(tweak(answer, { size: s }));
    if (!controlled.has("count")) gross.push(tweak(answer, { count: answer.count + 1 }));
  }
  if (!controlled.has("marker") && answer.marker >= 0) {
    gross.push(tweak(answer, { marker: mod8(answer.marker + 2) }));
  }
  for (const g of shuffle(rng, gross)) take(g);
  // 4) Respaldo: mutaciones al azar.
  for (let t = 0; t < 200 && out.length < need; t++) {
    const m: RzCell = { ...answer };
    switch (randInt(rng, 0, 3)) {
      case 0:
        m.marker = answer.marker >= 0 ? randInt(rng, 0, 7) : -1;
        m.rot = randInt(rng, 0, 7);
        break;
      case 1:
        m.strokes = answer.strokes ? answer.strokes ^ (1 << randInt(rng, 0, 7)) : 0;
        m.fill = randInt(rng, 0, 2);
        break;
      case 2:
        m.count = answer.shape ? randInt(rng, 1, RZ_MAX_COUNT) : 0;
        break;
      default:
        m.size = randInt(rng, 0, 2);
        m.rot = randInt(rng, 0, 7);
    }
    take(m);
  }
  return out.length < need ? null : out;
}

function assemble(
  rng: Rng,
  id: string,
  level: AonLevel,
  built: Built,
  cells: RzCell[],
): RzItem | null {
  const need = RZ_OPTIONS[level] - 1;
  const distractors = pickDistractors(rng, built, cells, need);
  if (!distractors) return null;
  const answer = randInt(rng, 0, need);
  const options = distractors.slice();
  options.splice(answer, 0, cells[8]);
  const families = [...new Set(built.comps.map((c) => c.family))];
  return {
    id,
    level,
    cells,
    options,
    answer,
    families,
    explanation: built.comps.map((c) => c.explain),
    guides: {
      marker: cells.some((c) => c.marker >= 0),
      strokes: cells.some((c) => c.strokes !== 0),
    },
  };
}

/** Genera un reactivo válido (verificado) del nivel indicado. */
export function generateRazonamiento(seed: number, levelIn: number, id = "r"): RzItem {
  const level = bandLevel(levelIn);
  const rng = mulberry32(deriveSeed(seed, 0x7a40 + level));
  for (let attempt = 0; attempt < 400; attempt++) {
    const kinds = pick(rng, TEMPLATES[level]);
    const built = buildComps(rng, level, kinds);
    const cells = renderGrid(built);
    if (!rulesVisible(built, cells)) continue;
    if (!cells.every((c) => c.count <= RZ_MAX_COUNT && (c.shape === null || c.count >= 1))) {
      continue;
    }
    if (!checkMatrix(cells, cells[8]).ok) continue;
    const item = assemble(rng, id, level, built, cells);
    if (item) return item;
  }
  // Respaldo (no debería ocurrir): progresión de cantidad simple.
  for (;;) {
    const built = buildComps(rng, 1, ["count"]);
    const cells = renderGrid(built);
    const item = checkMatrix(cells, cells[8]).ok && assemble(rng, id, level, built, cells);
    if (item) return item;
  }
}

/** Sesión determinista: un reactivo por entrada de `levels`. */
export function generateRazonamientoSession(seed: number, levels: readonly number[]): RzItem[] {
  return levels.map((lv, i) => generateRazonamiento(deriveSeed(seed, i + 1), lv, `r${i}`));
}

// ── Tutorial: ejemplos propios, separados del banco ──────────────────────

/**
 * Dos matrices fijas escritas a mano (no salen del generador):
 *  1. Una regla: la cantidad de círculos aumenta de 1 en 1 en cada fila.
 *  2. Dos reglas: la flecha gira 90° en sentido horario y el relleno cambia de
 *     vacío a sombreado y a sólido.
 */
function handmade(
  id: string,
  level: AonLevel,
  cells: RzCell[],
  distractors: RzCell[],
  answer: number,
  families: RzFamily[],
  explanation: string[],
): RzItem {
  const norm = cells.map(normalizeCell);
  const options = distractors.map(normalizeCell);
  options.splice(answer, 0, norm[8]);
  return {
    id,
    level,
    cells: norm,
    options,
    answer,
    families,
    explanation,
    guides: { marker: false, strokes: false },
  };
}

const T1 = (count: number): RzCell => ({ ...BLANK, shape: "circle", count, fill: 2 });
const T2 = (rot: number, fill: number): RzCell => ({
  ...BLANK,
  shape: "arrow",
  count: 1,
  rot,
  fill,
});

export const RAZONAMIENTO_TUTORIAL: readonly RzItem[] = [
  handmade(
    "tutorial-cantidad",
    1,
    [T1(1), T1(2), T1(3), T1(2), T1(3), T1(4), T1(3), T1(4), T1(5)],
    [T1(4), T1(6), { ...T1(5), fill: 0 }],
    2,
    ["cantidad"],
    [
      "En cada fila, de izquierda a derecha, el número de círculos aumenta de 1 en 1 (1 → 2 → 3).",
      "La última fila empieza en 3 y sigue con 4, así que la casilla «?» lleva 5 círculos sólidos.",
    ],
  ),
  handmade(
    "tutorial-rotacion-relleno",
    3,
    [T2(0, 0), T2(2, 1), T2(4, 2), T2(2, 0), T2(4, 1), T2(6, 2), T2(4, 0), T2(6, 1), T2(0, 2)],
    [T2(6, 2), T2(0, 1), T2(2, 2), T2(4, 2)],
    1,
    ["rotacion", "relleno"],
    [
      "En cada fila, de izquierda a derecha, la flecha gira 90° en sentido horario en cada paso.",
      "Además el relleno cambia de vacío → sombreado → sólido: la «?» es una flecha sólida que apunta hacia arriba.",
    ],
  ),
];

// ── Resultado de la sesión ───────────────────────────────────────────────

export interface RzAnswer {
  index: number;
  /** Opción elegida; null = saltada. */
  choice: number | null;
  sec: number;
}

export function rzLevelLabel(level: number): string {
  return level >= 6 ? "Reto final" : `Nivel ${level} · ${levelName(level)}`;
}

export function rzRulesLabel(n: number): string {
  return n <= 1 ? "Una regla" : n === 2 ? "Dos reglas" : "Tres o más reglas";
}

/**
 * Convierte las respuestas en `AonOutcome`: 1 punto por acierto, 0 por error u
 * omisión. En Examen lo no alcanzado cuenta como omitido.
 */
export function buildRazonamientoOutcome(
  items: readonly RzItem[],
  answers: readonly RzAnswer[],
  opts: { exam: boolean; presented: number; durationSec: number; interruptions: number },
): AonOutcome {
  const total = opts.exam ? items.length : answers.length;
  let correct = 0;
  let incorrect = 0;
  let skipped = 0;
  const times: number[] = [];
  const breakdown: AonBreakdownRow[] = [];
  const raw: Record<string, number> = {};
  for (const a of answers) {
    const it = items[a.index];
    const ok = a.choice !== null && a.choice === it.answer;
    raw[`item${a.index + 1}_sec`] = Number(a.sec.toFixed(2));
    if (a.choice === null) skipped++;
    else {
      times.push(a.sec);
      if (ok) correct++;
      else incorrect++;
    }
    tallyRow(breakdown, "Nivel", rzLevelLabel(it.level), ok);
  }
  for (const a of answers) {
    const it = items[a.index];
    const ok = a.choice !== null && a.choice === it.answer;
    tallyRow(breakdown, "Reglas", rzRulesLabel(it.explanation.length), ok);
  }
  for (const a of answers) {
    const it = items[a.index];
    const ok = a.choice !== null && a.choice === it.answer;
    for (const f of it.families) tallyRow(breakdown, "Tipo de regla", RZ_FAMILY_LABEL[f], ok);
  }
  const unreached = Math.max(0, total - answers.length);
  const omitted = skipped + unreached;
  const presented = items.slice(0, Math.max(1, Math.min(items.length, opts.presented)));
  const levelReached = presented.reduce<AonLevel>((m, p) => (p.level > m ? p.level : m), 1);
  const avg = mean(times);
  const okTimes = answers
    .filter((a) => a.choice !== null && a.choice === items[a.index].answer)
    .map((a) => a.sec);
  const multi = answers.filter((a) => items[a.index].explanation.length >= 2);
  const multiOk = multi.filter((a) => a.choice === items[a.index].answer).length;

  const metrics: AonMetric[] = [
    {
      key: "accuracy",
      label: "Precisión",
      value: `${pct(correct, total)}%`,
      hint: `${correct} de ${total} matrices`,
      higherIsBetter: true,
    },
    {
      key: "avg_time",
      label: "Tiempo medio por matriz",
      value: fmtSec(avg),
      higherIsBetter: false,
    },
    {
      key: "avg_time_correct",
      label: "Tiempo medio en aciertos",
      value: fmtSec(mean(okTimes)),
      higherIsBetter: false,
    },
    {
      key: "multi_rule_accuracy",
      label: "Precisión con reglas combinadas",
      value: multi.length ? `${pct(multiOk, multi.length)}%` : "—",
      hint: multi.length
        ? `${multiOk} de ${multi.length}`
        : "No hubo matrices con dos o más reglas",
      higherIsBetter: true,
    },
    {
      key: "omitted",
      label: "Sin responder",
      value: String(omitted),
      hint: opts.exam ? `${skipped} saltadas · ${unreached} sin alcanzar` : `${skipped} saltadas`,
      higherIsBetter: false,
    },
  ];
  return {
    total,
    correct,
    incorrect,
    omitted,
    responseTimesSec: times,
    durationSec: opts.durationSec,
    levelReached,
    metrics,
    breakdown,
    interruptions: opts.interruptions,
    raw: {
      ...raw,
      answered: correct + incorrect,
      skipped,
      unreached,
      avgSec: avg ?? 0,
      durationSec: opts.durationSec,
    },
  };
}
