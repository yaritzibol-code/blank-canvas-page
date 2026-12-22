import { useState } from "react";
import { MP_POWERS, MP_POWER_LADDER, type MpPowerId } from "@/lib/mp/shared";
import { POWER_ICON, play } from "../pieces";

const KIND = {
  visual: "Estorbo visual",
  timer: "Presión de tiempo",
  shield: "Defensa",
  strike: "Golpe directo",
  down: "Definitivo",
} as const;

export function Powers() {
  const [sel, setSel] = useState<MpPowerId>("niebla");
  const p = MP_POWERS[sel];
  const Big = POWER_ICON[sel];
  return (
    <div className="mpk-split">
      <aside className="mpk-side">
        <p className="fd-eyebrow">DUELOS DE CUESTIONARIO</p>
        <h1>Powerups</h1>
        <p className="mpk-lead">
          Encadena aciertos seguidos y los ganas en orden. Guardas hasta 3 y los lanzas con Q, W y
          E. Si fallas, la racha vuelve a cero, pero lo que ya ganaste se queda.
        </p>
        <div className="fd-panel mpk-power" key={sel} style={{ ["--c" as string]: p.color }}>
          <span className="mpk-power-icon">
            <Big size={54} weight="duotone" />
          </span>
          <p className="fd-eyebrow">
            RACHA DE {p.streak} · {KIND[p.type].toUpperCase()}
          </p>
          <h2>{p.label}</h2>
          <p>{p.detail}</p>
          <small>En cabina suena: «{p.call}»</small>
        </div>
      </aside>
      <section className="mpk-main">
        <ol className="mpk-powers">
          {MP_POWER_LADDER.map((id) => {
            const x = MP_POWERS[id];
            const Glyph = POWER_ICON[id];
            return (
              <li key={id}>
                <button
                  type="button"
                  className="fd-panel"
                  aria-pressed={sel === id}
                  style={{ ["--c" as string]: x.color }}
                  onClick={() => {
                    setSel(id);
                    play("ui_select");
                  }}
                >
                  <b>{x.streak}</b>
                  <Glyph size={34} weight="duotone" />
                  <strong>{x.label}</strong>
                  <small>{x.detail}</small>
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
