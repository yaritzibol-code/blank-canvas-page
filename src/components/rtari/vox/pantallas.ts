import { TAU, clamp, lerp, rgba, type Frame, type SceneMaker } from "@/components/mp/motion/engine";
import type { Ojo } from "./ojo";
import { cabina, proyectar } from "./camara";
import { CORTES_APROX, enFinal, zDeItem } from "./mundo";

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

function horizonte(c: C, w: number, h: number, ojo: Ojo) {
  const cam = cabina(ojo.avance, ojo.t);
  const alto = cam.ojo[1];
  const dist = -cam.ojo[2];
  const s = h;
  const ax = w * 0.475;
  const ay = h * 0.5;
  const rx = w * 0.235;
  const ry = h * 0.35;
  const cabeceo = 2.4 + Math.sin(ojo.t * 0.47) * 0.35;
  const grado = s * 0.0165;
  c.fillStyle = "#01040a";
  c.fillRect(0, 0, w, h);
  c.save();
  c.beginPath();
  c.roundRect(ax - rx, ay - ry, rx * 2, ry * 2, s * 0.06);
  c.clip();
  c.translate(ax, ay);
  c.rotate(-cam.ladeo * 5);
  const y0 = cabeceo * grado;
  const cielo = c.createLinearGradient(0, y0 - ry * 1.4, 0, y0);
  cielo.addColorStop(0, "#0c4fa3");
  cielo.addColorStop(1, "#2f8ae0");
  c.fillStyle = cielo;
  c.fillRect(-w, y0 - s * 2, w * 2, s * 2);
  const tierra = c.createLinearGradient(0, y0, 0, y0 + ry * 1.4);
  tierra.addColorStop(0, "#8a5a2b");
  tierra.addColorStop(1, "#4d3015");
  c.fillStyle = tierra;
  c.fillRect(-w, y0, w * 2, s * 2);
  c.fillStyle = "#f4f8ff";
  c.fillRect(-w, y0 - 0.8, w * 2, 1.6);
  for (let g = -20; g <= 20; g += 2.5) {
    if (!g) continue;
    const y = y0 - g * grado;
    if (Math.abs(y) > ry * 0.78) continue;
    const l = g % 10 === 0 ? s * 0.105 : g % 5 === 0 ? s * 0.06 : s * 0.028;
    c.fillRect(-l, y - 0.6, l * 2, 1.2);
    if (g % 10 === 0) {
      rotulo(c, String(Math.abs(g)), -l - s * 0.018, y, s * 0.045, "#f4f8ff", "right", 600);
      rotulo(c, String(Math.abs(g)), l + s * 0.018, y, s * 0.045, "#f4f8ff", "left", 600);
    }
  }
  c.strokeStyle = "#f4f8ff";
  c.fillStyle = "#f4f8ff";
  c.lineWidth = 1.2;
  const rb = ry * 0.86;
  for (const g of [-45, -30, -20, -10, 10, 20, 30, 45]) {
    const a = ((g - 90) * Math.PI) / 180;
    const l = Math.abs(g) === 30 ? s * 0.04 : s * 0.022;
    c.beginPath();
    c.moveTo(Math.cos(a) * rb, Math.sin(a) * rb);
    c.lineTo(Math.cos(a) * (rb + l), Math.sin(a) * (rb + l));
    c.stroke();
  }
  c.beginPath();
  c.moveTo(0, -rb);
  c.lineTo(-s * 0.018, -rb - s * 0.03);
  c.lineTo(s * 0.018, -rb - s * 0.03);
  c.fill();
  c.restore();
  c.fillStyle = "#ffd25a";
  c.beginPath();
  c.moveTo(ax, ay - rb + 1);
  c.lineTo(ax - s * 0.02, ay - rb + s * 0.034);
  c.lineTo(ax + s * 0.02, ay - rb + s * 0.034);
  c.fill();
  c.lineWidth = Math.max(2.4, s * 0.02);
  for (const [color, ancho] of [
    ["#0a0a0a", 2.4],
    ["#ffd25a", 0],
  ] as const) {
    c.strokeStyle = color;
    c.lineWidth = Math.max(2, s * 0.016) + ancho;
    c.beginPath();
    c.moveTo(ax - s * 0.24, ay);
    c.lineTo(ax - s * 0.1, ay);
    c.lineTo(ax - s * 0.1, ay + s * 0.04);
    c.moveTo(ax + s * 0.24, ay);
    c.lineTo(ax + s * 0.1, ay);
    c.lineTo(ax + s * 0.1, ay + s * 0.04);
    c.moveTo(ax - 2, ay);
    c.lineTo(ax + 2, ay);
    c.stroke();
  }

  const cinta = (cx: number, an: number, v: number, paso: number, cada: number, izq: boolean) => {
    c.save();
    c.beginPath();
    c.rect(cx, h * 0.13, an, h * 0.74);
    c.clip();
    c.fillStyle = "rgba(120,140,170,.2)";
    c.fillRect(cx, 0, an, h);
    const px = s * 0.1;
    const b = Math.floor(v / paso);
    for (let i = b - 6; i <= b + 6; i++) {
      const yy = ay - (i * paso - v) * (px / paso);
      c.fillStyle = "rgba(230,238,250,.8)";
      c.fillRect(izq ? cx + an - s * 0.035 : cx, yy, s * 0.035, 1.1);
      if (i % cada === 0 && i >= 0)
        rotulo(
          c,
          String(i * paso),
          izq ? cx + an - s * 0.05 : cx + s * 0.05,
          yy,
          s * 0.056,
          "rgba(230,238,250,.9)",
          izq ? "right" : "left",
        );
    }
    c.restore();
    c.fillStyle = "#02060d";
    c.strokeStyle = "rgba(255,255,255,.85)";
    c.lineWidth = 1.2;
    c.beginPath();
    c.rect(cx - 1, ay - s * 0.055, an + 2, s * 0.11);
    c.fill();
    c.stroke();
    rotulo(c, String(Math.round(v)), cx + an / 2, ay + 0.5, s * 0.076, "#7df0a4", "center", 700);
  };
  cinta(w * 0.035, w * 0.155, 138 + Math.sin(ojo.t * 0.6) * 2.2, 5, 2, true);
  cinta(w * 0.785, w * 0.18, Math.max(0, alto * 3.28), 20, 2, false);

  const senda = clamp((alto - (9 + Math.max(0, dist + 120) * 0.072)) / 5, -1, 1);
  const eje = clamp(cam.ojo[0] / 14, -1, 1);
  const gx = w * 0.748;
  const ly = h * 0.91;
  c.strokeStyle = "rgba(230,238,250,.75)";
  c.lineWidth = 1;
  for (const k of [-2, -1, 1, 2]) {
    c.beginPath();
    c.arc(ax + k * s * 0.09, ly, s * 0.012, 0, TAU);
    c.stroke();
    c.beginPath();
    c.arc(gx, ay + k * s * 0.12, s * 0.012, 0, TAU);
    c.stroke();
  }
  c.fillStyle = "#e58cff";
  for (const [x, y] of [
    [ax - eje * s * 0.16, ly],
    [gx, ay + senda * s * 0.2],
  ] as const) {
    const k = s * 0.024;
    c.beginPath();
    c.moveTo(x, y - k);
    c.lineTo(x + k, y);
    c.lineTo(x, y + k);
    c.lineTo(x - k, y);
    c.fill();
  }
  rotulo(c, "ILS", ax, h * 0.07, s * 0.062, "#7df0a4", "center", 700);
  rotulo(c, "SPD", w * 0.112, h * 0.07, s * 0.05, "#5fd4e6", "center", 600);
  rotulo(c, "ALT", w * 0.875, h * 0.07, s * 0.05, "#5fd4e6", "center", 600);
}

function navegacion(c: C, w: number, h: number, ojo: Ojo) {
  const s = h;
  const x = (w - s) / 2;
  const y = 0;
  const cam = cabina(ojo.avance, ojo.t);
  const dist = Math.max(0, -cam.ojo[2]);
  c.fillStyle = "#01040a";
  c.fillRect(0, 0, w, h);
  c.save();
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
  rotulo(c, "RWY 05", s * 0.05, y + s * 0.07, s * 0.064, "rgba(230,238,250,.85)");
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

function reflejo(c: C, w: number, h: number) {
  const g = c.createLinearGradient(0, 0, w * 0.8, h);
  g.addColorStop(0, "rgba(200,220,255,.08)");
  g.addColorStop(0.45, "rgba(200,220,255,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}

export const vueloPrimario: SceneMaker<ParamsPantallas> = () => ({
  draw({ c, w, h }: Frame, { ojo }) {
    horizonte(c, w, h, ojo);
    reflejo(c, w, h);
  },
});

export const mapa: SceneMaker<ParamsPantallas> = () => ({
  draw({ c, w, h }: Frame, { ojo }) {
    navegacion(c, w, h, ojo);
    reflejo(c, w, h);
  },
});

export const vigilancia: SceneMaker<ParamsPantallas> = () => ({
  draw({ c, w, h }: Frame, { ojo, aviones }) {
    radar(c, 0, 0, w, h, ojo.t, aviones);
    const x = h * 0.08;
    const n = String(aviones);
    rotulo(c, n, x, h * 0.15, h * 0.18, "#ffffff", "left", 600);
    const an = c.measureText(n).width;
    c.font = `600 ${Math.max(11, h * 0.072)}px Manrope, sans-serif`;
    c.fillStyle = "rgba(210,240,248,.92)";
    c.fillText("preguntas en final", x + an + h * 0.05, h * 0.155);
    reflejo(c, w, h);
  },
});

export interface ParamsGuias {
  ojo: Ojo;
  nombres: readonly { n: number; nombre: string; items: number }[];
  activa: number;
  mesa: number;
  minX: number;
  corto: boolean;
}

const CORTOS = ["Comprensión", "Imágenes", "Situaciones"];

export const guias: SceneMaker<ParamsGuias> = () => {
  let a = 0;
  return {
    draw({ c, w, h, dt }: Frame, { ojo, nombres, activa, mesa, minX, corto }) {
      if (!ojo.base) return;
      a = lerp(a, ojo.k < 0.02 ? 1 : 0, Math.min(1, dt * (ojo.k < 0.02 ? 1.6 : 9)));
      if (a < 0.01 || w < 1000) return;
      let desde = 0;
      const piso = h * mesa - 30;
      const puntos = nombres.map((s, i) => {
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
        return { ...p, y: Math.min(p.y, piso) };
      });
      if (puntos[0] && puntos[2]) puntos[2].y = Math.min(puntos[2].y, puntos[0].y - 40);
      nombres.forEach((s, i) => {
        const p = puntos[i]!;
        if (p.z < 60) return;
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
