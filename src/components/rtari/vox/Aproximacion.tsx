import { useEffect, useMemo, useRef, useState } from "react";
import { Campo } from "./Campo";
import { nuevoOjo } from "./ojo";
import "./vox.css";

export function Aproximacion({
  item,
  total,
  seccion,
  abierta,
  pausa,
}: {
  item: number;
  total: number;
  seccion: number;
  abierta: boolean;
  pausa: boolean;
}) {
  const ojo = useRef(nuevoOjo()).current;
  const raiz = useRef<HTMLDivElement>(null);
  const [medida, setMedida] = useState({ alto: 640, ancho: true });
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setMedida({ alto: el.clientHeight || 640, ancho: el.clientWidth > 860 }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const estado = useMemo(
    () => ({
      vista: "cabina" as const,
      avance: item >= total ? 1 : (item / total) * 0.84,
      item,
      seccion,
      aviones: 0,
      centro: abierta ? (medida.ancho ? 0.32 : 0.12) : Math.min(0.3, 62 / medida.alto),
      lado: medida.ancho ? 0.78 : 0.5,
    }),
    [item, total, seccion, abierta, medida],
  );
  return (
    <div ref={raiz} className={`vx-aproximacion${abierta ? " is-abierta" : ""}`} aria-hidden="true">
      <Campo estado={estado} ojo={ojo} ligero pausa={pausa} />
      <i />
    </div>
  );
}
