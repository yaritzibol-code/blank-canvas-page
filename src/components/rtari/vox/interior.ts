import { TAU, rgba } from "@/components/mp/motion/engine";
import type { Vista } from "./ojo";

type C = CanvasRenderingContext2D;
type P = [number, number];

function trazo(c: C, pts: P[]) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
}

function grano(c: C, w: number, h: number, y0: number) {
  let s = 5;
  const r = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  c.save();
  c.globalCompositeOperation = "source-atop";
  for (let i = 0; i < (w * (h - y0)) / 90; i++) {
    c.fillStyle = r() < 0.5 ? "rgba(255,255,255,.022)" : "rgba(0,0,0,.09)";
    c.fillRect(r() * w, y0 + r() * (h - y0), 1 + r() * 1.4, 1);
  }
  c.restore();
}

function poste(c: C, a: P, b: P, d: P, e: P, oro: "izq" | "der", filo: number) {
  trazo(c, [a, b, d, e]);
  const g = c.createLinearGradient(a[0], 0, b[0], 0);
  g.addColorStop(0, "#0e1c33");
  g.addColorStop(0.22, "#070f1f");
  g.addColorStop(0.72, "#050b17");
  g.addColorStop(1, "#13233d");
  c.fillStyle = g;
  c.fill();
  const [p, q] = oro === "izq" ? [a, e] : [b, d];
  const s = oro === "izq" ? 1 : -1;
  c.save();
  c.clip();
  c.strokeStyle = "rgba(0,0,0,.55)";
  c.lineWidth = filo * 7;
  c.beginPath();
  c.moveTo(p[0] + s * filo * 5, p[1]);
  c.lineTo(q[0] + s * filo * 5, q[1]);
  c.stroke();
  const lg = c.createLinearGradient(p[0], p[1], q[0], q[1]);
  lg.addColorStop(0, rgba("#8a6a2c", 0.5));
  lg.addColorStop(0.55, rgba("#e3c98a", 0.95));
  lg.addColorStop(1, rgba("#c7a052", 0.9));
  c.strokeStyle = lg;
  c.lineWidth = filo * 1.5;
  c.beginPath();
  c.moveTo(p[0] + s * filo * 2.2, p[1]);
  c.lineTo(q[0] + s * filo * 2.2, q[1]);
  c.stroke();
  c.restore();
}

function vidrio(c: C, w: number, h: number, inclina: number) {
  c.save();
  for (const [x, a, g] of [
    [0.34, 0.035, 0.11],
    [0.46, 0.022, 0.03],
    [0.8, 0.03, 0.08],
  ] as const) {
    const lg = c.createLinearGradient(w * x, 0, w * (x + g), 0);
    lg.addColorStop(0, "rgba(190,215,255,0)");
    lg.addColorStop(0.5, `rgba(190,215,255,${a})`);
    lg.addColorStop(1, "rgba(190,215,255,0)");
    c.fillStyle = lg;
    trazo(c, [
      [w * x + inclina, 0],
      [w * (x + g) + inclina, 0],
      [w * (x + g) - inclina, h],
      [w * x - inclina, h],
    ]);
    c.fill();
  }
  c.restore();
}

function tornillo(c: C, x: number, y: number, r: number) {
  const g = c.createRadialGradient(x - r * 0.4, y - r * 0.5, 0, x, y, r);
  g.addColorStop(0, "#5d6b80");
  g.addColorStop(1, "#111b2b");
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
  c.strokeStyle = "rgba(0,0,0,.75)";
  c.lineWidth = r * 0.34;
  c.beginPath();
  c.moveTo(x - r * 0.6, y - r * 0.35);
  c.lineTo(x + r * 0.6, y + r * 0.35);
  c.stroke();
}

export function cabinaFija(c: C, w: number, h: number, mesa: number, lado: number) {
  const u = Math.max(0.62, Math.min(1, w / 1180));
  const ancho = w > 720;
  vidrio(c, w, h * mesa, w * 0.06);
  const y = h * mesa;
  const cx = w * lado;

  const techo = 30 * u;
  c.beginPath();
  c.moveTo(-9, -9);
  c.lineTo(w + 9, -9);
  c.lineTo(w + 9, techo * 1.5);
  c.quadraticCurveTo(cx, techo * 0.16, -9, techo * 1.9);
  c.closePath();
  const gt = c.createLinearGradient(0, 0, 0, techo * 1.6);
  gt.addColorStop(0, "#03070f");
  gt.addColorStop(1, "#0b172b");
  c.fillStyle = gt;
  c.fill();
  c.strokeStyle = "rgba(150,185,235,.2)";
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(-9, techo * 1.9);
  c.quadraticCurveTo(cx, techo * 0.16, w + 9, techo * 1.5);
  c.stroke();

  if (ancho) {
    poste(c, [w * 0.9, 0], [w * 0.945, 0], [w * 1.0, y + 60], [w * 0.945, y + 60], "izq", u);
    poste(c, [-w * 0.02, 0], [w * 0.012, 0], [-w * 0.012, y + 60], [-w * 0.06, y + 60], "der", u);
  } else {
    poste(c, [w * 0.95, 0], [w * 1.02, 0], [w * 1.09, y + 40], [w * 1.0, y + 40], "izq", u);
  }

  const borde = (o: number) => {
    c.moveTo(-9, y + 34 * u + o);
    c.bezierCurveTo(cx * 0.4, y + 30 * u + o, cx * 0.62, y - 22 * u + o, cx, y - 23 * u + o);
    c.bezierCurveTo(
      cx + w * 0.17,
      y - 22 * u + o,
      cx + w * 0.24,
      y + 10 * u + o,
      w + 9,
      y + 26 * u + o,
    );
  };
  c.beginPath();
  borde(0);
  c.lineTo(w + 9, h + 9);
  c.lineTo(-9, h + 9);
  c.closePath();
  const gm = c.createLinearGradient(0, y - 24 * u, 0, y + 74 * u);
  gm.addColorStop(0, "#16243b");
  gm.addColorStop(0.14, "#0a1424");
  gm.addColorStop(1, "#04080f");
  c.fillStyle = gm;
  c.fill();
  c.beginPath();
  borde(0.5);
  const gb = c.createLinearGradient(0, 0, w, 0);
  gb.addColorStop(0, "rgba(140,170,215,.12)");
  gb.addColorStop(Math.min(0.9, lado), "rgba(255,214,160,.55)");
  gb.addColorStop(1, "rgba(140,170,215,.12)");
  c.strokeStyle = gb;
  c.lineWidth = 1.3;
  c.stroke();

  const p0 = y + 52 * u;
  c.beginPath();
  c.moveTo(-9, p0 + 26 * u);
  c.quadraticCurveTo(cx, p0 - 26 * u, w + 9, p0 + 20 * u);
  c.lineTo(w + 9, h + 9);
  c.lineTo(-9, h + 9);
  c.closePath();
  const gp = c.createLinearGradient(0, p0 - 12 * u, 0, h);
  gp.addColorStop(0, "#2a2620");
  gp.addColorStop(0.14, "#1b2230");
  gp.addColorStop(0.5, "#101927");
  gp.addColorStop(1, "#090f1a");
  c.fillStyle = gp;
  c.fill();
  c.save();
  c.clip();
  for (const x of [0.16, 0.5, 0.84]) {
    const g = c.createRadialGradient(w * x, p0 - 6 * u, 0, w * x, p0 - 6 * u, w * 0.25);
    g.addColorStop(0, "rgba(255,186,96,.2)");
    g.addColorStop(1, "rgba(255,186,96,0)");
    c.fillStyle = g;
    c.fillRect(0, p0 - 30 * u, w, h - p0 + 30 * u);
  }
  c.restore();
  c.strokeStyle = "rgba(0,0,0,.85)";
  c.lineWidth = 5 * u;
  c.beginPath();
  c.moveTo(-9, p0 + 26 * u);
  c.quadraticCurveTo(cx, p0 - 26 * u, w + 9, p0 + 20 * u);
  c.stroke();
  if (ancho) autopiloto(c, cx, y - 1 * u, u);
  grano(c, w, h, y - 20);
}

function autopiloto(c: C, cx: number, y: number, u: number) {
  const an = 372 * u;
  const al = 33 * u;
  const x = cx - an / 2;
  const g = c.createLinearGradient(0, y, 0, y + al);
  g.addColorStop(0, "#333f51");
  g.addColorStop(0.1, "#1c2634");
  g.addColorStop(1, "#0f1723");
  c.fillStyle = g;
  c.beginPath();
  c.roundRect(x, y, an, al, 4);
  c.fill();
  c.strokeStyle = "rgba(0,0,0,.8)";
  c.lineWidth = 1.4;
  c.stroke();
  (["140", "050", "3000"] as const).forEach((v, i) => {
    const px = x + an * (0.055 + i * 0.325);
    const a = an * 0.165;
    c.fillStyle = "#04070a";
    c.beginPath();
    c.roundRect(px, y + al * 0.2, a, al * 0.6, 2);
    c.fill();
    c.font = `600 ${15 * u}px "JetBrains Mono", monospace`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.shadowColor = "#ffb347";
    c.shadowBlur = 7;
    c.fillStyle = "#ffc766";
    c.fillText(v, px + a / 2, y + al * 0.53);
    c.shadowBlur = 0;
    const kx = px + a + an * 0.052;
    const ky = y + al * 0.5;
    const kg = c.createRadialGradient(kx - 3 * u, ky - 4 * u, 0, kx, ky, 10 * u);
    kg.addColorStop(0, "#66758b");
    kg.addColorStop(0.7, "#18212e");
    kg.addColorStop(1, "#080c13");
    c.fillStyle = kg;
    c.beginPath();
    c.arc(kx, ky, 10 * u, 0, TAU);
    c.fill();
    c.strokeStyle = "rgba(255,255,255,.75)";
    c.lineWidth = 1.4 * u;
    c.beginPath();
    c.moveTo(kx, ky - 3 * u);
    c.lineTo(kx, ky - 8.5 * u);
    c.stroke();
  });
}

export function torreFija(c: C, w: number, h: number, mesa: number) {
  const u = Math.max(0.62, Math.min(1, w / 1180));
  const ancho = w > 720;
  const y = h * mesa;
  vidrio(c, w, y, -w * 0.05);

  const xs = ancho ? [-0.035, 0.27, 0.545, 0.785, 0.985] : [-0.08, 0.47, 0.96];
  const gr = ancho ? [44, 34, 28, 32, 46] : [26, 17, 24];
  xs.forEach((x, i) => {
    const caer = (x - 0.5) * w * 0.085;
    const g = gr[i]! * u;
    const arriba = w * x + caer;
    const abajo = w * x - caer * 0.3;
    poste(
      c,
      [arriba, 0],
      [arriba + g * 1.25, 0],
      [abajo + g * 0.9, y + 40 * u],
      [abajo, y + 40 * u],
      x < 0.5 ? "der" : "izq",
      u,
    );
  });

  const techo = (o: number) => {
    c.moveTo(-9, 34 * u + o);
    c.quadraticCurveTo(w * 0.5, 12 * u + o, w + 9, 34 * u + o);
  };
  c.beginPath();
  techo(0);
  c.lineTo(w + 9, -9);
  c.lineTo(-9, -9);
  c.closePath();
  const gt = c.createLinearGradient(0, 0, 0, 34 * u);
  gt.addColorStop(0, "#040812");
  gt.addColorStop(1, "#0d1b33");
  c.fillStyle = gt;
  c.fill();
  c.beginPath();
  techo(-4 * u);
  c.strokeStyle = rgba("#e3c98a", 0.85);
  c.lineWidth = 1.5 * u;
  c.stroke();

  const curva = (o: number, k = 1) => {
    c.moveTo(-9, y + 18 * u * k + o);
    c.quadraticCurveTo(w * 0.5, y - 18 * u * k + o, w + 9, y + 18 * u * k + o);
  };
  c.beginPath();
  curva(0);
  c.lineTo(w + 9, h + 9);
  c.lineTo(-9, h + 9);
  c.closePath();
  const gd = c.createLinearGradient(0, y - 12 * u, 0, h);
  gd.addColorStop(0, "#17345f");
  gd.addColorStop(0.09, "#0d2344");
  gd.addColorStop(0.4, "#081833");
  gd.addColorStop(1, "#050c1a");
  c.fillStyle = gd;
  c.fill();
  c.save();
  c.clip();
  for (const [x, r, k] of [
    [0.84, 0.27, 0.3],
    [0.3, 0.38, 0.08],
  ] as const) {
    const g = c.createRadialGradient(w * x, y + 40 * u, 0, w * x, y + 40 * u, w * r);
    g.addColorStop(0, `rgba(95,212,230,${k})`);
    g.addColorStop(1, "rgba(95,212,230,0)");
    c.fillStyle = g;
    c.fillRect(0, y - 30, w, h - y + 30);
  }
  c.restore();
  c.beginPath();
  curva(0.5);
  c.strokeStyle = "rgba(150,190,240,.35)";
  c.lineWidth = 1;
  c.stroke();
  c.beginPath();
  curva(13 * u);
  c.strokeStyle = rgba("#e3c98a", 0.9);
  c.lineWidth = 1.8 * u;
  c.stroke();
  c.beginPath();
  curva(17 * u);
  c.strokeStyle = "rgba(0,0,0,.6)";
  c.lineWidth = 4 * u;
  c.stroke();
  grano(c, w, h, y - 10);
}

export function marcoPantalla(c: C, x: number, y: number, w: number, h: number) {
  const g = c.createLinearGradient(0, y - 9, 0, y + h + 9);
  g.addColorStop(0, "#2c384a");
  g.addColorStop(0.08, "#161f2d");
  g.addColorStop(1, "#0a101a");
  c.fillStyle = g;
  c.beginPath();
  c.roundRect(x - 9, y - 9, w + 18, h + 18, 7);
  c.fill();
  c.strokeStyle = "rgba(0,0,0,.8)";
  c.lineWidth = 1.5;
  c.stroke();
  for (const [a, b] of [
    [x - 4.5, y - 4.5],
    [x + w + 4.5, y - 4.5],
    [x - 4.5, y + h + 4.5],
    [x + w + 4.5, y + h + 4.5],
  ] as const)
    tornillo(c, a, b, 2.3);
  c.fillStyle = "#01050c";
  c.beginPath();
  c.roundRect(x, y, w, h, 3);
  c.fill();
}

export const PINTAR: Record<
  Vista,
  (c: C, w: number, h: number, mesa: number, lado: number) => void
> = { cabina: cabinaFija, torre: torreFija };
