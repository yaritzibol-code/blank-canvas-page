/**
 * AON · Sudoku de figuras — generador y solucionador (spec 5.10).
 *
 * Cuadrícula de 5 × 5 con cinco figuras; cada fila y cada columna contiene
 * cada figura exactamente una vez (cuadrado latino). Se pregunta sólo por la
 * celda objetivo «?» (formato de referencia).
 *
 * Generación (determinista por seed):
 *  1. Cuadrado latino aleatorio por retroceso con candidatos barajados (cubre
 *     todos los cuadrados latinos de orden 5, no sólo permutaciones de uno base).
 *  2. Se vacían celdas en orden aleatorio manteniendo SOLUCIÓN ÚNICA de toda la
 *     cuadrícula (conteo por retroceso, tope 2), hasta el número de vacías de
 *     la banda del nivel.
 *  3. Un solucionador por propagación (singles desnudos + singles ocultos por
 *     fila/columna, aplicados en rondas simultáneas) mide en qué ronda queda
 *     determinada cada celda. Esa ronda es la PROFUNDIDAD de deducción; se elige
 *     como objetivo una celda cuya profundidad cae en la banda del nivel.
 *  4. Se reconstruye la cadena mínima de deducciones auxiliares que llevan al
 *     objetivo, para explicarla en Práctica.
 *
 * Variante futura «completar toda la cuadrícula»: como cada puzzle ya tiene
 * solución única y `solution` completo, bastaría con pedir todas las celdas
 * vacías (`givens[r][c] === null`) y comparar contra `solution`; el solucionador
 * y `deductionChain` sirven igual para explicar cualquier celda.
 */
import { deriveSeed, mulberry32, pick, randInt, shuffle, type Rng } from "@/modules/compass/rng";
import { levelName } from "./levels";
import { fmtSec, mean, pct, tallyRow } from "./report";
import type { AonBreakdownRow, AonLevel, AonMetric, AonOutcome } from "./types";

export const SUDOKU_N = 5;

/** Figuras en el orden de la paleta (teclas 1-5). */
export const SUDOKU_SHAPES = [
  { key: "circulo", name: "Círculo", article: "el círculo" },
  { key: "triangulo", name: "Triángulo", article: "el triángulo" },
  { key: "cuadrado", name: "Cuadrado", article: "el cuadrado" },
  { key: "cruz", name: "Cruz", article: "la cruz" },
  { key: "estrella", name: "Estrella", article: "la estrella" },
] as const;

export type SudokuCell = number | null;
export type SudokuGrid = SudokuCell[][];

export type DeductionKind = "row-full" | "col-full" | "cross" | "hidden-row" | "hidden-col";

/** Una celda resuelta por el solucionador. */
export interface Deduction {
  r: number;
  c: number;
  value: number;
  /** Ronda de propagación (1 = directa desde las figuras dadas). */
  round: number;
  kind: DeductionKind;
}

export interface SudokuPuzzle {
  id: string;
  level: AonLevel;
  /** Solución completa (única). */
  solution: number[][];
  /** Figuras visibles; null = vacía (incluye la celda objetivo). */
  givens: SudokuGrid;
  target: { r: number; c: number };
  answer: number;
  empties: number;
  /** Rondas de propagación hasta determinar el objetivo. */
  depth: number;
  /** Deducciones necesarias en orden (auxiliares + objetivo al final). */
  chain: Deduction[];
  /** Explicación en texto, una línea por deducción. */
  explanation: string[];
}

// ── Utilidades de cuadrícula ─────────────────────────────────────────────

const ALL = [0, 1, 2, 3, 4] as const;

function cloneGrid(g: SudokuGrid): SudokuGrid {
  return g.map((row) => row.slice());
}

function rowVals(g: SudokuGrid, r: number): number[] {
  return g[r].filter((v): v is number => v !== null);
}

function colVals(g: SudokuGrid, c: number): number[] {
  return g.map((row) => row[c]).filter((v): v is number => v !== null);
}

/** Figuras posibles en una celda vacía según su fila y columna. */
export function candidates(g: SudokuGrid, r: number, c: number): number[] {
  const used = new Set([...rowVals(g, r), ...colVals(g, c)]);
  return ALL.filter((v) => !used.has(v));
}

/** ¿Las figuras colocadas respetan las reglas (sin repetir en fila/columna)? */
export function isConsistent(g: SudokuGrid): boolean {
  for (let i = 0; i < SUDOKU_N; i++) {
    const r = rowVals(g, i);
    const c = colVals(g, i);
    if (new Set(r).size !== r.length || new Set(c).size !== c.length) return false;
  }
  return true;
}

/** ¿Es un cuadrado latino completo de orden 5? */
export function isLatinSquare(g: readonly (readonly number[])[]): boolean {
  if (g.length !== SUDOKU_N) return false;
  for (let i = 0; i < SUDOKU_N; i++) {
    if (g[i].length !== SUDOKU_N) return false;
    const row = new Set(g[i]);
    const col = new Set(g.map((r) => r[i]));
    if (row.size !== SUDOKU_N || col.size !== SUDOKU_N) return false;
    for (const v of [...row, ...col])
      if (!Number.isInteger(v) || v < 0 || v >= SUDOKU_N) return false;
  }
  return true;
}

// ── Cuadrado latino aleatorio ────────────────────────────────────────────

function randomLatin(rng: Rng): number[][] {
  const g: SudokuGrid = Array.from({ length: SUDOKU_N }, () =>
    Array<SudokuCell>(SUDOKU_N).fill(null),
  );
  const fill = (pos: number): boolean => {
    if (pos === SUDOKU_N * SUDOKU_N) return true;
    const r = Math.floor(pos / SUDOKU_N);
    const c = pos % SUDOKU_N;
    for (const v of shuffle(rng, candidates(g, r, c))) {
      g[r][c] = v;
      if (fill(pos + 1)) return true;
    }
    g[r][c] = null;
    return false;
  };
  fill(0);
  return g as number[][];
}

// ── Conteo de soluciones (retroceso) ─────────────────────────────────────

/**
 * Cuenta completaciones válidas hasta `limit`. Si se pasa `onSolution`, se
 * llama con cada completación encontrada (para verificar el objetivo).
 */
export function countSolutions(
  grid: SudokuGrid,
  limit = 2,
  onSolution?: (g: number[][]) => void,
): number {
  const g = cloneGrid(grid);
  let found = 0;
  const solve = (): boolean => {
    // Celda vacía con menos candidatos (poda fuerte; 5 × 5 es barato).
    let best: { r: number; c: number; cand: number[] } | null = null;
    for (let r = 0; r < SUDOKU_N; r++) {
      for (let c = 0; c < SUDOKU_N; c++) {
        if (g[r][c] !== null) continue;
        const cand = candidates(g, r, c);
        if (!best || cand.length < best.cand.length) best = { r, c, cand };
        if (cand.length === 0) return false;
      }
    }
    if (!best) {
      found++;
      onSolution?.(g.map((row) => row.slice()) as number[][]);
      return found >= limit;
    }
    for (const v of best.cand) {
      g[best.r][best.c] = v;
      if (solve()) return true;
    }
    g[best.r][best.c] = null;
    return false;
  };
  if (isConsistent(g)) solve();
  return found;
}

/** Valores que toma la celda en TODAS las completaciones (enumeración total). */
export function targetValuesAcrossSolutions(grid: SudokuGrid, r: number, c: number): Set<number> {
  const values = new Set<number>();
  countSolutions(grid, Number.POSITIVE_INFINITY, (sol) => values.add(sol[r][c]));
  return values;
}

// ── Solucionador por propagación ─────────────────────────────────────────

export interface Propagation {
  /** Cuadrícula tras aplicar todas las deducciones posibles. */
  grid: SudokuGrid;
  /** Deducciones en orden de ronda. */
  deductions: Deduction[];
  /** Ronda en la que se determinó cada celda (0 = dada, Infinity = sin resolver). */
  roundOf: number[][];
}

/**
 * Rondas simultáneas de singles desnudos (una sola figura posible en la celda)
 * y singles ocultos (la figura sólo cabe en una celda de su fila/columna).
 * Cada ronda usa sólo lo conocido al inicio de la ronda.
 */
export function propagate(grid: SudokuGrid): Propagation {
  const g = cloneGrid(grid);
  const roundOf = g.map((row) => row.map((v) => (v === null ? Number.POSITIVE_INFINITY : 0)));
  const deductions: Deduction[] = [];
  for (let round = 1; round <= SUDOKU_N * SUDOKU_N; round++) {
    const found = new Map<number, Deduction>();
    const add = (d: Deduction) => {
      const k = d.r * SUDOKU_N + d.c;
      if (!found.has(k)) found.set(k, d);
    };
    // Singles desnudos.
    for (let r = 0; r < SUDOKU_N; r++) {
      for (let c = 0; c < SUDOKU_N; c++) {
        if (g[r][c] !== null) continue;
        const cand = candidates(g, r, c);
        if (cand.length !== 1) continue;
        const kind: DeductionKind =
          rowVals(g, r).length === SUDOKU_N - 1
            ? "row-full"
            : colVals(g, c).length === SUDOKU_N - 1
              ? "col-full"
              : "cross";
        add({ r, c, value: cand[0], round, kind });
      }
    }
    // Singles ocultos por fila y por columna.
    for (let i = 0; i < SUDOKU_N; i++) {
      for (const v of ALL) {
        if (!rowVals(g, i).includes(v)) {
          const spots = ALL.filter((c) => g[i][c] === null && candidates(g, i, c).includes(v));
          if (spots.length === 1) add({ r: i, c: spots[0], value: v, round, kind: "hidden-row" });
        }
        if (!colVals(g, i).includes(v)) {
          const spots = ALL.filter((r) => g[r][i] === null && candidates(g, r, i).includes(v));
          if (spots.length === 1) add({ r: spots[0], c: i, value: v, round, kind: "hidden-col" });
        }
      }
    }
    if (found.size === 0) break;
    for (const d of found.values()) {
      g[d.r][d.c] = d.value;
      roundOf[d.r][d.c] = round;
      deductions.push(d);
    }
  }
  return { grid: g, deductions, roundOf };
}

/**
 * Cadena mínima de deducciones que justifican la celda (r, c): para cada
 * figura descartada (o cada celda alternativa bloqueada) se elige un testigo,
 * prefiriendo figuras dadas; los testigos deducidos se explican a su vez.
 */
export function deductionChain(
  grid: SudokuGrid,
  prop: Propagation,
  r: number,
  c: number,
): Deduction[] {
  const byCell = new Map(prop.deductions.map((d) => [d.r * SUDOKU_N + d.c, d]));
  const final = prop.grid;
  const round = (rr: number, cc: number) => prop.roundOf[rr][cc];
  const picked = new Map<number, Deduction>();

  const visit = (rr: number, cc: number) => {
    const key = rr * SUDOKU_N + cc;
    const d = byCell.get(key);
    if (!d || picked.has(key)) return;
    picked.set(key, d);
    const deps: [number, number][] = [];
    /** Mejor testigo de que `v` está en la fila/columna, conocido antes de la ronda. */
    const witness = (cells: [number, number][], v: number) => {
      const known = cells.filter(([a, b]) => final[a][b] === v && round(a, b) < d.round);
      known.sort((x, y) => round(x[0], x[1]) - round(y[0], y[1]));
      if (known[0] && round(known[0][0], known[0][1]) > 0) deps.push(known[0]);
    };
    const rowCells = (row: number): [number, number][] => ALL.map((b) => [row, b]);
    const colCells = (col: number): [number, number][] => ALL.map((a) => [a, col]);

    if (d.kind === "hidden-row" || d.kind === "hidden-col") {
      // Las demás celdas de la línea: ocupadas antes, o con la figura bloqueada.
      const line = d.kind === "hidden-row" ? rowCells(d.r) : colCells(d.c);
      for (const [a, b] of line) {
        if (a === d.r && b === d.c) continue;
        if (round(a, b) < d.round) {
          if (round(a, b) > 0) deps.push([a, b]);
        } else {
          witness(d.kind === "hidden-row" ? colCells(b) : rowCells(a), d.value);
        }
      }
    } else {
      // Single desnudo: cada figura distinta debe verse en la fila o columna.
      const cells = [...rowCells(d.r), ...colCells(d.c)];
      for (const v of ALL) if (v !== d.value) witness(cells, v);
    }
    deps.forEach(([a, b]) => visit(a, b));
  };
  visit(r, c);
  // `grid` sólo valida que (r, c) esté vacía en el original.
  if (grid[r][c] !== null) return [];
  return [...picked.values()].sort((a, b) => a.round - b.round || a.r - b.r || a.c - b.c);
}

// ── Explicación ──────────────────────────────────────────────────────────

function listShapes(vals: number[]): string {
  const names = vals
    .slice()
    .sort((a, b) => a - b)
    .map((v) => SUDOKU_SHAPES[v].name.toLowerCase());
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

/** Texto de cada deducción de la cadena, con el estado previo a su ronda. */
export function explainChain(
  givens: SudokuGrid,
  chain: readonly Deduction[],
  target: { r: number; c: number },
): string[] {
  const g = cloneGrid(givens);
  const lines: string[] = [];
  let lastRound = 0;
  // Se aplican las deducciones ronda por ronda para describir lo visible.
  const pending = chain.slice();
  const applied: Deduction[] = [];
  for (const d of pending) {
    if (d.round !== lastRound) {
      applied.forEach((a) => (g[a.r][a.c] = a.value));
      applied.length = 0;
      lastRound = d.round;
    }
    const isTarget = d.r === target.r && d.c === target.c;
    // El tipo se recalcula con lo visible para el usuario (dadas + cadena), no
    // con el estado completo del solucionador.
    let kind = d.kind;
    if (kind === "row-full" || kind === "col-full" || kind === "cross") {
      kind =
        rowVals(g, d.r).length === SUDOKU_N - 1
          ? "row-full"
          : colVals(g, d.c).length === SUDOKU_N - 1
            ? "col-full"
            : "cross";
    }
    const where = isTarget ? "«?»" : `Fila ${d.r + 1}, columna ${d.c + 1}`;
    const shape = SUDOKU_SHAPES[d.value].article;
    let why: string;
    switch (kind) {
      case "row-full":
        why = `la fila ${d.r + 1} ya tiene ${listShapes(rowVals(g, d.r))}; sólo falta ${shape}.`;
        break;
      case "col-full":
        why = `la columna ${d.c + 1} ya tiene ${listShapes(colVals(g, d.c))}; sólo falta ${shape}.`;
        break;
      case "cross": {
        const rv = rowVals(g, d.r);
        const cv = colVals(g, d.c).filter((v) => !rv.includes(v));
        why = `la fila ${d.r + 1} aporta ${listShapes(rv)} y la columna ${d.c + 1} ${listShapes(cv)}; sólo queda ${shape}.`;
        break;
      }
      case "hidden-row":
        why = `en la fila ${d.r + 1}, ${shape} no cabe en ninguna otra celda (las demás ya la tienen en su columna u están ocupadas).`;
        break;
      case "hidden-col":
        why = `en la columna ${d.c + 1}, ${shape} no cabe en ninguna otra celda (las demás ya la tienen en su fila u están ocupadas).`;
        break;
    }
    const prefix = isTarget ? (chain.length > 1 ? "Entonces " : "") : `Paso ${lines.length + 1}: `;
    lines.push(`${prefix}${where} = ${SUDOKU_SHAPES[d.value].name.toLowerCase()}: ${why}`);
    applied.push(d);
  }
  return lines.map((l) => l.replace(" u están", " o están"));
}

// ── Bandas de dificultad ─────────────────────────────────────────────────

interface Band {
  empties: readonly [number, number];
  depth: readonly [number, number];
  /** true: objetivo único vacío de su fila o columna; false: debe cruzar fila y columna. */
  direct?: boolean;
}

/**
 * Celdas vacías y profundidad de deducción por nivel (6 = reto final):
 *  1 — la fila o columna del objetivo tiene las otras 4 figuras.
 *  2 — una ronda, pero hay que cruzar fila Y columna.
 *  3 — hay que resolver antes una celda auxiliar (2 rondas).
 *  4 — 3 rondas.  5 — 4+ rondas.  6 — 4+ rondas con más celdas vacías.
 */
export const SUDOKU_BANDS: Record<AonLevel, Band> = {
  1: { empties: [4, 6], depth: [1, 1], direct: true },
  2: { empties: [7, 9], depth: [1, 1], direct: false },
  3: { empties: [9, 12], depth: [2, 2] },
  4: { empties: [12, 14], depth: [3, 3] },
  5: { empties: [14, 16], depth: [4, 25] },
  6: { empties: [16, 18], depth: [5, 25] },
};

function isDirect(g: SudokuGrid, r: number, c: number): boolean {
  return rowVals(g, r).length === SUDOKU_N - 1 || colVals(g, c).length === SUDOKU_N - 1;
}

/** Vacía celdas manteniendo solución única hasta llegar a `goal` vacías. */
function carve(solution: number[][], goal: number, rng: Rng): SudokuGrid {
  const g: SudokuGrid = cloneGrid(solution);
  let empties = 0;
  for (const k of shuffle(
    rng,
    Array.from({ length: SUDOKU_N * SUDOKU_N }, (_, i) => i),
  )) {
    if (empties >= goal) break;
    const r = Math.floor(k / SUDOKU_N);
    const c = k % SUDOKU_N;
    const keep = g[r][c];
    g[r][c] = null;
    if (countSolutions(g, 2) === 1) empties++;
    else g[r][c] = keep;
  }
  return g;
}

function bandLevel(level: number): AonLevel {
  return Math.max(1, Math.min(6, Math.round(level) || 1)) as AonLevel;
}

/**
 * Genera una cuadrícula del nivel indicado. Reintenta hasta encontrar una
 * celda objetivo dentro de la banda; si no la encuentra (muy improbable),
 * usa la candidata más cercana.
 */
export function generateSudoku(seed: number, levelIn: number, id = "s"): SudokuPuzzle {
  const level = bandLevel(levelIn);
  const band = SUDOKU_BANDS[level];
  const rng = mulberry32(deriveSeed(seed, 0x5d0c + level));
  let best: { score: number; build: () => SudokuPuzzle } | null = null;

  for (let attempt = 0; attempt < 120; attempt++) {
    const solution = randomLatin(rng);
    const goal = randInt(rng, band.empties[0], band.empties[1]);
    const givens = carve(solution, goal, rng);
    const prop = propagate(givens);
    const empties = givens.flat().filter((v) => v === null).length;

    const options: { r: number; c: number; score: number }[] = [];
    for (let r = 0; r < SUDOKU_N; r++) {
      for (let c = 0; c < SUDOKU_N; c++) {
        if (givens[r][c] !== null) continue;
        const depth = prop.roundOf[r][c];
        if (!Number.isFinite(depth)) continue;
        const direct = isDirect(givens, r, c);
        let score = 0;
        if (depth < band.depth[0]) score += (band.depth[0] - depth) * 10;
        if (depth > band.depth[1]) score += (depth - band.depth[1]) * 10;
        if (band.direct === true && !direct) score += 5;
        if (band.direct === false && direct) score += 5;
        if (empties < band.empties[0]) score += band.empties[0] - empties;
        options.push({ r, c, score });
      }
    }
    if (options.length === 0) continue;
    const minScore = Math.min(...options.map((o) => o.score));
    const choice = pick(
      rng,
      options.filter((o) => o.score === minScore),
    );
    const build = () => assemble(id, level, solution, givens, prop, choice.r, choice.c);
    if (minScore === 0) return build();
    if (!best || minScore < best.score) best = { score: minScore, build };
  }
  if (best) return best.build();
  // Respaldo extremo: objetivo directo en un cuadrado con una sola vacía.
  const solution = randomLatin(rng);
  const givens = cloneGrid(solution);
  givens[0][0] = null;
  return assemble(id, level, solution, givens, propagate(givens), 0, 0);
}

function assemble(
  id: string,
  level: AonLevel,
  solution: number[][],
  givens: SudokuGrid,
  prop: Propagation,
  r: number,
  c: number,
): SudokuPuzzle {
  const chain = deductionChain(givens, prop, r, c);
  const target = { r, c };
  return {
    id,
    level,
    solution,
    givens,
    target,
    answer: solution[r][c],
    empties: givens.flat().filter((v) => v === null).length,
    depth: prop.roundOf[r][c],
    chain,
    explanation: explainChain(givens, chain, target),
  };
}

/** Sesión determinista: una cuadrícula por entrada de `levels`. */
export function generateSudokuSession(seed: number, levels: readonly number[]): SudokuPuzzle[] {
  return levels.map((lv, i) => generateSudoku(deriveSeed(seed, i + 1), lv, `s${i}`));
}

// ── Tutorial: cuadrículas fijas, separadas del generador ─────────────────

/** Construye un puzzle a partir de una cuadrícula escrita a mano. */
function handmade(
  id: string,
  level: AonLevel,
  solution: number[][],
  blanks: [number, number][],
  target: [number, number],
): SudokuPuzzle {
  const givens: SudokuGrid = cloneGrid(solution);
  for (const [r, c] of blanks) givens[r][c] = null;
  givens[target[0]][target[1]] = null;
  return assemble(id, level, solution, givens, propagate(givens), target[0], target[1]);
}

/**
 * Ejemplos del tutorial (escritos a mano, no salen del generador):
 *  1. Directo: la fila 2 tiene cuatro figuras; falta una.
 *  2. Encadenado: primero se resuelve una celda auxiliar y luego el «?».
 * Las pruebas verifican que son válidos, de solución única y de la
 * profundidad indicada.
 */
export const SUDOKU_TUTORIAL: readonly SudokuPuzzle[] = [
  handmade(
    "tutorial-directo",
    1,
    [
      [0, 1, 2, 3, 4],
      [1, 2, 3, 4, 0],
      [2, 3, 4, 0, 1],
      [3, 4, 0, 1, 2],
      [4, 0, 1, 2, 3],
    ],
    [
      [0, 3],
      [2, 1],
      [3, 4],
      [4, 0],
    ],
    [1, 2],
  ),
  handmade(
    "tutorial-encadenado",
    3,
    [
      [2, 4, 0, 3, 1],
      [4, 2, 3, 1, 0],
      [0, 3, 1, 2, 4],
      [3, 1, 4, 0, 2],
      [1, 0, 2, 4, 3],
    ],
    [
      [0, 4],
      [1, 2],
      [1, 3],
      [1, 4],
      [3, 1],
      [3, 4],
    ],
    [3, 3],
  ),
];

// ── Resultado de la sesión ───────────────────────────────────────────────

export interface SudokuAnswer {
  index: number;
  /** Figura elegida; null = saltada. */
  choice: number | null;
  sec: number;
}

export function sudokuLevelLabel(level: number): string {
  return level >= 6 ? "Reto final" : `Nivel ${level} · ${levelName(level)}`;
}

export function sudokuDepthLabel(depth: number): string {
  if (depth <= 1) return "Directa (1 paso)";
  if (depth === 2) return "Encadenada (2 pasos)";
  return "Larga (3+ pasos)";
}

/**
 * Convierte las respuestas en `AonOutcome`. En Examen lo no alcanzado cuenta
 * como omitido; los desgloses sólo incluyen cuadrículas presentadas.
 */
export function buildSudokuOutcome(
  puzzles: readonly SudokuPuzzle[],
  answers: readonly SudokuAnswer[],
  opts: { exam: boolean; presented: number; durationSec: number; interruptions: number },
): AonOutcome {
  const total = opts.exam ? puzzles.length : answers.length;
  let correct = 0;
  let incorrect = 0;
  let skipped = 0;
  const times: number[] = [];
  const breakdown: AonBreakdownRow[] = [];
  for (const a of answers) {
    const p = puzzles[a.index];
    const ok = a.choice !== null && a.choice === p.answer;
    if (a.choice === null) skipped++;
    else {
      times.push(a.sec);
      if (ok) correct++;
      else incorrect++;
    }
    tallyRow(breakdown, "Nivel", sudokuLevelLabel(p.level), ok);
  }
  for (const a of answers) {
    const p = puzzles[a.index];
    tallyRow(breakdown, "Deducción", sudokuDepthLabel(p.depth), a.choice === p.answer);
  }
  const unreached = Math.max(0, total - answers.length);
  const omitted = skipped + unreached;
  const presented = puzzles.slice(0, Math.max(1, Math.min(puzzles.length, opts.presented)));
  const levelReached = presented.reduce<AonLevel>((m, p) => (p.level > m ? p.level : m), 1);
  const avg = mean(times);
  const seen = answers.map((a) => puzzles[a.index]);
  const meanDepth = mean(seen.map((p) => p.depth));
  const meanChain = mean(seen.map((p) => p.chain.length));
  const meanEmpties = mean(seen.map((p) => p.empties));
  const chained = answers.filter((a) => puzzles[a.index].depth >= 2);
  const chainedOk = chained.filter((a) => a.choice === puzzles[a.index].answer).length;

  const metrics: AonMetric[] = [
    {
      key: "accuracy",
      label: "Precisión",
      value: `${pct(correct, total)}%`,
      hint: `${correct} de ${total} cuadrículas`,
      higherIsBetter: true,
    },
    {
      key: "avg_time",
      label: "Tiempo medio por cuadrícula",
      value: fmtSec(avg),
      higherIsBetter: false,
    },
    {
      key: "mean_chain",
      label: "Deducciones requeridas",
      value: meanChain === null ? "—" : meanChain.toFixed(1),
      hint: "Promedio de celdas a deducir para llegar al «?»",
    },
    {
      key: "chained_accuracy",
      label: "Precisión en deducciones encadenadas",
      value: chained.length ? `${pct(chainedOk, chained.length)}%` : "—",
      hint: chained.length
        ? `${chainedOk} de ${chained.length}`
        : "No hubo cuadrículas encadenadas",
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
      answered: correct + incorrect,
      skipped,
      unreached,
      avgSec: avg ?? 0,
      meanDepth: meanDepth ?? 0,
      meanChain: meanChain ?? 0,
      meanEmpties: meanEmpties ?? 0,
      durationSec: opts.durationSec,
    },
  };
}
