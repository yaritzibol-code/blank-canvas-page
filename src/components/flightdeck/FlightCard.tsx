import { useEffect, useRef } from "react";
import { X } from "@phosphor-icons/react";
import { ASSETS, DESTINATIONS } from "./destinations";
import { faseVuelo, nivelVuelo, type VueloVivo } from "./vuelos";

const AEROLINEAS: Record<string, string> = {
  AMX: "Aeroméxico",
  SLI: "Aeroméxico Connect",
  VOI: "Volaris",
  VIV: "Viva Aerobus",
  AAL: "American Airlines",
  UAL: "United",
  DAL: "Delta",
  SWA: "Southwest",
  ASA: "Alaska Airlines",
  JBU: "JetBlue",
  NKS: "Spirit",
  ACA: "Air Canada",
  WJA: "WestJet",
  AVA: "Avianca",
  LAN: "LATAM",
  LPE: "LATAM Perú",
  TAM: "LATAM Brasil",
  GLO: "GOL",
  AZU: "Azul",
  CMP: "Copa Airlines",
  ARG: "Aerolíneas Argentinas",
  IBE: "Iberia",
  BAW: "British Airways",
  AFR: "Air France",
  KLM: "KLM",
  DLH: "Lufthansa",
  UAE: "Emirates",
  FDX: "FedEx",
  UPS: "UPS",
};

const FASE = {
  ascenso: { texto: "Ascenso", flecha: "↑" },
  descenso: { texto: "Descenso", flecha: "↓" },
  crucero: { texto: "Crucero", flecha: "→" },
} as const;

function horaLocal(ms: number) {
  return new Date(ms).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
}

/** Datos del avión que el alumno tocó en el globo, con el lenguaje del Director. */
export function FlightCard({
  vuelo,
  onClose,
  onSelectDestino,
}: {
  vuelo: VueloVivo;
  onClose: () => void;
  onSelectDestino: (index: number) => void;
}) {
  const cerrar = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cerrar.current?.focus({ preventScroll: true });
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onClose]);

  const fase = faseVuelo(vuelo);
  const aerolinea = vuelo.aerolinea ? (AEROLINEAS[vuelo.aerolinea] ?? vuelo.aerolinea) : "";
  const vertical = Math.abs(vuelo.vertical ?? 0);
  const destinoIndex = DESTINATIONS.findIndex((d) => d.code === vuelo.destino);
  const origenIndex = DESTINATIONS.findIndex((d) => d.code === vuelo.origen);
  const enlace = destinoIndex >= 0 ? destinoIndex : origenIndex;
  const aeronave = [vuelo.tipo, vuelo.matricula].filter(Boolean).join(" · ");

  return (
    <section className={`fd-flightcard fd-panel is-${fase}`} aria-label={`Vuelo ${vuelo.vuelo}`}>
      <header className="fd-flightcard-head">
        <div>
          <p className="fd-eyebrow">
            <span className="fd-flightcard-live" aria-hidden="true" />
            EN VUELO{aerolinea ? ` · ${aerolinea.toUpperCase()}` : ""}
          </p>
          <h3>{vuelo.vuelo}</h3>
          {aeronave && <small>{aeronave}</small>}
        </div>
        <button
          ref={cerrar}
          type="button"
          className="fd-flightcard-close"
          onClick={onClose}
          aria-label="Cerrar datos del vuelo"
        >
          <X size={14} weight="bold" />
        </button>
      </header>

      <div className="fd-flightcard-route">
        <strong>{vuelo.origen || "—"}</strong>
        <span className="fd-flightcard-path" aria-hidden="true">
          <img src={`${ASSETS}avion-dorado.webp`} alt="" width={30} height={30} />
        </span>
        <strong>{vuelo.destino || "—"}</strong>
        <small>
          {vuelo.eta ? `Llega a las ${horaLocal(vuelo.eta)}` : `Rumbo ${Math.round(vuelo.rumbo)}°`}
        </small>
      </div>

      <div className="fd-flight-stats fd-flightcard-stats">
        <div>
          <small>NIVEL</small>
          <strong>
            <span className="fd-stat-diamond">◆</span>
            {nivelVuelo(vuelo.altitud)}
          </strong>
        </div>
        <div>
          <small>VELOCIDAD</small>
          <strong>
            <span className="fd-stat-diamond">◆</span>
            {vuelo.velocidad}
            <span> kt</span>
          </strong>
        </div>
        <div>
          <small>{FASE[fase].texto.toUpperCase()}</small>
          <strong>
            <span className="fd-stat-diamond">◆</span>
            {fase === "crucero" ? "Estable" : `${FASE[fase].flecha} ${vertical.toLocaleString("es-MX")}`}
            {fase !== "crucero" && <span> ft/min</span>}
          </strong>
        </div>
      </div>

      {enlace >= 0 && (
        <button type="button" className="fd-flightcard-go" onClick={() => onSelectDestino(enlace)}>
          {destinoIndex >= 0 ? "Aterriza en" : "Despegó de"} {DESTINATIONS[enlace].code}
          <span>Abrir {DESTINATIONS[enlace].name}</span>
        </button>
      )}
    </section>
  );
}
