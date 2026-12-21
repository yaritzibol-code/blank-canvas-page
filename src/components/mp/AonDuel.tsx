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
import { MpAvatar, PlayerName, RankLine, clockText, useTicker } from "./pieces";
import type { MatchApi } from "./use-match";

function Seat({ who, view, side }: { who: MpIdentity; view: MpScoreView; side: "me" | "opp" }) {
  return (
    <div className={`mp-seat is-${side}` + (view.done ? " is-done" : "")}>
      <MpAvatar who={who} size={46} ring />
      <span className="mp-seat-id">
        <small className="mp-eyebrow">{side === "me" ? "TÚ" : "RIVAL"}</small>
        <strong>
          <PlayerName who={who} />
        </strong>
        <RankLine rp={who.rp} size={20} />
      </span>
      <em>
        <i aria-hidden="true" />
        {view.done ? "Terminó" : "En vuelo"}
      </em>
    </div>
  );
}

export function AonDuel({ info, sync, api }: { info: MpMatchInfo; sync: MpSync; api: MatchApi }) {
  const user = useSessionUser();
  const cfg = info.aon!;
  const id = cfg.exercise as AonExerciseId;
  const def = AON_EXERCISE_MAP[id];
  const score = sync.score!;
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [sending, setSending] = useState(false);
  const finished = useRef(false);
  useTicker(true, 500);
  const left = Math.max(0, score.deadline - api.serverNow());

  useEffect(() => {
    preloadAonExercise(id);
  }, [id]);

  const finish = useCallback(
    (outcome: AonOutcome) => {
      if (finished.current) return;
      finished.current = true;
      setSending(true);
      const summary = summarizeOutcome(outcome);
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
      void api
        .score(summary.score, Math.round(outcome.durationSec))
        .finally(() => setSending(false));
    },
    [api, cfg.level, cfg.seed, id, user],
  );

  const Exercise = def ? AON_EXERCISE_COMPONENTS[id] : null;
  const shape = def ? aonRunShape(def, "practice") : null;

  return (
    <section className="mp-aon">
      <header className="mp-aon-top">
        <Seat who={info.me} view={score.me} side="me" />
        <div className="mp-aon-mid">
          <span className="mp-tag">{info.ranked ? "RANKED" : "AMISTOSO"}</span>
          <strong>{def?.name ?? "AON"}</strong>
          <small>
            Nivel {cfg.level} · cierra en {clockText(left)}
          </small>
        </div>
        <Seat who={info.opp!} view={score.opp} side="opp" />
      </header>

      {score.me.done ? (
        <div className="mp-wait">
          <i className="mp-wait-pulse" aria-hidden="true" />
          <p className="mp-eyebrow">{sending ? "ENVIANDO RESULTADO" : "EJERCICIO ENTREGADO"}</p>
          <h2>{score.me.score ?? "—"} puntos</h2>
          <p>
            {score.opp.done ? (
              "Calculando el resultado…"
            ) : (
              <>
                <PlayerName who={info.opp!} /> sigue en vuelo. El resultado aparece en cuanto
                termine.
              </>
            )}
          </p>
        </div>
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
                  onQuit={() => setConfirmQuit(true)}
                />
              </AonFxProvider>
            </Suspense>
          ) : (
            <div className="mp-aon-loading">Este ejercicio no está disponible en tu versión.</div>
          )}
        </div>
      )}

      {!score.me.done && (
        <footer className="mp-aon-foot">
          {confirmQuit ? (
            <div className="mp-duel-quit is-confirm">
              <span>¿Rendirte? Cuenta como derrota.</span>
              <button type="button" onClick={() => void api.forfeit()}>
                Sí, rendirme
              </button>
              <button type="button" onClick={() => setConfirmQuit(false)}>
                Seguir
              </button>
            </div>
          ) : (
            <button type="button" className="mp-duel-quit" onClick={() => setConfirmQuit(true)}>
              <Flag size={14} weight="duotone" />
              Rendirse
            </button>
          )}
          <small>
            Mismo ejercicio y misma semilla para los dos. Gana la mejor puntuación; si empatan, el
            más rápido.
          </small>
        </footer>
      )}
    </section>
  );
}
