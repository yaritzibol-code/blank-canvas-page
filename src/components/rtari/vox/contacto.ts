import { TAU, clamp, lerp, rgba, type Frame, type SceneMaker } from "@/components/mp/motion/engine";

export type Turno = "conectando" | "sinodal" | "alumno" | "procesando" | "espera" | "cerrando";

export interface ParamsContacto {
  turno: Turno;
  nivel: number;
}

const COLOR: Record<Turno, string> = {
  conectando: "#c7d3e6",
  sinodal: "#ffc766",
  alumno: "#6fe0a8",
  procesando: "#5fd4e6",
  espera: "#6fe0a8",
  cerrando: "#c7d3e6",
};

export const contacto: SceneMaker<ParamsContacto> = () => {
  let amp = 0;
  let fase = 0;
  let suave = 0;
  let voz = 0;
  return {
    draw({ c, w, h, t, dt }: Frame, { turno, nivel }) {
      const col = COLOR[turno];
      const m = Math.min(130, w * 0.17);
      const A = { x: m, y: h * (w < 480 ? 0.31 : 0.36) };
      const B = { x: w < 480 ? w - m : w * 0.84, y: h * (w < 480 ? 0.31 : 0.36) };
      voz = lerp(voz, 0.35 + 0.65 * Math.abs(Math.sin(t * 2.7) * Math.sin(t * 6.1 + 1)), dt * 10);
      suave = lerp(suave, clamp(nivel * 1.5), Math.min(1, dt * 14));
      const meta =
        turno === "sinodal"
          ? voz
          : turno === "alumno"
            ? 0.1 + suave * 0.95
            : turno === "procesando"
              ? 0.12
              : 0.035;
      amp = lerp(amp, meta, Math.min(1, dt * 9));
      const dir = turno === "alumno" || turno === "espera" ? -1 : 1;
      fase += dt * dir * (turno === "sinodal" || turno === "alumno" ? 9 : 3);

      const x0 = A.x + 44;
      const x1 = B.x - 44;
      const largo = x1 - x0;
      const onda = largo < 300 ? 0.5 : 1;
      c.save();
      c.globalCompositeOperation = "lighter";
      for (let k = 0; k < 4; k++) {
        c.beginPath();
        for (let x = 0; x <= largo; x += 1.5) {
          const u = x / largo;
          const env = Math.pow(Math.sin(u * Math.PI), 0.7);
          const y =
            Math.sin(u * (17 + k * 3) * onda - fase * (1 + k * 0.13)) *
            Math.sin(u * (6 + k) * onda - fase * 0.45 + k) *
            env *
            amp *
            h *
            (w < 480 ? 0.19 : 0.3);
          if (x) c.lineTo(x0 + x, A.y + y);
          else c.moveTo(x0 + x, A.y + y);
        }
        c.strokeStyle = rgba(col, [0.95, 0.42, 0.24, 0.14][k]!);
        c.lineWidth = k ? 1.2 : 2.2;
        c.stroke();
      }
      if (turno === "procesando" || turno === "conectando" || turno === "cerrando")
        for (let i = 0; i < 3; i++) {
          const u = (t * 0.42 + i / 3) % 1;
          c.fillStyle = rgba(col, Math.sin(u * Math.PI) * 0.95);
          c.beginPath();
          c.arc(x0 + u * largo, A.y, 3.2, 0, TAU);
          c.fill();
        }
      const habla = turno === "sinodal" ? A : turno === "alumno" || turno === "espera" ? B : null;
      if (habla)
        for (let i = 0; i < 3; i++) {
          const u = (t * 0.7 + i / 3) % 1;
          const r = 34 + u * (w < 480 ? 5 : 6 + amp * 9);
          c.strokeStyle = rgba(col, (1 - u) * (turno === "espera" ? 0.35 : 0.7));
          c.lineWidth = 1.5;
          c.beginPath();
          c.arc(habla.x, habla.y, r, 0, TAU);
          c.stroke();
        }
      c.restore();
      for (const [p, on] of [
        [A, habla === A],
        [B, habla === B],
      ] as const) {
        const g = c.createRadialGradient(p.x - 8, p.y - 10, 0, p.x, p.y, 33);
        g.addColorStop(0, "#214a80");
        g.addColorStop(1, "#071429");
        c.fillStyle = g;
        c.strokeStyle = on ? col : "rgba(227,201,138,.55)";
        c.lineWidth = on ? 2.4 : 1.4;
        c.beginPath();
        c.arc(p.x, p.y, 33, 0, TAU);
        c.fill();
        c.stroke();
      }
      c.strokeStyle = "#f4f6fb";
      c.fillStyle = "#f4f6fb";
      c.lineWidth = 2;
      c.lineJoin = "round";
      c.beginPath();
      c.moveTo(A.x - 11, A.y - 9);
      c.lineTo(A.x + 11, A.y - 9);
      c.lineTo(A.x + 8, A.y);
      c.lineTo(A.x - 8, A.y);
      c.closePath();
      c.moveTo(A.x - 5, A.y);
      c.lineTo(A.x - 5, A.y + 15);
      c.moveTo(A.x + 5, A.y);
      c.lineTo(A.x + 5, A.y + 15);
      c.moveTo(A.x, A.y - 9);
      c.lineTo(A.x, A.y - 17);
      c.stroke();
      c.save();
      c.translate(B.x, B.y);
      c.scale(-1, 1);
      c.beginPath();
      c.moveTo(17, 0);
      c.quadraticCurveTo(14, -3, 8, -3);
      c.lineTo(3, -3);
      c.lineTo(-5, -14);
      c.lineTo(-9, -14);
      c.lineTo(-5, -3);
      c.lineTo(-11, -2.4);
      c.lineTo(-14, -7);
      c.lineTo(-17, -7);
      c.lineTo(-15, 0);
      c.lineTo(-17, 7);
      c.lineTo(-14, 7);
      c.lineTo(-11, 2.4);
      c.lineTo(-5, 3);
      c.lineTo(-9, 14);
      c.lineTo(-5, 14);
      c.lineTo(3, 3);
      c.lineTo(8, 3);
      c.quadraticCurveTo(14, 3, 17, 0);
      c.fill();
      c.restore();
      c.font = "600 14px Manrope, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.shadowColor = "rgba(0,0,0,.9)";
      c.shadowBlur = 6;
      c.fillText("Sinodal", A.x, A.y + (w < 480 ? 50 : 62));
      c.fillText("Tú", B.x, B.y + (w < 480 ? 50 : 62));
      c.shadowBlur = 0;
    },
  };
};
