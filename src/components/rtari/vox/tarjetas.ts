import {
  TAU,
  clamp,
  inOut,
  outCubic,
  rgba,
  type Frame,
  type SceneMaker,
} from "@/components/mp/motion/engine";

const MONO = '"JetBrains Mono", monospace';
const CIAN = "#8be6f5";
const ORO = "#ebd6a2";
const AMBAR = "#ffc766";

function etiqueta(
  c: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  a: number,
  w: number,
) {
  c.globalAlpha = a;
  c.font = "600 13px Manrope, sans-serif";
  const an = c.measureText(s).width + 18;
  const px = clamp(x, 10, w - an - 10);
  c.fillStyle = "rgba(4,11,24,.88)";
  c.beginPath();
  c.roundRect(px, y, an, 25, 4);
  c.fill();
  c.fillStyle = ORO;
  c.textAlign = "left";
  c.textBaseline = "middle";
  c.fillText(s, px + 9, y + 13);
  c.globalAlpha = 1;
}

export const mensajes: SceneMaker<null> = () => ({
  draw({ c, w, h, t }: Frame) {
    const iw = h * (1600 / 679);
    const x0 = (w - iw) / 2;
    const x = x0 + iw * 0.314;
    const y = h * 0.31;
    const an = iw * 0.379;
    const al = h * 0.374;
    const ciclo = 3.6;
    const n = Math.floor(t / ciclo) % 8;
    const u = (t % ciclo) / ciclo;
    const oye = u < 0.72;
    c.fillStyle = "rgba(2,18,24,.8)";
    c.beginPath();
    c.roundRect(x, y, an, al, 5);
    c.fill();
    const col = oye ? AMBAR : CIAN;
    c.shadowColor = col;
    c.shadowBlur = 8;
    c.fillStyle = col;
    c.font = `600 ${al * 0.17}px ${MONO}`;
    c.textBaseline = "middle";
    c.textAlign = "left";
    c.fillText(oye ? "RX" : "TX", x + an * 0.06, y + al * 0.18);
    c.textAlign = "right";
    c.fillText(`${n + 1}/8`, x + an * 0.94, y + al * 0.18);
    const barras = 34;
    for (let i = 0; i < barras; i++) {
      const v = oye
        ? Math.abs(Math.sin(i * 1.7 + t * 9) * Math.sin(i * 0.43 - t * 4.1)) *
          (0.35 + 0.65 * Math.abs(Math.sin(t * 2.3 + n)))
        : 0.05 + 0.5 * Math.abs(Math.sin(i * 0.9 - t * 7)) * Math.sin((i / barras) * Math.PI);
      const bh = Math.max(1.5, v * al * 0.42);
      c.fillRect(
        x + an * (0.06 + (0.88 * i) / barras),
        y + al * 0.54 - bh / 2,
        (an * 0.88) / barras - 1.6,
        bh,
      );
    }
    for (let i = 0; i < 8; i++) {
      c.globalAlpha = i < n ? 0.9 : i === n ? 0.5 + 0.5 * Math.sin(t * 6) : 0.22;
      c.fillRect(x + an * (0.06 + i * 0.1105), y + al * 0.86, an * 0.095, 2.4);
    }
    c.globalAlpha = 1;
    c.shadowBlur = 0;
  },
});

const PUNTOS = [
  { x: 0.52, y: 0.5, w: 0.52, h: 0.5, s: "Describe" },
  { x: 0.3, y: 0.62, w: 0.26, h: 0.32, s: "Deduce" },
  { x: 0.72, y: 0.42, w: 0.3, h: 0.36, s: "Opina" },
] as const;

export const mirada: SceneMaker<null> = () => ({
  draw({ c, w, h, t }: Frame) {
    const dura = 2.8;
    const i = Math.floor(t / dura) % 3;
    const k = inOut(clamp((t % dura) / 0.8));
    const a = PUNTOS[(i + 2) % 3]!;
    const b = PUNTOS[i]!;
    const m = (p: number, q: number) => p + (q - p) * k;
    const x = m(a.x, b.x) * w;
    const y = m(a.y, b.y) * h;
    const an = (m(a.w, b.w) * w) / 2;
    const al = (m(a.h, b.h) * h) / 2;
    c.fillStyle = "rgba(3,8,19,.42)";
    c.beginPath();
    c.rect(0, 0, w, h);
    c.rect(x - an, y - al, an * 2, al * 2);
    c.fill("evenodd");
    c.strokeStyle = ORO;
    c.lineWidth = 2;
    const l = 15;
    c.beginPath();
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      const px = x + sx * an;
      const py = y + sy * al;
      c.moveTo(px - sx * l, py);
      c.lineTo(px, py);
      c.lineTo(px, py - sy * l);
    }
    c.stroke();
    etiqueta(c, b.s, x - an, y - al - 31 < 6 ? y - al + 7 : y - al - 31, k, w);
  },
});

const TURNOS = ["Reportas", "Respondes", "Aclaras"] as const;

export const enlace: SceneMaker<null> = () => ({
  draw({ c, w, h, t }: Frame) {
    const dura = 2.6;
    const i = Math.floor(t / dura) % 3;
    const u = (t % dura) / dura;
    const ida = i !== 1;
    const A = { x: w * 0.655, y: h * 0.72 };
    const B = { x: w * 0.29 + Math.sin(t * 0.4) * 3, y: h * 0.27 };
    const o = ida ? B : A;
    const d = ida ? A : B;
    c.save();
    c.globalCompositeOperation = "lighter";
    const cx = (A.x + B.x) / 2 - w * 0.02;
    const cy = Math.min(A.y, B.y) - h * 0.14;
    const en = (k: number) => ({
      x: (1 - k) * (1 - k) * o.x + 2 * (1 - k) * k * cx + k * k * d.x,
      y: (1 - k) * (1 - k) * o.y + 2 * (1 - k) * k * cy + k * k * d.y,
    });
    c.strokeStyle = rgba(ORO, 0.35);
    c.lineWidth = 1.2;
    c.setLineDash([3, 6]);
    c.beginPath();
    c.moveTo(o.x, o.y);
    c.quadraticCurveTo(cx, cy, d.x, d.y);
    c.stroke();
    c.setLineDash([]);
    const col = ida ? AMBAR : "#5fd4e6";
    const cab = outCubic(clamp(u / 0.6));
    for (let j = 0; j < 22; j++) {
      const k = cab - j * 0.016;
      if (k < 0 || u > 0.8) continue;
      const p = en(k);
      const tx = Math.sin(j * 1.25 - t * 14) * 5 * (1 - j / 22);
      c.fillStyle = rgba(col, (1 - j / 22) * 0.95);
      c.beginPath();
      c.arc(p.x, p.y + tx, 2.5 - j * 0.07, 0, TAU);
      c.fill();
    }
    for (const [p, on] of [
      [o, u < 0.55],
      [d, u > 0.5],
    ] as const)
      if (on)
        for (let j = 0; j < 3; j++) {
          const r = ((t * 1.1 + j / 3) % 1) * 30;
          c.strokeStyle = rgba(col, (1 - r / 30) * 0.7);
          c.lineWidth = 1.4;
          c.beginPath();
          c.arc(p.x, p.y, r, 0, TAU);
          c.stroke();
        }
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(B.x, B.y, 3.2, 0, TAU);
    c.fill();
    c.restore();
    etiqueta(c, TURNOS[i]!, w * 0.5, h * 0.09, clamp(u * 6) * clamp((1 - u) * 6), w);
  },
});

export interface ParamsBarrido {
  areas: readonly string[];
}

export const barrido: SceneMaker<ParamsBarrido> = () => ({
  draw({ c, w, h, t }: Frame, { areas }) {
    const x = w / 2;
    const y = h / 2;
    const chico = w < 480;
    const R = chico ? Math.min(w * 0.47, h * 0.47) : Math.min(w * 0.36, h * 0.42);
    c.save();
    c.beginPath();
    c.arc(x, y, R, 0, TAU);
    const g = c.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, "#0d4152");
    g.addColorStop(1, "#04131f");
    c.fillStyle = g;
    c.fill();
    c.clip();
    c.strokeStyle = rgba("#5fd4e6", 0.24);
    for (let i = 1; i < 5; i++) {
      c.beginPath();
      c.arc(x, y, (R * i) / 5, 0, TAU);
      c.stroke();
    }
    c.beginPath();
    areas.forEach((_, i) => {
      const a = -Math.PI / 2 + (i * TAU) / areas.length;
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R);
    });
    c.stroke();
    const b = t * 1.05;
    const cg = c.createConicGradient(b - 1.5, x, y);
    cg.addColorStop(0, rgba("#5fd4e6", 0));
    cg.addColorStop(1.5 / TAU, rgba("#5fd4e6", 0.5));
    cg.addColorStop(1.5 / TAU + 0.002, rgba("#5fd4e6", 0));
    c.fillStyle = cg;
    c.fillRect(x - R, y - R, R * 2, R * 2);
    c.restore();
    c.strokeStyle = rgba(ORO, 0.75);
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(x, y, R, 0, TAU);
    c.stroke();
    areas.forEach((n, i) => {
      const a = -Math.PI / 2 + (i * TAU) / areas.length;
      const f = (((b - a) % TAU) + TAU) % TAU;
      const k = Math.exp(-f * 0.75);
      const px = x + Math.cos(a) * R * 0.68;
      const py = y + Math.sin(a) * R * 0.68;
      c.fillStyle = rgba(ORO, 0.35 + k * 0.65);
      c.beginPath();
      c.arc(px, py, 4 + k * 3, 0, TAU);
      c.fill();
      c.strokeStyle = rgba(ORO, k * 0.8);
      c.beginPath();
      c.arc(px, py, 6 + (1 - k) * 26, 0, TAU);
      c.stroke();
      const lx = chico ? px : x + Math.cos(a) * (R + 16);
      const ly = chico ? py + 19 : y + Math.sin(a) * (R + 18);
      c.font = `600 ${chico ? 12.5 : 14}px Manrope, sans-serif`;
      c.textAlign =
        chico || Math.abs(Math.cos(a)) < 0.1 ? "center" : Math.cos(a) > 0 ? "left" : "right";
      c.textBaseline = "middle";
      c.fillStyle = `rgba(244,246,251,${0.55 + k * 0.45})`;
      c.fillText(n, lx, ly);
    });
  },
});

export interface ParamsReceptor {
  estado: "recibe" | "fin" | "espera";
  nivel: () => number;
}

const LETRERO = { recibe: "RECIBIENDO", fin: "FIN DE MENSAJE", espera: "EN ESPERA" } as const;

export const receptor: SceneMaker<ParamsReceptor> = () => {
  const cola = new Array<number>(56).fill(0);
  let reloj = 0;
  return {
    draw({ c, w, h, t, dt }: Frame, { estado, nivel }) {
      const iw = h * (1600 / 679);
      const x = (w - iw) / 2 + iw * 0.314;
      const y = h * 0.31;
      const an = iw * 0.379;
      const al = h * 0.374;
      reloj += dt;
      while (reloj > 0.045) {
        reloj -= 0.045;
        cola.shift();
        cola.push(estado === "recibe" ? nivel() : 0);
      }
      const col = estado === "recibe" ? AMBAR : CIAN;
      c.fillStyle = "rgba(2,16,22,.86)";
      c.beginPath();
      c.roundRect(x, y, an, al, 6);
      c.fill();
      c.shadowColor = col;
      c.shadowBlur = 9;
      c.fillStyle = col;
      c.globalAlpha = estado === "recibe" ? 0.75 + 0.25 * Math.sin(t * 7) : 0.9;
      c.font = `600 ${Math.max(11, al * 0.115)}px ${MONO}`;
      c.textAlign = "left";
      c.textBaseline = "middle";
      c.fillText(LETRERO[estado], x + an * 0.055, y + al * 0.17);
      c.globalAlpha = 1;
      const paso = (an * 0.89) / cola.length;
      cola.forEach((v, i) => {
        const bh = Math.max(2, (1 - Math.exp(-v * 1.35)) * al * 0.58);
        c.globalAlpha = 0.35 + (0.65 * i) / cola.length;
        c.fillRect(
          x + an * 0.055 + i * paso,
          y + al * 0.6 - bh / 2,
          Math.max(1.6, paso * 0.55),
          bh,
        );
      });
      c.globalAlpha = 1;
      c.shadowBlur = 0;
    },
  };
};
