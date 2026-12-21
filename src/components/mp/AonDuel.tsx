import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Flag } from "@phosphor-icons/react";
import { AON_EXERCISE_COMPONENTS, preloadAonExercise } from "@/components/aon/exercises";
import { AonFxProvider } from "@/components/aon/fx";
import { SANS } from "@/components/aon/kit";
import "@/components/aon/aon.css";
import { AON_EXERCISE_MAP, aonRunShape } from "@/modules/aon/config";
import { summarizeOutcome } from "@/modules/aon/report";
import type { AonExerciseId, AonOutcome } from "@/modules/aon/types";
import {
  aonLegScore,
  aonLegs,
  type MpIdentity,
  type MpMatchInfo,
  type MpScoreView,
  type MpSync,
} from "@/lib/mp/shared";
import { ScoreSpectate } from "./Spectate";
import { MpAvatar, PlayerName, RankLine, clockText, useTicker } from "./pieces";
import type { MatchApi } from "./use-match";
import "./mp.css";
import "./mp-play.css";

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

interface LegResult {
  score: number;
  sec: number;
}

function legsKey(matchId: string): string {
  return `fp.mp.aon.${matchId}`;
}

function readLegs(matchId: string): LegResult[] {
  try {
    const raw = window.localStorage.getItem(legsKey(matchId));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (x): x is LegResult =>
          !!x &&
          typeof (x as LegResult).score === "number" &&
          typeof (x as LegResult).sec === "number",
      )
      .slice(0, 6);
  } catch {
    return [];
  }
}

function writeLegs(matchId: string, list: LegResult[] | null): void {
  try {
    if (list) window.localStorage.setItem(legsKey(matchId), JSON.stringify(list));
    else window.localStorage.removeItem(legsKey(matchId));
  } catch {
    return;
  }
}

function Seat({ who, view, side }: { who: MpIdentity; view: MpScoreView; side: "me" | "opp" }) {
  return (
    <div className={`mpp-seat is-${side}` + (view.done ? " is-done" : "")}>
      <span className="mpp-seat-avatar">
        <MpAvatar who={who} size={46} ring />
      </span>
      <span className="mpp-seat-id">
        <small>{side === "me" ? "TÚ" : "RIVAL"}</small>
        <strong>
          <PlayerName who={who} />
        </strong>
        <RankLine rp={who.rp} size={20} placed={who.placed} />
      </span>
      <em className="mpp-seat-state">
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
  const cfg = info.aon!;
  const id = cfg.exercise as AonExerciseId;
  const def = AON_EXERCISE_MAP[id];
  const score = sync.score!;
  const [pending, setPending] = useState<Pending | null>(() => readPending(info.id));
  const [fails, setFails] = useState(0);
  const [done, setDone] = useState<LegResult[]>(() => readLegs(info.id));
  const [gap, setGap] = useState(false);
  const finished = useRef(-1);
  const shape = useMemo(() => (def ? aonRunShape(def, "practice") : null), [def]);
  const plan = useMemo(() => (shape ? aonLegs(shape.items, shape.sessionSec) : []), [shape]);
  const leg = Math.min(done.length, Math.max(0, plan.length - 1));
  const current = plan[leg];
  const send = useRef(api.score);
  send.current = api.score;
  useTicker(true, 500);
  const left = Math.max(0, score.deadline - api.serverNow());
  const acked = score.me.done;

  useEffect(() => {
    preloadAonExercise(id);
  }, [id]);

  useEffect(() => {
    if (!acked) return;
    writePending(info.id, null);
    writeLegs(info.id, null);
  }, [acked, info.id]);

  const total = plan.length;
  const playing = !acked && pending === null;
  useEffect(() => {
    if (!playing) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [playing]);

  useEffect(() => {
    if (!gap) return;
    const t = window.setTimeout(() => setGap(false), 1300);
    return () => window.clearTimeout(t);
  }, [gap]);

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
      if (finished.current === leg || pending) return;
      finished.current = leg;
      let value = 0;
      try {
        value = summarizeOutcome(outcome).score;
      } catch {
        value = 0;
      }
      const sec = Number.isFinite(outcome.durationSec) ? Math.round(outcome.durationSec) : 0;
      const list = [
        ...done.slice(0, leg),
        { score: Number.isFinite(value) ? value : 0, sec: Math.max(0, sec) },
      ];
      writeLegs(info.id, list);
      setDone(list);
      if (list.length < total) {
        setGap(true);
        return;
      }
      const next: Pending = {
        score: aonLegScore(
          plan,
          list.map((l) => l.score),
        ),
        sec: Math.max(
          0,
          Math.min(
            7200,
            list.reduce((a, l) => a + l.sec, 0),
          ),
        ),
      };
      writePending(info.id, next);
      setPending(next);
    },
    [done, info.id, leg, pending, plan, total],
  );

  useEffect(() => {
    if (pending || acked || total === 0 || done.length < total) return;
    const next: Pending = {
      score: aonLegScore(
        plan,
        done.map((l) => l.score),
      ),
      sec: Math.max(
        0,
        Math.min(
          7200,
          done.reduce((a, l) => a + l.sec, 0),
        ),
      ),
    };
    writePending(info.id, next);
    setPending(next);
  }, [pending, acked, total, done, plan, info.id]);

  const Exercise = def ? AON_EXERCISE_COMPONENTS[id] : null;
  const delivered = acked || pending !== null;

  return (
    <section className="mpp-aon">
      <header className="mpp-aon-top">
        <Seat who={info.me} view={{ ...score.me, done: delivered }} side="me" />
        <div className="mpp-aon-mid">
          <span className="mpp-chip">{info.ranked ? "RANKED" : "AMISTOSO"}</span>
          <strong>{def?.name ?? "AON"}</strong>
          <small>
            Nivel {cfg.level}
            {total > 1 && !delivered ? ` · tramo ${leg + 1} de ${total}` : ""} · cierra en{" "}
            {clockText(left)}
          </small>
        </div>
        <Seat who={info.opp!} view={score.opp} side="opp" />
        <button type="button" className="mpp-quit" onClick={onQuit}>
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
            <p className="mpp-alert is-bad mpp-aon-retry">
              No pudimos entregar tu resultado todavía. Seguimos reintentando; tu puntuación está
              guardada en este dispositivo.
            </p>
          )}
        </>
      ) : (
        <div className="mp-aon-stage mpp-aon-stage" style={{ fontFamily: SANS }}>
          {gap ? (
            <div className="mpp-aon-leg" role="status">
              <p className="mpp-eyebrow">TRAMO GUARDADO</p>
              <h2>
                Tramo {leg + 1} de {total}
              </h2>
              <ol aria-hidden="true">
                {plan.map((_, i) => (
                  <li
                    key={i}
                    className={i < done.length ? "is-on" : ""}
                    style={{ ["--i" as string]: i }}
                  />
                ))}
              </ol>
            </div>
          ) : Exercise && shape && current ? (
            <Suspense fallback={<div className="mpp-aon-loading">Preparando {def.name}…</div>}>
              <AonFxProvider mode="practice">
                <Exercise
                  key={leg}
                  mode="practice"
                  level={cfg.level}
                  seed={(cfg.seed + leg * 9973) >>> 0}
                  examSec={shape.examSec}
                  sessionSec={current.sessionSec}
                  items={current.items}
                  onFinish={finish}
                  onQuit={onQuit}
                />
              </AonFxProvider>
            </Suspense>
          ) : (
            <div className="mpp-aon-loading">Este ejercicio no está disponible en tu versión.</div>
          )}
        </div>
      )}

      {!delivered && (
        <footer className="mpp-aon-foot">
          <small>
            Mismo ejercicio y misma semilla para los dos. Gana la mejor puntuación; si empatan, el
            más rápido.
            {total > 1
              ? " Tu avance se guarda al cerrar cada tramo: si recargas, sigues desde el tramo en curso."
              : ""}
          </small>
        </footer>
      )}
    </section>
  );
}
