import { generarCallsign, hashTexto } from "@/lib/fp/callsign";
import { MP_CARDS } from "./cards";
import {
  MP_AON_EXERCISES,
  MP_BANKS,
  aonQueueKey,
  queueDef,
  quizQueueKey,
  rankFromRp,
  seasonOf,
  type MpPilotMatch,
  type MpSize,
} from "./shared";

const LAUNCH = "2026-12-19";
const DAY = 86400000;
const PEAKS = [
  1575, 1490, 1405, 1330, 1240, 1165, 1090, 1025, 960, 905, 865, 830, 790, 745, 705, 670, 640, 610,
  575, 545, 510, 480, 450, 420, 385, 355, 325, 290, 260, 230, 205, 175, 150, 120, 90, 60,
];
export const ROSTER_SIZE = PEAKS.length;
export const LADDER_FILL = 40;

export interface RosterPilot {
  user_id: string;
  callsign: string;
  card: string;
  rp: number;
  peak: number;
  games: number;
  wins: number;
  losses: number;
  streak: number;
  fp: number;
  days: number;
  logros: number;
  today: number;
  matches: MpPilotMatch[];
}

function unit(seed: string): number {
  let h = hashTexto(seed);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function idOf(i: number): string {
  const hex = (n: string) => hashTexto(`mp:p:${i}:${n}`).toString(16).padStart(8, "0");
  const h = hex("a") + hex("b") + hex("c") + hex("d");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const IDS = PEAKS.map((_, i) => idOf(i));

export function rosterIndex(id: string): number {
  return IDS.indexOf(id);
}

function cardFor(i: number, peak: number): string {
  const tier = rankFromRp(peak).tierIndex;
  const pool = MP_CARDS.filter((c) =>
    c.tier === "ultra"
      ? tier >= 4
      : c.tier === "premium"
        ? tier >= 3
        : c.tier === "deluxe"
          ? tier >= 1
          : c.level <= 700,
  );
  return pool[Math.floor(unit(`c:${i}:7`) * pool.length)]!.id;
}

function queueFor(seed: string): string {
  const u = unit(`${seed}:q`);
  if (u < 0.3) {
    const k = Math.floor(unit(`${seed}:x`) * MP_AON_EXERCISES.length);
    return aonQueueKey(MP_AON_EXERCISES[k]!.id);
  }
  const bank = MP_BANKS[u < 0.68 ? 0 : u < 0.86 ? 1 : 2]!;
  const sizes: MpSize[] = ["10", "20", "20", "30", "30", "30", "50"];
  return quizQueueKey(bank.id, sizes[Math.floor(unit(`${seed}:n`) * sizes.length)]!);
}

function lineOf(seed: string, queue: string, rp: number, win: boolean) {
  const def = queueDef(queue)!;
  const total = def.kind === "score" ? 100 : def.total;
  const skill = Math.min(0.93, 0.5 + rp / 3400);
  const mine = Math.min(total, Math.round(total * (skill + (unit(`${seed}:m`) - 0.5) * 0.18)));
  const gap = 1 + Math.floor(unit(`${seed}:g`) * total * 0.14);
  const theirs = win ? Math.max(0, mine - gap) : Math.min(total, mine + gap);
  return { title: def.title, mine: `${mine}`, theirs: `${theirs === mine ? mine - 1 : theirs}` };
}

export function rosterPilot(i: number, day: string, now: number): RosterPilot {
  const peak = PEAKS[i]!;
  const id = IDS[i]!;
  const season = seasonOf(day);
  const first = season.id === "2026-12";
  const opening = first
    ? LAUNCH
    : `${season.id.slice(0, 5)}${String(Number(season.id.slice(5)) - 2).padStart(2, "0")}-01`;
  const start = Date.parse(`${opening}T00:00:00-06:00`);
  const span = Math.max(DAY, season.endsAt - start);
  const base = 5 + Math.floor(unit(`${i}:${season.id}:b`) * 9);
  let rp = Math.round(peak * (first ? 0.86 : 0.6) + (unit(`${i}:${season.id}:s`) - 0.5) * 60);
  rp = Math.max(25, rp);
  let top = rp;
  let games = base;
  let wins = Math.round(base * (0.44 + peak / 9000 + unit(`${i}:w`) * 0.12));
  let streak = 0;
  let today = 0;
  const pace = 1 + unit(`${i}:pace`) * 4;
  const matches: MpPilotMatch[] = [];
  const last = Math.floor((now - start) / DAY);
  for (let d = 0; d <= last; d++) {
    const dayStart = start + d * DAY;
    if (unit(`${i}:${season.id}:${d}:off`) < 0.24) continue;
    const n = Math.max(1, Math.round(pace * (0.4 + unit(`${i}:${season.id}:${d}:n`) * 1.2)));
    const open = 8 + unit(`${i}:${d}:h`) * 9;
    let at = dayStart + open * 3600000;
    for (let g = 0; g < n; g++) {
      const seed = `${i}:${season.id}:${d}:${g}`;
      at += (9 + unit(`${seed}:t`) * 55) * 60000;
      if (at > now || at > dayStart + DAY - 600000) break;
      const goal = peak * (0.9 + 0.35 * Math.min(1, (at - start) / span));
      const p = Math.max(0.3, Math.min(0.72, 0.5 + (goal - rp) / 520));
      const win = unit(`${seed}:o`) < p;
      const swing = win
        ? 15 + Math.floor(unit(`${seed}:r`) * 13)
        : -(rp < 300
            ? 5 + Math.floor(unit(`${seed}:r`) * 7)
            : 12 + Math.floor(unit(`${seed}:r`) * 11));
      const next = Math.max(0, rp + swing);
      const dRr = next - rp;
      rp = next;
      top = Math.max(top, rp);
      games++;
      if (win) wins++;
      streak = win ? Math.max(0, streak) + 1 : Math.min(0, streak) - 1;
      if (now - at < DAY) today += dRr;
      const queue = queueFor(seed);
      matches.push({
        id: `${id.slice(0, 8)}-${d}-${g}`,
        outcome: win ? "win" : "loss",
        dRr,
        at: new Date(at).toISOString(),
        ...lineOf(seed, queue, rp, win),
      });
    }
  }
  const lived = Math.max(0, (now - Date.parse(`${LAUNCH}T00:00:00-06:00`)) / DAY);
  return {
    user_id: id,
    callsign: generarCallsign(`mp:pilot:${i}`),
    card: cardFor(i, peak),
    rp,
    peak: top,
    games,
    wins,
    losses: games - wins,
    streak,
    fp: Math.round((180 + peak * 1.3 * (0.4 + unit(`${i}:f`)) + lived * (8 + pace * 9)) / 5) * 5,
    days: 1 + Math.floor(unit(`${i}:${day}:r`) * 9),
    logros: 3 + Math.floor(unit(`${i}:l`) * 14 + peak / 120),
    today,
    matches: matches.reverse().slice(0, 12),
  };
}

let memo: { key: string; list: RosterPilot[] } | null = null;

export function roster(day: string, now: number): RosterPilot[] {
  const key = `${day}:${Math.floor(now / 60000)}`;
  if (memo?.key === key) return memo.list;
  const list = PEAKS.map((_, i) => rosterPilot(i, day, now));
  memo = { key, list };
  return list;
}

export function rosterRival(
  rp: number,
  seed: number,
  recent: ReadonlySet<string>,
  day: string,
  now: number,
): RosterPilot {
  const near = roster(day, now)
    .filter((p) => !recent.has(p.user_id))
    .sort((a, b) => Math.abs(a.rp - rp) - Math.abs(b.rp - rp))
    .slice(0, 6);
  return near[Math.floor(unit(`v:${seed}`) * near.length)]!;
}
