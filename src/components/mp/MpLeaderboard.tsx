import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Fire } from "@phosphor-icons/react";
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

function Row({ r, i }: { r: MpLeaderRow; i: number }) {
  const rank = rankFromRp(r.rp);
  return (
    <li
      className={"mp-lb-row" + (r.esYo ? " is-me" : "")}
      data-top={r.position <= 3 ? r.position : undefined}
      style={{ ["--i" as string]: i, ["--mp-tier" as string]: rank.tier.glow }}
    >
      <span className="mp-lb-pos">
        <small>#</small>
        {r.position}
      </span>
      <span className="mp-lb-player">
        <MpAvatar who={r} size={r.position === 1 ? 54 : 42} ring={r.position <= 3} />
        <span className="mp-lb-name">
          <strong>
            <PlayerName who={r} />
          </strong>
          {r.esYo && <em>TÚ</em>}
          {r.streak >= 3 && (
            <em className="is-streak">
              <Fire size={11} weight="fill" />
              {r.streak} seguidas
            </em>
          )}
        </span>
      </span>
      <span className="mp-lb-rank">
        <RankEmblem rank={rank} size={r.position === 1 ? 52 : 40} animated={r.position <= 3} />
        <span>{rank.label}</span>
      </span>
      <span className="mp-lb-rr">
        {rank.rr}
        <small>RR</small>
      </span>
      <span className="mp-lb-wins">
        {r.wins}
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
  const rubi = MP_TIERS[MP_TIERS.length - 1]!;

  return (
    <section
      className={"mp-root mp-lb" + (compact ? " is-compact" : "")}
      id="multijugador"
      style={{ ["--mp-tier" as string]: rubi.glow }}
    >
      <header className="mp-lb-head">
        <span className="mp-lb-crest">
          <RankEmblem rp={1500} size={compact ? 64 : 96} />
        </span>
        <div>
          <p className="mp-eyebrow">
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
          <Link to="/dashboard/comunidad" hash="multijugador" className="mp-lb-more">
            Ver ranking completo <ArrowRight size={14} weight="bold" />
          </Link>
        ) : (
          <Link to="/dashboard/multijugador" className="mp-cta is-small">
            <span>
              <strong>Jugar ranked</strong>
            </span>
            <ArrowRight size={18} weight="bold" />
          </Link>
        )}
      </header>

      {!compact && (
        <div className="mp-lb-cols" aria-hidden="true">
          <span>Puesto</span>
          <span>Piloto</span>
          <span>Rango</span>
          <span>RR</span>
          <span>Victorias</span>
        </div>
      )}

      {data === null && !failed && (
        <ol className="mp-lb-rows" aria-busy="true">
          {Array.from({ length: compact ? 3 : 6 }, (_, i) => (
            <li key={i} className="mp-lb-row is-skeleton" style={{ ["--i" as string]: i }} />
          ))}
        </ol>
      )}
      {failed && (
        <p className="mp-lb-empty">
          No pudimos cargar la clasificación. Vuelve a intentarlo en un momento.
        </p>
      )}
      {data && top.length === 0 && (
        <p className="mp-lb-empty">
          Todavía nadie ha cerrado una partida ranked. Gana la primera y tu nombre abre esta tabla.
        </p>
      )}
      {data && top.length > 0 && (
        <ol className="mp-lb-rows">
          {top.map((r, i) => (
            <Row key={r.userId} r={r} i={i} />
          ))}
        </ol>
      )}
      {data && !compact && data.yo.length > 0 && (
        <>
          <p className="mp-eyebrow mp-lb-zone">TU ZONA</p>
          <ol className="mp-lb-rows">
            {data.yo.map((r, i) => (
              <Row key={r.userId} r={r} i={i} />
            ))}
          </ol>
        </>
      )}
      {data?.esAdmin && !compact && (
        <p className="mp-lb-empty">
          Las cuentas de administración ven la tabla pero no aparecen en ella.
        </p>
      )}
    </section>
  );
}
