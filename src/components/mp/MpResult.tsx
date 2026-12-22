import { useEffect, useRef, useState } from "react";
import { CaretDoubleDown, CaretDoubleUp, Gift, Sparkle } from "@phosphor-icons/react";
import { WINGS_ART } from "@/components/aon/art";
import { HeroLoop } from "@/components/aon/HeroLoop";
import { CButton } from "@/components/compass/ui";
import {
  queueDef,
  rankFromRp,
  type MpIdentity,
  type MpMatchInfo,
  type MpResult as Result,
  type MpResultSide,
} from "@/lib/mp/shared";
import { Console, Scenery } from "./Console";
import { MotionLayer, type MotionHandle } from "./motion/MotionLayer";
import { resultScene } from "./motion/scenes";
import { RankEmblem } from "./RankEmblem";
import { MpAvatar, PlayerName, Unranked, clockText, play, useCountUp } from "./pieces";

type Outcome = Result["outcome"];

const TITLE = { win: "Victoria", loss: "Derrota", draw: "Empate" } as const;
const WINGS = { win: "gold", draw: "silver", loss: "bronze" } as const;
const PHOTO = {
  win: "foto-mar-de-nubes.webp",
  draw: "cielo-vialactea-16x9.webp",
  loss: "cielo-vialactea-16x9.webp",
} as const;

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

export function ResultHero({
  outcome,
  title,
  eyebrow,
  reason,
  children,
}: {
  outcome: Outcome;
  title: string;
  eyebrow: string;
  reason: string;
  children?: React.ReactNode;
}) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setOn(true), 260);
    return () => window.clearTimeout(t);
  }, []);
  const tier = WINGS[outcome];
  return (
    <HeroLoop src="/media/loop-radar.mp4" poster="/media/loop-radar.webp" className="is-report">
      <div className={`mpc-hero is-${outcome}`}>
        <figure className={`ax-wings is-${tier}${on ? " is-on" : ""}`}>
          <img src={WINGS_ART[tier]} alt="" />
        </figure>
        <div className="mpc-hero-copy">
          <p className="mpc-eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          <p>{reason}</p>
        </div>
        {children}
      </div>
    </HeroLoop>
  );
}

function Row({
  who,
  side,
  data,
  quiz,
  total,
  shown,
  winner,
}: {
  who: MpIdentity;
  side: "me" | "opp";
  data: MpResultSide;
  quiz: boolean;
  total: number;
  shown: number;
  winner: boolean;
}) {
  const goal = quiz ? Math.max(1, total) : 100;
  return (
    <li className={`mpc-row is-${side}` + (winner ? " is-winner" : "")}>
      <MpAvatar who={who} size={44} ring={winner} />
      <div className="mpc-row-id">
        <small className="mpc-eyebrow">{side === "me" ? "Tú" : "Rival"}</small>
        <strong>
          <PlayerName who={who} />
        </strong>
        <span className="mpc-bar" aria-hidden="true">
          <i style={{ transform: `scaleX(${Math.min(1, shown / goal)})` }} />
        </span>
      </div>
      <dl>
        {quiz && (
          <div>
            <dt>Mejor racha</dt>
            <dd>{data.best}</dd>
          </div>
        )}
        <div>
          <dt>Tiempo</dt>
          <dd>{clockText(data.ms)}</dd>
        </div>
      </dl>
      <b className="mpc-row-score">
        {shown}
        <small>{quiz ? `de ${total}` : "puntos"}</small>
      </b>
    </li>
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
  const [open, setOpen] = useState(false);
  const mine = useCountUp(open ? (quiz ? result.me.ok : (result.me.score ?? 0)) : 0, 900);
  const theirs = useCountUp(open ? (quiz ? result.opp.ok : (result.opp.score ?? 0)) : 0, 900);
  const motion = useRef<MotionHandle>(null);
  const emblem = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    play(
      result.outcome === "win"
        ? "mp_victory"
        : result.outcome === "draw"
          ? "result_ok"
          : "mp_defeat",
    );
    const a = window.setTimeout(() => setOpen(true), 550);
    const t = window.setTimeout(() => {
      setSettled(true);
      if (result.ranked && result.dRr !== 0) play("score_tick", 0.8);
    }, 1500);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(t);
    };
  }, [result.outcome, result.ranked, result.dRr]);

  useEffect(() => {
    if (!settled || !moved || !result.ranked) return;
    const t = window.setTimeout(() => {
      play(promoted ? "level_up" : "drop");
      const r = emblem.current?.getBoundingClientRect();
      if (promoted && r)
        motion.current?.hit({
          name: "rank",
          x: r.left + r.width / 2,
          y: r.top + r.height / 2,
          color: after.tier.glow,
        });
    }, 450);
    return () => window.clearTimeout(t);
  }, [settled, moved, promoted, result.ranked, after.tier.glow]);

  const steady = settled && !moved && !shown.top && result.dRr !== 0;
  const lo = Math.min(before.rr, after.rr);
  const hi = Math.max(before.rr, after.rr);
  const placing = result.placement && result.placement.played < result.placement.total;

  return (
    <div className="mpc-wrap">
      <Scenery photo={PHOTO[result.outcome]} />
      <MotionLayer
        scene={resultScene}
        params={{ outcome: result.outcome }}
        className="is-fixed mpc-sky"
      />
      <Console
        className="mpc-result"
        title={def?.title ?? "Duelo"}
        badge="Resultado"
        right={<span className="ax-mode-chip">{info.ranked ? "Ranked" : "Amistoso"}</span>}
        onQuit={onExit}
      >
        <ResultHero
          outcome={result.outcome}
          title={TITLE[result.outcome]}
          eyebrow={`Reporte de vuelo · ${quiz ? `${info.total} preguntas` : "ejercicio AON"}`}
          reason={reasonText(result, quiz ? info.total : 0)}
        />
        <ul className="mpc-rows">
          <Row
            who={info.me}
            side="me"
            data={result.me}
            quiz={quiz}
            total={info.total}
            shown={mine}
            winner={result.outcome === "win"}
          />
          {info.opp && (
            <Row
              who={info.opp}
              side="opp"
              data={result.opp}
              quiz={quiz}
              total={info.total}
              shown={theirs}
              winner={result.outcome === "loss"}
            />
          )}
        </ul>
        {result.ranked && placing && result.placement ? (
          <div className="mpc-rr">
            <Unranked size={64} />
            <div className="mpc-rr-body">
              <p className="mpc-eyebrow">Partidas de posicionamiento</p>
              <h3>
                {result.placement.played} de {result.placement.total}
              </h3>
              <ol className="mpc-pips" aria-hidden="true">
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
          <div className="mpc-rr" style={{ ["--mp-tier" as string]: shown.tier.glow }}>
            <span className="mpc-rr-emblem" key={shown.label} ref={emblem}>
              <RankEmblem rank={shown} size={84} />
            </span>
            <div className="mpc-rr-body">
              <p className="mpc-eyebrow">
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
                    <CaretDoubleUp size={18} weight="bold" />
                  ) : (
                    <CaretDoubleDown size={18} weight="bold" />
                  ))}
              </h3>
              <span className="mpc-bar is-rr">
                <i style={{ transform: `scaleX(${shown.top ? 1 : shown.rr / 100})` }} />
                {steady && (
                  <em
                    className={result.dRr < 0 ? "is-loss" : ""}
                    style={{ left: `${lo}%`, width: `${hi - lo}%` }}
                  />
                )}
              </span>
              <small>
                <b>{shown.rr}</b>
                {shown.top ? " RR" : " / 100 RR"}
                {result.bonus > 0 && (
                  <span className="mpc-bonus">
                    <Gift size={13} weight="duotone" />+{result.bonus} RR por tu primera victoria
                    del día
                  </span>
                )}
              </small>
            </div>
            {!assigned && (
              <strong className={"mpc-delta" + (result.dRr < 0 ? " is-down" : "")}>
                {delta > 0 ? "+" : ""}
                {delta}
                <small>RR</small>
              </strong>
            )}
          </div>
        ) : (
          <p className="mpc-note">Partida amistosa: no mueve tu rango ni tu RR.</p>
        )}
        {result.fp > 0 && (
          <p className="mpc-fp">
            <Sparkle size={16} weight="duotone" />
            <b>+{result.fp} FlightPoints</b> por jugar ranked
          </p>
        )}
        <footer className="mpc-actions">
          <CButton variant="ghost" onClick={onExit}>
            Volver al lobby
          </CButton>
          <CButton onClick={onAgain}>Jugar otra</CButton>
        </footer>
      </Console>
      <MotionLayer
        scene={resultScene}
        params={{ outcome: "none" }}
        handle={motion}
        className="is-front"
      />
    </div>
  );
}
