/**
 * AON · Multitarea (spec 5.7) — tres paneles simultáneos en columna:
 * OPERACIÓN (J/K), FIGURAS (Espacio/B) y VUELO (← → / A D, botones o arrastre).
 *
 * La simulación corre en el loop de paso fijo (120 Hz) de COMPASS: aparición,
 * vencimiento de reactivos y obstáculos no dependen del refresco de pantalla.
 * Practice: nivel fijo, barra de progreso y pistas ligeras; se pausa si la
 * pestaña se oculta. Exam: reloj global, sin pausa ni retroalimentación de
 * acierto, nivel según `examLevelAt(transcurrido / examSec)`. Tutorial:
 * ejemplos fijos y ritmo lento (`createMtTutorialSource`).
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import type { AonBreakdownRow, AonLevel, AonRunProps } from "@/modules/aon/types";
import { examLevelAt, examPhaseLabel, levelName } from "@/modules/aon/levels";
import { tallyRow } from "@/modules/aon/report";
import {
  buildMtOutcome,
  createMtSource,
  createMtTutorialSource,
  emptyMtTally,
  formatOperation,
  mtCollides,
  mtPassedPlane,
  MT_MAP_ASPECT,
  MT_PLANE_HALF,
  MT_PLANE_SPEED,
  MT_PLANE_Y,
  MT_SPAWN_Y,
  type MtObstacle,
  type MtObstacleKind,
  type MtOperation,
  type MtShape,
  type MtSource,
  type MtSymbol,
  type MtSymbolSet,
} from "@/modules/aon/multitarea";
import { AonFrame, useElapsed, useExamClock, useInterruptions } from "@/components/aon/kit";
import { useGameLoop } from "@/components/compass/use-game-loop";
import { drawPlane } from "@/components/compass/sprites";
import "./multitarea.css";

type FlashKind = "ok" | "bad" | "miss" | "ack";
interface Feedback {
  kind: FlashKind;
  text: string;
}

interface FlightOb extends MtObstacle {
  id: number;
  y: number;
  hit: boolean;
  counted: boolean;
}

interface CalcSlot {
  op: MtOperation | null;
  id: number;
  level: AonLevel;
  shownAt: number;
  expiresAt: number;
  nextAt: number;
  lastSpawn: number;
  fbUntil: number;
}

interface SymSlot {
  set: MtSymbolSet | null;
  id: number;
  level: AonLevel;
  shownAt: number;
  expiresAt: number;
  nextAt: number;
  lastSpawn: number;
  fbUntil: number;
}

/** Separación mínima entre la aparición de una operación y un conjunto (s). */
const STAGGER_SEC = 0.7;
const FEEDBACK_SEC = 0.9;

const SHAPE_LABEL: Record<MtShape, string> = {
  circle: "círculo",
  ring: "anillo",
  square: "cuadrado",
  diamond: "rombo",
  cross: "cruz",
  star: "estrella",
  hexagon: "hexágono",
  pentagon: "pentágono",
  triangle: "triángulo",
  arrow: "flecha",
  ell: "ele",
  half: "semicírculo",
  flag: "bandera",
  chevron: "chevrón",
};

const CYAN = "#5fd4e6";
const SHAPE_COLOR: Record<MtShape, string> = {
  circle: CYAN,
  ring: "#8fd3f4",
  square: CYAN,
  diamond: "#f4f6fa",
  cross: "#7fd6a4",
  star: "#e3c98a",
  hexagon: "#b9a6f5",
  pentagon: "#f3c969",
  triangle: "#e3c98a",
  arrow: "#f4f6fa",
  ell: "#7fd6a4",
  half: "#b9a6f5",
  flag: "#f3c969",
  chevron: "#8fd3f4",
};

function polygon(n: number, r: number, start = -Math.PI / 2): string {
  return Array.from({ length: n }, (_, i) => {
    const a = start + (i * 2 * Math.PI) / n;
    return `${(Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`;
  }).join(" ");
}
function starPoints(r: number, inner: number): string {
  return Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : inner;
    return `${(Math.cos(a) * rr).toFixed(2)},${(Math.sin(a) * rr).toFixed(2)}`;
  }).join(" ");
}

const SHAPE_SVG: Record<MtShape, ReactNode> = {
  circle: <circle r={8} />,
  ring: (
    <>
      <circle r={8.5} />
      <circle r={4} />
    </>
  ),
  square: <rect x={-7} y={-7} width={14} height={14} />,
  diamond: <path d="M0 -9.5 9.5 0 0 9.5 -9.5 0Z" />,
  cross: <path d="M-3 -9h6v6h6v6h-6v6h-6v-6h-6v-6h6Z" />,
  star: <polygon points={starPoints(9.5, 4)} />,
  hexagon: <polygon points={polygon(6, 9)} />,
  pentagon: <polygon points={polygon(5, 9.2)} />,
  triangle: <path d="M0 -9 9 7.5 -9 7.5Z" />,
  arrow: <path d="M-8.5 -3H1.5V-8L9 0 1.5 8V3H-8.5Z" />,
  ell: <path d="M-6.5 -9H-1.5V3.5H7.5V8.5H-6.5Z" />,
  half: <path d="M-9 4A9 9 0 0 1 9 4Z" />,
  flag: <path d="M-6 9.5V-9.5L7.5 -4.5-6 0.5" />,
  chevron: <path d="M-8.5 -6 0 2 8.5 -6V0.5L0 8.5-8.5 0.5Z" />,
};

function symbolLabel(s: MtSymbol): string {
  const name = SHAPE_LABEL[s.shape];
  return s.rot === 0 ? name : `${name} girado ${s.rot}°`;
}

function SymbolGlyph({ sym, mono }: { sym: MtSymbol; mono: boolean }) {
  const color = mono ? CYAN : SHAPE_COLOR[sym.shape];
  return (
    <svg
      className="ax-multitarea-glyph"
      viewBox="-12 -12 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.7}
      strokeLinejoin="round"
      strokeLinecap="round"
      style={{ filter: `drop-shadow(0 0 4px ${color}88)` }}
      aria-hidden="true"
    >
      <g transform={`rotate(${sym.rot})`}>{SHAPE_SVG[sym.shape]}</g>
    </svg>
  );
}

/* ── Iconos del mapa de vuelo (trazo neón) ─────────────────────────────── */

const OB_COLOR: Record<MtObstacleKind, string> = {
  house: "#e3c98a",
  tree: "#5fd4e6",
  cloud: "#e6eef8",
  tower: "#f3c969",
};

function drawObstacle(
  ctx: CanvasRenderingContext2D,
  kind: MtObstacleKind,
  cx: number,
  cy: number,
  hp: number,
  color: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  const k = hp;
  switch (kind) {
    case "house":
      ctx.moveTo(-0.8 * k, -0.1 * k);
      ctx.lineTo(0, -0.85 * k);
      ctx.lineTo(0.8 * k, -0.1 * k);
      ctx.moveTo(-0.62 * k, -0.25 * k);
      ctx.lineTo(-0.62 * k, 0.8 * k);
      ctx.lineTo(0.62 * k, 0.8 * k);
      ctx.lineTo(0.62 * k, -0.25 * k);
      ctx.moveTo(-0.18 * k, 0.8 * k);
      ctx.lineTo(-0.18 * k, 0.3 * k);
      ctx.lineTo(0.18 * k, 0.3 * k);
      ctx.lineTo(0.18 * k, 0.8 * k);
      break;
    case "tree":
      ctx.moveTo(0, -0.9 * k);
      ctx.lineTo(0.45 * k, -0.35 * k);
      ctx.lineTo(0.22 * k, -0.35 * k);
      ctx.lineTo(0.7 * k, 0.25 * k);
      ctx.lineTo(0.12 * k, 0.25 * k);
      ctx.lineTo(0.12 * k, 0.85 * k);
      ctx.lineTo(-0.12 * k, 0.85 * k);
      ctx.lineTo(-0.12 * k, 0.25 * k);
      ctx.lineTo(-0.7 * k, 0.25 * k);
      ctx.lineTo(-0.22 * k, -0.35 * k);
      ctx.lineTo(-0.45 * k, -0.35 * k);
      ctx.closePath();
      break;
    case "cloud":
      ctx.moveTo(-0.6 * k, 0.45 * k);
      ctx.arc(-0.5 * k, 0.1 * k, 0.35 * k, Math.PI * 0.5, Math.PI * 1.45);
      ctx.arc(-0.05 * k, -0.2 * k, 0.45 * k, Math.PI * 1.1, Math.PI * 1.9);
      ctx.arc(0.5 * k, 0.1 * k, 0.35 * k, Math.PI * 1.55, Math.PI * 0.5);
      ctx.closePath();
      break;
    case "tower":
      ctx.moveTo(-0.45 * k, 0.85 * k);
      ctx.lineTo(-0.12 * k, -0.6 * k);
      ctx.lineTo(0.12 * k, -0.6 * k);
      ctx.lineTo(0.45 * k, 0.85 * k);
      ctx.moveTo(-0.33 * k, 0.35 * k);
      ctx.lineTo(0.33 * k, 0.35 * k);
      ctx.moveTo(-0.22 * k, -0.1 * k);
      ctx.lineTo(0.22 * k, -0.1 * k);
      ctx.moveTo(-0.3 * k, 0.35 * k);
      ctx.lineTo(0.2 * k, -0.1 * k);
      break;
  }
  ctx.stroke();
  if (kind === "tower") {
    ctx.fillStyle = "#f0826e";
    ctx.beginPath();
    ctx.arc(0, -0.78 * k, 0.12 * k, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function clampLevel(n: number): AonLevel {
  return Math.max(1, Math.min(5, Math.round(n) || 1)) as AonLevel;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function resultText(n: number): string {
  return n < 0 ? `−${Math.abs(n)}` : String(n);
}

export function MultitareaExercise(props: AonRunProps) {
  const { mode, seed, onFinish, onQuit } = props;
  const isExam = mode === "exam";
  const isTutorial = mode === "tutorial";
  const feedbackOn = !isExam;
  const examTotal = props.examSec ?? (props.sessionSec > 0 ? props.sessionSec : 300);
  const sessionSec = props.sessionSec > 0 ? props.sessionSec : isTutorial ? 25 : 90;
  const fixedLevel: AonLevel = isTutorial ? 1 : clampLevel(props.level);
  const startLevel: AonLevel = isExam ? 1 : fixedLevel;

  const source = useRef<MtSource | null>(null);
  if (source.current === null) {
    source.current = isTutorial ? createMtTutorialSource() : createMtSource(seed);
  }

  const sim = useRef({
    t: 0,
    level: startLevel,
    maxLevel: startLevel,
    calc: {
      op: null,
      id: 0,
      level: startLevel,
      shownAt: 0,
      expiresAt: 0,
      nextAt: 0.6,
      lastSpawn: -10,
      fbUntil: 0,
    } as CalcSlot,
    sym: {
      set: null,
      id: 0,
      level: startLevel,
      shownAt: 0,
      expiresAt: 0,
      nextAt: 2.6,
      lastSpawn: -10,
      fbUntil: 0,
    } as SymSlot,
    x: 0,
    targetX: null as number | null,
    obs: [] as FlightOb[],
    obId: 0,
    nextWaveAt: 1.0,
    distance: 0,
    hitAt: -10,
    hudKey: "",
  });
  const tally = useRef(emptyMtTally());
  const rtCalc = useRef<number[]>([]);
  const rtSym = useRef<number[]>([]);
  const levelRows = useRef<AonBreakdownRow[]>([]);
  const input = useRef({ kLeft: false, kRight: false, bLeft: false, bRight: false });
  const lastAnswerKeyAt = useRef(-1e9);
  const finished = useRef(false);
  const pausedRef = useRef(false);

  const [calcView, setCalcView] = useState<{ id: number; text: string } | null>(null);
  const [symView, setSymView] = useState<{ id: number; set: MtSymbolSet; mono: boolean } | null>(
    null,
  );
  const [calcFb, setCalcFb] = useState<Feedback | null>(null);
  const [symFb, setSymFb] = useState<Feedback | null>(null);
  const [hud, setHud] = useState({ progress: 0, level: startLevel, collisions: 0 });
  const [paused, setPaused] = useState(false);
  const [done, setDone] = useState(false);

  const elapsed = useElapsed();
  const interruptions = useInterruptions();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const calcBarRef = useRef<HTMLElement>(null);
  const symBarRef = useRef<HTMLElement>(null);
  const [size, setSize] = useState({ w: 440, h: Math.round(440 / MT_MAP_ASPECT) });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = Math.round(clamp(el.clientWidth, 240, 520));
      setSize((prev) => (prev.w === w ? prev : { w, h: Math.round(w / MT_MAP_ASPECT) }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    setDone(true);
    const s = sim.current;
    onFinish(
      buildMtOutcome({
        tally: { ...tally.current },
        rtCalc: rtCalc.current.slice(),
        rtSym: rtSym.current.slice(),
        durationSec: Math.round((isExam ? Math.min(examTotal, elapsed()) : s.t) * 10) / 10,
        levelReached: s.maxLevel,
        interruptions: interruptions.current,
        extraRows: isExam ? levelRows.current.map((r) => ({ ...r })) : [],
      }),
    );
  }, [onFinish, isExam, examTotal, elapsed, interruptions]);

  const remaining = useExamClock(isExam ? examTotal : null, finish);

  const showCalcFb = useCallback((fb: Feedback) => {
    sim.current.calc.fbUntil = sim.current.t + FEEDBACK_SEC;
    setCalcFb(fb);
  }, []);
  const showSymFb = useCallback((fb: Feedback) => {
    sim.current.sym.fbUntil = sim.current.t + FEEDBACK_SEC;
    setSymFb(fb);
  }, []);

  const resolveCalc = useCallback(
    (answer: boolean | null) => {
      const s = sim.current;
      const c = s.calc;
      const op = c.op;
      if (!op) return;
      const P = source.current!.params(s.level);
      const ok = answer !== null && answer === op.isCorrect;
      if (answer === null) tally.current.calcOmitted++;
      else if (ok) tally.current.calcCorrect++;
      else tally.current.calcIncorrect++;
      if (answer !== null) rtCalc.current.push(Math.max(0, s.t - c.shownAt));
      if (isExam) tallyRow(levelRows.current, "Nivel", levelName(c.level), ok);
      c.op = null;
      c.nextAt = s.t + P.calc.gapSec;
      setCalcView(null);
      if (!feedbackOn) {
        if (answer !== null) showCalcFb({ kind: "ack", text: "" });
        return;
      }
      if (answer === null) {
        showCalcFb({
          kind: "miss",
          text: op.isCorrect
            ? "Sin respuesta · era correcta"
            : `Sin respuesta · resultado real ${resultText(op.correct)}`,
        });
      } else if (ok) {
        showCalcFb({ kind: "ok", text: "✓ Bien" });
      } else {
        showCalcFb({
          kind: "bad",
          text: op.isCorrect
            ? "✗ El resultado era correcto"
            : `✗ Resultado real ${resultText(op.correct)}`,
        });
      }
    },
    [isExam, feedbackOn, showCalcFb],
  );

  const resolveSym = useCallback(
    (saysRepeat: boolean | null) => {
      const s = sim.current;
      const y = s.sym;
      const set = y.set;
      if (!set) return;
      const P = source.current!.params(s.level);
      const ok = saysRepeat !== null && saysRepeat === set.hasRepeat;
      if (saysRepeat === null) tally.current.symOmitted++;
      else if (ok) tally.current.symCorrect++;
      else tally.current.symIncorrect++;
      if (set.hasRepeat) {
        tally.current.repeatSets++;
        if (saysRepeat === true) tally.current.repeatHits++;
      }
      if (saysRepeat !== null) rtSym.current.push(Math.max(0, s.t - y.shownAt));
      if (isExam) tallyRow(levelRows.current, "Nivel", levelName(y.level), ok);
      y.set = null;
      y.nextAt = s.t + P.sym.gapSec;
      setSymView(null);
      if (!feedbackOn) {
        if (saysRepeat !== null) showSymFb({ kind: "ack", text: "" });
        return;
      }
      if (saysRepeat === null) {
        showSymFb({
          kind: "miss",
          text: set.hasRepeat ? "Sin respuesta · había repetida" : "Sin respuesta · eran distintas",
        });
      } else if (ok) {
        showSymFb({ kind: "ok", text: "✓ Bien" });
      } else {
        showSymFb({
          kind: "bad",
          text: set.hasRepeat ? "✗ Había un símbolo repetido" : "✗ Todos eran distintos",
        });
      }
    },
    [isExam, feedbackOn, showSymFb],
  );

  const answerCalc = useCallback(
    (saysCorrect: boolean) => {
      if (finished.current || pausedRef.current) return;
      resolveCalc(saysCorrect);
    },
    [resolveCalc],
  );
  const answerSym = useCallback(
    (saysRepeat: boolean) => {
      if (finished.current || pausedRef.current) return;
      resolveSym(saysRepeat);
    },
    [resolveSym],
  );

  const step = useCallback(
    (t: number, dt: number) => {
      if (finished.current) return;
      const s = sim.current;
      const src = source.current!;
      s.t = t;
      const lvl: AonLevel = isExam ? examLevelAt(elapsed() / examTotal) : fixedLevel;
      s.level = lvl;
      if (lvl > s.maxLevel) s.maxLevel = lvl;
      if (!isExam && t >= sessionSec) {
        finish();
        return;
      }
      const P = src.params(lvl);

      // ── Operación ──
      const c = s.calc;
      if (c.op && t >= c.expiresAt) {
        resolveCalc(null);
      } else if (!c.op && t >= c.nextAt) {
        if (t - s.sym.lastSpawn < STAGGER_SEC) {
          c.nextAt = s.sym.lastSpawn + STAGGER_SEC;
        } else {
          const op = src.nextOperation(lvl);
          c.op = op;
          c.id++;
          c.level = lvl;
          c.shownAt = t;
          c.expiresAt = t + P.calc.windowSec;
          c.lastSpawn = t;
          setCalcView({ id: c.id, text: formatOperation(op) });
        }
      }
      if (c.fbUntil > 0 && t >= c.fbUntil) {
        c.fbUntil = 0;
        setCalcFb(null);
      }

      // ── Figuras ──
      const y = s.sym;
      if (y.set && t >= y.expiresAt) {
        resolveSym(null);
      } else if (!y.set && t >= y.nextAt) {
        if (t - c.lastSpawn < STAGGER_SEC) {
          y.nextAt = c.lastSpawn + STAGGER_SEC;
        } else {
          const set = src.nextSymbols(lvl);
          y.set = set;
          y.id++;
          y.level = lvl;
          y.shownAt = t;
          y.expiresAt = t + P.sym.windowSec;
          y.lastSpawn = t;
          setSymView({ id: y.id, set, mono: P.sym.mono });
        }
      }
      if (y.fbUntil > 0 && t >= y.fbUntil) {
        y.fbUntil = 0;
        setSymFb(null);
      }

      // ── Vuelo ──
      const inp = input.current;
      const dir = (inp.kLeft || inp.bLeft ? -1 : 0) + (inp.kRight || inp.bRight ? 1 : 0);
      const maxStep = MT_PLANE_SPEED * dt;
      if (dir !== 0) {
        s.targetX = null;
        s.x += dir * maxStep;
      } else if (s.targetX !== null) {
        s.x += clamp(s.targetX - s.x, -maxStep, maxStep);
      }
      s.x = clamp(s.x, -1 + MT_PLANE_HALF, 1 - MT_PLANE_HALF);
      const vy = P.flight.speed * dt;
      s.distance += vy;
      for (const ob of s.obs) {
        ob.y += vy;
        if (!ob.hit && !ob.counted && mtCollides(s.x, ob)) {
          ob.hit = true;
          s.hitAt = t;
          tally.current.collisions++;
        }
        if (!ob.counted && mtPassedPlane(ob.y, ob.half)) {
          ob.counted = true;
          tally.current.obstacles++;
        }
      }
      if (s.obs.length > 0 && s.obs[0].y > 1.3) s.obs = s.obs.filter((ob) => ob.y <= 1.3);
      if (t >= s.nextWaveAt) {
        const wave = src.nextWave(lvl);
        for (const o of wave.obstacles) {
          s.obs.push({ ...o, id: s.obId++, y: MT_SPAWN_Y, hit: false, counted: false });
        }
        s.nextWaveAt = t + wave.nextInSec;
      }

      // ── HUD (re-render acotado) ──
      const progress = isExam ? 0 : Math.floor((t / sessionSec) * 100) / 100;
      const col = tally.current.collisions;
      const hudKey = `${progress}|${lvl}|${col}`;
      if (hudKey !== s.hudKey) {
        s.hudKey = hudKey;
        setHud({ progress, level: lvl, collisions: col });
      }
    },
    [isExam, elapsed, examTotal, fixedLevel, sessionSec, finish, resolveCalc, resolveSym],
  );

  const draw = useCallback(() => {
    const s = sim.current;
    const bar = (el: HTMLElement | null, on: boolean, shownAt: number, expiresAt: number) => {
      if (!el) return;
      const frac = on ? clamp((expiresAt - s.t) / Math.max(0.01, expiresAt - shownAt), 0, 1) : 0;
      el.style.transform = `scaleX(${frac.toFixed(3)})`;
      el.dataset.urgent = frac < 0.3 ? "true" : "false";
    };
    bar(calcBarRef.current, !!s.calc.op, s.calc.shownAt, s.calc.expiresAt);
    bar(symBarRef.current, !!s.sym.set, s.sym.shownAt, s.sym.expiresAt);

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
    ctx.fillStyle = "#040c1a";
    ctx.fillRect(0, 0, w, h);

    // Cuadrícula del mapa, desplazándose con el avance.
    const cell = w / 8;
    const off = (s.distance * h) % cell;
    ctx.strokeStyle = "rgba(95,212,230,0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = cell; gx < w; gx += cell) {
      ctx.moveTo(gx + 0.5, 0);
      ctx.lineTo(gx + 0.5, h);
    }
    for (let gy = off - cell; gy < h; gy += cell) {
      ctx.moveTo(0, gy + 0.5);
      ctx.lineTo(w, gy + 0.5);
    }
    ctx.stroke();
    // Pasillo central tenue (como en la maqueta).
    ctx.strokeStyle = "rgba(227,201,138,0.12)";
    ctx.setLineDash([6, 10]);
    ctx.lineDashOffset = -s.distance * h;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();
    ctx.setLineDash([]);

    const toPx = (x: number) => ((x + 1) / 2) * w;
    const unit = w / 2;
    for (const ob of s.obs) {
      const color = ob.hit ? "#f0826e" : OB_COLOR[ob.kind];
      drawObstacle(ctx, ob.kind, toPx(ob.x), ob.y * h, ob.half * unit, color);
    }

    const tSec = performance.now() / 1000;
    const dir =
      (input.current.kLeft || input.current.bLeft ? -1 : 0) +
      (input.current.kRight || input.current.bRight ? 1 : 0);
    drawPlane(ctx, toPx(s.x), MT_PLANE_Y * h, MT_PLANE_HALF * unit * 1.15, dir * 0.25, tSec);

    // Penalización visual de choque.
    const since = s.t - s.hitAt;
    if (since >= 0 && since < 0.4) {
      ctx.fillStyle = `rgba(240,130,110,${(0.32 * (1 - since / 0.4)).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }, [size]);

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
    const inp = input.current;
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest("input,textarea,select,[contenteditable='true']")
      ) {
        return;
      }
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === "ArrowLeft" || k === "a" || e.code === "KeyA") {
        e.preventDefault();
        inp.kLeft = true;
        return;
      }
      if (k === "ArrowRight" || k === "d" || e.code === "KeyD") {
        e.preventDefault();
        inp.kRight = true;
        return;
      }
      const isJ = k === "j" || e.code === "KeyJ";
      const isK = k === "k" || e.code === "KeyK";
      const isSpace = k === " " || e.code === "Space";
      const isB = k === "b" || e.code === "KeyB";
      if (!(isJ || isK || isSpace || isB)) return;
      e.preventDefault();
      lastAnswerKeyAt.current = performance.now();
      if (e.repeat) return;
      if (isJ) answerCalc(true);
      else if (isK) answerCalc(false);
      else if (isSpace) answerSym(true);
      else answerSym(false);
    };
    const up = (e: KeyboardEvent) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === "ArrowLeft" || k === "a" || e.code === "KeyA") inp.kLeft = false;
      if (k === "ArrowRight" || k === "d" || e.code === "KeyD") inp.kRight = false;
      if (k === " " || e.code === "Space") e.preventDefault();
    };
    const blur = () => {
      inp.kLeft = false;
      inp.kRight = false;
      inp.bLeft = false;
      inp.bRight = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      blur();
    };
  }, [done, answerCalc, answerSym]);

  /**
   * Clic en los botones de respuesta. Se ignora el «clic» sintético que
   * genera Espacio/Enter sobre un botón enfocado justo después de una tecla de
   * respuesta (evita que Espacio sobre «Correcto» responda dos tareas).
   */
  const onAnswerClick = (fn: () => void) => (e: MouseEvent<HTMLButtonElement>) => {
    if (e.detail === 0 && performance.now() - lastAnswerKeyAt.current < 400) return;
    if (e.detail > 0) e.currentTarget.blur();
    fn();
  };

  const holdBtn = (side: "bLeft" | "bRight") => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      input.current[side] = true;
    },
    onPointerUp: () => {
      input.current[side] = false;
    },
    onPointerCancel: () => {
      input.current[side] = false;
    },
    onLostPointerCapture: () => {
      input.current[side] = false;
    },
    onContextMenu: (e: MouseEvent) => e.preventDefault(),
  });

  const pointerToX = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
  };
  const dragging = useRef(false);
  const onCanvasDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = true;
    sim.current.targetX = pointerToX(e);
  };
  const onCanvasMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (dragging.current) sim.current.targetX = pointerToX(e);
  };
  const onCanvasUp = () => {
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
    ? "Examen · Atención dividida"
    : isTutorial
      ? "Tutorial · Demostración guiada"
      : `Práctica · ${levelName(fixedLevel)}`;

  return (
    <AonFrame
      title="Multitarea"
      mode={mode}
      badge={badge}
      remainingSec={isExam ? remaining : null}
      totalSec={isExam ? examTotal : null}
      progress={isExam ? null : hud.progress}
      tag={tag}
      hint="J / K operación · Espacio / B figuras · ← → o A D aeronave"
      onQuit={onQuit}
      wide
    >
      <div className="ax-multitarea">
        <section
          className="ax-multitarea-panel"
          data-flash={calcFb?.kind ?? undefined}
          aria-label="Operación"
        >
          <header className="ax-multitarea-label">Operación</header>
          <div className="ax-multitarea-op" aria-live="polite">
            {calcView ? (
              <span key={calcView.id}>{calcView.text}</span>
            ) : (
              <span className="ax-multitarea-wait">· · ·</span>
            )}
          </div>
          <div className="ax-multitarea-bar" aria-hidden="true">
            <i ref={calcBarRef} />
          </div>
          <div className="ax-multitarea-actions">
            <button
              type="button"
              className="ax-multitarea-btn"
              aria-label="La operación es correcta (tecla J)"
              onClick={onAnswerClick(() => answerCalc(true))}
            >
              ✓ Correcto <kbd>J</kbd>
            </button>
            <button
              type="button"
              className="ax-multitarea-btn"
              aria-label="La operación es incorrecta (tecla K)"
              onClick={onAnswerClick(() => answerCalc(false))}
            >
              ✗ Incorrecto <kbd>K</kbd>
            </button>
          </div>
          <p className="ax-multitarea-fb" role="status">
            {calcFb?.text ?? ""}
          </p>
        </section>

        <section
          className="ax-multitarea-panel"
          data-flash={symFb?.kind ?? undefined}
          aria-label="Figuras"
        >
          <header className="ax-multitarea-label">Figuras</header>
          <div
            className="ax-multitarea-symbols"
            role="img"
            aria-label={
              symView
                ? `Símbolos: ${symView.set.symbols.map(symbolLabel).join(", ")}`
                : "Esperando el siguiente conjunto"
            }
          >
            {symView ? (
              symView.set.symbols.map((sym, i) => (
                <SymbolGlyph key={`${symView.id}-${i}`} sym={sym} mono={symView.mono} />
              ))
            ) : (
              <span className="ax-multitarea-wait">· · ·</span>
            )}
          </div>
          <div className="ax-multitarea-bar" aria-hidden="true">
            <i ref={symBarRef} />
          </div>
          <div className="ax-multitarea-actions">
            <button
              type="button"
              className="ax-multitarea-btn"
              aria-label="Hay un símbolo repetido (Espacio)"
              onClick={onAnswerClick(() => answerSym(true))}
            >
              Repetida <kbd>Espacio</kbd>
            </button>
            <button
              type="button"
              className="ax-multitarea-btn"
              aria-label="Todos los símbolos son distintos (tecla B)"
              onClick={onAnswerClick(() => answerSym(false))}
            >
              Distintas <kbd>B</kbd>
            </button>
          </div>
          <p className="ax-multitarea-fb" role="status">
            {symFb?.text ?? ""}
          </p>
        </section>

        <section className="ax-multitarea-panel is-flight" aria-label="Vuelo">
          <header className="ax-multitarea-label">
            Vuelo
            {feedbackOn && (
              <span className="ax-multitarea-count">Colisiones: {hud.collisions}</span>
            )}
          </header>
          <div ref={wrapRef} className="ax-multitarea-map">
            <canvas
              ref={canvasRef}
              className="ax-multitarea-canvas"
              style={{ width: size.w, height: size.h }}
              role="img"
              aria-label="Mapa de vuelo: mueve la aeronave a los lados para esquivar los obstáculos"
              onPointerDown={onCanvasDown}
              onPointerMove={onCanvasMove}
              onPointerUp={onCanvasUp}
              onPointerCancel={onCanvasUp}
            />
          </div>
          <div className="ax-multitarea-steer">
            <button
              type="button"
              className="ax-multitarea-btn is-steer"
              aria-label="Mover la aeronave a la izquierda (← o A)"
              {...holdBtn("bLeft")}
            >
              ← <kbd>A</kbd>
            </button>
            <button
              type="button"
              className="ax-multitarea-btn is-steer"
              aria-label="Mover la aeronave a la derecha (→ o D)"
              {...holdBtn("bRight")}
            >
              <kbd>D</kbd> →
            </button>
          </div>
        </section>

        {paused && (
          <div className="cx-overlay" role="dialog" aria-label="Sesión en pausa">
            <strong className="ax-multitarea-pause">Sesión en pausa</strong>
            <p className="ax-multitarea-pause-text">La interrupción queda registrada.</p>
            <button type="button" className="cx-btn is-gold ax-multitarea-resume" onClick={resume}>
              Reanudar
            </button>
          </div>
        )}
      </div>
    </AonFrame>
  );
}
