import { useEffect, useState } from "react";
import { gameAudio } from "@/lib/game-audio";
import { queueDef, type MpIdentity, type MpMatchInfo } from "@/lib/mp/shared";
import { MotionLayer } from "./motion/MotionLayer";
import { vsScene } from "./motion/scenes";
import { Sky } from "./motion/Sky";
import { Portrait, RankPlate } from "./flow-pieces";
import { plainName, useNarrow } from "./flow-utils";
import { PlayerName, Sparks, play, useTicker } from "./pieces";

const FOUND_MS = 900;
const IMPACT_MS = 340;

function Fighter({ who, side, narrow }: { who: MpIdentity; side: "me" | "opp"; narrow: boolean }) {
  const ghost = plainName(who).toUpperCase();
  return (
    <div className={`mpf-vs-side is-${side}`}>
      <div className="mpf-vs-panel" aria-hidden="true">
        <i className="mpf-vs-tint" />
        <span className="mpf-vs-ghost">
          <b>
            {ghost} · {ghost} · {ghost} ·&nbsp;
          </b>
          <b>
            {ghost} · {ghost} · {ghost} ·&nbsp;
          </b>
        </span>
        <i className="mpf-vs-speed" />
      </div>
      <div className="mpf-vs-fighter">
        <Portrait who={who} size={narrow ? 84 : 156} tone={side === "me" ? "gold" : "rival"} />
        <div className="mpf-vs-id">
          <p className="mpf-vs-role">{side === "me" ? "Tú" : "Rival"}</p>
          <h2>
            <PlayerName who={who} />
          </h2>
          <RankPlate who={who} size={narrow ? 46 : 66} />
        </div>
      </div>
    </div>
  );
}

export function VsScreen({ info, serverNow }: { info: MpMatchInfo; serverNow: () => number }) {
  useTicker(true, 120);
  const narrow = useNarrow();
  const [stage, setStage] = useState<"found" | "vs">("found");
  const def = queueDef(info.queue);
  const left = Math.max(0, info.startsAt - serverNow());
  const count = left <= 3300 ? Math.max(0, Math.ceil(left / 1100)) : null;
  const prep = Math.min(1, Math.max(0, 1 - (left - 3300) / 7000));

  useEffect(() => {
    gameAudio.music("mp_vs");
    const a = window.setTimeout(() => setStage("vs"), FOUND_MS);
    const b = window.setTimeout(() => play("mp_vs_slam"), FOUND_MS + IMPACT_MS);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, []);

  useEffect(() => {
    if (count === null) return;
    play(count === 0 ? "count_go" : "count_tick");
  }, [count]);

  if (!info.opp) return null;
  return (
    <section
      className={`mpf-vs is-${stage}` + (count !== null ? " is-count" : "")}
      aria-live="assertive"
    >
      {stage === "found" && (
        <div className="mpf-vs-found">
          <i className="mpf-vs-found-band" aria-hidden="true" />
          <p className="mpf-label">{info.ranked ? "Ranked" : "Amistoso"} · Partida lista</p>
          <h1>Rival encontrado</h1>
        </div>
      )}
      {stage === "vs" && (
        <>
          <div className="mpf-vs-arena">
            <Fighter who={info.me} side="me" narrow={narrow} />
            <Fighter who={info.opp} side="opp" narrow={narrow} />
            <Sky mood="versus" />
            <MotionLayer scene={vsScene} params={{ narrow, count }} />
            <svg
              className="mpf-vs-seam"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <line className="is-wide is-glow" x1="58" y1="-2" x2="42" y2="102" />
              <line className="is-wide is-core" x1="58" y1="-2" x2="42" y2="102" />
              <line className="is-narrow is-glow" x1="-2" y1="56.4" x2="102" y2="43.6" />
              <line className="is-narrow is-core" x1="-2" y1="56.4" x2="102" y2="43.6" />
            </svg>
            <i className="mpf-vs-flash" aria-hidden="true" />
          </div>
          <div className="mpf-vs-mark">
            {count === null ? (
              <div className="mpf-vs-badge" aria-label="contra">
                <i className="mpf-vs-shock" aria-hidden="true" />
                <i className="mpf-vs-shock is-late" aria-hidden="true" />
                <Sparks count={16} />
                <span aria-hidden="true">
                  <b>V</b>
                  <b>S</b>
                </span>
              </div>
            ) : (
              <div className={"mpf-vs-count" + (count === 0 ? " is-go" : "")} key={count}>
                <i className="mpf-vs-shock" aria-hidden="true" />
                <strong>{count === 0 ? "¡Despegue!" : count}</strong>
              </div>
            )}
          </div>
          <header className="mpf-vs-top">
            <span className="mpf-chip">{info.ranked ? "Ranked" : "Amistoso"}</span>
            <strong>{def?.title ?? "Duelo"}</strong>
            <small>
              {def?.kind === "quiz" ? `${info.total} preguntas` : "Mejor puntuación gana"}
            </small>
          </header>
          <footer className="mpf-vs-foot" aria-hidden={count !== null}>
            <p className="mpf-label">{count === null ? "Preparando cabina" : "Despegue"}</p>
            <span className="mpf-vs-bar">
              <i style={{ transform: `scaleX(${count === null ? prep : 1})` }} />
            </span>
          </footer>
        </>
      )}
    </section>
  );
}
