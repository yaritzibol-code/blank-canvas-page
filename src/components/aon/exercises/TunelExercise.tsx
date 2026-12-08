/**
 * AON · Túnel 3D (spec 5.8, modelo «Complex Control») — vuelo por tubo.
 *
 * La simulación (`createTunelSim` en modules/aon/tunel.ts) es la única
 * autoridad: velocidad automática que crece con cada paso limpio, rebote y
 * reintento de la MISMA compuerta al chocar, y colisión exacta con
 * `passesObstacle`. Este componente sólo aporta la entrada, el HUD y el ciclo
 * de vida; el dibujo lo hace un renderizador intercambiable (./tunel):
 *  - Three.js (escena 3D con compuertas generadas desde los mismos datos).
 *  - Canvas 2D de respaldo si no se puede crear un contexto WebGL.
 *
 * Control tipo «mouse-look»: clic en el visor (o START) toma el Pointer Lock;
 * el cursor desaparece y el movimiento RELATIVO del mouse desplaza la nave; la
 * cámara la sigue casi por completo y un minimapa da la referencia absoluta.
 * Respaldos: arrastre táctil relativo, flechas/WASD y, sin Pointer Lock,
 * movimiento relativo con el cursor oculto + stick virtual en los bordes.
 * Acelerador manual por teclado (mantener): Shift o E acelera, Espacio o Q
 * frena; sin tecla, la velocidad sigue su curva automática.
 *
 * Perder el bloqueo (Esc, cambio de pestaña): en Práctica se pausa; en Examen
 * el reloj sigue, se muestra el mismo aviso y se registra la interrupción.
 * Loop de paso fijo (120 Hz) para que el resultado no dependa del refresco.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import type { AonLevel, AonRunProps } from "@/modules/aon/types";
import { examLevelAt, examPhaseLabel, levelName } from "@/modules/aon/levels";
import {
  aimFromMouseDelta,
  buildTunelOutcome,
  createTunelSim,
  edgeStick,
  filterMouseDelta,
  speedKt,
  tunelLevel,
  tunelStatsOf,
  TUNEL_INPUT,
  TUNEL_SPEED_DISPLAY_MAX,
  TUNEL_TUTORIAL_COURSE,
  TUNEL_TUTORIAL_SPEED,
  TUNEL_SHIP_RADIUS,
  type TunelSim,
  type TunelSimEvent,
} from "@/modules/aon/tunel";
import { AonFrame, useElapsed, useExamClock, useInterruptions } from "@/components/aon/kit";
import { useAonFx } from "@/components/aon/fx";
import { AON_MODELS, AON_TEXTURES } from "@/components/aon/art";
import { useGameLoop } from "@/components/compass/use-game-loop";
import { createThreeRenderer } from "./tunel/ThreeRenderer";
import { createCanvas2DRenderer } from "./tunel/Canvas2DRenderer";
import { MINIMAP_VIEWBOX, minimapOpeningsPath } from "./tunel/minimap";
import {
  hasWebGL2,
  prefersReducedMotion,
  VIEW_DEPTH,
  type TunelFrame,
  type TunelRenderer,
} from "./tunel/types";
import "./tunel.css";

/** Rango de velocidad → tono del motor. */
const ENGINE_SPEED_LO = 2.5;
const ENGINE_SPEED_HI = 9.6;
/** Tutorial: segundos que se muestra el aviso de rebote tras un choque. */
const COACH_HIT_SEC = 3;

type RenderMode = "webgl" | "canvas2d";
/** Cómo se controla: Pointer Lock activo o modo libre (respaldo, táctil, teclado). */
type Control = "none" | "lock" | "free";

const COACH: readonly string[] = [
  "Mueve el mouse (o arrastra): la nave se desplaza y la cámara la sigue. El minimapa ↙ muestra dónde estás en el túnel.",
  "Cada paso limpio sube la velocidad sola (barra SPEED ↘). Mantén Shift o E para acelerar y Espacio o Q para frenar.",
  "Si chocas, la nave se detiene, rebota hacia atrás y repite la MISMA compuerta. El tiempo perdido es la penalización.",
  "Las compuertas doradas giran, y más deprisa cuanto más rápido vuelas: anticipa el hueco. Esc suelta el control.",
  "¡Choque! La nave rebota y vuelve a intentar la misma compuerta: no se puede saltar.",
];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
function clampLevel(n: number): AonLevel {
  return Math.max(1, Math.min(5, Math.round(n) || 1)) as AonLevel;
}
function pointerLockSupported(): boolean {
  return typeof document !== "undefined" && "requestPointerLock" in Element.prototype;
}

interface Hud {
  progress: number;
  level: AonLevel;
  passed: number;
  collisions: number;
  kt: number;
  stalled: boolean;
  coach: number;
}

export function TunelExercise(props: AonRunProps) {
  const { mode, seed, onFinish, onQuit } = props;
  const isExam = mode === "exam";
  const isTutorial = mode === "tutorial";
  const feedbackOn = !isExam;
  const examTotal = props.examSec ?? (props.sessionSec > 0 ? props.sessionSec : 180);
  // El tutorial no tiene límite de tiempo: termina al superar el recorrido.
  const sessionSec = props.sessionSec > 0 ? props.sessionSec : 75;
  const fixedLevel: AonLevel = isTutorial ? 1 : clampLevel(props.level);
  const startLevel: AonLevel = isExam ? 1 : fixedLevel;
  const fx = useAonFx();

  const simRef = useRef<TunelSim | null>(null);
  if (simRef.current === null) {
    simRef.current = createTunelSim({ seed, tutorial: isTutorial, level: startLevel });
  }
  const sim = simRef.current;

  const keys = useRef(new Set<string>());
  /** Stick virtual del respaldo sin Pointer Lock (u/s). */
  const stick = useRef<[number, number]>([0, 0]);
  const finished = useRef(false);
  const pausedRef = useRef(false);
  const controlRef = useRef<Control>("none");
  const lockLostRef = useRef(false);
  const lockFailed = useRef(!pointerLockSupported());
  const everLocked = useRef(false);
  const lockChangeAt = useRef(-1e9);
  const lockPending = useRef(false);
  /** Interrupciones por perder el bloqueo sin ocultar la pestaña. */
  const lockInterruptions = useRef(0);
  const events = useRef<TunelSimEvent[]>([]);
  const hudKey = useRef("");

  const [hud, setHud] = useState<Hud>({
    progress: 0,
    level: startLevel,
    passed: 0,
    collisions: 0,
    kt: speedKt(sim.state.speed),
    stalled: false,
    coach: 0,
  });
  const [control, setControl] = useState<Control>("none");
  const [lockLost, setLockLost] = useState(false);
  const [paused, setPaused] = useState(false);
  const [done, setDone] = useState(false);
  const [lockMsg, setLockMsg] = useState<string | null>(null);

  const elapsed = useElapsed();
  const interruptions = useInterruptions();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const mapShipRef = useRef<SVGCircleElement>(null);
  const mapGateRef = useRef<SVGPathElement>(null);
  const mapGateKey = useRef("");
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
      "Túnel 3D: haz clic para tomar el control y mueve el mouse, arrastra o usa las flechas para pasar por las aberturas",
    );
    view.prepend(canvas);
    const reducedMotion = prefersReducedMotion();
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
              { reducedMotion },
            )
          : createCanvas2DRenderer(canvas, { reducedMotion });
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

  const releaseLock = useCallback(() => {
    if (typeof document !== "undefined" && document.pointerLockElement === viewRef.current) {
      document.exitPointerLock?.();
    }
  }, []);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    setDone(true);
    releaseLock();
    const st = sim.state;
    onFinish(
      buildTunelOutcome({
        stats: tunelStatsOf(st),
        durationSec: Math.round((isExam ? Math.min(examTotal, elapsed()) : st.t) * 10) / 10,
        levelReached: st.maxLevel,
        interruptions: interruptions.current + lockInterruptions.current,
        rows: [...st.rows]
          .sort((a, b) => (a.group === b.group ? 0 : a.group === "Nivel" ? -1 : 1))
          .map((r) => ({ ...r })),
      }),
    );
  }, [sim, onFinish, isExam, examTotal, elapsed, interruptions, releaseLock]);

  const remaining = useExamClock(isExam ? examTotal : null, finish);

  // Suelta el bloqueo al desmontar (p. ej. «Salir»).
  useEffect(() => releaseLock, [releaseLock]);

  const step = useCallback(
    (_t: number, dt: number) => {
      if (finished.current) return;
      const st = sim.state;
      const lvl: AonLevel = isExam ? examLevelAt(elapsed() / examTotal) : fixedLevel;

      // Teclado: velocidad de la mira. Stick virtual (respaldo) sólo sin aviso.
      const k = keys.current;
      let vx = (k.has("right") ? 1 : 0) - (k.has("left") ? 1 : 0);
      let vy = (k.has("up") ? 1 : 0) - (k.has("down") ? 1 : 0);
      if (vx !== 0 || vy !== 0) {
        const n = Math.hypot(vx, vy);
        vx = (vx / n) * TUNEL_INPUT.keySpeed;
        vy = (vy / n) * TUNEL_INPUT.keySpeed;
      }
      if (controlRef.current === "free" && !lockLostRef.current) {
        vx += stick.current[0];
        vy += stick.current[1];
      }
      const throttle = (k.has("accel") ? 1 : 0) - (k.has("brake") ? 1 : 0);
      sim.step(dt, lvl, { vx, vy, throttle }, events.current);

      if (isTutorial ? st.courseDone : !isExam && st.t >= sessionSec) {
        finish();
        return;
      }

      // ── HUD (re-render acotado: sólo cuando cambia algo visible) ──
      const progress = isExam
        ? Math.floor(clamp(elapsed() / examTotal, 0, 1) * 100) / 100
        : isTutorial
          ? st.passed / TUNEL_TUTORIAL_COURSE.length
          : Math.floor(clamp(st.t / sessionSec, 0, 1) * 100) / 100;
      const kt = speedKt(st.speed);
      const stalled = st.phase === "bounce";
      const coach = !isTutorial
        ? 0
        : st.t - st.hitAt < COACH_HIT_SEC
          ? 4
          : st.passed < 2
            ? 0
            : st.passed < 4
              ? 1
              : st.passed < 6
                ? 2
                : 3;
      const key = `${progress}|${st.level}|${st.passed}|${st.collisions}|${kt}|${stalled}|${coach}`;
      if (key !== hudKey.current) {
        hudKey.current = key;
        setHud({
          progress,
          level: st.level,
          passed: st.passed,
          collisions: st.collisions,
          kt,
          stalled,
          coach,
        });
      }
    },
    [sim, isExam, isTutorial, elapsed, examTotal, fixedLevel, sessionSec, finish],
  );

  const engine = useRef<ReturnType<typeof fx.loop> | null>(null);
  const engineRate = useRef(0);

  const frame = useRef<TunelFrame>({
    t: 0,
    rotT: 0,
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
    const st = sim.state;
    // Efectos de los cruces del último tramo simulado.
    if (events.current.length > 0) {
      const evs = events.current.splice(0);
      for (const ev of evs) {
        if (ev.type === "pass") {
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
    // Motor: el tono sigue a la velocidad real (0.85 – 1.3).
    const motion = Math.max(0, st.motion);
    const rate =
      0.85 + 0.45 * clamp((motion - ENGINE_SPEED_LO) / (ENGINE_SPEED_HI - ENGINE_SPEED_LO), 0, 1);
    if (engine.current && Math.abs(rate - engineRate.current) > 0.01) {
      engineRate.current = rate;
      engine.current.setRate(rate);
    }
    // Minimapa: nave y (tenues) aberturas de la siguiente compuerta.
    const ship = mapShipRef.current;
    if (ship) {
      ship.setAttribute("cx", st.x.toFixed(3));
      ship.setAttribute("cy", (-st.y).toFixed(3));
    }
    const gatePath = mapGateRef.current;
    if (gatePath) {
      const next = st.obs[0];
      const visible = next && next.s - st.sPos < VIEW_DEPTH;
      const rotating = !!next && next.sectors.some((s) => s.omega !== 0);
      const gk = visible ? `${next.id}|${rotating ? st.rotT.toFixed(3) : ""}` : "";
      if (gk !== mapGateKey.current) {
        mapGateKey.current = gk;
        gatePath.setAttribute("d", visible ? minimapOpeningsPath(next, st.rotT) : "");
      }
    }
    if (!r) return;
    const f = frame.current;
    f.t = st.t;
    f.rotT = st.rotT;
    f.sPos = st.sPos;
    f.speed = motion;
    f.baseSpeed = st.speed;
    f.x = st.x;
    f.y = st.y;
    f.vx = st.vx;
    f.obs = st.obs;
    f.hitAt = st.hitAt;
    f.passAt = st.passAt;
    r.render(f);
  }, [sim, fx]);

  const running = control !== "none" && !paused && !done;

  useEffect(() => {
    draw();
  }, [draw, paused, done, renderMode, size, control]);

  // Bucle del motor mientras la nave vuela.
  useEffect(() => {
    if (!running) return;
    const h = fx.loop("engine_loop", { volume: 0.8, rate: 0.9 });
    engine.current = h;
    engineRate.current = 0;
    return () => {
      h.stop(0.4);
      if (engine.current === h) engine.current = null;
    };
  }, [running, fx]);

  // Banner de fase (sólo se muestra en Examen; fx decide).
  useEffect(() => {
    fx.phase(hud.level);
  }, [fx, hud.level]);

  const pause = useCallback(() => {
    if (isExam || finished.current) return;
    pausedRef.current = true;
    setPaused(true);
  }, [isExam]);

  useGameLoop({
    running,
    onStep: step,
    onFrame: draw,
    // Práctica: pausa al ocultar la pestaña. Examen: el reloj sigue y la
    // interrupción la cuenta useInterruptions.
    onHidden: pause,
  });

  /**
   * Activa el control (primer clic / toque / tecla) y reanuda una pausa.
   * "lock" siempre gana; un toque o una tecla no degradan un bloqueo activo.
   */
  const engage = useCallback((how: Control) => {
    if (finished.current) return;
    const next: Control = how === "lock" || controlRef.current === "lock" ? "lock" : "free";
    controlRef.current = next;
    setControl(next);
    lockLostRef.current = false;
    setLockLost(false);
    setLockMsg(null);
    if (pausedRef.current) {
      pausedRef.current = false;
      setPaused(false);
    }
  }, []);

  /** Pide el Pointer Lock (en un gesto del usuario); sin soporte, modo libre. */
  const requestLock = useCallback(() => {
    const el = viewRef.current;
    if (!el || finished.current) return;
    if (lockFailed.current) {
      engage("free");
      return;
    }
    if (document.pointerLockElement === el || lockPending.current) return;
    lockPending.current = true;
    const fail = () => {
      lockPending.current = false;
      if (!everLocked.current) {
        // Sin Pointer Lock (navegador o iframe): movimiento relativo con el
        // cursor oculto y stick virtual en los bordes.
        lockFailed.current = true;
        engage("free");
      } else {
        setLockMsg("No se pudo tomar el control. Espera un instante y vuelve a hacer clic.");
      }
    };
    try {
      const res = (el.requestPointerLock as () => Promise<void> | void).call(el);
      if (res && typeof (res as Promise<void>).then === "function") {
        (res as Promise<void>).catch(fail);
      }
    } catch {
      fail();
    }
  }, [engage]);

  // Cambios de Pointer Lock.
  useEffect(() => {
    const onChange = () => {
      const view = viewRef.current;
      lockChangeAt.current = performance.now();
      lockPending.current = false;
      if (view && document.pointerLockElement === view) {
        everLocked.current = true;
        engage("lock");
        return;
      }
      if (controlRef.current !== "lock" || finished.current) return;
      // Bloqueo perdido (Esc, cambio de pestaña, otra ventana).
      lockLostRef.current = true;
      setLockLost(true);
      keys.current.clear();
      if (!isExam) {
        pausedRef.current = true;
        setPaused(true);
      }
      // Si la pestaña se ocultó, useInterruptions ya lo cuenta.
      window.setTimeout(() => {
        if (!document.hidden && !finished.current) lockInterruptions.current++;
      }, 250);
    };
    const onError = () => {
      lockPending.current = false;
      if (!everLocked.current) {
        lockFailed.current = true;
        if (controlRef.current === "none") engage("free");
      } else {
        setLockMsg("No se pudo tomar el control. Espera un instante y vuelve a hacer clic.");
      }
    };
    document.addEventListener("pointerlockchange", onChange);
    document.addEventListener("pointerlockerror", onError);
    return () => {
      document.removeEventListener("pointerlockchange", onChange);
      document.removeEventListener("pointerlockerror", onError);
    };
  }, [engage, isExam]);

  // Mouse: movimiento RELATIVO (movementX/Y). Con Pointer Lock los eventos
  // llegan al visor aunque el cursor esté oculto; en modo libre, sobre el visor.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    let lastX: number | null = null;
    let lastY: number | null = null;
    const onMove = (e: MouseEvent) => {
      const locked = document.pointerLockElement === view;
      let mx = e.movementX;
      let my = e.movementY;
      if (typeof mx !== "number" || typeof my !== "number") {
        mx = lastX === null ? 0 : e.clientX - lastX;
        my = lastY === null ? 0 : e.clientY - lastY;
      }
      lastX = e.clientX;
      lastY = e.clientY;
      if (finished.current || pausedRef.current || lockLostRef.current) return;
      const c = controlRef.current;
      if (!(locked || c === "free")) return;
      const d = filterMouseDelta(mx, my, performance.now() - lockChangeAt.current);
      const st = sim.state;
      if (d) [st.aimX, st.aimY] = aimFromMouseDelta(st.aimX, st.aimY, d[0], d[1]);
      if (!locked && c === "free") {
        const rect = view.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          stick.current = edgeStick(
            (e.clientX - rect.left) / rect.width,
            (e.clientY - rect.top) / rect.height,
            rect.width / rect.height,
          );
        }
      } else {
        stick.current = [0, 0];
      }
    };
    const onLeave = () => {
      stick.current = [0, 0];
      lastX = null;
      lastY = null;
    };
    view.addEventListener("mousemove", onMove);
    view.addEventListener("mouseleave", onLeave);
    return () => {
      view.removeEventListener("mousemove", onMove);
      view.removeEventListener("mouseleave", onLeave);
    };
  }, [sim]);

  // Teclado: flechas / WASD mueven la mira a velocidad constante;
  // Shift o E acelera y Espacio o Q frena mientras se mantienen.
  useEffect(() => {
    if (done) return;
    const set = keys.current;
    const dirOf = (e: KeyboardEvent): string | null => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === "ArrowLeft" || k === "a" || e.code === "KeyA") return "left";
      if (k === "ArrowRight" || k === "d" || e.code === "KeyD") return "right";
      if (k === "ArrowUp" || k === "w" || e.code === "KeyW") return "up";
      if (k === "ArrowDown" || k === "s" || e.code === "KeyS") return "down";
      if (k === "Shift" || k === "e" || e.code === "KeyE") return "accel";
      if (k === " " || k === "Spacebar" || e.code === "Space" || k === "q" || e.code === "KeyQ")
        return "brake";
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
      // Primera tecla: arranca en modo libre (sin necesidad de clic).
      if (controlRef.current === "none") engage("free");
      if (pausedRef.current) return;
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
  }, [done, engage]);

  // Táctil / lápiz: arrastre RELATIVO (el delta del dedo mueve la nave).
  const touch = useRef<{ id: number; x: number; y: number } | null>(null);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (finished.current) return;
    if (e.pointerType === "mouse") {
      // Clic: toma el control (o lo recupera tras Esc).
      // (Los clics sobre el aviso los gestiona el propio aviso.)
      const onGate = e.target instanceof Element && e.target.closest(".ax-tunel-gate");
      if (e.button === 0 && !onGate && document.pointerLockElement !== viewRef.current) {
        requestLock();
      }
      return;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Puntero ya liberado: el arrastre sigue funcionando sobre el visor.
    }
    touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    if (controlRef.current !== "lock") engage("free");
    else engage("lock");
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const t = touch.current;
    if (e.pointerType === "mouse" || !t || t.id !== e.pointerId) return;
    const dx = e.clientX - t.x;
    const dy = e.clientY - t.y;
    t.x = e.clientX;
    t.y = e.clientY;
    if (finished.current || pausedRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sens = TUNEL_INPUT.touchSpan / Math.max(120, Math.min(rect.width, rect.height));
    const st = sim.state;
    [st.aimX, st.aimY] = aimFromMouseDelta(st.aimX, st.aimY, dx, dy, sens);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (touch.current && touch.current.id === e.pointerId) touch.current = null;
  };

  const resume = () => {
    if (lockFailed.current || control === "free") engage("free");
    requestLock();
  };

  // ── Textos del HUD ──
  const levelP = isTutorial ? TUNEL_TUTORIAL_SPEED : tunelLevel(hud.level);
  const capFrac = clamp(levelP.speedCap / TUNEL_SPEED_DISPLAY_MAX, 0, 1);
  const speedFrac = clamp(hud.kt / speedKt(TUNEL_SPEED_DISPLAY_MAX), 0, 1);
  // Etiqueta de nivel: la parte corta siempre; el nombre se oculta en móvil.
  const levelMain = isExam
    ? examPhaseLabel(hud.level)
    : isTutorial
      ? "Demo"
      : `Nivel ${fixedLevel}`;
  const levelSub = isExam
    ? hud.level >= 6
      ? ""
      : levelName(hud.level)
    : isTutorial
      ? "Tutorial"
      : levelName(fixedLevel);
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
  // Contadores del HUD. Un futuro contador de vidas se añadiría aquí (y su
  // regla en el evento "hit" de la simulación) sin tocar el resto del HUD.
  const stats: { key: string; label: string; value: number; tone?: "hits" }[] = [
    { key: "passed", label: "Superadas", value: hud.passed },
    { key: "hits", label: "Colisiones", value: hud.collisions, tone: "hits" },
  ];

  const waiting = control === "none" && !done;
  const showGate = !done && (waiting || lockLost || paused);
  const viewClass = [
    "ax-tunel-view",
    control === "lock" && !lockLost ? "is-locked" : "",
    control === "free" && !lockLost && !paused ? "is-free" : "",
    showGate ? "is-gated" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <AonFrame
      title="Túnel 3D"
      mode={mode}
      badge={badge}
      remainingSec={isExam ? remaining : null}
      totalSec={isExam ? examTotal : null}
      progress={isExam ? null : hud.progress}
      tag={tag}
      hint="Clic en el túnel para tomar el control · mueve el mouse (sin cursor), arrastra o usa flechas / WASD · Shift/E acelera · Espacio/Q frena · Esc suelta"
      onQuit={onQuit}
      wide
    >
      <div className="ax-tunel">
        <div ref={wrapRef} className="ax-tunel-wrap">
          <div
            ref={viewRef}
            className={viewClass}
            style={{ width: size.w, height: size.h }}
            data-control={control}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <i className="ax-tunel-vignette" aria-hidden="true" />
            <div
              className="ax-tunel-progress"
              role="progressbar"
              aria-label={isExam ? "Tiempo transcurrido" : "Progreso de la sesión"}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(hud.progress * 100)}
            >
              <i style={{ width: `${clamp(hud.progress, 0, 1) * 100}%` }} />
            </div>
            <div className="ax-tunel-hud" aria-live="off">
              <span className="ax-tunel-stat is-level">
                <strong>
                  {levelMain}
                  {levelSub && <span className="ax-tunel-level-sub"> · {levelSub}</span>}
                </strong>
              </span>
              <span className="ax-tunel-hud-gap" />
              {stats.map((s) => (
                <span key={s.key} className={`ax-tunel-stat${s.tone ? ` is-${s.tone}` : ""}`}>
                  <small>{s.label}</small>
                  <strong>{s.value}</strong>
                </span>
              ))}
            </div>
            <div className="ax-tunel-map" aria-hidden="true">
              <svg viewBox={MINIMAP_VIEWBOX}>
                <circle className="ax-tunel-map-wall" cx="0" cy="0" r="1" />
                <path ref={mapGateRef} className="ax-tunel-map-gate" d="" />
                <circle className="ax-tunel-map-axis" cx="0" cy="0" r="0.025" />
                <circle
                  ref={mapShipRef}
                  className="ax-tunel-map-ship"
                  cx="0"
                  cy="0.45"
                  r={TUNEL_SHIP_RADIUS * 1.5}
                />
              </svg>
            </div>
            <div
              className={`ax-tunel-speed${hud.stalled ? " is-stalled" : ""}`}
              aria-label={`Velocidad ${hud.kt} nudos`}
            >
              <div className="ax-tunel-speed-row">
                <small>Speed</small>
                <strong>{hud.kt}</strong>
                <em>kt</em>
              </div>
              <div className="ax-tunel-speed-bar">
                <i style={{ width: `${speedFrac * 100}%` }} />
                <b style={{ left: `${capFrac * 100}%` }} title="Tope del nivel" />
              </div>
            </div>
            {isTutorial && control !== "none" && !showGate && (
              <p className={`ax-tunel-coach${hud.coach === 4 ? " is-hit" : ""}`} role="status">
                {COACH[hud.coach]}
              </p>
            )}
            {showGate && (
              <div
                className="ax-tunel-gate"
                role="dialog"
                aria-label={waiting ? "Tomar el control" : "Control en pausa"}
                onClick={resume}
              >
                {waiting ? (
                  <>
                    <strong className="ax-tunel-gate-title">
                      Haz clic en el túnel para tomar el control
                    </strong>
                    <p className="ax-tunel-gate-text">
                      El cursor desaparece y el mouse mueve la nave; la cámara te sigue. Esc para
                      soltar. También puedes arrastrar con el dedo o usar flechas / WASD.
                    </p>
                    <p className="ax-tunel-gate-text">
                      Acelerador: mantén <kbd>Shift</kbd> o <kbd>E</kbd> para acelerar y{" "}
                      <kbd>Espacio</kbd> o <kbd>Q</kbd> para frenar.
                    </p>
                    <button
                      type="button"
                      className="cx-btn is-gold ax-tunel-gate-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        resume();
                      }}
                    >
                      START
                    </button>
                  </>
                ) : (
                  <>
                    <strong className="ax-tunel-gate-title">Haz clic para continuar</strong>
                    <p className="ax-tunel-gate-text">
                      {isExam
                        ? "El examen no se detiene: el reloj sigue corriendo. La interrupción queda registrada."
                        : "Sesión en pausa. La interrupción queda registrada."}
                    </p>
                    {lockMsg && <p className="ax-tunel-gate-warn">{lockMsg}</p>}
                    <button
                      type="button"
                      className="cx-btn is-gold ax-tunel-gate-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        resume();
                      }}
                    >
                      Continuar
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </AonFrame>
  );
}
