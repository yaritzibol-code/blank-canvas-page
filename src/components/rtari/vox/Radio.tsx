import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowsLeftRight } from "@phosphor-icons/react";
import { gameAudio } from "@/lib/game-audio";
import type { RtariModo } from "@/modules/rtari/config";

export interface Frecuencia {
  modo: RtariModo;
  nombre: string;
  detalle: string;
  mhz: string;
}

function Digitos({ valor }: { valor: string }) {
  return (
    <span className="vx-digitos" aria-hidden="true">
      {[...valor].map((d, i) =>
        d === "." ? (
          <b key={i} className="is-punto">
            .
          </b>
        ) : (
          <b key={i}>
            <i
              style={{
                transform: `translateY(${-Number(d) * 10}%)`,
                transitionDelay: `${i * 45}ms`,
              }}
            >
              {"0123456789".split("").map((n) => (
                <span key={n}>{n}</span>
              ))}
            </i>
          </b>
        ),
      )}
    </span>
  );
}

export function Radio({
  activa,
  reposo,
  onCambiar,
  children,
}: {
  activa: Frecuencia;
  reposo: Frecuencia;
  onCambiar: (m: RtariModo) => void;
  children: ReactNode;
}) {
  const [cruce, setCruce] = useState(0);
  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      return;
    }
    setCruce((n) => n + 1);
  }, [activa.modo]);

  const cambiar = () => {
    gameAudio.play("squelch_on", { volume: 0.5 });
    gameAudio.play("whoosh", { volume: 0.28 });
    window.setTimeout(() => gameAudio.play("squelch_off", { volume: 0.4 }), 900);
    onCambiar(reposo.modo);
  };

  return (
    <div className="vx-radio">
      <u aria-hidden="true" />
      <u aria-hidden="true" />
      <u aria-hidden="true" />
      <u aria-hidden="true" />
      <div className="vx-lcd is-activa" role="status">
        <span className="vx-lcd-top">
          Activa
          <span className="vx-onda" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <i key={i} style={{ animationDelay: `${(i * 137) % 700}ms` }} />
            ))}
          </span>
        </span>
        <Digitos valor={activa.mhz} />
        <strong key={activa.modo}>{activa.nombre}</strong>
        <small>{activa.detalle}</small>
        {cruce > 0 && <em key={cruce} aria-hidden="true" />}
      </div>
      <button
        type="button"
        className="vx-lcd is-reposo"
        onClick={cambiar}
        aria-label={`Cambiar a ${reposo.nombre}: ${reposo.detalle}`}
      >
        <span className="vx-lcd-top">
          <span className="vx-espera">En espera</span>
          <span className="vx-cambiar">
            <ArrowsLeftRight
              size={16}
              weight="bold"
              style={{ transform: `rotate(${cruce * 180}deg)` }}
            />
            Cambiar
          </span>
        </span>
        <Digitos valor={reposo.mhz} />
        <strong key={reposo.modo}>{reposo.nombre}</strong>
        <small>{reposo.detalle}</small>
        {cruce > 0 && <em key={cruce} aria-hidden="true" />}
      </button>
      <div className="vx-arranque">{children}</div>
    </div>
  );
}
