/**
 * AON · Túnel 3D (spec 5.8) — túnel en primera persona.
 *
 * La simulación (este archivo + modules/aon/tunel.ts) es la única autoridad:
 * la nave avanza por la pista y, cuando su posición alcanza un obstáculo, se
 * comprueba con `passesObstacle` si cabe en la abertura. El dibujo lo hace un
 * renderizador intercambiable (carpeta ./tunel):
 *  - Three.js (escena 3D con compuertas generadas desde los mismos datos).
 *  - Canvas 2D de respaldo si no se puede crear un contexto WebGL.
 *
 * Choque: se registra, efecto de colisión + frenada breve; el recorrido nunca
 * se detiene. Loop de paso fijo (120 Hz) para que el resultado no dependa del
 * refresco de pantalla.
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
  tunelLevel,
  tutorialObstacle,
  TUNEL_KIND_LABEL,
  TUNEL_TUTORIAL_SPEED,
  type TunelGenerator,
  type TunelObstacle,
  type TunelTally,
} from "@/modules/aon/tunel";
import { AonFrame, useElapsed, useExamClock, useInterruptions } from "@/components/aon/kit";
import { useAonFx } from "@/components/aon/fx";
import { AON_MODELS, AON_TEXTURES } from "@/components/aon/art";
import { useGameLoop } from "@/components/compass/use-game-loop";
import { createThreeRenderer } from "./tunel/ThreeRenderer";
import { createCanvas2DRenderer } from "./tunel/Canvas2DRenderer";
import {
  hasWebGL2,
  prefersReducedMotion,
  VIEW_DEPTH,
  type TunelFrame,
  type TunelRenderer,
} from "./tunel/types";
import "./tunel.css";

/** Velocidades de la nave (unidades de túnel / s). */
const KEY_SPEED = 2.0;
const POINTER_MAX_SPEED = 3.4;
const POINTER_TAU = 0.06;
/** Penalización de choque: multiplicador de velocidad y su recuperación. */
const HIT_SPEED_MUL = 0.5;
const HIT_RECOVER_TAU = 0.5;
/** Rango de velocidad → tono del motor. */
const ENGINE_SPEED_LO = 2;
const ENGINE_SPEED_HI = 7.8;

type RenderMode = "webgl" | "canvas2d";
type CrossEvent = { ok: boolean; ob: TunelObstacle; x: number; y: number };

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
  const fx = useAonFx();

  const gen = useRef<TunelGenerator | null>(null);
  if (gen.current === null && !isTutorial) gen.current = createTunelGenerator(seed);

  const sim = useRef({
    t: 0,
    sPos: 0,
    speed: 0,
    baseSpeed: 0,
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
  /** Cruces pendientes de efecto (se vacían en el frame, fuera del paso fijo). */
  const crossings = useRef<CrossEvent[]>([]);

  const [hud, setHud] = useState({ progress: 0, level: startLevel, passed: 0, collisions: 0 });
  const [paused, setPaused] = useState(false);
  const [done, setDone] = useState(false);

  const elapsed = useElapsed();
  const interruptions = useInterruptions();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 640, h: 460 });
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const [renderMode, setRenderMode] = useState<RenderMode>(() =>
    typeof window !== "undefined" && hasWebGL2() ? "webgl" : "canvas2d",
  );
  const rendererRef = useRef<TunelRenderer | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = Math.round(clamp(el.clientWidth, 260, 980));
      // Pantallas angostas: visor más alto (casi cuadrado).
      const ratio = w < 520 ? 0.95 : 0.6;
      const h = Math.round(Math.max(240, Math.min(w * ratio, window.innerHeight * 0.56)));
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Renderizador: Three.js; si WebGL no está disponible, Canvas 2D. Cada
  // renderizador recibe un lienzo nuevo (un lienzo cuyo contexto WebGL se
  // liberó no puede reutilizarse, p. ej. al remontar en modo estricto).
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const canvas = document.createElement("canvas");
    canvas.className = "ax-tunel-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      "Túnel 3D: mueve la nave con el mouse, arrastrando o con las flechas para pasar por las aberturas",
    );
    view.prepend(canvas);
    let r: TunelRenderer;
    try {
      r =
        renderMode === "webgl"
          ? createThreeRenderer(
              canvas,
              {
                ship: AON_MODELS.ship,
                beacon: AON_MODELS.beacon,
                tunnelWall: AON_TEXTURES.tunnelWall,
                spaceCore: AON_TEXTURES.spaceCore,
              },
              { reducedMotion: prefersReducedMotion() },
            )
          : createCanvas2DRenderer(canvas);
    } catch {
      canvas.remove();
      if (renderMode === "webgl") setRenderMode("canvas2d");
      return;
    }
    canvasRef.current = canvas;
    r.resize(sizeRef.current.w, sizeRef.current.h);
    rendererRef.current = r;
    return () => {
      rendererRef.current = null;
      if (canvasRef.current === canvas) canvasRef.current = null;
      r.dispose();
      canvas.remove();
    };
  }, [renderMode]);

  useEffect(() => {
    rendererRef.current?.resize(size.w, size.h);
  }, [size, renderMode]);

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
      s.baseSpeed = base;
      s.speed = base * s.speedMul;
      s.sPos += s.speed * dt;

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
        crossings.current.push({ ok, ob, x: s.x, y: s.y });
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

  // Puntero: se guarda normalizado y se reconvierte cada frame (el FOV varía).
  const pointerNdc = useRef<{ x: number; y: number } | null>(null);
  const engine = useRef<ReturnType<typeof fx.loop> | null>(null);
  const engineRate = useRef(0);

  const frame = useRef<TunelFrame>({
    t: 0,
    sPos: 0,
    speed: 0,
    baseSpeed: 0,
    x: 0,
    y: 0,
    vx: 0,
    obs: [],
    hitAt: -10,
    passAt: -10,
    feedbackOn,
    showGuide: isTutorial,
  });

  const draw = useCallback(() => {
    const r = rendererRef.current;
    const s = sim.current;
    if (r && pointerNdc.current && s.target) {
      const p = r.pointerToShip(pointerNdc.current.x, pointerNdc.current.y);
      const [tx, ty] = clampShip(p.x, p.y);
      s.target = { x: tx, y: ty };
    }
    // Efectos de los cruces del último tramo simulado.
    if (crossings.current.length > 0) {
      const events = crossings.current.splice(0);
      for (const ev of events) {
        if (ev.ok) {
          fx.sfx("gate_pass", { volume: 0.75 });
          r?.gatePassed(ev.ob, ev.x, ev.y);
        } else {
          r?.gateHit(ev.ob, ev.x, ev.y);
          const canvas = canvasRef.current;
          const p = r?.shipScreen();
          if (canvas && p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
            const rect = canvas.getBoundingClientRect();
            const kx = rect.width / sizeRef.current.w;
            const ky = rect.height / sizeRef.current.h;
            fx.collision({ x: rect.left + p.x * kx, y: rect.top + p.y * ky });
          } else {
            fx.collision();
          }
        }
      }
    }
    // Motor: el tono sigue a la velocidad (0.85 – 1.3).
    const rate =
      0.85 + 0.45 * clamp((s.speed - ENGINE_SPEED_LO) / (ENGINE_SPEED_HI - ENGINE_SPEED_LO), 0, 1);
    if (engine.current && Math.abs(rate - engineRate.current) > 0.01) {
      engineRate.current = rate;
      engine.current.setRate(rate);
    }
    if (!r) return;
    const f = frame.current;
    f.t = s.t;
    f.sPos = s.sPos;
    f.speed = s.speed;
    f.baseSpeed = s.baseSpeed;
    f.x = s.x;
    f.y = s.y;
    f.vx = s.vx;
    f.obs = s.obs;
    f.hitAt = s.hitAt;
    f.passAt = s.passAt;
    r.render(f);
  }, [fx]);

  useEffect(() => {
    draw();
  }, [draw, paused, done, renderMode, size]);

  // Bucle del motor mientras la nave vuela.
  useEffect(() => {
    if (paused || done) return;
    const h = fx.loop("engine_loop", { volume: 0.8, rate: 0.9 });
    engine.current = h;
    engineRate.current = 0;
    return () => {
      h.stop(0.4);
      if (engine.current === h) engine.current = null;
    };
  }, [paused, done, fx]);

  // Despegue.
  useEffect(() => {
    fx.sfx("whoosh", { volume: 0.5 });
  }, [fx]);

  // Banner de fase (sólo se muestra en Examen; fx decide).
  useEffect(() => {
    fx.phase(hud.level);
  }, [fx, hud.level]);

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
  const setPointer = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((e.clientY - rect.top) / rect.height) * 2;
    pointerNdc.current = { x: nx, y: ny };
    const r = rendererRef.current;
    if (!r) return;
    const p = r.pointerToShip(nx, ny);
    const [x, y] = clampShip(p.x, p.y);
    sim.current.target = { x, y };
  };
  const dragging = useRef(false);
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = true;
    setPointer(e);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    // Mouse: la nave sigue al puntero sin necesidad de clic. Táctil: arrastre.
    if (e.pointerType === "mouse" || dragging.current) setPointer(e);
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
        <div ref={wrapRef} className="ax-tunel-wrap">
          <div
            ref={viewRef}
            className="ax-tunel-view"
            style={{ width: size.w, height: size.h }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            <div className="ax-tunel-hud" aria-live="off">
              <span className="ax-tunel-stat">
                <small>Superados</small>
                <strong>{hud.passed}</strong>
              </span>
              {feedbackOn && (
                <span className="ax-tunel-stat is-hits">
                  <small>Colisiones</small>
                  <strong>{hud.collisions}</strong>
                </span>
              )}
            </div>
            <i className="ax-tunel-vignette" aria-hidden="true" />
          </div>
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
