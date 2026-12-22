import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Crown, Fire } from "@phosphor-icons/react";
import { mpLeaderboard } from "@/lib/mp/mp.functions";
import {
  MP_TIERS,
  rankFromRp,
  winRate,
  type MpLeaderboard as Data,
  type MpLeaderRow,
} from "@/lib/mp/shared";
import { RankEmblem } from "./RankEmblem";
import { MotionLayer } from "./motion/MotionLayer";
import { auraScene } from "./motion/scenes";
import { MpAvatar, PlayerName } from "./pieces";
import "./mp.css";
import "./mp-play.css";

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

function Podium({ r, i }: { r: MpLeaderRow; i: number }) {
  const rank = rankFromRp(r.rp);
  return (
    <li
      className={"mpp-pod" + (r.esYo ? " is-me" : "")}
      data-place={r.position}
      style={{ ["--mp-tier" as string]: rank.tier.glow, ["--i" as string]: i }}
    >
      <i className="mpp-pod-glow" aria-hidden="true" />
      {r.position === 1 && (
        <MotionLayer
          scene={auraScene}
          params={{ color: "#e3c98a", x: 0.5, y: 0.36, r: 62, level: 6 }}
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

function Row({ r, i }: { r: MpLeaderRow; i: number }) {
  const rank = rankFromRp(r.rp);
  return (
    <li
      className={"mpp-lb-row" + (r.esYo ? " is-me" : "")}
      data-top={r.position <= 3 ? r.position : undefined}
      style={{ ["--i" as string]: i, ["--mp-tier" as string]: rank.tier.glow }}
    >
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

export function MpLeaderboard({ compact = false }: { compact?: boolean }) {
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

  const top = data ? (compact ? data.top.slice(0, 5) : data.top) : [];
  const podium = compact ? [] : top.slice(0, 3);
  const rest = compact ? top : top.slice(3);
  const rubi = MP_TIERS[MP_TIERS.length - 1]!;
  const mine =
    !compact && data ? (data.yo.find((r) => r.esYo) ?? data.top.find((r) => r.esYo) ?? null) : null;
  const mineRank = mine ? rankFromRp(mine.rp) : null;

  return (
    <section
      className={"mp-root mpp-lb" + (compact ? " is-compact" : "")}
      id="multijugador"
      style={{ ["--mp-tier" as string]: rubi.glow }}
    >
      <header className="mpp-lb-head">
        <span className="mpp-lb-crest">
          <RankEmblem rp={1500} size={compact ? 58 : 92} />
        </span>
        <div className="mpp-lb-title">
          <p className="mpp-eyebrow">
            CLASIFICACIÓN · MULTIJUGADOR
            {data ? ` · TEMPORADA ${data.season.label.toUpperCase()}` : ""}
          </p>
          <h2>{compact ? "Top de la arena" : "Los mejores de la arena"}</h2>
          {!compact && (
            <p>
              Ranked 1 contra 1. Cada victoria suma RR; cada rango pide 100 RR por división, de
              Hierro a Rubí.
              {data
                ? ` ${data.total} ${data.total === 1 ? "piloto clasificado" : "pilotos clasificados"} esta temporada, que cierra en ${Math.max(0, Math.ceil((data.season.endsAt - Date.now()) / 86400000))} días.`
                : ""}
            </p>
          )}
        </div>
        {compact ? (
          <Link to="/dashboard/comunidad" hash="multijugador" className="mpp-lb-more">
            Ver ranking completo <ArrowRight size={14} weight="bold" />
          </Link>
        ) : (
          <Link to="/dashboard/multijugador" className="mpp-btn is-gold mpp-lb-play">
            Jugar ranked
            <ArrowRight size={16} weight="bold" />
          </Link>
        )}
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
          {Array.from({ length: compact ? 3 : 6 }, (_, i) => (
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
            <Podium key={r.userId} r={r} i={i} />
          ))}
        </ol>
      )}
      {!compact && rest.length > 0 && (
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
            <Row key={r.userId} r={r} i={i} />
          ))}
        </ol>
      )}
      {data && !compact && data.yo.length > 0 && (
        <>
          <p className="mpp-eyebrow mpp-lb-zone">TU ZONA</p>
          <ol className="mpp-lb-rows">
            {data.yo.map((r, i) => (
              <Row key={r.userId} r={r} i={i} />
            ))}
          </ol>
        </>
      )}
      {data?.esAdmin && !compact && (
        <p className="mpp-lb-empty">
          Las cuentas de administración ven la tabla pero no aparecen en ella.
        </p>
      )}
    </section>
  );
}
