import { Crosshair } from "@phosphor-icons/react";
import { rankFromRp, type MpHome } from "@/lib/mp/shared";
import { RankEmblem } from "../RankEmblem";
import { MpAvatar, PlayerName } from "../pieces";
import { PilotMatches } from "./PilotSheet";
import { signed } from "./format";

export function TargetPanel({ home, onOpen }: { home: MpHome; onOpen: (pilotId: string) => void }) {
  const t = home.target;
  if (!t || !t.id) {
    return (
      <div className="fd-panel mpk-target is-empty">
        <p className="fd-eyebrow">TU OBJETIVO</p>
        <p>
          <Crosshair size={18} weight="duotone" />
          Abre el perfil de un rival desde tu bitácora o el ranking y fíjalo para seguir su rango.
        </p>
      </div>
    );
  }
  const gap = t.who.rp - home.rp;
  const rank = rankFromRp(t.who.rp);
  const share = Math.max(4, Math.min(100, (home.rp / Math.max(1, t.who.rp)) * 100));
  return (
    <div className="fd-panel mpk-target">
      <p className="fd-eyebrow">TU OBJETIVO</p>
      <button type="button" onClick={() => onOpen(t.id!)}>
        <MpAvatar who={t.who} size={40} ring />
        <span>
          <strong>
            <PlayerName who={t.who} />
          </strong>
          <small>
            {rank.label} · {rank.rr} RR
            {t.today !== 0 && (
              <em className={t.today > 0 ? "is-up" : "is-down"}>{signed(t.today)} hoy</em>
            )}
          </small>
        </span>
        <RankEmblem rank={rank} size={38} animated={false} />
      </button>
      <span className="mpk-track" aria-hidden="true">
        <i style={{ width: `${share}%` }} />
      </span>
      <p className="mpk-gap">
        {gap > 0 ? (
          <>
            Te faltan <b>{gap} RR</b> para rebasarlo
          </>
        ) : (
          <>
            Ya lo rebasaste por <b>{Math.abs(gap)} RR</b>. Fija a alguien más arriba.
          </>
        )}
      </p>
      <PilotMatches list={t.matches.slice(0, 3)} />
    </div>
  );
}
