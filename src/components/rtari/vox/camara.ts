import { TORRE, type Vec3 } from "./mundo";

export interface Camara {
  ojo: Vec3;
  mira: Vec3;
  fov: number;
  ladeo: number;
}

export interface Base {
  ojo: Vec3;
  d: Vec3;
  u: Vec3;
  f: Vec3;
  th: number;
  tv: number;
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const suave = (k: number) => {
  const x = Math.max(0, Math.min(1, k));
  return x * x * x * (x * (x * 6 - 15) + 10);
};

export const DISTANCIA_INICIAL = 2250;

export function cabina(avance: number, t: number): Camara {
  const d = mix(DISTANCIA_INICIAL, -260, avance);
  const alto = Math.max(7, 9 + Math.max(0, d + 120) * 0.072);
  const aire = Math.min(1, Math.max(0, d) / 900);
  return {
    ojo: [
      Math.sin(t * 0.23) * 9 * aire + Math.sin(t * 0.61) * 2 * aire,
      alto + (Math.sin(t * 0.47) * 2.4 + Math.sin(t * 1.3) * 0.5) * aire,
      -d,
    ],
    mira: [0, mix(6, 0, aire), -d + mix(900, 2900, aire)],
    fov: 0.6,
    ladeo: (Math.sin(t * 0.31) * 0.012 + Math.sin(t * 0.83) * 0.004) * aire,
  };
}

export function torre(t: number, vaiven = 1): Camara {
  return {
    ojo: [TORRE[0], TORRE[1], TORRE[2]],
    mira: [300 + Math.sin(t * 0.09) * 40 * vaiven, 14, -60 + Math.sin(t * 0.07) * 90 * vaiven],
    fov: 1.02,
    ladeo: 0,
  };
}

export function entre(a: Camara, b: Camara, k: number): Camara {
  const e = suave(k);
  const p1: Vec3 = [a.ojo[0] + 260, a.ojo[1] + 150, a.ojo[2] + 900];
  const p2: Vec3 = [b.ojo[0] + 380, b.ojo[1] + 210, b.ojo[2] - 900];
  const u = 1 - e;
  const ojo = [0, 1, 2].map(
    (i) =>
      u * u * u * a.ojo[i]! +
      3 * u * u * e * p1[i]! +
      3 * u * e * e * p2[i]! +
      e * e * e * b.ojo[i]!,
  ) as Vec3;
  const giro = Math.sin(e * Math.PI);
  const rumbo = (c: Camara) => Math.atan2(c.mira[0] - c.ojo[0], c.mira[2] - c.ojo[2]);
  const caida = (c: Camara) =>
    Math.atan2(c.mira[1] - c.ojo[1], Math.hypot(c.mira[0] - c.ojo[0], c.mira[2] - c.ojo[2]));
  const g = mix(rumbo(a), rumbo(b), suave((k - 0.1) / 0.9));
  const v = mix(caida(a), caida(b), e) - giro * 0.07;
  return {
    ojo,
    mira: [
      ojo[0] + Math.sin(g) * Math.cos(v) * 1000,
      ojo[1] + Math.sin(v) * 1000,
      ojo[2] + Math.cos(g) * Math.cos(v) * 1000,
    ],
    fov: mix(a.fov, b.fov, e) + giro * 0.24,
    ladeo: mix(a.ladeo, b.ladeo, e) + giro * 0.2,
  };
}

const norma = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cruz = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export function base(c: Camara, aspecto: number): Base {
  const f = norma([c.mira[0] - c.ojo[0], c.mira[1] - c.ojo[1], c.mira[2] - c.ojo[2]]);
  const d0 = norma(cruz([0, 1, 0], f));
  const u0 = cruz(f, d0);
  const co = Math.cos(c.ladeo);
  const se = Math.sin(c.ladeo);
  const d: Vec3 = [d0[0] * co + u0[0] * se, d0[1] * co + u0[1] * se, d0[2] * co + u0[2] * se];
  const u: Vec3 = [u0[0] * co - d0[0] * se, u0[1] * co - d0[1] * se, u0[2] * co - d0[2] * se];
  const th =
    Math.tan(c.fov / 2) * Math.max(Math.min(1, Math.max(0.52, aspecto / 1.5)), aspecto / 2.6);
  return { ojo: c.ojo, d, u, f, th, tv: th / aspecto };
}

export function proyectar(
  b: Base,
  p: Vec3,
  w: number,
  h: number,
  centroY: number,
  centroX = 0.5,
): { x: number; y: number; z: number } {
  const v: Vec3 = [p[0] - b.ojo[0], p[1] - b.ojo[1], p[2] - b.ojo[2]];
  const z = v[0] * b.f[0] + v[1] * b.f[1] + v[2] * b.f[2];
  const x = v[0] * b.d[0] + v[1] * b.d[1] + v[2] * b.d[2];
  const y = v[0] * b.u[0] + v[1] * b.u[1] + v[2] * b.u[2];
  const q = Math.max(0.001, z);
  return {
    x: (x / q / b.th) * 0.5 * w + w * centroX,
    y: h * centroY - (y / q / b.tv) * 0.5 * h,
    z,
  };
}
