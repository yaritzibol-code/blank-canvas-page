/**
 * AON · Instrumentos y posición (GYRO + RBI + cuadrícula NDB).
 *
 * Geometría (todas las direcciones en grados, sentido horario desde el Norte):
 *  - GYRO = rumbo del avión (hacia dónde apunta la nariz).
 *  - RBI  = marcación relativa de la NDB medida desde la nariz.
 *  - Rumbo HACIA la estación = (rumbo + marcación) mod 360.
 *  - Posición del avión DESDE la estación = (rumbo hacia + 180) mod 360.
 *  - Esa posición cae siempre en el centro de un octante (múltiplo de 45°),
 *    así que la zona de la cuadrícula nunca es ambigua.
 *
 * Cuadrícula (Norte arriba):   8 1 2 / 7 NDB 3 / 6 5 4
 *   1 N · 2 NE · 3 E · 4 SE · 5 S · 6 SO · 7 O · 8 NO
 *
 * Módulo puro: sin React ni DOM, apto para pruebas en Node.
 */
import { deriveSeed, mulberry32, pick, shuffle, type Rng } from "@/modules/compass/rng";
import { byLevel, examLevelForItem, levelName } from "./levels";
import { fmtSec, mean, pct, tallyRow } from "./report";
import type { AonBreakdownRow, AonLevel, AonOutcome, AonRunMode } from "./types";

export type InstrZone = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export const INSTR_ZONES: readonly InstrZone[] = [1, 2, 3, 4, 5, 6, 7, 8];

/** Distribución visual de la cuadrícula 3 × 3 (fila por fila). */
export const INSTR_GRID: readonly (InstrZone | "ndb")[] = [8, 1, 2, 7, "ndb", 3, 6, 5, 4];

export const ZONE_INFO: Record<InstrZone, { short: string; name: string }> = {
  1: { short: "N", name: "norte" },
  2: { short: "NE", name: "noreste" },
  3: { short: "E", name: "este" },
  4: { short: "SE", name: "sureste" },
  5: { short: "S", name: "sur" },
  6: { short: "SO", name: "suroeste" },
  7: { short: "O", name: "oeste" },
  8: { short: "NO", name: "noroeste" },
};

export interface InstrItem {
  level: AonLevel;
  /** GYRO: rumbo 0-359. */
  heading: number;
  /** RBI: marcación relativa 0-359. */
  relBearing: number;
  /** Rumbo hacia la NDB. */
  bearingTo: number;
  /** Radial del avión desde la NDB (múltiplo de 45°). */
  position: number;
  zone: InstrZone;
  /** Cuatro orientaciones distintas de las siluetas (grados, Norte arriba). */
  options: number[];
  /** Índice de la silueta cuya orientación coincide con el GYRO. */
  correctOption: number;
  /** Tiempo por reactivo (s) o null si no hay límite. */
  timeLimitSec: number | null;
}

export interface InstrPlacement {
  option: number;
  zone: InstrZone;
}

export interface InstrJudgement {
  orientationOk: boolean;
  zoneOk: boolean;
  correct: boolean;
}

/** Registro de un reactivo resuelto (respondido o con tiempo agotado). */
export interface InstrRecord {
  level: AonLevel;
  orientationOk: boolean;
  zoneOk: boolean;
  correct: boolean;
  /** true = se agotó el tiempo del reactivo sin confirmar. */
  omitted: boolean;
  timeSec: number;
}

// ── Geometría ────────────────────────────────────────────────────────────

export function norm360(deg: number): number {
  return ((Math.round(deg) % 360) + 360) % 360;
}

/** Diferencia angular mínima (0-180). */
export function angleDiff(a: number, b: number): number {
  const d = Math.abs(norm360(a) - norm360(b));
  return Math.min(d, 360 - d);
}

export function bearingToStation(heading: number, relBearing: number): number {
  return norm360(heading + relBearing);
}

export function aircraftPosition(heading: number, relBearing: number): number {
  return norm360(heading + relBearing + 180);
}

export function isOctantCentre(bearing: number): boolean {
  return norm360(bearing) % 45 === 0;
}

/** Zona del octante más cercano a un radial (0/360 → 1, 45 → 2 … 315 → 8). */
export function octantZone(bearing: number): InstrZone {
  return ((Math.round(norm360(bearing) / 45) % 8) + 1) as InstrZone;
}

/** Radial central de una zona. */
export function zoneBearing(zone: InstrZone): number {
  return (zone - 1) * 45;
}

/** «045°». */
export function fmtDeg(deg: number): string {
  return `${String(norm360(deg)).padStart(3, "0")}°`;
}

function directionName(bearing: number): string {
  return ZONE_INFO[octantZone(bearing)].name;
}

// ── Parámetros por nivel (1-5 + reto final) ──────────────────────────────

const range = (step: number) => Array.from({ length: 360 / step }, (_, i) => i * step);

const CARDINALS = [0, 90, 180, 270];
const OCTANTS = range(45);
/** 030, 060, 120 … : múltiplos de 30 que no son cardinales. */
const THIRTIES = range(30).filter((d) => d % 90 !== 0);
/** Múltiplos de 15 que no son centro de octante (015, 030, 060, 075…). */
const FIFTEENS = range(15).filter((d) => d % 45 !== 0);
/** Reto final: múltiplos de 10 o de 15 fuera de los octantes (010, 020, 015…). */
const FINALS = range(5).filter((d) => d % 45 !== 0 && (d % 10 === 0 || d % 15 === 0));

export const INSTR_LEVEL_PARAMS = {
  headings: [
    CARDINALS,
    OCTANTS,
    OCTANTS.filter((d) => d !== 0),
    THIRTIES,
    FIFTEENS,
    FINALS,
  ] as const,
  positions: [CARDINALS, OCTANTS, OCTANTS, OCTANTS, OCTANTS, OCTANTS] as const,
  /** Tiempo por reactivo: sólo desde el nivel 4 (y en el reto final del examen). */
  timeLimitSec: [null, null, null, 30, 22, 16] as const,
  /** Separación angular mínima entre siluetas. */
  minSeparation: [90, 45, 45, 45, 30, 30] as const,
};

function acceptCombo(level: AonLevel, heading: number, rb: number): boolean {
  if (level === 1) return rb % 90 === 0;
  if (level === 3) {
    // Más rotación mental: la estación nunca justo delante/detrás y al menos
    // uno de los dos datos es intercardinal.
    return rb !== 0 && rb !== 180 && !(heading % 90 === 0 && rb % 90 === 0);
  }
  if (level >= 4) {
    // Lecturas no triviales del RBI: lejos de 000/180.
    return angleDiff(rb, 0) >= 20 && angleDiff(rb, 180) >= 20;
  }
  return true;
}

function distractorPool(level: AonLevel, h: number, bearingTo: number, position: number): number[] {
  const rot = [h + 90, h + 180, h + 270];
  const mirrors = [360 - h, 180 - h];
  if (level === 1) return rot;
  if (level === 2) return [...rot, ...mirrors];
  const confusions = [bearingTo, position, h + 45, h - 45];
  if (level <= 4) return [...rot, ...mirrors, ...confusions];
  return [...rot, ...mirrors, ...confusions, h + 30, h - 30];
}

/** Cuatro orientaciones distintas, exactamente una igual al rumbo. */
export function buildOptions(
  rng: Rng,
  level: AonLevel,
  heading: number,
  bearingTo: number,
  position: number,
): { options: number[]; correctOption: number } {
  const minSep = byLevel(INSTR_LEVEL_PARAMS.minSeparation, level);
  const chosen = [norm360(heading)];
  const tryAdd = (deg: number, sep: number) => {
    const d = norm360(deg);
    if (chosen.length < 4 && chosen.every((c) => angleDiff(c, d) >= sep)) chosen.push(d);
  };
  for (const d of shuffle(rng, distractorPool(level, heading, bearingTo, position))) {
    tryAdd(d, minSep);
  }
  // Respaldo: completa con giros de 90° y 45° (siempre distintos).
  for (const k of [90, 180, 270, 45, 135, 225, 315]) tryAdd(heading + k, 1);
  const options = shuffle(rng, chosen);
  return { options, correctOption: options.indexOf(norm360(heading)) };
}

/** Construye un reactivo a partir de rumbo, marcación y opciones (tutorial/pruebas). */
export function makeInstrItem(
  heading: number,
  relBearing: number,
  options: number[],
  level: AonLevel = 1,
  timeLimitSec: number | null = null,
): InstrItem {
  const h = norm360(heading);
  const rb = norm360(relBearing);
  const position = aircraftPosition(h, rb);
  const opts = options.map(norm360);
  return {
    level,
    heading: h,
    relBearing: rb,
    bearingTo: bearingToStation(h, rb),
    position,
    zone: octantZone(position),
    options: opts,
    correctOption: opts.indexOf(h),
    timeLimitSec,
  };
}

/** Un reactivo del nivel indicado; evita repetir rumbo o zona del anterior. */
export function buildInstrItem(rng: Rng, level: AonLevel, prev?: InstrItem | null): InstrItem {
  const headings = byLevel(INSTR_LEVEL_PARAMS.headings, level);
  const positions = byLevel(INSTR_LEVEL_PARAMS.positions, level);
  const all: { h: number; rb: number; p: number }[] = [];
  for (const h of headings) {
    for (const p of positions) {
      const rb = norm360(p + 180 - h);
      if (acceptCombo(level, h, rb)) all.push({ h, rb, p });
    }
  }
  const fresh = prev
    ? all.filter((c) => c.h !== prev.heading && octantZone(c.p) !== prev.zone)
    : all;
  const c = pick(rng, fresh.length ? fresh : all);
  const bearingTo = bearingToStation(c.h, c.rb);
  const { options, correctOption } = buildOptions(rng, level, c.h, bearingTo, c.p);
  return {
    level,
    heading: c.h,
    relBearing: c.rb,
    bearingTo,
    position: c.p,
    zone: octantZone(c.p),
    options,
    correctOption,
    timeLimitSec: byLevel(INSTR_LEVEL_PARAMS.timeLimitSec, level),
  };
}

/**
 * Reactivos de una sesión. Práctica: todos en el nivel elegido. Examen:
 * progresión fija `examLevelForItem` (1→5 + reto final), no adaptativa.
 */
export function buildInstrSession(
  seed: number,
  mode: AonRunMode,
  level: number,
  count: number,
): InstrItem[] {
  if (mode === "tutorial") return INSTR_TUTORIAL_ITEMS.slice(0, Math.max(1, count));
  const rng = mulberry32(deriveSeed(seed, 0x1a57));
  const practiceLevel = Math.max(1, Math.min(5, Math.round(level))) as AonLevel;
  const out: InstrItem[] = [];
  for (let i = 0; i < count; i++) {
    const lv = mode === "exam" ? examLevelForItem(i, count) : practiceLevel;
    out.push(buildInstrItem(rng, lv, out[i - 1] ?? null));
  }
  return out;
}

/**
 * Ejemplos fijos del tutorial (separados del generador). El primero es el
 * ejemplo de la especificación: rumbo 090° y RBI 090° → NDB al sur → avión
 * al norte (zona 1).
 */
export const INSTR_TUTORIAL_ITEMS: readonly InstrItem[] = [
  makeInstrItem(90, 90, [0, 90, 180, 270]),
  makeInstrItem(0, 270, [270, 180, 0, 90]),
  makeInstrItem(180, 45, [90, 0, 270, 180]),
];

// ── Evaluación ───────────────────────────────────────────────────────────

export function judgeInstr(item: InstrItem, placement: InstrPlacement | null): InstrJudgement {
  if (!placement) return { orientationOk: false, zoneOk: false, correct: false };
  const orientationOk = item.options[placement.option] === item.heading;
  const zoneOk = placement.zone === item.zone;
  return { orientationOk, zoneOk, correct: orientationOk && zoneOk };
}

/** Explicación de Práctica que relaciona GYRO, RBI y posición. */
export function explainInstr(item: InstrItem): string {
  const sum = item.heading + item.relBearing;
  const sumTxt = sum >= 360 ? `${sum}° (= ${fmtDeg(sum)})` : fmtDeg(sum);
  return (
    `GYRO ${fmtDeg(item.heading)}: la nariz apunta a ${fmtDeg(item.heading)}. ` +
    `RBI ${fmtDeg(item.relBearing)}: la NDB está a ${fmtDeg(item.relBearing)} de la nariz, en sentido horario. ` +
    `Rumbo ${fmtDeg(item.heading)} + marcación ${fmtDeg(item.relBearing)} = ${sumTxt}: ` +
    `la NDB está al ${directionName(item.bearingTo)} del avión; el avión está al ` +
    `${directionName(item.position).toUpperCase()} → zona ${item.zone}.`
  );
}

/**
 * Resultado de la sesión. `total` = reactivos planeados; los no alcanzados en
 * Examen y los de tiempo agotado cuentan como omitidos. El desglose sólo
 * incluye reactivos presentados y resueltos.
 */
export function instrOutcome(
  items: readonly InstrItem[],
  records: readonly InstrRecord[],
  opts: { durationSec: number; interruptions: number; itemsStarted: number },
): AonOutcome {
  const total = items.length;
  const correct = records.filter((r) => r.correct).length;
  const timeouts = records.filter((r) => r.omitted).length;
  const incorrect = records.filter((r) => !r.correct && !r.omitted).length;
  const unreached = Math.max(0, total - records.length);
  const omitted = timeouts + unreached;
  const answered = records.filter((r) => !r.omitted);
  const responseTimesSec = answered.map((r) => r.timeSec);
  const orientationOk = records.filter((r) => r.orientationOk).length;
  const zoneOk = records.filter((r) => r.zoneOk).length;
  const started = Math.max(records.length, Math.min(total, opts.itemsStarted));
  const levelReached = (
    started > 0 ? Math.max(...items.slice(0, started).map((it) => it.level)) : 1
  ) as AonLevel;
  // Nivel completado: el más alto cuyos reactivos (y los anteriores) se resolvieron.
  let completed = 0;
  for (let lv = 1; lv <= 6; lv++) {
    const idxs = items.map((it, i) => (it.level === lv ? i : -1)).filter((i) => i >= 0);
    if (idxs.length === 0) continue;
    if (idxs.every((i) => i < records.length)) completed = lv;
    else break;
  }

  const breakdown: AonBreakdownRow[] = [];
  for (const r of records) {
    tallyRow(breakdown, "Elemento", "Orientación del avión", r.orientationOk);
    tallyRow(breakdown, "Elemento", "Zona en la cuadrícula", r.zoneOk);
  }
  for (const r of records) tallyRow(breakdown, "Nivel", levelName(r.level), r.correct);

  const avg = mean(responseTimesSec);
  const resolved = records.length;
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
        key: "accuracy",
        label: "Precisión",
        value: `${pct(correct, total)}%`,
        hint: `${correct} de ${total} reactivos con avión y zona correctos.`,
        higherIsBetter: true,
      },
      {
        key: "orientation",
        label: "Orientación correcta",
        value: `${orientationOk}/${resolved}`,
        hint: "Silueta con el rumbo del GYRO.",
        higherIsBetter: true,
      },
      {
        key: "zone",
        label: "Zona correcta",
        value: `${zoneOk}/${resolved}`,
        hint: "Posición respecto a la NDB deducida del RBI.",
        higherIsBetter: true,
      },
      {
        key: "mean_item",
        label: "Tiempo por reactivo",
        value: fmtSec(avg),
        hint: "Promedio de los reactivos confirmados.",
        higherIsBetter: false,
      },
      {
        key: "total_time",
        label: "Tiempo total",
        value: fmtSec(opts.durationSec),
        higherIsBetter: false,
      },
      {
        key: "omitted",
        label: "Omitidos",
        value: String(omitted),
        hint: "Tiempo agotado o no alcanzados.",
        higherIsBetter: false,
      },
      {
        key: "level_completed",
        label: "Nivel completado",
        value: completed > 0 ? levelName(completed) : "—",
        higherIsBetter: true,
      },
    ],
    breakdown,
    interruptions: opts.interruptions,
    raw: {
      total,
      correct,
      incorrect,
      omitted,
      timeouts,
      unreached,
      orientationCorrect: orientationOk,
      zoneCorrect: zoneOk,
      meanItemSec: avg ?? -1,
      levelCompleted: completed,
    },
  };
}
