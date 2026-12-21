import {
  MP_GRACE_MS,
  MP_INVENTORY,
  MP_LADDER_TOP,
  MP_POWER_LADDER,
  MP_POWERS,
  MP_QUESTION_MS,
  MP_RUSH_MS,
  type MpDuelView,
  type MpPowerId,
} from "./shared";

export interface DuelPlayer {
  idx: number;
  qs: number;
  lim: number;
  fx: MpPowerId | null;
  ok: number;
  bad: number;
  streak: number;
  best: number;
  ladder: number;
  inv: MpPowerId[];
  shield: boolean;
  queue: { id: MpPowerId; left: number }[];
  vis: { id: MpPowerId; until: number }[];
  ms: number;
  log: string;
  done: number | null;
  quit: boolean;
  seen: number;
  rush?: boolean;
  ko?: boolean;
}

export function newDuelPlayer(startAt: number): DuelPlayer {
  return {
    idx: 0,
    qs: startAt,
    lim: MP_QUESTION_MS,
    fx: null,
    ok: 0,
    bad: 0,
    streak: 0,
    best: 0,
    ladder: 0,
    inv: [],
    shield: false,
    queue: [],
    vis: [],
    ms: 0,
    log: "",
    done: null,
    quit: false,
    seen: 0,
  };
}

export function advance(p: DuelPlayer, at: number, total: number): void {
  p.idx += 1;
  if (p.idx >= total) {
    p.done = at;
    p.fx = null;
    return;
  }
  p.qs = at;
  const base = p.rush ? MP_RUSH_MS : MP_QUESTION_MS;
  const head = p.queue[0];
  if (head) {
    p.lim = Math.min(MP_POWERS[head.id].limitMs || base, base);
    p.fx = head.id;
    head.left -= 1;
    if (head.left <= 0) p.queue.shift();
  } else {
    p.lim = base;
    p.fx = null;
  }
}

export function rush(p: DuelPlayer, now: number): boolean {
  if (p.rush || p.done !== null || p.quit) return false;
  p.rush = true;
  p.lim = Math.min(p.lim, Math.max(0, now - p.qs) + MP_RUSH_MS);
  return true;
}

function miss(p: DuelPlayer, at: number, total: number, mark: string): void {
  p.bad += 1;
  p.streak = 0;
  p.ladder = 0;
  p.ms += p.lim;
  p.log += mark;
  advance(p, at, total);
}

function grant(p: DuelPlayer): MpPowerId | null {
  const earned = MP_POWER_LADDER.find((id) => MP_POWERS[id].streak === p.ladder) ?? null;
  if (p.ladder >= MP_LADDER_TOP) p.ladder = 0;
  if (!earned) return null;
  p.inv.push(earned);
  while (p.inv.length > MP_INVENTORY) p.inv.shift();
  return earned;
}

export function hit(p: DuelPlayer, at: number, total: number): MpPowerId | null {
  p.ok += 1;
  p.streak += 1;
  p.ladder += 1;
  if (p.streak > p.best) p.best = p.streak;
  p.ms += Math.max(0, Math.min(at - p.qs, p.lim));
  p.log += "1";
  const earned = grant(p);
  advance(p, at, total);
  return earned;
}

export function fail(p: DuelPlayer, at: number, total: number): void {
  p.bad += 1;
  p.streak = 0;
  p.ladder = 0;
  p.ms += Math.max(0, Math.min(at - p.qs, p.lim));
  p.log += "0";
  advance(p, at, total);
}

export function timeout(p: DuelPlayer, total: number): void {
  miss(p, p.qs + p.lim, total, "t");
}

export function settle(p: DuelPlayer, now: number, total: number): void {
  let guard = total + 2;
  while (p.done === null && !p.quit && guard-- > 0 && now > p.qs + p.lim + MP_GRACE_MS) {
    timeout(p, total);
  }
  p.vis = p.vis.filter((v) => v.until > now);
}

export interface AnswerOutcome {
  accepted: boolean;
  earned: MpPowerId | null;
}

export function answer(
  p: DuelPlayer,
  idx: number,
  correct: boolean | null,
  now: number,
  total: number,
): AnswerOutcome {
  settle(p, now, total);
  if (p.done !== null || p.quit || idx !== p.idx || now < p.qs) {
    return { accepted: false, earned: null };
  }
  if (correct === null) {
    miss(p, now, total, "t");
    return { accepted: true, earned: null };
  }
  if (correct) return { accepted: true, earned: hit(p, now, total) };
  fail(p, now, total);
  return { accepted: true, earned: null };
}

export function spend(p: DuelPlayer, id: MpPowerId): boolean {
  const at = p.inv.indexOf(id);
  if (at < 0 || p.done !== null || p.quit) return false;
  p.inv.splice(at, 1);
  if (id === "escudo") p.shield = true;
  return true;
}

export function receive(
  p: DuelPlayer,
  id: MpPowerId,
  now: number,
  total: number,
): "hit" | "blocked" {
  if (p.shield) {
    p.shield = false;
    return "blocked";
  }
  if (p.done !== null || p.quit) return "hit";
  const def = MP_POWERS[id];
  if (def.type === "visual") {
    p.vis = p.vis.filter((v) => v.id !== id);
    p.vis.push({ id, until: now + def.durationMs });
  } else if (def.type === "timer") {
    p.queue.push({ id, left: def.questions });
  } else if (def.type === "strike") {
    miss(p, Math.max(now, p.qs), total, "x");
  } else if (def.type === "down") {
    p.ko = true;
    p.done = now;
    p.fx = null;
    p.queue = [];
  }
  return "hit";
}

export function duelView(p: DuelPlayer, now: number): MpDuelView {
  return {
    idx: p.idx,
    qStart: p.qs,
    limit: p.lim,
    fx: p.fx,
    ok: p.ok,
    bad: p.bad,
    streak: p.streak,
    ladder: p.ladder,
    inv: [...p.inv],
    shield: p.shield,
    vis: p.vis.filter((v) => v.until > now).map((v) => ({ ...v })),
    pending: p.queue.map((q) => q.id),
    done: p.done !== null || p.quit,
    rush: p.rush === true && p.done === null,
    ko: p.ko === true,
    log: p.log,
  };
}

export interface DuelDecision {
  winner: 0 | 1 | 2;
  reason: "score" | "time" | "forfeit";
  margin: number;
}

export function decideDuel(a: DuelPlayer, b: DuelPlayer, total: number): DuelDecision {
  if (a.quit !== b.quit) return { winner: a.quit ? 2 : 1, reason: "forfeit", margin: 0 };
  if (a.quit && b.quit) return { winner: 0, reason: "forfeit", margin: 0 };
  const margin = total > 0 ? Math.abs(a.ok - b.ok) / total : 0;
  if (a.ok !== b.ok) return { winner: a.ok > b.ok ? 1 : 2, reason: "score", margin };
  if (a.ms !== b.ms) return { winner: a.ms < b.ms ? 1 : 2, reason: "time", margin: 0 };
  return { winner: 0, reason: "score", margin: 0 };
}

export function clinched(a: DuelPlayer, b: DuelPlayer, total: number): boolean {
  const aOver = a.done !== null;
  const bOver = b.done !== null;
  if (aOver === bOver) return false;
  const fin = aOver ? a : b;
  const run = aOver ? b : a;
  return run.ok > fin.ok || run.ok + Math.max(0, total - run.idx) < fin.ok;
}

export function cloneDuel(p: DuelPlayer): DuelPlayer {
  return {
    ...p,
    inv: [...p.inv],
    queue: p.queue.map((q) => ({ ...q })),
    vis: p.vis.map((v) => ({ ...v })),
  };
}
