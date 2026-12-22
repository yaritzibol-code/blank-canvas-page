import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Crosshair, X } from "@phosphor-icons/react";
import { mpPilot, mpPin } from "@/lib/mp/mp.functions";
import { rankFromRp, winRate, type MpHome, type MpPilot } from "@/lib/mp/shared";
import { RankEmblem } from "../RankEmblem";
import { MpAvatar, PlayerName, play } from "../pieces";
import { CardArt } from "./CallingCard";
import { OUTCOME, ago, signed } from "./format";

export type PilotRef = { matchId: string } | { pilotId: string };

export function PilotMatches({ list }: { list: MpPilot["matches"] }) {
  if (list.length === 0) return <p className="mpk-muted">Todavía no hay partidas.</p>;
  return (
    <ul className="mpk-feed">
      {list.map((m) => (
        <li key={m.id} data-outcome={m.outcome}>
          <span>
            <strong>
              {OUTCOME[m.outcome]} {m.mine}–{m.theirs}
            </strong>
            <small>
              {m.title} · {ago(m.at)}
            </small>
          </span>
          <b>{m.dRr === 0 ? "—" : signed(m.dRr)}</b>
        </li>
      ))}
    </ul>
  );
}

function Versus({ label, mine, theirs }: { label: string; mine: number; theirs: number }) {
  const max = Math.max(1, mine, theirs);
  return (
    <li>
      <b className={mine >= theirs ? "is-up" : ""}>{mine.toLocaleString("es-MX")}</b>
      <span>
        <small>{label}</small>
        <span className="mpk-duo" aria-hidden="true">
          <i style={{ width: `${(mine / max) * 50}%` }} />
          <em style={{ width: `${(theirs / max) * 50}%` }} />
        </span>
      </span>
      <b className={theirs > mine ? "is-up" : ""}>{theirs.toLocaleString("es-MX")}</b>
    </li>
  );
}

export function PilotSheet({
  target,
  home,
  fp,
  onClose,
  onPinned,
}: {
  target: PilotRef;
  home: MpHome;
  fp: number;
  onClose: () => void;
  onPinned: () => void;
}) {
  const [data, setData] = useState<MpPilot | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const matchId = "matchId" in target ? target.matchId : undefined;
  const pilotId = "pilotId" in target ? target.pilotId : undefined;

  useEffect(() => {
    let alive = true;
    setData(null);
    setFailed(false);
    mpPilot({ data: { matchId, pilotId } })
      .then((p) => alive && setData(p))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [matchId, pilotId]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [onClose]);

  const pin = async () => {
    if (!data?.id || busy) return;
    setBusy(true);
    const next = !data.pinned;
    try {
      await mpPin({ data: { pilotId: next ? data.id : null } });
      setData({ ...data, pinned: next });
      play(next ? "ui_confirm" : "ui_back");
      onPinned();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const rank = rankFromRp(data?.who.rp ?? 0);
  return createPortal(
    <div
      className="mp-root mpk-sheet"
      role="dialog"
      aria-modal="true"
      aria-label="Perfil del piloto"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <section className="fd-panel mpk-sheet-box">
        <button type="button" className="mpk-close" aria-label="Cerrar" onClick={onClose}>
          <X size={18} weight="bold" />
        </button>
        {!data ? (
          <p className="mpk-loading">
            {failed ? "No pudimos cargar este perfil." : "Cargando perfil…"}
          </p>
        ) : (
          <>
            <CardArt id={data.who.card} className="mpk-sheet-art">
              <span className="mpk-sheet-id">
                <MpAvatar who={data.who} size={58} ring />
                <strong>
                  <PlayerName who={data.who} />
                </strong>
                <span className="mpk-rank">
                  <RankEmblem rank={rank} size={40} animated={false} />
                  {data.who.placed ? `${rank.label} · ${rank.rr} RR` : "En posicionamiento"}
                </span>
              </span>
            </CardArt>
            <div className="mpk-sheet-body">
              <p className="fd-eyebrow">
                {data.position ? `PUESTO #${data.position}` : "SIN PUESTO"} · PICO{" "}
                {rankFromRp(data.peakRp).label.toUpperCase()}
              </p>
              <dl className="mpk-stats">
                <div>
                  <dt>FlightPoints</dt>
                  <dd>{data.fp.toLocaleString("es-MX")}</dd>
                </div>
                <div>
                  <dt>Partidas</dt>
                  <dd>{data.games}</dd>
                </div>
                <div>
                  <dt>Logros</dt>
                  <dd>{data.logros}</dd>
                </div>
                <div>
                  <dt>Racha de estudio</dt>
                  <dd>{data.days} d</dd>
                </div>
              </dl>
              {!data.me && (
                <>
                  <div className="mpk-versus-head">
                    <span>Tú</span>
                    <strong>
                      {data.vs.wins}–{data.vs.losses}
                      <small>entre ustedes</small>
                    </strong>
                    <span>{data.who.anonimo ? "Rival" : data.who.display.split(" ")[0]}</span>
                  </div>
                  <ul className="mpk-versus">
                    <Versus label="Puntos de rango" mine={home.rp} theirs={data.who.rp} />
                    <Versus
                      label="% de victorias"
                      mine={winRate(home.wins, home.games)}
                      theirs={winRate(data.wins, data.games)}
                    />
                    <Versus label="FlightPoints" mine={fp} theirs={data.fp} />
                  </ul>
                  {data.id && (
                    <button
                      type="button"
                      className={"cx-btn mpk-pin" + (data.pinned ? "" : " is-gold")}
                      disabled={busy}
                      onClick={() => void pin()}
                    >
                      <Crosshair size={16} weight="bold" />
                      {data.pinned ? "Dejar de seguir" : "Fijar como objetivo"}
                    </button>
                  )}
                </>
              )}
              <p className="fd-eyebrow">ÚLTIMAS PARTIDAS</p>
              <PilotMatches list={data.matches.slice(0, 6)} />
            </div>
          </>
        )}
      </section>
    </div>,
    document.body,
  );
}
