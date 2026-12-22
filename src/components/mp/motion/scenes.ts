import type { MpPowerId } from "@/lib/mp/shared";
import {
  Swarm,
  TAU,
  boltPath,
  clamp,
  dot,
  inCubic,
  inOut,
  lerp,
  outCubic,
  outExpo,
  plane,
  puff,
  rand,
  rgba,
  seg,
  strokePath,
  type Frame,
  type Scene,
} from "./engine";
import { landPoints } from "./land";

const GOLD = "#c7a052";
const GOLD2 = "#ebd6a2";
const RIVAL = "#ff5d7e";
const STEEL = "#7fb0ea";

type V3 = [number, number, number];

const at = (lat: number, lon: number): V3 => {
  const a = (lat * Math.PI) / 180;
  const b = (lon * Math.PI) / 180;
  return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
};

const HOME = at(40.6, -73.8);
const PORTS: V3[] = [
  [25.8, -80.3],
  [33.9, -118.4],
  [41.9, -87.9],
  [19.4, -99.1],
  [20.5, -103.3],
  [25.8, -100.1],
  [21, -86.9],
  [4.7, -74.1],
  [-12, -77.1],
  [9.1, -79.4],
  [18.4, -66],
  [45.5, -73.7],
  [-23.4, -46.5],
  [-34.8, -58.5],
  [-33.4, -70.8],
  [51.5, -0.5],
  [40.5, -3.6],
  [49, 2.5],
  [50, 8.6],
  [38.8, -9.1],
  [14.7, -17.5],
  [64, -22.6],
].map(([a, b]) => at(a!, b!));

export interface SearchParams {
  step: number;
}

interface Route {
  to: V3;
  born: number;
  life: number;
  lift: number;
}

export function searchScene(): Scene<SearchParams> {
  const routes: Route[] = [];
  let next = 0.4;
  let reach = 0.18;
  let last = -1;
  const pings: { p: V3; t: number }[] = [];
  return {
    draw({ c, w, h, t, dt, q }, { step }) {
      const small = w < 700;
      const R = small ? w * 0.86 : Math.min(h * 0.6, w * 0.44);
      const cx = w / 2;
      const cy = small ? h * 0.44 : h * 0.47;
      const intro = outExpo(seg(t, 0, 1.4));
      const yaw = 1.05 + Math.sin(t * 0.1) * 0.32 + (1 - intro) * 1.5;
      const tilt = 0.42 + Math.sin(t * 0.07) * 0.06;
      const cyaw = Math.cos(yaw);
      const syaw = Math.sin(yaw);
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      const spin = (x: number, y: number, z: number): V3 => {
        const x1 = x * cyaw + z * syaw;
        const z1 = -x * syaw + z * cyaw;
        return [x1, y * ct - z1 * st, y * st + z1 * ct];
      };
      const rr = R * (0.86 + 0.14 * intro);
      const halo = c.createRadialGradient(cx, cy, rr * 0.82, cx, cy, rr * 1.22);
      halo.addColorStop(0, "rgba(63,124,200,0)");
      halo.addColorStop(0.45, `rgba(84,146,222,${0.2 * intro})`);
      halo.addColorStop(1, "rgba(63,124,200,0)");
      c.fillStyle = halo;
      c.fillRect(0, 0, w, h);
      const body = c.createRadialGradient(cx - rr * 0.3, cy - rr * 0.4, rr * 0.1, cx, cy, rr);
      body.addColorStop(0, "rgba(22,61,112,0.5)");
      body.addColorStop(0.75, "rgba(6,20,44,0.62)");
      body.addColorStop(1, "rgba(12,38,76,0.7)");
      c.fillStyle = body;
      c.beginPath();
      c.arc(cx, cy, rr, 0, TAU);
      c.fill();
      c.strokeStyle = `rgba(150,196,248,${0.4 * intro})`;
      c.lineWidth = 1;
      c.stroke();

      const target = [0.42, 0.95, 1.75][step] ?? 1.75;
      reach += (target - reach) * Math.min(1, dt * 1.4);
      const land = landPoints();
      const stride = q < 0.75 ? 6 : 3;
      const wave = (t * 0.55) % 1;
      const front = wave * reach;
      const size = small ? 1.5 : 2.3;
      for (let i = 0; i < land.length; i += stride) {
        const x = land[i]!;
        const y = land[i + 1]!;
        const z = land[i + 2]!;
        const [px, py, pz] = spin(x, y, z);
        if (pz < 0.02) continue;
        const d = Math.acos(clamp(x * HOME[0] + y * HOME[1] + z * HOME[2], -1, 1));
        const near = Math.max(0, 1 - Math.abs(d - front) / 0.09) * (1 - wave * 0.55);
        const inside = d < reach ? 1 : 0;
        c.globalAlpha = Math.min(1, (0.34 + pz * 0.5 + inside * 0.2 + near * 0.8) * intro);
        c.fillStyle = near > 0.15 ? GOLD2 : inside ? "#c4e0ff" : "#79a9e6";
        const s = size * (0.6 + pz * 0.55) * (1 + near * 0.7);
        c.fillRect(cx + px * rr - s / 2, cy - py * rr - s / 2, s, s);
      }

      const up: V3 = Math.abs(HOME[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
      const e1: V3 = [
        up[1] * HOME[2] - up[2] * HOME[1],
        up[2] * HOME[0] - up[0] * HOME[2],
        up[0] * HOME[1] - up[1] * HOME[0],
      ];
      const el = Math.hypot(...e1);
      const a1: V3 = [e1[0] / el, e1[1] / el, e1[2] / el];
      const a2: V3 = [
        HOME[1] * a1[2] - HOME[2] * a1[1],
        HOME[2] * a1[0] - HOME[0] * a1[2],
        HOME[0] * a1[1] - HOME[1] * a1[0],
      ];
      const ring = (rad: number, color: string, alpha: number, width: number, dash: number[]) => {
        c.globalAlpha = alpha * intro;
        c.strokeStyle = color;
        c.lineWidth = width;
        c.setLineDash(dash);
        c.beginPath();
        let pen = false;
        for (let i = 0; i <= 72; i++) {
          const a = (i / 72) * TAU;
          const cr = Math.cos(rad);
          const sr = Math.sin(rad);
          const p = spin(
            HOME[0] * cr + (a1[0] * Math.cos(a) + a2[0] * Math.sin(a)) * sr,
            HOME[1] * cr + (a1[1] * Math.cos(a) + a2[1] * Math.sin(a)) * sr,
            HOME[2] * cr + (a1[2] * Math.cos(a) + a2[2] * Math.sin(a)) * sr,
          );
          if (p[2] < 0) {
            pen = false;
            continue;
          }
          const X = cx + p[0] * rr;
          const Y = cy - p[1] * rr;
          if (pen) c.lineTo(X, Y);
          else c.moveTo(X, Y);
          pen = true;
        }
        c.stroke();
        c.setLineDash([]);
      };
      ring(reach, GOLD, 0.7, 1.2, [5, 6]);
      ring(front, GOLD2, 0.85 * (1 - wave), 2, []);

      if (step !== last) {
        last = step;
        next = t + 0.2;
      }
      if (t > next && routes.length < (q < 0.5 ? 4 : 7)) {
        const pool = PORTS.filter((p) => {
          const d = Math.acos(clamp(p[0] * HOME[0] + p[1] * HOME[1] + p[2] * HOME[2], -1, 1));
          return d < reach + 0.12;
        });
        const to = pool[Math.floor(rand(pool.length))];
        if (to) {
          const d = Math.acos(clamp(to[0] * HOME[0] + to[1] * HOME[1] + to[2] * HOME[2], -1, 1));
          routes.push({ to, born: t, life: 2.6 + d, lift: 0.08 + d * 0.22 });
        }
        next = t + rand(0.35, 0.8);
      }
      c.globalCompositeOperation = "lighter";
      for (let i = routes.length - 1; i >= 0; i--) {
        const r = routes[i]!;
        const age = (t - r.born) / r.life;
        if (age >= 1) {
          routes.splice(i, 1);
          continue;
        }
        const head = inOut(clamp(age / 0.62));
        const tail = inOut(clamp((age - 0.38) / 0.62));
        const om = Math.acos(
          clamp(r.to[0] * HOME[0] + r.to[1] * HOME[1] + r.to[2] * HOME[2], -1, 1),
        );
        const so = Math.sin(om) || 1;
        const point = (k: number): V3 => {
          const a = Math.sin((1 - k) * om) / so;
          const b = Math.sin(k * om) / so;
          const l = 1 + Math.sin(k * Math.PI) * r.lift;
          return spin(
            (HOME[0] * a + r.to[0] * b) * l,
            (HOME[1] * a + r.to[1] * b) * l,
            (HOME[2] * a + r.to[2] * b) * l,
          );
        };
        let prev: V3 | null = null;
        const N = 26;
        for (let j = 0; j <= N; j++) {
          const k = lerp(tail, head, j / N);
          const p = point(k);
          if (prev && p[2] > -0.05 && prev[2] > -0.05) {
            c.globalAlpha = (j / N) * 0.9;
            c.strokeStyle = GOLD2;
            c.lineWidth = 0.6 + (j / N) * 1.5;
            c.beginPath();
            c.moveTo(cx + prev[0] * rr, cy - prev[1] * rr);
            c.lineTo(cx + p[0] * rr, cy - p[1] * rr);
            c.stroke();
          }
          prev = p;
        }
        if (head < 1 && prev) {
          const b = point(Math.max(0, head - 0.02));
          const ang = Math.atan2(-(prev[1] - b[1]), prev[0] - b[0]);
          dot(c, cx + prev[0] * rr, cy - prev[1] * rr, 13, GOLD, 0.8);
          plane(c, cx + prev[0] * rr, cy - prev[1] * rr, small ? 12 : 17, ang, "#fff6dc", 1);
        } else if (age > 0.62 && age - dt / r.life <= 0.62) {
          pings.push({ p: r.to, t });
        }
      }
      for (let i = pings.length - 1; i >= 0; i--) {
        const g = pings[i]!;
        const k = (t - g.t) / 1.1;
        if (k >= 1) {
          pings.splice(i, 1);
          continue;
        }
        const p = spin(...g.p);
        if (p[2] < 0) continue;
        const X = cx + p[0] * rr;
        const Y = cy - p[1] * rr;
        dot(c, X, Y, 9, RIVAL, 1 - k);
        c.globalAlpha = (1 - k) * 0.9;
        c.strokeStyle = RIVAL;
        c.lineWidth = 1.4;
        c.strokeRect(
          X - 4 - outCubic(k) * 12,
          Y - 4 - outCubic(k) * 12,
          8 + outCubic(k) * 24,
          8 + outCubic(k) * 24,
        );
      }
      const hp = spin(...HOME);
      dot(c, cx + hp[0] * rr, cy - hp[1] * rr, 16 + Math.sin(t * 5) * 3, GOLD, intro);
      c.globalCompositeOperation = "source-over";
      c.globalAlpha = 1;
    },
  };
}

export interface VsParams {
  narrow: boolean;
  count: number | null;
}

export function vsScene(): Scene<VsParams> {
  const swarm = new Swarm(520);
  let boomed = false;
  let last: number | null = null;
  let pulse = -9;
  let arc: [number, number][][] = [];
  let arcAt = 0;
  const lines = Array.from({ length: 46 }, () => ({
    u: Math.random(),
    v: Math.random(),
    s: rand(0.7, 1.6),
    l: rand(0.08, 0.26),
  }));
  return {
    draw({ c, w, h, t, dt, q }, { narrow, count }) {
      const A = narrow ? { x: 0, y: h * 0.564 } : { x: w * 0.58, y: 0 };
      const B = narrow ? { x: w, y: h * 0.436 } : { x: w * 0.42, y: h };
      const L = Math.hypot(B.x - A.x, B.y - A.y);
      const nx = narrow ? 0 : 1;
      const ny = narrow ? 1 : 0;
      const HIT = 0.34;
      c.globalCompositeOperation = "lighter";
      const rush = t < HIT ? 5 : 1 + 2.4 * Math.exp(-(t - HIT) * 2.2);
      const show = Math.round(lines.length * q);
      for (let i = 0; i < show; i++) {
        const l = lines[i]!;
        const opp = i % 2 === 1;
        l.u += dt * l.s * 0.42 * rush;
        if (l.u > 1) {
          l.u = 0;
          l.v = Math.random();
        }
        const mx = A.x + (B.x - A.x) * l.v;
        const my = A.y + (B.y - A.y) * l.v;
        const span = narrow ? h * 0.55 : w * 0.62;
        const d0 = (1 - l.u) * span;
        const d1 = d0 + l.l * span * Math.min(2.2, 0.6 + rush * 0.4);
        const sg = opp ? 1 : -1;
        const g = c.createLinearGradient(
          mx + nx * d0 * sg,
          my + ny * d0 * sg,
          mx + nx * d1 * sg,
          my + ny * d1 * sg,
        );
        const col = opp ? "#ff7d98" : "#8fc0ff";
        g.addColorStop(0, rgba(col, 0.75));
        g.addColorStop(1, rgba(col, 0));
        c.globalAlpha = Math.min(1, l.u * 3) * Math.min(1, (1 - l.u) * 4) * 0.62;
        c.strokeStyle = g;
        c.lineWidth = 1 + l.s;
        c.beginPath();
        c.moveTo(mx + nx * d0 * sg, my + ny * d0 * sg);
        c.lineTo(mx + nx * d1 * sg, my + ny * d1 * sg);
        c.stroke();
      }
      if (!boomed && t >= HIT) {
        boomed = true;
        pulse = t;
        for (let i = 0; i < 200 * q; i++) {
          const v = Math.random();
          const sg = i % 2 ? 1 : -1;
          const p = rand(240, 1300);
          const spread = rand(-420, 420);
          swarm.add({
            k: i % 5 === 0 ? "shard" : "streak",
            x: A.x + (B.x - A.x) * v,
            y: A.y + (B.y - A.y) * v,
            vx: nx * sg * p + (narrow ? spread : 0),
            vy: ny * sg * p + (narrow ? 0 : spread),
            r: i % 5 === 0 ? rand(5, 13) : rand(1.2, 3.2),
            max: rand(0.5, 1.5),
            color: i % 3 === 0 ? GOLD2 : sg > 0 ? "#ff8aa2" : "#a8d0ff",
            drag: 2.4,
            vr: rand(-9, 9),
          });
        }
      }
      if (count !== last) {
        if (count !== null) {
          pulse = t;
          for (let i = 0; i < 60 * q; i++) {
            const a = rand(TAU);
            const p = rand(200, count === 0 ? 1500 : 800);
            swarm.add({
              k: "streak",
              x: w / 2,
              y: h / 2,
              vx: Math.cos(a) * p,
              vy: Math.sin(a) * p,
              r: rand(1.2, 3),
              max: rand(0.4, 0.9),
              color: GOLD2,
              drag: 2,
            });
          }
        }
        last = count;
      }
      if (t > HIT) {
        if (t > arcAt) {
          arcAt = t + rand(0.04, 0.1);
          arc = [0, 1].map(() => boltPath(A.x, A.y, B.x, B.y, 0.035, 6));
        }
        const e = 0.55 + 0.45 * Math.exp(-(t - HIT) * 2);
        for (const a of arc) {
          strokePath(c, a, 9, GOLD, 0.13 * e);
          strokePath(c, a, 1.5, "#fff3d0", 0.75 * e);
        }
        if (Math.random() < dt * 60 * q) {
          const v = Math.random();
          const sg = Math.random() < 0.5 ? 1 : -1;
          swarm.add({
            x: A.x + (B.x - A.x) * v,
            y: A.y + (B.y - A.y) * v,
            vx: nx * sg * rand(20, 130) + rand(-20, 20),
            vy: ny * sg * rand(20, 130) - rand(10, 60),
            r: rand(3, 8),
            max: rand(0.7, 1.8),
            color: sg > 0 ? "#ff8aa2" : GOLD2,
          });
        }
        const k = (t - pulse) / 0.75;
        if (k < 1) {
          const rad = outExpo(k) * L * 0.62;
          c.globalAlpha = (1 - k) * 0.7;
          c.strokeStyle = GOLD2;
          c.lineWidth = 18 * (1 - k) + 1;
          c.beginPath();
          c.arc(w / 2, h / 2, rad, 0, TAU);
          c.stroke();
        }
      }
      swarm.draw(c, dt);
    },
  };
}

export interface DuelParams {
  lead: number;
  streak: number;
  urgent: boolean;
  storm: boolean;
}

export function duelScene(): Scene<DuelParams> {
  const stars = Array.from({ length: 130 }, () => ({
    a: rand(TAU),
    z: Math.random(),
    s: rand(0.5, 1.4),
  }));
  let speed = 0.25;
  let bank = 0;
  let heat = 0;
  let red = 0;
  return {
    draw({ c, w, h, t, dt, q }, { lead, streak, urgent, storm }) {
      const goal = 0.16 + Math.min(1.1, streak * 0.07) + (urgent ? 0.35 : 0);
      speed += (goal - speed) * Math.min(1, dt * 2);
      heat +=
        ((streak >= 3 ? Math.min(1, 0.35 + streak * 0.05) : 0) - heat) * Math.min(1, dt * 2.5);
      red += ((urgent ? 1 : 0) - red) * Math.min(1, dt * 5);
      const want = clamp(-lead * 0.022, -0.16, 0.16) + Math.sin(t * 0.5) * 0.012;
      bank += (want - bank) * Math.min(1, dt * 1.6);
      const cx = w / 2;
      const cy = h * 0.42;
      const far = Math.hypot(w, h) * 0.62;
      c.save();
      c.translate(cx, cy);
      c.rotate(bank);
      const hz = c.createLinearGradient(-w * 0.7, 0, w * 0.7, 0);
      hz.addColorStop(0, "rgba(127,176,234,0)");
      hz.addColorStop(0.5, "rgba(170,206,248,0.42)");
      hz.addColorStop(1, "rgba(127,176,234,0)");
      c.strokeStyle = hz;
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(-w * 0.7, 0);
      c.lineTo(w * 0.7, 0);
      c.stroke();
      const slide = (t * speed * 0.6) % 1;
      for (let i = 0; i < 11; i++) {
        const k = (i + slide) / 11;
        const y = Math.pow(k, 2.4) * h * 0.72;
        c.globalAlpha = 0.05 + k * 0.17;
        c.strokeStyle = heat > 0.3 ? GOLD : "#4d83c6";
        c.beginPath();
        c.moveTo(-w, y);
        c.lineTo(w, y);
        c.stroke();
      }
      for (let i = -9; i <= 9; i++) {
        c.globalAlpha = 0.1;
        c.beginPath();
        c.moveTo(i * w * 0.018, 0);
        c.lineTo(i * w * 0.2, h * 0.72);
        c.stroke();
      }
      c.globalAlpha = 0.2;
      c.strokeStyle = "#9cc4f3";
      for (let i = 1; i <= 4; i++) {
        const y = -i * 46 + Math.sin(t * 0.6) * 8;
        const len = i % 2 ? 26 : 48;
        c.beginPath();
        c.moveTo(-w * 0.1 - len, y);
        c.lineTo(-w * 0.1, y);
        c.lineTo(-w * 0.1, y + 7);
        c.moveTo(w * 0.1 + len, y);
        c.lineTo(w * 0.1, y);
        c.lineTo(w * 0.1, y + 7);
        c.stroke();
      }
      c.restore();
      c.globalCompositeOperation = "lighter";
      const n = Math.round(stars.length * q);
      for (let i = 0; i < n; i++) {
        const s = stars[i]!;
        s.z += dt * speed * s.s;
        if (s.z > 1) {
          s.z = 0;
          s.a = rand(TAU);
        }
        const k = Math.pow(s.z, 2.6);
        const k2 = Math.pow(Math.max(0, s.z - 0.03 - speed * 0.09), 2.6);
        const ca = Math.cos(s.a + bank);
        const sa = Math.sin(s.a + bank);
        c.globalAlpha = Math.min(0.75, k * 1.5);
        c.strokeStyle = red > 0.4 ? RIVAL : i / n < heat ? GOLD2 : storm ? "#b79bff" : STEEL;
        c.lineWidth = 0.5 + k * 2;
        c.beginPath();
        c.moveTo(cx + ca * k2 * far, cy + sa * k2 * far);
        c.lineTo(cx + ca * k * far, cy + sa * k * far);
        c.stroke();
      }
      c.globalCompositeOperation = "source-over";
      c.globalAlpha = 1;
    },
  };
}

export function burstScene(): Scene<null> {
  const swarm = new Swarm(360);
  const rings: { x: number; y: number; t: number; color: string; r: number }[] = [];
  const cracks: { pts: [number, number][]; t: number }[] = [];
  let clock = 0;
  return {
    hit(b, { q }) {
      const p = b.power ?? 1;
      const color = b.color ?? GOLD2;
      if (b.name === "wrong") {
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU + rand(0.5);
          const d = rand(60, 190);
          cracks.push({
            pts: boltPath(b.x, b.y, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d * 0.6, 0.18, 4),
            t: clock,
          });
        }
        for (let i = 0; i < 34 * q; i++) {
          const a = rand(TAU);
          const v = rand(80, 460);
          swarm.add({
            k: "shard",
            x: b.x,
            y: b.y,
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v - 80,
            r: rand(3, 9),
            max: rand(0.5, 1),
            color: i % 3 ? RIVAL : "#ffc2ce",
            drag: 1.6,
            g: 900,
            vr: rand(-12, 12),
          });
        }
        return;
      }
      rings.push({ x: b.x, y: b.y, t: clock, color, r: 60 + 60 * p });
      for (let i = 0; i < 26 * p * q; i++) {
        const a = rand(TAU);
        const v = rand(90, 420) * (0.7 + p * 0.3);
        swarm.add({
          k: "streak",
          x: b.x,
          y: b.y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          r: rand(1, 2.6),
          max: rand(0.35, 0.8),
          color: i % 4 ? color : "#ffffff",
          drag: 3,
        });
      }
      if (b.tx !== undefined && b.ty !== undefined) {
        for (let i = 0; i < 16 * p * q; i++) {
          swarm.add({
            k: "seek",
            x: b.x + rand(-70, 70),
            y: b.y + rand(-14, 14),
            vx: rand(-240, 240),
            vy: rand(-200, 120),
            tx: b.tx,
            ty: b.ty,
            r: rand(2.4, 4.6),
            life: -i * 0.012,
            max: rand(0.5, 0.78),
            color,
          });
        }
      }
    },
    draw({ c, t, dt }) {
      clock = t;
      c.globalCompositeOperation = "lighter";
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]!;
        const k = (t - r.t) / 0.55;
        if (k >= 1) {
          rings.splice(i, 1);
          continue;
        }
        c.globalAlpha = (1 - k) * 0.8;
        c.strokeStyle = r.color;
        c.lineWidth = 7 * (1 - k) + 0.5;
        c.beginPath();
        c.arc(r.x, r.y, 10 + outExpo(k) * r.r, 0, TAU);
        c.stroke();
      }
      for (let i = cracks.length - 1; i >= 0; i--) {
        const k = (t - cracks[i]!.t) / 0.55;
        if (k >= 1) {
          cracks.splice(i, 1);
          continue;
        }
        strokePath(c, cracks[i]!.pts, 5, RIVAL, 0.25 * (1 - k), outExpo(k * 2));
        strokePath(c, cracks[i]!.pts, 1.4, "#ffd5dd", 0.9 * (1 - k), outExpo(k * 2));
      }
      swarm.draw(c, dt);
    },
  };
}

export interface ResultParams {
  outcome: "win" | "loss" | "draw";
  tier?: string;
}

export function resultScene(): Scene<ResultParams> {
  const swarm = new Swarm(460);
  let popped = false;
  const trails: { x: number; y: number; t: number; w: number }[][] = [];
  const fly = (
    f: Frame,
    id: number,
    k: number,
    x: number,
    y: number,
    ang: number,
    size: number,
    fill: string,
    smoke: string,
    hold: number,
  ) => {
    const { c, t } = f;
    const list = (trails[id] ??= []);
    if (k > 0 && k < 1) {
      list.push({
        x: x - Math.cos(ang) * size * 0.42,
        y: y - Math.sin(ang) * size * 0.42,
        t,
        w: size,
      });
    }
    while (list.length && t - list[0]!.t > hold) list.shift();
    if (list.length > 2) {
      const nx = -Math.sin(ang);
      const ny = Math.cos(ang);
      const first = list[0]!;
      const end = list[list.length - 1]!;
      const g = c.createLinearGradient(first.x, first.y, end.x, end.y);
      const fresh = clamp(1 - (t - end.t) / hold);
      g.addColorStop(0, rgba(smoke, 0));
      g.addColorStop(0.5, rgba(smoke, 0.22 * fresh));
      g.addColorStop(1, rgba(smoke, 0.62 * fresh));
      c.globalAlpha = 1;
      c.fillStyle = g;
      c.beginPath();
      for (let i = 0; i < list.length; i++) {
        const p = list[i]!;
        const wide = p.w * (0.025 + ((t - p.t) / hold) * 0.17);
        if (i) c.lineTo(p.x + nx * wide, p.y + ny * wide);
        else c.moveTo(p.x + nx * wide, p.y + ny * wide);
      }
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]!;
        const wide = p.w * (0.025 + ((t - p.t) / hold) * 0.17);
        c.lineTo(p.x - nx * wide, p.y - ny * wide);
      }
      c.closePath();
      c.fill();
    }
    if (k > 0 && k < 1) plane(c, x, y, size, ang, fill, 1);
  };
  return {
    hit(b, { q }) {
      const color = b.color ?? GOLD2;
      for (let i = 0; i < 90 * q; i++) {
        const a = rand(TAU);
        const v = rand(120, 760);
        swarm.add({
          k: i % 4 === 0 ? "shard" : "streak",
          x: b.x,
          y: b.y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          r: i % 4 === 0 ? rand(4, 9) : rand(1.2, 3),
          max: rand(0.6, 1.4),
          color: i % 3 ? color : "#ffffff",
          drag: 2.4,
          vr: rand(-10, 10),
        });
      }
    },
    draw(f, { outcome }) {
      const { c, w, h, t, dt, q } = f;
      const small = w < 700;
      const base = small ? 46 : 92;
      const hx = w / 2;
      const hy = small ? h * 0.2 : h * 0.24;
      if (outcome === "win") {
        c.globalCompositeOperation = "lighter";
        const open = outCubic(seg(t, 0.1, 0.9));
        const far = Math.hypot(w, h);
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * TAU + t * 0.045 * (i % 2 ? 1 : -0.6);
          const wide = 0.035 + 0.03 * Math.sin(t * 0.7 + i * 1.9);
          const g = c.createRadialGradient(hx, hy, 20, hx, hy, far * 0.62 * open + 30);
          g.addColorStop(0, rgba(GOLD2, 0.2 * open));
          g.addColorStop(1, rgba(GOLD, 0));
          c.globalAlpha = 0.75;
          c.fillStyle = g;
          c.beginPath();
          c.moveTo(hx, hy);
          c.lineTo(hx + Math.cos(a - wide) * far, hy + Math.sin(a - wide) * far);
          c.lineTo(hx + Math.cos(a + wide) * far, hy + Math.sin(a + wide) * far);
          c.fill();
        }
        c.globalCompositeOperation = "source-over";
        if (!popped && t > 0.12) {
          popped = true;
          for (let i = 0; i < 170 * q; i++) {
            const left = i % 2 === 0;
            const a = (left ? -1.05 : -Math.PI + 1.05) + rand(-0.42, 0.42);
            const v = rand(520, 1500) * (small ? 0.72 : 1);
            swarm.add({
              k: i % 3 ? "ribbon" : "shard",
              x: left ? -10 : w + 10,
              y: h * 0.72,
              vx: Math.cos(a) * v,
              vy: Math.sin(a) * v,
              r: rand(3.5, 8),
              life: -rand(0.18),
              max: rand(2.6, 4.6),
              color: ["#ebd6a2", "#c7a052", "#fff4d6", "#7fb0ea", "#8a6a2c"][i % 5]!,
              drag: 1.25,
              g: 330,
              vr: rand(-6, 6),
            });
          }
        }
        if (Math.random() < dt * 26 * q) {
          swarm.add({
            x: rand(w),
            y: h + 10,
            vx: rand(-16, 16),
            vy: -rand(40, 150),
            r: rand(3, 9),
            max: rand(3, 6),
            color: GOLD,
            a: 0.8,
          });
        }
        const wing: [number, number][] = [
          [0, 0],
          [-1.15, 0.85],
          [-1.15, -0.85],
          [-2.3, 1.7],
          [-2.3, -1.7],
        ];
        const k = seg(t, 0.35, 2.5);
        const e = k * 0.9 + inCubic(k) * 0.1;
        const ang = -0.34;
        const X = lerp(-base * 3, w + base * 5, e);
        const Y = lerp(h * 0.62, -h * 0.02, e) - Math.sin(e * Math.PI) * h * 0.05;
        wing.forEach(([a, b], i) => {
          const s = base * (i === 0 ? 1.05 : 0.88);
          const px = X + (a * Math.cos(ang) - b * Math.sin(ang)) * base * 0.95;
          const py = Y + (a * Math.sin(ang) + b * Math.cos(ang)) * base * 0.95;
          fly(f, i, k, px, py, ang, s, "#fff3cf", i % 2 ? "#ffe7b0" : "#ffffff", 2.6);
        });
      } else if (outcome === "loss") {
        if (Math.random() < dt * 34 * q) {
          swarm.add({
            k: Math.random() < 0.3 ? "shard" : "glow",
            x: rand(-w * 0.1, w * 1.1),
            y: -12,
            vx: rand(-46, 10),
            vy: rand(46, 150),
            r: rand(2.4, 6.5),
            max: rand(4, 8),
            color: Math.random() < 0.35 ? "#ff7d98" : "#8d4a5c",
            a: 0.7,
            vr: rand(-2, 2),
          });
        }
        const k = seg(t, 0.25, 3.4);
        const X = lerp(w * 1.06, small ? -w * 0.1 : w * 0.02, k);
        const Y = lerp(h * 0.04, h * 0.98, Math.pow(k, 1.7));
        const ang = Math.PI - (0.16 + k * 0.62);
        fly(f, 0, k, X, Y, ang, base * 1.15, "#ff9db0", "#6b2a3b", 0.01);
        if (k > 0 && k < 1 && Math.random() < dt * 70 * q) {
          const ex = X - Math.cos(ang) * base * 0.4;
          const ey = Y - Math.sin(ang) * base * 0.4;
          swarm.add({
            k: "smoke",
            x: ex,
            y: ey,
            vx: rand(-10, 30),
            vy: rand(-34, 6),
            r: rand(base * 0.32, base * 0.62),
            max: rand(1.6, 2.8),
            color: "#a04a5f",
            a: 0.95,
            rot: rand(TAU),
            vr: rand(-0.6, 0.6),
          });
          swarm.add({
            x: ex,
            y: ey,
            vx: rand(20, 80),
            vy: rand(-30, 30),
            r: rand(6, 14),
            max: 0.4,
            color: "#ff8a4d",
          });
        }
      } else {
        const k = seg(t, 0.3, 2.8);
        const ang = -0.24;
        fly(
          f,
          0,
          k,
          lerp(-base * 2, w + base * 2, k),
          lerp(h * 0.58, h * 0.04, k),
          ang,
          base,
          "#e6f1ff",
          "#cfe4ff",
          3,
        );
        fly(
          f,
          1,
          k,
          lerp(w + base * 2, -base * 2, k),
          lerp(h * 0.58, h * 0.04, k),
          Math.PI - ang,
          base,
          "#ffd2dc",
          "#ffc2ce",
          3,
        );
        if (Math.random() < dt * 14 * q) {
          swarm.add({
            x: rand(w),
            y: h + 8,
            vy: -rand(30, 90),
            r: rand(3, 7),
            max: rand(3, 6),
            color: STEEL,
            a: 0.7,
          });
        }
      }
      swarm.draw(c, dt);
    },
  };
}

export interface AuraParams {
  color: string;
  x: number;
  y: number;
  r: number;
  level: number;
}

export function auraScene(): Scene<AuraParams> {
  const swarm = new Swarm(90);
  return {
    draw({ c, w, h, t, dt, q }, { color, x, y, r, level }) {
      const cx = x > 1 ? x : w * x;
      const cy = y > 1 ? y : h * y;
      c.globalCompositeOperation = "lighter";
      const g = c.createRadialGradient(cx, cy, 0, cx, cy, r * 1.7);
      g.addColorStop(0, rgba(color, 0.26 + 0.07 * Math.sin(t * 1.6)));
      g.addColorStop(1, rgba(color, 0));
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + t * 0.1 * (i % 2 ? 1 : -1);
        const wd = 0.05 + 0.03 * Math.sin(t + i);
        const s = c.createRadialGradient(cx, cy, r * 0.3, cx, cy, r * 1.9);
        s.addColorStop(0, rgba(color, 0.17));
        s.addColorStop(1, rgba(color, 0));
        c.fillStyle = s;
        c.beginPath();
        c.moveTo(cx, cy);
        c.lineTo(cx + Math.cos(a - wd) * r * 2, cy + Math.sin(a - wd) * r * 2);
        c.lineTo(cx + Math.cos(a + wd) * r * 2, cy + Math.sin(a + wd) * r * 2);
        c.fill();
      }
      for (let o = 0; o < 2; o++) {
        const rx = r * (1.02 + o * 0.2);
        const ry = rx * 0.32;
        const tilt = o ? 0.42 : -0.3;
        const head = t * (o ? -1.3 : 1.7) + o * 2;
        const N = 30;
        for (let i = 0; i < N; i++) {
          const a0 = head - (i / N) * 2.4 * (o ? -1 : 1);
          const a1 = head - ((i + 1) / N) * 2.4 * (o ? -1 : 1);
          const pt = (a: number): [number, number] => {
            const px = Math.cos(a) * rx;
            const py = Math.sin(a) * ry;
            return [
              cx + px * Math.cos(tilt) - py * Math.sin(tilt),
              cy + px * Math.sin(tilt) + py * Math.cos(tilt),
            ];
          };
          const [ax, ay] = pt(a0);
          const [bx, by] = pt(a1);
          c.globalAlpha = Math.pow(1 - i / N, 1.6) * 0.75;
          c.strokeStyle = i < 3 ? "#ffffff" : color;
          c.lineWidth = 2.1 * (1 - i / N) + 0.3;
          c.beginPath();
          c.moveTo(ax, ay);
          c.lineTo(bx, by);
          c.stroke();
          if (i === 0) dot(c, ax, ay, 9, color, 1);
        }
      }
      if (Math.random() < dt * (7 + level * 3) * q) {
        swarm.add({
          x: cx + rand(-r, r),
          y: cy + r * rand(0.4, 1),
          vx: rand(-8, 8),
          vy: -rand(24, 76),
          r: rand(2.5, 6.5),
          max: rand(1.4, 3),
          color,
        });
      }
      swarm.draw(c, dt);
    },
  };
}

export function runwayScene(): Scene<{ hot: boolean }> {
  let boost = 0;
  return {
    draw({ c, w, h, t, dt }, { hot }) {
      boost += ((hot ? 1 : 0) - boost) * Math.min(1, dt * 6);
      const my = h * 0.5;
      const pace = 0.5 + boost * 0.9;
      c.fillStyle = "#081a35";
      const gap = 46;
      const off = (t * 90 * pace) % gap;
      for (let x = -gap; x < w + gap; x += gap) {
        c.globalAlpha = 0.1 + 0.06 * boost;
        c.fillRect(x + off, my - 1.5, 22, 3);
      }
      for (let i = 0; i < 26; i++) {
        const u = i / 25;
        const wave = (t * pace * 0.8 - u + 4) % 1;
        const on = Math.pow(1 - wave, 7);
        c.globalAlpha = 0.16 + on * 0.84;
        c.fillStyle = on > 0.25 ? "#fffbe9" : "#6b4f1b";
        const s = 2 + on * 2.4;
        c.fillRect(u * w - s / 2, 6 - s / 2, s, s);
        c.fillRect(u * w - s / 2, h - 6 - s / 2, s, s);
      }
      const cycle = 5.2;
      const k = clamp(((t + 3.4) % cycle) / 2.1);
      if (k > 0 && k < 1) {
        const e = inCubic(k) * 0.65 + k * 0.35;
        const x = lerp(-80, w + 120, e);
        const lift = inCubic(seg(k, 0.55, 0.45));
        c.globalAlpha = 0.2;
        plane(c, x + lift * 22, my + 8 + lift * 34, h * (0.62 + lift * 0.2), 0, "#081a35", 0.16);
        const g = c.createLinearGradient(x - 240, 0, x, 0);
        g.addColorStop(0, "rgba(255,255,255,0)");
        g.addColorStop(1, "rgba(255,255,255,0.65)");
        c.globalAlpha = 1;
        c.fillStyle = g;
        c.fillRect(x - 240, my - 2 - lift * 12, 210, 4);
        plane(c, x, my - lift * 12, h * (0.66 + lift * 0.3), -lift * 0.12, "#081a35", 0.92);
      }
      c.globalAlpha = 1;
    },
  };
}

export interface PowerParams {
  power: MpPowerId;
  blocked: boolean;
  color: string;
}

export function powerScene(): Scene<PowerParams> {
  const swarm = new Swarm(520);
  let bolts: { pts: [number, number][][]; t: number; x: number }[] = [];
  const plan = [0.08, 0.2, 0.62, 0.7, 1.15, 1.62, 1.7, 2.3];
  let fired = 0;
  let once = false;
  const drops = Array.from({ length: 210 }, () => ({
    x: Math.random(),
    y: Math.random(),
    z: rand(0.35, 1),
  }));
  const wind = Array.from({ length: 64 }, (_, i) => ({
    y: Math.random(),
    u: Math.random(),
    s: rand(0.8, 2),
    l: rand(0.16, 0.42),
    p: rand(TAU),
    side: i % 2,
  }));
  return {
    draw({ c, w, h, t, dt, q }, { power, blocked, color }) {
      const cx = w / 2;
      const cy = h / 2;
      const D = Math.hypot(w, h);
      if (blocked) {
        c.globalCompositeOperation = "lighter";
        const s = w < 700 ? 34 : 52;
        const front = outCubic(seg(t, 0.08, 0.9)) * D * 0.62;
        const cols = Math.ceil(w / (s * 1.5)) + 1;
        const rows = Math.ceil(h / (s * 1.732)) + 1;
        for (let i = 0; i < cols; i++) {
          for (let j = 0; j < rows; j++) {
            const x = i * s * 1.5;
            const y = j * s * 1.732 + (i % 2 ? s * 0.866 : 0);
            const d = Math.hypot(x - cx, y - cy);
            const a = Math.max(0, 1 - Math.abs(d - front) / 130) * (1 - seg(t, 0.5, 0.7));
            const rest = d < front ? 0.16 * (1 - seg(t, 0.7, 0.6)) : 0;
            if (a + rest < 0.02) continue;
            c.globalAlpha = Math.min(1, a + rest);
            c.strokeStyle = color;
            c.lineWidth = 1 + a * 2.2;
            c.beginPath();
            for (let v = 0; v <= 6; v++) {
              const an = (v / 6) * TAU;
              const X = x + Math.cos(an) * s * 0.94;
              const Y = y + Math.sin(an) * s * 0.94;
              if (v) c.lineTo(X, Y);
              else c.moveTo(X, Y);
            }
            c.stroke();
            if (a > 0.6) {
              c.globalAlpha = (a - 0.6) * 0.5;
              c.fillStyle = color;
              c.fill();
            }
          }
        }
        if (!once) {
          once = true;
          for (let i = 0; i < 90 * q; i++) {
            const a = rand(TAU);
            const v = rand(200, 1100);
            swarm.add({
              k: i % 3 ? "streak" : "shard",
              x: cx,
              y: cy,
              vx: Math.cos(a) * v,
              vy: Math.sin(a) * v,
              r: i % 3 ? rand(1.4, 3) : rand(5, 11),
              life: -0.1,
              max: rand(0.5, 1.1),
              color: i % 4 ? color : "#ffffff",
              drag: 2,
              vr: rand(-9, 9),
            });
          }
        }
        swarm.draw(c, dt);
        return;
      }
      if (power === "tormenta") {
        while (fired < plan.length && t > plan[fired]!) {
          const x0 = rand(w * 0.08, w * 0.92);
          const x1 = x0 + rand(-w * 0.16, w * 0.16);
          const main = boltPath(x0, -20, x1, h * rand(0.86, 1.05), 0.2, 7);
          const pts = [main];
          for (let b = 0; b < 5; b++) {
            const from = main[Math.floor(rand(main.length * 0.15, main.length * 0.75))]!;
            const a = Math.PI / 2 + rand(-1.1, 1.1);
            const l = rand(h * 0.12, h * 0.36);
            pts.push(
              boltPath(
                from[0],
                from[1],
                from[0] + Math.cos(a) * l,
                from[1] + Math.sin(a) * l,
                0.24,
                5,
              ),
            );
          }
          bolts.push({ pts, t, x: x1 });
          for (let i = 0; i < 26 * q; i++) {
            swarm.add({
              k: "streak",
              x: x1,
              y: h * 0.98,
              vx: rand(-520, 520),
              vy: -rand(120, 760),
              r: rand(1, 2.6),
              max: rand(0.3, 0.8),
              color: "#d9ccff",
              g: 1500,
            });
          }
          fired += 1;
        }
        c.globalCompositeOperation = "lighter";
        const n = drops.length * q;
        for (let i = 0; i < n; i++) {
          const d = drops[i]!;
          d.y += dt * (1.5 + d.z * 2.2);
          d.x -= dt * 0.22 * d.z;
          if (d.y > 1.1) {
            d.y = -0.1;
            d.x = Math.random() * 1.25;
          }
          c.globalAlpha = 0.1 + d.z * 0.34;
          c.strokeStyle = "#b9c8f5";
          c.lineWidth = d.z * 1.7;
          c.beginPath();
          c.moveTo(d.x * w, d.y * h);
          c.lineTo(d.x * w + 9 * d.z, d.y * h - 62 * d.z);
          c.stroke();
        }
        bolts = bolts.filter((b) => t - b.t < 0.5);
        for (const b of bolts) {
          const k = (t - b.t) / 0.5;
          const flick = k < 0.12 ? 1 : k < 0.2 ? 0.25 : k < 0.34 ? 0.95 : (1 - k) * 1.1;
          if (k < 0.3) {
            const g = c.createRadialGradient(b.x, 0, 0, b.x, 0, h * 1.2);
            g.addColorStop(0, rgba("#cbbcff", 0.5 * flick));
            g.addColorStop(1, rgba("#7a5cff", 0));
            c.globalAlpha = 1;
            c.fillStyle = g;
            c.fillRect(0, 0, w, h);
          }
          b.pts.forEach((p, i) => {
            const m = i ? 0.5 : 1;
            strokePath(c, p, 26 * m, "#6a45ff", 0.13 * flick);
            strokePath(c, p, 9 * m, "#b79bff", 0.4 * flick);
            strokePath(c, p, 2.8 * m, "#ffffff", flick);
          });
        }
        swarm.draw(c, dt);
        return;
      }
      if (power === "niebla") {
        if (!once) {
          once = true;
          for (let i = 0; i < 40 * Math.max(0.6, q); i++) {
            const left = i % 2 === 0;
            const s = rand(h * 0.26, h * 0.56);
            swarm.add({
              k: "smoke",
              x: left ? rand(-w * 0.35, w * 0.1) : rand(w * 0.9, w * 1.35),
              y: rand(-h * 0.05, h * 1.05),
              vx: (left ? 1 : -1) * rand(w * 0.34, w * 0.8),
              vy: rand(-26, 26),
              r: s,
              life: -rand(0.24),
              max: rand(1.7, 2.5),
              color: i % 3 ? "#c4d1e2" : "#8ea3bd",
              a: 1,
              drag: 1.5,
              rot: rand(TAU),
              vr: rand(-0.5, 0.5),
            });
          }
        }
        swarm.draw(c, dt);
        return;
      }
      if (power === "turbulencia" || power === "cizalladura") {
        const shear = power === "cizalladura";
        c.globalCompositeOperation = "lighter";
        const n = Math.round(wind.length * q);
        const gust = shear ? 1.7 : 1 + 0.6 * Math.sin(t * 9);
        for (let i = 0; i < n; i++) {
          const l = wind[i]!;
          l.u += dt * l.s * gust * 1.25;
          if (l.u > 1.5) {
            l.u = -0.1;
            l.y = Math.random();
          }
          const dir = shear ? (l.y < 0.5 ? 1 : -1) : 1;
          const amp = shear ? 5 : 26 + 20 * Math.sin(t * 7 + l.p);
          c.strokeStyle = i % 4 === 0 ? "#ffffff" : color;
          c.lineWidth = shear ? 1.4 + l.s * 1.6 : 1 + l.s;
          let px = 0;
          let py = 0;
          const N = 12;
          for (let j = 0; j <= N; j++) {
            const u = l.u - (j / N) * l.l * (shear ? 1.5 : 1);
            const x = dir > 0 ? u * w : w - u * w;
            const y = l.y * h + Math.sin(u * 9 + l.p + t * 5) * amp;
            if (j) {
              c.globalAlpha = Math.pow(1 - j / N, 1.4) * 0.72;
              c.beginPath();
              c.moveTo(px, py);
              c.lineTo(x, y);
              c.stroke();
            }
            px = x;
            py = y;
          }
        }
        if (shear) {
          const g = c.createLinearGradient(0, cy - 60, 0, cy + 60);
          g.addColorStop(0, rgba(color, 0));
          g.addColorStop(0.5, rgba(color, 0.32));
          g.addColorStop(1, rgba(color, 0));
          c.globalAlpha = 1;
          c.fillStyle = g;
          c.fillRect(0, cy - 60, w, 120);
          if (Math.random() < dt * 130 * q) {
            const top = Math.random() < 0.5;
            swarm.add({
              k: "shard",
              x: top ? -10 : w + 10,
              y: top ? rand(h * 0.5) : rand(h * 0.5, h),
              vx: (top ? 1 : -1) * rand(900, 2000),
              vy: rand(-60, 60),
              r: rand(3, 9),
              max: rand(0.6, 1.3),
              color: "#ffffff",
              a: 0.75,
              vr: rand(-14, 14),
            });
          }
        }
        swarm.draw(c, dt);
        return;
      }
      if (power === "combustible") {
        if (Math.random() < dt * 90 * q && t < 1.7) {
          const x = rand(w);
          swarm.add({
            k: "streak",
            x,
            y: -10,
            vx: 0,
            vy: rand(420, 900),
            r: rand(1.4, 3.6),
            max: rand(0.8, 1.4),
            color,
            g: 700,
            a: 0.8,
          });
        }
        const level = lerp(0.5, -0.06, outCubic(seg(t, 0.1, 1.1)));
        c.globalAlpha = 0.4;
        c.fillStyle = color;
        c.beginPath();
        c.moveTo(0, h);
        for (let x = 0; x <= w; x += 24) {
          c.lineTo(
            x,
            h - level * h + Math.sin(x * 0.012 + t * 8) * 15 + Math.sin(x * 0.03 - t * 6) * 7,
          );
        }
        c.lineTo(w, h);
        c.fill();
        swarm.draw(c, dt);
        return;
      }
      if (power === "falla") {
        const ex = w * 0.84;
        const ey = h * 0.86;
        if (t < 2.4) {
          const n = Math.ceil(dt * 150 * q);
          for (let i = 0; i < n; i++) {
            const a = -Math.PI / 2 - 0.55 + rand(-0.6, 0.6);
            const v = rand(300, 1250);
            swarm.add({
              k: "streak",
              x: ex,
              y: ey,
              vx: Math.cos(a) * v,
              vy: Math.sin(a) * v,
              r: rand(1, 3),
              max: rand(0.4, 1.1),
              color: ["#ffe2a0", "#ff9d4d", "#ff5d7e"][i % 3]!,
              g: 1100,
              drag: 0.6,
            });
          }
          if (Math.random() < dt * 34 * q) {
            swarm.add({
              k: "smoke",
              x: ex + rand(-30, 30),
              y: ey,
              vx: -rand(60, 260),
              vy: -rand(140, 380),
              r: rand(h * 0.1, h * 0.24),
              max: rand(1.1, 1.9),
              color: "#3a2229",
              a: 1,
              drag: 0.7,
              rot: rand(TAU),
              vr: rand(-1, 1),
            });
          }
        }
        swarm.draw(c, dt);
        c.globalCompositeOperation = "lighter";
        dot(c, ex, ey, h * (0.24 + 0.07 * Math.sin(t * 40)), "#ff7a3d", 0.75);
        c.globalCompositeOperation = "source-over";
        return;
      }
      if (power === "descompresion") {
        const vx = w * 0.86;
        const vy = h * 0.2;
        c.globalCompositeOperation = "source-over";
        const hole = outExpo(seg(t, 0.05, 0.5)) * Math.min(w, h) * 0.15;
        const n = Math.ceil(dt * 210 * q);
        if (t < 2.7) {
          for (let i = 0; i < n; i++) {
            const a = rand(TAU);
            const d = rand(0.25, 1) * D * 0.9;
            swarm.add({
              k: "seek",
              x: vx + Math.cos(a) * d,
              y: vy + Math.sin(a) * d,
              vx: -Math.sin(a) * 260,
              vy: Math.cos(a) * 260,
              tx: vx,
              ty: vy,
              r: rand(0.9, 2.8),
              max: rand(0.5, 0.95),
              color: i % 3 ? "#cdeeff" : color,
              a: 0.8,
            });
          }
        }
        swarm.draw(c, dt);
        const tear = (k: number) => {
          c.beginPath();
          for (let i = 0; i <= 18; i++) {
            const a = (i / 18) * TAU;
            const j = 0.72 + 0.34 * Math.sin(i * 2.4) + 0.2 * Math.sin(i * 5.1);
            const x = vx + Math.cos(a) * hole * 1.5 * j * k;
            const y = vy + Math.sin(a) * hole * j * k;
            if (i) c.lineTo(x, y);
            else c.moveTo(x, y);
          }
          c.closePath();
        };
        c.globalAlpha = 1;
        c.globalCompositeOperation = "lighter";
        dot(c, vx, vy, hole * 3.4, "#9fdcff", 0.7);
        c.globalCompositeOperation = "source-over";
        tear(1.12);
        c.fillStyle = "#0b1626";
        c.fill();
        c.strokeStyle = color;
        c.lineWidth = 2;
        c.stroke();
        tear(1);
        const g = c.createLinearGradient(vx, vy - hole, vx, vy + hole);
        g.addColorStop(0, "#2f78c4");
        g.addColorStop(0.62, "#cdeeff");
        g.addColorStop(1, "#ffffff");
        c.fillStyle = g;
        c.fill();
        return;
      }
      if (power === "derribo") {
        const BOOM = 0.62;
        c.globalCompositeOperation = "lighter";
        if (t < BOOM) {
          const k = t / BOOM;
          for (let i = 0; i < 4; i++) {
            const a = 0.6 + (i / 4) * TAU;
            const r1 = lerp(D * 0.7, 0, inCubic(k));
            const r2 = r1 + D * 0.16;
            const g = c.createLinearGradient(
              cx + Math.cos(a) * r1,
              cy + Math.sin(a) * r1,
              cx + Math.cos(a) * r2,
              cy + Math.sin(a) * r2,
            );
            g.addColorStop(0, "#ffffff");
            g.addColorStop(1, rgba(color, 0));
            c.globalAlpha = 1;
            c.strokeStyle = g;
            c.lineWidth = 4;
            c.beginPath();
            c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
            c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
            c.stroke();
          }
        } else {
          if (!once) {
            once = true;
            for (let i = 0; i < 220 * q; i++) {
              const a = rand(TAU);
              const v = rand(160, 1700);
              const shard = i % 4 === 0;
              swarm.add({
                k: shard ? "shard" : "streak",
                x: cx,
                y: cy,
                vx: Math.cos(a) * v,
                vy: Math.sin(a) * v,
                r: shard ? rand(6, 17) : rand(1.4, 4),
                max: rand(0.7, 2),
                color: ["#fff3cf", color, "#ff8a4d", "#ff5d7e"][i % 4]!,
                drag: 1.6,
                g: 320,
                vr: rand(-12, 12),
              });
            }
            for (let i = 0; i < 26 * q; i++) {
              const a = rand(TAU);
              swarm.add({
                k: "smoke",
                x: cx,
                y: cy,
                vx: Math.cos(a) * rand(120, 640),
                vy: Math.sin(a) * rand(80, 400),
                r: rand(h * 0.1, h * 0.26),
                max: rand(1, 2),
                color: i % 3 ? "#3c2a1c" : "#8a5322",
                a: 0.95,
                drag: 1.9,
                rot: rand(TAU),
                vr: rand(-1, 1),
              });
            }
          }
          const k = (t - BOOM) / 0.8;
          if (k < 1) {
            dot(c, cx, cy, D * (0.28 + outExpo(k) * 0.42), "#ffcf7a", Math.pow(1 - k, 2));
            c.globalAlpha = (1 - k) * 0.9;
            c.strokeStyle = "#fff3cf";
            c.lineWidth = 34 * Math.pow(1 - k, 2) + 1;
            c.beginPath();
            c.arc(cx, cy, outExpo(k) * D * 0.56, 0, TAU);
            c.stroke();
          }
        }
        c.globalCompositeOperation = "source-over";
        swarm.draw(c, dt);
        return;
      }
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = 0.5 * (1 - seg(t, 0, 1));
      c.drawImage(puff(color), cx - 200, cy - 200, 400, 400);
      c.globalCompositeOperation = "source-over";
    },
  };
}
