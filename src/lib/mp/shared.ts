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
export type MpSize = "30" | "100" | "full";

export interface MpQueueDef {
  key: string;
  kind: MpKind;
  bank?: MpBank;
  size?: MpSize;
  total: number;
  title: string;
  detail: string;
}

export const MP_BANKS: { id: MpBank; label: string; detail: string; full: number }[] = [
  { id: "ciaac", label: "CIAAC", detail: "Banco oficial del examen", full: 310 },
  { id: "linea", label: "Línea Aérea", detail: "Manuales de la convocatoria", full: 377 },
  { id: "ingles", label: "Inglés", detail: "Aviation English", full: 0 },
];

export const MP_SIZES: { id: MpSize; label: string; detail: string }[] = [
  { id: "30", label: "30", detail: "Duelo rápido" },
  { id: "100", label: "100", detail: "Resistencia" },
  { id: "full", label: "Completo", detail: "Examen entero" },
];

export const MP_AON_QUEUE = "aon";

export function quizQueueKey(bank: MpBank, size: MpSize): string {
  return `quiz:${bank}:${size}`;
}

export function queueDef(key: string): MpQueueDef | null {
  if (key === MP_AON_QUEUE) {
    return {
      key,
      kind: "score",
      total: 0,
      title: "AON",
      detail: "Ejercicio al azar · mejor puntuación gana",
    };
  }
  const m = /^quiz:(ciaac|linea|ingles):(30|100|full)$/.exec(key);
  if (!m) return null;
  const bank = MP_BANKS.find((b) => b.id === m[1])!;
  const size = m[2] as MpSize;
  if (size === "full" && bank.full <= 0) return null;
  const total = size === "full" ? bank.full : Number(size);
  return {
    key,
    kind: "quiz",
    bank: bank.id,
    size,
    total,
    title: bank.label,
    detail: `${total} preguntas`,
  };
}

export type MpPowerId = "niebla" | "turbulencia" | "escudo" | "combustible" | "falla";

export interface MpPowerDef {
  id: MpPowerId;
  label: string;
  call: string;
  detail: string;
  streak: number;
  type: "visual" | "timer" | "shield";
  durationMs: number;
  questions: number;
  limitMs: number;
  color: string;
}

export const MP_POWERS: Record<MpPowerId, MpPowerDef> = {
  niebla: {
    id: "niebla",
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
};

export const MP_POWER_LADDER: MpPowerId[] = [
  "niebla",
  "turbulencia",
  "escudo",
  "combustible",
  "falla",
];
export const MP_LADDER_TOP = 10;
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
  log: string;
}

export interface MpScoreView {
  done: boolean;
  score: number | null;
  sec: number | null;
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

export interface MpHome {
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
}

export interface MpLeaderRow {
  position: number;
  userId: string;
  display: string;
  callsign: string;
  anonimo: boolean;
  avatarUrl: string | null;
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
}

export function winRate(wins: number, games: number): number {
  return games > 0 ? Math.round((wins / games) * 100) : 0;
}
