export const ROYALE_MAX = 5;
export const ROYALE_MIN = 2;
export const ROYALE_LIVES = 3;
export const ROYALE_REVEAL_MS = 3500;
export const ROYALE_GRACE_MS = 1500;

export function royaleLimit(round: number): number {
  return round < 10 ? 20000 : round < 20 ? 15000 : 10000;
}

export function royaleCapMs(total: number): number {
  let ms = 60000;
  for (let k = 0; k < total; k++) ms += royaleLimit(k) + ROYALE_GRACE_MS + ROYALE_REVEAL_MS;
  return ms;
}

export interface RoyaleAnswer {
  c: 0 | 1;
  at: number;
  ch: number;
}

export interface RoyaleState {
  ans?: Record<string, RoyaleAnswer>;
  quit?: number | null;
}

export function newRoyaleState(): RoyaleState {
  return { ans: {}, quit: null };
}

export interface RoyaleSeatState {
  lives: number;
  ok: number;
  ms: number;
  alive: boolean;
  out: number | null;
  quit: boolean;
  answered: boolean;
  lost: boolean;
  place: number;
}

export interface RoyaleTimeline {
  phase: "prestart" | "question" | "reveal" | "over";
  round: number;
  roundStart: number;
  limit: number;
  nextAt: number;
  revealRound: number | null;
  seats: RoyaleSeatState[];
  endedAt: number | null;
}

export function royaleTimeline(
  states: readonly RoyaleState[],
  startsAt: number,
  now: number,
  total: number,
): RoyaleTimeline {
  const n = states.length;
  const seats: RoyaleSeatState[] = states.map(() => ({
    lives: ROYALE_LIVES,
    ok: 0,
    ms: 0,
    alive: true,
    out: null,
    quit: false,
    answered: false,
    lost: false,
    place: 0,
  }));
  const ansOf = (i: number, k: number): RoyaleAnswer | undefined => states[i]?.ans?.[String(k)];
  const quitAt = (i: number): number | null => {
    const q = states[i]?.quit;
    return typeof q === "number" ? q : null;
  };
  const out: RoyaleTimeline = {
    phase: "prestart",
    round: 0,
    roundStart: startsAt,
    limit: royaleLimit(0),
    nextAt: startsAt,
    revealRound: null,
    seats,
    endedAt: null,
  };
  let start = startsAt;
  let last = -1;
  let lastEnd: number | null = null;
  let over = false;
  for (let k = 0; k <= total; k++) {
    for (let i = 0; i < n; i++) {
      const s = seats[i]!;
      const q = quitAt(i);
      if (s.lives > 0 && q !== null && q <= start) {
        s.lives = 0;
        s.out = k;
        s.quit = true;
      }
    }
    const alive = seats.map((s, i) => (s.lives > 0 ? i : -1)).filter((i) => i >= 0);
    if (k >= total || alive.length === 0 || (n > 1 && alive.length <= 1)) {
      over = true;
      break;
    }
    const limit = royaleLimit(k);
    const hard = start + limit + ROYALE_GRACE_MS;
    out.round = k;
    out.roundStart = start;
    out.limit = limit;
    if (now < start) {
      out.phase = k === 0 ? "prestart" : "reveal";
      out.nextAt = start;
      out.revealRound = k === 0 ? null : k - 1;
      break;
    }
    const cut = Math.min(now, hard);
    const leavers = alive.filter((i) => !ansOf(i, k) && quitAt(i) !== null && quitAt(i)! <= cut);
    if (n > 1 && leavers.length > 0 && alive.length - leavers.length <= 1) {
      let end = start;
      for (const i of leavers) {
        const s = seats[i]!;
        s.lives = 0;
        s.out = k;
        s.quit = true;
        end = Math.max(end, quitAt(i)!);
      }
      lastEnd = end;
      over = true;
      break;
    }
    const waiting = alive.filter((i) => !ansOf(i, k) && (quitAt(i) === null || quitAt(i)! > now));
    if (waiting.length > 0 && now < hard) {
      out.phase = "question";
      for (const i of alive) seats[i]!.answered = !!ansOf(i, k);
      break;
    }
    let end = start + 1000;
    if (waiting.length > 0) end = hard;
    else {
      for (const i of alive) {
        const a = ansOf(i, k);
        const t = a ? a.at : (quitAt(i) ?? start);
        if (t > end) end = t;
      }
      if (end > hard) end = hard;
    }
    for (const s of seats) s.lost = false;
    for (const i of alive) {
      const s = seats[i]!;
      const a = ansOf(i, k);
      if (a && a.c === 1) {
        s.ok += 1;
        s.ms += Math.max(0, Math.min(limit, a.at - start));
        continue;
      }
      s.lost = true;
      s.ms += a ? Math.max(0, Math.min(limit, a.at - start)) : limit;
      const q = quitAt(i);
      if (!a && q !== null && q <= end) {
        s.lives = 0;
        s.quit = true;
      } else {
        s.lives -= 1;
      }
      if (s.lives <= 0) {
        s.lives = 0;
        s.out = k;
      }
    }
    last = k;
    lastEnd = end;
    start = end + ROYALE_REVEAL_MS;
  }
  if (over) {
    out.phase = "over";
    out.round = Math.max(0, last);
    out.revealRound = last >= 0 ? last : null;
    out.endedAt = lastEnd ?? startsAt;
    out.nextAt = out.endedAt;
  }
  for (const s of seats) s.alive = s.lives > 0;
  const order = seats
    .map((s, i) => ({ s, i }))
    .sort(
      (a, b) =>
        Number(b.s.alive) - Number(a.s.alive) ||
        (b.s.out ?? total + 1) - (a.s.out ?? total + 1) ||
        Number(a.s.quit) - Number(b.s.quit) ||
        b.s.lives - a.s.lives ||
        b.s.ok - a.s.ok ||
        a.s.ms - b.s.ms ||
        a.i - b.i,
    );
  order.forEach((o, idx) => {
    o.s.place = idx + 1;
  });
  return out;
}
