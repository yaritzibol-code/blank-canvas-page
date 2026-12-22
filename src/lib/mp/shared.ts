import { E190_ENERO_2027 } from "@/lib/store/aeromexico-meta";
import { B737_DIC_2026 } from "@/lib/store/b737-meta";
import { LA_OFICIAL_FUENTE, LINEA_AEREA_QUIZZES } from "@/lib/store/linea-aerea-meta";
import { MATERIAS_DEF } from "@/lib/store/materias";

export type MpTierId = "hierro" | "bronce" | "plata" | "oro" | "diamante" | "rubi";

export interface MpTierDef {
  id: MpTierId;
  label: string;
  base: string;
  light: string;
  dark: string;
  glow: string;
}

export const MP_TIERS: MpTierDef[] = [
  {
    id: "hierro",
    label: "Hierro",
    base: "#7d8794",
    light: "#c9d1db",
    dark: "#353c47",
    glow: "#9aa6b5",
  },
  {
    id: "bronce",
    label: "Bronce",
    base: "#b0733f",
    light: "#e8b483",
    dark: "#55301a",
    glow: "#d48a4c",
  },
  {
    id: "plata",
    label: "Plata",
    base: "#b9c6d6",
    light: "#f4f8fc",
    dark: "#5a6a7e",
    glow: "#dbe6f2",
  },
  { id: "oro", label: "Oro", base: "#c7a052", light: "#f6e3ae", dark: "#6b4f1c", glow: "#e3c98a" },
  {
    id: "diamante",
    label: "Diamante",
    base: "#4879b2",
    light: "#bfe2ff",
    dark: "#163d70",
    glow: "#7fb8f5",
  },
  {
    id: "rubi",
    label: "Rubí",
    base: "#c2264b",
    light: "#ff9fb4",
    dark: "#5c0a20",
    glow: "#ff5d7e",
  },
];

export const MP_DIVISIONS = 3;
export const MP_RR_PER_DIVISION = 100;
export const MP_RUBI_RP = (MP_TIERS.length - 1) * MP_DIVISIONS * MP_RR_PER_DIVISION;

export interface MpRank {
  tier: MpTierDef;
  tierIndex: number;
  division: number;
  rr: number;
  rp: number;
  label: string;
  short: string;
  top: boolean;
}

export function rankFromRp(rpRaw: number): MpRank {
  const rp = Math.max(0, Math.floor(Number.isFinite(rpRaw) ? rpRaw : 0));
  if (rp >= MP_RUBI_RP) {
    const tier = MP_TIERS[MP_TIERS.length - 1]!;
    return {
      tier,
      tierIndex: MP_TIERS.length - 1,
      division: 0,
      rr: rp - MP_RUBI_RP,
      rp,
      label: tier.label,
      short: tier.label,
      top: true,
    };
  }
  const step = Math.floor(rp / MP_RR_PER_DIVISION);
  const tierIndex = Math.floor(step / MP_DIVISIONS);
  const division = (step % MP_DIVISIONS) + 1;
  const tier = MP_TIERS[tierIndex]!;
  return {
    tier,
    tierIndex,
    division,
    rr: rp % MP_RR_PER_DIVISION,
    rp,
    label: `${tier.label} ${division}`,
    short: `${tier.label} ${division}`,
    top: false,
  };
}

export type MpKind = "quiz" | "score";
export type MpBank = "ciaac" | "linea" | "ingles";
export type MpSize = "10" | "20" | "30" | "50" | "100" | "full";

export interface MpTopic {
  id: string;
  label: string;
}

export const MP_TOPICS: Record<MpBank, MpTopic[]> = {
  ciaac: MATERIAS_DEF.map((m) => ({ id: m.slug, label: m.name })),
  linea: [
    { id: E190_ENERO_2027, label: "Embraer 190 · Enero 2027" },
    { id: LA_OFICIAL_FUENTE, label: "Embraer 190 · Noviembre 2026" },
    { id: B737_DIC_2026, label: "Boeing 737 · Diciembre 2026" },
    ...LINEA_AEREA_QUIZZES.map((q) => ({ id: q.code, label: q.titulo })),
  ],
  ingles: [
    { id: "completion", label: "Sentence Completion" },
    { id: "definitions", label: "Definitions" },
    { id: "grouping", label: "Word Grouping" },
    { id: "spelling", label: "Spelling" },
  ],
};

export const MP_PLACEMENT = 5;

export interface MpQueueDef {
  key: string;
  kind: MpKind;
  bank?: MpBank;
  size?: MpSize;
  topic?: string;
  royale?: boolean;
  total: number;
  title: string;
  detail: string;
}

export const MP_BANKS: { id: MpBank; label: string; detail: string; full: number }[] = [
  { id: "ciaac", label: "CIAAC", detail: "Banco oficial del examen", full: 310 },
  { id: "linea", label: "Línea Aérea", detail: "Manuales de la convocatoria", full: 377 },
  { id: "ingles", label: "Inglés", detail: "Aviation English", full: 0 },
];

export const MP_SIZES: { id: MpSize; label: string; detail: string; stake: number }[] = [
  { id: "10", label: "10", detail: "RR ×0.6", stake: 0.6 },
  { id: "20", label: "20", detail: "RR ×0.8", stake: 0.8 },
  { id: "30", label: "30", detail: "RR ×1", stake: 1 },
  { id: "50", label: "50", detail: "RR ×1.25", stake: 1.25 },
  { id: "100", label: "100", detail: "RR ×1.5", stake: 1.5 },
  { id: "full", label: "Todas", detail: "Sin RR", stake: 0 },
];

export function mpStake(key: string): number {
  const m = /^quiz:[a-z]+:(10|20|30|50|100|full)(?::|$)/.exec(key);
  if (!m) return 1;
  return MP_SIZES.find((s) => s.id === m[1])?.stake ?? 1;
}

export const MP_REAL_SEARCH_MS = 30000;

export const MP_AON_QUEUE = "aon";
export const MP_QUICK_QUEUE = "quick";

export const MP_AON_EXERCISES: { id: string; label: string; skill: string }[] = [
  { id: "calculos", label: "Cálculos", skill: "Conversiones y porcentajes" },
  { id: "conteo", label: "Conteo en movimiento", skill: "Atención visual" },
  { id: "figuras", label: "Coincidencia de figuras", skill: "Velocidad de reacción" },
  { id: "flechas", label: "Dirección con flechas", skill: "Orientación direccional" },
  { id: "instrumentos", label: "Instrumentos y posición", skill: "Orientación espacial" },
  { id: "multitarea", label: "Multitarea", skill: "Atención dividida" },
  { id: "tunel", label: "Túnel 3D", skill: "Coordinación mano-ojo" },
  { id: "memoria", label: "Memoria y simetría", skill: "Memoria espacial" },
  { id: "sudoku", label: "Sudoku de figuras", skill: "Razonamiento deductivo" },
  { id: "razonamiento", label: "Razonamiento", skill: "Razonamiento inductivo" },
];

export function aonQueueKey(exercise: string | null): string {
  return exercise ? `${MP_AON_QUEUE}:${exercise}` : MP_AON_QUEUE;
}

export function aonLevel(tierIndex: number): number {
  return tierIndex >= 4 ? 3 : 2;
}

export function quizQueueKey(bank: MpBank, size: MpSize, topic?: string | null): string {
  return topic && size !== "full" ? `quiz:${bank}:${size}:${topic}` : `quiz:${bank}:${size}`;
}

export const MP_QUEUE_RE =
  /^(quick|aon(:[a-z]{4,16})?|quiz:(ciaac|linea|ingles):(10|20|30|50|100|full)(:[A-Za-z0-9_-]{2,32})?)$/;

export const MP_ROYALE_RE =
  /^royale:(ciaac|linea|ingles):(10|20|30|50|100)(:[A-Za-z0-9_-]{2,32})?$/;

export function isRoyale(key: string): boolean {
  return key.startsWith("royale:");
}

export function royaleBase(key: string): string {
  const at = key.indexOf("#");
  return at < 0 ? key : key.slice(0, at);
}

export function royaleCode(key: string): string {
  const at = key.indexOf("#");
  return at < 0 ? "" : key.slice(at + 1);
}

export function royaleKey(bank: MpBank, size: MpSize, topic?: string | null): string {
  const n = size === "full" ? "100" : size;
  return topic ? `royale:${bank}:${n}:${topic}` : `royale:${bank}:${n}`;
}

export function rankedQueue(key: string): boolean {
  return !key.endsWith(":full") && !isRoyale(key);
}

export function queueDef(key: string): MpQueueDef | null {
  if (key === MP_QUICK_QUEUE) {
    return {
      key,
      kind: "quiz",
      total: 0,
      title: "Partida Rápida",
      detail: "Cualquier cuestionario o ejercicio AON, contra quien esté buscando partida",
    };
  }
  if (key === MP_AON_QUEUE || key.startsWith(`${MP_AON_QUEUE}:`)) {
    const id = key.slice(MP_AON_QUEUE.length + 1);
    const ex = id ? MP_AON_EXERCISES.find((e) => e.id === id) : undefined;
    if (id && !ex) return null;
    return {
      key,
      kind: "score",
      topic: ex?.id,
      total: 0,
      title: ex ? `AON · ${ex.label}` : "AON",
      detail: ex
        ? `${ex.skill} · mejor puntuación gana`
        : "Ejercicio al azar · mejor puntuación gana",
    };
  }
  if (isRoyale(key)) {
    const base = royaleBase(key);
    if (!MP_ROYALE_RE.test(base)) return null;
    const inner = queueDef(`quiz:${base.slice("royale:".length)}`);
    if (!inner) return null;
    return { ...inner, key, royale: true, title: `Battle Royale · ${inner.title}` };
  }
  const m = /^quiz:(ciaac|linea|ingles):(10|20|30|50|100|full)(?::([A-Za-z0-9_-]{2,32}))?$/.exec(
    key,
  );
  if (!m) return null;
  const bank = MP_BANKS.find((b) => b.id === m[1])!;
  const size = m[2] as MpSize;
  const topic = m[3] ? MP_TOPICS[bank.id].find((t) => t.id === m[3]) : undefined;
  if (m[3] && (!topic || size === "full")) return null;
  if (size === "full" && bank.full <= 0) return null;
  const total = size === "full" ? bank.full : Number(size);
  return {
    key,
    kind: "quiz",
    bank: bank.id,
    size,
    topic: topic?.id,
    total,
    title: topic ? `${bank.label} · ${topic.label}` : bank.label,
    detail: `${total} preguntas`,
  };
}

export type MpPowerId =
  | "niebla"
  | "turbulencia"
  | "escudo"
  | "combustible"
  | "falla"
  | "tormenta"
  | "descompresion"
  | "cizalladura"
  | "derribo";

export interface MpPowerDef {
  id: MpPowerId;
  label: string;
  call: string;
  detail: string;
  streak: number;
  type: "visual" | "timer" | "shield" | "strike" | "down";
  big: boolean;
  durationMs: number;
  questions: number;
  limitMs: number;
  color: string;
}

export const MP_POWERS: Record<MpPowerId, MpPowerDef> = {
  niebla: {
    id: "niebla",
    big: false,
    label: "Niebla",
    call: "IMC",
    detail: "Cubre la pantalla del rival con niebla durante 8 s.",
    streak: 3,
    type: "visual",
    durationMs: 8000,
    questions: 0,
    limitMs: 0,
    color: "#b9c6d6",
  },
  turbulencia: {
    id: "turbulencia",
    big: false,
    label: "Turbulencia",
    call: "SEVERA",
    detail: "Sacude la pantalla del rival y le baraja las opciones durante 8 s.",
    streak: 5,
    type: "visual",
    durationMs: 8000,
    questions: 0,
    limitMs: 0,
    color: "#7fb8f5",
  },
  escudo: {
    id: "escudo",
    big: false,
    label: "Escudo",
    call: "ANTI-ICE",
    detail: "Bloquea el siguiente powerup que te envíen.",
    streak: 6,
    type: "shield",
    durationMs: 0,
    questions: 0,
    limitMs: 0,
    color: "#5fd0b5",
  },
  combustible: {
    id: "combustible",
    big: false,
    label: "Combustible mínimo",
    call: "BINGO FUEL",
    detail: "Las siguientes 2 preguntas del rival corren con la mitad del tiempo.",
    streak: 8,
    type: "timer",
    durationMs: 0,
    questions: 2,
    limitMs: 15000,
    color: "#e3c98a",
  },
  falla: {
    id: "falla",
    big: false,
    label: "Falla de motor",
    call: "MAYDAY",
    detail: "El rival tiene 5 s para su siguiente pregunta o cuenta como incorrecta.",
    streak: 10,
    type: "timer",
    durationMs: 0,
    questions: 1,
    limitMs: 5000,
    color: "#ff5d7e",
  },
  tormenta: {
    id: "tormenta",
    big: true,
    label: "Tormenta eléctrica",
    call: "CUMULONIMBUS",
    detail: "Niebla, sacudidas, opciones barajadas y relámpagos sobre el rival durante 12 s.",
    streak: 12,
    type: "visual",
    durationMs: 12000,
    questions: 0,
    limitMs: 0,
    color: "#b79bff",
  },
  descompresion: {
    id: "descompresion",
    big: true,
    label: "Descompresión",
    call: "MÁSCARAS",
    detail: "Las siguientes 3 preguntas del rival corren con solo 8 s.",
    streak: 15,
    type: "timer",
    durationMs: 0,
    questions: 3,
    limitMs: 8000,
    color: "#ff9d4d",
  },
  cizalladura: {
    id: "cizalladura",
    big: true,
    label: "Cizalladura",
    call: "WINDSHEAR",
    detail:
      "Le tira al rival la pregunta que tiene en pantalla: cuenta como incorrecta y pierde su racha.",
    streak: 20,
    type: "strike",
    durationMs: 0,
    questions: 0,
    limitMs: 0,
    color: "#4fe3ff",
  },
  derribo: {
    id: "derribo",
    big: true,
    label: "Derribo",
    call: "DERRIBADO",
    detail: "Saca al rival del duelo: se queda con sus aciertos y tú sigues sumando.",
    streak: 25,
    type: "down",
    durationMs: 0,
    questions: 0,
    limitMs: 0,
    color: "#f5c451",
  },
};

export const MP_POWER_LADDER: MpPowerId[] = [
  "niebla",
  "turbulencia",
  "escudo",
  "combustible",
  "falla",
  "tormenta",
  "descompresion",
  "cizalladura",
  "derribo",
];
export const MP_LADDER_TOP = 25;
export const MP_RUSH_MS = 15000;
export const MP_DAILY_BONUS = 10;
export const MP_DAILY_STEP = 2;
export const MP_DAILY_CAP = 5;

export function dailyBonus(days: number): number {
  return MP_DAILY_BONUS + MP_DAILY_STEP * Math.min(MP_DAILY_CAP, Math.max(0, days - 1));
}

export function dayBefore(day: string): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
}

export function nextDays(lastDay: string | null, days: number, today: string): number {
  if (lastDay === today) return Math.max(1, days);
  if (lastDay === dayBefore(today)) return days + 1;
  return 1;
}

const MONTHS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

export interface MpSeason {
  id: string;
  label: string;
  endsAt: number;
}

const FIRST_SEASON_END = "2027-04-01";

export function seasonOf(day: string): MpSeason {
  if (day < FIRST_SEASON_END)
    return {
      id: "2026-12",
      label: "1 · Enero–Marzo 2027",
      endsAt: Date.parse(`${FIRST_SEASON_END}T00:00:00-06:00`),
    };
  const y = Number(day.slice(0, 4));
  const q = Math.floor((Number(day.slice(5, 7)) - 1) / 3);
  const last = q * 3 + 3;
  const ny = q === 3 ? y + 1 : y;
  const nm = q === 3 ? 1 : last + 1;
  return {
    id: `${y}-${String(last).padStart(2, "0")}`,
    label: `${(y - 2027) * 4 + q + 1} · ${MONTHS[last - 3]}–${MONTHS[last - 1]} ${y}`,
    endsAt: Date.parse(`${ny}-${String(nm).padStart(2, "0")}-01T00:00:00-06:00`),
  };
}

export function seasonLabel(id: string): string {
  return seasonOf(`${id}-01`).label;
}
export const MP_INVENTORY = 3;
export const MP_QUESTION_MS = 30000;
export const MP_GRACE_MS = 2500;
export const MP_PRESTART_MS = 11000;
export const MP_ABANDON_MS = 45000;
export const MP_BASICA_DUELS_PER_DAY = 3;

export interface MpIdentity {
  display: string;
  callsign: string;
  anonimo: boolean;
  avatarUrl: string | null;
  rp: number;
  placed: boolean;
  card: string;
}

export const MP_FP_BY_SIZE: Record<MpSize, number> = {
  "10": 5,
  "20": 10,
  "30": 15,
  "50": 25,
  "100": 30,
  full: 0,
};
export const MP_FP_AON = 10;
export const MP_FP_WIN = 10;
export const MP_FP_DRAW = 5;
export const MP_FP_DAILY = 12;

export function rankedFp(
  key: string,
  outcome: "win" | "loss" | "draw",
  share: number,
  quit: boolean,
): number {
  if (quit || !rankedQueue(key)) return 0;
  const def = queueDef(key);
  if (!def) return 0;
  const base = def.kind === "score" ? MP_FP_AON : MP_FP_BY_SIZE[def.size ?? "10"];
  const extra = outcome === "win" ? MP_FP_WIN : outcome === "draw" ? MP_FP_DRAW : 0;
  return Math.round((base + extra) * Math.max(0, Math.min(1, share)));
}

export interface MpQuestion {
  text: string;
  options: string[];
}

export interface MpAonConfig {
  exercise: string;
  level: number;
  seed: number;
  capSec: number;
  estSec?: number;
}

export interface MpAonLeg {
  items: number;
  sessionSec: number;
  weight: number;
}

export function aonLegs(items: number, sessionSec: number): MpAonLeg[] {
  if (items > 0) {
    const n = items >= 6 ? 3 : items >= 2 ? 2 : 1;
    const base = Math.floor(items / n);
    const extra = items % n;
    return Array.from({ length: n }, (_, i) => {
      const count = base + (i < extra ? 1 : 0);
      return { items: count, sessionSec: 0, weight: count };
    });
  }
  const total = Math.max(1, Math.round(sessionSec));
  const n = total >= 90 ? 3 : total >= 40 ? 2 : 1;
  const each = Math.max(1, Math.round(total / n));
  return Array.from({ length: n }, () => ({ items: 0, sessionSec: each, weight: each }));
}

export function aonLegScore(legs: readonly MpAonLeg[], scores: readonly number[]): number {
  let sum = 0;
  let weight = 0;
  legs.forEach((leg, i) => {
    const v = scores[i];
    if (typeof v !== "number" || !Number.isFinite(v)) return;
    sum += Math.max(0, Math.min(100, v)) * leg.weight;
    weight += leg.weight;
  });
  return weight > 0 ? Math.round(sum / weight) : 0;
}

export interface MpMatchInfo {
  id: string;
  queue: string;
  kind: MpKind;
  ranked: boolean;
  status: "lobby" | "active" | "finished" | "cancelled";
  code: string | null;
  startsAt: number;
  now: number;
  slot: 1 | 2;
  me: MpIdentity;
  opp: MpIdentity | null;
  total: number;
  questions: MpQuestion[] | null;
  aon: MpAonConfig | null;
  mode?: "duel" | "royale";
  players?: MpIdentity[];
}

export interface MpDuelView {
  idx: number;
  qStart: number;
  limit: number;
  fx: MpPowerId | null;
  ok: number;
  bad: number;
  streak: number;
  ladder: number;
  inv: MpPowerId[];
  shield: boolean;
  vis: { id: MpPowerId; until: number }[];
  pending: MpPowerId[];
  done: boolean;
  rush: boolean;
  ko: boolean;
  log: string;
}

export interface MpScoreView {
  done: boolean;
  score: number | null;
  sec: number | null;
  progress: number;
}

export interface MpEvent {
  id: number;
  from: 1 | 2;
  to: 1 | 2;
  power: MpPowerId;
  outcome: "pending" | "hit" | "blocked";
}

export interface MpResultSide {
  ok: number;
  bad: number;
  ms: number;
  score: number | null;
  best: number;
}

export interface MpResult {
  outcome: "win" | "loss" | "draw";
  reason: "score" | "time" | "forfeit" | "abandon";
  ranked: boolean;
  me: MpResultSide;
  opp: MpResultSide;
  rpBefore: number;
  rpAfter: number;
  dRr: number;
  bonus: number;
  fp: number;
  placement: { played: number; total: number } | null;
  royale?: { place: number; standings: MpRoyaleStanding[] } | null;
}

export interface MpRoyaleSeat {
  seat: number;
  who: MpIdentity;
  me: boolean;
  host: boolean;
  lives: number;
  ok: number;
  alive: boolean;
  answered: boolean;
  lost: boolean;
  out: number | null;
  quit: boolean;
  place: number;
}

export interface MpRoyaleView {
  phase: "lobby" | "prestart" | "question" | "reveal" | "over";
  host: boolean;
  code: string;
  seats: MpRoyaleSeat[];
  round: number;
  total: number;
  roundStart: number;
  limit: number;
  nextAt: number;
  myChoice: number | null;
  reveal: { round: number; correctIndex: number; myChoice: number | null } | null;
}

export interface MpRoyaleStanding {
  seat: number;
  display: string;
  callsign: string;
  anonimo: boolean;
  me: boolean;
  place: number;
  lives: number;
  ok: number;
  ms: number;
  out: number | null;
  quit: boolean;
}

export interface MpSync {
  now: number;
  status: "lobby" | "active" | "finished" | "cancelled";
  startsAt: number;
  joined: boolean;
  duel: { me: MpDuelView; opp: MpDuelView } | null;
  score: { me: MpScoreView; opp: MpScoreView; deadline: number } | null;
  events: MpEvent[];
  result: MpResult | null;
  royale?: MpRoyaleView | null;
}

export interface MpAnswerReply {
  accepted: boolean;
  correct: boolean;
  correctIndex: number;
  earned: MpPowerId | null;
  sync: MpSync;
}

export interface MpHistoryRow {
  id: string;
  queue: string;
  ranked: boolean;
  outcome: "win" | "loss" | "draw";
  dRr: number;
  opp: string;
  at: string;
  mine: string;
  theirs: string;
}

export interface MpCareerMatch extends MpHistoryRow {
  title: string;
  reason: MpResult["reason"];
  fp: number;
  rpAfter: number;
  rival: MpIdentity | null;
  me: MpResultSide;
  them: MpResultSide;
  kind: MpKind;
  place: number | null;
  total: number;
}

export interface MpCareer {
  matches: MpCareerMatch[];
  peakRp: number;
  seasons: { label: string; rp: number; games: number; wins: number }[];
}

export interface MpPilotMatch {
  id: string;
  title: string;
  outcome: "win" | "loss" | "draw";
  mine: string;
  theirs: string;
  dRr: number;
  at: string;
}

export interface MpPilot {
  id: string | null;
  who: MpIdentity;
  me: boolean;
  pinned: boolean;
  position: number | null;
  peakRp: number;
  games: number;
  wins: number;
  losses: number;
  streak: number;
  fp: number;
  days: number;
  logros: number;
  today: number;
  vs: { wins: number; losses: number; draws: number };
  matches: MpPilotMatch[];
}

export interface MpStoreCard {
  id: string;
  price: number;
  owned: boolean;
}

export interface MpStore {
  earned: number;
  balance: number;
  equipped: string;
  owned: string[];
  featured: MpStoreCard & { full: number; endsAt: number };
  daily: MpStoreCard[];
  dailyEndsAt: number;
}

export interface MpAdminMatch extends MpHistoryRow {
  simulated: boolean;
  reason: string;
  title: string;
}

export interface MpAdminHistory {
  rating: {
    rp: number;
    peakRp: number;
    games: number;
    wins: number;
    losses: number;
    draws: number;
    streak: number;
    placed: boolean;
    season: string | null;
  } | null;
  matches: MpAdminMatch[];
}

export interface MpHome {
  identity: { chosen: boolean; nombre: string; callsign: string; avatarUrl: string | null };
  rp: number;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  streak: number;
  peakRp: number;
  position: number | null;
  players: number;
  activeMatch: string | null;
  paid: boolean;
  duelsToday: number;
  dailyLimit: number | null;
  me: MpIdentity;
  history: MpHistoryRow[];
  season: MpSeason;
  daily: { available: boolean; bonus: number; days: number; resetAt: number };
  placement: { played: number; total: number };
  last: { label: string; rp: number } | null;
  target: MpPilot | null;
}

export interface MpLeaderRow {
  position: number;
  userId: string;
  display: string;
  callsign: string;
  anonimo: boolean;
  avatarUrl: string | null;
  card: string;
  esYo: boolean;
  rp: number;
  games: number;
  wins: number;
  streak: number;
}

export interface MpLeaderboard {
  top: MpLeaderRow[];
  yo: MpLeaderRow[];
  total: number;
  miPosicion: number | null;
  esAdmin: boolean;
  season: MpSeason;
}

export function winRate(wins: number, games: number): number {
  return games > 0 ? Math.round((wins / games) * 100) : 0;
}
