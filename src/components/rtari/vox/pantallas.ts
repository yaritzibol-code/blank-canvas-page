import { TAU, clamp, lerp, rgba, type Frame, type SceneMaker } from "@/components/mp/motion/engine";
import type { Ojo } from "./ojo";
import { cabina, proyectar } from "./camara";
import { CORTES_APROX, enFinal, zDeItem } from "./mundo";
import { marcoPantalla } from "./interior";

const MONO = '"JetBrains Mono", monospace';
const CIAN = "#5fd4e6";
const ORO = "#ebd6a2";

type C = CanvasRenderingContext2D;

function rotulo(
  c: C,
  s: string,
  x: number,
  y: number,
  px: number,
  color: string,
  a: CanvasTextAlign = "left",
  peso = 500,
) {
  c.font = `${peso} ${px}px ${MONO}`;
  c.textAlign = a;
  c.textBaseline = "middle";
  c.fillStyle = color;
  c.fillText(s, x, y);
}

function horizonte(c: C, x: number, y: number, s: number, ojo: Ojo) {
  const cam = cabina(ojo.avance, ojo.t);
  const alto = cam.ojo[1];
  const dist = -cam.ojo[2];
  c.save();
  c.beginPath();
  c.roundRect(x, y, s, s, 3);
  c.clip();
  const ax = x + s * 0.47;
  const ay = y + s * 0.5;
  const rx = s * 0.265;
  c.save();
  c.beginPath();
  c.roundRect(ax - rx, ay - s * 0.35, rx * 2, s * 0.7, s * 0.05);
  c.clip();
  c.translate(ax, ay + s * 0.045);
  c.rotate(-cam.ladeo * 5);
  c.fillStyle = "#1f6fc4";
  c.fillRect(-s, -s, s * 2, s);
  c.fillStyle = "#7a4d23";
  c.fillRect(-s, 0, s * 2, s);
  c.fillStyle = "#eef4ff";
  c.fillRect(-s, -0.6, s * 2, 1.2);
  for (let i = -4; i <= 4; i++) {
    if (!i) continue;
    const l = i % 2 ? s * 0.05 : s * 0.1;
    c.fillRect(-l, i * s * 0.062, l * 2, 1);
  }
  c.restore();
  c.strokeStyle = "#ffd25a";
  c.lineWidth = Math.max(1.6, s * 0.014);
  c.beginPath();
  c.moveTo(ax - s * 0.2, ay);
  c.lineTo(ax - s * 0.08, ay);
  c.lineTo(ax - s * 0.08, ay + s * 0.035);
  c.moveTo(ax + s * 0.2, ay);
  c.lineTo(ax + s * 0.08, ay);
  c.lineTo(ax + s * 0.08, ay + s * 0.035);
  c.stroke();
  c.fillStyle = "#ffd25a";
  c.fillRect(ax - 1.5, ay - 1.5, 3, 3);

  const cinta = (cx: number, an: number, v: number, paso: number, cada: number, izq: boolean) => {
    c.save();
    c.beginPath();
    c.rect(cx, y + s * 0.1, an, s * 0.8);
    c.clip();
    c.fillStyle = "rgba(120,140,170,.2)";
    c.fillRect(cx, y, an, s);
    const px = s * 0.11;
    const b = Math.floor(v / paso);
    for (let i = b - 5; i <= b + 5; i++) {
      const yy = ay - (i * paso - v) * (px / paso);
      c.fillStyle = "rgba(230,238,250,.75)";
      c.fillRect(izq ? cx + an - s * 0.03 : cx, yy, s * 0.03, 1);
      if (i % cada === 0 && i >= 0)
        rotulo(
          c,
          String(i * paso),
          izq ? cx + an - s * 0.045 : cx + s * 0.045,
          yy,
          s * 0.052,
          "rgba(230,238,250,.85)",
          izq ? "right" : "left",
        );
    }
    c.restore();
    c.fillStyle = "#02060d";
    c.strokeStyle = "rgba(255,255,255,.8)";
    c.lineWidth = 1;
    c.beginPath();
    c.rect(cx - 1, ay - s * 0.05, an + 2, s * 0.1);
    c.fill();
    c.stroke();
    rotulo(c, String(Math.round(v)), cx + an / 2, ay + 0.5, s * 0.066, "#7df0a4", "center", 700);
  };
  cinta(x + s * 0.02, s * 0.155, 138 + Math.sin(ojo.t * 0.6) * 2.2, 5, 2, true);
  cinta(x + s * 0.775, s * 0.205, Math.max(0, alto * 3.28), 20, 2, false);

  const senda = clamp((alto - (9 + Math.max(0, dist + 120) * 0.072)) / 5, -1, 1);
  const eje = clamp(cam.ojo[0] / 14, -1, 1);
  c.fillStyle = "#e58cff";
  const rombo = (px: number, py: number) => {
    const k = s * 0.019;
    c.beginPath();
    c.moveTo(px, py - k);
    c.lineTo(px + k, py);
    c.lineTo(px, py + k);
    c.lineTo(px - k, py);
    c.fill();
  };
  c.strokeStyle = "rgba(230,238,250,.6)";
  for (const k of [-2, -1, 1, 2]) {
    c.beginPath();
    c.arc(ax + k * s * 0.09, y + s * 0.9, s * 0.009, 0, TAU);
    c.moveTo(x + s * 0.752 + s * 0.009, ay + k * s * 0.12);
    c.arc(x + s * 0.752, ay + k * s * 0.12, s * 0.009, 0, TAU);
    c.stroke();
  }
  rombo(ax - eje * s * 0.16, y + s * 0.9);
  rombo(x + s * 0.752, ay + senda * s * 0.2);
  rotulo(c, "ILS", ax, y + s * 0.06, s * 0.055, "#7df0a4", "center", 700);
  c.restore();
}

function navegacion(c: C, x: number, y: number, s: number, ojo: Ojo) {
  const cam = cabina(ojo.avance, ojo.t);
  const dist = Math.max(0, -cam.ojo[2]);
  c.save();
  c.beginPath();
  c.roundRect(x, y, s, s, 3);
  c.clip();
  const ax = x + s / 2;
  const ay = y + s * 0.86;
  const rumbo = 50 + Math.sin(ojo.t * 0.31) * 1.6;
  const R = s * 0.68;
  c.strokeStyle = "rgba(230,238,250,.6)";
  c.lineWidth = 1;
  for (const [r, a] of [
    [R, 0.75],
    [R * 0.5, 0.3],
  ] as const) {
    c.globalAlpha = a;
    c.beginPath();
    c.arc(ax, ay, r, -Math.PI * 0.84, -Math.PI * 0.16);
    c.stroke();
  }
  c.globalAlpha = 1;
  for (let g = -60; g <= 60; g += 5) {
    const v = Math.round(rumbo / 5) * 5 + g;
    const a = ((v - rumbo) * Math.PI) / 180 - Math.PI / 2;
    if (Math.abs(a + Math.PI / 2) > 1.05) continue;
    const l = v % 10 ? s * 0.02 : s * 0.036;
    c.beginPath();
    c.moveTo(ax + Math.cos(a) * R, ay + Math.sin(a) * R);
    c.lineTo(ax + Math.cos(a) * (R + l), ay + Math.sin(a) * (R + l));
    c.stroke();
    if (v % 30 === 0)
      rotulo(
        c,
        String(((v + 360) % 360) / 10),
        ax + Math.cos(a) * (R + s * 0.075),
        ay + Math.sin(a) * (R + s * 0.075),
        s * 0.055,
        "rgba(230,238,250,.9)",
        "center",
      );
  }
  const k = R / 2600;
  c.save();
  c.translate(ax, ay);
  c.rotate(((50 - rumbo) * Math.PI) / 180);
  c.translate((cam.ojo[0] * -1.2 * s) / 200, 0);
  c.setLineDash([4, 4]);
  c.strokeStyle = "rgba(230,238,250,.8)";
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(0, -dist * k);
  c.stroke();
  c.setLineDash([]);
  c.strokeStyle = "#7df0a4";
  c.lineWidth = 1.6;
  c.strokeRect(-s * 0.012, -dist * k - s * 0.16, s * 0.024, s * 0.16);
  for (const n of CORTES_APROX) {
    const d = (dist + zDeItem(n)) * k;
    if (d < 4) continue;
    c.strokeStyle = ORO;
    c.beginPath();
    c.moveTo(-s * 0.03, -d);
    c.lineTo(s * 0.03, -d);
    c.stroke();
  }
  c.restore();
  c.strokeStyle = "#ffd25a";
  c.lineWidth = Math.max(1.6, s * 0.013);
  c.beginPath();
  c.moveTo(ax, ay - s * 0.045);
  c.lineTo(ax, ay + s * 0.05);
  c.moveTo(ax - s * 0.05, ay);
  c.lineTo(ax + s * 0.05, ay);
  c.moveTo(ax - s * 0.022, ay + s * 0.042);
  c.lineTo(ax + s * 0.022, ay + s * 0.042);
  c.stroke();
  rotulo(
    c,
    `${(dist / 1852).toFixed(1)} NM`,
    x + s * 0.95,
    y + s * 0.07,
    s * 0.06,
    "#7df0a4",
    "right",
    700,
  );
  rotulo(c, "RWY 05", x + s * 0.05, y + s * 0.07, s * 0.06, "rgba(230,238,250,.85)");
  c.restore();
}

function radar(c: C, x: number, y: number, w: number, h: number, t: number, n: number) {
  c.save();
  c.beginPath();
  c.roundRect(x, y, w, h, 3);
  c.clip();
  const g = c.createRadialGradient(x + w * 0.5, y + h * 0.5, 0, x + w * 0.5, y + h * 0.5, w * 0.62);
  g.addColorStop(0, "#0b3a4a");
  g.addColorStop(1, "#04141f");
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
  const ax = x + w * 0.56;
  const ay = y + h * 0.42;
  const R = w * 0.74;
  c.strokeStyle = rgba(CIAN, 0.22);
  c.lineWidth = 1;
  for (let i = 1; i <= 5; i++) {
    c.beginPath();
    c.arc(ax, ay, (R * i) / 5, 0, TAU);
    c.stroke();
  }
  const barrido = t * 1.15;
  c.save();
  c.globalCompositeOperation = "lighter";
  const cg = c.createConicGradient(barrido - 1.3, ax, ay);
  cg.addColorStop(0, rgba(CIAN, 0));
  cg.addColorStop(1.3 / TAU, rgba(CIAN, 0.34));
  cg.addColorStop(1.3 / TAU + 0.001, rgba(CIAN, 0));
  c.fillStyle = cg;
  c.beginPath();
  c.arc(ax, ay, R, 0, TAU);
  c.fill();
  c.restore();
  const dir = [Math.cos(2.35), Math.sin(2.35)] as const;
  c.strokeStyle = rgba("#ffffff", 0.85);
  c.lineWidth = 2.4;
  c.beginPath();
  c.moveTo(ax, ay);
  c.lineTo(ax - dir[0] * w * 0.09, ay - dir[1] * w * 0.09);
  c.stroke();
  c.setLineDash([3, 5]);
  c.strokeStyle = rgba(CIAN, 0.6);
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(ax, ay);
  c.lineTo(ax + dir[0] * R, ay + dir[1] * R);
  c.stroke();
  c.setLineDash([]);
  for (let i = 0; i < n; i++) {
    const { z, s } = enFinal(t, n, i);
    const d = -z;
    if (d < 0) continue;
    const q = (d / 22500) * w * 0.9;
    const px = ax + dir[0] * q;
    const py = ay + dir[1] * q;
    const fase = (((barrido - 2.35) % TAU) + TAU) % TAU;
    const a = 0.55 + 0.45 * Math.exp(-fase * 1.1);
    c.globalAlpha = a * Math.min(1, s / 900);
    c.fillStyle = ORO;
    c.beginPath();
    c.arc(px, py, Math.max(2, w * 0.013), 0, TAU);
    c.fill();
    if (q < w * 0.62 && i % 2 === 0) {
      c.strokeStyle = rgba(ORO, 0.7);
      c.beginPath();
      c.moveTo(px + 4, py + 3);
      c.lineTo(px + w * 0.05, py + w * 0.035);
      c.stroke();
    }
  }
  c.globalAlpha = 1;
  c.restore();
}

export interface ParamsPantallas {
  ojo: Ojo;
  aviones: number;
}

export const pantallasCabina: SceneMaker<ParamsPantallas> = () => ({
  draw({ c, w, h }: Frame, { ojo }) {
    const s = Math.min(h - 26, (w - 52) / 2);
    const y = (h - s) / 2;
    const x0 = w - s * 2 - 42;
    for (const [x, f] of [
      [x0, horizonte],
      [x0 + s + 30, navegacion],
    ] as const) {
      marcoPantalla(c, x, y, s, s);
      f(c, x, y, s, ojo);
      const g = c.createLinearGradient(x, y, x + s, y + s);
      g.addColorStop(0, "rgba(255,255,255,.07)");
      g.addColorStop(0.42, "rgba(255,255,255,0)");
      c.fillStyle = g;
      c.fillRect(x, y, s, s);
    }
  },
});

export const pantallasTorre: SceneMaker<ParamsPantallas> = () => ({
  draw({ c, w, h }: Frame, { ojo, aviones }) {
    const s = Math.min(h - 26, (w - 52) / 1.62);
    const y = (h - s) / 2;
    const a = s * 1.5;
    const x = w - a - 12;
    marcoPantalla(c, x, y, a, s);
    radar(c, x, y, a, s, ojo.t, aviones);
    rotulo(c, "FINAL", x + 10, y + 13, Math.max(9, s * 0.062), rgba(CIAN, 0.9));
    rotulo(c, String(aviones), x + 10, y + 13 + s * 0.13, s * 0.14, "#ffffff", "left", 700);
  },
});

export interface ParamsGuias {
  ojo: Ojo;
  nombres: readonly { n: number; nombre: string; items: number }[];
  activa: number;
  mesa: number;
  minX: number;
  corto: boolean;
  aviones: number;
}

const CORTOS = ["Radio", "Imágenes", "Situaciones"];

export const guias: SceneMaker<ParamsGuias> = () => {
  let a = 0;
  let b = 0;
  return {
    draw({ c, w, h, dt }: Frame, { ojo, nombres, activa, mesa, minX, corto, aviones }) {
      if (!ojo.base) return;
      b = lerp(b, ojo.k > 0.99 ? 1 : 0, Math.min(1, dt * (ojo.k > 0.99 ? 1.2 : 9)));
      let previa = Infinity;
      if (b > 0.02 && !corto)
        for (let i = 0; i < aviones; i++) {
          const v = enFinal(ojo.t, aviones, i);
          if (v.z > 260) continue;
          const p = proyectar(ojo.base, [0, v.y, v.z], w, h, ojo.centro, ojo.lado);
          if (p.z < 60 || p.x < minX || p.x > w - 20 || Math.abs(p.x - previa) < 15) continue;
          previa = p.x;
          const orden = Math.min(aviones, Math.floor((300 - v.z) / 1500) + 1);
          c.globalAlpha = b * clamp(v.s / 900) * clamp((260 - v.z) / 500);
          c.strokeStyle = rgba(ORO, 0.7);
          c.lineWidth = 1;
          c.beginPath();
          c.moveTo(p.x, p.y - 7);
          c.lineTo(p.x, p.y - 21);
          c.stroke();
          rotulo(c, String(orden), p.x, p.y - 30, 13, ORO, "center", 600);
        }
      c.globalAlpha = 1;
      a = lerp(a, ojo.k < 0.02 ? 1 : 0, Math.min(1, dt * (ojo.k < 0.02 ? 1.6 : 9)));
      if (a < 0.01) return;
      let desde = 0;
      nombres.forEach((s, i) => {
        const m = desde + s.items / 2 + 0.5;
        desde += s.items;
        const p = proyectar(
          ojo.base!,
          [i % 2 ? 24 : -24, 4, zDeItem(m)],
          w,
          h,
          ojo.centro,
          ojo.lado,
        );
        if (p.z < 60 || p.y > h * mesa - 26) return;
        const izq = i % 2 === 0;
        const k = clamp(a * 1.6 - i * 0.25);
        const largo = (corto ? 46 : Math.min(w * 0.13, 150)) * k;
        const x2 = p.x + (izq ? -largo : largo);
        if (x2 < minX) return;
        const on = activa === s.n;
        c.globalAlpha = k * (activa && !on ? 0.4 : 1);
        c.strokeStyle = rgba(on ? "#ffd98a" : ORO, on ? 1 : 0.6);
        c.lineWidth = on ? 1.6 : 1;
        c.beginPath();
        c.moveTo(p.x, p.y);
        c.lineTo(x2, p.y);
        c.stroke();
        c.font = `600 13px Manrope, sans-serif`;
        c.textAlign = izq ? "right" : "left";
        c.textBaseline = "alphabetic";
        c.shadowColor = "rgba(0,0,0,.9)";
        c.shadowBlur = 6;
        c.fillStyle = on ? "#ffe6b0" : "rgba(244,246,251,.94)";
        c.fillText(corto ? CORTOS[i]! : s.nombre, x2 + (izq ? -8 : 8), p.y - 1);
        c.font = `500 12px ${MONO}`;
        c.fillStyle = rgba(ORO, 0.95);
        c.fillText(`${s.items} ítems`, x2 + (izq ? -8 : 8), p.y + 14);
        c.shadowBlur = 0;
      });
      c.globalAlpha = 1;
    },
  };
};
