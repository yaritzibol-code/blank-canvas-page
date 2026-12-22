import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, LockSimple } from "@phosphor-icons/react";
import { MP_CARDS } from "@/lib/mp/cards";
import { mpEquipCard } from "@/lib/mp/mp.functions";
import { rankFromRp, winRate, type MpHome } from "@/lib/mp/shared";
import { RankEmblem } from "../RankEmblem";
import { MpAvatar, PlayerName, play } from "../pieces";
import { CardArt, CardLabel } from "./CallingCard";
import { useStore } from "./Store";

const FILTERS = [
  { id: "all", label: "Todas" },
  { id: "mine", label: "Mías" },
  { id: "level", label: "Por nivel" },
  { id: "store", label: "De tienda" },
] as const;

export function Profile({
  home,
  onIdentity,
  onEquipped,
}: {
  home: MpHome;
  onIdentity: () => void;
  onEquipped: () => void;
}) {
  const { data, failed, setData } = useStore();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const placed = home.placement.played >= home.placement.total;
  const rank = rankFromRp(home.rp);
  const owned = new Set(data?.owned ?? []);
  const worn = data?.equipped ?? home.me.card;
  const next = MP_CARDS.find((c) => c.level > (data?.earned ?? 0));
  const list = MP_CARDS.filter((c) =>
    filter === "mine"
      ? owned.has(c.id)
      : filter === "level"
        ? c.price === 0
        : filter === "store"
          ? c.price > 0
          : true,
  );

  const equip = async (id: string) => {
    if (busy || id === worn) return;
    setBusy(id);
    setError(false);
    try {
      setData(await mpEquipCard({ data: { cardId: id } }));
      play("ui_confirm");
      onEquipped();
    } catch {
      setError(true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mpk-split">
      <aside className="mpk-side">
        <CardArt id={worn} className="mpk-hero">
          <span className="mpk-sheet-id">
            <MpAvatar who={home.me} size={64} ring />
            <strong>
              <PlayerName who={home.me} />
            </strong>
            <span className="mpk-rank">
              {placed && <RankEmblem rank={rank} size={40} />}
              {placed ? `${rank.label} · ${rank.rr} RR` : "En posicionamiento"}
            </span>
          </span>
        </CardArt>
        <button type="button" className="cx-btn" onClick={onIdentity}>
          Cambiar cómo aparezco
        </button>
        <dl className="fd-panel mpk-stats">
          <div>
            <dt>FlightPoints</dt>
            <dd>{data ? data.earned.toLocaleString("es-MX") : "—"}</dd>
          </div>
          <div>
            <dt>Puesto</dt>
            <dd>{home.position ? `#${home.position}` : "—"}</dd>
          </div>
          <div>
            <dt>Ganadas</dt>
            <dd>{home.games ? `${winRate(home.wins, home.games)}%` : "—"}</dd>
          </div>
          <div>
            <dt>Pico</dt>
            <dd>{home.peakRp > 0 ? rankFromRp(home.peakRp).label : "—"}</dd>
          </div>
        </dl>
      </aside>
      <section className="mpk-main">
        <header className="mpk-head">
          <h2>
            Calling cards <small>{data ? `${owned.size} de ${MP_CARDS.length}` : ""}</small>
          </h2>
          <div className="mpl-seg" role="group" aria-label="Filtrar cards">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => {
                  setFilter(f.id);
                  play("ui_click");
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        </header>
        {data && next && (
          <div className="fd-panel mpk-next">
            <CardArt id={next.id} />
            <div>
              <p className="fd-eyebrow">SIGUIENTE RECOMPENSA</p>
              <strong>{next.name}</strong>
              <span className="mpk-track">
                <i style={{ width: `${Math.min(100, (data.earned / next.level) * 100)}%` }} />
              </span>
              <small>
                {data.earned.toLocaleString("es-MX")} / {next.level.toLocaleString("es-MX")}{" "}
                FlightPoints ganados
              </small>
            </div>
          </div>
        )}
        {(failed || error) && (
          <p className="mpk-muted">No pudimos cargar o guardar tus cards. Intenta de nuevo.</p>
        )}
        <ul className="mpk-collection">
          {list.map((c) => {
            const mine = owned.has(c.id);
            return (
              <li key={c.id} className={mine ? "" : "is-locked"}>
                <button
                  type="button"
                  disabled={!mine || busy !== null}
                  aria-pressed={worn === c.id}
                  onClick={() => void equip(c.id)}
                >
                  <CardArt id={c.id}>
                    <CardLabel id={c.id} />
                    {worn === c.id && (
                      <em>
                        <Check size={12} weight="bold" /> Puesta
                      </em>
                    )}
                    {!mine && data && (
                      <em>
                        <LockSimple size={12} weight="bold" />
                        {c.price > 0 ? "Tienda" : `${c.level.toLocaleString("es-MX")} FP`}
                      </em>
                    )}
                  </CardArt>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mpk-muted">
          Las de tienda rotan todos los días en{" "}
          <Link to={"/dashboard/multijugador/tienda" as "/dashboard"}>la tienda</Link>.
        </p>
      </section>
    </div>
  );
}
