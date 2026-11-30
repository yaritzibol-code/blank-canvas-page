/**
 * AON · Túnel 3D (spec 5.8) — túnel en primera persona con Canvas 2D.
 *
 * Proyección en perspectiva simple: un punto (x, y) del túnel a profundidad z
 * se dibuja en `centro + (p − cámara) · R · Z_CAM / (z + Z_CAM)`. La cámara
 * sigue parcialmente a la nave (parallax). Los obstáculos nacen en el punto de
 * fuga y se acercan; al llegar al plano de la nave (z = 0) se comprueba con
 * `passesObstacle` si la nave cabe en la abertura (geometría en tunel.ts).
 *
 * Choque: se registra, parpadeo rojo + sacudida y frenada breve; el recorrido
 * nunca se detiene. Loop de paso fijo (120 Hz) para que el resultado no
 * dependa del refresco de pantalla.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import type { AonBreakdownRow, AonLevel, AonRunProps } from "@/modules/aon/types";
import { examLevelAt, examPhaseLabel, levelName } from "@/modules/aon/levels";
import { tallyRow } from "@/modules/aon/report";
import {
  buildTunelOutcome,
  clampShip,
  createTunelGenerator,
  openingOffset,
  passesObstacle,
  sectorCenterAt,
  tunelLevel,
  tutorialObstacle,
  TUNEL_KIND_LABEL,
  TUNEL_SHIP_RADIUS,
  TUNEL_TUTORIAL_SPEED,
  type TunelGenerator,
  type TunelObstacle,
  type TunelTally,
} from "@/modules/aon/tunel";
import { AonFrame, useElapsed, useExamClock, useInterruptions } from "@/components/aon/kit";
import { useGameLoop } from "@/components/compass/use-game-loop";
import "./tunel.css";

/** Profundidad visible (unidades de pista) y distancia de cámara al plano de la nave. */
const VIEW_DEPTH = 16;
const Z_CAM = 1.2;
const RING_SPACING = 2;
/** Fracción del desplazamiento de la nave que sigue la cámara. */
const CAM_FOLLOW = 0.25;
/** Velocidades de la nave (unidades de túnel / s). */
const KEY_SPEED = 2.0;
const POINTER_MAX_SPEED = 3.4;
const POINTER_TAU = 0.06;
/** Penalización de choque: multiplicador de velocidad y su recuperación. */
const HIT_SPEED_MUL = 0.5;
const HIT_RECOVER_TAU = 0.5;
const HIT_FLASH_SEC = 0.4;

const CYAN = "#5fd4e6";
const GOLD = "#e3c98a";
const TEAL = "#3fc1b0";

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
function clampLevel(n: number): AonLevel {
  return Math.max(1, Math.min(5, Math.round(n) || 1)) as AonLevel;
}

export function TunelExercise(props: AonRunProps) {
  const { mode, seed, onFinish, onQuit } = props;
  const isExam = mode === "exam";
  const isTutorial = mode === "tutorial";
  const feedbackOn = !isExam;
  const examTotal = props.examSec ?? (props.sessionSec > 0 ? props.sessionSec : 180);
  const sessionSec = props.sessionSec > 0 ? props.sessionSec : isTutorial ? 25 : 75;
  const fixedLevel: AonLevel = isTutorial ? 1 : clampLevel(props.level);
  const startLevel: AonLevel = isExam ? 1 : fixedLevel;

  const gen = useRef<TunelGenerator | null>(null);
  if (gen.current === null && !isTutorial) gen.current = createTunelGenerator(seed);

  const sim = useRef({
    t: 0,
    sPos: 0,
    speedMul: 1,
    level: startLevel,
    maxLevel: startLevel,
    x: 0,
    y: -0.45,
    vx: 0,
    target: null as { x: number; y: number } | null,
    obs: [] as TunelObstacle[],
    tutorialIdx: 0,
    hitAt: -10,
    passAt: -10,
    lastCollisionT: 0,
    longest: 0,
    hudKey: "",
  });
  const tally = useRef<TunelTally>({ encountered: 0, clean: 0, collisions: 0, offsetSum: 0 });
  const rows = useRef<AonBreakdownRow[]>([]);
  const keys = useRef(new Set<string>());
  const finished = useRef(false);
  const pausedRef = useRef(false);

  const [hud, setHud] = useState({ progress: 0, level: startLevel, passed: 0, collisions: 0 });
  const [paused, setPaused] = useState(false);
  const [done, setDone] = useState(false);

  const elapsed = useElapsed();
  const interruptions = useInterruptions();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 640, h: 460 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = Math.round(clamp(el.clientWidth, 260, 760));
      const h = Math.round(Math.max(240, Math.min(w * 0.72, window.innerHeight * 0.62)));
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    setDone(true);
    const s = sim.current;
    const longest = Math.max(s.longest, s.t - s.lastCollisionT);
    onFinish(
      buildTunelOutcome({
        tally: { ...tally.current },
        longestCleanSec: Math.round(longest * 10) / 10,
        durationSec: Math.round((isExam ? Math.min(examTotal, elapsed()) : s.t) * 10) / 10,
        levelReached: s.maxLevel,
        interruptions: interruptions.current,
        rows: [...rows.current]
          .sort((a, b) => (a.group === b.group ? 0 : a.group === "Nivel" ? -1 : 1))
          .map((r) => ({ ...r })),
      }),
    );
  }, [onFinish, isExam, examTotal, elapsed, interruptions]);

  const remaining = useExamClock(isExam ? examTotal : null, finish);

  const step = useCallback(
    (t: number, dt: number) => {
      if (finished.current) return;
      const s = sim.current;
      s.t = t;
      const lvl: AonLevel = isExam ? examLevelAt(elapsed() / examTotal) : fixedLevel;
      s.level = lvl;
      if (lvl > s.maxLevel) s.maxLevel = lvl;
      if (!isExam && t >= sessionSec) {
        finish();
        return;
      }

      // ── Nave ──
      const k = keys.current;
      const kx = (k.has("right") ? 1 : 0) - (k.has("left") ? 1 : 0);
      const ky = (k.has("up") ? 1 : 0) - (k.has("down") ? 1 : 0);
      const prevX = s.x;
      if (kx !== 0 || ky !== 0) {
        s.target = null;
        const n = Math.hypot(kx, ky);
        s.x += (kx / n) * KEY_SPEED * dt;
        s.y += (ky / n) * KEY_SPEED * dt;
      } else if (s.target) {
        const a = 1 - Math.exp(-dt / POINTER_TAU);
        let dx = (s.target.x - s.x) * a;
        let dy = (s.target.y - s.y) * a;
        const len = Math.hypot(dx, dy);
        const maxLen = POINTER_MAX_SPEED * dt;
        if (len > maxLen) {
          dx *= maxLen / len;
          dy *= maxLen / len;
        }
        s.x += dx;
        s.y += dy;
      }
      [s.x, s.y] = clampShip(s.x, s.y);
      s.vx = (s.x - prevX) / dt;

      // ── Avance ──
      const base = isTutorial ? TUNEL_TUTORIAL_SPEED : tunelLevel(lvl).speed;
      s.speedMul += (1 - s.speedMul) * (1 - Math.exp(-dt / HIT_RECOVER_TAU));
      s.sPos += base * s.speedMul * dt;

      // Rellena el recorrido visible.
      const tail = () => s.obs[s.obs.length - 1];
      while (s.obs.length === 0 || tail().s - s.sPos < VIEW_DEPTH) {
        const ob = isTutorial ? tutorialObstacle(s.tutorialIdx++) : gen.current!.next(lvl);
        s.obs.push(ob);
        if (s.obs.length > 64) break;
      }

      // ── Cruce del plano de la nave ──
      while (s.obs.length > 0 && s.obs[0].s <= s.sPos) {
        const ob = s.obs.shift()!;
        const ok = passesObstacle(ob, s.x, s.y, t);
        const off = ok ? Math.min(1, openingOffset(ob, s.x, s.y, t)) : 1;
        const tl = tally.current;
        tl.encountered++;
        tl.offsetSum += off;
        if (ok) {
          tl.clean++;
          s.passAt = t;
        } else {
          tl.collisions++;
          s.hitAt = t;
          s.speedMul = HIT_SPEED_MUL;
          s.longest = Math.max(s.longest, t - s.lastCollisionT);
          s.lastCollisionT = t;
        }
        tallyRow(rows.current, "Nivel", levelName(ob.level), ok);
        tallyRow(rows.current, "Obstáculo", TUNEL_KIND_LABEL[ob.kind], ok);
      }

      // ── HUD (re-render acotado) ──
      const progress = isExam ? 0 : Math.floor((t / sessionSec) * 100) / 100;
      const tl = tally.current;
      const hudKey = `${progress}|${lvl}|${tl.clean}|${tl.collisions}`;
      if (hudKey !== s.hudKey) {
        s.hudKey = hudKey;
        setHud({ progress, level: lvl, passed: tl.clean, collisions: tl.collisions });
      }
    },
    [isExam, isTutorial, elapsed, examTotal, fixedLevel, sessionSec, finish],
  );

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const { w, h } = size;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const s = sim.current;
    const sinceHit = s.t - s.hitAt;
    const hitK = sinceHit >= 0 && sinceHit < HIT_FLASH_SEC ? 1 - sinceHit / HIT_FLASH_SEC : 0;
    // Sacudida (sólo visual; no afecta la simulación).
    const shakeX = hitK > 0 ? (Math.random() * 2 - 1) * 7 * hitK : 0;
    const shakeY = hitK > 0 ? (Math.random() * 2 - 1) * 7 * hitK : 0;
    const cx = w / 2 + shakeX;
    const cy = h / 2 + shakeY;
    const R = Math.min(w, h) * 0.46;
    const camX = s.x * CAM_FOLLOW;
    const camY = s.y * CAM_FOLLOW;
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
        const center = sectorCenterAt(sec, s.t);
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
        const center = sectorCenterAt(sec, s.t);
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
        const color = j % 2 === 0 ? TEAL : GOLD;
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
    const passK = feedbackOn ? clamp(1 - (s.t - s.passAt) / 0.35, 0, 1) : 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle =
      passK > 0 ? `rgba(127,214,164,${(0.35 + 0.5 * passK).toFixed(3)})` : "rgba(95,212,230,0.35)";
    ctx.beginPath();
    ctx.arc(mouth.x, mouth.y, R * 1.02, 0, Math.PI * 2);
    ctx.stroke();

    // Tutorial: dónde cruzará la nave en la próxima compuerta.
    const next = s.obs[0];
    if (isTutorial && next) {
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
      ctx.fillStyle = `rgba(240,130,110,${(0.35 * hitK).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }, [size, feedbackOn, isTutorial]);

  useEffect(() => {
    draw();
  }, [draw, paused, done]);

  useGameLoop({
    running: !paused && !done,
    onStep: step,
    onFrame: draw,
    onHidden: () => {
      // Examen: no se pausa (el reloj sigue; la interrupción se cuenta aparte).
      if (!isExam && !finished.current) {
        pausedRef.current = true;
        setPaused(true);
      }
    },
  });

  useEffect(() => {
    if (done) return;
    const set = keys.current;
    const dirOf = (e: KeyboardEvent): string | null => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === "ArrowLeft" || k === "a" || e.code === "KeyA") return "left";
      if (k === "ArrowRight" || k === "d" || e.code === "KeyD") return "right";
      if (k === "ArrowUp" || k === "w" || e.code === "KeyW") return "up";
      if (k === "ArrowDown" || k === "s" || e.code === "KeyS") return "down";
      return null;
    };
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest("input,textarea,select,[contenteditable='true']")
      ) {
        return;
      }
      const d = dirOf(e);
      if (!d) return;
      e.preventDefault();
      set.add(d);
    };
    const up = (e: KeyboardEvent) => {
      const d = dirOf(e);
      if (d) set.delete(d);
    };
    const blur = () => set.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      set.clear();
    };
  }, [done]);

  /** Pantalla → coordenadas del túnel en el plano de la nave (inverso de la cámara). */
  const pointerToShip = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * size.w;
    const sy = ((e.clientY - rect.top) / rect.height) * size.h;
    const R = Math.min(size.w, size.h) * 0.46;
    const x = (sx - size.w / 2) / R / (1 - CAM_FOLLOW);
    const y = (size.h / 2 - sy) / R / (1 - CAM_FOLLOW);
    const [cxs, cys] = clampShip(x, y);
    return { x: cxs, y: cys };
  };
  const dragging = useRef(false);
  const onDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType !== "mouse") e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = true;
    sim.current.target = pointerToShip(e);
  };
  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    // Mouse: la nave sigue al puntero sin necesidad de clic. Táctil: arrastre.
    if (e.pointerType === "mouse" || dragging.current) sim.current.target = pointerToShip(e);
  };
  const onUp = () => {
    dragging.current = false;
  };

  const resume = () => {
    pausedRef.current = false;
    setPaused(false);
  };

  const badge = isExam
    ? examPhaseLabel(hud.level).toUpperCase()
    : isTutorial
      ? "DEMO"
      : `NIVEL ${fixedLevel}`;
  const tag = isExam
    ? "Examen · Túnel 3D"
    : isTutorial
      ? "Tutorial · Demostración guiada"
      : `Práctica · ${levelName(fixedLevel)}`;

  return (
    <AonFrame
      title="Túnel 3D"
      mode={mode}
      badge={badge}
      remainingSec={isExam ? remaining : null}
      totalSec={isExam ? examTotal : null}
      progress={isExam ? null : hud.progress}
      tag={tag}
      hint="Mouse, arrastre o flechas / WASD: pasa por las aberturas sin chocar"
      onQuit={onQuit}
      wide
    >
      <div className="ax-tunel">
        <div className="ax-tunel-hud" aria-live="off">
          <span>
            Superados <strong>{hud.passed}</strong>
          </span>
          {feedbackOn && (
            <span>
              Colisiones <strong>{hud.collisions}</strong>
            </span>
          )}
        </div>
        <div ref={wrapRef} className="ax-tunel-wrap">
          <canvas
            ref={canvasRef}
            className="ax-tunel-canvas"
            style={{ width: size.w, height: size.h }}
            role="img"
            aria-label="Túnel 3D: mueve la nave con el mouse, arrastrando o con las flechas para pasar por las aberturas"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          />
        </div>
        {paused && (
          <div className="cx-overlay" role="dialog" aria-label="Sesión en pausa">
            <strong className="ax-tunel-pause">Sesión en pausa</strong>
            <p className="ax-tunel-pause-text">La interrupción queda registrada.</p>
            <button type="button" className="cx-btn is-gold ax-tunel-resume" onClick={resume}>
              Reanudar
            </button>
          </div>
        )}
      </div>
    </AonFrame>
  );
}
