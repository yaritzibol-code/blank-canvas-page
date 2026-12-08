/**
 * Reflector de Yaris: lleva la pantalla al lugar que la persona pidió y lo
 * señala con un foco que parpadea mientras todo lo demás se oscurece.
 *
 * Escucha el bus de `@/lib/yaris-guide`. En cada paso:
 *  1. navega a la ruta del paso (y en el Director gira el globo al destino),
 *  2. espera a que aparezca el elemento (hasta ~5 s; las pantallas cargan
 *     datos y el globo anima),
 *  3. si hace falta lo desplaza a la vista y espera a que deje de moverse
 *     (scroll suave, animaciones de entrada, el globo cambiando la tarjeta),
 *  4. dibuja el hueco con una sombra enorme + un aro dorado que late, y lo
 *     sigue cuadro a cuadro (requestAnimationFrame) mientras el paso esté
 *     activo: scroll de cualquier contenedor, resize, zoom del teléfono.
 *
 * Por qué así: medir cada 160 ms y animar el foco con un resorte hacía que el
 * aro llegara tarde o se quedara donde el elemento *estaba* (a media
 * animación, a medio scroll, o en la pantalla anterior). Ahora el foco sólo
 * aparece cuando el objetivo está quieto y después lo sigue sin retraso.
 *
 * Tocar dentro del hueco hace lo mismo que tocar el elemento real y avanza
 * al siguiente paso: la persona aprende haciendo, no leyendo.
 * Se monta en `<body>` con un portal; aun así se descuenta el origen real de
 * la capa por si algún ancestro crea un bloque contenedor para `fixed`.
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

type Box = { x: number; y: number; w: number; h: number };
type Frame = {
  /** Hueco (objetivo + margen), en coordenadas de la capa del reflector. */
  rect: Box;
  /** Parte visible de la pantalla (visualViewport) en las mismas coordenadas. */
  view: Box;
};
const PAD = 10;
const WAIT_MS = 5000;
const FALLBACK_AFTER_MS = 2200;
/** Cuadros seguidos sin moverse antes de mostrar el foco. */
const STABLE_FRAMES = 8;
/** Si el objetivo nunca se queda quieto (anima en bucle), se muestra igual. */
const MAX_SETTLE_MS = 1400;
const MAX_SCROLLS = 4;

const prefersReducedMotion = () =>
  typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Caja visual real del elemento (con `display: contents` se unen sus hijos). */
function visualBox(el: Element): DOMRect | null {
  const b = el.getBoundingClientRect();
  if (b.width >= 2 && b.height >= 2) return b;
  if (getComputedStyle(el).display !== "contents") return null;
  let l = Infinity,
    t = Infinity,
    r = -Infinity,
    btm = -Infinity;
  for (const child of Array.from(el.children)) {
    const c = visualBox(child);
    if (!c) continue;
    l = Math.min(l, c.left);
    t = Math.min(t, c.top);
    r = Math.max(r, c.right);
    btm = Math.max(btm, c.bottom);
  }
  return r > l && btm > t ? new DOMRect(l, t, r - l, btm - t) : null;
}

/** Visible de verdad: con tamaño y sin ningún ancestro oculto o transparente. */
function isShown(el: HTMLElement): boolean {
  if (!visualBox(el)) return false;
  if (typeof el.checkVisibility === "function") {
    return el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  }
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (s.display === "none" || s.visibility === "hidden" || s.opacity === "0") return false;
  }
  return true;
}

/** Cuánto del objetivo cae dentro de la pantalla visible (0–1). */
function onScreenRatio(b: DOMRect, view: Box) {
  const ix = Math.max(0, Math.min(b.right, view.x + view.w) - Math.max(b.left, view.x));
  const iy = Math.max(0, Math.min(b.bottom, view.y + view.h) - Math.max(b.top, view.y));
  // Un objetivo más grande que la pantalla cuenta como visible si la llena.
  return (ix * iy) / Math.max(1, Math.min(b.width, view.w) * Math.min(b.height, view.h));
}

/**
 * El primer selector es el objetivo exacto; los demás son respaldos. Durante
 * los primeros instantes sólo se acepta el exacto (la pantalla todavía está
 * cargando o el globo girando) para no iluminar de más — salvo que el exacto
 * exista pero esté oculto a propósito en este tamaño de pantalla (versión de
 * escritorio de un menú en un teléfono): ahí no tiene caso esperar.
 *
 * Entre varias coincidencias (versión móvil y de escritorio del mismo botón,
 * copias fuera de pantalla en un carrusel) gana la visible que está en
 * pantalla; si ninguna lo está, la primera visible (se desplaza hacia ella).
 */
function findTarget(step: GuideStep, allowFallback: boolean, view: Box) {
  const exact = step.target[0];
  const exactAll = Array.from(document.querySelectorAll<HTMLElement>(exact));
  const exactHidden = exactAll.length > 0 && !exactAll.some(isShown);
  const selectors = allowFallback || exactHidden ? step.target : [exact];
  for (const sel of selectors) {
    const all = sel === exact ? exactAll : Array.from(document.querySelectorAll<HTMLElement>(sel));
    let firstShown: HTMLElement | null = null;
    for (const el of all) {
      if (!isShown(el)) continue;
      const b = visualBox(el)!;
      if (onScreenRatio(b, view) > 0.5) return el;
      firstShown = firstShown ?? el;
    }
    if (firstShown) return firstShown;
  }
  return null;
}

/** El centro del objetivo no está tapado por otra capa (barra fija, etc.). */
function isCovered(el: HTMLElement, b: DOMRect, overlay: Element | null, view: Box) {
  const cx = Math.min(Math.max(b.left + b.width / 2, view.x + 1), view.x + view.w - 1);
  const cy = Math.min(Math.max(b.top + Math.min(b.height / 2, 24), view.y + 1), view.y + view.h - 1);
  const top = document
    .elementsFromPoint(cx, cy)
    .find((n) => !overlay?.contains(n));
  return !!top && !el.contains(top) && !top.contains(el);
}

function readView(origin: { x: number; y: number }): Box {
  const vv = window.visualViewport;
  const w = vv ? vv.width : document.documentElement.clientWidth || window.innerWidth;
  const h = vv ? vv.height : document.documentElement.clientHeight || window.innerHeight;
  // Con zoom de pellizco el área visible se desplaza dentro del layout.
  const x = (vv ? vv.offsetLeft : 0) - origin.x;
  const y = (vv ? vv.offsetTop : 0) - origin.y;
  return { x, y, w, h };
}

function toRect(b: DOMRect, origin: { x: number; y: number }, view: Box): Box {
  // Un contenedor enorme (el <main>) se recorta a la pantalla visible.
  const x = Math.max(view.x + 6, b.left - origin.x - PAD);
  const y = Math.max(view.y + 6, b.top - origin.y - PAD);
  const r = Math.min(view.x + view.w - 6, b.right - origin.x + PAD);
  const btm = Math.min(view.y + view.h - 6, b.bottom - origin.y + PAD);
  return {
    x: Math.round(x),
    y: Math.round(y),
    w: Math.max(0, Math.round(r - x)),
    h: Math.max(0, Math.round(btm - y)),
  };
}

const near = (a: Box, b: Box, tol = 0.75) =>
  Math.abs(a.x - b.x) <= tol &&
  Math.abs(a.y - b.y) <= tol &&
  Math.abs(a.w - b.w) <= tol &&
  Math.abs(a.h - b.h) <= tol;

const sameFrame = (a: Frame | null, b: Frame | null) =>
  !!a && !!b && near(a.rect, b.rect, 0) && near(a.view, b.view, 0);

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/**
 * Lugar de la burbuja: el primero que quepa completo en pantalla sin tapar el
 * objetivo. Escritorio: debajo → arriba → derecha → izquierda → anclada.
 * Teléfono: anclada arriba/abajo (ancho completo) → pegada al objetivo.
 * Si nada cabe limpio, el que menos tape.
 */
function placeBubble(
  rect: Box | null,
  view: Box,
  size: { w: number; h: number },
  isMain: boolean,
): React.CSSProperties {
  const M = 12;
  const GAP = 16;
  const mobile = view.w < 640;
  const BW = mobile ? view.w - M * 2 : Math.min(360, view.w - M * 2);
  const bh = size.h || 200;
  const clampX = (x: number, w: number) => Math.max(view.x + M, Math.min(view.x + view.w - w - M, x));
  const clampY = (y: number, h: number) => Math.max(view.y + M, Math.min(view.y + view.h - h - M, y));
  const dockBottom = { left: view.x + view.w / 2 - BW / 2, top: view.y + view.h - bh - 16, w: BW, h: bh };
  const dockTop = { left: view.x + view.w / 2 - BW / 2, top: view.y + M, w: BW, h: bh };
  if (!rect) return toStyle(dockBottom);
  type C = { left: number; top: number; w: number; h: number };
  const cands: C[] = [];
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const below: C = { left: clampX(cx - BW / 2, BW), top: rect.y + rect.h + GAP, w: BW, h: bh };
  const above: C = { left: clampX(cx - BW / 2, BW), top: rect.y - GAP - bh, w: BW, h: bh };
  const side = (right: boolean): C => {
    const space = right ? view.x + view.w - (rect.x + rect.w) - GAP - M : rect.x - view.x - GAP - M;
    const w = Math.max(260, Math.min(BW, space));
    const h = Math.round((bh * BW) / w);
    return {
      left: right ? rect.x + rect.w + GAP : rect.x - GAP - w,
      top: clampY(cy - h / 2, h),
      w,
      h,
    };
  };
  if (isMain) cands.push(dockBottom, dockTop);
  if (mobile) cands.push(cy > view.y + view.h / 2 ? dockTop : dockBottom);
  if (mobile) cands.push(cy > view.y + view.h / 2 ? dockBottom : dockTop);
  cands.push(below, above, side(true), side(false), dockBottom, dockTop);
  const fits = (c: C) =>
    c.left >= view.x + M - 0.5 &&
    c.top >= view.y + M - 0.5 &&
    c.left + c.w <= view.x + view.w - M + 0.5 &&
    c.top + c.h <= view.y + view.h - M + 0.5;
  const hole: Box = { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
  const cost = (c: C) => overlap({ x: c.left, y: c.top, w: c.w, h: c.h }, hole);
  const clean = cands.find((c) => fits(c) && cost(c) === 0);
  if (clean) return toStyle(clean);
  // Nada cabe limpio: lo que menos tape, siempre dentro de la pantalla.
  const inside = cands.map((c) => ({ ...c, left: clampX(c.left, c.w), top: clampY(c.top, c.h) }));
  inside.sort((a, b) => cost(a) - cost(b));
  return toStyle(inside[0]);
}

const toStyle = (c: { left: number; top: number; w: number }): React.CSSProperties => ({
  left: Math.round(c.left),
  top: Math.round(c.top),
  width: Math.round(c.w),
});

export function YarisSpotlight() {
  const active = useActiveGuide();
  const navigate = useNavigate();
  const location = useLocation();
  const [frame, setFrame] = useState<Frame | null>(null);
  const [view, setView] = useState<Box>({ x: 0, y: 0, w: 0, h: 0 });
  const [bubbleSize, setBubbleSize] = useState({ w: 0, h: 0 });
  const [missing, setMissing] = useState(false);
  const targetRef = useRef<HTMLElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const bubbleRef = useRef<HTMLElement | null>(null);
  const spotRef = useRef<HTMLDivElement | null>(null);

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

  // 2) Encontrar el objetivo, esperar a que se quede quieto y seguirlo.
  useLayoutEffect(() => {
    setFrame(null);
    setMissing(false);
    targetRef.current = null;
    if (!step) return;
    const reduced = prefersReducedMotion();
    // Los tiempos de espera cuentan desde que se llega a la ruta del paso
    // (navegar y cargar la pantalla puede tardar), no desde que empezó.
    let arrived = 0;
    let raf = 0;
    let lastDispatch = 0;
    let scrolls = 0;
    let lastScroll = -Infinity;
    let prev: Box | null = null;
    let stableFor = 0;
    let foundAt = 0;
    let revealed = false;
    let lostAt = 0;
    let shown: Frame | null = null;

    const commit = (next: Frame | null) => {
      if (next === null ? shown === null : sameFrame(shown, next)) return;
      shown = next;
      // Se escribe directo en el mismo cuadro (sin esperar el render de
      // React) para que el aro nunca vaya un paso atrás del objetivo.
      const spot = spotRef.current;
      if (next && spot) {
        spot.style.left = `${next.rect.x}px`;
        spot.style.top = `${next.rect.y}px`;
        spot.style.width = `${next.rect.w}px`;
        spot.style.height = `${next.rect.h}px`;
      }
      setFrame(next);
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      const root = rootRef.current;
      const rb = root?.getBoundingClientRect();
      const origin = { x: rb?.left ?? 0, y: rb?.top ?? 0 };
      const v = readView(origin);
      setView((p) => (near(p, v, 0) ? p : v));
      const b = bubbleRef.current;
      if (b) {
        const s = { w: b.offsetWidth, h: b.offsetHeight };
        setBubbleSize((p) => (p.w === s.w && p.h === s.h ? p : s));
      }

      const onPath = window.location.pathname.replace(/\/$/, "") === step.path;
      if (!onPath) return;
      arrived = arrived || now;
      const since = now - arrived;
      const exactHere = !!step.destination && !!document.querySelector(step.target[0]);
      if (step.destination && !exactHere && since < 3000 && now - lastDispatch > 150) {
        // El Director puede montarse tarde y el globo anima: se pide el destino
        // hasta que su tarjeta muestre el objetivo.
        selectDirectorDestination(step.destination);
        lastDispatch = now;
      }
      // La vista en coordenadas de la página (sin descontar el origen de la capa).
      const pageView = { ...v, x: v.x + origin.x, y: v.y + origin.y };
      const el = findTarget(step, since >= FALLBACK_AFTER_MS, pageView);
      const box = el ? visualBox(el) : null;
      if (!el || !box) {
        targetRef.current = null;
        prev = null;
        stableFor = 0;
        if (revealed) {
          // Se fue (re-render, cambio de pantalla): si no vuelve pronto, se apaga.
          lostAt = lostAt || now;
          if (now - lostAt > 250) {
            revealed = false;
            foundAt = 0;
            commit(null);
          }
        }
        if (!revealed && since > WAIT_MS) setMissing(true);
        return;
      }
      lostAt = 0;
      if (targetRef.current !== el) {
        targetRef.current = el;
        foundAt = foundAt || now;
      }
      setMissing(false);

      const next = toRect(box, origin, v);
      const still = !!prev && near(prev, next);
      prev = next;
      stableFor = still ? stableFor + 1 : 0;

      // ¿Hay que traerlo a la vista? Sólo con el objetivo quieto (si no, el
      // scroll suave anterior todavía va en camino).
      // Un objetivo más alto que la pantalla (el área de trabajo) basta con
      // que la llene desde arriba: no se mueve la página si ya se ve.
      const tall = box.height > pageView.h * 0.7;
      const needsScroll = tall
        ? box.top > pageView.y + pageView.h * 0.4 || box.bottom < pageView.y + pageView.h * 0.6
        : onScreenRatio(box, pageView) < 0.9 || isCovered(el, box, root ?? null, pageView);
      if (
        needsScroll &&
        scrolls < MAX_SCROLLS &&
        stableFor >= 2 &&
        now - lastScroll > (reduced ? 120 : 450)
      ) {
        el.scrollIntoView({
          block: tall ? "start" : "center",
          inline: "nearest",
          behavior: reduced || scrolls > 0 ? "auto" : "smooth",
        });
        scrolls += 1;
        lastScroll = now;
        stableFor = 0;
        if (!revealed) return;
      }

      if (!revealed) {
        const settled =
          (stableFor >= STABLE_FRAMES && (!needsScroll || scrolls >= MAX_SCROLLS)) ||
          now - foundAt > MAX_SETTLE_MS + (scrolls > 0 ? 600 : 0);
        if (!settled) return;
        revealed = true;
      }
      commit({ rect: next, view: v });
    };
    tick();
    return () => cancelAnimationFrame(raf);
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
  const rect = frame?.rect ?? null;
  const vp = frame?.view ?? view;
  // El objetivo ocupa casi toda la pantalla (área de trabajo): sin "toca aquí".
  const isMain = !!rect && rect.w * rect.h > vp.w * vp.h * 0.45;

  const pressTarget = () => {
    const el = targetRef.current;
    if (last) stopGuide();
    else nextGuideStep();
    // El clic real va después de avanzar: si el elemento navega, el siguiente
    // paso ya está esperando en la ruta nueva.
    if (el && !isMain) el.click();
  };

  const bubble = placeBubble(rect, vp, bubbleSize, isMain);

  return createPortal(
    <MotionConfig reducedMotion="user">
      <div
        ref={rootRef}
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
        {/* Sin animación de salida: el aro del paso anterior nunca se queda
            dibujado sobre la pantalla nueva. La posición no se anima: sigue
            al objetivo cuadro a cuadro. */}
        {rect && (
          <div
            key={stepKey}
            ref={spotRef}
            className="ys-spot"
            data-ys-main={isMain || undefined}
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
          </div>
        )}

        <AnimatePresence mode="wait">
          <motion.section
            key={stepKey}
            ref={bubbleRef}
            className="ys-bubble"
            style={bubble}
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.08 } }}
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
