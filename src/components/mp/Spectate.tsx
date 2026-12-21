import { Fire, Lightning } from "@phosphor-icons/react";
import {
  MP_POWERS,
  MP_RUSH_MS,
  type MpDuelView,
  type MpIdentity,
  type MpScoreView,
} from "@/lib/mp/shared";
import { MpAvatar, POWER_ICON, PlayerName, RankLine, clockText } from "./pieces";
import "./mp.css";
import "./mp-play.css";

function Head({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <header className="mpp-spec-head">
      <p className="mpp-spec-eyebrow">
        <i aria-hidden="true" />
        {eyebrow}
      </p>
      <h2>{title}</h2>
    </header>
  );
}

export function QuizSpectate({
  me,
  opp,
  who,
  total,
}: {
  me: MpDuelView;
  opp: MpDuelView;
  who: MpIdentity;
  total: number;
}) {
  const left = Math.max(0, total - opp.idx);
  const need = me.ok - opp.ok + 1;
  const pct = (Math.min(opp.idx, total) / Math.max(1, total)) * 100;
  const mark = (Math.min(me.ok, total) / Math.max(1, total)) * 100;
  const dots = opp.log.slice(-24).split("");
  const fx = [
    ...new Set([...(opp.fx ? [opp.fx] : []), ...opp.pending, ...opp.vis.map((v) => v.id)]),
  ];
  return (
    <div className={"mpp-spec" + (me.ko ? " is-ko" : "")} aria-live="polite">
      <Head
        eyebrow={me.ko ? "TE DERRIBARON" : "CUESTIONARIO ENTREGADO"}
        title={me.ko ? `Te quedas con ${me.ok} correctas` : `${me.ok} de ${total} correctas`}
      />
      <section className="mpp-spec-card">
        <div className="mpp-spec-who">
          <span className="mpp-spec-avatar">
            <MpAvatar who={who} size={72} ring />
            <i aria-hidden="true" />
          </span>
          <span>
            <small className="mpp-spec-tag">RIVAL EN VUELO</small>
            <strong>
              <PlayerName who={who} />
            </strong>
            <RankLine rp={who.rp} size={20} placed={who.placed} />
          </span>
          <span className="mpp-spec-score">
            <b key={opp.ok}>{opp.ok}</b>
            <small>correctas</small>
          </span>
        </div>
        <div
          className="mpp-spec-track"
          role="progressbar"
          aria-valuenow={opp.ok}
          aria-valuemax={total}
        >
          <i style={{ width: `${(Math.min(opp.ok, total) / Math.max(1, total)) * 100}%` }} />
          <em style={{ left: `${mark}%` }}>
            <span>Tú · {me.ok}</span>
          </em>
        </div>
        <div className="mpp-spec-qbar" aria-hidden="true">
          <i style={{ width: `${pct}%` }} />
        </div>
        <div className="mpp-spec-meta">
          <span>
            Pregunta <b>{Math.min(opp.idx + 1, total)}</b> de {total}
          </span>
          {opp.streak >= 2 && (
            <span className="mpp-plate-streak">
              <Fire size={14} weight="fill" />
              {opp.streak}
            </span>
          )}
          {opp.rush && (
            <span className="mpp-rush">
              <Lightning size={12} weight="fill" />
              SPRINT · {MP_RUSH_MS / 1000} s
            </span>
          )}
          {fx.map((id) => {
            const Glyph = POWER_ICON[id];
            return (
              <span
                key={id}
                className="mpp-plate-fx"
                style={{ ["--c" as string]: MP_POWERS[id].color }}
              >
                <Glyph size={13} weight="fill" />
              </span>
            );
          })}
        </div>
        <div className="mpp-spec-log" aria-hidden="true">
          {dots.map((c, i) => (
            <i key={`${opp.log.length - dots.length + i}`} data-r={c} />
          ))}
        </div>
      </section>
      <p className="mpp-spec-note">
        {need <= 0
          ? "Ya te superó en aciertos."
          : need > left
            ? "Ya no le alcanzan las preguntas para superarte."
            : `Le faltan ${left} ${left === 1 ? "pregunta" : "preguntas"} y necesita ${need} ${need === 1 ? "acierto" : "aciertos"} más para ganarte.`}{" "}
        Máximo {clockText(left * MP_RUSH_MS)} de espera.
      </p>
    </div>
  );
}

export function ScoreSpectate({
  me,
  opp,
  who,
  myScore,
  left,
  status,
}: {
  me: MpScoreView;
  opp: MpScoreView;
  who: MpIdentity;
  myScore: number | null;
  left: number;
  status: string | null;
}) {
  const pct = Math.round(opp.progress * 100);
  return (
    <div className="mpp-spec" aria-live="polite">
      <Head
        eyebrow={status ?? "EJERCICIO ENTREGADO"}
        title={`${myScore ?? me.score ?? "—"} puntos`}
      />
      <section className="mpp-spec-card">
        <div className="mpp-spec-who">
          <span className="mpp-spec-avatar">
            <MpAvatar who={who} size={72} ring />
            <i aria-hidden="true" />
          </span>
          <span>
            <small className="mpp-spec-tag">
              {opp.done ? "RIVAL · TERMINÓ" : "RIVAL EN VUELO"}
            </small>
            <strong>
              <PlayerName who={who} />
            </strong>
            <RankLine rp={who.rp} size={20} placed={who.placed} />
          </span>
          <span className="mpp-spec-score">
            <b key={pct}>{pct}%</b>
            <small>del ejercicio</small>
          </span>
        </div>
        <div className="mpp-spec-track" role="progressbar" aria-valuenow={pct}>
          <i style={{ width: `${pct}%` }} />
        </div>
        <div className="mpp-spec-meta">
          <span>{opp.done ? "Entregó su ejercicio" : "Sigue resolviendo el mismo ejercicio"}</span>
          <span>
            Cierra en <b>{clockText(left)}</b>
          </span>
        </div>
      </section>
      <p className="mpp-spec-note">
        {opp.done
          ? "Calculando el resultado…"
          : "Su puntuación se revela cuando entregue. El avance es por tiempo de vuelo."}
      </p>
    </div>
  );
}
