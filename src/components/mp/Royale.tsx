import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Crown,
  Eye,
  Flag,
  Heart,
  HeartBreak,
  Play,
  Timer,
  UsersThree,
  X,
} from "@phosphor-icons/react";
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
import { CodeTiles, HeroWord, Portrait } from "./flow-pieces";
import { MotionLayer } from "./motion/MotionLayer";
import { duelScene, resultScene } from "./motion/scenes";
import { Sky } from "./motion/Sky";
import { PlayerName, Sparks, play, useTicker } from "./pieces";
import type { MatchApi } from "./use-match";

const LETTERS = ["A", "B", "C", "D", "E", "F"];

function modeTitle(queue: string): string {
  return queueDef(`quiz:${royaleBase(queue).slice("royale:".length)}`)?.title ?? "Battle Royale";
}

function Lives({ lives, size = 14 }: { lives: number; size?: number }) {
  return (
    <span className="mpf-lives" aria-label={`${lives} de ${ROYALE_LIVES} vidas`}>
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
    <li className={"mpf-pilot" + (seat.me ? " is-me" : "") + tone}>
      <Portrait who={seat.who} size={36} tone={seat.me ? "gold" : "mute"} />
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
    <section className="mpf-room is-royale">
      <i className="mpf-hatch" aria-hidden="true" />
      <header className="mpf-room-head">
        <p className="mpf-label">
          <span className="mpf-chip">
            <UsersThree size={12} weight="bold" />
            Battle Royale
          </span>
          Sala privada · Amistoso
        </p>
        <h1>{view.host ? "Reúne a tu escuadrón" : "Estás dentro de la sala"}</h1>
        <p>
          {modeTitle(info.queue)}. Cada piloto tiene {ROYALE_LIVES} vidas: fallar o quedarse sin
          tiempo cuesta una. Gana el último en pie.
        </p>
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
      <ul className="mpf-seats" aria-label={`${count} de ${ROYALE_MAX} pilotos`}>
        {Array.from({ length: ROYALE_MAX }, (_, i) => {
          const seat = view.seats[i];
          if (!seat) {
            return (
              <li key={`e${i}`} className="is-empty" style={{ ["--i" as string]: i }}>
                <span className="mpf-ghost-face" style={{ width: 56, height: 56 }}>
                  <b>{i + 1}</b>
                </span>
                <div>
                  <strong>Libre</strong>
                  <small>Asiento {i + 1}</small>
                </div>
              </li>
            );
          }
          return (
            <li
              key={seat.who.callsign + i}
              className={(seat.me ? "is-me" : "") + (seat.host ? " is-host" : "")}
              style={{ ["--i" as string]: i }}
            >
              <Portrait who={seat.who} size={50} tone={seat.me ? "gold" : "steel"} />
              <div>
                <strong>
                  <PlayerName who={seat.who} />
                </strong>
                <small>
                  {seat.host && <Crown size={11} weight="fill" />}
                  {seat.host ? "Anfitrión" : seat.me ? "Tú" : "Listo"}
                </small>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mpf-room-actions">
        {view.host ? (
          <button
            type="button"
            className="mp-cta mpf-cta"
            disabled={busy || count < ROYALE_MIN}
            onClick={() => void start()}
          >
            <Play size={20} weight="fill" />
            <span>
              <strong>{busy ? "Iniciando…" : "Iniciar partida"}</strong>
              <small>
                {count < ROYALE_MIN
                  ? `Faltan pilotos · mínimo ${ROYALE_MIN}`
                  : `${count} de ${ROYALE_MAX} pilotos`}
              </small>
            </span>
          </button>
        ) : (
          <p className="mpf-hold">
            <span className="mpf-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            Esperando a que el anfitrión inicie · {count} de {ROYALE_MAX} pilotos
          </p>
        )}
        {error && <p className="mpf-error">{error}</p>}
        <button
          type="button"
          className="mp-ghost mpf-ghost"
          disabled={busy}
          onClick={() => void leave()}
        >
          <X size={16} weight="bold" />
          {view.host ? "Cerrar sala" : "Salir de la sala"}
        </button>
      </div>
    </section>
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
    <section
      className={
        "mpf-royale" +
        (me && !me.alive ? " is-out" : "") +
        (v.phase === "reveal" && me?.alive && me.lost ? " is-hit" : "") +
        (urgent ? " is-urgent" : "")
      }
    >
      <MotionLayer
        scene={duelScene}
        params={{
          lead: 0,
          streak: Math.min(9, v.round),
          urgent,
          storm: false,
        }}
        className="is-back is-fixed"
      />
      <header className="mpf-royale-top">
        <div className="mpf-royale-mode">
          <span className="mpf-chip">Battle Royale</span>
          <strong>{modeTitle(info.queue)}</strong>
        </div>
        <div
          className={"mpf-clock" + (urgent ? " is-urgent" : "")}
          role="timer"
          aria-label={prestart ? `Empieza en ${toStart}` : `${seconds} segundos`}
        >
          <small>{prestart ? "Despegue" : `Ronda ${shown + 1}`}</small>
          <b key={prestart ? "p" : v.phase === "question" ? seconds : "r"}>
            {prestart ? toStart : v.phase === "question" ? seconds : "—"}
          </b>
          <span className="mpf-clock-bar">
            <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, ratio))})` }} />
          </span>
          <em>
            {alive} de {v.seats.length} en vuelo
          </em>
        </div>
        <button type="button" className="mpf-quitbtn" onClick={onQuit}>
          <Flag size={14} weight="duotone" />
          {me && !me.alive ? "Salir" : "Rendirse"}
        </button>
      </header>

      <ul className="mpf-pilots" style={{ ["--n" as string]: v.seats.length }}>
        {v.seats.map((s) => (
          <Pilot key={s.seat} seat={s} phase={v.phase} />
        ))}
      </ul>

      {prestart ? (
        <div className="mpf-royale-intro">
          <p className="mpf-label">Último en pie gana</p>
          <h1 key={toStart}>{toStart > 0 ? toStart : "¡Ya!"}</h1>
          <ul>
            <li style={{ ["--i" as string]: 0 }}>
              <Heart size={18} weight="fill" />
              {ROYALE_LIVES} vidas por piloto
            </li>
            <li style={{ ["--i" as string]: 1 }}>
              <HeartBreak size={18} weight="duotone" />
              Fallar o no contestar cuesta una
            </li>
            <li style={{ ["--i" as string]: 2 }}>
              <Timer size={18} weight="duotone" />
              El reloj se acorta: 20, 15 y 10 s
            </li>
          </ul>
        </div>
      ) : (
        <div className="mpf-royale-board">
          <article
            className={
              "mp-question mpf-question" +
              (settled && me?.alive ? (me.lost ? " is-wrong" : " is-right") : "") +
              (eliminatedNow ? " is-wrong" : "")
            }
            key={shown}
          >
            <p className="mpf-label">
              {me && !me.alive && !eliminatedNow && <Eye size={13} weight="duotone" />}
              Ronda {shown + 1} · {v.limit / 1000} s por pregunta
            </p>
            <h2>{question?.text ?? "Cargando pregunta…"}</h2>
            <div className="mp-options">
              {(question?.options ?? []).map((text, i) => {
                const state =
                  settled && v.reveal
                    ? i === v.reveal.correctIndex
                      ? "right"
                      : i === myChoice
                        ? "wrong"
                        : "dim"
                    : myChoice === i
                      ? "picked"
                      : "idle";
                return (
                  <button
                    key={i}
                    type="button"
                    className="mp-option"
                    data-state={state}
                    disabled={!canAnswer}
                    style={{ ["--pos" as string]: i }}
                    onClick={() => void submit(i)}
                  >
                    <kbd>{LETTERS[i]}</kbd>
                    <span>{text}</span>
                    {state === "right" && <Check size={20} weight="bold" />}
                    {state === "wrong" && <X size={20} weight="bold" />}
                  </button>
                );
              })}
            </div>
          </article>
          <aside className={`mpf-status is-${status.tone}`} key={`${stamp}:${status.tone}`}>
            <span className="mpf-status-icon">
              {status.tone === "bad" && <HeartBreak size={24} weight="duotone" />}
              {status.tone === "good" && <Check size={24} weight="bold" />}
              {status.tone === "spec" && <Eye size={24} weight="duotone" />}
              {status.tone === "gold" && <Check size={24} weight="bold" />}
              {status.tone === "idle" && <Timer size={24} weight="duotone" />}
            </span>
            <div>
              <strong>{status.title}</strong>
              <small>{status.detail}</small>
            </div>
            {me?.alive && <Lives lives={me.lives} size={18} />}
          </aside>
        </div>
      )}

      {toast && (
        <div key={toast.key} className="mp-toast is-bad" role="status">
          {toast.text}
        </div>
      )}
      <i className="mp-vignette" aria-hidden="true" />
    </section>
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
    <section
      className={
        "mpf-result is-royale " + (won ? "is-win" : data.place === 2 ? "is-draw" : "is-loss")
      }
    >
      <i className="mpf-mood" aria-hidden="true" />
      <i className="mpf-hatch" aria-hidden="true" />
      <Sky mood={mood} />
      <MotionLayer scene={resultScene} params={{ outcome: mood }} />
      <div className="mpf-result-body">
        <HeroWord
          word={title}
          eyebrow={
            <>
              <span className="mpf-chip">Battle Royale</span>
              {modeTitle(info.queue)}
            </>
          }
        >
          <p className="mpf-result-reason">{reason}</p>
        </HeroWord>

        <ol className="mpf-standings">
          {rows.map((r, i) => (
            <li
              key={r.seat}
              className={(r.me ? "is-me" : "") + (r.place === 1 ? " is-first" : "")}
              style={{ ["--i" as string]: i }}
            >
              <b className="mpf-standings-place">
                {r.place === 1 && <Sparks count={10} />}
                {r.place === 1 ? <Crown size={20} weight="fill" /> : r.place}
              </b>
              <Portrait
                who={who(r.seat, r)}
                size={40}
                tone={r.place === 1 ? "gold" : r.me ? "steel" : "mute"}
              />
              <div className="mpf-standings-id">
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
              <span className="mpf-standings-ok">
                {r.ok}
                <small>{r.ok === 1 ? "acierto" : "aciertos"}</small>
              </span>
            </li>
          ))}
        </ol>

        <p className="mpf-note">Partida amistosa: no mueve tu rango ni tu RR.</p>
        <footer className="mpf-result-foot">
          <button type="button" className="mp-cta mpf-cta" onClick={onExit}>
            <span>
              <strong>Volver al lobby</strong>
              <small>Arma otra sala</small>
            </span>
            <ArrowRight size={20} weight="bold" />
          </button>
        </footer>
      </div>
    </section>
  );
}
