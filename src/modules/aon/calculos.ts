/**
 * AON · Cálculos — generador de problemas matemáticos de texto (spec 5.2).
 *
 * El banco se centra en cuatro familias (pedido del cliente): conversión de
 * unidades (tiempo, NM/km/ft/m, combustible, velocidad), regla de tres
 * (directa, inversa y compuesta), porcentajes y áreas / espacios. La
 * dificultad crece por nivel: un paso con enteros (1) → factores dados y
 * decimales (2-3) → cadenas de conversión y problemas compuestos (4-5) → reto
 * final con datos irrelevantes (6).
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

/**
 * Familia de problema: alimenta el desglose «Categoría» del reporte. El banco
 * se centra en cuatro familias: conversión de unidades, regla de tres /
 * proporciones, porcentajes y áreas / espacios (superficies y volúmenes).
 */
export type CalcCategory = "conversiones" | "proporciones" | "porcentajes" | "areas";

export const CALC_CATEGORY_LABEL: Record<CalcCategory, string> = {
  conversiones: "Conversión de unidades",
  proporciones: "Regla de tres",
  porcentajes: "Porcentajes",
  areas: "Áreas y espacios",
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
/** 1 milla náutica = 1.852 km (mismo factor que nudos → km/h). */
const NM_KM = KT_KMH;
const FT_M = 0.3048;

// ── Nivel 1: un paso, enteros (minutos↔horas, regla de tres directa, % directo, áreas) ─

const L1: CalcTemplate[] = [
  {
    id: "conv-minutos-horas",
    levels: [1],
    build: (rng) => {
      // 90 min queda reservado para el ejemplo del tutorial.
      const m = pick(rng, [30, 45, 75, 105, 135, 150, 165, 195, 210]);
      const h = m / 60;
      const whole = Math.floor(m / 60);
      const rest = m % 60;
      return {
        category: "conversiones",
        statement: pick(rng, [
          `¿A cuántas horas equivalen ${m} minutos?`,
          `Un tramo de vuelo dura ${m} minutos. ¿Cuántas horas son?`,
          `Una espera en circuito dura ${m} min. ¿Cuánto es en horas?`,
        ]),
        answer: h,
        maxDecimals: 2,
        unit: "h",
        distractors: [whole + rest / 100, m / 100, h + 0.25, h - 0.3],
        steps: [
          `1 h = 60 min, así que se divide entre 60.`,
          `${m} ÷ 60 = ${n(h)} h`,
          `Error típico: escribir ${whole} h ${rest} min como ${n(whole + rest / 100)} h.`,
        ],
      };
    },
  },
  {
    id: "conv-km-m",
    levels: [1],
    build: (rng) => {
      const tenths = randInt(rng, 12, 48);
      const v = tenths / 10;
      const ans = tenths * 100;
      const mass = rng() < 0.5;
      return {
        category: "conversiones",
        statement: mass
          ? `Un avión lleva ${n(v)} t de carga. Si 1 t = 1,000 kg, ¿cuántos kilogramos son?`
          : `Una pista mide ${n(v)} km. Si 1 km = 1,000 m, ¿cuántos metros mide?`,
        answer: ans,
        maxDecimals: 0,
        unit: mass ? "kg" : "m",
        distractors: [ans / 10, ans * 10, Math.floor(v) * 1000 + (tenths % 10) * 10],
        steps: [
          `De ${mass ? "t a kg" : "km a m"} se multiplica por 1,000 (el punto se recorre 3 lugares).`,
          `${n(v)} × 1,000 = ${n(ans)} ${mass ? "kg" : "m"}`,
        ],
      };
    },
  },
  {
    id: "regla3-directa",
    levels: [1],
    build: (rng) => {
      const n1 = randInt(rng, 2, 6);
      let n2 = randInt(rng, 3, 12);
      if (n2 === n1) n2++;
      const kg = rng() < 0.4;
      const per = kg ? 10 * randInt(rng, 3, 15) : randInt(rng, 2, 9);
      const t1 = n1 * per;
      const ans = n2 * per;
      const unit = kg ? "kg" : "min";
      const statement = kg
        ? `Si ${n1} contenedores de carga iguales pesan ${t1} kg en total, ¿cuánto pesan ${n2} contenedores?`
        : pick(rng, [
            `Si ${n1} unidades requieren ${t1} minutos, ¿cuánto requieren ${n2} unidades al mismo ritmo?`,
            `Si ${n1} inspecciones de rueda toman ${t1} minutos, ¿cuántos minutos toman ${n2} inspecciones al mismo ritmo?`,
            `Un técnico revisa ${n1} extintores en ${t1} minutos. Al mismo ritmo, ¿cuánto tarda en revisar ${n2}?`,
          ]);
      return {
        category: "proporciones",
        statement,
        answer: ans,
        maxDecimals: 0,
        unit,
        distractors: [t1 + (n2 - n1), per * (n2 + 1), t1 * n2, (t1 * n1) / n2, per * (n2 - 1)],
        steps: [
          `Regla de tres directa: ${n1} → ${t1} ${unit}; ${n2} → x`,
          `x = ${t1} × ${n2} ÷ ${n1} = ${ans} ${unit}  (1 unidad = ${per} ${unit})`,
        ],
      };
    },
  },
  {
    id: "regla3-distancia",
    levels: [1],
    build: (rng) => {
      const v = 10 * randInt(rng, 12, 48);
      const h1 = randInt(rng, 2, 4);
      let h2 = randInt(rng, 1, 6);
      if (h2 === h1) h2++;
      const d1 = v * h1;
      const ans = v * h2;
      return {
        category: "proporciones",
        statement: `En ${h1} h un avión recorre ${n(d1)} NM. A la misma velocidad, ¿cuántas NM recorre en ${h2} h?`,
        answer: ans,
        maxDecimals: 0,
        unit: "NM",
        distractors: [d1 * h2, v * (h2 + 1), d1 + (h2 - h1) * 10, (d1 * h1) / h2],
        steps: [
          `Regla de tres directa: ${h1} h → ${n(d1)} NM; ${h2} h → x`,
          `x = ${n(d1)} × ${h2} ÷ ${h1} = ${n(ans)} NM`,
        ],
      };
    },
  },
  {
    id: "pct-directo",
    levels: [1],
    build: (rng) => {
      const p = pick(rng, [5, 10, 15, 20, 25, 30, 50, 75]);
      const base = 20 * randInt(rng, 3, 30);
      const r = (base * p) / 100;
      const statement = pick(rng, [
        `¿Cuánto es ${p} % de ${n(base)}?`,
        `Un vuelo tiene ${base} asientos y se vendió el ${p} % de ellos. ¿Cuántos asientos se vendieron?`,
        `Una lista de verificación tiene ${base} puntos y ya se revisó el ${p} %. ¿Cuántos puntos se revisaron?`,
      ]);
      return {
        category: "porcentajes",
        statement,
        answer: r,
        maxDecimals: 0,
        distractors: [base / 10, p, base - r, r * 2, r + p],
        steps: [`${p} % = ${p} ÷ 100 = ${n(p / 100)}`, `${n(base)} × ${n(p / 100)} = ${n(r)}`],
      };
    },
  },
  {
    id: "pct-que-porcentaje",
    levels: [1],
    build: (rng) => {
      const [base, p] = until(
        () =>
          [
            pick(rng, [40, 50, 80, 120, 150, 160, 200, 240, 300]),
            pick(rng, [10, 20, 25, 40, 50, 60, 75, 80]),
          ] as const,
        ([b, q]) => exactAt((b * q) / 100, 0),
      );
      const part = (base * p) / 100;
      return {
        category: "porcentajes",
        statement: pick(rng, [
          `De ${base} pasajeros de un vuelo, ${part} viajan en clase ejecutiva. ¿Qué porcentaje del total representan?`,
          `De ${base} vuelos programados, ${part} salieron con retraso. ¿Qué porcentaje salió con retraso?`,
        ]),
        answer: p,
        maxDecimals: 0,
        unit: "%",
        distractors: [part, 100 - p, base / part, p / 2, p + 10],
        steps: [`Porcentaje = parte ÷ total × 100`, `${part} ÷ ${base} × 100 = ${p} %`],
      };
    },
  },
  {
    id: "area-rectangulo",
    levels: [1],
    build: (rng) => {
      const a = randInt(rng, 12, 60);
      let b = randInt(rng, 6, 40);
      if (b === a) b--;
      return {
        category: "areas",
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
    id: "area-cuadrado",
    levels: [1],
    build: (rng) => {
      const s = randInt(rng, 5, 30);
      return {
        category: "areas",
        statement: `Una plataforma de carga cuadrada mide ${s} m por lado. ¿Cuál es su área?`,
        answer: s * s,
        maxDecimals: 0,
        unit: "m²",
        distractors: [4 * s, 2 * s, (s * s) / 2],
        steps: [
          `Área del cuadrado = lado × lado`,
          `${s} × ${s} = ${n(s * s)} m²`,
          `Error típico: calcular el perímetro (4 × ${s} = ${4 * s} m).`,
        ],
      };
    },
  },
];

// ── Nivel 2: factores dados (NM, ft), regla de tres inversa, % inverso, círculo y volumen ─

const L2: CalcTemplate[] = [
  {
    id: "conv-nm-km",
    levels: [2],
    build: (rng) => {
      const nm = 50 * randInt(rng, 2, 12);
      const ans = nm * NM_KM;
      return {
        category: "conversiones",
        statement: `Una ruta mide ${nm} millas náuticas (NM). Si 1 NM = ${NM_KM} km, ¿cuántos kilómetros son?`,
        answer: ans,
        maxDecimals: 1,
        unit: "km",
        distractors: [nm / NM_KM, nm * 1.609, nm * 0.54],
        steps: [`De NM a km se multiplica por ${NM_KM}.`, `${nm} × ${NM_KM} = ${n(ans)} km`],
      };
    },
  },
  {
    id: "conv-ft-m",
    levels: [2],
    build: (rng) => {
      const ft = 500 * randInt(rng, 2, 24);
      const ans = ft * FT_M;
      return {
        category: "conversiones",
        statement: `Un avión vuela a ${n(ft)} ft de altitud. Si 1 ft = ${FT_M} m, ¿a cuántos metros vuela?`,
        answer: ans,
        maxDecimals: 1,
        unit: "m",
        distractors: [ft * FT_M * 10, ft / FT_M, ft * 0.3048 * 100],
        steps: [`De pies a metros se multiplica por ${FT_M}.`, `${n(ft)} × ${FT_M} = ${n(ans)} m`],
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
    id: "regla3-inversa-simple",
    levels: [2],
    build: (rng) => {
      const [a, b, t] = until(
        () =>
          [
            randInt(rng, 2, 6),
            randInt(rng, 2, 8),
            pick(rng, [4, 6, 8, 9, 10, 12, 15, 18, 20, 24]),
          ] as const,
        ([a0, b0, t0]) => a0 !== b0 && exactAt((a0 * t0) / b0, 0),
      );
      const ans = (a * t) / b;
      return {
        category: "proporciones",
        statement: `${a} técnicos hacen la inspección de un avión en ${t} h. Al mismo ritmo, ¿cuántas horas tardarían ${b} técnicos?`,
        answer: ans,
        maxDecimals: 1,
        unit: "h",
        distractors: [(b * t) / a, t + (a - b), t * b, t - (b - a) * 2],
        steps: [
          `Regla de tres INVERSA: más técnicos → menos tiempo.`,
          `Trabajo total = ${a} × ${t} = ${a * t} h·técnico`,
          `${a * t} ÷ ${b} = ${n(ans)} h`,
        ],
      };
    },
  },
  {
    id: "regla3-consumo",
    levels: [2],
    build: (rng) => {
      const f = 100 * randInt(rng, 4, 15);
      const h1 = pick(rng, [2, 3, 4]);
      const h2 = pick(rng, [1.5, 2.5, 3.5, 5, 6]);
      const F1 = f * h1;
      const ans = f * h2;
      return {
        category: "proporciones",
        statement: `Un avión consume ${n(F1)} kg de combustible en ${h1} h. Al mismo ritmo, ¿cuánto consume en ${n(h2)} h?`,
        answer: ans,
        maxDecimals: 0,
        unit: "kg",
        distractors: [F1 * h2, F1 + (h2 - h1) * 100, f * (h2 + 1), (F1 * h1) / h2],
        steps: [
          `Consumo por hora: ${n(F1)} ÷ ${h1} = ${n(f)} kg/h`,
          `${n(f)} × ${n(h2)} = ${n(ans)} kg`,
        ],
      };
    },
  },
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
    id: "area-triangulo",
    levels: [2],
    build: (rng) => {
      const b = 2 * randInt(rng, 3, 15);
      const h = randInt(rng, 4, 20);
      const ans = (b * h) / 2;
      return {
        category: "areas",
        statement: `Una señal triangular tiene ${b} cm de base y ${h} cm de altura. ¿Cuál es su área?`,
        answer: ans,
        maxDecimals: 0,
        unit: "cm²",
        distractors: [b * h, b + h, ans / 2],
        steps: [`Área del triángulo = base × altura ÷ 2`, `${b} × ${h} ÷ 2 = ${n(ans)} cm²`],
      };
    },
  },
  {
    id: "area-circulo-radio",
    levels: [2],
    build: (rng) => {
      const r = randInt(rng, 2, 15);
      const ans = PI * r * r;
      return {
        category: "areas",
        statement: `Un radar cubre una zona circular de ${r} km de radio. Considera π = ${PI}. ¿Cuál es el área cubierta?`,
        answer: ans,
        maxDecimals: 2,
        unit: "km²",
        distractors: [2 * PI * r, PI * r, PI * (2 * r) ** 2],
        steps: [`Área del círculo = π × r²`, `${PI} × ${r}² = ${PI} × ${r * r} = ${n(ans)} km²`],
      };
    },
  },
  {
    id: "volumen-caja",
    levels: [2],
    build: (rng) => {
      const l = randInt(rng, 3, 12);
      const w = randInt(rng, 2, 8);
      const h = randInt(rng, 2, 5);
      const ans = l * w * h;
      return {
        category: "areas",
        statement: `Una bodega de carga mide ${l} m de largo, ${w} m de ancho y ${h} m de alto. ¿Cuál es su volumen?`,
        answer: ans,
        maxDecimals: 0,
        unit: "m³",
        distractors: [l * w, 2 * (l * w + l * h + w * h), l + w + h, ans / 2],
        steps: [`Volumen = largo × ancho × alto`, `${l} × ${w} × ${h} = ${n(ans)} m³`],
      };
    },
  },
];

// ── Nivel 3: decimales, escalas, % de capacidad, áreas y volúmenes con π ─────

const L3: CalcTemplate[] = [
  {
    id: "conv-nudos-kmh",
    levels: [3],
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
    levels: [3],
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
        category: "proporciones",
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
    id: "consumo-minutos",
    levels: [3],
    build: (rng) => {
      const rate = pick(rng, [1.5, 1.8, 2.4, 2.5, 3.2, 4.5]);
      const m = pick(rng, [10, 15, 20, 30, 40, 45]);
      const total = 60 + m;
      const ans = rate * total;
      return {
        category: "proporciones",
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
    id: "regla3-escala-carta",
    levels: [3],
    build: (rng) => {
      const cm1 = pick(rng, [2, 4, 5]);
      const k = pick(rng, [5, 7.5, 10, 12.5, 15, 20]);
      let cm2 = randInt(rng, 3, 15);
      if (cm2 === cm1) cm2++;
      const nm1 = cm1 * k;
      const ans = cm2 * k;
      return {
        category: "proporciones",
        statement: `En una carta aeronáutica, ${cm1} cm representan ${n(nm1)} NM. ¿Cuántas NM representan ${cm2} cm?`,
        answer: ans,
        maxDecimals: 1,
        unit: "NM",
        distractors: [nm1 * cm2, nm1 + (cm2 - cm1), (nm1 * cm1) / cm2, k * (cm2 + 1)],
        steps: [
          `1 cm de la carta = ${n(nm1)} ÷ ${cm1} = ${n(k)} NM`,
          `${cm2} cm × ${n(k)} = ${n(ans)} NM`,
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
    id: "pct-carga-util",
    levels: [3],
    build: (rng) => {
      const cap = 1000 * randInt(rng, 8, 30);
      const p = pick(rng, [45, 55, 60, 65, 70, 72, 75, 80, 85, 90, 95]);
      const load = (cap * p) / 100;
      return {
        category: "porcentajes",
        statement: `Un avión de carga admite ${n(cap)} kg y hoy lleva ${n(load)} kg. ¿Qué porcentaje de su capacidad está usando?`,
        answer: p,
        maxDecimals: 1,
        unit: "%",
        distractors: [100 - p, (cap / load) * 100, p / 10, p - 5],
        steps: [
          `Porcentaje = carga ÷ capacidad × 100`,
          `${n(load)} ÷ ${n(cap)} × 100 = ${p} %`,
          `Error típico: dividir al revés (${n(cap)} ÷ ${n(load)}).`,
        ],
      };
    },
  },
  {
    id: "pct-reduccion-consumo",
    levels: [3],
    build: (rng) => {
      const base = 50 * randInt(rng, 20, 80);
      const p = pick(rng, [5, 8, 12, 15, 18, 22, 35]);
      const cut = (base * p) / 100;
      const ans = base - cut;
      return {
        category: "porcentajes",
        statement: `Un nuevo procedimiento de ascenso reduce un ${p} % el consumo de ${n(base)} kg por vuelo. ¿Cuál es el nuevo consumo?`,
        answer: ans,
        maxDecimals: 1,
        unit: "kg",
        distractors: [cut, base - p, base + cut],
        steps: [
          `Reducción = ${n(base)} × ${n(p / 100)} = ${n(cut)} kg`,
          `Nuevo consumo = ${n(base)} − ${n(cut)} = ${n(ans)} kg  (equivale a ${n(base)} × ${n(1 - p / 100)})`,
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
        category: "areas",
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
        category: "areas",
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
    id: "volumen-cilindro",
    levels: [3],
    build: (rng) => {
      const r = randInt(rng, 1, 5);
      const h = randInt(rng, 2, 12);
      const ans = PI * r * r * h;
      return {
        category: "areas",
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
        category: "areas",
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
];

// ── Nivel 4: dos conversiones, regla de tres compuesta, % sucesivos, áreas compuestas ─

const L4: CalcTemplate[] = [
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
          category: "proporciones",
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
        category: "proporciones",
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
    id: "regla3-compuesta",
    levels: [4],
    build: (rng) => {
      // w = minutos·operario por contenedor; c1 = a·k1 y c2 = b·k2 dan tiempos enteros.
      const w = randInt(rng, 2, 6);
      const a = randInt(rng, 2, 5);
      let b = randInt(rng, 2, 7);
      if (b === a) b++;
      const k1 = randInt(rng, 2, 5);
      let k2 = randInt(rng, 2, 6);
      // k2 ≠ k1 (otro tiempo) y c2 ≠ c1 (otra cantidad de contenedores).
      while (k2 === k1 || b * k2 === a * k1) k2++;
      const c1 = a * k1;
      const c2 = b * k2;
      const t1 = w * k1;
      const ans = w * k2;
      return {
        category: "proporciones",
        statement: `${a} operarios cargan ${c1} contenedores en ${t1} min. Al mismo ritmo, ¿cuántos minutos tardarán ${b} operarios en cargar ${c2} contenedores?`,
        answer: ans,
        maxDecimals: 1,
        unit: "min",
        distractors: [(t1 * c2 * b) / (c1 * a), (t1 * c2) / c1, (t1 * a) / b],
        steps: [
          `Regla de tres compuesta: más contenedores → más tiempo (directa); más operarios → menos tiempo (inversa).`,
          `Cada contenedor requiere ${a} × ${t1} ÷ ${c1} = ${n(w)} min·operario`,
          `${c2} × ${n(w)} = ${n(c2 * w)} min·operario ÷ ${b} operarios = ${n(ans)} min`,
        ],
      };
    },
  },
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
    id: "pct-inverso-aumento",
    levels: [4],
    build: (rng) => {
      const orig = 100 * randInt(rng, 10, 60);
      const p = pick(rng, [8, 10, 12, 15, 20, 25, 50]);
      const fin = (orig * (100 + p)) / 100;
      return {
        category: "porcentajes",
        statement: `Tras un aumento del ${p} %, una tarifa de carga quedó en $${n(fin)}. ¿Cuál era la tarifa antes del aumento?`,
        answer: orig,
        maxDecimals: 1,
        prefix: "$",
        distractors: [(fin * (100 - p)) / 100, fin - p * 10, (fin * 100) / (100 - p)],
        steps: [
          `La tarifa nueva es el ${100 + p} % de la anterior.`,
          `Anterior = ${n(fin)} ÷ ${n(1 + p / 100)} = $${n(orig)}`,
          `Error típico: restar el ${p} % a la tarifa nueva (${n(fin)} × ${n(1 - p / 100)}).`,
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
        category: "areas",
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
    id: "area-l",
    levels: [4],
    build: (rng) => {
      const A = randInt(rng, 20, 60);
      const B = randInt(rng, 15, 40);
      const c = randInt(rng, 5, Math.floor(A / 2));
      const d = randInt(rng, 5, Math.floor(B / 2));
      const ans = A * B - c * d;
      return {
        category: "areas",
        statement: `Una plataforma en forma de L se obtiene quitando a un rectángulo de ${A} m × ${B} m una esquina rectangular de ${c} m × ${d} m. ¿Cuál es el área de la plataforma?`,
        answer: ans,
        maxDecimals: 0,
        unit: "m²",
        distractors: [A * B, A * B + c * d, (A - c) * (B - d)],
        steps: [
          `Área del rectángulo completo = ${A} × ${B} = ${n(A * B)} m²`,
          `Esquina que se quita = ${c} × ${d} = ${n(c * d)} m²`,
          `${n(A * B)} − ${n(c * d)} = ${n(ans)} m²`,
        ],
      };
    },
  },
  {
    id: "espacio-cajas",
    levels: [4],
    build: (rng) => {
      const l = randInt(rng, 3, 10);
      const w = randInt(rng, 2, 6);
      const h = randInt(rng, 1, 3);
      const V = l * w * h;
      const ans = (l / 0.5) * (w / 0.5) * (h / 0.5);
      return {
        category: "areas",
        statement: `Una bodega mide ${l} m × ${w} m × ${h} m. ¿Cuántas cajas cúbicas de 0.5 m de lado caben como máximo si se acomodan sin dejar huecos?`,
        answer: ans,
        maxDecimals: 0,
        unit: "cajas",
        distractors: [V / 0.5, V / 0.25, V],
        steps: [
          `Por largo caben ${l} ÷ 0.5 = ${l * 2}; por ancho ${w * 2}; por alto ${h * 2}.`,
          `${l * 2} × ${w * 2} × ${h * 2} = ${n(ans)} cajas`,
          `Equivale a ${n(V)} m³ ÷ 0.125 m³ (0.5³). Error típico: dividir entre 0.5 o 0.25.`,
        ],
      };
    },
  },
  {
    id: "despeje-altura-triangulo",
    levels: [4],
    build: (rng) => {
      const b = 2 * randInt(rng, 2, 10);
      const h = randInt(rng, 3, 20);
      const A = (b * h) / 2;
      return {
        category: "areas",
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
];

// ── Nivel 5: cadenas de conversión, % de %, volúmenes y tiempos de llenado ────

const L5: CalcTemplate[] = [
  {
    id: "conv-kt-ms",
    levels: [5],
    build: (rng) => {
      const kt = 18 * randInt(rng, 6, 20);
      const ans = (kt * 1852) / 3600;
      return {
        category: "conversiones",
        statement: `Un avión aproxima a ${kt} kt. Si 1 NM = 1,852 m y 1 h = 3,600 s, ¿cuál es su velocidad en m/s?`,
        answer: ans,
        maxDecimals: 2,
        unit: "m/s",
        distractors: [kt * NM_KM, kt / 3.6, (kt * 1852) / 60],
        steps: [
          `${kt} kt = ${kt} NM/h = ${kt} × 1,852 = ${n(kt * 1852)} m por hora`,
          `${n(kt * 1852)} ÷ 3,600 = ${n(ans)} m/s`,
          `Error típico: dividir entre 3.6 como si fueran km/h (${n(kt / 3.6)}).`,
        ],
      };
    },
  },
  {
    id: "conv-lb-litros",
    levels: [5],
    build: (rng) => {
      const kg = 20 * randInt(rng, 10, 60);
      const lb = kg * 2.2;
      const ans = kg / 0.8;
      return {
        category: "conversiones",
        statement: `El plan de vuelo pide ${n(lb)} lb de combustible. Con 1 kg = 2.2 lb y densidad de 0.8 kg/L, ¿cuántos litros hay que cargar?`,
        answer: ans,
        maxDecimals: 1,
        unit: "L",
        distractors: [lb / 0.8, kg * 0.8, lb * 0.8],
        steps: [
          `Libras → kg: ${n(lb)} ÷ 2.2 = ${n(kg)} kg`,
          `kg → litros: ${n(kg)} ÷ 0.8 = ${n(ans)} L`,
          `Error típico: multiplicar por la densidad en vez de dividir (${n(kg * 0.8)}).`,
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
        category: "proporciones",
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
        category: "proporciones",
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
        category: "porcentajes",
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
    id: "pct-de-pct",
    levels: [5],
    build: (rng) => {
      const [total, p1, p2] = until(
        () =>
          [
            pick(rng, [120, 160, 200, 240, 280, 320, 400]),
            pick(rng, [20, 25, 40, 50, 60, 75, 80]),
            pick(rng, [10, 20, 25, 50]),
          ] as const,
        ([t, a, b]) => exactAt((t * a * b) / 10000, 0) && a !== b,
      );
      const first = (total * p1) / 100;
      const ans = (first * p2) / 100;
      return {
        category: "porcentajes",
        statement: `De ${total} pasajeros, el ${p1} % documenta maleta y, de ellos, el ${p2} % lleva sobrepeso. ¿Cuántos pasajeros llevan sobrepeso?`,
        answer: ans,
        maxDecimals: 0,
        distractors: [(total * Math.abs(p1 - p2)) / 100, first, (total * p2) / 100],
        steps: [
          `Documentan maleta: ${total} × ${n(p1 / 100)} = ${n(first)}`,
          `Con sobrepeso: ${n(first)} × ${n(p2 / 100)} = ${n(ans)}`,
          `El segundo porcentaje se aplica sobre ${n(first)}, no sobre ${total}.`,
        ],
      };
    },
  },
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
        category: "areas",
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
    id: "volumen-prisma-hexagonal",
    levels: [5],
    build: (rng) => {
      const s = randInt(rng, 2, 8);
      const a = roundTo(s * 0.866, 1);
      const h = randInt(rng, 2, 10);
      const base = 3 * s * a;
      const ans = base * h;
      return {
        category: "areas",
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
        category: "areas",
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
];

// ── Reto final (nivel 6): las cuatro familias con datos irrelevantes ─────────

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
        category: "proporciones",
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
        category: "areas",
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
        category: "proporciones",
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
        category: "areas",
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
        category: "conversiones",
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
        category: "porcentajes",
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
        category: "proporciones",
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
  {
    id: "reto-conversion-combustible",
    levels: [6],
    build: (rng) => {
      const gal = 250 * randInt(rng, 2, 10);
      const L = gal * GAL;
      const ans = L * 0.8;
      const pax = randInt(rng, 90, 180);
      const dep = randInt(rng, 6, 21) * 60 + pick(rng, [5, 20, 35, 50]);
      return {
        category: "conversiones",
        statement: `El vuelo de las ${fmtClock(dep)} con ${pax} pasajeros carga ${n(gal)} galones de Jet A-1 a una temperatura de 18 °C. La densidad es 0.8 kg/L y 1 galón = ${GAL} L. ¿Cuántos kilogramos de combustible se cargaron?`,
        answer: ans,
        maxDecimals: 1,
        unit: "kg",
        distractors: [L, L / 0.8, gal * 0.8 * 2.2],
        steps: [
          `Datos irrelevantes: hora, pasajeros y temperatura.`,
          `Galones → litros: ${n(gal)} × ${GAL} = ${n(L)} L`,
          `Litros → kg: ${n(L)} × 0.8 = ${n(ans)} kg`,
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
 * Ejemplos escritos a mano para el tutorial, uno por familia (son los
 * ejemplos del cliente: 90 min → h, 15 % de 120, regla de tres 3 → 12 min).
 * No salen del generador (la plantilla de minutos → horas excluye 90 min), de
 * modo que el tutorial no adelanta reactivos reales.
 */
export const CALC_TUTORIAL: readonly CalcProblem[] = [
  {
    id: "tutorial-conversion",
    level: 1,
    category: "conversiones",
    statement: "Conversión: ¿a cuántas horas equivalen 90 minutos?",
    options: ["1.2 h", "1.5 h", "1.75 h"],
    values: [1.2, 1.5, 1.75],
    correctIndex: 1,
    answer: 1.5,
    rawAnswer: 1.5,
    decimals: 1,
    steps: [
      "1 h = 60 min, así que se divide entre 60.",
      "90 ÷ 60 = 1.5 h (1 h 30 min)",
      "Comprueba multiplicando × 60: 1.2 h = 72 min y 1.75 h = 105 min.",
    ],
  },
  {
    id: "tutorial-proporcion",
    level: 1,
    category: "proporciones",
    statement:
      "Proporción: si 3 unidades requieren 12 minutos, ¿cuánto requieren 5 unidades al mismo ritmo?",
    options: ["14 min", "36 min", "20 min"],
    values: [14, 36, 20],
    correctIndex: 2,
    answer: 20,
    rawAnswer: 20,
    decimals: 0,
    steps: [
      "Regla de tres directa: 1 unidad = 12 ÷ 3 = 4 min.",
      "5 × 4 = 20 min",
      "14 sale de sumar la diferencia (12 + 2); 36 de multiplicar 12 × 3.",
    ],
  },
  {
    id: "tutorial-porcentaje",
    level: 1,
    category: "porcentajes",
    statement: "Porcentaje: ¿cuánto es 15 % de 120?",
    options: ["12", "15", "18"],
    values: [12, 15, 18],
    correctIndex: 2,
    answer: 18,
    rawAnswer: 18,
    decimals: 0,
    steps: [
      "15 % = 0.15 (o 10 % + 5 %).",
      "10 % de 120 = 12; 5 % = 6; 12 + 6 = 18",
      "12 es sólo el 10 %; 15 repite el porcentaje.",
    ],
  },
  {
    id: "tutorial-area",
    level: 2,
    category: "areas",
    statement: "Área: un hangar rectangular mide 40 m × 25 m. ¿Cuál es la superficie de su piso?",
    options: ["130 m²", "1,000 m²", "500 m²"],
    values: [130, 1000, 500],
    correctIndex: 1,
    answer: 1000,
    rawAnswer: 1000,
    decimals: 0,
    steps: [
      "Área del rectángulo = largo × ancho",
      "40 × 25 = 1,000 m²",
      "130 es el perímetro (2 × (40 + 25)); 500 la mitad del área.",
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
