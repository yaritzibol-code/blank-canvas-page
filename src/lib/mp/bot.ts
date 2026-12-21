import { generarCallsign } from "@/lib/fp/callsign";
import { fail, hit, settle, spend, timeout, type DuelPlayer } from "./duel";
import type { MpPowerId } from "./shared";

export interface BotBrain {
  r: number;
  acc: number;
  pace: number;
  base?: number;
  k?: number;
  until?: number;
  total?: number;
  next: number;
  fire: { id: MpPowerId; at: number }[];
}

function draw(b: { r: number }): number {
  b.r = (b.r + 0x6d2b79f5) | 0;
  let t = b.r;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function normal(b: { r: number }): number {
  const u = Math.max(1e-9, draw(b));
  const v = draw(b);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function botSkill(mmr: number): { acc: number; pace: number } {
  const m = Math.max(0, mmr);
  return {
    acc: clamp(0.42 + 0.5 * (1 - Math.exp(-m / 650)), 0.42, 0.93),
    pace: clamp(17000 - 6.5 * m, 7500, 17000),
  };
}

function think(bot: DuelPlayer, brain: BotBrain): number {
  if (brain.until && brain.total) {
    const left = Math.max(1, brain.total - bot.idx);
    const per = Math.max(150, (brain.until - bot.qs) / left);
    return Math.max(120, Math.min(bot.lim - 300, per * (0.75 + draw(brain) * 0.5)));
  }
  if (bot.lim <= 6000) {
    if (draw(brain) < 0.22) return bot.lim + 1000;
    return 1900 + draw(brain) * (bot.lim - 2300);
  }
  if (bot.lim <= 9000) {
    if (draw(brain) < 0.1) return bot.lim + 1000;
    return 2300 + draw(brain) * (bot.lim - 3000);
  }
  if (draw(brain) < 0.025) return bot.lim + 1000;
  let base = brain.pace * Math.exp(normal(brain) * 0.45);
  if (bot.vis.some((v) => v.until > bot.qs)) base *= 1.25;
  if (bot.vis.some((v) => v.id === "tormenta" && v.until > bot.qs)) base *= 1.15;
  return clamp(base, 2400, bot.lim - 600);
}

function chance(bot: DuelPlayer, brain: BotBrain): number {
  let p = brain.acc;
  if (bot.fx === "falla") p *= 0.62;
  else if (bot.fx === "descompresion") p *= 0.78;
  else if (bot.fx === "combustible") p *= 0.9;
  if (bot.vis.some((v) => v.id === "tormenta" && v.until > bot.qs)) p *= 0.82;
  else if (bot.vis.some((v) => v.until > bot.qs)) p *= 0.9;
  return p;
}

export function newBotBrain(seed: number, mmr: number, bot: DuelPlayer): BotBrain {
  const skill = botSkill(mmr);
  const brain: BotBrain = {
    r: seed | 0,
    acc: skill.acc,
    pace: skill.pace,
    base: skill.pace,
    next: 0,
    fire: [],
  };
  brain.k = 0.8 + draw(brain) * 0.34;
  brain.next = bot.qs + think(bot, brain);
  return brain;
}

export function botReplan(bot: DuelPlayer, brain: BotBrain, fresh: boolean): void {
  if (bot.done !== null || bot.quit) return;
  if (fresh) brain.next = bot.qs + think(bot, brain);
  else brain.next = Math.min(brain.next, bot.qs + bot.lim - 500 - draw(brain) * 1500);
}

export function botSprint(bot: DuelPlayer, brain: BotBrain, now: number, total: number): boolean {
  if (brain.until || bot.done !== null || bot.quit) return false;
  brain.until = now + 7000 + draw(brain) * 15000;
  brain.total = total;
  brain.next = Math.min(brain.next, Math.max(now, bot.qs) + think(bot, brain));
  return true;
}

export function botPace(brain: BotBrain, rival: DuelPlayer): void {
  const played = rival.ok + rival.bad;
  if (played < 3 || brain.until) return;
  const base = brain.base ?? brain.pace;
  const target = (rival.ms / played) * (brain.k ?? 1.05);
  brain.pace = clamp((0.12 * base + 0.88 * target) / 1.1, 3600, 17000);
}

export interface BotTurn {
  fired: MpPowerId[];
  shielded: boolean;
}

export function botAdvance(bot: DuelPlayer, brain: BotBrain, now: number, total: number): BotTurn {
  let guard = total + 4;
  while (bot.done === null && !bot.quit && guard-- > 0) {
    const deadline = bot.qs + bot.lim;
    if (brain.next > deadline) {
      if (deadline > now) break;
      timeout(bot, total);
      if (bot.done === null) brain.next = bot.qs + think(bot, brain);
      continue;
    }
    if (brain.next > now) break;
    const at = brain.next;
    if (draw(brain) < chance(bot, brain)) {
      const earned = hit(bot, at, total);
      if (earned) {
        const wait = earned === "escudo" ? 800 + draw(brain) * 2200 : 1500 + draw(brain) * 5500;
        brain.fire.push({ id: earned, at: at + wait });
      }
    } else {
      fail(bot, at, total);
    }
    if (bot.done === null) brain.next = bot.qs + think(bot, brain);
  }
  settle(bot, now, total);
  const turn: BotTurn = { fired: [], shielded: false };
  const due = brain.fire.filter((f) => f.at <= now);
  brain.fire = brain.fire.filter((f) => f.at > now && bot.inv.includes(f.id));
  for (const f of due) {
    if (!bot.inv.includes(f.id)) continue;
    if (!spend(bot, f.id)) continue;
    if (f.id === "escudo") turn.shielded = true;
    else turn.fired.push(f.id);
  }
  return turn;
}

export interface BotScorePlan {
  score: number;
  sec: number;
  finishAt: number;
}

export function botScorePlan(
  seed: number,
  mmr: number,
  startAt: number,
  estSec: number,
): BotScorePlan {
  const b = { r: seed | 0 };
  const mean = 36 + 52 * (1 - Math.exp(-Math.max(0, mmr) / 750));
  const score = Math.round(clamp(mean + normal(b) * 8, 8, 99));
  const sec = Math.round(estSec * (0.9 + draw(b) * 0.24));
  return { score, sec, finishAt: startAt + (sec + 5 + draw(b) * 4) * 1000 };
}

export interface BotProfile {
  callsign: string;
  mmr: number;
  rp: number;
}

export function botProfile(
  seed: number,
  playerMmr: number,
  playerRp: number,
  salt = 0,
): BotProfile {
  const b = { r: (seed ^ 0x9e3779b9) | 0 };
  const mmr = Math.max(0, Math.round(playerMmr + normal(b) * 45));
  const rp = Math.max(0, Math.round(playerRp + (draw(b) - 0.5) * 140));
  return { callsign: generarCallsign(`rival:${seed}`, salt), mmr, rp };
}
