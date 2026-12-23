import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MotionLayer } from "@/components/mp/motion/MotionLayer";
import { EXAMEN_SECCIONES } from "@/modules/rtari/examen-formato";
import { Campo } from "./Campo";
import { PINTAR } from "./interior";
import { nuevoOjo, type Vista } from "./ojo";
import { guias, pantallasCabina, pantallasTorre } from "./pantallas";
import "./vox.css";

const SOBRA = 14;

function Interior({
  vista,
  activa,
  mesa,
  lado,
}: {
  vista: Vista;
  activa: boolean;
  mesa: number;
  lado: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    const c = el?.getContext("2d");
    if (!el || !c) return;
    const pintar = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w < 2 || h < 2) return;
      const d = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(w * d);
      el.height = Math.round(h * d);
      c.setTransform(d, 0, 0, d, 0, 0);
      const alto = h - SOBRA * 2;
      PINTAR[vista](c, w, h, (mesa * alto + SOBRA) / h, lado);
    };
    pintar();
    const ro = new ResizeObserver(pintar);
    ro.observe(el);
    return () => ro.disconnect();
  }, [vista, mesa, lado]);
  return <canvas ref={ref} className={`vx-interior${activa ? " is-on" : ""}`} aria-hidden="true" />;
}

export function Puesto({
  vista,
  aviones,
  seccion,
  titulo,
  consola,
  sonido,
}: {
  vista: Vista;
  aviones: number;
  seccion: number;
  titulo: ReactNode;
  consola: ReactNode;
  sonido?: ReactNode;
}) {
  const ojo = useRef(nuevoOjo()).current;
  const raiz = useRef<HTMLElement>(null);
  const pie = useRef<HTMLDivElement>(null);
  const [medida, setMedida] = useState({ mesa: 0.64, ancho: true, corto: false, minX: 0 });

  useEffect(() => {
    const el = raiz.current;
    const p = pie.current;
    if (!el || !p) return;
    const medir = () => {
      const h = el.clientHeight;
      const w = el.clientWidth;
      if (!h) return;
      const ancho = w > 760;
      const mesa = Math.max(0.3, 1 - (p.offsetHeight + (ancho ? 46 : 26)) / h);
      setMedida((m) =>
        Math.abs(m.mesa - mesa) < 0.004 && m.ancho === ancho && m.corto === w < 1000
          ? m
          : { mesa, ancho, corto: w < 1000, minX: ancho ? w * 0.4 : 0 },
      );
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    ro.observe(p);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = raiz.current;
    if (!el || window.matchMedia("(hover: none), (prefers-reduced-motion: reduce)").matches) return;
    const mover = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--vx-x", (((e.clientX - r.left) / r.width - 0.5) * -2).toFixed(3));
      el.style.setProperty("--vx-y", (((e.clientY - r.top) / r.height - 0.5) * -2).toFixed(3));
    };
    el.addEventListener("pointermove", mover, { passive: true });
    return () => el.removeEventListener("pointermove", mover);
  }, []);

  const cabina = vista === "cabina";
  const lado = medida.ancho ? 0.64 : 0.5;
  const estado = useMemo(
    () => ({
      vista,
      avance: null,
      item: 0,
      seccion: cabina ? seccion : 0,
      aviones,
      centro: medida.mesa * (medida.ancho ? (cabina ? 0.44 : 0.46) : 0.7),
      lado: cabina ? lado : medida.ancho ? 0.6 : 0.5,
    }),
    [vista, cabina, seccion, aviones, medida, lado],
  );

  return (
    <section ref={raiz} className="vx-puesto" data-vista={vista}>
      <Campo estado={estado} ojo={ojo} />
      <MotionLayer
        scene={guias}
        params={{
          ojo,
          nombres: EXAMEN_SECCIONES,
          activa: seccion,
          mesa: medida.mesa,
          minX: medida.minX,
          corto: medida.corto,
          aviones,
        }}
      />
      <Interior vista="cabina" activa={cabina} mesa={medida.mesa} lado={lado} />
      <Interior vista="torre" activa={!cabina} mesa={medida.mesa} lado={lado} />
      <div className="vx-velo" aria-hidden="true" />
      <div className="vx-titulo">{titulo}</div>
      {sonido && <div className="vx-sonido">{sonido}</div>}
      <div className="vx-consola" ref={pie}>
        {consola}
        <div className="vx-pantallas" aria-hidden="true">
          <div className={cabina ? "is-on" : ""}>
            <MotionLayer scene={pantallasCabina} params={{ ojo, aviones }} />
          </div>
          <div className={cabina ? "" : "is-on"}>
            <MotionLayer scene={pantallasTorre} params={{ ojo, aviones }} />
          </div>
        </div>
      </div>
    </section>
  );
}
