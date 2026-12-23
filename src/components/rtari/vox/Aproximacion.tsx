import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Campo } from "./Campo";
import { nuevoOjo, PILOTO, type Vista } from "./ojo";
import "./vox.css";

export function Aproximacion({
  item,
  total,
  seccion,
  abierta,
  texto = "centro",
  pausa = false,
  lado = 0.7,
  vista = "cabina",
  aviones = 0,
}: {
  item: number;
  total: number;
  seccion: number;
  abierta: boolean;
  texto?: "centro" | "izquierda";
  pausa?: boolean;
  lado?: number;
  vista?: Vista;
  aviones?: number;
}) {
  const ojo = useRef(nuevoOjo()).current;
  const raiz = useRef<HTMLDivElement>(null);
  const [medida, setMedida] = useState({ alto: 640, ancho: true, tira: 190 });
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const img = el.querySelector<HTMLElement>(".vx-placa")!;
      const ancho = el.clientWidth > 860;
      setMedida({
        alto: el.clientHeight || 640,
        ancho,
        tira: parseFloat(getComputedStyle(img).scrollMarginTop) || 190,
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const estado = useMemo(
    () => ({
      vista,
      avance: item >= total ? 1 : (item / total) * 0.84,
      item,
      seccion,
      aviones,
      centro: abierta
        ? medida.ancho
          ? 0.3
          : 0.1
        : (medida.tira * (vista === "torre" ? 0.5 : 0.34)) / medida.alto,
      lado: medida.ancho ? (abierta && texto === "centro" ? 0.5 : lado) : 0.5,
    }),
    [item, total, seccion, abierta, texto, medida, lado, vista, aviones],
  );
  return (
    <div
      ref={raiz}
      className={`vx-aproximacion${abierta ? " is-abierta" : ""}`}
      data-texto={texto}
      data-vista={vista}
      aria-hidden="true"
    >
      <Campo estado={estado} ojo={ojo} ligero pausa={pausa} />
      <div className="vx-placa">
        <picture>
          {vista === "cabina" && (
            <source media="(max-width: 860px)" srcSet="/rtari/interior-cabina-movil.webp" />
          )}
          <img src={`/rtari/interior-${vista}.webp`} alt="" decoding="async" />
        </picture>
        {(vista === "cabina" ? PILOTO : []).map(([x, v]) => (
          <b key={x} style={{ "--x": `${x}%` } as CSSProperties}>
            {v}
          </b>
        ))}
      </div>
      <i />
    </div>
  );
}
