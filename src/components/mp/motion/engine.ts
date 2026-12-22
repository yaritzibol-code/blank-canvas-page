export interface Frame {
  c: CanvasRenderingContext2D;
  w: number;
  h: number;
  t: number;
  dt: number;
  q: number;
}

export interface Hit {
  name: string;
  x: number;
  y: number;
  tx?: number;
  ty?: number;
  color?: string;
  power?: number;
}

export interface Scene<P> {
  draw(f: Frame, p: P): void;
  hit?(h: Hit, f: { w: number; h: number; t: number; q: number }): void;
}

export type SceneMaker<P> = () => Scene<P>;

export const TAU = Math.PI * 2;
export const rand = (a = 1, b?: number) =>
  b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const seg = (t: number, from: number, len: number) => clamp((t - from) / len);
export const outExpo = (k: number) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k));
export const outCubic = (k: number) => 1 - Math.pow(1 - k, 3);
export const inCubic = (k: number) => k * k * k;
export const inOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const glows = new Map<string, HTMLCanvasElement>();

export function glow(color: string): HTMLCanvasElement {
  const have = glows.get(color);
  if (have) return have;
  const s = document.createElement("canvas");
  s.width = s.height = 64;
  const c = s.getContext("2d")!;
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.16, rgba(color, 0.95));
  g.addColorStop(0.45, rgba(color, 0.28));
  g.addColorStop(1, rgba(color, 0));
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  glows.set(color, s);
  return s;
}

const puffs = new Map<string, HTMLCanvasElement>();

export function puff(color: string): HTMLCanvasElement {
  const have = puffs.get(color);
  if (have) return have;
  const s = document.createElement("canvas");
  s.width = s.height = 160;
  const c = s.getContext("2d")!;
  let seed = 7;
  const r = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 46; i++) {
    const a = r() * TAU;
    const d = Math.pow(r(), 0.7) * 42;
    const x = 80 + Math.cos(a) * d;
    const y = 80 + Math.sin(a) * d;
    const rad = 14 + r() * 24;
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, rgba(color, 0.13));
    g.addColorStop(1, rgba(color, 0));
    c.fillStyle = g;
    c.fillRect(0, 0, 160, 160);
  }
  puffs.set(color, s);
  return s;
}

export function dot(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  a = 1,
) {
  if (a <= 0 || r <= 0) return;
  c.globalAlpha = Math.min(1, a);
  c.drawImage(glow(color), x - r, y - r, r * 2, r * 2);
}

let jet: Path2D | null = null;

export function plane(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  fill: string,
  alpha = 1,
) {
  jet ??= new Path2D(
    "M50 0 C46 -4.5 38 -5 30 -5 L13 -5 L-10 -40 L-19 -40 L-7 -5 L-32 -4 L-43 -17 L-50 -17 L-45 0 L-50 17 L-43 17 L-32 4 L-7 5 L-19 40 L-10 40 L13 5 L30 5 C38 5 46 4.5 50 0 Z",
  );
  c.save();
  c.globalAlpha = alpha;
  c.translate(x, y);
  c.rotate(angle);
  c.scale(size / 100, size / 100);
  c.fillStyle = fill;
  c.fill(jet);
  c.restore();
}

export interface Bit {
  k: "glow" | "streak" | "shard" | "smoke" | "ribbon" | "seek";
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  max: number;
  color: string;
  drag: number;
  g: number;
  rot: number;
  vr: number;
  a: number;
  tx: number;
  ty: number;
  sx: number;
  sy: number;
}

export class Swarm {
  bits: Bit[] = [];
  constructor(private cap = 420) {}
  add(b: Partial<Bit> & { x: number; y: number }) {
    if (this.bits.length >= this.cap) this.bits.shift();
    this.bits.push({
      k: "glow",
      vx: 0,
      vy: 0,
      r: 4,
      life: 0,
      max: 1,
      color: "#ebd6a2",
      drag: 0,
      g: 0,
      rot: 0,
      vr: 0,
      a: 1,
      tx: 0,
      ty: 0,
      sx: b.x,
      sy: b.y,
      ...b,
    });
  }
  draw(c: CanvasRenderingContext2D, dt: number) {
    const keep: Bit[] = [];
    for (const b of this.bits) {
      b.life += dt;
      if (b.life >= b.max) continue;
      keep.push(b);
      if (b.life < 0) continue;
      const k = b.life / b.max;
      if (b.k === "seek") {
        const e = inOut(k);
        const nx = lerp(b.sx + b.vx * outCubic(k), b.tx, e);
        const ny = lerp(b.sy + b.vy * outCubic(k), b.ty, e);
        c.globalCompositeOperation = "lighter";
        c.globalAlpha = b.a * (1 - k * 0.3);
        c.strokeStyle = b.color;
        c.lineWidth = b.r * 0.5;
        c.beginPath();
        c.moveTo(b.x, b.y);
        c.lineTo(nx, ny);
        c.stroke();
        dot(c, nx, ny, b.r * 2.4, b.color, b.a);
        b.x = nx;
        b.y = ny;
        continue;
      }
      const f = Math.exp(-b.drag * dt);
      b.vx *= f;
      b.vy = b.vy * f + b.g * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.vr * dt;
      const fade = Math.min(1, k * 8) * (1 - k * k);
      if (b.k === "glow") {
        c.globalCompositeOperation = "lighter";
        dot(c, b.x, b.y, b.r * (1 - k * 0.5), b.color, b.a * fade);
      } else if (b.k === "streak") {
        c.globalCompositeOperation = "lighter";
        c.globalAlpha = b.a * fade;
        c.strokeStyle = b.color;
        c.lineWidth = b.r * (1 - k * 0.7);
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(b.x, b.y);
        c.lineTo(b.x - b.vx * 0.045, b.y - b.vy * 0.045);
        c.stroke();
      } else if (b.k === "smoke") {
        c.globalCompositeOperation = "source-over";
        c.globalAlpha = b.a * Math.sin(Math.PI * Math.min(1, k * 1.02));
        const s = b.r * (0.6 + outCubic(k) * 1.1);
        c.save();
        c.translate(b.x, b.y);
        c.rotate(b.rot);
        c.drawImage(puff(b.color), -s, -s, s * 2, s * 2);
        c.restore();
      } else {
        c.globalCompositeOperation = "source-over";
        c.globalAlpha = b.a * Math.min(1, (1 - k) * 3);
        c.save();
        c.translate(b.x, b.y);
        c.rotate(b.rot);
        c.scale(1, Math.cos(b.life * (b.k === "ribbon" ? 9 : 5) + b.rot));
        c.fillStyle = b.color;
        c.beginPath();
        if (b.k === "ribbon") {
          c.rect(-b.r, -b.r * 0.32, b.r * 2, b.r * 0.64);
        } else {
          c.moveTo(-b.r, -b.r * 0.5);
          c.lineTo(b.r, -b.r * 0.2);
          c.lineTo(-b.r * 0.2, b.r * 0.7);
          c.closePath();
        }
        c.fill();
        c.restore();
      }
    }
    this.bits = keep;
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
  }
}

export function boltPath(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rough = 0.22,
  depth = 6,
): [number, number][] {
  let pts: [number, number][] = [
    [x0, y0],
    [x1, y1],
  ];
  let amp = Math.hypot(x1 - x0, y1 - y0) * rough;
  for (let d = 0; d < depth; d++) {
    const next: [number, number][] = [pts[0]!];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1]!;
      const [bx, by] = pts[i]!;
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const o = rand(-0.5, 0.5) * amp;
      next.push([(ax + bx) / 2 - ((by - ay) / len) * o, (ay + by) / 2 + ((bx - ax) / len) * o]);
      next.push([bx, by]);
    }
    pts = next;
    amp *= 0.52;
  }
  return pts;
}

export function strokePath(
  c: CanvasRenderingContext2D,
  pts: [number, number][],
  width: number,
  color: string,
  alpha: number,
  upto = 1,
) {
  const n = Math.max(2, Math.ceil(pts.length * upto));
  c.globalAlpha = Math.max(0, Math.min(1, alpha));
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineJoin = "round";
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < n && i < pts.length; i++) c.lineTo(pts[i]![0], pts[i]![1]);
  c.stroke();
}
