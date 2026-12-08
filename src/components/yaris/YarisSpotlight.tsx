/**
 * Reflector de Yaris: lleva la pantalla al lugar que la persona pidió y lo
 * señala con un foco que parpadea mientras todo lo demás se oscurece.
 *
 * Escucha el bus de `@/lib/yaris-guide`. En cada paso:
 *  1. navega a la ruta del paso (y en el Director gira el globo al destino),
 *  2. espera a que aparezca el elemento (hasta ~5 s; las pantallas cargan
 *     datos y el globo anima),
 *  3. lo centra en pantalla y lo sigue mientras se mueve (scroll, resize),
 *  4. dibuja el hueco con una sombra enorme + un aro dorado que late.
 *
 * Tocar dentro del hueco hace lo mismo que tocar el elemento real y avanza
 * al siguiente paso: la persona aprende haciendo, no leyendo.
 * Se monta en `<body>` con un portal para que ningún `transform` del layout
 * altere el posicionamiento fijo.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { ArrowLeft, ArrowRight, HandPointing, X } from "@phosphor-icons/react";
import {
  nextGuideStep,
  prevGuideStep,
  selectDirectorDestination,
  stopGuide,
  useActiveGuide,
  type GuideStep,
} from "@/lib/yaris-guide";
import { YarisAvatar } from "@/components/shared/YarisAvatar";
import "./yaris.css";

type Rect = { x: number; y: number; w: number; h: number };
const PAD = 10;
const WAIT_MS = 5000;
const FALLBACK_AFTER_MS = 2200;

function visible(el: Element) {
  const b = el.getBoundingClientRect();
  if (b.width < 2 || b.height < 2) return false;
  const style = getComputedStyle(el);
  return style.visibility !== "hidden" && style.display !== "none" && style.opacity !== "0";
}

/**
 * El primer selector es el objetivo exacto; los demás son respaldos. Durante
 * los primeros instantes sólo se acepta el exacto (la pantalla todavía está
 * cargando o el globo girando) para no iluminar de más.
 */
function findTarget(step: GuideStep, allowFallback: boolean): HTMLElement | null {
  const selectors = allowFallback ? step.target : step.target.slice(0, 1);
  for (const sel of selectors) {
    const all = Array.from(document.querySelectorAll<HTMLElement>(sel));
    const hit = all.find(visible);
    if (hit) return hit;
  }
  return null;
}

function toRect(el: Element): Rect {
  const b = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // Un contenedor enorme (el <main>) se recorta a la pantalla visible.
  const x = Math.max(6, b.left - PAD);
  const y = Math.max(6, b.top - PAD);
  const r = Math.min(vw - 6, b.right + PAD);
  const btm = Math.min(vh - 6, b.bottom + PAD);
  return { x: Math.round(x), y: Math.round(y), w: Math.round(r - x), h: Math.round(btm - y) };
}

const same = (a: Rect | null, b: Rect | null) =>
  !!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

export function YarisSpotlight() {
  const active = useActiveGuide();
  const navigate = useNavigate();
  const location = useLocation();
  const [rect, setRect] = useState<Rect | null>(null);
  const [missing, setMissing] = useState(false);
  const targetRef = useRef<HTMLElement | null>(null);
  const [vw, setVw] = useState(0);
  const [vh, setVh] = useState(0);

  const step = active ? active.guide.steps[active.step] : null;
  const stepKey = active ? `${active.key}:${active.step}` : "";

  // 1) Ir a la pantalla del paso.
  useEffect(() => {
    if (!step) return;
    if (location.pathname.replace(/\/$/, "") !== step.path) {
      void navigate({ to: step.path as "/dashboard" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey]);

  // 2) Encontrar y seguir el objetivo.
  useLayoutEffect(() => {
    setRect(null);
    setMissing(false);
    targetRef.current = null;
    if (!step) return;
    const started = performance.now();
    let lastScroll = 0;
    let scrolls = 0;
    let selectedDest = false;
    const tick = () => {
      setVw(window.innerWidth);
      setVh(window.innerHeight);
      const onPath = window.location.pathname.replace(/\/$/, "") === step.path;
      if (!onPath) return;
      if (step.destination && !selectedDest) {
        selectDirectorDestination(step.destination);
        // El globo y la tarjeta animan: se reintenta un par de veces.
        if (performance.now() - started > 700) selectedDest = true;
      }
      const exact = performance.now() - started < FALLBACK_AFTER_MS;
      const el = findTarget(step, !exact);
      if (!el) {
        if (performance.now() - started > WAIT_MS) setMissing(true);
        return;
      }
      targetRef.current = el;
      // Si el objetivo está fuera de la vista, se centra. Se reintenta (la
      // tarjeta del destino cambia de alto mientras el globo gira).
      const b = el.getBoundingClientRect();
      const outside = b.top < 64 || b.bottom > window.innerHeight - 24;
      const now = performance.now();
      if (outside && scrolls < 4 && now - lastScroll > 650) {
        el.scrollIntoView({ block: "center", behavior: scrolls === 0 ? "smooth" : "auto" });
        lastScroll = now;
        scrolls += 1;
      }
      const next = toRect(el);
      setMissing(false);
      setRect((prev) => (same(prev, next) ? prev : next));
    };
    tick();
    const poll = window.setInterval(tick, 160);
    window.addEventListener("resize", tick);
    window.addEventListener("scroll", tick, true);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener("resize", tick);
      window.removeEventListener("scroll", tick, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey]);

  // Escape cierra; flechas navegan.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        stopGuide();
      } else if (e.key === "ArrowRight") nextGuideStep();
      else if (e.key === "ArrowLeft") prevGuideStep();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active]);

  if (typeof document === "undefined") return null;
  if (!active || !step) return null;

  const total = active.guide.steps.length;
  const last = active.step === total - 1;
  // El objetivo ocupa casi toda la pantalla (área de trabajo): sin "toca aquí".
  const isMain = !!rect && rect.w > vw * 0.7 && rect.h > vh * 0.5;

  const pressTarget = () => {
    const el = targetRef.current;
    if (last) stopGuide();
    else nextGuideStep();
    // El clic real va después de avanzar: si el elemento navega, el siguiente
    // paso ya está esperando en la ruta nueva.
    if (el && !isMain) el.click();
  };

  // Burbuja: debajo del foco si cabe; si no, arriba; en móvil, anclada abajo.
  const mobile = vw < 640;
  const BW = Math.min(360, vw - 24);
  let bubble: React.CSSProperties;
  if (!rect || mobile || isMain) {
    // En celular la tarjeta se ancla en la mitad contraria al objetivo.
    const targetLow = !!rect && !isMain && rect.y + rect.h / 2 > vh / 2;
    bubble =
      mobile || !rect
        ? targetLow
          ? { left: 12, right: 12, top: 12 }
          : { left: 12, right: 12, bottom: 16 }
        : { left: Math.round(vw / 2 - BW / 2), bottom: 28, width: BW };
  } else {
    // Debajo → arriba → a la derecha → a la izquierda → anclada abajo.
    const BH = 220;
    const GAP = 18;
    const left = Math.max(12, Math.min(vw - BW - 12, rect.x + rect.w / 2 - BW / 2));
    const sideTop = Math.max(12, Math.min(vh - BH - 12, rect.y + rect.h / 2 - BH / 2));
    if (vh - (rect.y + rect.h) >= BH + GAP)
      bubble = { left, top: rect.y + rect.h + GAP, width: BW };
    else if (rect.y >= BH + GAP) bubble = { left, bottom: vh - rect.y + GAP, width: BW };
    else if (vw - (rect.x + rect.w) >= BW + GAP * 2)
      bubble = { left: rect.x + rect.w + GAP + 8, top: sideTop, width: BW };
    else if (rect.x >= BW + GAP * 2)
      bubble = { left: rect.x - BW - GAP - 8, top: sideTop, width: BW };
    else bubble = { left: Math.round(vw / 2 - BW / 2), bottom: 16, width: BW };
  }

  return createPortal(
    <MotionConfig reducedMotion="user">
      <div
        className="ys-root"
        role="dialog"
        aria-modal="true"
        aria-label={`Yaris te guía: ${active.guide.label}`}
      >
        {/* Oscurecido: si no hay hueco, una capa entera. */}
        {!rect && (
          <motion.div className="ys-dim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} />
        )}
        <div className="ys-catcher" onClick={() => undefined} />
        <AnimatePresence>
          {rect && (
            <motion.div
              key="spot"
              className="ys-spot"
              initial={{ opacity: 0, scale: 1.25 }}
              animate={{
                opacity: 1,
                scale: 1,
                left: rect.x,
                top: rect.y,
                width: rect.w,
                height: rect.h,
              }}
              exit={{ opacity: 0 }}
              transition={{ type: "spring", stiffness: 190, damping: 26 }}
              style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
            >
              <span className="ys-ring" />
              <span className="ys-ring ys-ring-2" />
              {!isMain && (
                <button
                  className="ys-hit"
                  aria-label={`Tocar ${active.guide.label}`}
                  onClick={pressTarget}
                >
                  <span className="ys-hand" aria-hidden="true">
                    <HandPointing size={30} weight="fill" />
                  </span>
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          <motion.section
            key={stepKey}
            className="ys-bubble"
            style={bubble}
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
          >
            <header>
              <span className="ys-face">
                <YarisAvatar size={40} />
              </span>
              <div>
                <small>
                  YARIS TE GUÍA · {active.step + 1} DE {total}
                </small>
                <strong>{step.title}</strong>
              </div>
              <button className="ys-x" onClick={stopGuide} aria-label="Cerrar guía">
                <X size={18} />
              </button>
            </header>
            <p>
              {missing
                ? "No logro ver ese botón en esta pantalla (puede estar oculto en tu tamaño de pantalla). " +
                  step.text
                : step.text}
            </p>
            {!rect && !missing && <p className="ys-wait">Llevándote… ✈︎</p>}
            <footer>
              <div className="ys-dots" aria-hidden="true">
                {active.guide.steps.map((_, i) => (
                  <i
                    key={i}
                    className={i === active.step ? "is-on" : i < active.step ? "is-done" : ""}
                  />
                ))}
              </div>
              {active.step > 0 && (
                <button className="ys-ghost" onClick={prevGuideStep}>
                  <ArrowLeft size={15} /> Atrás
                </button>
              )}
              <button className="ys-primary" onClick={last ? stopGuide : nextGuideStep}>
                {step.cta ?? (last ? "¡Entendido!" : "Siguiente")}
                {!last && <ArrowRight size={15} weight="bold" />}
              </button>
            </footer>
          </motion.section>
        </AnimatePresence>
      </div>
    </MotionConfig>,
    document.body,
  );
}
