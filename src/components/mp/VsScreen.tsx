import { useEffect, useState } from "react";
import { queueDef, rankFromRp, type MpIdentity, type MpMatchInfo } from "@/lib/mp/shared";
import { RankEmblem } from "./RankEmblem";
import { MpAvatar, PlayerName, Sparks, Unranked, play, useTicker } from "./pieces";

function Fighter({ who, side }: { who: MpIdentity; side: "me" | "opp" }) {
  const rank = rankFromRp(who.rp);
  return (
    <div className={`mp-vs-fighter is-${side}`}>
      <div className="mp-vs-portrait">
        <i className="mp-vs-ring" aria-hidden="true" />
        <i className="mp-vs-ring is-second" aria-hidden="true" />
        <MpAvatar who={who} size={148} ring />
      </div>
      <p className="mp-eyebrow">{side === "me" ? "TÚ" : "RIVAL"}</p>
      <h2>
        <PlayerName who={who} />
      </h2>
      {who.placed ? (
        <div className="mp-vs-rank" style={{ ["--mp-tier" as string]: rank.tier.glow }}>
          <RankEmblem rank={rank} size={74} />
          <span>
            <strong>{rank.label}</strong>
            <small>
              <b>{rank.rr}</b> RR
            </small>
          </span>
        </div>
      ) : (
        <div className="mp-vs-rank is-unranked">
          <Unranked size={64} />
          <span>
            <strong>Sin rango</strong>
            <small>En posicionamiento</small>
          </span>
        </div>
      )}
    </div>
  );
}

export function VsScreen({ info, serverNow }: { info: MpMatchInfo; serverNow: () => number }) {
  useTicker(true, 120);
  const [stage, setStage] = useState<"found" | "vs">("found");
  const def = queueDef(info.queue);
  const left = Math.max(0, info.startsAt - serverNow());
  const count = left <= 3300 ? Math.max(0, Math.ceil(left / 1100)) : null;

  useEffect(() => {
    play("radar_ping", 0.9);
    const a = window.setTimeout(() => {
      setStage("vs");
      play("whoosh", 0.9);
    }, 900);
    const b = window.setTimeout(() => play("collision", 0.7, 0.8), 1750);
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
    <section className={`mp-vs is-${stage}`} aria-live="assertive">
      <div className="mp-vs-half is-me" aria-hidden="true" />
      <div className="mp-vs-half is-opp" aria-hidden="true" />
      <div className="mp-vs-streaks" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <i key={i} style={{ ["--i" as string]: i }} />
        ))}
      </div>
      {stage === "found" && (
        <div className="mp-vs-found">
          <p className="mp-eyebrow">TRÁFICO EN FRECUENCIA</p>
          <h1>Rival encontrado</h1>
        </div>
      )}
      {stage === "vs" && (
        <>
          <header className="mp-vs-top">
            <span className="mp-tag">{info.ranked ? "RANKED" : "AMISTOSO"}</span>
            <strong>{def?.title ?? "Duelo"}</strong>
            <small>
              {def?.kind === "quiz" ? `${info.total} preguntas` : "Mejor puntuación gana"}
            </small>
          </header>
          <div className="mp-vs-stage">
            <Fighter who={info.me} side="me" />
            <div className="mp-vs-badge" aria-label="contra">
              <Sparks count={18} />
              <i className="mp-vs-shock" aria-hidden="true" />
              <i className="mp-vs-shock is-second" aria-hidden="true" />
              <span>
                <b>V</b>
                <b>S</b>
              </span>
            </div>
            <Fighter who={info.opp} side="opp" />
          </div>
          <footer className="mp-vs-foot">
            {count === null ? (
              <>
                <p className="mp-eyebrow">PREPARANDO CABINA</p>
                <span className="mp-vs-bar">
                  <i
                    style={{
                      width: `${Math.min(100, Math.max(0, 100 - ((left - 3300) / 7000) * 100))}%`,
                    }}
                  />
                </span>
              </>
            ) : (
              <div className="mp-vs-count" key={count}>
                {count === 0 ? "¡Despegue!" : count}
              </div>
            )}
          </footer>
        </>
      )}
    </section>
  );
}
