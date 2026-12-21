import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Flag } from "@phosphor-icons/react";
import { AON_EXERCISE_COMPONENTS, preloadAonExercise } from "@/components/aon/exercises";
import { AonFxProvider } from "@/components/aon/fx";
import { SANS } from "@/components/aon/kit";
import "@/components/aon/aon.css";
import { premiarSesionModulo } from "@/lib/fp/client";
import { saveAonSession, useSessionUser } from "@/lib/store";
import { AON_EXERCISE_MAP, aonRunShape } from "@/modules/aon/config";
import { summarizeOutcome } from "@/modules/aon/report";
import type { AonExerciseId, AonOutcome } from "@/modules/aon/types";
import type { MpIdentity, MpMatchInfo, MpScoreView, MpSync } from "@/lib/mp/shared";
import { ScoreSpectate } from "./Spectate";
import { MpAvatar, PlayerName, RankLine, clockText, useTicker } from "./pieces";
import type { MatchApi } from "./use-match";

interface Pending {
  score: number;
  sec: number;
}

function pendingKey(matchId: string): string {
  return `fp.mp.score.${matchId}`;
}

function readPending(matchId: string): Pending | null {
  try {
    const raw = window.localStorage.getItem(pendingKey(matchId));
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<Pending>;
    if (typeof p.score !== "number" || typeof p.sec !== "number") return null;
    return { score: p.score, sec: p.sec };
  } catch {
    return null;
  }
}

function writePending(matchId: string, p: Pending | null): void {
  try {
    if (p) window.localStorage.setItem(pendingKey(matchId), JSON.stringify(p));
    else window.localStorage.removeItem(pendingKey(matchId));
  } catch {
    return;
  }
}

function Seat({ who, view, side }: { who: MpIdentity; view: MpScoreView; side: "me" | "opp" }) {
  return (
    <div className={`mp-seat is-${side}` + (view.done ? " is-done" : "")}>
      <MpAvatar who={who} size={46} ring />
      <span className="mp-seat-id">
        <small className="mp-eyebrow">{side === "me" ? "TÚ" : "RIVAL"}</small>
        <strong>
          <PlayerName who={who} />
        </strong>
        <RankLine rp={who.rp} size={20} placed={who.placed} />
      </span>
      <em>
        <i aria-hidden="true" />
        {view.done ? "Terminó" : "En vuelo"}
      </em>
    </div>
  );
}

export function AonDuel({
  info,
  sync,
  api,
  onQuit,
}: {
  info: MpMatchInfo;
  sync: MpSync;
  api: MatchApi;
  onQuit: () => void;
}) {
  const user = useSessionUser();
  const cfg = info.aon!;
  const id = cfg.exercise as AonExerciseId;
  const def = AON_EXERCISE_MAP[id];
  const score = sync.score!;
  const [pending, setPending] = useState<Pending | null>(() => readPending(info.id));
  const [fails, setFails] = useState(0);
  const finished = useRef(false);
  const send = useRef(api.score);
  send.current = api.score;
  useTicker(true, 500);
  const left = Math.max(0, score.deadline - api.serverNow());
  const acked = score.me.done;

  useEffect(() => {
    preloadAonExercise(id);
  }, [id]);

  useEffect(() => {
    if (acked) writePending(info.id, null);
  }, [acked, info.id]);

  useEffect(() => {
    if (!pending || acked) return;
    let alive = true;
    let timer = 0;
    let n = 0;
    const tick = async () => {
      if (!alive) return;
      const ok = await send.current(pending.score, pending.sec);
      if (!alive || ok) return;
      n += 1;
      setFails(n);
      timer = window.setTimeout(tick, Math.min(6000, 1200 + n * 800));
    };
    void tick();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [pending, acked]);

  const finish = useCallback(
    (outcome: AonOutcome) => {
      if (finished.current) return;
      finished.current = true;
      let value = 0;
      try {
        value = summarizeOutcome(outcome).score;
      } catch {
        value = 0;
      }
      const sec = Number.isFinite(outcome.durationSec) ? Math.round(outcome.durationSec) : 0;
      const next: Pending = {
        score: Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 0,
        sec: Math.max(0, Math.min(7200, sec)),
      };
      writePending(info.id, next);
      setPending(next);
      window.setTimeout(() => {
        try {
          if (user) {
            saveAonSession({
              userId: user.id,
              exerciseId: id,
              mode: "practice",
              level: cfg.level,
              seed: cfg.seed,
              outcome,
            });
            premiarSesionModulo();
          }
        } catch {
          return;
        }
      }, 0);
    },
    [cfg.level, cfg.seed, id, info.id, user],
  );

  const Exercise = def ? AON_EXERCISE_COMPONENTS[id] : null;
  const shape = def ? aonRunShape(def, "practice") : null;
  const delivered = acked || pending !== null;

  return (
    <section className="mp-aon">
      <header className="mp-aon-top">
        <Seat who={info.me} view={{ ...score.me, done: delivered }} side="me" />
        <div className="mp-aon-mid">
          <span className="mp-tag">{info.ranked ? "RANKED" : "AMISTOSO"}</span>
          <strong>{def?.name ?? "AON"}</strong>
          <small>
            Nivel {cfg.level} · cierra en {clockText(left)}
          </small>
        </div>
        <Seat who={info.opp!} view={score.opp} side="opp" />
        <button type="button" className="mp-duel-quit" onClick={onQuit}>
          <Flag size={14} weight="duotone" />
          {delivered ? "Salir" : "Rendirse"}
        </button>
      </header>

      {delivered ? (
        <>
          <ScoreSpectate
            me={score.me}
            opp={score.opp}
            who={info.opp!}
            myScore={pending?.score ?? score.me.score}
            left={left}
            status={acked ? null : "ENVIANDO RESULTADO"}
          />
          {!acked && fails >= 3 && (
            <p className="mp-banner is-bad mp-aon-retry">
              No pudimos entregar tu resultado todavía. Seguimos reintentando; tu puntuación está
              guardada en este dispositivo.
            </p>
          )}
        </>
      ) : (
        <div className="mp-aon-stage" style={{ fontFamily: SANS }}>
          {Exercise && shape ? (
            <Suspense fallback={<div className="mp-aon-loading">Preparando {def.name}…</div>}>
              <AonFxProvider mode="practice">
                <Exercise
                  mode="practice"
                  level={cfg.level}
                  seed={cfg.seed}
                  examSec={shape.examSec}
                  sessionSec={shape.sessionSec}
                  items={shape.items}
                  onFinish={finish}
                  onQuit={onQuit}
                />
              </AonFxProvider>
            </Suspense>
          ) : (
            <div className="mp-aon-loading">Este ejercicio no está disponible en tu versión.</div>
          )}
        </div>
      )}

      {!delivered && (
        <footer className="mp-aon-foot">
          <small>
            Mismo ejercicio y misma semilla para los dos. Gana la mejor puntuación; si empatan, el
            más rápido.
          </small>
        </footer>
      )}
    </section>
  );
}
