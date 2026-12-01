/**
 * AON · Túnel 3D — renderizador de respaldo en Canvas 2D (sin WebGL).
 *
 * Proyección en perspectiva simple: un punto (x, y) del túnel a profundidad z
 * se dibuja en `centro + (p − cámara) · R · Z_CAM / (z + Z_CAM)`. La cámara
 * sigue a la nave casi por completo (mismo control «mouse-look» que la escena
 * 3D). Sólo se usa cuando no se puede crear un contexto WebGL.
 */
import { sectorCenterAt, TUNEL_SHIP_RADIUS, type TunelObstacle } from "@/modules/aon/tunel";
import { VIEW_DEPTH, type TunelFrame, type TunelRenderer } from "./types";

const Z_CAM = 1.2;
const RING_SPACING = 2;
/** Fracción del desplazamiento de la nave que sigue la cámara. */
const CAM_FOLLOW = 0.94;
const CAM_TAU = 0.07;
const HIT_FLASH_SEC = 0.4;
/** Retroceso al chocar: la escena se aleja un instante (fracción de escala). */
const RECOIL_K = 0.14;
const RECOIL_SEC = 0.6;

const CYAN = "#5fd4e6";
const GOLD = "#e3c98a";
const TEAL = "#3fc1b0";

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function createCanvas2DRenderer(
  canvas: HTMLCanvasElement,
  opts: { reducedMotion: boolean } = { reducedMotion: false },
): TunelRenderer {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible");
  const reduced = opts.reducedMotion;
  let w = 640;
  let h = 460;
  let ship = { x: w / 2, y: h / 2 };
  let camX = 0;
  let camY = 0;
  let firstFrame = true;
  let last = performance.now();
  let clock = 0;
  let recoilAt = -10;

  const render = (s: TunelFrame) => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const now = performance.now();
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    clock += dt;
    const sinceHit = s.t - s.hitAt;
    const hitK = sinceHit >= 0 && sinceHit < HIT_FLASH_SEC ? 1 - sinceHit / HIT_FLASH_SEC : 0;
    // Sacudida (sólo visual; no afecta la simulación ni se usa con movimiento reducido).
    const shakeX = hitK > 0 && !reduced ? (Math.random() * 2 - 1) * 7 * hitK : 0;
    const shakeY = hitK > 0 && !reduced ? (Math.random() * 2 - 1) * 7 * hitK : 0;
    const cx = w / 2 + shakeX;
    const cy = h / 2 + shakeY;
    const ra = clock - recoilAt;
    const recoil =
      ra >= 0 && ra < RECOIL_SEC
        ? RECOIL_K * (1 - ra / RECOIL_SEC) * (1 - ra / RECOIL_SEC) * (reduced ? 0.3 : 1)
        : 0;
    const R = Math.min(w, h) * 0.46 * (1 - recoil);
    // Cámara: sigue a la nave casi por completo, con un retardo corto.
    if (firstFrame) {
      camX = s.x * CAM_FOLLOW;
      camY = s.y * CAM_FOLLOW;
      firstFrame = false;
    }
    const ac = 1 - Math.exp(-dt / CAM_TAU);
    camX += (s.x * CAM_FOLLOW - camX) * ac;
    camY += (s.y * CAM_FOLLOW - camY) * ac;
    const scaleAt = (z: number) => (R * Z_CAM) / (z + Z_CAM);
    const proj = (x: number, y: number, z: number) => {
      const k = scaleAt(z);
      return { x: cx + (x - camX) * k, y: cy - (y - camY) * k, k };
    };

    // Fondo y resplandor en el punto de fuga.
    ctx.fillStyle = "#02070f";
    ctx.fillRect(0, 0, w, h);
    const vp = proj(0, 0, VIEW_DEPTH);
    const glow = ctx.createRadialGradient(vp.x, vp.y, 0, vp.x, vp.y, R * 0.9);
    glow.addColorStop(0, "rgba(95,212,230,0.20)");
    glow.addColorStop(1, "rgba(95,212,230,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Líneas longitudinales del túnel.
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(95,212,230,0.09)";
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const p0 = proj(Math.cos(a), Math.sin(a), 0.05);
      const p1 = proj(Math.cos(a), Math.sin(a), VIEW_DEPTH);
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
    }
    ctx.stroke();

    // Anillos concéntricos que avanzan con la nave.
    const first = RING_SPACING - (s.sPos % RING_SPACING);
    for (let z = first; z < VIEW_DEPTH; z += RING_SPACING) {
      const p = proj(0, 0, z);
      const a = 0.55 * (1 - z / VIEW_DEPTH);
      ctx.strokeStyle = `rgba(95,212,230,${a.toFixed(3)})`;
      ctx.lineWidth = Math.max(0.6, 2.2 * (1 - z / VIEW_DEPTH));
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.k, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Obstáculos de lejos a cerca.
    for (let i = s.obs.length - 1; i >= 0; i--) {
      const ob = s.obs[i];
      const z = ob.s - s.sPos;
      if (z <= 0.03 || z > VIEW_DEPTH) continue;
      const c = proj(0, 0, z);
      const r = c.k;
      const fade = clamp((VIEW_DEPTH - z) / 3, 0, 1);
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      for (const sec of ob.sectors) {
        const center = sectorCenterAt(sec, s.rotT);
        ctx.moveTo(c.x, c.y);
        ctx.arc(c.x, c.y, r, -(center + sec.aperture / 2), -(center - sec.aperture / 2));
        ctx.closePath();
      }
      for (const hole of ob.holes) {
        const hp = proj(hole.x, hole.y, z);
        ctx.moveTo(hp.x + hole.r * r, hp.y);
        ctx.arc(hp.x, hp.y, hole.r * r, 0, Math.PI * 2);
      }
      const wall = ctx.createRadialGradient(c.x, c.y, r * 0.1, c.x, c.y, r);
      wall.addColorStop(0, "rgba(14,52,72,0.92)");
      wall.addColorStop(1, "rgba(6,24,40,0.94)");
      ctx.fillStyle = wall;
      ctx.fill("evenodd");

      // Bordes neón: aro exterior, cuñas (cian fija · oro giratoria) y huecos.
      ctx.lineWidth = Math.max(1, 2.4 * (r / R));
      ctx.shadowBlur = 10;
      ctx.strokeStyle = "rgba(95,212,230,0.55)";
      ctx.shadowColor = CYAN;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.stroke();
      for (const sec of ob.sectors) {
        const center = sectorCenterAt(sec, s.rotT);
        const color = sec.omega !== 0 ? GOLD : CYAN;
        ctx.strokeStyle = color;
        ctx.shadowColor = color;
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.arc(c.x, c.y, r, -(center + sec.aperture / 2), -(center - sec.aperture / 2));
        ctx.closePath();
        ctx.stroke();
      }
      ob.holes.forEach((hole, j) => {
        const hp = proj(hole.x, hole.y, z);
        const color = j % 2 === 0 ? TEAL : CYAN;
        ctx.strokeStyle = color;
        ctx.shadowColor = color;
        ctx.beginPath();
        ctx.arc(hp.x, hp.y, hole.r * r, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.restore();
    }

    // Marco: oscurece fuera de la boca del túnel.
    const mouth = proj(0, 0, 0);
    ctx.fillStyle = "rgba(2,7,15,0.88)";
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.arc(mouth.x, mouth.y, R * 1.02, 0, Math.PI * 2);
    ctx.fill("evenodd");
    const passK = s.feedbackOn ? clamp(1 - (s.t - s.passAt) / 0.35, 0, 1) : 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle =
      passK > 0 ? `rgba(127,214,164,${(0.35 + 0.5 * passK).toFixed(3)})` : "rgba(95,212,230,0.35)";
    ctx.beginPath();
    ctx.arc(mouth.x, mouth.y, R * 1.02, 0, Math.PI * 2);
    ctx.stroke();

    // Tutorial: dónde cruzará la nave en la próxima compuerta.
    const next: TunelObstacle | undefined = s.obs[0];
    if (s.showGuide && next) {
      const z = next.s - s.sPos;
      if (z > 0.05 && z < VIEW_DEPTH) {
        const g = proj(s.x, s.y, z);
        ctx.strokeStyle = "rgba(244,246,250,0.5)";
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(g.x, g.y, Math.max(3, TUNEL_SHIP_RADIUS * g.k), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Nave: flecha con halo, inclinada según la velocidad lateral.
    const sp = proj(s.x, s.y, 0);
    ship = { x: sp.x - shakeX, y: sp.y - shakeY };
    const sk = R / 150;
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.strokeStyle = "rgba(244,246,250,0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, TUNEL_SHIP_RADIUS * R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(clamp(s.vx * 0.12, -0.5, 0.5));
    ctx.scale(sk, sk);
    ctx.shadowColor = hitK > 0 ? "#f0826e" : CYAN;
    ctx.shadowBlur = 16;
    ctx.fillStyle = hitK > 0 ? "#ffd2c8" : "#f4f6fa";
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(8.5, 9);
    ctx.lineTo(0, 4.5);
    ctx.lineTo(-8.5, 9);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = CYAN;
    ctx.beginPath();
    ctx.arc(0, 7.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Penalización visual del choque.
    if (hitK > 0) {
      ctx.fillStyle = `rgba(240,130,110,${(0.25 * hitK).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
  };

  return {
    kind: "canvas2d",
    resize(nw, nh) {
      w = nw;
      h = nh;
    },
    render,
    shipScreen: () => ship,
    gatePassed() {},
    gateHit() {
      recoilAt = clock;
    },
    dispose() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
