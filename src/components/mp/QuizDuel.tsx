import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Fire, Lightning, ShieldCheck, X } from "@phosphor-icons/react";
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
import { Brackets, Console } from "./Console";
import { PowerOutgoing, PowerTakeover, usePowerFx } from "./PowerFx";
import { QuizSpectate } from "./Spectate";
import { MotionLayer, type MotionHandle } from "./motion/MotionLayer";
import { burstScene, duelScene } from "./motion/scenes";
import { MpAvatar, POWER_ICON, PlayerName, RankLine, play, useTicker } from "./pieces";
import type { MatchApi } from "./use-match";
import "./mp.css";
import "./mp-console.css";
import "./mp-fx.css";

const LETTERS = ["A", "B", "C", "D", "E", "F"];
const POWER_KEYS = ["Q", "W", "E"];

const OPTION = {
  idle: "",
  picked: " is-selected",
  right: " is-correct",
  wrong: " is-wrong",
  dim: " is-dim",
} as const;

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
  const progress = (Math.min(duel.idx, total) / Math.max(1, total)) * 100;
  return (
    <div
      className={
        `mpp-plate is-${side}` +
        (duel.shield ? " has-shield" : "") +
        (fxKinds.includes(side === "me" ? "shield-me" : "shield-opp") ? " is-shielding" : "") +
        (side === "opp" && fxKinds.includes("impact") ? " is-hit" : "") +
        (duel.ko ? " is-ko" : "")
      }
    >
      <span className="mpp-plate-avatar">
        <MpAvatar who={who} size={52} ring />
        {duel.shield && (
          <i className="mpp-plate-shield" aria-label="Escudo activo">
            <ShieldCheck size={14} weight="fill" />
          </i>
        )}
      </span>
      <span className="mpp-plate-id">
        <small className="mpc-eyebrow">{side === "me" ? "Tú" : "Rival"}</small>
        <strong>
          <PlayerName who={who} />
        </strong>
        <RankLine rp={who.rp} size={20} placed={who.placed} />
      </span>
      <span className="mpp-plate-score">
        <b key={duel.ok}>{duel.ok}</b>
        <small>
          {duel.ko
            ? "DERRIBADO"
            : duel.done
              ? "TERMINÓ"
              : `${Math.min(duel.idx + 1, total)}/${total}`}
        </small>
      </span>
      <span className="mpp-plate-meta">
        <span className="mpp-plate-log" aria-hidden="true">
          {last.map((c, i) => (
            <i key={`${duel.log.length - last.length + i}`} data-r={c} />
          ))}
        </span>
        {duel.streak >= 2 && (
          <span className="mpp-plate-streak" key={`s${duel.streak}`}>
            <Fire size={12} weight="fill" />
            {duel.streak}
          </span>
        )}
        {duel.vis.map((v) => {
          const Glyph = POWER_ICON[v.id];
          return (
            <span
              key={v.id}
              className="mpp-plate-fx"
              style={{ ["--c" as string]: MP_POWERS[v.id].color }}
            >
              <Glyph size={12} weight="fill" />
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
                className="mpp-plate-fx"
                style={{ ["--c" as string]: MP_POWERS[id].color }}
              >
                <Glyph size={12} weight="fill" />
              </span>
            );
          })}
      </span>
      <span className="mpp-plate-race" aria-hidden="true">
        <i style={{ transform: `scaleX(${progress / 100})` }} />
      </span>
    </div>
  );
}

export function QuizDuel({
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
        if (r.earned) play("mp_earn");
        if (r.earned && MP_POWERS[r.earned].big) {
          setCall({ key: Date.now(), power: r.earned });
          window.setTimeout(() => play("level_up", 0.8, 0.8), 260);
        } else if (r.earned) {
          flash(`Powerup: ${MP_POWERS[r.earned].label}`, "gold");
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

  const motion = useRef<MotionHandle>(null);
  const spot = useCallback((selector: string) => {
    const r = document.querySelector(selector)?.getBoundingClientRect();
    return r && r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  }, []);
  useEffect(() => {
    if (!reveal) return;
    const from = spot(`.mpp-opt[data-state="${reveal.correct ? "right" : "wrong"}"]`);
    if (!from) return;
    if (!reveal.correct) {
      motion.current?.hit({ name: "wrong", ...from });
      return;
    }
    const to = spot(".mpp-plate.is-me .mpp-plate-score b");
    const run = latest.current.streak;
    motion.current?.hit({
      name: "right",
      ...from,
      tx: to?.x,
      ty: to?.y,
      color: run >= 3 ? "#ebd6a2" : "#7fe3b4",
      power: Math.min(2, 0.9 + run * 0.08),
    });
  }, [reveal, spot]);
  const rivalOk = useRef(opp.ok);
  useEffect(() => {
    if (opp.ok > rivalOk.current) {
      const p = spot(".mpp-plate.is-opp .mpp-plate-score b");
      if (p) motion.current?.hit({ name: "rival", ...p, color: "#5fd4e6", power: 0.7 });
    }
    rivalOk.current = opp.ok;
  }, [opp.ok, spot]);

  const struck = fx.filter((f) => f.kind === "in").at(-1) ?? null;
  const struckBig = !!struck && !struck.blocked && MP_POWERS[struck.power].big;

  return (
    <div
      className={
        "mpc-wrap mpp-duel" +
        (shaking ? " is-shaking" : "") +
        (stormy ? " is-storm" : "") +
        (foggy ? " is-foggy" : "") +
        (me.rush && !me.done ? " is-rush" : "") +
        (view.fx === "falla" && !me.done ? " is-mayday" : "") +
        (view.fx === "descompresion" && !me.done ? " is-decomp" : "") +
        (view.fx === "combustible" && !me.done ? " is-bingo" : "") +
        (struck
          ? struck.blocked
            ? " is-guarded"
            : struckBig
              ? " is-struck-big"
              : " is-struck"
          : "")
      }
    >
      <MotionLayer
        scene={duelScene}
        params={{
          lead: me.ok - opp.ok,
          streak: me.streak,
          urgent: urgent && !frozen,
          storm: stormy,
        }}
        className="is-back is-fixed"
      />
      <MotionLayer scene={burstScene} params={null} handle={motion} className="is-front" />
      <Console
        className="is-wide"
        title={def?.title ?? "Duelo"}
        badge={
          me.done ? "Esperando a tu rival" : `Pregunta ${Math.min(view.idx + 1, total)} de ${total}`
        }
        right={
          <>
            {me.rush && !me.done && (
              <span className="ax-mode-chip mpc-rush">
                <Lightning size={12} weight="fill" />
                Sprint · {MP_RUSH_MS / 1000} s
              </span>
            )}
            <span className="ax-mode-chip">{info.ranked ? "Ranked" : "Amistoso"}</span>
          </>
        }
        onQuit={onQuit}
        quitLabel={me.done ? "Salir" : "Rendirse"}
        bare
        hud={
          <div className="mpp-hud">
            <Plate who={info.me} duel={me} side="me" total={total} fxKinds={fxKinds} now={now} />
            <div
              className={
                "mpp-clock" + (urgent && !frozen ? " is-urgent" : "") + (frozen ? " is-frozen" : "")
              }
              role="timer"
              aria-label={`${seconds} segundos`}
              style={
                view.fx && !me.done ? { ["--c" as string]: MP_POWERS[view.fx].color } : undefined
              }
            >
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle className="mpp-clock-track" cx="50" cy="50" r="44" />
                <circle
                  className="mpp-clock-arc"
                  cx="50"
                  cy="50"
                  r="44"
                  strokeDasharray={CIRC}
                  strokeDashoffset={CIRC * (1 - Math.max(0, Math.min(1, me.done ? 0 : ratio)))}
                />
              </svg>
              <b key={urgent && !frozen ? seconds : "n"}>{me.done ? "—" : seconds}</b>
              {view.fx && !me.done && <small>{MP_POWERS[view.fx].call}</small>}
            </div>
            <Plate
              who={info.opp!}
              duel={opp}
              side="opp"
              total={total}
              fxKinds={fxKinds}
              now={now}
            />
          </div>
        }
      >
        {me.done ? (
          <QuizSpectate me={me} opp={opp} who={info.opp!} total={total} />
        ) : (
          <div className="mpp-board">
            <article
              className={
                "ax-screen mpc-screen mpp-q" +
                (reveal ? (reveal.correct ? " is-right" : " is-wrong") : "")
              }
              key={view.idx}
            >
              <Brackets />
              <span className="ax-tag">Cuestionario</span>
              <h2 className="ax-question">{question?.text ?? "Cargando pregunta…"}</h2>
              <div className="ax-options mpp-opts">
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
                      className={"ax-option mpp-opt" + OPTION[state]}
                      data-state={state}
                      disabled={frozen}
                      style={{ ["--pos" as string]: pos }}
                      onClick={() => void submit(orig)}
                    >
                      <span className="ax-option-letter">{LETTERS[pos]}</span>
                      <span className="ax-option-text">{question?.options[orig]}</span>
                      {state === "right" && <Check size={18} weight="bold" />}
                      {state === "wrong" && <X size={18} weight="bold" />}
                    </button>
                  );
                })}
              </div>
              {foggy && (
                <div className="mpp-fog" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </div>
              )}
              {stormy && <i className="mpp-q-lightning" aria-hidden="true" />}
            </article>

            <aside className="mpc-panel mpp-arsenal">
              <div className="mpp-ladder-head">
                <p className="mpc-eyebrow">Racha</p>
                <b key={me.streak}>{me.streak}</b>
                {nextPower && (
                  <p className="mpp-ladder-next">
                    Siguiente: <b>{MP_POWERS[nextPower].label}</b> · faltan{" "}
                    {MP_POWERS[nextPower].streak - me.ladder}
                  </p>
                )}
              </div>
              <div className="mpp-ladder" aria-label={`Racha activa de ${me.ladder}`}>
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
                        "mpp-node" +
                        (on ? " is-on" : "") +
                        (next ? " is-next" : "") +
                        (p.big ? " is-big" : "")
                      }
                      style={{ ["--c" as string]: p.color, ["--fill" as string]: fill }}
                      title={`${p.label}: racha de ${p.streak}`}
                    >
                      <b>
                        <Glyph size={13} weight="fill" />
                      </b>
                      <small>{p.streak}</small>
                    </span>
                  );
                })}
              </div>
              <p className="mpc-eyebrow mpp-dock-label">Powerups</p>
              <div className="mpp-dock">
                {Array.from({ length: MP_INVENTORY }, (_, i) => {
                  const id = me.inv[i];
                  if (!id) {
                    return (
                      <span key={`e${i}`} className="mpp-slot is-empty">
                        <kbd>{POWER_KEYS[i]}</kbd>
                        <small>Vacío</small>
                      </span>
                    );
                  }
                  const Glyph = POWER_ICON[id];
                  const p = MP_POWERS[id];
                  return (
                    <button
                      key={`${id}${i}`}
                      type="button"
                      className={"mpp-slot" + (p.big ? " is-big" : "")}
                      style={{ ["--c" as string]: p.color }}
                      onClick={() => firePower(id)}
                      title={p.detail}
                    >
                      <span className="mpp-slot-icon">
                        <Glyph size={26} weight="duotone" />
                      </span>
                      <span className="mpp-slot-copy">
                        <strong>{p.label}</strong>
                        <small>{p.type === "shield" ? "Activar" : "Enviar"}</small>
                      </span>
                      <kbd>{POWER_KEYS[i]}</kbd>
                    </button>
                  );
                })}
              </div>
            </aside>
          </div>
        )}
      </Console>

      {toast && (
        <div key={toast.key} className={`mpp-toast is-${toast.tone}`} role="status">
          <span>{toast.text}</span>
        </div>
      )}
      {call && (
        <div
          key={call.key}
          className="mpp-ult"
          style={{ ["--c" as string]: MP_POWERS[call.power].color }}
          role="status"
        >
          <span className="mpp-ult-icon" aria-hidden="true">
            {(() => {
              const Glyph = POWER_ICON[call.power];
              return <Glyph size={34} weight="duotone" />;
            })()}
          </span>
          <span className="mpp-ult-copy">
            <small>RACHA DE {MP_POWERS[call.power].streak}</small>
            <strong>{MP_POWERS[call.power].label}</strong>
            <em>Lista para lanzar</em>
          </span>
        </div>
      )}
      <PowerOutgoing items={fx} />
      <PowerTakeover items={fx} rival={info.opp!.display} />
      <i className="mpp-vignette" aria-hidden="true" />
    </div>
  );
}
