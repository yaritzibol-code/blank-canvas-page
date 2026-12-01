/**
 * ATC Listening — generador procedural de comunicaciones ATC.
 *
 * Cada reactivo es una transmisión controlador → aeronave construida con
 * instrucciones parametrizadas (nivel de vuelo, rumbo, frecuencia, pista,
 * velocidad, squawk…). De la misma estructura salen:
 *   - el texto escrito (opción correcta, con numerales estándar),
 *   - el texto hablado para la síntesis de voz (fraseología OACI: dígito a
 *     dígito, "decimal", "niner"),
 *   - tres distractores que cambian datos concretos (dirección del viraje,
 *     nivel, rumbo, frecuencia, pista, identificador…), nunca errores absurdos.
 * La transcripción y la respuesta quedan verificadas por construcción.
 *
 * Determinista por seed: la misma seed + nivel produce el mismo reactivo.
 * Referencia de fraseología: OACI Doc 9432 y Doc 4444; FAA P/CG. Es material
 * original de práctica, no una transcripción de una prueba oficial.
 */
import { mulberry32, pick, randInt, shuffle, type Rng } from "@/modules/compass/rng";
import type { EnglishLevel } from "./types";

/* ── Fraseología hablada ─────────────────────────────────────────────── */

const DIGIT_WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "niner",
];
const PHONETIC: Record<string, string> = {
  A: "Alpha",
  B: "Bravo",
  C: "Charlie",
  D: "Delta",
  E: "Echo",
  F: "Foxtrot",
  G: "Golf",
  H: "Hotel",
  J: "Juliett",
  K: "Kilo",
  L: "Lima",
  M: "Mike",
  N: "November",
  P: "Papa",
  S: "Sierra",
  T: "Tango",
  W: "Whiskey",
};

export function spellDigits(s: string): string {
  return s
    .split("")
    .map((c) => (c >= "0" && c <= "9" ? DIGIT_WORDS[Number(c)] : c === "." ? "decimal" : c))
    .join(" ");
}

function speakFeet(ft: number): string {
  const th = Math.floor(ft / 1000);
  const hu = Math.round((ft % 1000) / 100);
  return `${DIGIT_WORDS[th] === "niner" ? "nine" : spellDigits(String(th))} thousand${hu ? ` ${spellDigits(String(hu))} hundred` : ""} feet`;
}

function speakRunway(rw: string): string {
  const num = rw.slice(0, 2);
  const side = rw.slice(2);
  const sideWord = side === "L" ? " left" : side === "R" ? " right" : side === "C" ? " center" : "";
  return `runway ${spellDigits(num)}${sideWord}`;
}

/* ── Instrucciones ──────────────────────────────────────────────────── */

type Kind =
  | "climb"
  | "descendFl"
  | "descendFt"
  | "turn"
  | "contact"
  | "speed"
  | "squawk"
  | "land"
  | "takeoff"
  | "lineup"
  | "taxi"
  | "hold"
  | "direct"
  | "qnh"
  | "wind";

/** "literal": tramo de una transcripción real que no sigue una plantilla. */
type InstrKind = Kind | "literal";

export interface AtcInstruction {
  kind: InstrKind;
  /** Parámetros; todos string para comparar y mutar de forma uniforme. */
  p: Record<string, string>;
}

const UNITS = ["approach", "departure", "tower", "ground", "radar", "center"] as const;
const FIXES = [
  "PALMA",
  "TULIN",
  "MAREK",
  "SONEX",
  "LOBOS",
  "RIVAS",
  "ORCAS",
  "VENTA",
  "ZAFIR",
  "COLMO",
];
const TAXIWAYS = ["A", "B", "C", "D", "E", "F", "G", "H", "K", "L", "M", "N", "P", "S", "T", "W"];
const RUNWAYS = ["09", "27", "04", "22", "18", "36", "05", "23", "12", "30", "14", "32"];

function pad3(n: number): string {
  return String(((n % 360) + 360) % 360 || 360).padStart(3, "0");
}

function text(i: AtcInstruction): string {
  const p = i.p;
  switch (i.kind) {
    case "climb":
      return `climb and maintain flight level ${p.fl}`;
    case "descendFl":
      return `cleared to descend to flight level ${p.fl}`;
    case "descendFt":
      return `descend and maintain ${Number(p.ft).toLocaleString("en-US")} feet`;
    case "turn":
      return `turn ${p.dir} heading ${p.hdg}`;
    case "contact":
      return `contact ${p.unit} on ${p.freq}`;
    case "speed":
      return `reduce speed to ${p.kt} knots`;
    case "squawk":
      return `squawk ${p.code}`;
    case "land":
      return `runway ${p.rw}, cleared to land`;
    case "takeoff":
      return `runway ${p.rw}, cleared for takeoff`;
    case "lineup":
      return `runway ${p.rw}, line up and wait`;
    case "taxi":
      return `taxi to holding point runway ${p.rw} via ${p.tw1}, ${p.tw2}`;
    case "hold":
      return `hold at ${p.fix} as published, expect further clearance at ${p.time}`;
    case "direct":
      return `proceed direct ${p.fix}`;
    case "qnh":
      return `QNH ${p.qnh}`;
    case "wind":
      return `wind ${p.dir} degrees ${p.kt} knots`;
    case "literal":
      return p.text;
  }
}

function speech(i: AtcInstruction): string {
  const p = i.p;
  switch (i.kind) {
    case "climb":
      return `climb and maintain flight level ${spellDigits(p.fl)}`;
    case "descendFl":
      return `cleared to descend to flight level ${spellDigits(p.fl)}`;
    case "descendFt":
      return `descend and maintain ${speakFeet(Number(p.ft))}`;
    case "turn":
      return `turn ${p.dir} heading ${spellDigits(p.hdg)}`;
    case "contact":
      return `contact ${p.unit} on ${spellDigits(p.freq)}`;
    case "speed":
      return `reduce speed to ${spellDigits(p.kt)} knots`;
    case "squawk":
      return `squawk ${spellDigits(p.code)}`;
    case "land":
      return `${speakRunway(p.rw)}, cleared to land`;
    case "takeoff":
      return `${speakRunway(p.rw)}, cleared for takeoff`;
    case "lineup":
      return `${speakRunway(p.rw)}, line up and wait`;
    case "taxi":
      return `taxi to holding point ${speakRunway(p.rw)} via ${PHONETIC[p.tw1]}, ${PHONETIC[p.tw2]}`;
    case "hold":
      return `hold at ${p.fix.charAt(0) + p.fix.slice(1).toLowerCase()} as published, expect further clearance at ${spellDigits(p.time)}`;
    case "direct":
      return `proceed direct ${p.fix.charAt(0) + p.fix.slice(1).toLowerCase()}`;
    case "qnh":
      return `Q N H ${spellDigits(p.qnh)}`;
    case "wind":
      return `wind ${spellDigits(p.dir)} degrees, ${spellDigits(p.kt)} knots`;
    case "literal":
      return p.text.replace(/\d[\d.]*/g, (m) => spellDigits(m.replace(/\.$/, "")));
  }
}

function freqFor(rng: Rng, level: number): string {
  const whole = randInt(rng, 118, 135);
  if (level >= 4 && rng() < 0.5) {
    // Canalización de 25 kHz: 3 decimales (p. ej. 121.375).
    const dec = pick(rng, [
      "025",
      "050",
      "075",
      "125",
      "150",
      "175",
      "225",
      "250",
      "275",
      "325",
      "350",
      "375",
    ]);
    return `${whole}.${dec}`;
  }
  return `${whole}.${randInt(rng, 1, 9)}`;
}

function makeInstruction(kind: Kind, rng: Rng, level: number): AtcInstruction {
  switch (kind) {
    case "climb":
      return { kind, p: { fl: String(randInt(rng, 13, 38) * 10) } };
    case "descendFl":
      return { kind, p: { fl: String(randInt(rng, 8, 24) * 10) } };
    case "descendFt":
      return {
        kind,
        p: { ft: String(pick(rng, [3000, 4000, 5000, 6000, 7000, 8000, 2500, 3500, 4500])) },
      };
    case "turn":
      return {
        kind,
        p: { dir: rng() < 0.5 ? "left" : "right", hdg: pad3(randInt(rng, 1, 36) * 10) },
      };
    case "contact":
      return { kind, p: { unit: pick(rng, UNITS), freq: freqFor(rng, level) } };
    case "speed":
      return { kind, p: { kt: String(randInt(rng, 16, 28) * 10) } };
    case "squawk":
      // Primer dígito 1-6: nunca códigos de emergencia (7500/7600/7700) ni 0000.
      return {
        kind,
        p: {
          code: `${randInt(rng, 1, 6)}${Array.from({ length: 3 }, () => randInt(rng, 0, 7)).join("")}`,
        },
      };
    case "land":
    case "takeoff":
    case "lineup":
      return {
        kind,
        p: { rw: pick(rng, RUNWAYS) + (level >= 3 && rng() < 0.5 ? pick(rng, ["L", "R"]) : "") },
      };
    case "taxi": {
      const [tw1, tw2] = shuffle(rng, TAXIWAYS).slice(0, 2);
      return { kind, p: { rw: pick(rng, RUNWAYS), tw1, tw2 } };
    }
    case "hold":
      return {
        kind,
        p: {
          fix: pick(rng, FIXES),
          time: `${String(randInt(rng, 10, 23)).padStart(2, "0")}${pick(rng, ["05", "15", "20", "35", "40", "50"])}`,
        },
      };
    case "direct":
      return { kind, p: { fix: pick(rng, FIXES) } };
    case "qnh":
      return { kind, p: { qnh: String(randInt(rng, 998, 1028)) } };
    case "wind":
      return {
        kind,
        p: {
          dir: pad3(randInt(rng, 1, 36) * 10),
          kt: String(randInt(rng, 4, 25)).padStart(2, "0"),
        },
      };
  }
}

/* ── Mutaciones (distractores) ──────────────────────────────────────── */

interface Mutation {
  /** Índice de la instrucción mutada; -1 = identificador de la aeronave. */
  index: number;
  instr?: AtcInstruction;
  callsign?: string;
  /** Explicación corta en inglés de lo que cambió. */
  note: string;
}

function swapDigits(s: string, rng: Rng): string | null {
  const idx = s
    .split("")
    .map((c, i) =>
      i < s.length - 1 && /\d/.test(c) && /\d/.test(s[i + 1]) && c !== s[i + 1] ? i : -1,
    )
    .filter((i) => i >= 0);
  if (!idx.length) return null;
  const i = pick(rng, idx);
  return s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2);
}

function bumpDigit(s: string, rng: Rng, max = 9): string {
  const idx = s
    .split("")
    .map((c, i) => (/\d/.test(c) ? i : -1))
    .filter((i) => i >= 0);
  const i = pick(rng, idx.slice(Math.max(0, idx.length - 2)));
  const d = Number(s[i]);
  let nd = d;
  while (nd === d) nd = randInt(rng, 0, max);
  return s.slice(0, i) + nd + s.slice(i + 1);
}

/**
 * Cambia un dato concreto de una instrucción. `phraseSwaps` permite además
 * cambiar la fraseología (p. ej. "cleared to land" por "line up and wait");
 * las transcripciones reales lo desactivan para variar solo datos concretos.
 */
function mutate(
  i: AtcInstruction,
  rng: Rng,
  subtle: boolean,
  phraseSwaps = true,
): { instr: AtcInstruction; note: string } | null {
  const p = { ...i.p };
  const out = (np: Record<string, string>, note: string) => ({
    instr: { kind: i.kind, p: np },
    note,
  });
  switch (i.kind) {
    case "climb":
    case "descendFl": {
      const fl = Number(p.fl);
      const swapped = swapDigits(p.fl, rng);
      const cand =
        subtle && swapped && Number(swapped) >= 50 && Number(swapped) <= 410
          ? swapped
          : String(
              Math.min(
                410,
                Math.max(60, fl + pick(rng, subtle ? [-10, 10, 20, -20] : [30, -30, 40, -40, 50])),
              ),
            );
      if (cand === p.fl) return null;
      return out({ ...p, fl: cand }, `flight level ${cand} instead of ${p.fl}`);
    }
    case "descendFt": {
      const ft = Number(p.ft);
      const cand = String(
        Math.max(1500, ft + pick(rng, subtle ? [500, -500, 1000, -1000] : [2000, -1000, 3000])),
      );
      if (cand === p.ft) return null;
      return out(
        { ...p, ft: cand },
        `${Number(cand).toLocaleString("en-US")} feet instead of ${Number(p.ft).toLocaleString("en-US")}`,
      );
    }
    case "turn": {
      if (rng() < 0.45) {
        const dir = p.dir === "left" ? "right" : "left";
        return out({ ...p, dir }, `turn ${dir} instead of ${p.dir}`);
      }
      const h = Number(p.hdg);
      const swapped = swapDigits(p.hdg, rng);
      const cand =
        subtle &&
        swapped &&
        Number(swapped) > 0 &&
        Number(swapped) <= 360 &&
        Number(swapped) % 10 === 0
          ? swapped
          : pad3(h + pick(rng, subtle ? [10, -10, 20, -20] : [20, -20, 30, -30, 40]));
      if (cand === p.hdg) return null;
      return out({ ...p, hdg: cand }, `heading ${cand} instead of ${p.hdg}`);
    }
    case "contact": {
      if (!subtle && rng() < 0.4) {
        const unit = pick(
          rng,
          UNITS.filter((u) => u !== p.unit),
        );
        return out({ ...p, unit }, `${unit} instead of ${p.unit}`);
      }
      const [w, d] = p.freq.split(".");
      const cand =
        rng() < 0.5
          ? `${bumpDigit(w, rng)}.${d}`
          : `${w}.${d.length === 1 ? bumpDigit(d, rng) : (swapDigits(d, rng) ?? bumpDigit(d, rng))}`;
      const num = Number(cand);
      if (cand === p.freq || num < 118 || num > 136.975 || cand.endsWith(".0")) return null;
      return out({ ...p, freq: cand }, `frequency ${cand} instead of ${p.freq}`);
    }
    case "speed": {
      const cand = String(Number(p.kt) + pick(rng, subtle ? [10, -10] : [20, -20, 30]));
      return out({ ...p, kt: cand }, `${cand} knots instead of ${p.kt}`);
    }
    case "squawk": {
      const cand = (subtle ? swapDigits(p.code, rng) : null) ?? bumpDigit(p.code, rng, 7);
      if (cand === p.code || ["7500", "7600", "7700"].includes(cand) || cand.startsWith("0"))
        return null;
      return out({ ...p, code: cand }, `squawk ${cand} instead of ${p.code}`);
    }
    case "land":
    case "takeoff":
    case "lineup": {
      const side = p.rw.slice(2);
      if (side && rng() < 0.5) {
        const rw = p.rw.slice(0, 2) + (side === "L" ? "R" : "L");
        return out({ ...p, rw }, `runway ${rw} instead of ${p.rw}`);
      }
      if (!subtle && phraseSwaps && rng() < 0.35) {
        const kind: Kind =
          i.kind === "land" ? "lineup" : i.kind === "takeoff" ? "lineup" : "takeoff";
        const changed = { kind, p: { ...p } };
        return {
          instr: changed,
          note: `"${text(changed).split(", ")[1]}" instead of "${text(i).split(", ")[1]}"`,
        };
      }
      const num = Number(p.rw.slice(0, 2));
      const nn = String(((num - 1 + pick(rng, [1, -1, 3, -3, 9, -9]) + 36) % 36) + 1).padStart(
        2,
        "0",
      );
      const rw = nn + side;
      return out({ ...p, rw }, `runway ${rw} instead of ${p.rw}`);
    }
    case "taxi": {
      if (rng() < 0.6) {
        const key = rng() < 0.5 ? "tw1" : "tw2";
        const tw = pick(
          rng,
          TAXIWAYS.filter((t) => t !== p.tw1 && t !== p.tw2),
        );
        return out({ ...p, [key]: tw }, `taxiway ${tw} instead of ${p[key]}`);
      }
      const rw = pick(
        rng,
        RUNWAYS.filter((r) => r !== p.rw),
      );
      return out({ ...p, rw }, `runway ${rw} instead of ${p.rw}`);
    }
    case "hold": {
      if (rng() < 0.5) {
        const fix = pick(
          rng,
          FIXES.filter((f) => f !== p.fix),
        );
        return out({ ...p, fix }, `${fix} instead of ${p.fix}`);
      }
      const time = swapDigits(p.time.slice(2), rng)
        ? p.time.slice(0, 2) + swapDigits(p.time.slice(2), rng)
        : null;
      if (!time || time === p.time || Number(time.slice(2)) > 59) return null;
      return out({ ...p, time }, `${time} instead of ${p.time}`);
    }
    case "direct": {
      const fix = pick(
        rng,
        FIXES.filter((f) => f !== p.fix),
      );
      return out({ ...p, fix }, `${fix} instead of ${p.fix}`);
    }
    case "qnh": {
      const cand = String(Number(p.qnh) + pick(rng, subtle ? [1, -1, 2] : [3, -3, 5]));
      return out({ ...p, qnh: cand }, `QNH ${cand} instead of ${p.qnh}`);
    }
    case "wind": {
      const cand = pad3(Number(p.dir) + pick(rng, [20, -20, 30]));
      return out({ ...p, dir: cand }, `wind ${cand} degrees instead of ${p.dir}`);
    }
    case "literal":
      return mutateLiteral(p.text, rng);
  }
}

/**
 * Tramo libre (transcripción real): cambia un dato concreto con las mismas
 * reglas que las plantillas: pista (número o lado), frecuencia, valores de
 * diez en diez (rumbo, nivel, velocidad), squawk, otros números (dígitos
 * invertidos o uno distinto) o el sentido del viraje.
 */
function mutateLiteral(t: string, rng: Rng): { instr: AtcInstruction; note: string } | null {
  type Slot = { at: number; old: string; gen: () => string | null };
  const slots: Slot[] = [];
  const covered: [number, number][] = [];
  // Cada dato se cuenta una vez: la regla más específica gana su tramo.
  const add = (re: RegExp, gen: (m: RegExpMatchArray) => string | null, group = 0) => {
    for (const m of t.matchAll(re)) {
      const from = m.index ?? 0;
      const to = from + m[0].length;
      if (covered.some(([a, b]) => from < b && to > a)) continue;
      covered.push([from, to]);
      slots.push({ at: from + m[0].indexOf(m[group]), old: m[group], gen: () => gen(m) });
    }
  };
  // El tipo de aeronave ("heavy Airbus 340") no es un dato de la autorización:
  // se reserva su tramo para que ninguna regla lo cambie a un tipo inexistente.
  add(/\b(?:Airbus|Boeing|Embraer|Airbus A|Boeing B)\s?\d{3}\b/g, () => null);
  // Pista: "runway 5L", "runway 24", "cross 24L", "the 5L localizer". Siempre
  // 1-36; se respeta el formato de un dígito ("5L" → "4L", no "05L").
  const runwayGen = (num: string, side: string) => {
    if (side && rng() < 0.5) return num + (side === "L" ? "R" : side === "R" ? "L" : "R");
    const n = ((Number(num) - 1 + pick(rng, [1, -1, 2, -2, 3, -3]) + 36) % 36) + 1;
    return (num.length === 2 && n < 10 ? String(n).padStart(2, "0") : String(n)) + side;
  };
  add(/\brunway ((\d{1,2})([LRC]?))\b/g, (m) => runwayGen(m[2], m[3]), 1);
  add(/\b((\d{1,2})([LRC]))\b/g, (m) => runwayGen(m[2], m[3]), 1);
  // Altitud en miles ("4,000", "9,500"): cambian los miles, no los ceros.
  add(/\b(\d{1,2}),(\d{3})\b/g, (m) => {
    const th = Number(m[1]) + pick(rng, [1, -1, 2, -2]);
    return th > 0 ? `${th.toLocaleString("en-US")},${m[2]}` : null;
  });
  // Ráfagas: de 5 en 5 nudos, siempre por encima del viento medio.
  add(
    /\bgust (\d{2})\b/g,
    (m) => {
      const g = Number(m[1]) + pick(rng, [5, -5, 10]);
      return g >= 10 ? String(g) : null;
    },
    1,
  );
  add(/\b(1[1-3]\d)\.(\d{1,3})\b/g, (m) => {
    const [w, d] = [m[1], m[2]];
    const cand =
      rng() < 0.5
        ? `${bumpDigit(w, rng)}.${d}`
        : `${w}.${d.length === 1 ? bumpDigit(d, rng) : (swapDigits(d, rng) ?? bumpDigit(d, rng))}`;
    const num = Number(cand);
    return num < 118 || num > 136.975 || cand.endsWith(".0") ? null : cand;
  });
  add(/squawk (\d{4})\b/g, (m) => bumpDigit(m[1], rng, 7), 1);
  add(/\b\d{2,3}0\b/g, (m) => {
    const n = Number(m[0]) + pick(rng, [10, -10, 20, -20]);
    return n > 0 ? String(n).padStart(m[0].length, "0") : null;
  });
  add(/\d+/g, (m) => {
    const cand = (rng() < 0.5 ? swapDigits(m[0], rng) : null) ?? bumpDigit(m[0], rng);
    return m[0].length > 1 && cand.startsWith("0") && !m[0].startsWith("0") ? null : cand;
  });
  add(/\b(left|right)\b/g, (m) => (m[1] === "left" ? "right" : "left"));
  if (!slots.length) return null;
  const sl = pick(rng, slots);
  const cand = sl.gen();
  if (!cand || cand === sl.old) return null;
  const nt = t.slice(0, sl.at) + cand + t.slice(sl.at + sl.old.length);
  return { instr: { kind: "literal", p: { text: nt } }, note: `${cand} instead of ${sl.old}` };
}

/* ── Composición por nivel ──────────────────────────────────────────── */

const CALLSIGN_NAMES = ["FlightPath", "Polaris", "Northwind", "Bluebird", "Sierra Air", "Coral"];

/** Plantillas de secuencia por nivel (combinaciones verosímiles). */
const TEMPLATES: Record<EnglishLevel, Kind[][]> = {
  1: [
    ["climb"],
    ["descendFt"],
    ["turn"],
    ["contact"],
    ["squawk"],
    ["speed"],
    ["land"],
    ["takeoff"],
    ["direct"],
  ],
  2: [
    ["climb", "turn"],
    ["descendFl", "contact"],
    ["turn", "speed"],
    ["squawk", "contact"],
    ["descendFt", "qnh"],
    ["direct", "climb"],
    ["wind", "land"],
    ["taxi"],
  ],
  3: [
    ["descendFl", "turn", "contact"],
    ["climb", "direct", "squawk"],
    ["turn", "descendFt", "qnh"],
    ["speed", "descendFl", "contact"],
    ["wind", "takeoff", "contact"],
    ["taxi", "qnh", "contact"],
    ["hold", "descendFl"],
  ],
  4: [
    ["descendFl", "turn", "speed", "contact"],
    ["climb", "turn", "squawk", "contact"],
    ["hold", "descendFl", "speed", "qnh"],
    ["turn", "descendFt", "qnh", "contact"],
    ["taxi", "wind", "qnh", "contact"],
    ["direct", "climb", "speed", "squawk"],
  ],
  5: [
    ["descendFl", "turn", "speed", "qnh", "contact"],
    ["climb", "direct", "squawk", "speed", "contact"],
    ["hold", "descendFt", "speed", "qnh", "contact"],
    ["turn", "descendFl", "speed", "contact"],
    ["wind", "lineup", "squawk", "contact"],
    ["taxi", "wind", "qnh", "squawk", "contact"],
  ],
};

export interface AtcItem {
  id: string;
  level: EnglishLevel;
  /** Transmisión escrita (idéntica a la opción correcta). */
  transcript: string;
  /** Texto para la síntesis de voz. */
  speech: string;
  options: [string, string, string, string];
  answer: 0 | 1 | 2 | 3;
  /** Qué cambió en cada opción incorrecta (por índice; null en la correcta). */
  diffs: (string | null)[];
  explanation: string;
}

function render(callsign: string, instrs: AtcInstruction[], spoken: boolean, end = "."): string {
  const cs = spoken ? speakCallsign(callsign) : callsign;
  const body = instrs.map((i) => (spoken ? speech(i) : text(i))).join(", ");
  return `${cs ? `${cs}, ` : ""}${body}${end}`;
}

function speakCallsign(cs: string): string {
  const m = cs.match(/^(.*?)\s(\d+)$/);
  return m ? `${m[1]} ${spellDigits(m[2])}` : cs;
}

interface OptionRules {
  subtle: boolean;
  mutationsPerOption: number;
  /** Probabilidad por mutación de invertir dígitos del identificador. */
  callsignP: number;
  phraseSwaps: boolean;
}

type Option = { text: string; note: string | null };

/** Arma la opción correcta y tres distractores que cambian datos concretos. */
function assembleOptions(
  rng: Rng,
  callsign: string,
  instrs: AtcInstruction[],
  rules: OptionRules,
  end = ".",
): Option[] | null {
  const correct = render(callsign, instrs, false, end);
  const options: Option[] = [{ text: correct, note: null }];
  let guard = 0;
  while (options.length < 4 && guard++ < 60) {
    const changed = instrs.map((i) => ({ ...i, p: { ...i.p } }));
    let cs = callsign;
    const notes: string[] = [];
    const used = new Set<number>();
    for (let m = 0; m < rules.mutationsPerOption; m++) {
      // A veces cambia el identificador (dígitos invertidos).
      if (rules.callsignP > 0 && callsign && !used.has(-1) && rng() < rules.callsignP) {
        const m = callsign.match(/(\d+)(?!.*\d)/);
        const sw = m ? swapDigits(m[1], rng) : null;
        if (m && sw) {
          const at = m.index ?? 0;
          cs = callsign.slice(0, at) + sw + callsign.slice(at + m[1].length);
          notes.push(`callsign ${cs} instead of ${callsign}`);
          used.add(-1);
          continue;
        }
      }
      const free = changed.map((_, idx) => idx).filter((idx) => !used.has(idx));
      if (!free.length) break;
      const idx = pick(rng, free);
      const res = mutate(changed[idx], rng, rules.subtle, rules.phraseSwaps);
      if (!res) continue;
      changed[idx] = res.instr;
      used.add(idx);
      notes.push(res.note);
    }
    if (!notes.length) continue;
    const t = render(cs, changed, false, end);
    if (options.some((o) => o.text === t)) continue;
    options.push({ text: t, note: notes.join("; ") });
  }
  return options.length < 4 ? null : options;
}

/** Mezcla las opciones y redacta la explicación. */
function finish(
  rng: Rng,
  options: Option[],
  base: Pick<AtcItem, "id" | "level" | "transcript" | "speech">,
): AtcItem {
  const order = shuffle(rng, [0, 1, 2, 3]);
  const shuffled = order.map((i) => options[i]);
  const answer = shuffled.findIndex((o) => o.note === null) as 0 | 1 | 2 | 3;
  const letters = ["A", "B", "C", "D"];
  const explanation =
    `Correct: ${letters[answer]}. ` +
    shuffled
      .map((o, i) => (o.note ? `${letters[i]}: ${o.note}.` : null))
      .filter(Boolean)
      .join(" ");
  return {
    ...base,
    options: shuffled.map((o) => o.text) as [string, string, string, string],
    answer,
    diffs: shuffled.map((o) => o.note),
    explanation,
  };
}

/** Construye un reactivo ATC determinista para `seed` y `level`. */
export function buildAtcItem(seed: number, level: EnglishLevel): AtcItem {
  for (let attempt = 0; attempt < 40; attempt++) {
    const rng = mulberry32((seed ^ (attempt * 0x9e3779b1)) >>> 0);
    const kinds = pick(rng, TEMPLATES[level]);
    const callsign = `${pick(rng, CALLSIGN_NAMES)} ${randInt(rng, level >= 4 ? 100 : 10, level >= 3 ? 9999 : 999)}`;
    const instrs = kinds.map((k) => makeInstruction(k, rng, level));
    const options = assembleOptions(rng, callsign, instrs, {
      subtle: level >= 3,
      mutationsPerOption: level === 4 ? 2 : 1,
      // En nivel 5, a veces cambia el identificador.
      callsignP: level === 5 ? 0.18 : 0,
      phraseSwaps: true,
    });
    if (!options) continue;
    return finish(rng, options, {
      id: `atc-${level}-${seed >>> 0}`,
      level,
      transcript: options[0].text,
      speech: render(callsign, instrs, true),
    });
  }
  throw new Error("No se pudo generar un reactivo ATC válido");
}

/* ── Transcripciones fijas (grabaciones reales) ─────────────────────── */

const UNIT_RE = UNITS.join("|");
/** Patrones de `text()`: cada tramo reconocido se vuelve a escribir igual. */
const PARSERS: { re: RegExp; make: (m: RegExpMatchArray) => AtcInstruction }[] = [
  {
    re: /^climb and maintain flight level (\d{2,3})$/,
    make: (m) => ({ kind: "climb", p: { fl: m[1] } }),
  },
  {
    re: /^cleared to descend to flight level (\d{2,3})$/,
    make: (m) => ({ kind: "descendFl", p: { fl: m[1] } }),
  },
  {
    re: /^descend and maintain (\d{1,2},\d{3}|\d{3,5}) feet$/,
    make: (m) => ({ kind: "descendFt", p: { ft: m[1].replace(",", "") } }),
  },
  {
    re: /^turn (left|right) heading (\d{3})$/,
    make: (m) => ({ kind: "turn", p: { dir: m[1], hdg: m[2] } }),
  },
  {
    re: new RegExp(`^contact (${UNIT_RE}) on (1\\d{2}\\.\\d{1,3})$`),
    make: (m) => ({ kind: "contact", p: { unit: m[1], freq: m[2] } }),
  },
  { re: /^reduce speed to (\d{3}) knots$/, make: (m) => ({ kind: "speed", p: { kt: m[1] } }) },
  { re: /^squawk ([0-7]{4})$/, make: (m) => ({ kind: "squawk", p: { code: m[1] } }) },
  {
    re: /^runway (\d{2}[LRC]?), cleared to land$/,
    make: (m) => ({ kind: "land", p: { rw: m[1] } }),
  },
  {
    re: /^runway (\d{2}[LRC]?), cleared for takeoff$/,
    make: (m) => ({ kind: "takeoff", p: { rw: m[1] } }),
  },
  {
    re: /^runway (\d{2}[LRC]?), line up and wait$/,
    make: (m) => ({ kind: "lineup", p: { rw: m[1] } }),
  },
  {
    re: new RegExp(
      `^taxi to holding point runway (\\d{2}[LRC]?) via ([${TAXIWAYS.join("")}]), ([${TAXIWAYS.join("")}])$`,
    ),
    make: (m) => ({ kind: "taxi", p: { rw: m[1], tw1: m[2], tw2: m[3] } }),
  },
  {
    re: new RegExp(
      `^hold at (${FIXES.join("|")}) as published, expect further clearance at (\\d{4})$`,
    ),
    make: (m) => ({ kind: "hold", p: { fix: m[1], time: m[2] } }),
  },
  {
    re: new RegExp(`^proceed direct (${FIXES.join("|")})$`),
    make: (m) => ({ kind: "direct", p: { fix: m[1] } }),
  },
  { re: /^QNH (\d{3,4})$/, make: (m) => ({ kind: "qnh", p: { qnh: m[1] } }) },
  {
    re: /^wind (\d{3}) degrees (\d{2}) knots$/,
    make: (m) => ({ kind: "wind", p: { dir: m[1], kt: m[2] } }),
  },
];

function parsePart(part: string): AtcInstruction | null {
  for (const { re, make } of PARSERS) {
    const m = part.match(re);
    if (!m) continue;
    const instr = make(m);
    // Solo si se reescribe idéntico (p. ej. "8000 feet" queda como tramo libre).
    if (text(instr) === part) return instr;
  }
  return null;
}

export interface ParsedTranscript {
  callsign: string;
  instrs: AtcInstruction[];
  /** Puntuación final original ("." o ""). */
  end: string;
}

/**
 * Divide una transcripción escrita ("Callsign, instr, instr.") en el
 * identificador y sus instrucciones. Los tramos que siguen las plantillas del
 * generador se reconocen (y mutan igual que en `buildAtcItem`); el resto queda
 * como tramo libre. Volver a escribirla reproduce exactamente el texto.
 */
export function parseAtcTranscript(transcript: string): ParsedTranscript {
  const t = transcript.trim();
  const end = /[.!]$/.test(t) ? t.slice(-1) : "";
  const parts = (end ? t.slice(0, -1) : t).split(", ");
  let callsign = "";
  if (
    parts.length > 1 &&
    /^[A-Za-z][A-Za-z .'-]*\s\d+[A-Z]{0,2}(?: heavy| super)?$/i.test(parts[0]) &&
    !parsePart(parts[0])
  ) {
    callsign = parts.shift() ?? "";
  }
  const instrs: AtcInstruction[] = [];
  for (let i = 0; i < parts.length; i++) {
    const two = i + 1 < parts.length ? parsePart(`${parts[i]}, ${parts[i + 1]}`) : null;
    if (two) {
      instrs.push(two);
      i++;
      continue;
    }
    instrs.push(parsePart(parts[i]) ?? { kind: "literal", p: { text: parts[i] } });
  }
  return { callsign, instrs, end };
}

/**
 * Reactivo a partir de una transcripción fija (grabación real): la opción
 * correcta es la transcripción tal cual y los distractores cambian solo datos
 * concretos (números, pista, rumbo, frecuencia, nivel, dígitos del
 * identificador, sentido del viraje, unidad o fijo), con las mismas mutaciones
 * del generador. Determinista por `seed`.
 */
export function buildAtcItemFromTranscript(
  transcript: string,
  level: EnglishLevel,
  seed: number,
  id = `atc-${level}-t${seed >>> 0}`,
): AtcItem {
  const parsed = parseAtcTranscript(transcript);
  for (let attempt = 0; attempt < 40; attempt++) {
    const rng = mulberry32((seed ^ (attempt * 0x9e3779b1)) >>> 0);
    const options = assembleOptions(
      rng,
      parsed.callsign,
      parsed.instrs,
      {
        // Como el generador: cambios sutiles desde nivel 3; si un tramo no da
        // tres variantes distintas, se prueban cambios más amplios.
        subtle: level >= 3 && attempt < 10,
        mutationsPerOption: level === 4 ? 2 : 1,
        callsignP: attempt < 20 ? (level >= 5 ? 0.18 : 0.1) : 0.4,
        phraseSwaps: false,
      },
      parsed.end,
    );
    if (!options) continue;
    return finish(rng, options, {
      id,
      level,
      transcript: options[0].text,
      speech: render(parsed.callsign, parsed.instrs, true, parsed.end),
    });
  }
  throw new Error(`No se pudieron crear distractores para: ${transcript}`);
}

/** Ejemplo ilustrativo del documento (referencia de la mecánica). */
export const ATC_SPEC_EXAMPLE = {
  transcript:
    "FlightPath 245, cleared to descend to flight level 120, turn right heading 270, contact approach on 119.5.",
};
