import type { CSSProperties, ReactNode } from "react";
import "@/components/compass/compass-game.css";
import "@/components/aon/aon.css";
import { AON_STAGE_ART } from "@/components/aon/art";
import { SoundControl } from "@/components/aon/SoundControl";
import { cardUrl } from "@/lib/mp/cards";
import { rankFromRp, type MpIdentity } from "@/lib/mp/shared";
import { RankEmblem } from "./RankEmblem";
import { MpAvatar, PlayerName, Unranked } from "./pieces";
import "./mp-console.css";

export function Corners() {
  return (
    <div className="cx-corners" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}

export function Brackets() {
  return (
    <>
      <i className="ax-bracket is-tl" aria-hidden="true" />
      <i className="ax-bracket is-tr" aria-hidden="true" />
      <i className="ax-bracket is-bl" aria-hidden="true" />
      <i className="ax-bracket is-br" aria-hidden="true" />
    </>
  );
}

export function Console({
  title,
  badge,
  right,
  onQuit,
  quitLabel = "Salir",
  hud,
  tag,
  hint,
  className = "",
  bare = false,
  children,
}: {
  title: ReactNode;
  badge?: ReactNode;
  right?: ReactNode;
  onQuit?: () => void;
  quitLabel?: string;
  hud?: ReactNode;
  tag?: ReactNode;
  hint?: ReactNode;
  className?: string;
  bare?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={`cx-stage ax-stage mpc-stage ${className}`}
      data-art=""
      style={{ "--cx-art": `url("${AON_STAGE_ART}")` } as CSSProperties}
    >
      <Corners />
      <header className="ax-topbar">
        <div className="ax-topbar-left">
          {onQuit && (
            <button type="button" className="ax-exit" onClick={onQuit}>
              ← {quitLabel}
            </button>
          )}
          <span className="ax-title">
            <span className="mpc-title-pre">Multijugador · </span>
            <strong>{title}</strong>
            <i className="ax-live" aria-hidden="true" />
          </span>
        </div>
        {badge ? <span className="ax-badge">{badge}</span> : <span />}
        <div className="ax-topbar-right mpc-right">
          {right}
          <SoundControl />
        </div>
      </header>
      {hud}
      {bare ? (
        children
      ) : (
        <div className="ax-screen mpc-screen">
          <Brackets />
          {tag && <span className="ax-tag">{tag}</span>}
          {children}
        </div>
      )}
      {hint && <p className="cx-hint">{hint}</p>}
    </section>
  );
}

export function RankTag({ who, size = 34 }: { who: MpIdentity; size?: number }) {
  const rank = rankFromRp(who.rp);
  return (
    <span className="mpc-rank">
      {who.placed ? (
        <RankEmblem rank={rank} size={size} animated={false} />
      ) : (
        <Unranked size={Math.round(size * 0.8)} />
      )}
      <span>
        <strong>{who.placed ? rank.label : "Sin rango"}</strong>
        <small>{who.placed ? `${rank.rr} RR` : "En posicionamiento"}</small>
      </span>
    </span>
  );
}

export function PilotCard({
  who,
  side,
  big = false,
}: {
  who: MpIdentity;
  side: "me" | "opp";
  big?: boolean;
}) {
  return (
    <div
      className={`mpc-pilot is-${side}` + (big ? " is-big" : "")}
      style={{ ["--photo" as string]: `url("${cardUrl(who.card)}")` }}
    >
      <i className="mpc-pilot-photo" aria-hidden="true" />
      <span className="mpc-pilot-id">
        <MpAvatar who={who} size={big ? 84 : 64} ring />
        <small className="mpc-eyebrow">{side === "me" ? "Tú" : "Rival"}</small>
        <strong>
          <PlayerName who={who} />
        </strong>
        <RankTag who={who} />
      </span>
    </div>
  );
}

export function Notice({
  eyebrow,
  title,
  bad = false,
  busy = false,
  children,
}: {
  eyebrow: string;
  title: string;
  bad?: boolean;
  busy?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="mpc-wrap">
      <section className="cx-stage ax-stage mpc-notice">
        <Corners />
        <div>
          {busy && (
            <span className="mpc-spin" aria-hidden="true">
              <i />
            </span>
          )}
          <p className={"cx-count-label" + (bad ? " is-bad" : "")}>{eyebrow}</p>
          <h1>{title}</h1>
          {children}
        </div>
      </section>
    </div>
  );
}

export function Scenery({ photo }: { photo: string }) {
  return (
    <i
      className="mpc-scenery"
      style={{ backgroundImage: `url("/flightdeck/${photo}")` }}
      aria-hidden="true"
    />
  );
}
