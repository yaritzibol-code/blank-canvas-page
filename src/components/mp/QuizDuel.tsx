import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Fire, Flag, Lightning, ShieldCheck, X } from "@phosphor-icons/react";
import {
  MP_INVENTORY,
  MP_POWER_LADDER,
  MP_RUSH_MS,
  MP_POWERS,
  queueDef,
  type MpDuelView,
  type MpIdentity,
  type MpMatchInfo,
  type MpPowerId,
  type MpSync,
} from "@/lib/mp/shared";
import { PowerOutgoing, PowerTakeover, usePowerFx } from "./PowerFx";
import { MpAvatar, POWER_ICON, PlayerName, RankLine, play, useTicker } from "./pieces";
import type { MatchApi } from "./use-match";

const LETTERS = ["A", "B", "C", "D", "E", "F"];
const POWER_KEYS = ["Q", "W", "E"];

interface View {
  idx: number;
  qStart: number;
  limit: number;
  fx: MpPowerId | null;
}

interface Reveal {
  idx: number;
  choice: number;
  correctIndex: number;
  correct: boolean;
}

function viewOf(d: MpDuelView): View {
  return { idx: d.idx, qStart: d.qStart, limit: d.limit, fx: d.fx };
}

function Plate({
  who,
  duel,
  side,
  total,
  fxKinds,
  now,
}: {
  who: MpIdentity;
  duel: MpDuelView;
  side: "me" | "opp";
  total: number;
  fxKinds: string[];
  now: number;
}) {
  const last = duel.log.slice(-6).split("");
  return (
    <div
      className={
        `mp-plate is-${side}` +
        (duel.shield ? " has-shield" : "") +
        (fxKinds.includes(side === "me" ? "shield-me" : "shield-opp") ? " is-shielding" : "") +
        (side === "opp" && fxKinds.includes("impact") ? " is-hit" : "")
      }
    >
      <span className="mp-plate-avatar">
        <MpAvatar who={who} size={54} ring />
        {duel.shield && (
          <i className="mp-plate-shield" aria-label="Escudo activo">
            <ShieldCheck size={18} weight="fill" />
          </i>
        )}
      </span>
      <span className="mp-plate-id">
        <small className="mp-eyebrow">{side === "me" ? "TÚ" : "RIVAL"}</small>
        <strong>
          <PlayerName who={who} />
        </strong>
        <RankLine rp={who.rp} size={22} />
      </span>
      <span className="mp-plate-score">
        <b key={duel.ok}>{duel.ok}</b>
        <small>
          {duel.ko
            ? "DERRIBADO"
            : duel.done
              ? "TERMINÓ"
              : `${Math.min(duel.idx + 1, total)}/${total}`}
        </small>
      </span>
      <span className="mp-plate-meta">
        <span className="mp-plate-log" aria-hidden="true">
          {last.map((c, i) => (
            <i key={`${duel.log.length - last.length + i}`} data-r={c} />
          ))}
        </span>
        {duel.streak >= 2 && (
          <span className="mp-plate-streak">
            <Fire size={14} weight="fill" />
            {duel.streak}
          </span>
        )}
        {duel.vis.map((v) => {
          const Glyph = POWER_ICON[v.id];
          return (
            <span
              key={v.id}
              className="mp-plate-fx"
              style={{ ["--mp-power" as string]: MP_POWERS[v.id].color }}
            >
              <Glyph size={13} weight="fill" />
              {Math.max(0, Math.ceil((v.until - now) / 1000))}s
            </span>
          );
        })}
        {(duel.fx || duel.pending.length > 0) &&
          [...new Set([...(duel.fx ? [duel.fx] : []), ...duel.pending])].map((id) => {
            const Glyph = POWER_ICON[id];
            return (
              <span
                key={id}
                className="mp-plate-fx"
                style={{ ["--mp-power" as string]: MP_POWERS[id].color }}
              >
                <Glyph size={13} weight="fill" />
              </span>
            );
          })}
      </span>
    </div>
  );
}

export function QuizDuel({ info, sync, api }: { info: MpMatchInfo; sync: MpSync; api: MatchApi }) {
  const duel = sync.duel!;
  const me = duel.me;
  const opp = duel.opp;
  const total = info.total;
  const questions = info.questions ?? [];
  const def = queueDef(info.queue);
  useTicker(true, 100);
  const now = api.serverNow();

  const [view, setView] = useState<View>(() => viewOf(me));
  const [pick, setPick] = useState<number | null>(null);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [toast, setToast] = useState<{
    key: number;
    text: string;
    tone: "good" | "bad" | "gold";
  } | null>(null);
  const [order, setOrder] = useState<number[]>([]);
  const [call, setCall] = useState<{ key: number; power: MpPowerId } | null>(null);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const holding = useRef(false);
  const latest = useRef(me);
  latest.current = me;
  const sent = useRef(-1);
  const answered = useRef(-1);
  const lastTick = useRef(-1);
  const fx = usePowerFx(sync.events, info.slot);
  const fxKinds = fx.map((f) => f.kind);

  const flash = useCallback((text: string, tone: "good" | "bad" | "gold") => {
    setToast({ key: Date.now(), text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 1500);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (holding.current) return;
    if (me.idx !== view.idx || me.qStart !== view.qStart || me.limit !== view.limit) {
      if (me.idx > view.idx && answered.current < view.idx && sent.current < view.idx && !me.done) {
        flash(me.log.endsWith("x") ? "Windshear: pregunta perdida" : "Tiempo agotado", "bad");
        play("timeout");
      }
      setView(viewOf(me));
      setPick(null);
      setReveal(null);
    }
  }, [me, view, flash]);

  const question = questions[view.idx];
  const optionCount = question?.options.length ?? 0;
  const stormy = me.vis.some((v) => v.id === "tormenta" && v.until > now);
  const shaking = stormy || me.vis.some((v) => v.id === "turbulencia" && v.until > now);
  const foggy = stormy || me.vis.some((v) => v.id === "niebla" && v.until > now);

  useEffect(() => {
    if (!call) return;
    const t = window.setTimeout(() => setCall(null), 2300);
    return () => window.clearTimeout(t);
  }, [call]);

  useEffect(() => {
    setOrder(Array.from({ length: optionCount }, (_, i) => i));
  }, [view.idx, optionCount]);

  useEffect(() => {
    if (!shaking || optionCount < 2) return;
    const mix = () =>
      setOrder((prev) => {
        const next = [
          ...(prev.length === optionCount
            ? prev
            : Array.from({ length: optionCount }, (_, i) => i)),
        ];
        for (let i = next.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [next[i], next[j]] = [next[j]!, next[i]!];
        }
        if (next.every((v, i) => v === prev[i])) next.reverse();
        return next;
      });
    mix();
    const t = window.setInterval(mix, 1500);
    return () => window.clearInterval(t);
  }, [shaking, optionCount]);

  const submit = useCallback(
    async (choice: number) => {
      if (sent.current >= view.idx || me.done) return;
      sent.current = view.idx;
      const idx = view.idx;
      setPick(choice);
      if (choice >= 0) play("ui_select", 0.8);
      const r = await api.answer(idx, choice);
      if (!r || !r.accepted) {
        setPick(null);
        if (!r || latest.current.idx === idx) sent.current = idx - 1;
        return;
      }
      answered.current = idx;
      holding.current = true;
      setReveal({ idx, choice, correctIndex: r.correctIndex, correct: r.correct });
      if (choice < 0) {
        flash("Tiempo agotado", "bad");
        play("timeout");
      } else if (r.correct) {
        play("correct");
        if (r.earned && MP_POWERS[r.earned].big) {
          setCall({ key: Date.now(), power: r.earned });
          window.setTimeout(() => play("level_up", 1, 0.8), 150);
          window.setTimeout(() => play("solved", 1), 420);
        } else if (r.earned) {
          flash(`Powerup: ${MP_POWERS[r.earned].label}`, "gold");
          window.setTimeout(() => play("level_up", 0.9), 180);
        } else if (r.sync.duel && r.sync.duel.me.streak >= 3) {
          play("streak", 0.7);
        }
      } else {
        play("wrong");
      }
      window.setTimeout(
        () => {
          holding.current = false;
          setView(viewOf(latest.current));
          setPick(null);
          setReveal(null);
        },
        choice < 0 ? 380 : 620,
      );
    },
    [api, view.idx, me.done, flash],
  );

  const remaining = Math.min(view.limit, Math.max(0, view.qStart + view.limit - now));
  const started = now >= view.qStart;
  const frozen = pick !== null || reveal !== null || me.done;

  useEffect(() => {
    if (frozen || !started || remaining > 0) return;
    void submit(-1);
  }, [frozen, started, remaining, submit]);

  const seconds = Math.ceil(remaining / 1000);
  useEffect(() => {
    if (frozen || !started) return;
    if (seconds <= 5 && seconds >= 1 && lastTick.current !== view.idx * 100 + seconds) {
      lastTick.current = view.idx * 100 + seconds;
      const hot = view.fx === "falla" || view.fx === "descompresion";
      play("count_tick", hot ? 1 : 0.6, hot ? 1.3 : 1);
    }
  }, [seconds, frozen, started, view.idx, view.fx]);

  const firePower = useCallback(
    (id: MpPowerId | undefined) => {
      if (!id || me.done) return;
      play("ui_confirm");
      void api.power(id);
    },
    [api, me.done],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const k = e.key.toUpperCase();
      const slot = POWER_KEYS.indexOf(k);
      if (slot >= 0) {
        e.preventDefault();
        firePower(latest.current.inv[slot]);
        return;
      }
      if (frozen) return;
      let pos = LETTERS.indexOf(k);
      if (pos < 0 && /^[1-6]$/.test(k)) pos = Number(k) - 1;
      if (pos >= 0 && pos < order.length) {
        e.preventDefault();
        void submit(order[pos]!);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [frozen, order, submit, firePower]);

  const ratio = view.limit > 0 ? remaining / view.limit : 0;
  const urgent = seconds <= 5;
  const nextPower = useMemo(
    () => MP_POWER_LADDER.find((id) => MP_POWERS[id].streak > me.ladder) ?? null,
    [me.ladder],
  );
  const prevMark = MP_POWER_LADDER.reduce(
    (acc, id) => (MP_POWERS[id].streak <= me.ladder ? Math.max(acc, MP_POWERS[id].streak) : acc),
    0,
  );
  const CIRC = 2 * Math.PI * 44;

  return (
    <section
      className={
        "mp-duel" +
        (shaking ? " is-shaking" : "") +
        (stormy ? " is-storm" : "") +
        (me.rush && !me.done ? " is-rush" : "") +
        (view.fx === "falla" && !me.done ? " is-mayday" : "") +
        (view.fx === "descompresion" && !me.done ? " is-decomp" : "") +
        (view.fx === "combustible" && !me.done ? " is-bingo" : "")
      }
    >
      <header className="mp-duel-top">
        <div className="mp-duel-mode">
          <span className="mp-tag">{info.ranked ? "RANKED" : "AMISTOSO"}</span>
          <strong>{def?.title}</strong>
          {me.rush && !me.done && (
            <span className="mp-rush">
              <Lightning size={13} weight="fill" />
              SPRINT FINAL · {MP_RUSH_MS / 1000} s
            </span>
          )}
        </div>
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
      </header>

      <div className="mp-hud">
        <Plate who={info.me} duel={me} side="me" total={total} fxKinds={fxKinds} now={now} />
        <div className="mp-hud-center">
          <div
            className={
              "mp-timer" + (urgent && !frozen ? " is-urgent" : "") + (frozen ? " is-frozen" : "")
            }
            role="timer"
            aria-label={`${seconds} segundos`}
          >
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <circle className="mp-timer-track" cx="50" cy="50" r="44" />
              <circle
                className="mp-timer-arc"
                cx="50"
                cy="50"
                r="44"
                strokeDasharray={CIRC}
                strokeDashoffset={CIRC * (1 - Math.max(0, Math.min(1, me.done ? 0 : ratio)))}
              />
            </svg>
            <b>{me.done ? "—" : seconds}</b>
            {view.fx && !me.done && <small>{MP_POWERS[view.fx].call}</small>}
          </div>
        </div>
        <Plate who={info.opp!} duel={opp} side="opp" total={total} fxKinds={fxKinds} now={now} />
        <div className="mp-race" aria-hidden="true">
          <span className="is-me">
            <i style={{ width: `${(Math.min(me.idx, total) / total) * 100}%` }} />
          </span>
          <span className="is-opp">
            <i style={{ width: `${(Math.min(opp.idx, total) / total) * 100}%` }} />
          </span>
        </div>
      </div>

      {me.done ? (
        <div className="mp-wait">
          <i className="mp-wait-pulse" aria-hidden="true" />
          <p className="mp-eyebrow">{me.ko ? "TE DERRIBARON" : "CUESTIONARIO ENTREGADO"}</p>
          <h2>{me.ko ? `Te quedas con ${me.ok} correctas` : `${me.ok} de ${total} correctas`}</h2>
          <p>
            {me.ko ? (
              <>
                <PlayerName who={info.opp!} /> lleva {opp.ok}. Si no supera tu marca, el duelo es
                tuyo.
              </>
            ) : (
              <>
                Esperando a que <PlayerName who={info.opp!} /> termine: va en la pregunta{" "}
                {Math.min(opp.idx + 1, total)} con {opp.ok} correctas.
              </>
            )}{" "}
            Sprint final: le quedan {MP_RUSH_MS / 1000} s por pregunta.
          </p>
          <span className="mp-wait-bar">
            <i style={{ width: `${(Math.min(opp.idx, total) / total) * 100}%` }} />
          </span>
        </div>
      ) : (
        <div className="mp-board">
          <article
            className={"mp-question" + (reveal ? (reveal.correct ? " is-right" : " is-wrong") : "")}
            key={view.idx}
          >
            <p className="mp-eyebrow">
              PREGUNTA {view.idx + 1} DE {total}
            </p>
            <h2>{question?.text ?? "Cargando pregunta…"}</h2>
            <div className="mp-options">
              {order.map((orig, pos) => {
                const state = reveal
                  ? orig === reveal.correctIndex
                    ? "right"
                    : orig === reveal.choice
                      ? "wrong"
                      : "dim"
                  : pick === orig
                    ? "picked"
                    : "idle";
                return (
                  <button
                    key={orig}
                    type="button"
                    className="mp-option"
                    data-state={state}
                    disabled={frozen}
                    style={{ ["--pos" as string]: pos }}
                    onClick={() => void submit(orig)}
                  >
                    <kbd>{LETTERS[pos]}</kbd>
                    <span>{question?.options[orig]}</span>
                    {state === "right" && <Check size={20} weight="bold" />}
                    {state === "wrong" && <X size={20} weight="bold" />}
                  </button>
                );
              })}
            </div>
            {foggy && (
              <div className="mp-fog" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
            )}
            {stormy && <i className="mp-lightning" aria-hidden="true" />}
          </article>

          <aside className="mp-arsenal">
            <p className="mp-eyebrow">RACHA · {me.streak}</p>
            <div className="mp-streaks" aria-label={`Racha activa de ${me.ladder}`}>
              {MP_POWER_LADDER.map((id) => {
                const p = MP_POWERS[id];
                const Glyph = POWER_ICON[id];
                const on = me.ladder >= p.streak;
                const next = id === nextPower;
                const fill = on
                  ? 1
                  : next
                    ? (me.ladder - prevMark) / Math.max(1, p.streak - prevMark)
                    : 0;
                return (
                  <span
                    key={id}
                    className={
                      "mp-streak-node" +
                      (on ? " is-on" : "") +
                      (next ? " is-next" : "") +
                      (p.big ? " is-big" : "")
                    }
                    style={{ ["--mp-power" as string]: p.color, ["--fill" as string]: fill }}
                    title={`${p.label}: racha de ${p.streak}`}
                  >
                    <b>
                      <Glyph size={14} weight="fill" />
                    </b>
                    <small>{p.streak}</small>
                  </span>
                );
              })}
            </div>
            {nextPower && (
              <p className="mp-streak-next">
                Siguiente: <b>{MP_POWERS[nextPower].label}</b> · faltan{" "}
                {MP_POWERS[nextPower].streak - me.ladder}
              </p>
            )}
            <p className="mp-eyebrow">POWERUPS</p>
            <div className="mp-dock">
              {Array.from({ length: MP_INVENTORY }, (_, i) => {
                const id = me.inv[i];
                if (!id) {
                  return (
                    <span key={`e${i}`} className="mp-slot is-empty">
                      <kbd>{POWER_KEYS[i]}</kbd>
                    </span>
                  );
                }
                const Glyph = POWER_ICON[id];
                const p = MP_POWERS[id];
                return (
                  <button
                    key={`${id}${i}`}
                    type="button"
                    className="mp-slot"
                    style={{ ["--mp-power" as string]: p.color }}
                    onClick={() => firePower(id)}
                    title={p.detail}
                  >
                    <i className="mp-slot-glow" aria-hidden="true" />
                    <Glyph size={30} weight="duotone" />
                    <strong>{p.label}</strong>
                    <small>{p.type === "shield" ? "Activar" : "Enviar"}</small>
                    <kbd>{POWER_KEYS[i]}</kbd>
                  </button>
                );
              })}
            </div>
          </aside>
        </div>
      )}

      {toast && (
        <div key={toast.key} className={`mp-toast is-${toast.tone}`} role="status">
          {toast.text}
        </div>
      )}
      {call && (
        <div
          key={call.key}
          className="mp-streak-call"
          style={{ ["--mp-power" as string]: MP_POWERS[call.power].color }}
          role="status"
        >
          <i aria-hidden="true" />
          <small>RACHA DE {MP_POWERS[call.power].streak}</small>
          <strong>{MP_POWERS[call.power].label}</strong>
          <em>Lista para lanzar</em>
        </div>
      )}
      <PowerOutgoing items={fx} />
      <PowerTakeover items={fx} rival={info.opp!.display} />
      <i className="mp-vignette" aria-hidden="true" />
    </section>
  );
}
