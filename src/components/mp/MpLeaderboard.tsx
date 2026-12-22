import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Crown, Fire } from "@phosphor-icons/react";
import { cardUrl } from "@/lib/mp/cards";
import { mpLeaderboard } from "@/lib/mp/mp.functions";
import {
  MP_TIERS,
  rankFromRp,
  winRate,
  type MpLeaderboard as Data,
  type MpLeaderRow,
} from "@/lib/mp/shared";
import { RankEmblem } from "./RankEmblem";
import { MpAvatar, PlayerName } from "./pieces";
import "./mp.css";
import "@/components/flightdeck/flightdeck.css";
import "@/components/compass/compass-game.css";
import "./mp-lobby.css";
import "./mp-modules.css";

function Tags({ r }: { r: MpLeaderRow }) {
  if (!r.esYo && r.streak < 3) return null;
  return (
    <span className="mpp-lb-tags">
      {r.esYo && <em className="is-me">TÚ</em>}
      {r.streak >= 3 && (
        <em className="is-streak">
          <Fire size={11} weight="fill" />
          {r.streak} seguidas
        </em>
      )}
    </span>
  );
}

interface Props {
  r: MpLeaderRow;
  i: number;
  onPilot?: (pilotId: string) => void;
}

function Podium({ r, i, onPilot }: Props) {
  const rank = rankFromRp(r.rp);
  return (
    <li
      className={"fd-panel mpp-pod" + (r.esYo ? " is-me" : "")}
      data-place={r.position}
      style={{ ["--mp-tier" as string]: rank.tier.glow, ["--i" as string]: i }}
    >
      <img className="mpp-pod-art" src={cardUrl(r.card)} alt="" loading="lazy" />
      {onPilot && (
        <button
          type="button"
          className="mpk-hit"
          aria-label={`Ver perfil de ${r.display}`}
          onClick={() => onPilot(r.userId)}
        />
      )}
      <span className="mpp-pod-pos">
        {r.position === 1 && <Crown size={18} weight="fill" />}
        <b>{r.position}</b>
      </span>
      <span className="mpp-pod-avatar">
        <MpAvatar who={r} size={r.position === 1 ? 86 : 68} ring />
      </span>
      <strong className="mpp-pod-name">
        <PlayerName who={r} />
      </strong>
      <Tags r={r} />
      <span className="mpp-pod-rank">
        <RankEmblem rank={rank} size={r.position === 1 ? 46 : 38} animated />
        <span>{rank.label}</span>
      </span>
      <span className="mpp-pod-stats">
        <span>
          <b>{rank.rr}</b>
          <small>RR</small>
        </span>
        <span>
          <b>{r.wins}</b>
          <small>victorias · {winRate(r.wins, r.games)}%</small>
        </span>
      </span>
    </li>
  );
}

function Row({ r, i, onPilot }: Props) {
  const rank = rankFromRp(r.rp);
  return (
    <li
      className={"mpp-lb-row" + (r.esYo ? " is-me" : "")}
      data-top={r.position <= 3 ? r.position : undefined}
      style={{ ["--i" as string]: i, ["--mp-tier" as string]: rank.tier.glow }}
    >
      {onPilot && (
        <button
          type="button"
          className="mpk-hit"
          aria-label={`Ver perfil de ${r.display}`}
          onClick={() => onPilot(r.userId)}
        />
      )}
      <span className="mpp-lb-pos">{r.position}</span>
      <span className="mpp-lb-player">
        <MpAvatar who={r} size={38} ring={r.position <= 3 || r.esYo} />
        <span className="mpp-lb-name">
          <strong>
            <PlayerName who={r} />
          </strong>
          <Tags r={r} />
        </span>
      </span>
      <span className="mpp-lb-rank">
        <RankEmblem rank={rank} size={34} animated={r.position <= 3} />
        <span>{rank.label}</span>
      </span>
      <span className="mpp-lb-rr">
        <b>{rank.rr}</b>
        <small>RR</small>
      </span>
      <span className="mpp-lb-wins">
        <b>{r.wins}</b>
        <small>victorias · {winRate(r.wins, r.games)}%</small>
      </span>
    </li>
  );
}

export function MpLeaderboard({ onPilot }: { onPilot?: (pilotId: string) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    mpLeaderboard()
      .then((d) => alive && setData(d))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  const top = data?.top ?? [];
  const podium = top.slice(0, 3);
  const rest = top.slice(3);
  const rubi = MP_TIERS[MP_TIERS.length - 1]!;
  const mine = data ? (data.yo.find((r) => r.esYo) ?? data.top.find((r) => r.esYo) ?? null) : null;
  const mineRank = mine ? rankFromRp(mine.rp) : null;

  return (
    <section
      className={"mp-root fd-panel mpp-lb" + (onPilot ? " is-module" : "")}
      id="multijugador"
      style={{ ["--mp-tier" as string]: rubi.glow }}
    >
      <header className="mpp-lb-head">
        <div className="mpp-lb-title">
          <p className="fd-eyebrow">
            CLASIFICACIÓN · MULTIJUGADOR
            {data ? ` · TEMPORADA ${data.season.label.toUpperCase()}` : ""}
          </p>
          <h2>Los mejores en duelo</h2>
          <p>
            Ranked 1 contra 1. Cada victoria suma RR; cada rango pide 100 RR por división, de Hierro
            a Rubí.
            {data
              ? ` ${data.total} ${data.total === 1 ? "piloto clasificado" : "pilotos clasificados"} esta temporada, que cierra en ${Math.max(0, Math.ceil((data.season.endsAt - Date.now()) / 86400000))} días.`
              : ""}
          </p>
        </div>
        <Link to="/dashboard/multijugador" className="cx-btn is-gold mpp-lb-play">
          Jugar ranked
        </Link>
      </header>

      {mine && mineRank && (
        <div
          className="mpp-lb-pin"
          aria-hidden="true"
          style={{ ["--mp-tier" as string]: mineRank.tier.glow }}
        >
          <span className="mpp-lb-pin-pos">
            <small>TU PUESTO</small>
            <b>#{mine.position}</b>
          </span>
          <MpAvatar who={mine} size={34} ring />
          <strong>
            <PlayerName who={mine} />
          </strong>
          <span className="mpp-lb-pin-rank">
            <RankEmblem rank={mineRank} size={30} animated={false} />
            {mineRank.label}
          </span>
          <span className="mpp-lb-pin-rr">
            <b>{mineRank.rr}</b> RR
          </span>
        </div>
      )}
      {data === null && !failed && (
        <ol className="mpp-lb-rows" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="mpp-lb-row is-skeleton" style={{ ["--i" as string]: i }} />
          ))}
        </ol>
      )}
      {failed && (
        <p className="mpp-lb-empty">
          No pudimos cargar la clasificación. Vuelve a intentarlo en un momento.
        </p>
      )}
      {data && top.length === 0 && (
        <p className="mpp-lb-empty">
          Todavía nadie ha cerrado una partida ranked. Gana la primera y tu nombre abre esta tabla.
        </p>
      )}
      {podium.length > 0 && (
        <ol className="mpp-podium">
          {podium.map((r, i) => (
            <Podium key={r.userId} r={r} i={i} onPilot={onPilot} />
          ))}
        </ol>
      )}
      {rest.length > 0 && (
        <div className="mpp-lb-cols" aria-hidden="true">
          <span>Puesto</span>
          <span>Piloto</span>
          <span>Rango</span>
          <span>RR</span>
          <span>Victorias</span>
        </div>
      )}
      {rest.length > 0 && (
        <ol className="mpp-lb-rows">
          {rest.map((r, i) => (
            <Row key={r.userId} r={r} i={i} onPilot={onPilot} />
          ))}
        </ol>
      )}
      {data && data.yo.length > 0 && (
        <>
          <p className="fd-eyebrow mpp-lb-zone">TU ZONA</p>
          <ol className="mpp-lb-rows">
            {data.yo.map((r, i) => (
              <Row key={r.userId} r={r} i={i} onPilot={onPilot} />
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
