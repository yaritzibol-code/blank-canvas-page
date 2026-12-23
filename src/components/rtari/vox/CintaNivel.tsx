import { ICAO_NIVEL_OPERACIONAL } from "@/modules/rtari/icao";
import "./vox.css";

export function CintaNivel({ nivel }: { nivel: number | null }) {
  return (
    <ol className="vx-cinta" aria-hidden="true">
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <li
          key={n}
          className={`${n === ICAO_NIVEL_OPERACIONAL ? "is-meta " : ""}${nivel && n <= nivel ? "is-lleno " : ""}${n === nivel ? "is-hoy" : ""}`}
          style={{ transitionDelay: `${n * 90}ms` }}
        >
          <b>{n}</b>
          {n === ICAO_NIVEL_OPERACIONAL && <span>Operacional</span>}
        </li>
      ))}
    </ol>
  );
}
