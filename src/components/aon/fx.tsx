/**
 * Capa de efectos de los ejercicios AON: sonido, partículas, destellos,
 * vibración de pantalla, textos flotantes, rachas y banners de fase.
 *
 * Las reglas de modalidad viven aquí, no en cada ejercicio:
 *  - Práctica/Tutorial: `feedback("correct" | "wrong" | "timeout")` suena y se ve
 *    (verde/rojo, partículas, racha).
 *  - Examen: `feedback` sólo emite un clic neutro de confirmación; nunca revela
 *    si la respuesta fue correcta. Los banners de fase y las colisiones (que el
 *    usuario ya ve en pantalla) sí se muestran.
 *
 * Uso en un ejercicio:
 *   const fx = useAonFx();
 *   fx.feedback(ok ? "correct" : "wrong", buttonElement);
 *   fx.sfx("arrow_blip");
 *   const engine = fx.loop("engine_loop"); ... engine.stop();
 *
 * <AonFrame> monta automáticamente la superposición visual (<FxOverlay/>).
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { gameAudio, type LoopHandle, type SfxName } from "@/lib/game-audio";
import type { AonLevel, AonRunMode } from "@/modules/aon/types";
import { levelName } from "@/modules/aon/levels";

export type FxAt = Element | { x: number; y: number } | null | undefined;
export type FeedbackKind = "correct" | "wrong" | "timeout";

type FxEvent =
  | { t: "burst"; at: FxAt; color: string; count: number; spread?: number }
  | { t: "text"; at: FxAt; text: string; tone: "good" | "bad" | "info" | "gold" }
  | { t: "flash"; color: string; strength: number }
  | { t: "shake"; strength: number }
  | { t: "banner"; title: string; sub?: string };

export interface FxApi {
  mode: AonRunMode;
  /** true en Examen: los ejercicios pueden consultarlo, pero `feedback` ya lo respeta. */
  silentFeedback: boolean;
  sfx: (name: SfxName, opts?: { volume?: number; rate?: number; pan?: number }) => void;
  loop: (name: SfxName, opts?: { volume?: number; rate?: number }) => LoopHandle;
  feedback: (kind: FeedbackKind, at?: FxAt) => void;
  collision: (at?: FxAt) => void;
  burst: (at?: FxAt, color?: string, count?: number) => void;
  floatText: (text: string, at?: FxAt, tone?: "good" | "bad" | "info" | "gold") => void;
  phase: (level: AonLevel) => void;
  shake: (strength?: number) => void;
  flash: (color: string, strength?: number) => void;
  /** Reinicia la racha (por ejemplo, al empezar una ronda nueva). */
  resetStreak: () => void;
}

const GREEN = "#7FD6A4";
const RED = "#F0826E";
const GOLD = "#E3C98A";
const CYAN = "#5FD4E6";

type Bus = { emit: (e: FxEvent) => void; on: (fn: (e: FxEvent) => void) => () => void };

function createBus(): Bus {
  const fns = new Set<(e: FxEvent) => void>();
  return {
    emit: (e) => fns.forEach((f) => f(e)),
    on: (fn) => {
      fns.add(fn);
      return () => fns.delete(fn);
    },
  };
}

const FxContext = createContext<{ api: FxApi; bus: Bus } | null>(null);

function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

export function AonFxProvider({ mode, children }: { mode: AonRunMode; children: ReactNode }) {
  const bus = useMemo(createBus, []);
  const streak = useRef(0);
  const lastPhase = useRef<number>(0);
  const api = useMemo<FxApi>(() => {
    const exam = mode === "exam";
    const sfx: FxApi["sfx"] = (name, opts) => gameAudio.play(name, opts);
    const burst: FxApi["burst"] = (at, color = GOLD, count = 18) =>
      bus.emit({ t: "burst", at, color, count: reducedMotion() ? Math.ceil(count / 3) : count });
    const floatText: FxApi["floatText"] = (text, at, tone = "info") =>
      bus.emit({ t: "text", at, text, tone });
    const shake: FxApi["shake"] = (strength = 1) => {
      if (!reducedMotion()) bus.emit({ t: "shake", strength });
    };
    const flash: FxApi["flash"] = (color, strength = 0.35) =>
      bus.emit({ t: "flash", color, strength });
    return {
      mode,
      silentFeedback: exam,
      sfx,
      loop: (name, opts) => gameAudio.loop(name, opts),
      feedback: (kind, at) => {
        if (exam) {
          // Examen: confirmación neutra, sin color ni sonido de acierto/error.
          if (kind !== "timeout") sfx("ui_confirm", { volume: 0.7 });
          return;
        }
        if (kind === "correct") {
          streak.current += 1;
          sfx("correct");
          flash(GREEN, 0.18);
          burst(at, GREEN, 16);
          const s = streak.current;
          if (s === 3 || s === 5 || s === 8 || (s > 8 && s % 5 === 0)) {
            window.setTimeout(() => sfx("streak"), 160);
            floatText(`Racha ×${s}`, null, "gold");
            burst(null, GOLD, 26);
          }
        } else {
          streak.current = 0;
          sfx(kind === "wrong" ? "wrong" : "timeout");
          flash(kind === "wrong" ? RED : "#F3C969", 0.2);
          if (kind === "wrong") shake(0.5);
        }
      },
      collision: (at) => {
        sfx("collision");
        flash(RED, exam ? 0.18 : 0.3);
        shake(1);
        burst(at, RED, 14);
      },
      burst,
      floatText,
      phase: (level) => {
        if (!exam || level === lastPhase.current) return;
        const first = lastPhase.current === 0;
        lastPhase.current = level;
        if (first) return; // La fase 1 la anuncia el conteo de inicio.
        sfx("level_up", { volume: 0.8 });
        bus.emit({
          t: "banner",
          title: level >= 6 ? "Reto final" : `Fase ${level}`,
          sub: level >= 6 ? "Máxima exigencia" : levelName(level),
        });
        burst(null, CYAN, 22);
      },
      shake,
      flash,
      resetStreak: () => {
        streak.current = 0;
      },
    };
  }, [bus, mode]);
  const value = useMemo(() => ({ api, bus }), [api, bus]);
  return <FxContext.Provider value={value}>{children}</FxContext.Provider>;
}

/** API de efectos. Sin proveedor (p. ej. en pruebas), sólo suena y no dibuja. */
export function useAonFx(): FxApi {
  const ctx = useContext(FxContext);
  return ctx?.api ?? FALLBACK;
}

const FALLBACK: FxApi = {
  mode: "practice",
  silentFeedback: false,
  sfx: (n, o) => gameAudio.play(n, o),
  loop: (n, o) => gameAudio.loop(n, o),
  feedback: () => {},
  collision: () => gameAudio.play("collision"),
  burst: () => {},
  floatText: () => {},
  phase: () => {},
  shake: () => {},
  flash: () => {},
  resetStreak: () => {},
};

/* ── Superposición visual (la monta AonFrame) ─────────────────────────── */

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
}

interface FloatText {
  id: number;
  x: number;
  y: number;
  text: string;
  tone: string;
}

export function FxOverlay() {
  const ctx = useContext(FxContext);
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const particles = useRef<Particle[]>([]);
  const raf = useRef(0);
  const [texts, setTexts] = useState<FloatText[]>([]);
  const [flashState, setFlash] = useState<{ color: string; strength: number; k: number } | null>(
    null,
  );
  const [banner, setBanner] = useState<{ title: string; sub?: string; k: number } | null>(null);
  const textId = useRef(0);

  const toLocal = useCallback((at: FxAt) => {
    const el = root.current;
    if (!el) return { x: 0, y: 0 };
    const r = el.getBoundingClientRect();
    if (!at) return { x: r.width / 2, y: r.height * 0.42 };
    if (at instanceof Element) {
      const b = at.getBoundingClientRect();
      return { x: b.left + b.width / 2 - r.left, y: b.top + b.height / 2 - r.top };
    }
    return { x: at.x - r.left, y: at.y - r.top };
  }, []);

  const loop = useCallback(() => {
    const c = canvas.current;
    const el = root.current;
    if (!c || !el) return;
    const g = c.getContext("2d");
    if (!g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = "lighter";
    const ps = particles.current;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life += 1 / 60;
      if (p.life >= p.max) {
        ps.splice(i, 1);
        continue;
      }
      p.vy += 0.12;
      p.vx *= 0.97;
      p.vy *= 0.97;
      p.x += p.vx;
      p.y += p.vy;
      const a = 1 - p.life / p.max;
      const grad = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 3);
      grad.addColorStop(0, p.color);
      grad.addColorStop(1, "transparent");
      g.globalAlpha = a;
      g.fillStyle = grad;
      g.beginPath();
      g.arc(p.x, p.y, p.size * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    if (ps.length) raf.current = requestAnimationFrame(loop);
    else raf.current = 0;
  }, []);

  useEffect(() => {
    if (!ctx) return;
    const off = ctx.bus.on((e) => {
      if (e.t === "burst") {
        const { x, y } = toLocal(e.at);
        for (let i = 0; i < e.count; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 1.5 + Math.random() * 4.5;
          particles.current.push({
            x,
            y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - 2,
            life: 0,
            max: 0.5 + Math.random() * 0.6,
            size: 1.5 + Math.random() * 2.5,
            color: e.color,
          });
        }
        if (!raf.current) raf.current = requestAnimationFrame(loop);
      } else if (e.t === "text") {
        const { x, y } = toLocal(e.at);
        const id = ++textId.current;
        setTexts((ts) => [...ts, { id, x, y, text: e.text, tone: e.tone }]);
        window.setTimeout(() => setTexts((ts) => ts.filter((t) => t.id !== id)), 1100);
      } else if (e.t === "flash") {
        setFlash({ color: e.color, strength: e.strength, k: Date.now() });
      } else if (e.t === "shake") {
        const stage = root.current?.closest<HTMLElement>(".cx-stage");
        if (!stage) return;
        stage.style.setProperty("--fx-shake", String(e.strength));
        stage.classList.remove("fx-shake");
        void stage.offsetWidth;
        stage.classList.add("fx-shake");
      } else if (e.t === "banner") {
        const k = Date.now();
        setBanner({ title: e.title, sub: e.sub, k });
        window.setTimeout(() => setBanner((b) => (b?.k === k ? null : b)), 1800);
      }
    });
    return () => {
      off();
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, [ctx, loop, toLocal]);

  if (!ctx) return null;
  return (
    <div ref={root} className="fx-root" aria-hidden="true">
      <canvas ref={canvas} className="fx-canvas" />
      {flashState && (
        <i
          key={flashState.k}
          className="fx-flash"
          style={
            {
              "--fx-color": flashState.color,
              "--fx-strength": flashState.strength,
            } as React.CSSProperties
          }
        />
      )}
      {texts.map((t) => (
        <span key={t.id} className={`fx-text is-${t.tone}`} style={{ left: t.x, top: t.y }}>
          {t.text}
        </span>
      ))}
      {banner && (
        <div key={banner.k} className="fx-banner" role="status">
          <strong>{banner.title}</strong>
          {banner.sub && <small>{banner.sub}</small>}
        </div>
      )}
    </div>
  );
}
