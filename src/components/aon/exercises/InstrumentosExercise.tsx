/**
 * AON · Instrumentos y posición.
 *
 * Panel superior con GYRO (carátula giratoria, rumbo en el índice superior) y
 * RBI (carátula fija, aguja hacia la NDB). Abajo, la cuadrícula 3 × 3 con la
 * NDB al centro y cuatro siluetas. El usuario arrastra (Pointer Events: mouse
 * y táctil) la silueta con el rumbo del GYRO a la zona donde está el avión
 * respecto a la estación; alternativa accesible: tocar avión y después zona,
 * o teclas A-D + 1-8. Puede corregir antes de «Siguiente →».
 *
 * Práctica/Tutorial: retroalimentación y explicación tras confirmar.
 * Examen: reloj global, progresión fija, sin retroalimentación.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  INSTR_GRID,
  ZONE_INFO,
  buildInstrSession,
  explainInstr,
  instrOutcome,
  judgeInstr,
  type InstrPlacement,
  type InstrRecord,
  type InstrZone,
} from "@/modules/aon/instrumentos";
import { levelName } from "@/modules/aon/levels";
import type { AonRunProps } from "@/modules/aon/types";
import { AON_SPRITES, AON_TEXTURES } from "../art";
import { useAonFx } from "../fx";
import {
  AonFrame,
  FeedbackBox,
  NextButton,
  useElapsed,
  useExamClock,
  useInterruptions,
  useKeys,
} from "../kit";
import "./instrumentos.css";

const LETTERS = ["A", "B", "C", "D"] as const;

/** Silueta vista desde arriba con la nariz hacia arriba (0°). */
const PLANE_PATH =
  "M0,-44 C4,-44 6,-38 6,-30 L6,-11 L44,7 L44,15 L6,6 L5,27 L16,35 L16,41 L0,37 L-16,41 L-16,35 L-5,27 L-6,6 L-44,15 L-44,7 L-6,-11 L-6,-30 C-6,-38 -4,-44 0,-44 Z";

/**
 * Silueta del avión: sprite 3D cenital SIN sombra (la sombra desplazada podría
 * confundir la lectura del rumbo), nariz arriba a 0° y rotado exactamente
 * `deg` grados. Si el sprite no carga, se usa la silueta vectorial.
 */
function PlaneIcon({ deg, className }: { deg: number; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) {
    return (
      <svg viewBox="-50 -50 100 100" className={className} aria-hidden="true">
        <path d={PLANE_PATH} transform={`rotate(${deg})`} />
      </svg>
    );
  }
  return (
    <img
      src={AON_SPRITES.planeTopFlat}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
      className={`ax-instrumentos-sprite${className ? ` ${className}` : ""}`}
      style={{ transform: `rotate(${deg}deg)` }}
      onError={() => setBroken(true)}
    />
  );
}

/** Silueta exacta del sprite teñida de un color (máscara CSS), p. ej. la respuesta. */
function PlaneTint({ deg, className }: { deg: number; className?: string }) {
  return (
    <span
      className={`ax-instrumentos-tint${className ? ` ${className}` : ""}`}
      style={
        {
          transform: `rotate(${deg}deg)`,
          "--ax-sprite": `url("${AON_SPRITES.planeTopFlat}")`,
        } as CSSProperties
      }
      aria-hidden="true"
    />
  );
}

function polar(r: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [100 + r * Math.sin(a), 100 - r * Math.cos(a)];
}

/** Marcas cada 5° y rótulos cada 30° (en coordenadas de la carátula). */
function DialCard({ label }: { label: (deg: number) => string }) {
  const ticks = [];
  for (let d = 0; d < 360; d += 5) {
    const len = d % 30 === 0 ? 11 : d % 10 === 0 ? 7 : 4;
    const [x1, y1] = polar(89, d);
    const [x2, y2] = polar(89 - len, d);
    ticks.push(
      <line
        key={d}
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        className={d % 30 === 0 ? "is-major" : undefined}
      />,
    );
  }
  const labels = [];
  for (let d = 0; d < 360; d += 30) {
    const [x, y] = polar(66, d);
    const txt = label(d);
    labels.push(
      <text
        key={d}
        x={x}
        y={y}
        transform={`rotate(${d} ${x} ${y})`}
        className={/[A-Z]/.test(txt) ? "is-cardinal" : undefined}
      >
        {txt}
      </text>,
    );
  }
  return (
    <>
      <g className="ax-instrumentos-ticks">{ticks}</g>
      <g className="ax-instrumentos-labels">{labels}</g>
    </>
  );
}

const gyroLabel = (d: number) =>
  d === 0 ? "N" : d === 90 ? "E" : d === 180 ? "S" : d === 270 ? "O" : String(d / 10);
const rbiLabel = (d: number) => String(d / 10);

/**
 * Carátula dibujada dentro del cristal vacío de `AON_TEXTURES.bezel`.
 * El SVG (viewBox 200) ocupa exactamente el círculo del cristal: su borde se
 * funde en negro para que no se vea la costura con el vidrio de la imagen.
 */
function DialFace({ id }: { id: string }) {
  return (
    <>
      <defs>
        <radialGradient id={`${id}-face`} cx="50%" cy="46%" r="52%">
          <stop offset="0%" stopColor="#111c2e" />
          <stop offset="72%" stopColor="#070d18" />
          <stop offset="100%" stopColor="#000" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="100" r="100" fill={`url(#${id}-face)`} />
      {[45, 135, 225, 315].map((d) => {
        const [x1, y1] = polar(91, d);
        const [x2, y2] = polar(96, d);
        return <line key={d} x1={x1} y1={y1} x2={x2} y2={y2} className="ax-instrumentos-index" />;
      })}
    </>
  );
}

/**
 * Caja de instrumento real (imagen) con la carátula SVG en el cristal y un
 * reflejo de vidrio sutil por encima.
 * Medidas del cristal en la imagen de 640²: centro (319, 311), radio ≈ 221 px
 * → 69,1 % del ancho; izquierda 15,3 %, arriba 14,1 % (ver instrumentos.css).
 */
function InstrumentCase({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ax-instrumentos-case" role="img" aria-label={label}>
      <img
        src={AON_TEXTURES.bezel}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="ax-instrumentos-case-img"
      />
      <div className="ax-instrumentos-glass">
        {children}
        <i className="ax-instrumentos-reflection" aria-hidden="true" />
      </div>
    </div>
  );
}

function GyroDial({ heading }: { heading: number }) {
  return (
    <InstrumentCase label="GYRO">
      <svg viewBox="0 0 200 200" className="ax-instrumentos-dial" aria-hidden="true">
        <DialFace id="ax-gyro" />
        <g transform={`rotate(${-heading} 100 100)`}>
          <DialCard label={gyroLabel} />
        </g>
        <polygon points="100,16 94,5 106,5" className="ax-instrumentos-lubber" />
        <g transform="translate(100 100) scale(0.5)" className="ax-instrumentos-symbol">
          <path d={PLANE_PATH} />
        </g>
      </svg>
    </InstrumentCase>
  );
}

function RbiDial({ relBearing }: { relBearing: number }) {
  return (
    <InstrumentCase label="RBI">
      <svg viewBox="0 0 200 200" className="ax-instrumentos-dial" aria-hidden="true">
        <DialFace id="ax-rbi" />
        <DialCard label={rbiLabel} />
        <polygon points="100,16 94,5 106,5" className="ax-instrumentos-lubber" />
        <g transform="translate(100 100) scale(0.36)" className="ax-instrumentos-symbol is-faint">
          <path d={PLANE_PATH} />
        </g>
        <g transform={`rotate(${relBearing} 100 100)`} className="ax-instrumentos-needle">
          <line x1="100" y1="158" x2="100" y2="42" />
          <polygon points="100,24 92,46 108,46" />
          <line x1="92" y1="158" x2="108" y2="158" />
        </g>
        <circle cx="100" cy="100" r="6" className="ax-instrumentos-hub" />
      </svg>
    </InstrumentCase>
  );
}

function zoneAt(x: number, y: number): InstrZone | null {
  const el = document.elementFromPoint(x, y);
  const host = el ? el.closest<HTMLElement>("[data-zone]") : null;
  const n = host ? Number(host.dataset.zone) : NaN;
  return n >= 1 && n <= 8 ? (n as InstrZone) : null;
}

interface DragView {
  option: number;
  x: number;
  y: number;
  over: InstrZone | null;
}

interface Resolved {
  record: InstrRecord;
  placement: InstrPlacement | null;
}

export function InstrumentosExercise(props: AonRunProps) {
  const { mode, onFinish, onQuit } = props;
  const isExam = mode === "exam";
  const fx = useAonFx();
  const zoneEls = useRef<Partial<Record<InstrZone, HTMLButtonElement | null>>>({});
  const nextBtnWrap = useRef<HTMLSpanElement>(null);
  const items = useMemo(
    () => buildInstrSession(props.seed, mode, props.level, Math.max(1, props.items || 1)),
    [props.seed, mode, props.level, props.items],
  );

  const [idx, setIdx] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [placed, setPlaced] = useState<InstrPlacement | null>(null);
  const [resolved, setResolved] = useState<Resolved | null>(null);
  const [drag, setDrag] = useState<DragView | null>(null);
  const [itemLeft, setItemLeft] = useState<number | null>(null);

  const records = useRef<InstrRecord[]>([]);
  const finished = useRef(false);
  const shownAt = useRef(performance.now());
  const idxRef = useRef(0);
  idxRef.current = idx;
  const elapsed = useElapsed();
  const interruptions = useInterruptions();

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    setDrag(null);
    onFinish(
      instrOutcome(items, records.current, {
        durationSec: elapsed(),
        interruptions: interruptions.current,
        itemsStarted: idxRef.current + 1,
      }),
    );
  }, [items, onFinish, elapsed, interruptions]);

  const remaining = useExamClock(isExam ? props.examSec : null, finish);

  const item = items[Math.min(idx, items.length - 1)];
  const locked = resolved !== null;

  const advance = () => {
    if (finished.current || records.current.length <= idx) return;
    if (idx + 1 >= items.length) {
      finish();
      return;
    }
    setIdx(idx + 1);
    setSelected(null);
    setPlaced(null);
    setResolved(null);
    shownAt.current = performance.now();
  };

  const resolve = (timedOut: boolean) => {
    // Un reactivo se resuelve una sola vez (Enter + clic, o tiempo + clic).
    if (finished.current || records.current.length > idx) return;
    if (!timedOut && !placed) return;
    const j = judgeInstr(item, timedOut ? null : placed);
    const record: InstrRecord = {
      level: item.level,
      ...j,
      omitted: timedOut,
      timeSec: (performance.now() - shownAt.current) / 1000,
    };
    records.current.push(record);
    setDrag(null);
    setSelected(null);
    // Práctica: acierto/error con efectos; Examen: `fx.feedback` sólo da un clic neutro.
    const anchor = placed ? zoneEls.current[placed.zone] : nextBtnWrap.current;
    fx.feedback(timedOut ? "timeout" : record.correct ? "correct" : "wrong", anchor);
    if (isExam) {
      if (idx + 1 >= items.length) finish();
      else {
        setIdx(idx + 1);
        setPlaced(null);
        shownAt.current = performance.now();
      }
      return;
    }
    setResolved({ record, placement: placed });
  };
  const resolveRef = useRef(resolve);
  resolveRef.current = resolve;

  // Tiempo por reactivo (niveles 4+ y reto final): al agotarse, omitido.
  const limit = item.timeLimitSec;
  useEffect(() => {
    if (limit === null || locked) {
      setItemLeft(null);
      return;
    }
    const start = shownAt.current;
    setItemLeft(limit);
    const iv = window.setInterval(() => {
      const rem = limit - (performance.now() - start) / 1000;
      setItemLeft(Math.max(0, rem));
      if (rem <= 0) {
        window.clearInterval(iv);
        resolveRef.current(true);
      }
    }, 200);
    return () => window.clearInterval(iv);
  }, [idx, limit, locked]);

  const place = (option: number, zone: InstrZone) => {
    if (locked || finished.current) return;
    fx.sfx("drop");
    setPlaced({ option, zone });
    setSelected(null);
  };
  const placeRef = useRef(place);
  placeRef.current = place;

  // ── Arrastrar y soltar con Pointer Events ──────────────────────────────
  const dragRef = useRef<{
    option: number;
    pointerId: number;
    startX: number;
    startY: number;
    active: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const fxRef = useRef(fx);
  fxRef.current = fx;

  // Banner de fase del examen cuando cambia el nivel presentado.
  useEffect(() => {
    fx.phase(item.level);
  }, [fx, item.level]);

  const startDrag = (option: number) => (e: PointerEvent<HTMLElement>) => {
    if (locked) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    dragRef.current = {
      option,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      active: false,
    };
  };

  useEffect(() => {
    const onMove = (e: globalThis.PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      if (!d.active) {
        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 6) return;
        d.active = true;
        fxRef.current.sfx("pickup");
      }
      e.preventDefault();
      setDrag({ option: d.option, x: e.clientX, y: e.clientY, over: zoneAt(e.clientX, e.clientY) });
    };
    const onUp = (e: globalThis.PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      dragRef.current = null;
      if (!d.active) return;
      suppressClick.current = true;
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 0);
      const z = zoneAt(e.clientX, e.clientY);
      if (z) placeRef.current(d.option, z);
      setDrag(null);
    };
    const onCancel = (e: globalThis.PointerEvent) => {
      if (dragRef.current && e.pointerId === dragRef.current.pointerId) {
        dragRef.current = null;
        setDrag(null);
      }
    };
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, []);

  // ── Alternativa accesible: tocar avión y después zona ──────────────────
  const clickPlane = (k: number) => {
    if (suppressClick.current || locked) return;
    fx.sfx(selected === k ? "ui_back" : "pickup", { volume: 0.8 });
    setSelected((s) => (s === k ? null : k));
  };
  const clickZone = (z: InstrZone) => {
    if (suppressClick.current || locked) return;
    if (selected !== null) place(selected, z);
    else if (placed) place(placed.option, z);
  };

  useKeys((e) => {
    const onButton = e.target instanceof HTMLElement && e.target.closest("button") !== null;
    if (resolved) {
      if (e.key === "Enter" && !onButton) {
        e.preventDefault();
        advance();
      }
      return;
    }
    const letter = ["a", "b", "c", "d"].indexOf(e.key.toLowerCase());
    if (letter >= 0 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      clickPlane(letter);
    } else if (/^[1-8]$/.test(e.key)) {
      clickZone(Number(e.key) as InstrZone);
    } else if (e.key === "Enter" && !onButton && placed) {
      e.preventDefault();
      resolve(false);
    }
  });

  // ── Render ─────────────────────────────────────────────────────────────
  const shown = resolved?.placement ?? placed;
  const tag =
    mode === "exam"
      ? item.level >= 6
        ? "EXAMEN · RETO FINAL"
        : `EXAMEN · NIVEL ${item.level}`
      : mode === "tutorial"
        ? "TUTORIAL · DEMOSTRACIÓN GUIADA"
        : `PRÁCTICA · NIVEL ${item.level} · ${levelName(item.level).toUpperCase()}`;

  let status: string;
  if (resolved) status = "";
  else if (drag) status = "Suelta el avión sobre una zona numerada.";
  else if (selected !== null)
    status = `Avión ${LETTERS[selected]} seleccionado: toca una zona (1-8).`;
  else if (placed)
    status = `Avión ${LETTERS[placed.option]} en zona ${placed.zone} (${ZONE_INFO[placed.zone].short}). Puedes corregir antes de confirmar.`;
  else status = "Selecciona y arrastra el avión para continuar.";

  const rec = resolved?.record ?? null;
  const fbTitle = !rec
    ? ""
    : rec.correct
      ? "Correcto"
      : rec.omitted
        ? "Tiempo agotado"
        : `Incorrecto · orientación ${rec.orientationOk ? "✓" : "✗"} · zona ${rec.zoneOk ? "✓" : "✗"}`;
  const isLast = idx + 1 >= items.length;

  return (
    <AonFrame
      title="Instrumentos y posición"
      mode={mode}
      badge={`REACTIVO ${idx + 1} DE ${items.length}`}
      remainingSec={isExam ? remaining : null}
      totalSec={isExam ? props.examSec : null}
      tag={tag}
      hint="Arrastra el avión a una zona · o tócalo y toca la zona · Teclado: A-D avión, 1-8 zona, Enter confirma"
      onQuit={onQuit}
    >
      <div className="ax-instrumentos">
        <p className="ax-instrumentos-prompt">
          Selecciona el avión con el rumbo del GYRO y arrástralo a la zona indicada por el RBI.
        </p>

        <div className="ax-instrumentos-panel">
          <figure>
            <GyroDial heading={item.heading} />
            <figcaption>GYRO</figcaption>
          </figure>
          <figure>
            <RbiDial relBearing={item.relBearing} />
            <figcaption>RBI</figcaption>
          </figure>
        </div>

        <div className="ax-instrumentos-work">
          <div className="ax-instrumentos-gridwrap">
            <span className="ax-instrumentos-north" aria-hidden="true">
              N
            </span>
            <div
              className={`ax-instrumentos-grid${
                !locked && (drag !== null || selected !== null) ? " is-armed" : ""
              }`}
              role="group"
              aria-label="Cuadrícula de posición, Norte arriba"
            >
              {INSTR_GRID.map((cell) => {
                if (cell === "ndb") {
                  return (
                    <div
                      key="ndb"
                      className="ax-instrumentos-ndb"
                      role="img"
                      aria-label="Estación NDB"
                    >
                      <i />
                      <i />
                      <i />
                      <em />
                      <b />
                      <small>NDB</small>
                    </div>
                  );
                }
                const z = cell;
                const here = shown?.zone === z ? shown : null;
                const isTarget = rec !== null && z === item.zone;
                // Tras confirmar: verde = zona correcta, ámbar = zona correcta con
                // orientación equivocada, rojo = zona equivocada.
                let fbCls = "";
                if (rec !== null) {
                  if (here && !isTarget) fbCls = "is-wrong";
                  else if (here && isTarget && !rec.correct) fbCls = "is-partial";
                  else if (isTarget) fbCls = "is-correct";
                }
                const cls = [
                  "ax-instrumentos-zone",
                  drag?.over === z ? "is-over" : "",
                  here ? "has-plane" : "",
                  fbCls,
                ]
                  .filter(Boolean)
                  .join(" ");
                const showAnswerGhost =
                  isTarget && !(here && item.options[here.option] === item.heading);
                return (
                  <button
                    key={z}
                    ref={(el) => {
                      zoneEls.current[z] = el;
                    }}
                    type="button"
                    data-zone={z}
                    className={cls}
                    onClick={() => clickZone(z)}
                    disabled={locked}
                    aria-label={`Zona ${z}, ${ZONE_INFO[z].name}${
                      here ? `, avión ${LETTERS[here.option]} colocado` : ""
                    }`}
                  >
                    <span className="ax-instrumentos-zone-n">{z}</span>
                    {here && (
                      <span
                        key={`${here.option}-${z}`}
                        className="ax-instrumentos-placed"
                        onPointerDown={startDrag(here.option)}
                      >
                        <PlaneIcon deg={item.options[here.option]} />
                      </span>
                    )}
                    {showAnswerGhost && (
                      <span className="ax-instrumentos-answer">
                        <PlaneTint deg={item.heading} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="ax-instrumentos-tray" role="group" aria-label="Aviones disponibles">
            {item.options.map((deg, k) => {
              const isPicked = selected === k || (placed?.option === k && selected === null);
              const fb =
                rec === null
                  ? ""
                  : k === item.correctOption
                    ? " is-correct"
                    : shown?.option === k
                      ? " is-wrong"
                      : " is-dim";
              return (
                <button
                  key={`${idx}-${k}`}
                  type="button"
                  className={`cx-key ax-instrumentos-plane${isPicked && !rec ? " is-selected" : ""}${fb}${
                    drag?.option === k ? " is-dragging" : ""
                  }`}
                  onPointerDown={startDrag(k)}
                  onClick={() => clickPlane(k)}
                  disabled={locked}
                  aria-pressed={selected === k}
                  aria-label={`Avión ${LETTERS[k]}`}
                >
                  <span className="cx-key-n">{LETTERS[k]}</span>
                  <PlaneIcon deg={deg} />
                </button>
              );
            })}
          </div>
        </div>

        <div className="ax-instrumentos-foot">
          <span className="ax-instrumentos-status" aria-live="polite">
            {status}
          </span>
          {itemLeft !== null && limit !== null && (
            <span
              className={`ax-instrumentos-timer${itemLeft <= 5 ? " is-low" : ""}`}
              aria-label={`Tiempo del reactivo: ${Math.ceil(itemLeft)} segundos`}
            >
              <i style={{ width: `${(itemLeft / limit) * 100}%` }} />
              <b>{Math.ceil(itemLeft)} s</b>
            </span>
          )}
          {!resolved && (
            <span ref={nextBtnWrap} className="ax-instrumentos-next">
              <NextButton onClick={() => resolve(false)} disabled={!placed}>
                Siguiente →
              </NextButton>
            </span>
          )}
        </div>

        {resolved && rec && (
          <FeedbackBox
            ok={rec.correct}
            title={fbTitle}
            onNext={advance}
            nextLabel={
              isLast ? (mode === "tutorial" ? "Terminar" : "Ver resultados") : "Siguiente (Enter)"
            }
          >
            <p className="ax-instrumentos-answer-line">
              Respuesta: avión <strong>{LETTERS[item.correctOption]}</strong> en la zona{" "}
              <strong>
                {item.zone} ({ZONE_INFO[item.zone].name})
              </strong>
              .
            </p>
            <p>{explainInstr(item)}</p>
          </FeedbackBox>
        )}
      </div>

      {drag &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="ax-instrumentos-ghost"
            style={{ left: drag.x, top: drag.y }}
            aria-hidden="true"
          >
            <PlaneIcon deg={item.options[drag.option]} />
          </div>,
          document.body,
        )}
    </AonFrame>
  );
}
