import { useEffect, useState } from "react";
import { ArrowRight, CaretDoubleDown, CaretDoubleUp, Gift } from "@phosphor-icons/react";
import {
  queueDef,
  rankFromRp,
  type MpIdentity,
  type MpMatchInfo,
  type MpResult as Result,
  type MpResultSide,
} from "@/lib/mp/shared";
import { RankEmblem } from "./RankEmblem";
import { MpAvatar, PlayerName, Sparks, Unranked, clockText, play, useCountUp } from "./pieces";

const TITLE = { win: "Victoria", loss: "Derrota", draw: "Empate" } as const;

function reasonText(r: Result, total: number): string {
  if (r.reason === "abandon")
    return r.outcome === "win" ? "Tu rival abandonó la partida." : "Abandonaste la partida.";
  if (r.reason === "forfeit") return r.outcome === "win" ? "Tu rival se rindió." : "Te rendiste.";
  if (r.reason === "time") return "Empate en puntos: decidió el tiempo.";
  if (r.outcome === "draw") return "Mismo puntaje y mismo tiempo.";
  if (total > 0 && Math.min(r.me.ok + r.me.bad, r.opp.ok + r.opp.bad) < total) {
    return r.outcome === "win"
      ? "Victoria asegurada: tu rival ya no podía alcanzarte."
      : "Duelo decidido: el puntaje de tu rival ya era inalcanzable.";
  }
  return r.outcome === "win" ? "Mejor puntuación." : "Tu rival puntuó más alto.";
}

function Side({
  who,
  side,
  data,
  quiz,
  total,
  winner,
}: {
  who: MpIdentity;
  side: "me" | "opp";
  data: MpResultSide;
  quiz: boolean;
  total: number;
  winner: boolean;
}) {
  const main = useCountUp(quiz ? data.ok : (data.score ?? 0), 900, 500);
  return (
    <div className={`mp-result-side is-${side}` + (winner ? " is-winner" : "")}>
      <MpAvatar who={who} size={64} ring />
      <strong>
        <PlayerName who={who} />
      </strong>
      <b>
        {main}
        {quiz && <small>/{total}</small>}
      </b>
      <ul>
        {quiz ? (
          <>
            <li>
              <span>Tiempo de respuesta</span>
              {clockText(data.ms)}
            </li>
            <li>
              <span>Mejor racha</span>
              {data.best}
            </li>
          </>
        ) : (
          <li>
            <span>Tiempo</span>
            {clockText(data.ms)}
          </li>
        )}
      </ul>
    </div>
  );
}

export function MpResult({
  info,
  result,
  onAgain,
  onExit,
}: {
  info: MpMatchInfo;
  result: Result;
  onAgain: () => void;
  onExit: () => void;
}) {
  const def = queueDef(info.queue);
  const quiz = info.kind === "quiz";
  const before = rankFromRp(result.rpBefore);
  const after = rankFromRp(result.rpAfter);
  const [settled, setSettled] = useState(false);
  const assigned = result.placement !== null && result.placement.played >= result.placement.total;
  const shown = settled || assigned ? after : before;
  const moved = assigned || before.label !== after.label;
  const promoted = result.rpAfter > result.rpBefore && moved;
  const delta = useCountUp(settled ? result.dRr : 0, 900);

  useEffect(() => {
    play(
      result.outcome === "win"
        ? "result_good"
        : result.outcome === "draw"
          ? "result_ok"
          : "result_low",
    );
    const t = window.setTimeout(() => {
      setSettled(true);
      if (result.ranked && result.dRr !== 0) play("score_tick", 0.8);
    }, 1500);
    return () => window.clearTimeout(t);
  }, [result.outcome, result.ranked, result.dRr]);

  useEffect(() => {
    if (!settled || !moved || !result.ranked) return;
    const t = window.setTimeout(() => play(promoted ? "level_up" : "drop"), 650);
    return () => window.clearTimeout(t);
  }, [settled, moved, promoted, result.ranked]);

  return (
    <section className={`mp-result is-${result.outcome}`}>
      <i className="mp-result-rays" aria-hidden="true" />
      {result.outcome === "win" && (
        <span className="mp-confetti" aria-hidden="true">
          {Array.from({ length: 42 }, (_, i) => (
            <i
              key={i}
              style={{
                ["--x" as string]: `${(i * 53) % 100}%`,
                ["--t" as string]: `${(i % 9) * 0.14}s`,
                ["--r" as string]: `${(i * 47) % 360}deg`,
                ["--c" as string]: ["#e3c98a", "#c7a052", "#4879b2", "#ffffff"][i % 4]!,
              }}
            />
          ))}
        </span>
      )}
      <header>
        <p className="mp-eyebrow">
          {info.ranked ? "RANKED" : "AMISTOSO"} · {def?.title}
          {quiz ? ` · ${info.total} PREGUNTAS` : ""}
        </p>
        <h1 aria-label={TITLE[result.outcome]}>
          {TITLE[result.outcome].split("").map((ch, i) => (
            <span key={i} style={{ ["--i" as string]: i }} aria-hidden="true">
              {ch}
            </span>
          ))}
        </h1>
        <p className="mp-result-reason">{reasonText(result, quiz ? info.total : 0)}</p>
      </header>

      <div className="mp-result-board">
        <Side
          who={info.me}
          side="me"
          data={result.me}
          quiz={quiz}
          total={info.total}
          winner={result.outcome === "win"}
        />
        <span className="mp-result-vs">VS</span>
        {info.opp && (
          <Side
            who={info.opp}
            side="opp"
            data={result.opp}
            quiz={quiz}
            total={info.total}
            winner={result.outcome === "loss"}
          />
        )}
      </div>

      {result.ranked && result.placement && result.placement.played < result.placement.total ? (
        <div className="mp-placement">
          <span className="mp-placement-mark">
            <Unranked size={84} />
          </span>
          <div>
            <p className="mp-eyebrow">PARTIDAS DE POSICIONAMIENTO</p>
            <h3>
              {result.placement.played} de {result.placement.total}
            </h3>
            <ol aria-hidden="true">
              {Array.from({ length: result.placement.total }, (_, i) => (
                <li key={i} className={i < result.placement!.played ? "is-on" : ""} />
              ))}
            </ol>
            <small>
              Tu rango se asigna al terminar las {result.placement.total}. Cuenta tu precisión, no
              solo si ganas.
            </small>
          </div>
        </div>
      ) : result.ranked ? (
        <div
          className={
            "mp-rr" + (settled && moved ? (promoted ? " is-promoted" : " is-demoted") : "")
          }
          style={{ ["--mp-tier" as string]: shown.tier.glow }}
        >
          <span className="mp-rr-emblem" key={shown.label}>
            {settled && moved && <Sparks count={16} />}
            <RankEmblem rank={shown} size={104} />
          </span>
          <div className="mp-rr-body">
            <p className="mp-eyebrow">
              {assigned
                ? "RANGO ASIGNADO"
                : settled && moved
                  ? promoted
                    ? "ASCENSO DE RANGO"
                    : "DESCENSO DE RANGO"
                  : "TU RANGO"}
            </p>
            <h3>
              {shown.label}
              {settled &&
                moved &&
                (promoted ? (
                  <CaretDoubleUp size={22} weight="bold" />
                ) : (
                  <CaretDoubleDown size={22} weight="bold" />
                ))}
            </h3>
            <span className="mp-rr-bar">
              <i style={{ width: `${shown.top ? 100 : shown.rr}%` }} />
            </span>
            <small>
              <b>{shown.rr}</b>
              {shown.top ? " RR" : " / 100 RR"}
            </small>
          </div>
          <strong className={"mp-rr-delta" + (result.dRr < 0 ? " is-down" : "")} hidden={assigned}>
            {delta > 0 ? "+" : ""}
            {delta}
            <small>RR</small>
          </strong>
          {result.bonus > 0 && (
            <em className="mp-rr-bonus">
              <Gift size={15} weight="fill" />+{result.bonus} RR por tu primera victoria del día
            </em>
          )}
        </div>
      ) : (
        <p className="mp-result-note">Partida amistosa: no mueve tu rango ni tu RR.</p>
      )}

      <footer>
        <button type="button" className="mp-cta" onClick={onAgain}>
          <span>
            <strong>Jugar otra</strong>
            <small>{def?.title}</small>
          </span>
          <ArrowRight size={20} weight="bold" />
        </button>
        <button type="button" className="mp-ghost" onClick={onExit}>
          Volver al lobby
        </button>
      </footer>
    </section>
  );
}
