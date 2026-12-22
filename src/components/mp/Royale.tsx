import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Crown, Eye, Heart, HeartBreak, Timer, X } from "@phosphor-icons/react";
import { mpRoyaleStart } from "@/lib/mp/mp.functions";
import { ROYALE_LIVES, ROYALE_MAX, ROYALE_MIN } from "@/lib/mp/royale";
import {
  queueDef,
  royaleBase,
  type MpIdentity,
  type MpMatchInfo,
  type MpResult,
  type MpRoyaleSeat,
  type MpRoyaleView,
  type MpSync,
} from "@/lib/mp/shared";
import { CButton } from "@/components/compass/ui";
import { Brackets, Console, Scenery } from "./Console";
import { ResultHero } from "./MpResult";
import { CodeTiles, Dots } from "./flow-pieces";
import { MotionLayer } from "./motion/MotionLayer";
import { duelScene, resultScene } from "./motion/scenes";
import { MpAvatar, PlayerName, play, useTicker } from "./pieces";
import type { MatchApi } from "./use-match";

const LETTERS = ["A", "B", "C", "D", "E", "F"];

function modeTitle(queue: string): string {
  return queueDef(`quiz:${royaleBase(queue).slice("royale:".length)}`)?.title ?? "Battle Royale";
}

function Lives({ lives, size = 14 }: { lives: number; size?: number }) {
  return (
    <span className="mpc-lives" aria-label={`${lives} de ${ROYALE_LIVES} vidas`}>
      {Array.from({ length: ROYALE_LIVES }, (_, i) => (
        <Heart
          key={i}
          size={size}
          weight={i < lives ? "fill" : "regular"}
          className={i < lives ? "" : "is-gone"}
        />
      ))}
    </span>
  );
}

function pilotNote(seat: MpRoyaleSeat, phase: MpRoyaleView["phase"]): string {
  if (!seat.alive) return seat.quit ? "Abandonó" : `Fuera · R${(seat.out ?? 0) + 1}`;
  if (phase === "question") return seat.answered ? "Listo" : "Pensando";
  if (phase === "reveal") return seat.lost ? "−1 vida" : "A salvo";
  return "En vuelo";
}

function Pilot({ seat, phase }: { seat: MpRoyaleSeat; phase: MpRoyaleView["phase"] }) {
  const tone = !seat.alive
    ? " is-out"
    : phase === "reveal"
      ? seat.lost
        ? " is-hit"
        : " is-safe"
      : phase === "question" && seat.answered
        ? " is-ready"
        : "";
  return (
    <li className={"mpc-pilotchip" + (seat.me ? " is-me" : "") + tone}>
      <MpAvatar who={seat.who} size={36} ring={seat.me} />
      <div>
        <strong>
          <PlayerName who={seat.who} />
        </strong>
        <span>
          <Lives lives={seat.lives} size={12} />
          <small>
            {seat.alive && phase === "question" && seat.answered && (
              <Check size={10} weight="bold" />
            )}
            {pilotNote(seat, phase)}
          </small>
        </span>
      </div>
    </li>
  );
}

export function RoyaleRoom({
  info,
  view,
  api,
  matchId,
  onExit,
}: {
  info: MpMatchInfo;
  view: MpRoyaleView;
  api: MatchApi;
  matchId: string;
  onExit: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = view.seats.length;
  const seen = useRef(count);

  useEffect(() => {
    if (count > seen.current) play("pickup", 0.6);
    else if (count < seen.current) play("drop", 0.4);
    seen.current = count;
  }, [count]);

  const start = async () => {
    if (busy || count < ROYALE_MIN) return;
    setBusy(true);
    setError(null);
    play("ui_confirm");
    try {
      await mpRoyaleStart({ data: { matchId } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo iniciar la partida");
      setBusy(false);
    }
  };

  const leave = async () => {
    if (busy) return;
    setBusy(true);
    await api.forfeit();
    onExit();
  };

  return (
    <div className="mpc-wrap">
      <Scenery photo="foto-multijugador.webp" />
      <Console
        className="mpc-room is-royale"
        title={modeTitle(info.queue)}
        badge="Battle Royale"
        right={<span className="ax-mode-chip">Amistoso</span>}
        onQuit={() => void leave()}
        quitLabel={view.host ? "Cerrar sala" : "Salir"}
        hint={`${ROYALE_LIVES} vidas por piloto · fallar o quedarse sin tiempo cuesta una`}
      >
        <header className="mpc-room-head">
          <p className="mpc-eyebrow">Sala privada · 2 a {ROYALE_MAX} pilotos</p>
          <h1>{view.host ? "Reúne a tu escuadrón" : "Estás dentro de la sala"}</h1>
          <p>Todos contestan la misma pregunta. Gana el último piloto en pie.</p>
        </header>
        <CodeTiles
          code={view.code}
          copied={copied}
          onCopy={() => {
            void navigator.clipboard?.writeText(view.code).then(() => {
              setCopied(true);
              play("ui_confirm");
              window.setTimeout(() => setCopied(false), 1800);
            });
          }}
        />
        <ul className="mpc-seats" aria-label={`${count} de ${ROYALE_MAX} pilotos`}>
          {Array.from({ length: ROYALE_MAX }, (_, i) => {
            const seat = view.seats[i];
            if (!seat) {
              return (
                <li key={`e${i}`} className="is-empty">
                  <span className="mpc-ghost">{i + 1}</span>
                  <span>
                    <strong>Libre</strong>
                    <small>Asiento {i + 1}</small>
                  </span>
                </li>
              );
            }
            return (
              <li key={seat.who.callsign + i} className={seat.me ? "is-me" : ""}>
                <MpAvatar who={seat.who} size={48} ring={seat.me} />
                <span>
                  <strong>
                    <PlayerName who={seat.who} />
                  </strong>
                  <small>
                    {seat.host && <Crown size={11} weight="fill" />}
                    {seat.host ? "Anfitrión" : seat.me ? "Tú" : "Listo"}
                  </small>
                </span>
              </li>
            );
          })}
        </ul>
        {error && <p className="mpc-error">{error}</p>}
        {view.host ? (
          <button
            type="button"
            className="ax-next-btn mpc-start"
            disabled={busy || count < ROYALE_MIN}
            onClick={() => void start()}
          >
            {busy
              ? "Iniciando…"
              : count < ROYALE_MIN
                ? `Esperando pilotos · mínimo ${ROYALE_MIN}`
                : `Iniciar partida · ${count} pilotos`}
          </button>
        ) : (
          <p className="mpc-hold">
            Esperando a que el anfitrión inicie · {count} de {ROYALE_MAX} pilotos
            <Dots />
          </p>
        )}
      </Console>
    </div>
  );
}

export function RoyaleGame({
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
  const v = sync.royale!;
  useTicker(true, 100);
  const now = api.serverNow();
  const me = v.seats.find((s) => s.me) ?? null;
  const questions = info.questions ?? [];
  const settled = v.phase === "reveal" || v.phase === "over";
  const shown = settled ? (v.reveal?.round ?? v.round) : v.round;
  const question = questions[shown];
  const [pick, setPick] = useState<{ round: number; choice: number } | null>(null);
  const [toast, setToast] = useState<{ key: number; text: string } | null>(null);
  const sending = useRef(-1);
  const lastTick = useRef(-1);
  const aliveBefore = useRef<Map<number, boolean> | null>(null);

  const local = pick && pick.round === v.round ? pick.choice : null;
  const myChoice = settled ? (v.reveal?.myChoice ?? null) : (v.myChoice ?? local);
  const left = Math.max(0, v.roundStart + v.limit - now);
  const seconds = Math.ceil(left / 1000);
  const canAnswer =
    v.phase === "question" && !!me?.alive && myChoice === null && left > 0 && !!question;
  const alive = v.seats.filter((s) => s.alive).length;
  const waiting = v.seats.filter((s) => s.alive && !s.answered).length;
  const prestart = v.phase === "prestart";
  const toStart = Math.max(0, Math.ceil((sync.startsAt - now) / 1000));
  const toNext = Math.max(0, Math.ceil((v.nextAt - now) / 1000));
  const eliminatedNow = settled && !!me && !me.alive && me.out === v.reveal?.round && !me.quit;

  const submit = useCallback(
    async (choice: number) => {
      if (!canAnswer || sending.current === v.round) return;
      const round = v.round;
      sending.current = round;
      setPick({ round, choice });
      play("ui_select");
      const r = await api.answer(round, choice);
      const got = r?.sync.royale;
      if (!r || (got && got.phase === "question" && got.round === round && got.myChoice === null)) {
        sending.current = -1;
        setPick(null);
      }
    },
    [api, canAnswer, v.round],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toUpperCase();
      let pos = LETTERS.indexOf(k);
      if (pos < 0 && /^[1-6]$/.test(k)) pos = Number(k) - 1;
      if (pos >= 0 && question && pos < question.options.length) {
        e.preventDefault();
        void submit(pos);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [question, submit]);

  const stamp = `${v.phase}:${v.round}`;
  const snap = useRef({ v, me });
  snap.current = { v, me };
  useEffect(() => {
    const cur = snap.current;
    if (stamp.startsWith("question")) {
      play(cur.v.round === 0 ? "count_go" : "page_turn", 0.7);
      return;
    }
    if (!stamp.startsWith("reveal") || !cur.me) return;
    if (!cur.me.alive && cur.me.out === cur.v.reveal?.round) play("collision", 0.8);
    else if (!cur.me.alive) play("dot_light", 0.4);
    else play(cur.me.lost ? "wrong" : "correct", 0.8);
  }, [stamp]);

  useEffect(() => {
    const prev = aliveBefore.current;
    const next = new Map(v.seats.map((s) => [s.seat, s.alive]));
    aliveBefore.current = next;
    if (!prev) return;
    const fallen = v.seats.filter((s) => !s.alive && prev.get(s.seat) === true && !s.me);
    if (fallen.length === 0) return;
    const names = fallen.map((s) => (s.who.anonimo ? s.who.callsign : s.who.display));
    setToast({
      key: Date.now(),
      text:
        fallen.length === 1
          ? `${names[0]} ${fallen[0]!.quit ? "abandonó" : "quedó fuera"}`
          : `${fallen.length} pilotos fuera`,
    });
    play("alert", 0.5);
  }, [v.seats]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 1900);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (prestart) {
      if (toStart <= 3 && toStart > 0 && toStart !== lastTick.current) {
        lastTick.current = toStart;
        play("count_tick");
      }
      return;
    }
    if (v.phase === "question" && me?.alive && myChoice === null && seconds <= 5 && seconds > 0) {
      const mark = v.round * 100 + seconds;
      if (mark !== lastTick.current) {
        lastTick.current = mark;
        play("count_tick", 0.7);
      }
    }
  }, [prestart, toStart, seconds, v.phase, v.round, me?.alive, myChoice]);

  const ratio = v.phase === "question" && v.limit > 0 ? left / v.limit : 0;
  const urgent = v.phase === "question" && seconds <= 5 && !!me?.alive && myChoice === null;

  let status: { tone: string; title: string; detail: string };
  if (!me || (!me.alive && !eliminatedNow)) {
    status = {
      tone: "spec",
      title: "Modo espectador",
      detail:
        v.phase === "question"
          ? `Quedan ${alive} pilotos en vuelo.`
          : `Siguiente ronda en ${toNext} s.`,
    };
  } else if (eliminatedNow) {
    status = {
      tone: "bad",
      title: "Eliminado",
      detail: `Te quedaste sin vidas en la ronda ${(me.out ?? 0) + 1}. Puedes quedarte a ver el final.`,
    };
  } else if (v.phase === "reveal") {
    status = me.lost
      ? {
          tone: "bad",
          title: "Pierdes una vida",
          detail: `Te ${me.lives === 1 ? "queda 1 vida" : `quedan ${me.lives} vidas`} · siguiente ronda en ${toNext} s.`,
        }
      : { tone: "good", title: "A salvo", detail: `Siguiente ronda en ${toNext} s.` };
  } else if (myChoice !== null) {
    status = {
      tone: "gold",
      title: "Respuesta enviada",
      detail:
        waiting > 0
          ? `Esperando a ${waiting === 1 ? "1 piloto" : `${waiting} pilotos`}…`
          : "Cerrando la ronda…",
    };
  } else {
    status = {
      tone: "idle",
      title: `Tienes ${v.limit / 1000} segundos`,
      detail: "Fallar o quedarte sin tiempo cuesta una vida.",
    };
  }

  return (
    <div
      className={
        "mpc-wrap mpc-royale" +
        (me && !me.alive ? " is-out" : "") +
        (v.phase === "reveal" && me?.alive && me.lost ? " is-hit" : "") +
        (urgent ? " is-urgent" : "")
      }
    >
      <MotionLayer
        scene={duelScene}
        params={{ lead: 0, streak: Math.min(9, v.round), urgent, storm: false }}
        className="is-back is-fixed"
      />
      <Console
        className="is-wide"
        title={modeTitle(info.queue)}
        badge={prestart ? "Battle Royale" : `Ronda ${shown + 1}`}
        right={
          <span className="ax-mode-chip">
            {alive} de {v.seats.length} en vuelo
          </span>
        }
        onQuit={onQuit}
        quitLabel={me && !me.alive ? "Salir" : "Rendirse"}
        bare
        hud={
          <ul className="mpc-pilots" style={{ ["--n" as string]: v.seats.length }}>
            {v.seats.map((s) => (
              <Pilot key={s.seat} seat={s} phase={v.phase} />
            ))}
          </ul>
        }
      >
        {prestart ? (
          <div className="ax-screen mpc-screen mpc-prestart">
            <Brackets />
            <div className="cx-count" role="timer" aria-label={`Empieza en ${toStart}`}>
              <span key={toStart}>{toStart > 0 ? toStart : "¡Ya!"}</span>
            </div>
            <p className="cx-count-label">Último en pie gana</p>
            <ul>
              <li>
                <Heart size={18} weight="fill" />
                {ROYALE_LIVES} vidas por piloto
              </li>
              <li>
                <HeartBreak size={18} weight="duotone" />
                Fallar o no contestar cuesta una
              </li>
              <li>
                <Timer size={18} weight="duotone" />
                El reloj se acorta: 20, 15 y 10 s
              </li>
            </ul>
          </div>
        ) : (
          <>
            <article className="ax-screen mpc-screen mpp-q" key={shown}>
              <Brackets />
              <header className="mpp-q-head">
                <span className="ax-tag">
                  {me && !me.alive && !eliminatedNow
                    ? "Espectador"
                    : `${v.limit / 1000} s por pregunta`}
                </span>
                <span
                  className={"ax-clock" + (urgent ? " is-low" : "")}
                  role="timer"
                  aria-label={`${seconds} segundos`}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <circle className="ax-ring-bg" cx="12" cy="12" r="10" />
                    <circle
                      className="ax-ring"
                      cx="12"
                      cy="12"
                      r="10"
                      strokeDasharray={62.8}
                      strokeDashoffset={62.8 * (1 - Math.max(0, Math.min(1, ratio)))}
                    />
                  </svg>
                  {v.phase === "question" ? seconds : "—"}
                </span>
              </header>
              <h2 className="ax-question">{question?.text ?? "Cargando pregunta…"}</h2>
              <div className="ax-options">
                {(question?.options ?? []).map((text, i) => {
                  const state =
                    settled && v.reveal
                      ? i === v.reveal.correctIndex
                        ? " is-correct"
                        : i === myChoice
                          ? " is-wrong"
                          : " is-dim"
                      : myChoice === i
                        ? " is-selected"
                        : "";
                  return (
                    <button
                      key={i}
                      type="button"
                      className={"ax-option" + state}
                      disabled={!canAnswer}
                      onClick={() => void submit(i)}
                    >
                      <span className="ax-option-letter">{LETTERS[i]}</span>
                      <span className="ax-option-text">{text}</span>
                      {state === " is-correct" && <Check size={18} weight="bold" />}
                      {state === " is-wrong" && <X size={18} weight="bold" />}
                    </button>
                  );
                })}
              </div>
            </article>
            <aside className={`mpc-status is-${status.tone}`} key={`${stamp}:${status.tone}`}>
              {status.tone === "bad" && <HeartBreak size={24} weight="duotone" />}
              {(status.tone === "good" || status.tone === "gold") && (
                <Check size={24} weight="bold" />
              )}
              {status.tone === "spec" && <Eye size={24} weight="duotone" />}
              {status.tone === "idle" && <Timer size={24} weight="duotone" />}
              <div>
                <strong>{status.title}</strong>
                <small>{status.detail}</small>
              </div>
              {me?.alive && <Lives lives={me.lives} size={18} />}
            </aside>
          </>
        )}
      </Console>
      {toast && (
        <div key={toast.key} className="mpp-toast is-bad" role="status">
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}

function placeTitle(place: number): string {
  return place === 1 ? "Victoria" : `${place}.º lugar`;
}

export function RoyalePodium({
  info,
  result,
  onExit,
}: {
  info: MpMatchInfo;
  result: MpResult;
  onExit: () => void;
}) {
  const data = result.royale!;
  const rows = [...data.standings].sort((a, b) => a.place - b.place);
  const won = data.place === 1;
  const title = placeTitle(data.place);
  const mood = won ? "win" : data.place === 2 ? "draw" : "loss";
  const mine = rows.find((r) => r.me);
  const champion = rows[0];

  useEffect(() => {
    play(won ? "mp_victory" : "mp_defeat");
  }, [won]);

  const who = (seat: number, fallback: Pick<MpIdentity, "display" | "callsign" | "anonimo">) => {
    const p = info.players?.[seat];
    return p && p.callsign === fallback.callsign ? p : { ...fallback, avatarUrl: null };
  };

  const reason = won
    ? rows.length > 1 && rows.slice(1).every((r) => r.quit)
      ? "Los demás pilotos abandonaron la partida."
      : "Fuiste el último piloto en pie."
    : mine?.quit
      ? "Abandonaste la partida."
      : champion
        ? `Ganó ${champion.anonimo ? champion.callsign : champion.display}.`
        : "";

  return (
    <div className="mpc-wrap">
      <Scenery photo={won ? "foto-mar-de-nubes.webp" : "cielo-vialactea-16x9.webp"} />
      <MotionLayer scene={resultScene} params={{ outcome: mood }} className="is-fixed mpc-sky" />
      <Console
        className="mpc-result"
        title={modeTitle(info.queue)}
        badge="Resultado"
        right={<span className="ax-mode-chip">Amistoso</span>}
        onQuit={onExit}
      >
        <ResultHero
          outcome={mood}
          title={title}
          eyebrow={`Battle Royale · ${rows.length} pilotos`}
          reason={reason}
        />
        <ol className="mpc-rows is-standings">
          {rows.map((r) => (
            <li
              key={r.seat}
              className={"mpc-row" + (r.me ? " is-me" : "") + (r.place === 1 ? " is-winner" : "")}
            >
              <b className="mpc-place">
                {r.place === 1 ? <Crown size={18} weight="fill" /> : r.place}
              </b>
              <MpAvatar who={who(r.seat, r)} size={40} ring={r.place === 1} />
              <div className="mpc-row-id">
                <strong>
                  <PlayerName who={r} />
                  {r.me && <em>Tú</em>}
                </strong>
                <small>
                  {r.quit
                    ? "Abandonó"
                    : r.out === null
                      ? "En pie hasta el final"
                      : `Eliminado en la ronda ${r.out + 1}`}
                </small>
              </div>
              <Lives lives={r.lives} size={14} />
              <b className="mpc-row-score">
                {r.ok}
                <small>{r.ok === 1 ? "acierto" : "aciertos"}</small>
              </b>
            </li>
          ))}
        </ol>
        <p className="mpc-note">Partida amistosa: no mueve tu rango ni tu RR.</p>
        <footer className="mpc-actions">
          <CButton onClick={onExit}>Volver al lobby</CButton>
        </footer>
      </Console>
    </div>
  );
}
