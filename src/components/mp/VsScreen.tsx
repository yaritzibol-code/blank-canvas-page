import { useEffect, useState } from "react";
import { gameAudio } from "@/lib/game-audio";
import { queueDef, type MpMatchInfo } from "@/lib/mp/shared";
import { Console, PilotCard, Scenery } from "./Console";
import { MotionLayer } from "./motion/MotionLayer";
import { vsScene } from "./motion/scenes";
import { play, useTicker } from "./pieces";

export function VsScreen({
  info,
  serverNow,
  onQuit,
}: {
  info: MpMatchInfo;
  serverNow: () => number;
  onQuit: () => void;
}) {
  useTicker(true, 120);
  const def = queueDef(info.queue);
  const left = Math.max(0, info.startsAt - serverNow());
  const count = left <= 3300 ? Math.max(0, Math.ceil(left / 1100)) : null;

  useEffect(() => {
    gameAudio.music("mp_vs");
    const b = window.setTimeout(() => play("mp_vs_slam"), 420);
    return () => window.clearTimeout(b);
  }, []);

  useEffect(() => {
    if (count === null) return;
    play(count === 0 ? "count_go" : "count_tick");
  }, [count]);

  if (!info.opp) return null;
  return (
    <div className="mpc-wrap">
      <Scenery photo="aeropuerto-JFK.webp" />
      <Console
        className="mpc-vs"
        title={def?.title ?? "Duelo"}
        badge={count === null ? `Despegue en ${Math.ceil(left / 1000)}` : "Prepárate"}
        right={<span className="ax-mode-chip">{info.ranked ? "Ranked" : "Amistoso"}</span>}
        onQuit={onQuit}
        hint={
          def?.kind === "quiz"
            ? `${info.total} preguntas · A B C D contestan · Q W E lanzan powerups`
            : "Mismo ejercicio para los dos · gana la mejor puntuación"
        }
      >
        <div className="mpc-vs-grid" aria-live="assertive">
          <PilotCard who={info.me} side="me" photo="foto-piloto-cabina.webp" big />
          <div className="mpc-vs-mid">
            <p className="cx-count-label">{count === null ? "Rival encontrado" : "Despegue"}</p>
            <div className={"cx-count" + (count === null ? " is-vs" : "")}>
              <span key={count ?? "vs"}>
                {count === null ? "vs" : count === 0 ? "¡Ya!" : count}
              </span>
            </div>
            <p className="cx-count-label is-quiet">
              {def?.kind === "quiz" ? `${info.total} preguntas` : "Ejercicio AON"}
            </p>
          </div>
          <PilotCard who={info.opp} side="opp" photo="foto-avion-pista.webp" big />
          <MotionLayer scene={vsScene} params={{ count }} />
        </div>
      </Console>
    </div>
  );
}
