/**
 * AON · Coincidencia de figuras.
 *
 * Dos paneles con figuras neón que cambian a intervalo fijo (cronograma
 * determinista de `@/modules/aon/figuras`). Barra espaciadora o «IGUAL» sólo
 * cuando ambas son idénticas en forma y orientación. El tiempo avanza con el
 * paso fijo de use-game-loop; una pulsación se asigna con `attributePress`
 * (estímulo visible, con 150 ms de gracia para una coincidencia recién
 * reemplazada) y sólo cuenta la primera por estímulo.
 *
 * Práctica/Tutorial: destello verde/rojo por respuesta y aviso de coincidencia
 * no detectada; barra de progreso discreta. Examen: reloj global, progresión
 * por tiempo transcurrido (niveles 1-5 y reto final), sin retroalimentación.
 *
 * Presentación: paneles holográficos con un barrido/parpadeo breve (≤ 110 ms)
 * en cada cambio de estímulo; fuera de esa transición las figuras quedan
 * nítidas (sin desenfoque ni transformaciones). Sonidos y efectos vía
 * `useAonFx` (en Examen no revelan aciertos ni omisiones).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  FIGURAS_TUTORIAL,
  GRACE_SEC,
  KIND_LABEL,
  attributePress,
  buildFigurasSchedule,
  figurasLevelLabel,
  svgPoints,
  tallyFiguras,
  type FigStim,
  type Figure,
} from "@/modules/aon/figuras";
import { fmtSec, mean, pct, tallyRow } from "@/modules/aon/report";
import type { AonBreakdownRow, AonLevel, AonRunProps } from "@/modules/aon/types";
import { useGameLoop } from "@/components/compass/use-game-loop";
import { AonFrame, useElapsed, useExamClock, useInterruptions, useKeys } from "../kit";
import { useAonFx } from "../fx";
import "./figuras.css";

type FlashKind = "hit" | "fa" | "miss";

const FLASH_TEXT: Record<FlashKind, string> = {
  hit: "✓ Coincidencia detectada",
  fa: "✗ Eran distintas",
  miss: "Coincidencia no detectada",
};

function Panel({ fig, stimKey, side }: { fig: Figure | null; stimKey: number; side: string }) {
  return (
    <div
      className="ax-figuras-panel"
      role="img"
      aria-label={fig ? `Figura ${side}` : `Panel ${side} vacío`}
    >
      <i className="ax-figuras-corner is-tl" aria-hidden="true" />
      <i className="ax-figuras-corner is-tr" aria-hidden="true" />
      <i className="ax-figuras-corner is-bl" aria-hidden="true" />
      <i className="ax-figuras-corner is-br" aria-hidden="true" />
      <svg viewBox="-50 -50 100 100" className="ax-figuras-svg" aria-hidden="true">
        {fig && <polygon key={stimKey} points={svgPoints(fig)} className="ax-figuras-shape" />}
      </svg>
      {fig && <i key={`scan-${stimKey}`} className="ax-figuras-scan" aria-hidden="true" />}
    </div>
  );
}

export function FigurasExercise(props: AonRunProps) {
  const { mode, level, seed, examSec, sessionSec, onFinish, onQuit } = props;
  const exam = mode === "exam";
  const tutorial = mode === "tutorial";
  const schedule: FigStim[] = useMemo(() => {
    if (tutorial) return FIGURAS_TUTORIAL;
    const sec = sessionSec > 0 ? sessionSec : exam && examSec ? examSec : 50;
    return buildFigurasSchedule(seed, exam ? "exam" : "practice", level, sec);
  }, [tutorial, exam, seed, level, sessionSec, examSec]);
  const endSec = schedule.length
    ? schedule[schedule.length - 1].startSec + schedule[schedule.length - 1].durSec
    : 1;

  const [idx, setIdx] = useState(-1);
  const [progress, setProgress] = useState(0);
  const [flash, setFlash] = useState<{ kind: FlashKind; n: number } | null>(null);
  const [pulse, setPulse] = useState(0);

  const idxRef = useRef(-1);
  const presses = useRef(new Map<number, number>());
  const responded = useRef(new Set<number>());
  const evaluated = useRef(0);
  const finished = useRef(false);
  const flashTimer = useRef<number | null>(null);
  const elapsed = useElapsed();
  const interruptions = useInterruptions();
  const fx = useAonFx();
  const fxRef = useRef(fx);
  fxRef.current = fx;
  const panelsRef = useRef<HTMLDivElement>(null);
  const igualRef = useRef<HTMLButtonElement>(null);

  const showFlash = useCallback(
    (kind: FlashKind) => {
      if (exam) return;
      setFlash((f) => ({ kind, n: (f?.n ?? 0) + 1 }));
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
      flashTimer.current = window.setTimeout(() => setFlash(null), 650);
    },
    [exam],
  );
  useEffect(
    () => () => {
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    },
    [],
  );

  // Declarado antes que el loop para que `finish` pueda leer el tiempo simulado.
  const simTimeRef = useRef<{ current: number } | null>(null);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    const t = simTimeRef.current?.current ?? endSec;
    const until = t >= endSec ? Infinity : t;
    const tally = tallyFiguras(schedule, presses.current, until);
    const breakdown: AonBreakdownRow[] = [];
    let levelReached: AonLevel = 1;
    for (const s of schedule) {
      if (s.startSec <= t && s.level > levelReached) levelReached = s.level;
      const pressed = presses.current.has(s.index);
      const closed = s.startSec + s.durSec + GRACE_SEC <= until + 1e-9;
      if (!closed && !pressed) continue;
      const ok = s.match === pressed;
      tallyRow(breakdown, "Nivel", figurasLevelLabel(s.level), ok);
      tallyRow(breakdown, "Tipo", s.match ? "Coincidencias detectadas" : "Rechazos correctos", ok);
      if (!s.match) tallyRow(breakdown, "Diferencia", KIND_LABEL[s.kind], ok);
    }
    const matches = tally.hits + tally.misses;
    const correct = tally.hits + tally.correctRejections;
    const rt = mean(tally.hitRts);
    onFinish({
      total: tally.shown,
      correct,
      incorrect: tally.falseAlarms,
      omitted: tally.misses,
      responseTimesSec: tally.hitRts,
      durationSec: elapsed(),
      levelReached,
      metrics: [
        {
          key: "hits",
          label: "Coincidencias detectadas",
          value: `${tally.hits}/${matches}`,
          higherIsBetter: true,
        },
        {
          key: "misses",
          label: "Coincidencias no detectadas",
          value: String(tally.misses),
          higherIsBetter: false,
        },
        {
          key: "false_alarms",
          label: "Pulsaciones ante figuras distintas",
          value: String(tally.falseAlarms),
          hint: "Respuestas cuando las figuras no eran idénticas.",
          higherIsBetter: false,
        },
        {
          key: "rt",
          label: "Tiempo de reacción",
          value: fmtSec(rt, 2),
          hint: "Promedio en coincidencias detectadas.",
          higherIsBetter: false,
        },
        {
          key: "accuracy",
          label: "Precisión general",
          value: `${pct(correct, tally.shown)}%`,
          hint: "Coincidencias detectadas + rechazos correctos.",
          higherIsBetter: true,
        },
      ],
      breakdown,
      interruptions: interruptions.current,
      raw: {
        stimuli: tally.shown,
        matches,
        hits: tally.hits,
        misses: tally.misses,
        falseAlarms: tally.falseAlarms,
        correctRejections: tally.correctRejections,
        meanHitRtMs: rt === null ? 0 : Math.round(rt * 1000),
      },
    });
  }, [schedule, endSec, onFinish, elapsed, interruptions]);

  const remaining = useExamClock(exam ? examSec : null, finish);

  const onStep = useCallback(
    (t: number) => {
      if (finished.current) return;
      // Estímulo visible.
      let cur = idxRef.current;
      if (cur < 0 && schedule.length && t >= schedule[0].startSec) cur = 0;
      while (
        cur >= 0 &&
        cur < schedule.length - 1 &&
        t >= schedule[cur].startSec + schedule[cur].durSec
      )
        cur++;
      if (cur !== idxRef.current) {
        idxRef.current = cur;
        setIdx(cur);
      }
      // Cierre de estímulos (coincidencias no detectadas tras la gracia).
      while (
        evaluated.current < schedule.length &&
        schedule[evaluated.current].startSec + schedule[evaluated.current].durSec + GRACE_SEC <= t
      ) {
        const s = schedule[evaluated.current];
        if (s.match && !responded.current.has(s.index)) {
          showFlash("miss");
          // Coincidencia no detectada: aviso en Práctica (en Examen `fx` no hace nada).
          fxRef.current.feedback("timeout", panelsRef.current);
        }
        evaluated.current++;
      }
      const p = Math.min(1, Math.floor((t / endSec) * 200) / 200);
      setProgress((prev) => (prev === p ? prev : p));
      if (t >= endSec + GRACE_SEC) finish();
    },
    [schedule, endSec, showFlash, finish],
  );

  const simTime = useGameLoop({ running: true, onStep, onFrame: () => {} });
  simTimeRef.current = simTime;

  const press = useCallback(() => {
    if (finished.current) return;
    setPulse((n) => n + 1);
    const t = simTime.current;
    const i = attributePress(schedule, t, responded.current);
    if (i === null) {
      fxRef.current.sfx("ui_select", { volume: 0.35 });
      return;
    }
    responded.current.add(i);
    presses.current.set(i, t);
    showFlash(schedule[i].match ? "hit" : "fa");
    fxRef.current.feedback(schedule[i].match ? "correct" : "wrong", igualRef.current);
  }, [schedule, simTime, showFlash]);

  useKeys((e) => {
    if (e.code === "Space" || e.key === " ") {
      e.preventDefault();
      if (!e.repeat) press();
    }
  });

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    press();
  };

  const stim = idx >= 0 ? schedule[idx] : null;
  const stimLevel = stim?.level ?? null;

  // Cada cambio de estímulo: blip suave.
  useEffect(() => {
    if (idx >= 0) fxRef.current.sfx("shape_blip", { volume: 0.4 });
  }, [idx]);
  // Banner de fase al cambiar de nivel (sólo Examen; el primero se registra sin banner).
  useEffect(() => {
    if (stimLevel !== null) fxRef.current.phase(stimLevel);
  }, [stimLevel]);
  const flashCls = flash ? (flash.kind === "hit" ? " is-ok" : " is-bad") : "";
  const tag = exam
    ? "EXAMEN · VELOCIDAD DE REACCIÓN"
    : tutorial
      ? "TUTORIAL · RITMO LENTO"
      : `PRÁCTICA · NIVEL ${stim?.level ?? level}`;

  return (
    <AonFrame
      title="Coincidencia de figuras"
      mode={mode}
      badge={stim ? `ESTÍMULO ${idx + 1}` : "PREPARADO"}
      remainingSec={remaining}
      totalSec={examSec}
      progress={exam ? null : progress}
      tag={tag}
      hint={
        <>
          Presiona <strong>Barra espaciadora</strong> o haz clic sólo cuando ambas figuras sean
          idénticas
        </>
      }
      onQuit={onQuit}
    >
      <div className="ax-figuras">
        <div ref={panelsRef} className={`ax-figuras-panels${flashCls}`}>
          <Panel fig={stim?.left ?? null} stimKey={idx} side="izquierda" />
          <Panel fig={stim?.right ?? null} stimKey={idx} side="derecha" />
        </div>
        <button
          ref={igualRef}
          type="button"
          className={`ax-figuras-igual${pulse > 0 ? (pulse % 2 ? " is-pulse-a" : " is-pulse-b") : ""}`}
          onPointerDown={onPointerDown}
          onClick={(e) => {
            // Sólo activación por teclado (Enter); el puntero ya se atendió en pointerdown.
            if (e.detail === 0) press();
          }}
          aria-label="Igual: las figuras son idénticas (barra espaciadora)"
        >
          <span className="ax-figuras-igual-label">IGUAL</span>
          <kbd className="ax-figuras-igual-key">Espacio</kbd>
        </button>
        <p className={`ax-figuras-status${flash ? ` is-${flash.kind}` : ""}`} aria-live="polite">
          {flash ? FLASH_TEXT[flash.kind] : stim ? "" : "Las figuras aparecerán en un momento…"}
        </p>
      </div>
    </AonFrame>
  );
}
