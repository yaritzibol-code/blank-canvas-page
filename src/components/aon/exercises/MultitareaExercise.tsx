/**
 * AON · Multitarea (versión B) — formato «Multi-tasking Capability»:
 * ATERRIZAJE (pista ↑ ↓, arrastre o botones) a la izquierda; a la derecha,
 * OPERACIÓN (A correcto / S incorrecto) arriba y LETRAS (Z correcto /
 * X incorrecto) abajo. Las tres tareas corren a la vez.
 *
 * La simulación corre en el loop de paso fijo (120 Hz) de COMPASS. Practice:
 * nivel fijo y barra de progreso; se pausa si la pestaña se oculta. Exam:
 * reloj global, sin pausa ni retroalimentación de acierto en operación/letras,
 * nivel según `examLevelAt(transcurrido / examSec)`. Tutorial: ejemplos fijos y
 * ritmo lento (`createMtTutorialSource`).
 *
 * El avión y la pista se dibujan en DOM y se actualizan por referencia en cada
 * frame (sin re-render de React). Sonido y efectos pasan por `useAonFx`.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from "react";
import type { AonBreakdownRow, AonLevel, AonRunProps } from "@/modules/aon/types";
import { examLevelAt, examPhaseLabel, levelName } from "@/modules/aon/levels";
import { tallyRow } from "@/modules/aon/report";
import {
  buildMtOutcome,
  clampRunway,
  createMtSource,
  createMtTutorialSource,
  emptyMtTally,
  formatEquation,
  landsOn,
  planeY,
  speedCredit,
  MT_ITEM_GAP_SEC,
  MT_RUNWAY_KEY_SPEED,
  MT_RUNWAY_POINTER_SPEED,
  type MtEquation,
  type MtLetterSet,
  type MtPlane,
  type MtSource,
} from "@/modules/aon/multitarea";
import { AonFrame, useElapsed, useExamClock, useInterruptions } from "@/components/aon/kit";
import { useAonFx, type FeedbackKind } from "@/components/aon/fx";
import { AON_SPRITES } from "@/components/aon/art";
import { useGameLoop } from "@/components/compass/use-game-loop";
import "./multitarea.css";

type FlashKind = "ok" | "bad" | "miss" | "ack";
interface Feedback {
  kind: FlashKind;
  text: string;
}

interface ItemSlot<T> {
  item: T | null;
  id: number;
  level: AonLevel;
  windowSec: number;
  shownAt: number;
  expiresAt: number;
  nextAt: number;
  fbUntil: number;
}

interface PlaneSlot {
  plane: MtPlane | null;
  level: AonLevel;
  startAt: number;
  nextAt: number;
  /** Progreso 0-1 y altura actuales (para dibujar). */
  p: number;
  y: number;
  vy: number;
}

const FEEDBACK_SEC = 0.9;
const RUNWAY_FLASH_SEC = 0.6;

function slot<T>(level: AonLevel, nextAt: number): ItemSlot<T> {
  return {
    item: null,
    id: 0,
    level,
    windowSec: 1,
    shownAt: 0,
    expiresAt: 0,
    nextAt,
    fbUntil: 0,
  };
}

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

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

function fmtNum(n: number): string {
  return n < 0 ? `−${Math.abs(n)}` : String(n);
}

/** Letra repetida de una cadena (para la retroalimentación). */
function repeatedLetter(letters: readonly string[]): string | null {
  const seen = new Set<string>();
  for (const l of letters) {
    if (seen.has(l)) return l;
    seen.add(l);
  }
  return null;
}

export function MultitareaExercise(props: AonRunProps) {
  const { mode, seed, onFinish, onQuit } = props;
  const isExam = mode === "exam";
  const isTutorial = mode === "tutorial";
  const feedbackOn = !isExam;
  const examTotal = props.examSec ?? (props.sessionSec > 0 ? props.sessionSec : 300);
  const sessionSec = props.sessionSec > 0 ? props.sessionSec : isTutorial ? 30 : 120;
  const fixedLevel: AonLevel = isTutorial ? 1 : clampLevel(props.level);
  const startLevel: AonLevel = isExam ? 1 : fixedLevel;
  const fx = useAonFx();
  const fxRef = useRef(fx);
  fxRef.current = fx;
  const reducedMotion = useRef(prefersReducedMotion());

  const source = useRef<MtSource | null>(null);
  if (source.current === null) {
    source.current = isTutorial ? createMtTutorialSource() : createMtSource(seed);
  }

  const sim = useRef({
    t: 0,
    level: startLevel,
    maxLevel: startLevel,
    calc: slot<MtEquation>(startLevel, 0.6),
    letters: slot<MtLetterSet>(startLevel, 1.4),
    plane: {
      plane: null,
      level: startLevel,
      startAt: 0,
      nextAt: 0.3,
      p: 0,
      y: 0.5,
      vy: 0,
    } as PlaneSlot,
    /** Centro de la pista (0 = arriba) y su semialto actual. */
    ry: 0.5,
    half: source.current.params(startLevel).landing.runwayHalf,
    targetY: null as number | null,
    runwayFlash: null as "ok" | "bad" | null,
    runwayFlashUntil: 0,
    hudKey: "",
  });
  const tally = useRef(emptyMtTally());
  const rtCalc = useRef<number[]>([]);
  const rtLet = useRef<number[]>([]);
  const creditsCalc = useRef<number[]>([]);
  const creditsLet = useRef<number[]>([]);
  const landingErrors = useRef<number[]>([]);
  const levelRows = useRef<AonBreakdownRow[]>([]);
  const input = useRef({ kUp: false, kDown: false, bUp: false, bDown: false });
  const lastAnswerKeyAt = useRef(-1e9);
  const finished = useRef(false);
  const pausedRef = useRef(false);

  const [calcView, setCalcView] = useState<{ id: number; text: string } | null>(null);
  const [letView, setLetView] = useState<{ id: number; letters: string[] } | null>(null);
  const [calcFb, setCalcFb] = useState<Feedback | null>(null);
  const [letFb, setLetFb] = useState<Feedback | null>(null);
  const [hud, setHud] = useState({ progress: 0, level: startLevel, landed: 0, planes: 0 });
  const [paused, setPaused] = useState(false);
  const [done, setDone] = useState(false);

  const elapsed = useElapsed();
  const interruptions = useInterruptions();

  const planeRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<HTMLDivElement>(null);
  const runwayRef = useRef<HTMLDivElement>(null);
  const calcBarRef = useRef<HTMLElement>(null);
  const letBarRef = useRef<HTMLElement>(null);
  const calcPanelRef = useRef<HTMLElement>(null);
  const letPanelRef = useRef<HTMLElement>(null);
  const btnCalcOk = useRef<HTMLButtonElement>(null);
  const btnCalcBad = useRef<HTMLButtonElement>(null);
  const btnLetOk = useRef<HTMLButtonElement>(null);
  const btnLetBad = useRef<HTMLButtonElement>(null);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    setDone(true);
    const s = sim.current;
    onFinish(
      buildMtOutcome({
        tally: { ...tally.current },
        rtCalc: rtCalc.current.slice(),
        rtLet: rtLet.current.slice(),
        creditsCalc: creditsCalc.current.slice(),
        creditsLet: creditsLet.current.slice(),
        landingErrors: landingErrors.current.slice(),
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
  const showLetFb = useCallback((fb: Feedback) => {
    sim.current.letters.fbUntil = sim.current.t + FEEDBACK_SEC;
    setLetFb(fb);
  }, []);

  const resolveCalc = useCallback(
    (answer: boolean | null) => {
      const s = sim.current;
      const c = s.calc;
      const item = c.item;
      if (!item) return;
      const ok = answer !== null && answer === item.isCorrect;
      const rt = Math.max(0, s.t - c.shownAt);
      if (answer === null) tally.current.calcOmitted++;
      else if (ok) tally.current.calcCorrect++;
      else tally.current.calcIncorrect++;
      if (answer !== null) rtCalc.current.push(rt);
      if (ok) creditsCalc.current.push(speedCredit(rt, c.windowSec));
      if (isExam) tallyRow(levelRows.current, "Nivel", levelName(c.level), ok);
      const kind: FeedbackKind = answer === null ? "timeout" : ok ? "correct" : "wrong";
      fxRef.current.feedback(
        kind,
        answer === null ? calcPanelRef.current : answer ? btnCalcOk.current : btnCalcBad.current,
      );
      c.item = null;
      c.nextAt = s.t + MT_ITEM_GAP_SEC;
      setCalcView(null);
      if (!feedbackOn) {
        if (answer !== null) showCalcFb({ kind: "ack", text: "" });
        return;
      }
      const real = `${fmtNum(item.leftValue)}`;
      if (answer === null) {
        showCalcFb({
          kind: "miss",
          text: item.isCorrect
            ? "Sin respuesta · era correcta"
            : `Sin respuesta · el lado izquierdo vale ${real}`,
        });
      } else if (ok) {
        showCalcFb({ kind: "ok", text: "✓ Bien" });
      } else {
        showCalcFb({
          kind: "bad",
          text: item.isCorrect
            ? "✗ La igualdad era correcta"
            : `✗ Incorrecta: el lado izquierdo vale ${real}`,
        });
      }
    },
    [isExam, feedbackOn, showCalcFb],
  );

  const resolveLetters = useCallback(
    (saysRepeat: boolean | null) => {
      const s = sim.current;
      const y = s.letters;
      const set = y.item;
      if (!set) return;
      const ok = saysRepeat !== null && saysRepeat === set.hasRepeat;
      const rt = Math.max(0, s.t - y.shownAt);
      if (saysRepeat === null) tally.current.letOmitted++;
      else if (ok) tally.current.letCorrect++;
      else tally.current.letIncorrect++;
      if (set.hasRepeat) {
        tally.current.repeatSets++;
        if (saysRepeat === true) tally.current.repeatHits++;
      }
      if (saysRepeat !== null) rtLet.current.push(rt);
      if (ok) creditsLet.current.push(speedCredit(rt, y.windowSec));
      if (isExam) tallyRow(levelRows.current, "Nivel", levelName(y.level), ok);
      const kind: FeedbackKind = saysRepeat === null ? "timeout" : ok ? "correct" : "wrong";
      fxRef.current.feedback(
        kind,
        saysRepeat === null
          ? letPanelRef.current
          : saysRepeat
            ? btnLetOk.current
            : btnLetBad.current,
      );
      y.item = null;
      y.nextAt = s.t + MT_ITEM_GAP_SEC;
      setLetView(null);
      if (!feedbackOn) {
        if (saysRepeat !== null) showLetFb({ kind: "ack", text: "" });
        return;
      }
      const rep = repeatedLetter(set.letters);
      if (saysRepeat === null) {
        showLetFb({
          kind: "miss",
          text: rep ? `Sin respuesta · la ${rep} se repetía` : "Sin respuesta · no había repetidas",
        });
      } else if (ok) {
        showLetFb({ kind: "ok", text: "✓ Bien" });
      } else {
        showLetFb({
          kind: "bad",
          text: rep ? `✗ La ${rep} aparecía dos veces` : "✗ Todas las letras eran distintas",
        });
      }
    },
    [isExam, feedbackOn, showLetFb],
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
  const answerLetters = useCallback(
    (saysRepeat: boolean) => {
      if (finished.current || pausedRef.current) return;
      pressPulse(saysRepeat ? btnLetOk.current : btnLetBad.current);
      fxRef.current.sfx("ui_select", { volume: 0.5 });
      resolveLetters(saysRepeat);
    },
    [resolveLetters],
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
      if (c.item && t >= c.expiresAt) {
        resolveCalc(null);
      } else if (!c.item && t >= c.nextAt) {
        const item = src.nextEquation(lvl);
        c.item = item;
        c.id++;
        c.level = lvl;
        c.windowSec = P.calc.windowSec;
        c.shownAt = t;
        c.expiresAt = t + P.calc.windowSec;
        setCalcView({ id: c.id, text: formatEquation(item) });
      }
      if (c.fbUntil > 0 && t >= c.fbUntil) {
        c.fbUntil = 0;
        setCalcFb(null);
      }

      // ── Letras ──
      const y = s.letters;
      if (y.item && t >= y.expiresAt) {
        resolveLetters(null);
      } else if (!y.item && t >= y.nextAt) {
        const item = src.nextLetters(lvl);
        y.item = item;
        y.id++;
        y.level = lvl;
        y.windowSec = P.letters.windowSec;
        y.shownAt = t;
        y.expiresAt = t + P.letters.windowSec;
        setLetView({ id: y.id, letters: item.letters });
      }
      if (y.fbUntil > 0 && t >= y.fbUntil) {
        y.fbUntil = 0;
        setLetFb(null);
      }

      // ── Pista ──
      s.half = P.landing.runwayHalf;
      const inp = input.current;
      const dir = (inp.kUp || inp.bUp ? -1 : 0) + (inp.kDown || inp.bDown ? 1 : 0);
      if (dir !== 0) {
        s.targetY = null;
        s.ry += dir * MT_RUNWAY_KEY_SPEED * dt;
      } else if (s.targetY !== null) {
        const maxStep = MT_RUNWAY_POINTER_SPEED * dt;
        s.ry += clamp(s.targetY - s.ry, -maxStep, maxStep);
      }
      s.ry = clampRunway(s.ry, s.half);
      if (s.runwayFlash && t >= s.runwayFlashUntil) s.runwayFlash = null;

      // ── Avión ──
      const pl = s.plane;
      if (!pl.plane && t >= pl.nextAt) {
        pl.plane = src.nextPlane(lvl);
        pl.level = lvl;
        pl.startAt = t;
        pl.p = 0;
        pl.y = planeY(pl.plane, 0);
        pl.vy = 0;
      }
      if (pl.plane) {
        const p = (t - pl.startAt) / pl.plane.approachSec;
        const ny = planeY(pl.plane, p);
        pl.vy += ((ny - pl.y) / dt - pl.vy) * Math.min(1, dt * 10);
        pl.y = ny;
        pl.p = Math.min(1, p);
        if (p >= 1) {
          const landed = landsOn(ny, s.ry, s.half);
          tally.current.planes++;
          if (landed) tally.current.landed++;
          landingErrors.current.push(Math.abs(ny - s.ry) / s.half);
          if (isExam) tallyRow(levelRows.current, "Nivel", levelName(pl.level), landed);
          s.runwayFlash = landed ? "ok" : "bad";
          s.runwayFlashUntil = t + RUNWAY_FLASH_SEC;
          if (landed) fxRef.current.sfx("gate_pass", { volume: 0.45 });
          else fxRef.current.collision(runwayRef.current);
          pl.plane = null;
          pl.nextAt = t + P.landing.gapSec;
        }
      }

      // ── HUD (re-render acotado) ──
      const progress = isExam ? 0 : Math.floor((t / sessionSec) * 100) / 100;
      const hudKey = `${progress}|${lvl}|${tally.current.landed}|${tally.current.planes}`;
      if (hudKey !== s.hudKey) {
        s.hudKey = hudKey;
        setHud({
          progress,
          level: lvl,
          landed: tally.current.landed,
          planes: tally.current.planes,
        });
      }
    },
    [isExam, elapsed, examTotal, fixedLevel, sessionSec, finish, resolveCalc, resolveLetters],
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
    bar(calcBarRef.current, !!s.calc.item, s.calc.shownAt, s.calc.expiresAt);
    bar(letBarRef.current, !!s.letters.item, s.letters.shownAt, s.letters.expiresAt);

    const runway = runwayRef.current;
    if (runway) {
      runway.style.top = `${((s.ry - s.half) * 100).toFixed(3)}%`;
      runway.style.height = `${(2 * s.half * 100).toFixed(3)}%`;
      runway.dataset.flash = s.runwayFlash ?? "";
    }
    const plane = planeRef.current;
    const path = pathRef.current;
    const pl = s.plane;
    if (plane) {
      const on = !!pl.plane;
      plane.dataset.on = on ? "true" : "false";
      if (on) {
        const tilt = reducedMotion.current ? 0 : clamp(pl.vy * 160, -28, 28);
        plane.style.left = `calc(${pl.p.toFixed(4)} * (100% - var(--mt-strip) - var(--mt-plane)))`;
        plane.style.top = `${(pl.y * 100).toFixed(3)}%`;
        plane.style.setProperty("--mt-tilt", `${tilt.toFixed(1)}deg`);
      }
    }
    if (path) {
      path.dataset.on = pl.plane ? "true" : "false";
      path.style.top = `${(pl.y * 100).toFixed(3)}%`;
      path.style.left = `calc(${pl.p.toFixed(4)} * (100% - var(--mt-strip) - var(--mt-plane)) + var(--mt-plane))`;
    }
  }, []);

  useEffect(() => {
    draw();
  }, [draw, paused, done]);

  useGameLoop({
    running: !paused && !done,
    onStep: step,
    onFrame: draw,
    onHidden: () => {
      if (!isExam && !finished.current) {
        pausedRef.current = true;
        setPaused(true);
      }
    },
  });

  useEffect(() => {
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
      if (e.key === "ArrowUp") {
        e.preventDefault();
        inp.kUp = true;
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        inp.kDown = true;
        return;
      }
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const isA = k === "a" || e.code === "KeyA";
      const isS = k === "s" || e.code === "KeyS";
      const isZ = k === "z" || e.code === "KeyZ";
      const isX = k === "x" || e.code === "KeyX";
      if (!(isA || isS || isZ || isX)) return;
      e.preventDefault();
      lastAnswerKeyAt.current = performance.now();
      if (e.repeat) return;
      if (isA) answerCalc(true);
      else if (isS) answerCalc(false);
      else if (isZ) answerLetters(true);
      else answerLetters(false);
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "ArrowUp") inp.kUp = false;
      if (e.key === "ArrowDown") inp.kDown = false;
    };
    const blur = () => {
      inp.kUp = false;
      inp.kDown = false;
      inp.bUp = false;
      inp.bDown = false;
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
  }, [done, answerCalc, answerLetters]);

  /** Ignora el clic sintético de Enter/Espacio justo después de una tecla de respuesta. */
  const onAnswerClick = (fn: () => void) => (e: MouseEvent<HTMLButtonElement>) => {
    if (e.detail === 0 && performance.now() - lastAnswerKeyAt.current < 400) return;
    if (e.detail > 0) e.currentTarget.blur();
    fn();
  };

  const holdBtn = (side: "bUp" | "bDown") => ({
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

  // Ratón / dedo: la pista sigue la altura del puntero sobre el área de vuelo.
  const pointerToY = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
  };
  const dragging = useRef(false);
  const onSkyDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = true;
    sim.current.targetY = pointerToY(e);
  };
  const onSkyMove = (e: PointerEvent<HTMLDivElement>) => {
    // Con ratón basta con pasar por encima; con dedo/lápiz hay que arrastrar.
    if (dragging.current || e.pointerType === "mouse") sim.current.targetY = pointerToY(e);
  };
  const onSkyUp = () => {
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
      hint="Pista: ratón / dedo o ↑ ↓ · Operación: A correcto · S incorrecto · Letras: Z correcto · X incorrecto"
      onQuit={onQuit}
      wide
    >
      <div className="ax-multitarea">
        <section className="ax-multitarea-panel is-flight" aria-label="Aterrizaje">
          <header className="ax-multitarea-label">
            <span>
              <i className="ax-multitarea-led" data-on="true" />
              Aterrizaje
            </span>
            {feedbackOn && (
              <span className="ax-multitarea-count">
                En pista: {hud.landed}/{hud.planes}
              </span>
            )}
          </header>
          <div
            className="ax-multitarea-sky"
            role="img"
            aria-label="Área de aterrizaje: mueve la pista arriba o abajo para que el avión aterrice en ella"
            onPointerDown={onSkyDown}
            onPointerMove={onSkyMove}
            onPointerUp={onSkyUp}
            onPointerCancel={onSkyUp}
          >
            <div ref={pathRef} className="ax-multitarea-path" data-on="false" aria-hidden="true" />
            <div ref={planeRef} className="ax-multitarea-plane" data-on="false" aria-hidden="true">
              <img src={AON_SPRITES.planeTopFlat} alt="" draggable={false} />
            </div>
            <div className="ax-multitarea-strip" aria-hidden="true">
              <div ref={runwayRef} className="ax-multitarea-runway" />
            </div>
          </div>
          <div className="ax-multitarea-steer">
            <button
              type="button"
              className="ax-multitarea-btn is-steer"
              aria-label="Subir la pista (flecha arriba)"
              {...holdBtn("bUp")}
            >
              ▲ <kbd>↑</kbd>
            </button>
            <button
              type="button"
              className="ax-multitarea-btn is-steer"
              aria-label="Bajar la pista (flecha abajo)"
              {...holdBtn("bDown")}
            >
              ▼ <kbd>↓</kbd>
            </button>
          </div>
        </section>

        <div className="ax-multitarea-tasks">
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
              <span className="ax-multitarea-count">¿Se cumple la igualdad?</span>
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
                className="ax-multitarea-btn is-ok"
                aria-label="La operación es correcta (tecla A)"
                onClick={onAnswerClick(() => answerCalc(true))}
              >
                ✓ Correcto <kbd>A</kbd>
              </button>
              <button
                ref={btnCalcBad}
                type="button"
                className="ax-multitarea-btn is-bad"
                aria-label="La operación es incorrecta (tecla S)"
                onClick={onAnswerClick(() => answerCalc(false))}
              >
                ✗ Incorrecto <kbd>S</kbd>
              </button>
            </div>
            <p className="ax-multitarea-fb" role="status">
              {calcFb?.text ?? ""}
            </p>
          </section>

          <section
            ref={letPanelRef}
            className="ax-multitarea-panel"
            data-flash={letFb?.kind ?? undefined}
            aria-label="Letras"
          >
            <header className="ax-multitarea-label">
              <span>
                <i className="ax-multitarea-led" data-on={letView ? "true" : "false"} />
                Letras
              </span>
              <span className="ax-multitarea-count">¿Alguna letra se repite?</span>
            </header>
            <div className="ax-multitarea-op is-letters" aria-live="polite">
              {letView ? (
                <span key={letView.id} className="ax-multitarea-op-text">
                  {letView.letters.join(" ")}
                </span>
              ) : (
                <span className="ax-multitarea-wait">· · ·</span>
              )}
            </div>
            <div className="ax-multitarea-bar" aria-hidden="true">
              <i ref={letBarRef} />
            </div>
            <div className="ax-multitarea-actions">
              <button
                ref={btnLetOk}
                type="button"
                className="ax-multitarea-btn is-ok"
                aria-label="Correcto: hay una letra repetida (tecla Z)"
                onClick={onAnswerClick(() => answerLetters(true))}
              >
                ✓ Correcto <kbd>Z</kbd>
              </button>
              <button
                ref={btnLetBad}
                type="button"
                className="ax-multitarea-btn is-bad"
                aria-label="Incorrecto: todas las letras son distintas (tecla X)"
                onClick={onAnswerClick(() => answerLetters(false))}
              >
                ✗ Incorrecto <kbd>X</kbd>
              </button>
            </div>
            <p className="ax-multitarea-fb" role="status">
              {letFb?.text ?? ""}
            </p>
          </section>
        </div>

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
