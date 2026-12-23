import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { MotionLayer } from "@/components/mp/motion/MotionLayer";
import { EXAMEN_SECCIONES } from "@/modules/rtari/examen-formato";
import { Campo } from "./Campo";
import { nuevoOjo, PILOTO, type Ojo, type Vista } from "./ojo";
import { guias, mapa, vigilancia, vueloPrimario } from "./pantallas";
import "./vox.css";

const PLACA: Record<Vista, { borde: number; movil: [number, number] }> = {
  cabina: { borde: 0.585, movil: [0.37, 0.62] },
  torre: { borde: 0.613, movil: [0, 0.24] },
};
const HUECO = { x: 0.0187, ancho: 0.519, alto: 0.279, pie: 0.0185 };
const FIN_PANEL = 0.597;

interface Medida {
  mesa: Record<Vista, number>;
  amplia: boolean;
  corto: boolean;
  minX: number;
  hueco: number;
  cielo: Record<Vista, number>;
  placa: Record<Vista, CSSProperties> | null;
}

const INICIO: Medida = {
  mesa: { cabina: 0.55, torre: 0.58 },
  amplia: true,
  corto: false,
  minX: 0,
  hueco: 0,
  cielo: { cabina: 0, torre: 0 },
  placa: null,
};

function Interior({
  vista,
  activa,
  estilo,
  ojo,
  aviones,
}: {
  vista: Vista;
  activa: boolean;
  estilo?: CSSProperties;
  ojo: Ojo;
  aviones: number;
}) {
  const [a, b] = PLACA[vista].movil;
  return (
    <div
      className={`vx-interior is-${vista}${activa ? " is-on" : ""}`}
      style={estilo}
      aria-hidden="true"
    >
      <picture>
        <source
          media="(max-width: 700px)"
          srcSet={`/rtari/interior-${vista}-movil.webp`}
          width={1080}
        />
        <img
          src={`/rtari/interior-${vista}.webp`}
          alt=""
          decoding="async"
          style={{ "--a": a, "--b": b } as CSSProperties}
        />
      </picture>
      {vista === "cabina" ? (
        <>
          <div className="vx-pantalla is-pfd">
            <MotionLayer fija scene={vueloPrimario} params={{ ojo, aviones }} />
          </div>
          <div className="vx-pantalla is-nd">
            <MotionLayer fija scene={mapa} params={{ ojo, aviones }} />
          </div>
          {PILOTO.map(([x, v]) => (
            <b key={x} className="vx-piloto" style={{ left: `${x}%` }}>
              {v}
            </b>
          ))}
        </>
      ) : (
        <div className="vx-pantalla is-radar">
          <MotionLayer fija scene={vigilancia} params={{ ojo, aviones }} />
        </div>
      )}
    </div>
  );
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
  const letrero = useRef<HTMLDivElement>(null);
  const [medida, setMedida] = useState<Medida>(INICIO);

  useEffect(() => {
    const el = raiz.current;
    const p = pie.current;
    if (!el || !p) return;
    let firma = "";
    const medir = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!h) return;
      const amplia = getComputedStyle(p).position === "absolute";
      const alto = p.offsetHeight;
      const f = `${w}|${h}|${amplia}|${amplia ? 0 : alto}|${amplia ? 0 : letrero.current?.offsetHeight}`;
      if (f === firma) return;
      firma = f;
      const bajo = w > 700 && window.innerHeight < 900;
      const altoPlaca = amplia
        ? (w * 9) / 16
        : Math.max(
            alto / HUECO.alto,
            bajo ? 0 : (p.offsetWidth / HUECO.ancho) * (9 / 16),
            (w * 9) / 16,
          );
      const anchoPlaca = (altoPlaca * 16) / 9;
      const pie = amplia ? 0 : Math.min(0, h - p.offsetTop - alto - HUECO.pie * altoPlaca);
      const mesa = (v: Vista) => (h - pie - altoPlaca * (1 - PLACA[v].borde)) / h;
      const lugar = (v: Vista): CSSProperties => ({
        width: anchoPlaca,
        height: altoPlaca,
        bottom: pie,
        left:
          v === "torre"
            ? p.offsetLeft - HUECO.x * anchoPlaca
            : Math.min(0, w - FIN_PANEL * anchoPlaca),
      });
      setMedida({
        mesa: { cabina: mesa("cabina"), torre: mesa("torre") },
        amplia,
        hueco: amplia || bajo ? 0 : Math.floor(HUECO.alto * altoPlaca),
        corto: w < 1250,
        minX: amplia ? w * 0.4 : 0,
        cielo: {
          cabina: amplia ? 0 : ((letrero.current?.offsetHeight ?? 0) + 44) / h,
          torre: amplia ? 0 : ((letrero.current?.offsetHeight ?? 0) + 74) / h,
        },
        placa: amplia ? null : { cabina: lugar("cabina"), torre: lugar("torre") },
      });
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
  const mesa = medida.mesa[vista];
  const estado = useMemo(
    () => ({
      vista,
      avance: null,
      item: 0,
      seccion: cabina ? seccion : 0,
      aviones,
      centro: medida.amplia ? mesa * 0.42 : Math.min(mesa * 0.84, medida.cielo[vista]),
      cerca: medida.amplia ? 0.2 : 0.42,
      lado: medida.amplia ? (cabina ? 0.655 : 0.62) : 0.5,
    }),
    [vista, cabina, seccion, aviones, mesa, medida.amplia, medida.cielo],
  );

  return (
    <section ref={raiz} className="vx-puesto" data-vista={vista}>
      <div className="vx-afuera">
        <Campo estado={estado} ojo={ojo} />
      </div>
      {(["cabina", "torre"] as const).map((v) => (
        <Interior
          key={v}
          vista={v}
          activa={v === vista}
          estilo={medida.placa?.[v]}
          ojo={ojo}
          aviones={aviones}
        />
      ))}
      <div className="vx-velo" aria-hidden="true" />
      <div className="vx-guias" aria-hidden="true">
        <MotionLayer
          fija
          scene={guias}
          params={{
            ojo,
            nombres: EXAMEN_SECCIONES,
            activa: seccion,
            mesa: medida.mesa.cabina,
            minX: medida.minX,
            corto: medida.corto,
          }}
        />
      </div>
      <div className="vx-titulo" ref={letrero}>
        {titulo}
      </div>
      {sonido && <div className="vx-sonido">{sonido}</div>}
      <div
        className="vx-consola"
        ref={pie}
        style={medida.hueco ? { minHeight: medida.hueco } : undefined}
      >
        {consola}
      </div>
    </section>
  );
}
