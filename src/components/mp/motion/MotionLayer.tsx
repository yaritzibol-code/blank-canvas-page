import { useEffect, useRef, type RefObject } from "react";
import type { Hit, SceneMaker } from "./engine";
import "./motion.css";

export interface MotionHandle {
  hit(h: Hit): void;
}

function calm(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function MotionLayer<P>({
  scene,
  params,
  handle,
  className = "",
}: {
  scene: SceneMaker<P>;
  params: P;
  handle?: RefObject<MotionHandle | null>;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef(params);
  live.current = params;

  useEffect(() => {
    const el = ref.current;
    const c = el?.getContext("2d");
    if (!el || !c || calm()) return;
    const s = scene();
    let q = window.innerWidth < 700 ? 0.6 : 1;
    let w = 0;
    let h = 0;
    let dpr = 1;
    const fit = () => {
      const r = { width: el.clientWidth, height: el.clientHeight };
      dpr = Math.min(window.devicePixelRatio || 1, q > 0.7 ? 1.5 : 1.25);
      w = r.width;
      h = r.height;
      el.width = Math.max(1, Math.round(w * dpr));
      el.height = Math.max(1, Math.round(h * dpr));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    let raf = 0;
    let prev = performance.now();
    let t = 0;
    let slow = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const real = Math.max(0, now - prev) / 1000;
      prev = now;
      const dt = Math.min(0.05, real);
      t += Math.min(0.25, real);
      slow = real > 0.026 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 45 && q > 0.35) {
        q = Math.max(0.35, q * 0.7);
        slow = 0;
        fit();
      }
      if (w < 2 || h < 2) return;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
      c.clearRect(0, 0, w, h);
      s.draw({ c, w, h, t, dt, q }, live.current);
    };
    raf = requestAnimationFrame(loop);
    if (handle) handle.current = { hit: (x) => s.hit?.(x, { w, h, t, q }) };
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      if (handle) handle.current = null;
    };
  }, [scene, handle]);

  return <canvas ref={ref} className={`mpm-layer ${className}`} aria-hidden="true" />;
}
