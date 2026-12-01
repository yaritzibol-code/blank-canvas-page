/**
 * AON · Cálculos — generador de problemas matemáticos de texto (spec 5.2).
 *
 * Lógica pura (sin React) para poder probarla en Node:
 *  - Cada plantilla parametrizada produce un borrador (`CalcDraft`) con el
 *    enunciado, la respuesta exacta, candidatos de distractor derivados de
 *    errores típicos (factor de conversión equivocado, olvidar dividir entre 2,
 *    usar el diámetro como radio, porcentaje sobre la base incorrecta…) y el
 *    procedimiento de resolución que se muestra en Práctica.
 *  - `finalizeDraft` formatea las tres opciones, descarta distractores que
 *    coincidan con la respuesta (o entre sí) tras el formateo, completa con
 *    respaldos si hace falta y baraja la posición de la correcta.
 *  - Todo es determinista por seed (mulberry32 de COMPASS).
 *
 * Las constantes (π = 3.14, 1 galón = 3.785 L…) se declaran en el enunciado
 * para que el resultado sea exacto y no dependa de memorizar factores.
 */
import { deriveSeed, mulberry32, pick, randInt, shuffle, type Rng } from "@/modules/compass/rng";
import { levelName } from "./levels";
import { fmtSec, mean, pct, tallyRow } from "./report";
import type { AonBreakdownRow, AonLevel, AonMetric, AonOutcome } from "./types";

// ── Tipos ────────────────────────────────────────────────────────────────

/** Categoría matemática: alimenta el desglose «Categoría» del reporte. */
export type CalcCategory =
  | "porcentajes"
  | "conversiones"
  | "geometria"
  | "operaciones"
  | "combinados";

export const CALC_CATEGORY_LABEL: Record<CalcCategory, string> = {
  porcentajes: "Porcentajes",
  conversiones: "Conversiones",
  geometria: "Geometría",
  operaciones: "Operaciones",
  combinados: "Problemas combinados",
};

/** Reactivo listo para mostrarse: tres opciones, una correcta. */
export interface CalcProblem {
  /** Id de la plantilla (o del ejemplo de tutorial). */
  id: string;
  level: AonLevel;
  category: CalcCategory;
  statement: string;
  /** Textos de las opciones A, B, C (distintos entre sí). */
  options: string[];
  /** Valor numérico (ya redondeado) de cada opción. */
  values: number[];
  correctIndex: number;
  /** Respuesta redondeada a `decimals` (igual a `values[correctIndex]`). */
  answer: number;
  /** Respuesta antes de redondear (las plantillas garantizan que es exacta). */
  rawAnswer: number;
  /** Decimales mostrados en las opciones. */
  decimals: number;
  /** Procedimiento de resolución (Práctica / Tutorial). */
  steps: string[];
}

/** Borrador que entrega cada plantilla antes de armar las opciones. */
interface CalcDraft {
  category: CalcCategory;
  statement: string;
  answer: number;
  /** Máximo de decimales permitidos; se muestran sólo los necesarios. */
  maxDecimals: number;
  /** Unidad después del número ("m³", "kg", "%"). */
  unit?: string;
  /** Prefijo antes del número ("$"). */
  prefix?: string;
  /** Formateador propio (p. ej. horas HH:MM); sustituye unidad/prefijo. */
  format?: (v: number) => string;
  /** Permite valores ≤ 0 en los distractores (temperaturas, horas). */
  allowNonPositive?: boolean;
  /** Candidatos de distractor en orden de preferencia (errores típicos). */
  distractors: number[];
  steps: string[];
}

interface CalcTemplate {
  id: string;
  levels: readonly AonLevel[];
  build: (rng: Rng, level: AonLevel) => CalcDraft;
}

// ── Formato numérico ─────────────────────────────────────────────────────

/** Redondeo decimal estable (evita 2.675 → 2.67 por coma flotante). */
export function roundTo(v: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(Number((v * f).toFixed(6))) / f;
}

/** ¿`v` es exacto con `decimals` decimales? */
export function exactAt(v: number, decimals: number): boolean {
  const f = 10 ** decimals;
  return Math.abs(v * f - Math.round(v * f)) < 1e-6;
}

/** Decimales mínimos para representar `v` sin pérdida (tope `max`). */
function neededDecimals(v: number, max: number): number {
  for (let d = 0; d < max; d++) if (exactAt(v, d)) return d;
  return max;
}

/** 12500.5 → "12,500.5" (miles con coma, decimales con punto, como en el mock). */
export function fmtNum(v: number, decimals: number): string {
  const fixed = Math.abs(v).toFixed(decimals);
  const [int, dec] = fixed.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const neg = v < 0 && Number(fixed) !== 0;
  return `${neg ? "−" : ""}${grouped}${dec ? `.${dec}` : ""}`;
}

/** Número para el procedimiento: sólo los decimales necesarios (máx. 4). */
function n(v: number): string {
  return fmtNum(v, neededDecimals(roundTo(v, 4), 4));
}

/** Minutos desde medianoche → "HH:MM" (con vuelta de 24 h). */
export function fmtClock(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** "1 h 15 min" a partir de minutos. */
function fmtDur(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

// ── Armado de opciones ───────────────────────────────────────────────────

/**
 * Convierte un borrador en reactivo: redondea, formatea, filtra distractores
 * que coincidan con la respuesta o entre sí, y baraja la posición.
 */
function finalizeDraft(draft: CalcDraft, rng: Rng, id: string, level: AonLevel): CalcProblem {
  const decimals = neededDecimals(draft.answer, draft.maxDecimals);
  const unit = draft.unit ? (draft.unit === "%" ? " %" : ` ${draft.unit}`) : "";
  const fmt = draft.format ?? ((v: number) => `${draft.prefix ?? ""}${fmtNum(v, decimals)}${unit}`);
  const answer = roundTo(draft.answer, decimals);
  const correctText = fmt(answer);

  const chosen: { value: number; text: string }[] = [];
  const seen = new Set<string>([correctText]);
  const tryAdd = (raw: number) => {
    if (chosen.length >= 2 || !Number.isFinite(raw)) return;
    const value = roundTo(raw, decimals);
    if (value === answer) return;
    if (!draft.allowNonPositive && value <= 0) return;
    const text = fmt(value);
    if (seen.has(text)) return;
    seen.add(text);
    chosen.push({ value, text });
  };
  draft.distractors.forEach(tryAdd);
  // Respaldo: variaciones relativas y, como último recurso, pasos mínimos.
  for (const m of [1.1, 0.9, 1.25, 0.8, 1.5, 0.5, 2]) tryAdd(answer * m);
  const unitStep = Math.max(10 ** -decimals, Math.abs(answer) >= 100 ? 10 : 1);
  for (let k = 1; chosen.length < 2; k++) {
    tryAdd(answer + k * unitStep);
    tryAdd(answer - k * unitStep);
  }

  const entries = shuffle(rng, [{ value: answer, text: correctText, ok: true }, ...chosen]);
  return {
    id,
    level,
    category: draft.category,
    statement: draft.statement,
    options: entries.map((e) => e.text),
    values: entries.map((e) => e.value),
    correctIndex: entries.findIndex((e) => "ok" in e),
    answer,
    rawAnswer: draft.answer,
    decimals,
    steps: draft.steps,
  };
}

/** Repite `gen` hasta que `ok` se cumpla (parámetros que dan resultados exactos). */
function until<T>(gen: () => T, ok: (v: T) => boolean): T {
  for (let i = 0; i < 60; i++) {
    const v = gen();
    if (ok(v)) return v;
  }
  // Inalcanzable con las tablas actuales; las pruebas lo verifican.
  throw new Error("calculos: no se encontraron parámetros exactos");
}

const PI = 3.14;
const GAL = 3.785;
const KT_KMH = 1.852;
const FT_M = 0.3048;

// ── Plantillas · Nivel 1: una operación, enteros ─────────────────────────

const L1: CalcTemplate[] = [
  {
    id: "pct-directo",
    levels: [1],
    build: (rng) => {
      const p = pick(rng, [5, 10, 15, 20, 25, 30, 50, 75]);
      const base = 20 * randInt(rng, 3, 30);
      const r = (base * p) / 100;
      const statement = pick(rng, [
        `Un vuelo tiene ${base} asientos y se vendió el ${p} % de ellos. ¿Cuántos asientos se vendieron?`,
        `¿Cuánto es el ${p} % de ${n(base)}?`,
        `Una lista de verificación tiene ${base} puntos y ya se revisó el ${p} %. ¿Cuántos puntos se revisaron?`,
      ]);
      return {
        category: "porcentajes",
        statement,
        answer: r,
        maxDecimals: 0,
        distractors: [base - r, r * 10, r + p, r * 2],
        steps: [`${p} % = ${p} ÷ 100 = ${n(p / 100)}`, `${n(base)} × ${n(p / 100)} = ${n(r)}`],
      };
    },
  },
  {
    id: "regla3-directa",
    levels: [1],
    build: (rng) => {
      const n1 = randInt(rng, 2, 6);
      const per = randInt(rng, 3, 15);
      let n2 = randInt(rng, 3, 12);
      if (n2 === n1) n2++;
      const t1 = n1 * per;
      const ans = n2 * per;
      return {
        category: "operaciones",
        statement: `Si ${n1} contenedores de carga iguales pesan ${t1} kg en total, ¿cuánto pesan ${n2} contenedores?`,
        answer: ans,
        maxDecimals: 0,
        unit: "kg",
        distractors: [t1 + (n2 - n1), per * (n2 + 1), t1 * n2, per * (n2 - 1)],
        steps: [
          `Regla de tres directa: primero el peso de 1 contenedor.`,
          `${t1} kg ÷ ${n1} = ${per} kg por contenedor`,
          `${n2} × ${per} kg = ${ans} kg`,
        ],
      };
    },
  },
  {
    id: "suma-carga",
    levels: [1],
    build: (rng) => {
      const a = randInt(rng, 6, 19) * 100 + pick(rng, [25, 50, 75]);
      const b = randInt(rng, 3, 9) * 100 + pick(rng, [25, 45, 50, 75, 80]);
      const ans = a + b;
      return {
        category: "operaciones",
        statement: `En la bodega delantera se cargan ${n(a)} kg y en la trasera ${n(b)} kg. ¿Cuál es la carga total?`,
        answer: ans,
        maxDecimals: 0,
        unit: "kg",
        distractors: [ans - 100, ans + 100, a - b],
        steps: [`Se suman ambas cargas: ${n(a)} + ${n(b)} = ${n(ans)} kg`],
      };
    },
  },
  {
    id: "producto-consumo",
    levels: [1],
    build: (rng) => {
      const rate = randInt(rng, 4, 12) * 50;
      const h = randInt(rng, 3, 9);
      const ans = rate * h;
      return {
        category: "operaciones",
        statement: `Un avión consume ${n(rate)} kg de combustible por hora. ¿Cuánto consume en ${h} horas de vuelo?`,
        answer: ans,
        maxDecimals: 0,
        unit: "kg",
        distractors: [rate * (h - 1), rate * (h + 1), rate + h],
        steps: [`Consumo total = consumo por hora × horas`, `${n(rate)} × ${h} = ${n(ans)} kg`],
      };
    },
  },
  {
    id: "division-reparto",
    levels: [1],
    build: (rng) => {
      const k = randInt(rng, 4, 9);
      const per = randInt(rng, 12, 60) * 10;
      const total = per * k;
      return {
        category: "operaciones",
        statement: `Se reparten ${n(total)} kg de carga en ${k} posiciones de bodega por partes iguales. ¿Cuántos kg van en cada posición?`,
        answer: per,
        maxDecimals: 0,
        unit: "kg",
        distractors: [per + 10, per - 10, per + 100],
        steps: [`Reparto en partes iguales: ${n(total)} ÷ ${k} = ${n(per)} kg`],
      };
    },
  },
  {
    id: "suma-horas",
    levels: [1],
    build: (rng) => {
      const dep = randInt(rng, 5, 17) * 60 + pick(rng, [0, 15, 20, 30, 40, 45, 50]);
      const dur = randInt(rng, 1, 4) * 60 + pick(rng, [10, 15, 20, 25, 30, 35, 40, 45, 50]);
      const arr = dep + dur;
      return {
        category: "operaciones",
        statement: `Un vuelo despega a las ${fmtClock(dep)} y dura ${fmtDur(dur)}. ¿A qué hora aterriza?`,
        answer: arr,
        maxDecimals: 0,
        format: fmtClock,
        distractors: [arr - 60, arr + 60, arr - 10],
        steps: [
          `Suma horas con horas y minutos con minutos.`,
          `${fmtClock(dep)} + ${fmtDur(dur)} = ${fmtClock(arr)} (cada 60 min se convierten en 1 h)`,
        ],
      };
    },
  },
  {
    id: "distancia-velocidad",
    levels: [1],
    build: (rng) => {
      const v = randInt(rng, 12, 48) * 10;
      const t = randInt(rng, 2, 5);
      const d = v * t;
      return {
        category: "operaciones",
        statement: `Un avión vuela a ${v} nudos (millas náuticas por hora) durante ${t} horas. ¿Qué distancia recorre?`,
        answer: d,
        maxDecimals: 0,
        unit: "NM",
        distractors: [v * (t + 1), v + t, v * (t - 1)],
        steps: [`Distancia = velocidad × tiempo`, `${v} kt × ${t} h = ${n(d)} NM`],
      };
    },
  },
  {
    id: "perimetro-cuadrado",
    levels: [1],
    build: (rng) => {
      const s = randInt(rng, 6, 45);
      return {
        category: "geometria",
        statement: `Una plataforma cuadrada mide ${s} m por lado. ¿Cuál es su perímetro?`,
        answer: 4 * s,
        maxDecimals: 0,
        unit: "m",
        distractors: [s * s, 2 * s, 3 * s],
        steps: [`Perímetro del cuadrado = 4 × lado`, `4 × ${s} m = ${4 * s} m`],
      };
    },
  },
];

// ── Nivel 2: porcentajes inversos, conversiones directas, geometría básica ─

const L2: CalcTemplate[] = [
  {
    id: "pct-inverso-descuento",
    levels: [2],
    build: (rng) => {
      const p = pick(rng, [10, 20, 25, 30, 40, 50]);
      const orig = randInt(rng, 12, 60) * 100;
      const fin = (orig * (100 - p)) / 100;
      return {
        category: "porcentajes",
        statement: `Con un descuento del ${p} %, un boleto cuesta $${n(fin)}. ¿Cuál era su precio original?`,
        answer: orig,
        maxDecimals: 0,
        prefix: "$",
        distractors: [(fin * (100 + p)) / 100, (fin * (100 - p)) / 100, fin + p * 10],
        steps: [
          `El precio pagado es el ${100 - p} % del original (100 % − ${p} %).`,
          `Original = ${n(fin)} ÷ ${n((100 - p) / 100)} = $${n(orig)}`,
          `Error típico: sumar el ${p} % al precio final (${n(fin)} × ${n(1 + p / 100)}).`,
        ],
      };
    },
  },
  {
    id: "pct-total-desde-parte",
    levels: [2],
    build: (rng) => {
      const p = pick(rng, [15, 20, 25, 30, 40, 60, 75]);
      const total = 20 * randInt(rng, 4, 15);
      const part = (total * p) / 100;
      return {
        category: "porcentajes",
        statement: `En un vuelo, ${part} pasajeros documentaron equipaje, que representan el ${p} % del total. ¿Cuántos pasajeros viajan?`,
        answer: total,
        maxDecimals: 0,
        distractors: [(part * (100 + p)) / 100, (part * 100) / (100 - p), part + p, part * 3],
        steps: [
          `${part} es el ${p} % del total: total × ${n(p / 100)} = ${part}`,
          `Total = ${part} ÷ ${n(p / 100)} = ${total}`,
        ],
      };
    },
  },
  {
    id: "pct-aumento",
    levels: [2],
    build: (rng) => {
      const base = randInt(rng, 4, 40) * 100;
      const p = pick(rng, [8, 10, 12, 15, 20, 25, 30]);
      const inc = (base * p) / 100;
      return {
        category: "porcentajes",
        statement: `Una tarifa de $${n(base)} aumenta un ${p} %. ¿Cuál es la nueva tarifa?`,
        answer: base + inc,
        maxDecimals: 0,
        prefix: "$",
        distractors: [inc, base - inc, base + p],
        steps: [
          `Aumento = ${n(base)} × ${n(p / 100)} = ${n(inc)}`,
          `Nueva tarifa = ${n(base)} + ${n(inc)} = $${n(base + inc)}`,
        ],
      };
    },
  },
  {
    id: "conv-nudos-kmh",
    levels: [2],
    build: (rng) => {
      const kt = 50 * randInt(rng, 2, 9);
      const ans = kt * KT_KMH;
      return {
        category: "conversiones",
        statement: `Un avión vuela a ${kt} nudos. Si 1 nudo = ${KT_KMH} km/h, ¿a cuántos km/h vuela?`,
        answer: ans,
        maxDecimals: 1,
        unit: "km/h",
        distractors: [kt / KT_KMH, kt * 1.609, kt * 0.514],
        steps: [
          `De nudos a km/h se multiplica por ${KT_KMH}.`,
          `${kt} × ${KT_KMH} = ${n(ans)} km/h`,
        ],
      };
    },
  },
  {
    id: "conv-galones-litros",
    levels: [2],
    build: (rng) => {
      const gal = 20 * randInt(rng, 2, 25);
      const ans = gal * GAL;
      return {
        category: "conversiones",
        statement: `Se cargan ${gal} galones de combustible. Si 1 galón = ${GAL} L, ¿cuántos litros son?`,
        answer: ans,
        maxDecimals: 1,
        unit: "L",
        distractors: [gal / GAL, gal * 3.875, gal * 4.546],
        steps: [`De galones a litros se multiplica por ${GAL}.`, `${gal} × ${GAL} = ${n(ans)} L`],
      };
    },
  },
  {
    id: "conv-horas-minutos",
    levels: [2],
    build: (rng) => {
      const whole = randInt(rng, 1, 4);
      const frac = pick(rng, [0.2, 0.25, 0.4, 0.5, 0.6, 0.75, 0.8]);
      const h = whole + frac;
      const ans = Math.round(h * 60);
      return {
        category: "conversiones",
        statement: `Un vuelo dura ${n(h)} horas. ¿Cuántos minutos son?`,
        answer: ans,
        maxDecimals: 0,
        unit: "min",
        distractors: [whole * 60 + Math.round(frac * 100), Math.round(h * 100), ans + 10],
        steps: [
          `1 h = 60 min, así que se multiplica por 60.`,
          `${n(h)} × 60 = ${ans} min`,
          `Error típico: leer ${n(h)} h como ${whole} h ${Math.round(frac * 100)} min.`,
        ],
      };
    },
  },
  {
    id: "area-rectangulo",
    levels: [2],
    build: (rng) => {
      const a = randInt(rng, 12, 60);
      let b = randInt(rng, 6, 40);
      if (b === a) b--;
      return {
        category: "geometria",
        statement: `Un hangar rectangular mide ${a} m de largo por ${b} m de ancho. ¿Cuál es el área de su piso?`,
        answer: a * b,
        maxDecimals: 0,
        unit: "m²",
        distractors: [2 * (a + b), (a * b) / 2, a + b],
        steps: [`Área del rectángulo = largo × ancho`, `${a} × ${b} = ${n(a * b)} m²`],
      };
    },
  },
  {
    id: "circunferencia",
    levels: [2],
    build: (rng) => {
      const d = randInt(rng, 4, 60);
      const ans = PI * d;
      return {
        category: "geometria",
        statement: `La rueda de un tren de aterrizaje tiene un diámetro de ${d} cm. Considera π = ${PI}. ¿Cuál es su circunferencia?`,
        answer: ans,
        maxDecimals: 2,
        unit: "cm",
        distractors: [PI * 2 * d, (PI * d) / 2, PI * (d / 2) ** 2],
        steps: [`Circunferencia = π × diámetro`, `${PI} × ${d} = ${n(ans)} cm`],
      };
    },
  },
  {
    id: "area-triangulo",
    levels: [2],
    build: (rng) => {
      const b = 2 * randInt(rng, 3, 15);
      const h = randInt(rng, 4, 20);
      const ans = (b * h) / 2;
      return {
        category: "geometria",
        statement: `Una señal triangular tiene ${b} cm de base y ${h} cm de altura. ¿Cuál es su área?`,
        answer: ans,
        maxDecimals: 0,
        unit: "cm²",
        distractors: [b * h, b + h, ans / 2],
        steps: [`Área del triángulo = base × altura ÷ 2`, `${b} × ${h} ÷ 2 = ${n(ans)} cm²`],
      };
    },
  },
];

// ── Nivel 3: combinados, áreas, volúmenes, conversiones con decimales ────

const L3: CalcTemplate[] = [
  {
    id: "volumen-cilindro",
    levels: [3],
    build: (rng) => {
      const r = randInt(rng, 1, 5);
      const h = randInt(rng, 2, 12);
      const ans = PI * r * r * h;
      return {
        category: "geometria",
        statement: `Un tanque de combustible cilíndrico tiene un radio de ${r} m y una altura de ${h} m. Considerando π = ${PI}, ¿cuál es su volumen total?`,
        answer: ans,
        maxDecimals: 2,
        unit: "m³",
        distractors: [PI * (2 * r) ** 2 * h, PI * r * h, 2 * PI * r * h, PI * r * r],
        steps: [
          `Volumen del cilindro = π × r² × h`,
          `${PI} × ${r}² × ${h} = ${PI} × ${r * r} × ${h} = ${n(ans)} m³`,
        ],
      };
    },
  },
  {
    id: "volumen-caja-litros",
    levels: [3],
    build: (rng) => {
      const l = randInt(rng, 15, 40) / 10;
      const w = randInt(rng, 8, 20) / 10;
      const h = randInt(rng, 5, 15) / 10;
      const v = l * w * h;
      const ans = roundTo(v * 1000, 0);
      return {
        category: "combinados",
        statement: `Un depósito de agua mide ${n(l)} m × ${n(w)} m × ${n(h)} m. Si 1 m³ = 1,000 L, ¿cuántos litros caben?`,
        answer: ans,
        maxDecimals: 0,
        unit: "L",
        distractors: [v * 100, v * 10000, (l + w + h) * 1000],
        steps: [
          `Volumen = largo × ancho × alto = ${n(l)} × ${n(w)} × ${n(h)} = ${n(v)} m³`,
          `${n(v)} m³ × 1,000 = ${n(ans)} L`,
        ],
      };
    },
  },
  {
    id: "area-trapecio",
    levels: [3],
    build: (rng) => {
      const [B, b, h] = until(
        () => {
          const B0 = randInt(rng, 8, 24);
          return [B0, randInt(rng, 3, B0 - 2), randInt(rng, 3, 14)] as const;
        },
        ([B0, b0, h0]) => ((B0 + b0) * h0) % 2 === 0,
      );
      const ans = ((B + b) * h) / 2;
      return {
        category: "geometria",
        statement: `Una zona de estacionamiento tiene forma de trapecio con bases de ${B} m y ${b} m, y una altura de ${h} m. ¿Cuál es su área?`,
        answer: ans,
        maxDecimals: 0,
        unit: "m²",
        distractors: [(B + b) * h, B * h, b * h],
        steps: [`Área del trapecio = (B + b) × h ÷ 2`, `(${B} + ${b}) × ${h} ÷ 2 = ${n(ans)} m²`],
      };
    },
  },
  {
    id: "area-circulo-diametro",
    levels: [3],
    build: (rng) => {
      const r = randInt(rng, 2, 12);
      const d = 2 * r;
      const ans = PI * r * r;
      return {
        category: "geometria",
        statement: `Una zona de exclusión circular alrededor de una antena tiene ${d} km de diámetro. Considera π = ${PI}. ¿Cuál es su área?`,
        answer: ans,
        maxDecimals: 2,
        unit: "km²",
        distractors: [PI * d * d, PI * d, 2 * PI * r * 2],
        steps: [
          `Primero el radio: ${d} ÷ 2 = ${r} km`,
          `Área = π × r² = ${PI} × ${r * r} = ${n(ans)} km²`,
          `Error típico: usar el diámetro como radio.`,
        ],
      };
    },
  },
  {
    id: "consumo-minutos",
    levels: [3],
    build: (rng) => {
      const rate = pick(rng, [1.5, 1.8, 2.4, 2.5, 3.2, 4.5]);
      const m = pick(rng, [10, 15, 20, 30, 40, 45]);
      const total = 60 + m;
      const ans = rate * total;
      return {
        category: "combinados",
        statement: `Un turbohélice consume ${n(rate)} kg de combustible por minuto. ¿Cuánto consume en un vuelo de 1 h ${m} min?`,
        answer: ans,
        maxDecimals: 1,
        unit: "kg",
        distractors: [rate * (100 + m), rate * 60, rate * m],
        steps: [
          `1 h ${m} min = 60 + ${m} = ${total} min`,
          `${n(rate)} kg/min × ${total} min = ${n(ans)} kg`,
        ],
      };
    },
  },
  {
    id: "pct-ocupacion",
    levels: [3],
    build: (rng) => {
      const seats = pick(rng, [120, 140, 160, 180, 200, 220, 240]);
      const p = pick(rng, [45, 55, 60, 65, 70, 75, 80, 85, 90, 95]);
      const occ = (seats * p) / 100;
      const ans = seats - occ;
      return {
        category: "porcentajes",
        statement: `Un avión de ${seats} asientos despega con una ocupación del ${p} %. ¿Cuántos asientos van vacíos?`,
        answer: ans,
        maxDecimals: 0,
        distractors: [occ, 100 - p, seats - p],
        steps: [
          `Asientos vacíos = ${100 - p} % (100 % − ${p} %)`,
          `${seats} × ${n((100 - p) / 100)} = ${ans}`,
        ],
      };
    },
  },
  {
    id: "conv-libras-kg",
    levels: [3],
    build: (rng) => {
      const kg = randInt(rng, 11, 40);
      const lb = roundTo(kg * 2.2, 1);
      return {
        category: "conversiones",
        statement: `Una maleta pesa ${n(lb)} lb. Si 1 kg = 2.2 lb, ¿cuántos kilogramos pesa?`,
        answer: kg,
        maxDecimals: 1,
        unit: "kg",
        distractors: [lb * 2.2, lb / 2, lb - 2.2],
        steps: [`De libras a kilogramos se divide entre 2.2.`, `${n(lb)} ÷ 2.2 = ${kg} kg`],
      };
    },
  },
  {
    id: "tiempo-desde-velocidad",
    levels: [3],
    build: (rng) => {
      const gs = 20 * randInt(rng, 6, 24);
      const t = pick(rng, [30, 45, 75, 90, 105, 150]);
      const dist = (gs * t) / 60;
      const whole = Math.floor(t / 60);
      const fracH = (t % 60) / 60;
      return {
        category: "operaciones",
        statement: `Un avión con velocidad respecto al suelo de ${gs} kt debe recorrer ${dist} NM. ¿Cuántos minutos tarda?`,
        answer: t,
        maxDecimals: 0,
        unit: "min",
        distractors: [whole * 60 + Math.round(fracH * 100), (gs / dist) * 60, (dist / gs) * 100],
        steps: [
          `Tiempo = distancia ÷ velocidad = ${dist} ÷ ${gs} = ${n(dist / gs)} h`,
          `${n(dist / gs)} h × 60 = ${t} min`,
        ],
      };
    },
  },
  {
    id: "despeje-altura-triangulo",
    levels: [3],
    build: (rng) => {
      const b = 2 * randInt(rng, 2, 10);
      const h = randInt(rng, 3, 20);
      const A = (b * h) / 2;
      return {
        category: "geometria",
        statement: `Un triángulo tiene un área de ${A} cm² y una base de ${b} cm. ¿Cuál es su altura?`,
        answer: h,
        maxDecimals: 0,
        unit: "cm",
        distractors: [A / b, 2 * A * b, A - b],
        steps: [
          `A = b × h ÷ 2  →  h = 2 × A ÷ b`,
          `h = 2 × ${A} ÷ ${b} = ${h} cm`,
          `Error típico: olvidar multiplicar por 2 (${A} ÷ ${b}).`,
        ],
      };
    },
  },
  {
    id: "temperatura-isa",
    levels: [3],
    build: (rng) => {
      const k = randInt(rng, 2, 16);
      const ans = 15 - 2 * k;
      return {
        category: "operaciones",
        statement: `En la atmósfera estándar la temperatura es de 15 °C al nivel del mar y baja 2 °C por cada 1,000 ft. ¿Qué temperatura hay a ${n(k * 1000)} ft?`,
        answer: ans,
        maxDecimals: 0,
        unit: "°C",
        allowNonPositive: true,
        distractors: [15 + 2 * k, 15 - k, -2 * k],
        steps: [
          `Descenso = 2 °C × ${k} (miles de ft) = ${2 * k} °C`,
          `15 − ${2 * k} = ${n(ans)} °C`,
        ],
      };
    },
  },
];

// ── Nivel 4: varios pasos, porcentajes combinados, unidades distintas ────

const L4: CalcTemplate[] = [
  {
    id: "pct-sucesivos",
    levels: [4],
    build: (rng) => {
      const [base, p1, p2] = until(
        () =>
          [
            randInt(rng, 8, 60) * 100,
            pick(rng, [10, 20, 25, 30, 40, 50]),
            pick(rng, [10, 20, 25]),
          ] as const,
        ([b, a, c]) => exactAt((b * (100 + a) * (100 - c)) / 10000, 0),
      );
      const up = (base * (100 + p1)) / 100;
      const ans = (up * (100 - p2)) / 100;
      return {
        category: "porcentajes",
        statement: `Una ruta transportaba ${n(base)} pasajeros al mes. En marzo subió un ${p1} % y en abril bajó un ${p2} % respecto a marzo. ¿Cuántos pasajeros hubo en abril?`,
        answer: ans,
        maxDecimals: 0,
        distractors: [(base * (100 + p1 - p2)) / 100, up, base],
        steps: [
          `Marzo: ${n(base)} × ${n(1 + p1 / 100)} = ${n(up)}`,
          `Abril: ${n(up)} × ${n(1 - p2 / 100)} = ${n(ans)}`,
          `Los porcentajes sucesivos no se suman: cada uno se aplica sobre la nueva base.`,
        ],
      };
    },
  },
  {
    id: "pct-variacion-base",
    levels: [4],
    build: (rng) => {
      const [ra, rb] = pick(rng, [
        [4, 5],
        [5, 4],
        [1, 2],
        [2, 1],
        [2, 5],
        [1, 4],
      ] as const);
      const k = randInt(rng, 3, 30) * (ra === 1 || rb === 1 ? 10 : 20);
      const a = ra * k;
      const b = rb * k;
      const up = b > a;
      const diff = Math.abs(b - a);
      const ans = (diff / a) * 100;
      return {
        category: "porcentajes",
        statement: `Los vuelos semanales de una ruta pasaron de ${n(a)} a ${n(b)}. ¿En qué porcentaje ${up ? "aumentaron" : "disminuyeron"}?`,
        answer: ans,
        maxDecimals: 1,
        unit: "%",
        distractors: [(diff / b) * 100, (b / a) * 100, diff],
        steps: [
          `Variación = ${n(b)} − ${n(a)} = ${up ? "" : "−"}${n(diff)}`,
          `Se divide entre el valor INICIAL: ${n(diff)} ÷ ${n(a)} × 100 = ${n(ans)} %`,
          `Error típico: dividir entre el valor final (${n(b)}).`,
        ],
      };
    },
  },
  {
    id: "conv-ascenso-ms",
    levels: [4],
    build: (rng) => {
      const fpm = 500 * randInt(rng, 1, 7);
      const ans = (fpm * FT_M) / 60;
      return {
        category: "conversiones",
        statement: `Un avión asciende a ${n(fpm)} ft/min. Si 1 ft = ${FT_M} m, ¿cuál es su régimen de ascenso en m/s?`,
        answer: ans,
        maxDecimals: 2,
        unit: "m/s",
        distractors: [fpm * FT_M, fpm / FT_M / 60, (fpm * FT_M) / 100],
        steps: [
          `ft/min → m/min: ${n(fpm)} × ${FT_M} = ${n(fpm * FT_M)} m/min`,
          `m/min → m/s: ${n(fpm * FT_M)} ÷ 60 = ${n(ans)} m/s`,
        ],
      };
    },
  },
  {
    id: "conv-kmh-ms",
    levels: [4],
    build: (rng) => {
      const ms = randInt(rng, 4, 25);
      const kmh = ms * 3.6;
      return {
        category: "conversiones",
        statement: `Un vehículo de plataforma circula a ${n(kmh)} km/h. Sabiendo que 1 km = 1,000 m y 1 h = 3,600 s, ¿a cuántos m/s circula?`,
        answer: ms,
        maxDecimals: 1,
        unit: "m/s",
        distractors: [kmh * 3.6, (kmh * 1000) / 60, kmh / 2],
        steps: [
          `${n(kmh)} km/h = ${n(kmh * 1000)} m en 3,600 s`,
          `${n(kmh * 1000)} ÷ 3,600 = ${ms} m/s (equivale a dividir entre 3.6)`,
        ],
      };
    },
  },
  {
    id: "conv-galones-kg",
    levels: [4],
    build: (rng) => {
      const gal = 250 * randInt(rng, 1, 8);
      const L = gal * GAL;
      const ans = L * 0.8;
      return {
        category: "conversiones",
        statement: `Se cargan ${n(gal)} galones de Jet A-1 con densidad de 0.8 kg/L. Si 1 galón = ${GAL} L, ¿cuántos kilogramos de combustible se cargaron?`,
        answer: ans,
        maxDecimals: 1,
        unit: "kg",
        distractors: [L, L / 0.8, gal * 0.8],
        steps: [
          `Galones → litros: ${n(gal)} × ${GAL} = ${n(L)} L`,
          `Litros → kg: ${n(L)} × 0.8 = ${n(ans)} kg`,
        ],
      };
    },
  },
  {
    id: "area-hexagono",
    levels: [4],
    build: (rng) => {
      const s = randInt(rng, 4, 12);
      const a = roundTo(s * 0.866, 1);
      const ans = 3 * s * a;
      return {
        category: "geometria",
        statement: `Un helipuerto tiene forma de hexágono regular de ${s} m de lado y ${n(a)} m de apotema. ¿Cuál es su área? (A = perímetro × apotema ÷ 2)`,
        answer: ans,
        maxDecimals: 1,
        unit: "m²",
        distractors: [6 * s * a, (s * a) / 2, 6 * s],
        steps: [`Perímetro = 6 × ${s} = ${6 * s} m`, `A = ${6 * s} × ${n(a)} ÷ 2 = ${n(ans)} m²`],
      };
    },
  },
  {
    id: "regla3-inversa",
    levels: [4],
    build: (rng) => {
      const useSpeed = rng() < 0.5;
      if (useSpeed) {
        const [v1, v2, t1] = until(
          () =>
            [
              20 * randInt(rng, 10, 24),
              20 * randInt(rng, 10, 24),
              pick(rng, [30, 36, 40, 45, 48, 60, 72, 90]),
            ] as const,
          ([a, b, t]) => a !== b && exactAt((a * t) / b, 0),
        );
        const ans = (v1 * t1) / v2;
        return {
          category: "operaciones",
          statement: `A ${v1} kt un avión cubre un tramo en ${t1} min. ¿Cuántos minutos tardaría en el mismo tramo a ${v2} kt?`,
          answer: ans,
          maxDecimals: 1,
          unit: "min",
          distractors: [(v2 * t1) / v1, t1 + (v1 - v2) / 10, t1 - (v1 - v2) / 10],
          steps: [
            `Proporción inversa: a más velocidad, menos tiempo.`,
            `Distancia constante: ${v1} × ${t1} = ${v2} × t`,
            `t = ${v1} × ${t1} ÷ ${v2} = ${n(ans)} min`,
          ],
        };
      }
      const [a, b, t] = until(
        () => [randInt(rng, 2, 9), randInt(rng, 2, 12), 5 * randInt(rng, 4, 16)] as const,
        ([a0, b0, t0]) => a0 !== b0 && exactAt((a0 * t0) / b0, 0),
      );
      const ans = (a * t) / b;
      return {
        category: "operaciones",
        statement: `${a} operarios cargan un avión en ${t} min. Trabajando al mismo ritmo, ¿cuántos minutos tardarían ${b} operarios?`,
        answer: ans,
        maxDecimals: 1,
        unit: "min",
        distractors: [(b * t) / a, t - (b - a), t + (b - a) * 5],
        steps: [
          `Proporción inversa: más operarios, menos tiempo.`,
          `Trabajo total = ${a} × ${t} = ${a * t} min·operario`,
          `${a * t} ÷ ${b} = ${n(ans)} min`,
        ],
      };
    },
  },
  {
    id: "hora-llegada-medianoche",
    levels: [4],
    build: (rng) => {
      const dep = randInt(rng, 20, 23) * 60 + pick(rng, [5, 15, 25, 35, 40, 50]);
      const dur = randInt(rng, 2, 5) * 60 + pick(rng, [15, 25, 35, 45, 55]);
      const arr = dep + dur;
      return {
        category: "operaciones",
        statement: `Un vuelo sale a las ${fmtClock(dep)} UTC y dura ${fmtDur(dur)}. ¿A qué hora UTC llega?`,
        answer: arr,
        maxDecimals: 0,
        format: fmtClock,
        allowNonPositive: true,
        distractors: [arr - 60, arr + 60, arr + 40],
        steps: [
          `${fmtClock(dep)} + ${fmtDur(dur)}: suma minutos (si pasan de 60, se lleva 1 h).`,
          `Al pasar de las 24:00 se reinicia el reloj: llegada ${fmtClock(arr)} UTC del día siguiente.`,
        ],
      };
    },
  },
  {
    id: "conv-celsius-fahrenheit",
    levels: [4],
    build: (rng) => {
      const c = 5 * randInt(rng, -4, 8);
      const ans = (c * 9) / 5 + 32;
      return {
        category: "conversiones",
        statement: `La temperatura en plataforma es de ${n(c)} °C. Si °F = °C × 9/5 + 32, ¿cuántos °F son?`,
        answer: ans,
        maxDecimals: 1,
        unit: "°F",
        allowNonPositive: true,
        distractors: [(c * 9) / 5, ((c + 32) * 9) / 5, (c * 5) / 9 + 32],
        steps: [`${n(c)} × 9/5 = ${n((c * 9) / 5)}`, `${n((c * 9) / 5)} + 32 = ${n(ans)} °F`],
      };
    },
  },
];

// ── Nivel 5: problemas complejos, elegir la fórmula, varios pasos ────────

const L5: CalcTemplate[] = [
  {
    id: "area-compuesta",
    levels: [5],
    build: (rng) => {
      const L = randInt(rng, 8, 30);
      const W = 2 * randInt(rng, 2, 8);
      const r = W / 2;
      const semi = (PI * r * r) / 2;
      const ans = L * W + semi;
      return {
        category: "geometria",
        statement: `Una plataforma tiene forma de rectángulo de ${L} m × ${W} m con un semicírculo adosado sobre el lado de ${W} m. Considera π = ${PI}. ¿Cuál es su área total?`,
        answer: ans,
        maxDecimals: 2,
        unit: "m²",
        distractors: [L * W + PI * r * r, L * W + (PI * W * W) / 2, L * W],
        steps: [
          `Rectángulo: ${L} × ${W} = ${L * W} m²`,
          `Semicírculo de radio ${W} ÷ 2 = ${r} m: ${PI} × ${r}² ÷ 2 = ${n(semi)} m²`,
          `Total: ${L * W} + ${n(semi)} = ${n(ans)} m²`,
        ],
      };
    },
  },
  {
    id: "tiempo-llenado-tanque",
    levels: [5],
    build: (rng) => {
      const [r, h, T] = until(
        () =>
          [
            randInt(rng, 1, 3),
            randInt(rng, 1, 4),
            pick(rng, [10, 20, 25, 40, 50, 80, 100]),
          ] as const,
        ([r0, h0, t0]) => exactAt((3140 * r0 * r0 * h0) / t0, 0),
      );
      const V = 3140 * r * r * h;
      const rate = V / T;
      return {
        category: "combinados",
        statement: `Un tanque cilíndrico de ${r} m de radio y ${h} m de altura se llena con una bomba de ${n(rate)} L/min. Considera π = ${PI} y 1 m³ = 1,000 L. ¿En cuántos minutos se llena?`,
        answer: T,
        maxDecimals: 1,
        unit: "min",
        distractors: [T * 4, (2 * PI * r * h * 1000) / rate, T / 10],
        steps: [
          `Volumen = π × r² × h = ${PI} × ${r * r} × ${h} = ${n(V / 1000)} m³ = ${n(V)} L`,
          `Tiempo = ${n(V)} L ÷ ${n(rate)} L/min = ${T} min`,
        ],
      };
    },
  },
  {
    id: "combustible-planeacion",
    levels: [5],
    build: (rng) => {
      const flow = 200 * randInt(rng, 9, 16);
      const h = randInt(rng, 1, 4);
      const m = pick(rng, [15, 30, 45]);
      const res = pick(rng, [30, 45]);
      const ans = flow * (h + (m + res) / 60);
      return {
        category: "combinados",
        statement: `Un avión consume ${n(flow)} kg/h. El vuelo dura ${h} h ${m} min y se exigen ${res} min de reserva. ¿Cuál es el combustible mínimo a cargar?`,
        answer: ans,
        maxDecimals: 0,
        unit: "kg",
        distractors: [flow * (h + (m + res) / 100), flow * (h + m / 60), flow * (h + 1)],
        steps: [
          `Tiempo total = ${h} h ${m} min + ${res} min = ${n(h + (m + res) / 60)} h`,
          `${n(flow)} kg/h × ${n(h + (m + res) / 60)} h = ${n(ans)} kg`,
          `Error típico: tratar los minutos como decimales (${m} min ≠ 0.${m} h).`,
        ],
      };
    },
  },
  {
    id: "viento-tiempo",
    levels: [5],
    build: (rng) => {
      const tas = 10 * randInt(rng, 16, 30);
      const wind = 10 * randInt(rng, 2, 6);
      const gs = tas - wind;
      const t = pick(rng, [1, 1.5, 2, 2.5, 3]);
      const dist = gs * t;
      const whole = Math.floor(t);
      return {
        category: "combinados",
        statement: `Un avión vuela con velocidad verdadera de ${tas} kt y un viento de frente de ${wind} kt. ¿Cuántos minutos tarda en recorrer ${n(dist)} NM?`,
        answer: t * 60,
        maxDecimals: 0,
        unit: "min",
        distractors: [
          (dist / (tas + wind)) * 60,
          (dist / tas) * 60,
          whole * 60 + Math.round((t - whole) * 100),
        ],
        steps: [
          `Velocidad respecto al suelo = ${tas} − ${wind} = ${gs} kt`,
          `Tiempo = ${n(dist)} ÷ ${gs} = ${n(t)} h = ${t * 60} min`,
        ],
      };
    },
  },
  {
    id: "pct-tanque-litros",
    levels: [5],
    build: (rng) => {
      const p = pick(rng, [20, 25, 40, 50, 80]);
      const fuel = 20 * randInt(rng, 2, 12);
      const cap = (fuel * 100) / p;
      const ans = fuel * GAL;
      return {
        category: "combinados",
        statement: `El tanque auxiliar de un avión tiene capacidad de ${n(cap)} galones y está al ${p} %. Si 1 galón = ${GAL} L, ¿cuántos litros contiene?`,
        answer: ans,
        maxDecimals: 1,
        unit: "L",
        distractors: [fuel, (cap - fuel) * GAL, cap * GAL],
        steps: [
          `Combustible = ${n(cap)} × ${n(p / 100)} = ${fuel} gal`,
          `${fuel} gal × ${GAL} = ${n(ans)} L`,
        ],
      };
    },
  },
  {
    id: "volumen-prisma-hexagonal",
    levels: [5],
    build: (rng) => {
      const s = randInt(rng, 2, 8);
      const a = roundTo(s * 0.866, 1);
      const h = randInt(rng, 2, 10);
      const base = 3 * s * a;
      const ans = base * h;
      return {
        category: "geometria",
        statement: `Un depósito tiene forma de prisma hexagonal regular: ${s} m de lado, ${n(a)} m de apotema y ${h} m de altura. ¿Cuál es su volumen?`,
        answer: ans,
        maxDecimals: 1,
        unit: "m³",
        distractors: [2 * base * h, base, 6 * s * h],
        steps: [
          `Área de la base (hexágono) = perímetro × apotema ÷ 2 = ${6 * s} × ${n(a)} ÷ 2 = ${n(base)} m²`,
          `Volumen = área de la base × altura = ${n(base)} × ${h} = ${n(ans)} m³`,
        ],
      };
    },
  },
  {
    id: "despeje-raiz",
    levels: [5],
    build: (rng) => {
      const [v, a] = until(
        () => [2 * randInt(rng, 10, 40), pick(rng, [1, 2, 4, 5])] as const,
        ([v0, a0]) => exactAt((v0 * v0) / (2 * a0), 0),
      );
      const d = (v * v) / (2 * a);
      return {
        category: "operaciones",
        statement: `La distancia de frenado se calcula con d = v² ÷ (2a). Si un avión necesita ${n(d)} m para detenerse con una desaceleración de ${a} m/s², ¿cuál era su velocidad en m/s?`,
        answer: v,
        maxDecimals: 1,
        unit: "m/s",
        distractors: [2 * a * d, d / (2 * a), Math.sqrt(d)],
        steps: [
          `Despeje: v² = 2 × a × d  →  v = √(2 × a × d)`,
          `v = √(2 × ${a} × ${n(d)}) = √${n(2 * a * d)} = ${v} m/s`,
        ],
      };
    },
  },
];

// ── Reto final (nivel 6): 2+ conceptos con datos irrelevantes ────────────

const L6: CalcTemplate[] = [
  {
    id: "reto-combustible-reserva",
    levels: [6],
    build: (rng) => {
      const flow = 100 * randInt(rng, 20, 32);
      const h = randInt(rng, 1, 3);
      const m = pick(rng, [12, 18, 24, 36, 48]);
      const res = pick(rng, [30, 45]);
      const pax = randInt(rng, 120, 180);
      const span = randInt(rng, 28, 36);
      const T = h + (m + res) / 60;
      const ans = flow * T;
      return {
        category: "combinados",
        statement: `Un avión con ${pax} pasajeros y ${span} m de envergadura consume ${n(flow)} kg/h. El vuelo dura ${h} h ${m} min, cruzará a 35,000 ft y debe llevar ${res} min de reserva. ¿Cuántos kg de combustible necesita como mínimo?`,
        answer: ans,
        maxDecimals: 0,
        unit: "kg",
        distractors: [flow * (h + (m + res) / 100), flow * (h + m / 60), flow * (h + m / 60) + res],
        steps: [
          `Datos irrelevantes: pasajeros, envergadura y altitud de crucero.`,
          `Tiempo total = ${h} h ${m} min + ${res} min = ${n(T)} h`,
          `${n(flow)} kg/h × ${n(T)} h = ${n(ans)} kg`,
        ],
      };
    },
  },
  {
    id: "reto-tanque-porcentaje",
    levels: [6],
    build: (rng) => {
      const r = randInt(rng, 1, 3);
      const h = randInt(rng, 2, 5);
      const p = 5 * randInt(rng, 6, 18);
      const weight = 50 * randInt(rng, 4, 20);
      const full = 3140 * r * r * h;
      const ans = (full * p) / 100;
      return {
        category: "combinados",
        statement: `Un tanque cilíndrico de ${r} m de radio y ${h} m de altura pesa ${weight} kg vacío y fue instalado hace 6 años. Hoy está lleno al ${p} %. Considera π = ${PI} y 1 m³ = 1,000 L. ¿Cuántos litros contiene?`,
        answer: ans,
        maxDecimals: 1,
        unit: "L",
        distractors: [full, (PI * 4 * r * r * h * 1000 * p) / 100, (full * (100 - p)) / 100],
        steps: [
          `Datos irrelevantes: peso del tanque y antigüedad.`,
          `Volumen = ${PI} × ${r * r} × ${h} = ${n(full / 1000)} m³ = ${n(full)} L`,
          `${p} % de ${n(full)} = ${n(ans)} L`,
        ],
      };
    },
  },
  {
    id: "reto-viento-combustible",
    levels: [6],
    build: (rng) => {
      const tas = 10 * randInt(rng, 22, 32);
      const wind = 10 * randInt(rng, 2, 6);
      const gs = tas - wind;
      const t = pick(rng, [1, 1.5, 2, 2.5]);
      const dist = gs * t;
      const flow = 100 * randInt(rng, 8, 30);
      const ans = flow * t;
      return {
        category: "combinados",
        statement: `Un avión a FL250 con temperatura exterior de −35 °C vuela con velocidad verdadera de ${tas} kt y viento de frente de ${wind} kt. Consume ${n(flow)} kg/h. ¿Cuánto combustible gasta en un tramo de ${n(dist)} NM?`,
        answer: ans,
        maxDecimals: 0,
        unit: "kg",
        distractors: [(flow * dist) / tas, (flow * dist) / (tas + wind), flow * (t + 0.5)],
        steps: [
          `Datos irrelevantes: nivel de vuelo y temperatura.`,
          `Velocidad respecto al suelo = ${tas} − ${wind} = ${gs} kt`,
          `Tiempo = ${n(dist)} ÷ ${gs} = ${n(t)} h`,
          `Combustible = ${n(flow)} × ${n(t)} = ${n(ans)} kg`,
        ],
      };
    },
  },
  {
    id: "reto-recubrimiento-hangar",
    levels: [6],
    build: (rng) => {
      const [L, W, p] = until(
        () =>
          [5 * randInt(rng, 6, 16), 5 * randInt(rng, 4, 10), pick(rng, [10, 15, 20, 25])] as const,
        ([l, w, q]) => exactAt((l * w * q) / 100, 0),
      );
      const H = randInt(rng, 9, 16);
      const area = L * W;
      const ans = (area * (100 + p)) / 100;
      return {
        category: "combinados",
        statement: `Un hangar mide ${L} m de largo, ${W} m de ancho y ${H} m de alto. Se cubrirá el piso con resina y se debe comprar un ${p} % extra por desperdicio. ¿Cuántos m² de resina se deben comprar?`,
        answer: ans,
        maxDecimals: 0,
        unit: "m²",
        distractors: [(L * W * H * (100 + p)) / 100, area, (area * (100 - p)) / 100],
        steps: [
          `Dato irrelevante: la altura (sólo se cubre el piso).`,
          `Área del piso = ${L} × ${W} = ${n(area)} m²`,
          `Con ${p} % extra: ${n(area)} × ${n(1 + p / 100)} = ${n(ans)} m²`,
        ],
      };
    },
  },
  {
    id: "reto-capacidad-bodega",
    levels: [6],
    build: (rng) => {
      const pax = randInt(rng, 60, 150);
      const kg = randInt(rng, 12, 20);
      const lb = roundTo(kg * 2.2, 1);
      const load = pax * kg;
      const cap = 100 * Math.ceil((load + 200 + randInt(rng, 0, 800)) / 100);
      const ans = cap - load;
      return {
        category: "combinados",
        statement: `El vuelo 418 sale a las 07:15 con ${pax} pasajeros; cada uno documenta en promedio una maleta de ${n(lb)} lb. La bodega admite ${n(cap)} kg. Si 1 kg = 2.2 lb, ¿cuántos kg de capacidad quedan libres?`,
        answer: ans,
        maxDecimals: 0,
        unit: "kg",
        distractors: [load, cap - pax * (lb / 2), cap - load - pax],
        steps: [
          `Datos irrelevantes: número de vuelo y hora de salida.`,
          `Maleta promedio = ${n(lb)} ÷ 2.2 = ${kg} kg`,
          `Equipaje total = ${pax} × ${kg} = ${n(load)} kg`,
          `Capacidad libre = ${n(cap)} − ${n(load)} = ${n(ans)} kg`,
        ],
      };
    },
  },
  {
    id: "reto-precio-boleto",
    levels: [6],
    build: (rng) => {
      const [base, d] = until(
        () => [100 * randInt(rng, 15, 80), pick(rng, [10, 20, 25, 30])] as const,
        ([b, dd]) => exactAt((b * (100 - dd) * 116) / 10000, 0),
      );
      const km = 50 * randInt(rng, 10, 40);
      const net = (base * (100 - d)) / 100;
      const ans = (net * 116) / 100;
      return {
        category: "combinados",
        statement: `Un boleto para una ruta de ${n(km)} km y 2 h de duración tiene tarifa base de $${n(base)}. Se aplica un descuento del ${d} % sobre la tarifa y después un impuesto del 16 % sobre el precio con descuento. ¿Cuánto se paga?`,
        answer: ans,
        maxDecimals: 0,
        prefix: "$",
        distractors: [(base * (100 - d + 16)) / 100, net, (base * 116) / 100],
        steps: [
          `Datos irrelevantes: distancia y duración del vuelo.`,
          `Con descuento: ${n(base)} × ${n(1 - d / 100)} = ${n(net)}`,
          `Con impuesto: ${n(net)} × 1.16 = $${n(ans)}`,
        ],
      };
    },
  },
  {
    id: "reto-punto-descenso",
    levels: [6],
    build: (rng) => {
      const [cruise, target, rod, gs] = until(
        () =>
          [
            1000 * randInt(rng, 28, 39),
            1000 * randInt(rng, 2, 5),
            pick(rng, [1000, 1500, 2000, 2500]),
            30 * randInt(rng, 8, 14),
          ] as const,
        ([c, t, r, g]) => exactAt((c - t) / r, 0) && exactAt((((c - t) / r) * g) / 60, 0),
      );
      const min = (cruise - target) / rod;
      const ans = (min * gs) / 60;
      const weight = 1000 * randInt(rng, 55, 75);
      return {
        category: "combinados",
        statement: `Un avión de ${n(weight)} kg cruza a ${n(cruise)} ft con temperatura exterior de −50 °C y debe descender a ${n(target)} ft a ${n(rod)} ft/min, con velocidad respecto al suelo de ${gs} kt. ¿A cuántas NM del punto de llegada debe iniciar el descenso?`,
        answer: ans,
        maxDecimals: 1,
        unit: "NM",
        distractors: [((cruise / rod) * gs) / 60, min * gs, min],
        steps: [
          `Datos irrelevantes: peso y temperatura.`,
          `Altura a perder = ${n(cruise)} − ${n(target)} = ${n(cruise - target)} ft`,
          `Tiempo = ${n(cruise - target)} ÷ ${n(rod)} = ${n(min)} min`,
          `Distancia = ${gs} kt × ${n(min)} ÷ 60 = ${n(ans)} NM`,
        ],
      };
    },
  },
];

/** Banco completo de plantillas (expuesto para las pruebas). */
export const CALC_TEMPLATES: readonly CalcTemplate[] = [...L1, ...L2, ...L3, ...L4, ...L5, ...L6];

function templatesFor(level: AonLevel): CalcTemplate[] {
  return CALC_TEMPLATES.filter((t) => t.levels.includes(level));
}

/** Normaliza cualquier número a un nivel válido 1-6. */
export function clampCalcLevel(level: number): AonLevel {
  return Math.max(1, Math.min(6, Math.round(level) || 1)) as AonLevel;
}

/** Un reactivo de una plantilla concreta (útil para pruebas exhaustivas). */
export function buildCalcFromTemplate(
  templateId: string,
  seed: number,
  level: AonLevel,
): CalcProblem {
  const tpl = CALC_TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) throw new Error(`calculos: plantilla desconocida ${templateId}`);
  const rng = mulberry32(deriveSeed(seed, level));
  return finalizeDraft(tpl.build(rng, level), rng, tpl.id, level);
}

/**
 * Sesión determinista: un reactivo por entrada de `levels`. Dentro de cada
 * nivel se reparte un mazo barajado de plantillas, así no se repite una
 * plantilla hasta agotar las de ese nivel.
 */
export function generateCalcSession(seed: number, levels: readonly number[]): CalcProblem[] {
  const deckRng = mulberry32(deriveSeed(seed, 0xca1c));
  const decks = new Map<AonLevel, CalcTemplate[]>();
  let lastId = "";
  return levels.map((raw, i) => {
    const level = clampCalcLevel(raw);
    let deck = decks.get(level) ?? [];
    if (deck.length === 0) {
      deck = shuffle(deckRng, templatesFor(level));
      // Evita repetir la última plantilla justo al rebarajar.
      if (deck.length > 1 && deck[deck.length - 1].id === lastId)
        deck.unshift(deck.pop() as CalcTemplate);
    }
    const tpl = deck.pop() as CalcTemplate;
    decks.set(level, deck);
    lastId = tpl.id;
    const rng = mulberry32(deriveSeed(seed, i + 1));
    return finalizeDraft(tpl.build(rng, level), rng, tpl.id, level);
  });
}

// ── Tutorial: ejemplos fijos, separados del banco real ───────────────────

/**
 * Ejemplos escritos a mano para el tutorial. No salen del generador ni
 * coinciden con sus plantillas, de modo que el tutorial nunca adelanta
 * reactivos reales.
 */
export const CALC_TUTORIAL: readonly CalcProblem[] = [
  {
    id: "tutorial-velocidad",
    level: 1,
    category: "operaciones",
    statement:
      "Un avión recorre 300 millas náuticas en 2 horas. ¿Cuál es su velocidad media en nudos?",
    options: ["150 kt", "600 kt", "302 kt"],
    values: [150, 600, 302],
    correctIndex: 0,
    answer: 150,
    rawAnswer: 150,
    decimals: 0,
    steps: [
      "Velocidad = distancia ÷ tiempo (1 nudo = 1 milla náutica por hora).",
      "300 NM ÷ 2 h = 150 kt",
      "600 sale de multiplicar en vez de dividir; 302 de sumar.",
    ],
  },
  {
    id: "tutorial-cilindro",
    level: 3,
    category: "geometria",
    statement:
      "Un tanque cilíndrico tiene un radio de 1 m y una altura de 3 m. Considerando π = 3.14, ¿cuál es su volumen?",
    options: ["37.68 m³", "9.42 m³", "18.84 m³"],
    values: [37.68, 9.42, 18.84],
    correctIndex: 1,
    answer: 9.42,
    rawAnswer: 9.42,
    decimals: 2,
    steps: [
      "Volumen del cilindro = π × r² × h",
      "3.14 × 1² × 3 = 9.42 m³",
      "37.68 resulta de usar el diámetro (2 m) como radio; 18.84 es el área lateral (2πrh).",
    ],
  },
  {
    id: "tutorial-descuento",
    level: 2,
    category: "porcentajes",
    statement: "Con un descuento del 20 %, un boleto cuesta $800. ¿Cuál era su precio original?",
    options: ["$960", "$640", "$1,000"],
    values: [960, 640, 1000],
    correctIndex: 2,
    answer: 1000,
    rawAnswer: 1000,
    decimals: 0,
    steps: [
      "Pagar con 20 % de descuento es pagar el 80 % del original.",
      "Original = 800 ÷ 0.8 = $1,000",
      "$960 sale del error típico de sumar el 20 % a $800.",
    ],
  },
];

// ── Resultado de la sesión ───────────────────────────────────────────────

/** Respuesta registrada a un reactivo presentado. `choice = null` = saltada. */
export interface CalcAnswer {
  index: number;
  choice: number | null;
  /** Segundos desde que se mostró el reactivo hasta confirmar/saltar. */
  sec: number;
}

/** Etiqueta de nivel para el desglose ("Nivel 3 · Intermediate", "Reto final"). */
export function calcLevelLabel(level: number): string {
  return level >= 6 ? "Reto final" : `Nivel ${level} · ${levelName(level)}`;
}

/**
 * Convierte las respuestas en `AonOutcome`.
 *
 * - En Examen el total es la sesión completa: lo no alcanzado cuenta como
 *   omitido. El desglose por categoría sólo incluye reactivos PRESENTADOS
 *   (respondidos o saltados), para que la falta de tiempo no se confunda con
 *   dificultad en una categoría.
 * - `presented` = reactivos que llegaron a mostrarse (incluye el que estaba en
 *   pantalla al agotarse el tiempo); define `levelReached`.
 */
export function buildCalcOutcome(
  problems: readonly CalcProblem[],
  answers: readonly CalcAnswer[],
  opts: {
    exam: boolean;
    presented: number;
    durationSec: number;
    interruptions: number;
    /** Reloj del examen (s), para el ritmo objetivo por pregunta. */
    examSec?: number | null;
  },
): AonOutcome {
  const total = opts.exam ? problems.length : answers.length;
  let correct = 0;
  let incorrect = 0;
  let skipped = 0;
  const times: number[] = [];
  const breakdown: AonBreakdownRow[] = [];
  for (const a of answers) {
    const p = problems[a.index];
    const ok = a.choice !== null && a.choice === p.correctIndex;
    if (a.choice === null) skipped++;
    else {
      times.push(a.sec);
      if (ok) correct++;
      else incorrect++;
    }
    tallyRow(breakdown, "Categoría", CALC_CATEGORY_LABEL[p.category], ok);
  }
  if (opts.exam) {
    for (const a of answers) {
      const p = problems[a.index];
      tallyRow(breakdown, "Nivel", calcLevelLabel(p.level), a.choice === p.correctIndex);
    }
  }
  const unreached = Math.max(0, total - answers.length);
  const omitted = skipped + unreached;
  const presented = problems.slice(0, Math.max(1, Math.min(problems.length, opts.presented)));
  const levelReached = presented.reduce<AonLevel>((m, p) => (p.level > m ? p.level : m), 1);
  const avg = mean(times);

  const cats = breakdown.filter((r) => r.group === "Categoría" && r.total > 0);
  const weakest = cats
    .slice()
    .sort((a, b) => a.correct / a.total - b.correct / b.total || b.total - a.total)[0];
  const metrics: AonMetric[] = [
    {
      key: "accuracy",
      label: "Precisión",
      value: `${pct(correct, total)}%`,
      hint: `${correct} de ${total} correctas`,
      higherIsBetter: true,
    },
    {
      key: "avg_time",
      label: "Tiempo medio por pregunta",
      value: fmtSec(avg),
      hint:
        opts.exam && opts.examSec && problems.length > 0
          ? `Ritmo objetivo: ${fmtSec(opts.examSec / problems.length, 0)} por pregunta`
          : "Sin presión de tiempo",
      higherIsBetter: false,
    },
    {
      key: "omitted",
      label: "Sin responder",
      value: String(omitted),
      hint: opts.exam ? `${skipped} saltadas · ${unreached} sin alcanzar` : `${skipped} saltadas`,
      higherIsBetter: false,
    },
    {
      key: "weakest",
      label: "Categoría a reforzar",
      value:
        weakest && weakest.correct < weakest.total
          ? `${weakest.label} (${pct(weakest.correct, weakest.total)}%)`
          : "—",
      hint: "Menor precisión entre las categorías presentadas",
    },
  ];
  const finalRows = answers.filter((a) => problems[a.index].level === 6);
  if (opts.exam && finalRows.length > 0) {
    const ok = finalRows.filter((a) => a.choice === problems[a.index].correctIndex).length;
    metrics.push({
      key: "final_challenge",
      label: "Reto final",
      value: `${ok}/${finalRows.length}`,
      hint: "Problemas combinados con datos irrelevantes",
      higherIsBetter: true,
    });
  }

  const raw: Record<string, number> = {
    answered: correct + incorrect,
    skipped,
    unreached,
    avgSec: avg ?? 0,
    durationSec: opts.durationSec,
  };
  for (const key of Object.keys(CALC_CATEGORY_LABEL) as CalcCategory[]) {
    const row = cats.find((r) => r.label === CALC_CATEGORY_LABEL[key]);
    raw[`cat_${key}_correct`] = row?.correct ?? 0;
    raw[`cat_${key}_total`] = row?.total ?? 0;
  }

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
    raw,
  };
}
