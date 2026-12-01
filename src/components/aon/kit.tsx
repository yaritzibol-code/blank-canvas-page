/**
 * Piezas compartidas de los ejercicios AON.
 *
 * Reutiliza el lenguaje visual de COMPASS (cabina navy + oro, `cx-*` en
 * compass-game.css) y agrega el marco de evaluación de AON: barra superior con
 * «Salir · AON · Ejercicio · fase · reloj» y una pantalla con esquinas HUD.
 *
 * Todo ejercicio se dibuja dentro de <AonFrame>. Las reglas de modalidad son:
 *  - practice / tutorial: sin reloj global ni presión de tiempo.
 *  - exam: reloj visible, sin pausa y sin retroalimentación.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import "@/components/compass/compass-game.css";
import "./aon.css";
import { AON_STAGE_ART } from "./art";
import { FxOverlay } from "./fx";
import { SoundControl } from "./SoundControl";
import { gameAudio } from "@/lib/game-audio";
import type { AonRunMode } from "@/modules/aon/types";

export {
  CButton,
  CCard,
  Eyebrow,
  GOLD,
  GOLD2,
  GREEN,
  AMBER,
  RED,
  SKY,
  INK,
  INK2,
  INK3,
  LINE,
  MONO,
  SANS,
  SERIF,
  NAVY,
} from "@/components/compass/ui";

export const MODE_LABEL: Record<AonRunMode, string> = {
  practice: "Práctica",
  exam: "Examen",
  tutorial: "Tutorial",
};

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Marco de un ejercicio en curso.
 *
 * - `title`: nombre del ejercicio (se muestra como «AON · title»).
 * - `badge`: chip central («PREGUNTA 4», «RONDA 3», «FASE 2»).
 * - `remainingSec`/`totalSec`: reloj del examen (null = sin reloj).
 * - `progress`: 0-1 para tareas continuas en práctica (barra discreta, sin presión).
 * - `tag`: etiqueta de la pantalla («EXAMEN · SIN CALCULADORA»).
 * - `hint`: pie con los controles.
 */
export function AonFrame({
  title,
  mode,
  badge,
  remainingSec,
  totalSec,
  progress,
  tag,
  hint,
  onQuit,
  children,
  wide = false,
}: {
  title: string;
  mode: AonRunMode;
  badge?: string;
  remainingSec?: number | null;
  totalSec?: number | null;
  progress?: number | null;
  tag?: string;
  hint?: ReactNode;
  onQuit: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const [confirmQuit, setConfirmQuit] = useState(false);
  const low = remainingSec !== null && remainingSec !== undefined && remainingSec <= 15;
  // Últimos 10 segundos del examen: un pip por segundo.
  const lastPip = useRef<number | null>(null);
  useEffect(() => {
    if (remainingSec === null || remainingSec === undefined) return;
    const sec = Math.ceil(remainingSec);
    if (sec <= 10 && sec > 0 && lastPip.current !== sec) {
      lastPip.current = sec;
      gameAudio.play("timer_warning", { rate: sec <= 3 ? 1.12 : 1 });
    }
  }, [remainingSec]);
  const ringFrac =
    remainingSec !== null && remainingSec !== undefined && totalSec
      ? Math.max(0, Math.min(1, remainingSec / totalSec))
      : null;
  return (
    <section
      className={`cx-stage ax-stage${wide ? " is-wide" : ""}`}
      data-mode={mode}
      data-art=""
      style={{ "--cx-art": `url("${AON_STAGE_ART}")` } as React.CSSProperties}
    >
      <div className="cx-corners" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <header className="ax-topbar">
        <div className="ax-topbar-left">
          <button
            type="button"
            className="ax-exit"
            onClick={() => (mode === "exam" ? setConfirmQuit(true) : onQuit())}
          >
            ← Salir
          </button>
          <span className="ax-title">
            AON · <strong>{title}</strong>
            <i className="ax-live" aria-hidden="true" />
          </span>
        </div>
        {badge && <span className="ax-badge">{badge}</span>}
        <div className="ax-topbar-right">
          {remainingSec !== null && remainingSec !== undefined ? (
            <span className={`ax-clock${low ? " is-low" : ""}`} aria-label="Tiempo restante">
              {fmtClock(remainingSec)}
              {ringFrac !== null && (
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <circle cx="10" cy="10" r="8" className="ax-ring-bg" />
                  <circle
                    cx="10"
                    cy="10"
                    r="8"
                    className="ax-ring"
                    strokeDasharray={`${ringFrac * 50.27} 50.27`}
                  />
                </svg>
              )}
            </span>
          ) : (
            <span className="ax-mode-chip">{MODE_LABEL[mode]}</span>
          )}
          <SoundControl />
        </div>
      </header>
      {progress !== null && progress !== undefined && (
        <div className="ax-progress" aria-hidden="true">
          <i style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%` }} />
        </div>
      )}
      <div className="ax-screen">
        <i className="ax-bracket is-tl" aria-hidden="true" />
        <i className="ax-bracket is-tr" aria-hidden="true" />
        <i className="ax-bracket is-bl" aria-hidden="true" />
        <i className="ax-bracket is-br" aria-hidden="true" />
        {tag && <span className="ax-tag">{tag}</span>}
        {children}
      </div>
      {hint && <p className="cx-hint">{hint}</p>}
      <FxOverlay />
      {confirmQuit && (
        <div className="cx-overlay" role="dialog" aria-label="Abandonar examen">
          <div className="ax-confirm">
            <strong>¿Abandonar el examen?</strong>
            <p>El examen no se puede pausar. Si sales ahora, este intento no se guardará.</p>
            <div>
              <button type="button" className="cx-btn" onClick={() => setConfirmQuit(false)}>
                Continuar examen
              </button>
              <button type="button" className="cx-btn is-gold" onClick={onQuit}>
                Salir sin guardar
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Reloj del examen. Arranca al montar el ejercicio (después de START) y
 * llama `onExpire` una sola vez al llegar a cero. Devuelve los segundos
 * restantes (null cuando no hay reloj).
 */
export function useExamClock(examSec: number | null, onExpire: () => void): number | null {
  const [remaining, setRemaining] = useState<number | null>(examSec);
  const startedAt = useRef(performance.now());
  const expired = useRef(false);
  const cb = useRef(onExpire);
  cb.current = onExpire;
  useEffect(() => {
    if (examSec === null) return;
    const iv = window.setInterval(() => {
      const rem = examSec - (performance.now() - startedAt.current) / 1000;
      setRemaining(Math.max(0, rem));
      if (rem <= 0 && !expired.current) {
        expired.current = true;
        window.clearInterval(iv);
        cb.current();
      }
    }, 200);
    return () => window.clearInterval(iv);
  }, [examSec]);
  return remaining;
}

/** Cuenta salidas de foco / cambios de pestaña durante la sesión. */
export function useInterruptions() {
  const count = useRef(0);
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) count.current++;
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  return count;
}

/** Escucha teclas mientras el componente esté montado (ignora campos de texto). */
export function useKeys(handler: (e: KeyboardEvent) => void, enabled = true) {
  const cb = useRef(handler);
  cb.current = handler;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (t instanceof Element && t.closest("input,textarea,select,[contenteditable='true']"))
        return;
      cb.current(e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

/** Reloj de alta resolución desde el montaje (s). */
export function useElapsed() {
  const start = useRef(performance.now());
  return useCallback(() => (performance.now() - start.current) / 1000, []);
}

/** Caja de retroalimentación de Práctica/Tutorial (nunca en Examen). */
export function FeedbackBox({
  ok,
  title,
  children,
  onNext,
  nextLabel = "Siguiente (Enter)",
}: {
  ok: boolean | null;
  title: string;
  children?: ReactNode;
  onNext?: () => void;
  nextLabel?: string;
}) {
  return (
    <div className={`cx-feedback ${ok === null ? "" : ok ? "is-ok" : "is-bad"}`} role="status">
      <div className={`ax-feedback-title${ok === null ? "" : ok ? " is-ok" : " is-bad"}`}>
        {title}
      </div>
      {children && <div className="ax-feedback-body">{children}</div>}
      {onNext && (
        <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end" }}>
          <button type="button" className="cx-btn is-gold ax-next" onClick={onNext}>
            {nextLabel}
          </button>
        </div>
      )}
    </div>
  );
}

/** Botón «Siguiente →» dorado del marco de examen. */
export function NextButton({
  onClick,
  disabled,
  children = "Siguiente →",
}: {
  onClick: () => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <button type="button" className="ax-next-btn" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}
