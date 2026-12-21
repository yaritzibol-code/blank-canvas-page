import { MP_RR_PER_DIVISION, MP_DIVISIONS, MP_RUBI_RP } from "./shared";

export interface MpRatingState {
  mmr: number;
  rp: number;
}

export interface MpRatingChange {
  mmr: number;
  rp: number;
  dMmr: number;
  dRr: number;
}

const K = 48;
const SCALE = 400;
const NOVICE_RP = MP_RR_PER_DIVISION * MP_DIVISIONS;
const PROMO_RR = 10;
const DEMOTE_RR = 25;

function floorOf(rp: number): number {
  return rp >= MP_RUBI_RP ? MP_RUBI_RP : Math.floor(rp / MP_RR_PER_DIVISION) * MP_RR_PER_DIVISION;
}

function guard(before: number, after: number): number {
  const floor = floorOf(before);
  if (after < floor) {
    if (before > floor) return floor;
    return Math.max(0, Math.min(after, floor - DEMOTE_RR));
  }
  const next = floorOf(after);
  if (next > floor) return Math.max(after, next + PROMO_RR);
  return after;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function expectedScore(mmr: number, oppMmr: number): number {
  return 1 / (1 + Math.pow(10, (oppMmr - mmr) / SCALE));
}

function lossFactor(mmr: number): number {
  return clamp(0.3 + (0.7 * mmr) / 600, 0.3, 1);
}

export function applyResult(
  me: MpRatingState,
  oppMmr: number,
  outcome: 1 | 0 | 0.5,
  margin = 0,
): MpRatingChange {
  const e = expectedScore(me.mmr, oppMmr);
  let dMmr: number;
  if (outcome === 1) dMmr = K * (1 - e);
  else if (outcome === 0) dMmr = -K * e * lossFactor(me.mmr);
  else dMmr = K * (0.5 - e) * (e > 0.5 ? lossFactor(me.mmr) : 1) + 2;
  dMmr = Math.round(dMmr);
  const mmr = Math.max(0, me.mmr + dMmr);
  const oppAdj = (0.5 - e) * 24;
  const conv = clamp((mmr - me.rp) / 20, -8, 12);
  const m = clamp(margin, 0, 1);
  let dRr: number;
  if (outcome === 1) {
    dRr = clamp(Math.round(20 + oppAdj + conv + 4 * m), 10, 40);
  } else if (outcome === 0) {
    const raw = clamp(Math.round(18 - oppAdj - conv + 2 * m), 6, 32);
    dRr = -(me.rp < NOVICE_RP ? Math.max(3, Math.round(raw / 2)) : raw);
  } else {
    dRr = clamp(Math.round(oppAdj / 2 + conv / 2 + 2), -6, 8);
  }
  const rp = guard(me.rp, Math.max(0, me.rp + dRr));
  return { mmr, rp, dMmr: mmr - me.mmr, dRr: rp - me.rp };
}
