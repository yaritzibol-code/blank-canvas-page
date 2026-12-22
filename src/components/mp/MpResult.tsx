import { useEffect, useRef, useState } from "react";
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
import { MotionLayer, type MotionHandle } from "./motion/MotionLayer";
import { resultScene } from "./motion/scenes";
import { Sky } from "./motion/Sky";
import { HeroWord, Portrait } from "./flow-pieces";
import { useNarrow } from "./flow-utils";
import { PlayerName, Sparks, Unranked, clockText, play, useCountUp } from "./pieces";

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
  winner,
  narrow,
}: {
  who: MpIdentity;
  side: "me" | "opp";
  data: MpResultSide;
  quiz: boolean;
  winner: boolean;
  narrow: boolean;
}) {
  return (
    <div className={`mpf-side is-${side}` + (winner ? " is-winner" : "")}>
      <Portrait
        who={who}
        size={narrow ? 46 : 64}
        tone={winner ? "gold" : side === "me" ? "steel" : "rival"}
      />
      <div className="mpf-side-id">
        <p className="mpf-label">{side === "me" ? "Tú" : "Rival"}</p>
        <strong>
          <PlayerName who={who} />
        </strong>
      </div>
      <ul>
        {quiz ? (
          <>
            <li>
              <span>Tiempo de respuesta</span>
              <b>{clockText(data.ms)}</b>
            </li>
            <li>
              <span>Mejor racha</span>
              <b>{data.best}</b>
            </li>
          </>
        ) : (
          <li>
            <span>Tiempo</span>
            <b>{clockText(data.ms)}</b>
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
  const narrow = useNarrow();
  const before = rankFromRp(result.rpBefore);
  const after = rankFromRp(result.rpAfter);
  const [settled, setSettled] = useState(false);
  const assigned = result.placement !== null && result.placement.played >= result.placement.total;
  const shown = settled || assigned ? after : before;
  const moved = assigned || before.label !== after.label;
  const promoted = result.rpAfter > result.rpBefore && moved;
  const delta = useCountUp(settled ? result.dRr : 0, 900);
  const mine = useCountUp(quiz ? result.me.ok : (result.me.score ?? 0), 900, 650);
  const theirs = useCountUp(quiz ? result.opp.ok : (result.opp.score ?? 0), 900, 720);

  useEffect(() => {
    play(
      result.outcome === "win"
        ? "mp_victory"
        : result.outcome === "draw"
          ? "result_ok"
          : "mp_defeat",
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

  const motion = useRef<MotionHandle>(null);
  const emblem = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!settled || !moved || !promoted || !result.ranked) return;
    const t = window.setTimeout(() => {
      const el = emblem.current;
      const root = el?.closest("section");
      if (!el || !root) return;
      const a = el.getBoundingClientRect();
      const b = root.getBoundingClientRect();
      motion.current?.hit({
        name: "rank",
        x: a.left - b.left + a.width / 2,
        y: a.top - b.top + a.height / 2,
        color: after.tier.glow,
      });
    }, 260);
    return () => window.clearTimeout(t);
  }, [settled, moved, promoted, result.ranked, after.tier.glow]);

  const steady = settled && !moved && !shown.top && result.dRr !== 0;
  const lo = Math.min(before.rr, after.rr);
  const hi = Math.max(before.rr, after.rr);

  return (
    <section className={`mpf-result is-${result.outcome}`}>
      <i className="mpf-mood" aria-hidden="true" />
      <i className="mpf-hatch" aria-hidden="true" />
      <Sky mood={result.outcome} />
      <MotionLayer scene={resultScene} params={{ outcome: result.outcome }} handle={motion} />
      <div className="mpf-result-body">
        <HeroWord
          word={TITLE[result.outcome]}
          eyebrow={
            <>
              <span className="mpf-chip">{info.ranked ? "Ranked" : "Amistoso"}</span>
              {def?.title}
              {quiz ? ` · ${info.total} preguntas` : ""}
            </>
          }
        >
          <p className="mpf-result-reason">{reasonText(result, quiz ? info.total : 0)}</p>
        </HeroWord>

        <div className="mpf-score">
          <Side
            who={info.me}
            side="me"
            data={result.me}
            quiz={quiz}
            winner={result.outcome === "win"}
            narrow={narrow}
          />
          <div
            className="mpf-scoreline"
            aria-label={`${quiz ? result.me.ok : (result.me.score ?? 0)} contra ${quiz ? result.opp.ok : (result.opp.score ?? 0)}`}
          >
            <b className="is-me">{mine}</b>
            <i aria-hidden="true" />
            <b className="is-opp">{theirs}</b>
            <small>{quiz ? `de ${info.total} aciertos` : "puntos"}</small>
          </div>
          {info.opp && (
            <Side
              who={info.opp}
              side="opp"
              data={result.opp}
              quiz={quiz}
              winner={result.outcome === "loss"}
              narrow={narrow}
            />
          )}
        </div>

        {result.ranked && result.placement && result.placement.played < result.placement.total ? (
          <div className="mpf-rr is-placement">
            <span className="mpf-rr-emblem">
              <Unranked size={narrow ? 56 : 78} />
            </span>
            <div className="mpf-rr-body">
              <p className="mpf-label">Partidas de posicionamiento</p>
              <h3>
                {result.placement.played} de {result.placement.total}
              </h3>
              <ol className="mpf-pips" aria-hidden="true">
                {Array.from({ length: result.placement.total }, (_, i) => (
                  <li
                    key={i}
                    className={
                      i < result.placement!.played
                        ? i === result.placement!.played - 1
                          ? "is-on is-new"
                          : "is-on"
                        : ""
                    }
                    style={{ ["--i" as string]: i }}
                  />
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
              "mpf-rr" +
              (settled ? " is-settled" : "") +
              (settled && moved ? (promoted ? " is-promoted" : " is-demoted") : "") +
              (result.dRr < 0 ? " is-down" : "")
            }
            style={{ ["--mp-tier" as string]: shown.tier.glow }}
          >
            <span className="mpf-rr-emblem" key={shown.label} ref={emblem}>
              {settled && moved && <Sparks count={16} />}
              {settled && moved && <i className="mpf-rr-burst" aria-hidden="true" />}
              <RankEmblem rank={shown} size={narrow ? 72 : 100} />
            </span>
            <div className="mpf-rr-body">
              <p className="mpf-label">
                {assigned
                  ? "Rango asignado"
                  : settled && moved
                    ? promoted
                      ? "Ascenso de rango"
                      : "Descenso de rango"
                    : "Tu rango"}
              </p>
              <h3 key={shown.label}>
                {shown.label}
                {settled &&
                  moved &&
                  (promoted ? (
                    <CaretDoubleUp size={20} weight="bold" />
                  ) : (
                    <CaretDoubleDown size={20} weight="bold" />
                  ))}
              </h3>
              <span className="mpf-rr-bar">
                <i
                  className="mpf-rr-fill"
                  style={{ transform: `scaleX(${shown.top ? 1 : shown.rr / 100})` }}
                />
                {steady && (
                  <i
                    className={"mpf-rr-gain" + (result.dRr < 0 ? " is-loss" : "")}
                    style={{ left: `${lo}%`, width: `${hi - lo}%` }}
                  />
                )}
                <em aria-hidden="true" />
              </span>
              <small>
                <b>{shown.rr}</b>
                {shown.top ? " RR" : " / 100 RR"}
              </small>
            </div>
            <strong
              className={"mpf-rr-delta" + (result.dRr < 0 ? " is-down" : "")}
              hidden={assigned}
            >
              {delta > 0 ? "+" : ""}
              {delta}
              <small>RR</small>
            </strong>
            {result.bonus > 0 && (
              <em className="mpf-rr-bonus">
                <Gift size={14} weight="fill" />+{result.bonus} RR por tu primera victoria del día
              </em>
            )}
          </div>
        ) : (
          <p className="mpf-note">Partida amistosa: no mueve tu rango ni tu RR.</p>
        )}

        <footer className="mpf-result-foot">
          <button type="button" className="mp-cta mpf-cta" onClick={onAgain}>
            <span>
              <strong>Jugar otra</strong>
              <small>{def?.title}</small>
            </span>
            <ArrowRight size={20} weight="bold" />
          </button>
          <button type="button" className="mp-ghost mpf-ghost" onClick={onExit}>
            Volver al lobby
          </button>
        </footer>
      </div>
    </section>
  );
}
