import { useEffect, useMemo, useState } from "react";
import { CaretDown } from "@phosphor-icons/react";
import { mpCareer } from "@/lib/mp/mp.functions";
import {
  rankFromRp,
  winRate,
  type MpCareer,
  type MpCareerMatch,
  type MpHome,
  type MpResultSide,
} from "@/lib/mp/shared";
import { RankEmblem } from "../RankEmblem";
import { MpAvatar, PlayerName, clockText, play } from "../pieces";
import type { PilotRef } from "./PilotSheet";
import { OUTCOME, dayLabel, signed } from "./format";

const FILTERS = [
  { id: "all", label: "Todas" },
  { id: "ranked", label: "Ranked" },
  { id: "casual", label: "Amistosas" },
] as const;

const REASON: Record<string, string> = {
  score: "Por puntuación",
  time: "Desempate por tiempo",
  forfeit: "Por rendición",
  abandon: "Por abandono",
};

function Side({
  label,
  who,
  s,
  m,
}: {
  label: string;
  who: string;
  s: MpResultSide;
  m: MpCareerMatch;
}) {
  const answered = s.ok + s.bad;
  return (
    <tr>
      <th scope="row">
        <small>{label}</small>
        {who}
      </th>
      <td>{m.kind === "quiz" ? s.ok : (s.score ?? 0)}</td>
      <td>
        {m.kind === "quiz" ? (answered ? `${Math.round((s.ok / answered) * 100)}%` : "—") : "—"}
      </td>
      <td>{m.kind === "quiz" ? s.best : "—"}</td>
      <td>{clockText(s.ms)}</td>
    </tr>
  );
}

function Match({
  m,
  open,
  onToggle,
  onPilot,
}: {
  m: MpCareerMatch;
  open: boolean;
  onToggle: () => void;
  onPilot: (t: PilotRef) => void;
}) {
  return (
    <li className={"mpk-match" + (open ? " is-open" : "")} data-outcome={m.outcome}>
      <button type="button" className="mpk-match-row" aria-expanded={open} onClick={onToggle}>
        <span className="mpk-match-out">
          <strong>{m.place ? `${m.place}.º lugar` : OUTCOME[m.outcome]}</strong>
          <small>{m.ranked ? "Ranked" : m.place ? "Battle Royale" : "Amistoso"}</small>
        </span>
        <b className="mpk-match-score">
          {m.place ? `${m.place}/${m.theirs}` : `${m.mine}–${m.theirs}`}
        </b>
        <span className="mpk-match-what">
          <strong>{m.title}</strong>
          <small>
            {m.rival ? `vs ${m.rival.display}` : m.opp} ·{" "}
            {new Date(m.at).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}
          </small>
        </span>
        <span className="mpk-match-rr">
          <b>{m.ranked ? signed(m.dRr) : "—"}</b>
          <small>{m.ranked ? "RR" : "sin RR"}</small>
        </span>
        <CaretDown size={15} weight="bold" />
      </button>
      {open && (
        <div className="mpk-match-detail">
          {m.rival ? (
            <>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Piloto</th>
                    <th scope="col">{m.kind === "quiz" ? "Aciertos" : "Puntos"}</th>
                    <th scope="col">Precisión</th>
                    <th scope="col">Racha</th>
                    <th scope="col">Tiempo</th>
                  </tr>
                </thead>
                <tbody>
                  <Side label="Tú" who="Mi vuelo" s={m.me} m={m} />
                  <Side label="Rival" who={m.rival.display} s={m.them} m={m} />
                </tbody>
              </table>
              <footer>
                <span>
                  {REASON[m.reason]}
                  {m.fp > 0 && ` · +${m.fp} FlightPoints`}
                </span>
                <button
                  type="button"
                  className="cx-btn is-gold"
                  onClick={() => onPilot({ matchId: m.id })}
                >
                  <MpAvatar who={m.rival} size={24} />
                  <span>
                    Ver perfil de <PlayerName who={m.rival} />
                  </span>
                </button>
              </footer>
            </>
          ) : (
            <p className="mpk-muted">
              Terminaste en {m.place}.º lugar de {m.theirs} pilotos con {m.me.ok}{" "}
              {m.me.ok === 1 ? "acierto" : "aciertos"}.
            </p>
          )}
        </div>
      )}
    </li>
  );
}

function RankLine({ list }: { list: MpCareerMatch[] }) {
  const pts = list
    .filter((m) => m.ranked && m.rpAfter > 0)
    .slice(0, 30)
    .reverse()
    .map((m) => m.rpAfter);
  if (pts.length < 2)
    return <p className="mpk-muted">Juega dos ranked ya clasificado para ver tu curva.</p>;
  const lo = Math.min(...pts);
  const hi = Math.max(...pts);
  const y = (v: number) => 62 - ((v - lo) / Math.max(1, hi - lo)) * 52;
  const line = pts.map((v, i) => `${(i / (pts.length - 1)) * 240},${y(v).toFixed(1)}`).join(" ");
  return (
    <figure className="mpk-line">
      <svg viewBox="-4 0 248 70" role="img" aria-label={`De ${pts[0]} a ${pts.at(-1)} puntos`}>
        <polyline points={`0,70 ${line} 240,70`} className="is-fill" />
        <polyline points={line} />
        <circle cx={240} cy={y(pts.at(-1)!)} r={4} />
      </svg>
      <figcaption>
        <span>{rankFromRp(pts[0]!).label}</span>
        <span>{rankFromRp(pts.at(-1)!).label}</span>
      </figcaption>
    </figure>
  );
}

export function Career({ home, onPilot }: { home: MpHome; onPilot: (t: PilotRef) => void }) {
  const [data, setData] = useState<MpCareer | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(25);

  useEffect(() => {
    let alive = true;
    mpCareer()
      .then((d) => alive && setData(d))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  const list = useMemo(
    () =>
      (data?.matches ?? []).filter((m) =>
        filter === "all" ? true : filter === "ranked" ? m.ranked : !m.ranked,
      ),
    [data, filter],
  );
  const days: { label: string; items: MpCareerMatch[] }[] = [];
  for (const m of list.slice(0, limit)) {
    const label = dayLabel(m.at);
    if (days.at(-1)?.label === label) days.at(-1)!.items.push(m);
    else days.push({ label, items: [m] });
  }
  const rank = rankFromRp(home.rp);
  const placed = home.placement.played >= home.placement.total;

  return (
    <div className="mpk-split">
      <aside className="mpk-side">
        <p className="fd-eyebrow">TEMPORADA {home.season.label.toUpperCase()}</p>
        <h1>Carrera</h1>
        <div className="fd-panel mpk-rankbox">
          {placed && <RankEmblem rank={rank} size={92} />}
          <div>
            <h2>{placed ? rank.label : "Sin rango"}</h2>
            <p>
              {placed
                ? `${rank.rr} RR · pico ${rankFromRp(data?.peakRp ?? home.peakRp).label}`
                : `${home.placement.played} de ${home.placement.total} partidas de posicionamiento`}
            </p>
          </div>
          <RankLine list={data?.matches ?? []} />
        </div>
        <dl className="fd-panel mpk-stats">
          <div>
            <dt>Partidas</dt>
            <dd>{home.games}</dd>
          </div>
          <div>
            <dt>Ganadas</dt>
            <dd>{home.games ? `${winRate(home.wins, home.games)}%` : "—"}</dd>
          </div>
          <div>
            <dt>Racha</dt>
            <dd>{Math.max(0, home.streak)}</dd>
          </div>
          <div>
            <dt>Puesto</dt>
            <dd>{home.position ? `#${home.position}` : "—"}</dd>
          </div>
        </dl>
        {!!data?.seasons.length && (
          <div className="fd-panel mpk-legacy">
            <p className="fd-eyebrow">TEMPORADAS ANTERIORES</p>
            <ul>
              {data.seasons.map((s) => (
                <li key={s.label}>
                  <RankEmblem rp={s.rp} size={34} animated={false} />
                  <span>
                    <strong>{rankFromRp(s.rp).label}</strong>
                    <small>
                      {s.label} · {s.wins} de {s.games}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
      <section className="mpk-main">
        <header className="mpk-head">
          <h2>Bitácora de duelos</h2>
          <div className="mpl-seg" role="group" aria-label="Filtrar partidas">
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
        {failed && <p className="mpk-muted">No pudimos cargar tu bitácora. Recarga la página.</p>}
        {!data && !failed && <p className="mpk-muted">Cargando tus partidas…</p>}
        {data && list.length === 0 && (
          <p className="mpk-muted">Aquí aparecerán tus partidas en cuanto termines la primera.</p>
        )}
        {days.map((d) => (
          <div key={d.label} className="mpk-day">
            <p className="fd-eyebrow">{d.label.toUpperCase()}</p>
            <ol>
              {d.items.map((m) => (
                <Match
                  key={m.id}
                  m={m}
                  open={open === m.id}
                  onToggle={() => {
                    setOpen(open === m.id ? null : m.id);
                    play("ui_click");
                  }}
                  onPilot={onPilot}
                />
              ))}
            </ol>
          </div>
        ))}
        {list.length > limit && (
          <button type="button" className="cx-btn mpk-more" onClick={() => setLimit(limit + 25)}>
            Ver más partidas
          </button>
        )}
      </section>
    </div>
  );
}
