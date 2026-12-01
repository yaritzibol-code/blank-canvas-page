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
 *
 * Presentación: el mapa de vuelo dibuja el terreno nocturno (textura que se
 * desplaza con la velocidad del nivel), la aeronave como sprite 3D con alabeo
 * y los obstáculos como sprites (árbol, casa, nube, globo, antena) anclados a
 * su caja de colisión real (`MT_OBSTACLE_SHAPE`). Sonido y efectos pasan por
 * `useAonFx`: las reglas de Examen (sin revelar aciertos) viven allí.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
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
  mtClearance,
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
import { useAonFx, type FeedbackKind } from "@/components/aon/fx";
import { AON_SPRITES, AON_TEXTURES } from "@/components/aon/art";
import { useImages } from "@/components/aon/use-image";
import { useGameLoop } from "@/components/compass/use-game-loop";
import { drawPlane } from "@/components/compass/sprites";
import type { LoopHandle } from "@/lib/game-audio";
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
  /** Ya se evaluó el paso cercano (zumbido) al cruzar la línea de la aeronave. */
  passed: boolean;
  /** Tiempo simulado del choque (para el parpadeo del obstáculo). */
  hitT: number;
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

function SymbolGlyph({ sym, mono, index }: { sym: MtSymbol; mono: boolean; index: number }) {
  const color = mono ? CYAN : SHAPE_COLOR[sym.shape];
  return (
    <span className="ax-multitarea-glyph" style={{ "--mt-c": color, "--i": index } as CSSProperties}>
      <svg
        viewBox="-12 -12 24 24"
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinejoin="round"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <g transform={`rotate(${sym.rot})`}>{SHAPE_SVG[sym.shape]}</g>
      </svg>
    </span>
  );
}

/* ── Mapa de vuelo: sprites 3D anclados a su caja de colisión ─────────── */

const MAP_IMAGES = {
  terrain: AON_TEXTURES.terrain,
  plane: AON_SPRITES.planeTop,
  tree: AON_SPRITES.tree,
  house: AON_SPRITES.house,
  cloud: AON_SPRITES.cloud,
  balloon: AON_SPRITES.balloon,
  tower: AON_SPRITES.tower,
} as const;
type MapImages = Partial<Record<keyof typeof MAP_IMAGES, HTMLImageElement>>;

/**
 * Caja de colisión de cada obstáculo medida sobre su sprite (px del WebP de
 * referencia `w`×`h`): [x0, x1] × [y0, y1] queda dentro del cuerpo visible
 * (sin sombra ni partes finas). La proporción (y1−y0)/(x1−x0) coincide con
 * `MT_OBSTACLE_SHAPE[kind].depth`, así que el dibujo y la colisión coinciden.
 */
const SPRITE_BOX: Record<
  MtObstacleKind,
  { w: number; h: number; x0: number; x1: number; y0: number; y1: number }
> = {
  tree: { w: 188, h: 256, x0: 22, x1: 156, y0: 84, y1: 200 },
  house: { w: 256, h: 255, x0: 40, x1: 205, y0: 70, y1: 200 },
  cloud: { w: 223, h: 256, x0: 22, x1: 200, y0: 56, y1: 196 },
  balloon: { w: 224, h: 256, x0: 22, x1: 190, y0: 34, y1: 168 },
  tower: { w: 58, h: 256, x0: 12, x1: 46, y0: 160, y1: 236 },
};

/** Avión cenital (512²): centro de la caja y semilado que cubre la caja. */
const PLANE_BOX = { size: 512, cx: 248, cy: 252, half: 163 };
const PLANE_ENGINES: readonly [number, number][] = [
  [178, 206],
  [316, 206],
];

/** Versión teñida de rojo de un sprite (obstáculo chocado), cacheada. */
const tintCache = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
function tinted(img: HTMLImageElement): HTMLCanvasElement | null {
  let c = tintCache.get(img);
  if (c) return c;
  if (typeof document === "undefined") return null;
  c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext("2d");
  if (!g) return null;
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = "source-atop";
  g.fillStyle = "rgba(240,110,90,0.62)";
  g.fillRect(0, 0, c.width, c.height);
  tintCache.set(img, c);
  return c;
}

const OB_COLOR: Record<MtObstacleKind, string> = {
  house: "#e3c98a",
  tree: "#5fd4e6",
  cloud: "#e6eef8",
  tower: "#f3c969",
  balloon: "#f0826e",
};

/** Respaldo vectorial (trazo neón) si el sprite no cargó. */
function drawObstacleVector(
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
      break;
    case "tree":
      ctx.moveTo(0, -0.9 * k);
      ctx.lineTo(0.7 * k, 0.25 * k);
      ctx.lineTo(0.12 * k, 0.25 * k);
      ctx.lineTo(0.12 * k, 0.85 * k);
      ctx.lineTo(-0.12 * k, 0.85 * k);
      ctx.lineTo(-0.12 * k, 0.25 * k);
      ctx.lineTo(-0.7 * k, 0.25 * k);
      ctx.closePath();
      break;
    case "cloud":
      ctx.moveTo(-0.6 * k, 0.45 * k);
      ctx.arc(-0.5 * k, 0.1 * k, 0.35 * k, Math.PI * 0.5, Math.PI * 1.45);
      ctx.arc(-0.05 * k, -0.2 * k, 0.45 * k, Math.PI * 1.1, Math.PI * 1.9);
      ctx.arc(0.5 * k, 0.1 * k, 0.35 * k, Math.PI * 1.55, Math.PI * 0.5);
      ctx.closePath();
      break;
    case "balloon":
      ctx.arc(0, -0.15 * k, 0.75 * k, 0, Math.PI * 2);
      ctx.moveTo(-0.2 * k, 0.75 * k);
      ctx.lineTo(0.2 * k, 0.75 * k);
      break;
    case "tower":
      ctx.moveTo(-k, 1.6 * k);
      ctx.lineTo(-0.25 * k, -1.6 * k);
      ctx.lineTo(0.25 * k, -1.6 * k);
      ctx.lineTo(k, 1.6 * k);
      break;
  }
  ctx.stroke();
  ctx.restore();
}

/** Dibuja un obstáculo con su sprite (o el respaldo) centrado en su caja. */
function drawObstacle(
  ctx: CanvasRenderingContext2D,
  ob: FlightOb,
  px: number,
  py: number,
  unit: number,
  img: HTMLImageElement | undefined,
) {
  const halfPx = ob.half * unit;
  if (!img) {
    drawObstacleVector(ctx, ob.kind, px, py, halfPx, ob.hit ? "#f0826e" : OB_COLOR[ob.kind]);
    return;
  }
  const b = SPRITE_BOX[ob.kind];
  // Escala del WebP real respecto de la referencia medida.
  const sx = img.naturalWidth / b.w;
  const sy = img.naturalHeight / b.h;
  const k = (2 * halfPx) / ((b.x1 - b.x0) * sx);
  const dw = img.naturalWidth * k;
  const dh = img.naturalHeight * k;
  const dx = px - ((b.x0 + b.x1) / 2) * sx * k;
  const dy = py - ((b.y0 + b.y1) / 2) * sy * k;
  const src = ob.hit ? (tinted(img) ?? img) : img;
  ctx.drawImage(src, dx, dy, dw, dh);
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

/** Reinicia una animación CSS de pulsación en un botón. */
function pressPulse(el: HTMLElement | null) {
  if (!el) return;
  el.classList.remove("is-press");
  void el.offsetWidth;
  el.classList.add("is-press");
}

/** Color de la barra de vencimiento: cian → oro → rojo al acercarse el fin. */
function barColor(frac: number): string {
  const hue = frac > 0.5 ? 45 + ((frac - 0.5) / 0.5) * 143 : 6 + (frac / 0.5) * 39;
  return `hsl(${hue.toFixed(0)} 85% ${frac < 0.25 ? 62 : 60}%)`;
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
  const fx = useAonFx();
  const fxRef = useRef(fx);
  fxRef.current = fx;
  const imgs = useImages(MAP_IMAGES);
  const imgsRef = useRef<MapImages>(imgs);
  imgsRef.current = imgs;
  const reducedMotion = useRef(prefersReducedMotion());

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
    /** Velocidad lateral suavizada (unidades de x/s) para el alabeo. */
    vx: 0,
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
  const calcPanelRef = useRef<HTMLElement>(null);
  const symPanelRef = useRef<HTMLElement>(null);
  const btnCalcOk = useRef<HTMLButtonElement>(null);
  const btnCalcBad = useRef<HTMLButtonElement>(null);
  const btnSymRep = useRef<HTMLButtonElement>(null);
  const btnSymDist = useRef<HTMLButtonElement>(null);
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
      // Sonido/efecto de respuesta: en Examen `fx` sólo confirma, sin revelar.
      const kind: FeedbackKind = answer === null ? "timeout" : ok ? "correct" : "wrong";
      fxRef.current.feedback(
        kind,
        answer === null
          ? calcPanelRef.current
          : answer
            ? btnCalcOk.current
            : btnCalcBad.current,
      );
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
      const kind: FeedbackKind = saysRepeat === null ? "timeout" : ok ? "correct" : "wrong";
      fxRef.current.feedback(
        kind,
        saysRepeat === null
          ? symPanelRef.current
          : saysRepeat
            ? btnSymRep.current
            : btnSymDist.current,
      );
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
      pressPulse(saysCorrect ? btnCalcOk.current : btnCalcBad.current);
      fxRef.current.sfx("ui_select", { volume: 0.5 });
      resolveCalc(saysCorrect);
    },
    [resolveCalc],
  );
  const answerSym = useCallback(
    (saysRepeat: boolean) => {
      if (finished.current || pausedRef.current) return;
      pressPulse(saysRepeat ? btnSymRep.current : btnSymDist.current);
      fxRef.current.sfx("ui_select", { volume: 0.5 });
      resolveSym(saysRepeat);
    },
    [resolveSym],
  );

  /** Punto (coordenadas de pantalla) de la aeronave, para anclar efectos. */
  const planePoint = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return {
      x: r.left + ((sim.current.x + 1) / 2) * r.width,
      y: r.top + MT_PLANE_Y * r.height,
    };
  }, []);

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
      const prevX = s.x;
      if (dir !== 0) {
        s.targetX = null;
        s.x += dir * maxStep;
      } else if (s.targetX !== null) {
        s.x += clamp(s.targetX - s.x, -maxStep, maxStep);
      }
      s.x = clamp(s.x, -1 + MT_PLANE_HALF, 1 - MT_PLANE_HALF);
      // Velocidad lateral suavizada (≈80 ms) para el alabeo del sprite.
      s.vx += ((s.x - prevX) / dt - s.vx) * Math.min(1, dt * 12);
      const vy = P.flight.speed * dt;
      s.distance += vy;
      for (const ob of s.obs) {
        ob.y += vy;
        if (!ob.hit && !ob.counted && mtCollides(s.x, ob)) {
          ob.hit = true;
          ob.hitT = t;
          s.hitAt = t;
          tally.current.collisions++;
          fxRef.current.collision(planePoint());
        }
        if (!ob.passed && ob.y >= MT_PLANE_Y) {
          // Paso cercano: zumbido suave hacia el lado del obstáculo.
          ob.passed = true;
          const gap = mtClearance(s.x, ob);
          if (!ob.hit && gap >= 0 && gap < 0.12) {
            fxRef.current.sfx("whoosh", {
              volume: 0.18 + (0.12 - gap) * 1.6,
              pan: clamp((ob.x - s.x) * 1.4, -0.9, 0.9),
            });
          }
        }
        if (!ob.counted && mtPassedPlane(ob.y, ob.half, ob.depth)) {
          ob.counted = true;
          tally.current.obstacles++;
        }
      }
      if (s.obs.length > 0 && s.obs[0].y > 1.5) s.obs = s.obs.filter((ob) => ob.y <= 1.5);
      if (t >= s.nextWaveAt) {
        const wave = src.nextWave(lvl);
        for (const o of wave.obstacles) {
          s.obs.push({
            ...o,
            id: s.obId++,
            y: MT_SPAWN_Y,
            hit: false,
            counted: false,
            passed: false,
            hitT: 0,
          });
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
    [
      isExam,
      elapsed,
      examTotal,
      fixedLevel,
      sessionSec,
      finish,
      resolveCalc,
      resolveSym,
      planePoint,
    ],
  );

  const draw = useCallback(() => {
    const s = sim.current;
    const bar = (el: HTMLElement | null, on: boolean, shownAt: number, expiresAt: number) => {
      if (!el) return;
      const frac = on ? clamp((expiresAt - s.t) / Math.max(0.01, expiresAt - shownAt), 0, 1) : 0;
      el.style.transform = `scaleX(${frac.toFixed(3)})`;
      const color = barColor(frac);
      el.style.backgroundColor = color;
      el.style.boxShadow = `0 0 8px ${color}`;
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
    const im = imgsRef.current;
    const reduced = reducedMotion.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#040c1a";
    ctx.fillRect(0, 0, w, h);

    // ── Terreno: textura nocturna repetida en vertical, avanza con el nivel.
    const scroll = s.distance * h;
    if (im.terrain) {
      const tw = w;
      const th = (im.terrain.naturalHeight * w) / im.terrain.naturalWidth;
      const off = scroll % th;
      for (let ty = off - th; ty < h; ty += th) {
        // +1 px de solape evita costuras por redondeo entre losetas.
        ctx.drawImage(im.terrain, 0, Math.floor(ty), tw, Math.ceil(th) + 1);
      }
      // Velo para que los sprites resalten sobre el mapa.
      ctx.fillStyle = "rgba(4,12,26,0.28)";
      ctx.fillRect(0, 0, w, h);
    } else {
      const cell = w / 8;
      const off = scroll % cell;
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
    }
    // Pasillo central tenue (como en la maqueta).
    ctx.strokeStyle = "rgba(227,201,138,0.14)";
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 12]);
    ctx.lineDashOffset = -scroll;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();
    ctx.setLineDash([]);

    // ── Obstáculos: de arriba hacia abajo (los más cercanos tapan a los lejanos).
    const toPx = (x: number) => ((x + 1) / 2) * w;
    const unit = w / 2;
    const obs = s.obs.length > 1 ? [...s.obs].sort((m, n) => m.y - n.y) : s.obs;
    for (const ob of obs) {
      const fade = clamp((ob.y - MT_SPAWN_Y) / 0.1, 0, 1);
      if (fade <= 0) continue;
      let alpha = fade;
      if (ob.hit) {
        // Chocado: parpadea medio segundo y queda «fantasma» (ya no cuenta).
        const since = s.t - ob.hitT;
        alpha *= since < 0.5 && !reduced ? (Math.floor(since * 16) % 2 ? 0.35 : 0.95) : 0.5;
      }
      ctx.globalAlpha = alpha;
      drawObstacle(ctx, ob, toPx(ob.x), ob.y * h, unit, im[ob.kind]);
    }
    ctx.globalAlpha = 1;
    // DEBUG-HITBOX-START
    if ((window as unknown as { __mtHit?: boolean }).__mtHit) {
      ctx.strokeStyle = "#ff00ff";
      ctx.lineWidth = 1.5;
      for (const ob of s.obs) {
        const hy = ob.half * (ob.depth ?? 1) * unit;
        ctx.strokeRect(toPx(ob.x) - ob.half * unit, ob.y * h - hy, 2 * ob.half * unit, 2 * hy);
      }
      ctx.strokeRect(toPx(s.x) - MT_PLANE_HALF * unit, MT_PLANE_Y * h - MT_PLANE_HALF * unit, 2 * MT_PLANE_HALF * unit, 2 * MT_PLANE_HALF * unit);
    }
    // DEBUG-HITBOX-END

    // ── Aeronave: sprite con alabeo (giro ±10° y envergadura comprimida).
    const tSec = performance.now() / 1000;
    const px = toPx(s.x);
    const py = MT_PLANE_Y * h;
    const bank = clamp(s.vx / MT_PLANE_SPEED, -1, 1);
    if (im.plane) {
      const k = (MT_PLANE_HALF * unit) / PLANE_BOX.half;
      const size = PLANE_BOX.size * k;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(((reduced ? 5 : 10) * bank * Math.PI) / 180);
      if (!reduced) ctx.scale(1 - 0.16 * Math.abs(bank), 1);
      const ox = -PLANE_BOX.cx * k;
      const oy = -PLANE_BOX.cy * k;
      // Resplandor de los motores (aditivo, bajo el fuselaje) y estela corta.
      ctx.globalCompositeOperation = "lighter";
      const pulse = reduced ? 1 : 0.85 + 0.15 * Math.sin(tSec * 18);
      for (const [ex, ey] of PLANE_ENGINES) {
        const gx = ox + ex * k;
        const gy = oy + ey * k;
        const plume = ctx.createLinearGradient(gx, gy, gx, gy + size * 0.42);
        plume.addColorStop(0, `rgba(143,211,244,${(0.26 * pulse).toFixed(3)})`);
        plume.addColorStop(1, "rgba(143,211,244,0)");
        ctx.fillStyle = plume;
        ctx.beginPath();
        ctx.moveTo(gx - size * 0.022, gy);
        ctx.lineTo(gx + size * 0.022, gy);
        ctx.lineTo(gx + size * 0.008, gy + size * 0.42);
        ctx.lineTo(gx - size * 0.008, gy + size * 0.42);
        ctx.closePath();
        ctx.fill();
        const r = size * 0.075 * pulse;
        const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
        glow.addColorStop(0, "rgba(255,236,200,0.85)");
        glow.addColorStop(0.35, "rgba(255,180,110,0.35)");
        glow.addColorStop(1, "rgba(255,150,80,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(gx, gy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
      ctx.drawImage(im.plane, ox, oy, size, size);
      // Luces de navegación: roja a la izquierda, verde a la derecha, estrobo de cola.
      const light = (lx: number, ly: number, rgb: string, r: number) => {
        const x = ox + lx * k;
        const y = oy + ly * k;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${rgb},1)`);
        g.addColorStop(0.4, `rgba(${rgb},0.55)`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      };
      ctx.globalCompositeOperation = "lighter";
      light(44, 298, "255,90,79", size * 0.05);
      light(452, 298, "93,255,160", size * 0.05);
      if (tSec % 1.2 < 0.1) light(248, 480, "255,255,255", size * 0.07);
      ctx.globalCompositeOperation = "source-over";
      ctx.restore();
    } else {
      drawPlane(ctx, px, py, MT_PLANE_HALF * unit * 1.15, bank * 0.25, tSec);
    }

    // Profundidad: bordes superior/inferior más oscuros.
    const top = ctx.createLinearGradient(0, 0, 0, h * 0.2);
    top.addColorStop(0, "rgba(3,9,20,0.6)");
    top.addColorStop(1, "rgba(3,9,20,0)");
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, w, h * 0.2);
    const bottom = ctx.createLinearGradient(0, h, 0, h * 0.9);
    bottom.addColorStop(0, "rgba(3,9,20,0.45)");
    bottom.addColorStop(1, "rgba(3,9,20,0)");
    ctx.fillStyle = bottom;
    ctx.fillRect(0, h * 0.9, w, h * 0.1);

    // Penalización visual de choque (además del destello de `fx.collision`).
    const since = s.t - s.hitAt;
    if (since >= 0 && since < 0.45) {
      const a = 0.26 * (1 - since / 0.45);
      const g = ctx.createRadialGradient(px, py, 0, px, py, w * 0.7);
      g.addColorStop(0, `rgba(240,130,110,${a.toFixed(3)})`);
      g.addColorStop(1, `rgba(240,130,110,${(a * 0.4).toFixed(3)})`);
      ctx.fillStyle = g;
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

  // Motor de la aeronave en bucle, bajo, mientras la sesión corre.
  const engine = useRef<LoopHandle | null>(null);
  useEffect(() => {
    if (paused || done) return;
    const h = fxRef.current.loop("airliner_loop", {
      volume: 0.32,
      rate: 0.94 + sim.current.level * 0.03,
    });
    engine.current = h;
    return () => {
      h.stop(0.4);
      if (engine.current === h) engine.current = null;
    };
  }, [paused, done]);
  useEffect(() => {
    engine.current?.setRate(0.94 + hud.level * 0.03);
    // Banner de fase (sólo se muestra en Examen; `fx` ignora el resto).
    fx.phase(hud.level);
  }, [hud.level, fx]);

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
          ref={calcPanelRef}
          className="ax-multitarea-panel"
          data-flash={calcFb?.kind ?? undefined}
          aria-label="Operación"
        >
          <header className="ax-multitarea-label">
            <span>
              <i className="ax-multitarea-led" data-on={calcView ? "true" : "false"} />
              Operación
            </span>
          </header>
          <div className="ax-multitarea-op" aria-live="polite">
            {calcView ? (
              <span key={calcView.id} className="ax-multitarea-op-text">
                {calcView.text}
              </span>
            ) : (
              <span className="ax-multitarea-wait">· · ·</span>
            )}
          </div>
          <div className="ax-multitarea-bar" aria-hidden="true">
            <i ref={calcBarRef} />
          </div>
          <div className="ax-multitarea-actions">
            <button
              ref={btnCalcOk}
              type="button"
              className="ax-multitarea-btn"
              aria-label="La operación es correcta (tecla J)"
              onClick={onAnswerClick(() => answerCalc(true))}
            >
              ✓ Correcto <kbd>J</kbd>
            </button>
            <button
              ref={btnCalcBad}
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
          ref={symPanelRef}
          className="ax-multitarea-panel"
          data-flash={symFb?.kind ?? undefined}
          aria-label="Figuras"
        >
          <header className="ax-multitarea-label">
            <span>
              <i className="ax-multitarea-led" data-on={symView ? "true" : "false"} />
              Figuras
            </span>
          </header>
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
                <SymbolGlyph key={`${symView.id}-${i}`} sym={sym} mono={symView.mono} index={i} />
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
              ref={btnSymRep}
              type="button"
              className="ax-multitarea-btn"
              aria-label="Hay un símbolo repetido (Espacio)"
              onClick={onAnswerClick(() => answerSym(true))}
            >
              Repetida <kbd>Espacio</kbd>
            </button>
            <button
              ref={btnSymDist}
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
            <span>
              <i className="ax-multitarea-led" data-on="true" />
              Vuelo
            </span>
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
