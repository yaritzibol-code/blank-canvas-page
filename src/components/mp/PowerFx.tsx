import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { ShieldCheck } from "@phosphor-icons/react";
import { MP_POWERS, type MpEvent, type MpPowerId } from "@/lib/mp/shared";
import { POWER_ICON, Sparks, play } from "./pieces";

export interface FxItem {
  key: string;
  kind: "in" | "out" | "impact" | "shield-me" | "shield-opp";
  power: MpPowerId;
  blocked: boolean;
}

const LIFE: Record<FxItem["kind"], number> = {
  in: 2100,
  out: 1100,
  impact: 1500,
  "shield-me": 1400,
  "shield-opp": 1400,
};

export function usePowerFx(events: MpEvent[], slot: 1 | 2): FxItem[] {
  const [items, setItems] = useState<FxItem[]>([]);
  const seen = useRef<Map<number, MpEvent["outcome"]> | null>(null);
  const timers = useRef<number[]>([]);

  useEffect(
    () => () => {
      timers.current.forEach((t) => window.clearTimeout(t));
    },
    [],
  );

  useEffect(() => {
    const push = (item: FxItem, delay = 0) => {
      const start = window.setTimeout(() => {
        setItems((list) => [...list, item]);
        const end = window.setTimeout(
          () => setItems((list) => list.filter((x) => x.key !== item.key)),
          LIFE[item.kind] +
            (item.kind === "in" && !item.blocked && MP_POWERS[item.power].big ? 1300 : 0),
        );
        timers.current.push(end);
      }, delay);
      timers.current.push(start);
    };
    if (seen.current === null) {
      seen.current = new Map(events.map((e) => [e.id, e.outcome]));
      return;
    }
    for (const e of events) {
      const before = seen.current.get(e.id);
      if (before === e.outcome) continue;
      seen.current.set(e.id, e.outcome);
      const blocked = e.outcome === "blocked";
      if (e.from === e.to) {
        if (before !== undefined) continue;
        push({
          key: `s${e.id}`,
          kind: e.from === slot ? "shield-me" : "shield-opp",
          power: e.power,
          blocked: false,
        });
        play("pickup", 0.9);
        continue;
      }
      if (e.to === slot) {
        if (e.outcome === "pending") continue;
        push({ key: `i${e.id}`, kind: "in", power: e.power, blocked });
        if (blocked) {
          play("place", 1);
        } else {
          play("alert", 1);
          if (e.power === "niebla") play("freeze", 0.8);
          if (e.power === "turbulencia") play("whoosh", 1, 0.7);
          if (e.power === "combustible") play("timer_warning", 0.9);
          if (e.power === "falla") play("collision", 0.9);
          if (e.power === "tormenta") {
            play("collision", 1, 0.7);
            play("freeze", 0.9);
          }
          if (e.power === "descompresion") play("timer_warning", 1, 1.2);
          if (e.power === "cizalladura") {
            play("whoosh", 1, 0.5);
            play("wrong", 0.9);
          }
          if (e.power === "derribo") {
            play("collision", 1, 0.55);
            play("result_low", 0.9);
          }
        }
        continue;
      }
      if (before === undefined) {
        push({ key: `o${e.id}`, kind: "out", power: e.power, blocked: false });
        play("whoosh", 0.9, 1.2);
      }
      if (e.outcome !== "pending") {
        push(
          { key: `r${e.id}`, kind: "impact", power: e.power, blocked },
          before === undefined ? 750 : 0,
        );
        const t = window.setTimeout(
          () => play(blocked ? "wrong" : "collision", 0.7),
          before === undefined ? 750 : 0,
        );
        timers.current.push(t);
      }
    }
  }, [events, slot]);

  return items;
}

export function PowerTakeover({ items, rival }: { items: FxItem[]; rival: string }) {
  const incoming = items.filter((i) => i.kind === "in");
  const top = incoming[incoming.length - 1];
  if (!top) return null;
  const def = MP_POWERS[top.power];
  const Glyph = top.blocked ? ShieldCheck : POWER_ICON[top.power];
  return (
    <div
      key={top.key}
      className={
        "mp-takeover" +
        (top.blocked ? " is-blocked" : "") +
        (def.big && !top.blocked ? " is-big" : "")
      }
      data-power={top.power}
      style={{ ["--mp-power" as string]: top.blocked ? MP_POWERS.escudo.color : def.color }}
      role="alert"
    >
      <i className="mp-takeover-flash" aria-hidden="true" />
      <i className="mp-takeover-stripes is-top" aria-hidden="true" />
      <i className="mp-takeover-stripes is-bottom" aria-hidden="true" />
      {def.big && !top.blocked && (
        <>
          <i className="mp-takeover-stripes is-top is-second" aria-hidden="true" />
          <i className="mp-takeover-stripes is-bottom is-second" aria-hidden="true" />
          <i className="mp-takeover-bolt" aria-hidden="true" />
        </>
      )}
      <div className="mp-takeover-plate">
        <span className="mp-takeover-icon">
          <Sparks count={12} />
          <Glyph size={58} weight="duotone" />
        </span>
        <div>
          <p className="mp-eyebrow">{top.blocked ? "ESCUDO ACTIVO" : `${rival} te envía`}</p>
          <strong>{top.blocked ? "Bloqueado" : def.call}</strong>
          <small>
            {top.blocked
              ? `Tu escudo detuvo ${def.label}.`
              : def.big
                ? `${def.label} · racha de ${def.streak}`
                : def.label}
          </small>
        </div>
      </div>
    </div>
  );
}

function center(selector: string): { x: number; y: number } | null {
  const el = document.querySelector(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

export function PowerOutgoing({ items }: { items: FxItem[] }) {
  const list = items.filter((i) => i.kind === "out" || i.kind === "impact");
  const [path, setPath] = useState<CSSProperties>({});
  const active = list.length > 0;
  useLayoutEffect(() => {
    if (!active) return;
    const from = center(".mp-dock");
    const to = center(".mp-plate.is-opp .mp-plate-avatar");
    if (!from || !to) return;
    setPath({
      ["--mp-x0" as string]: `${from.x}px`,
      ["--mp-y0" as string]: `${from.y}px`,
      ["--mp-x1" as string]: `${to.x}px`,
      ["--mp-y1" as string]: `${to.y}px`,
    });
  }, [active]);
  if (!active) return null;
  return (
    <div className="mp-outgoing" aria-live="polite" style={path}>
      {list.map((i) => {
        const def = MP_POWERS[i.power];
        const Glyph = i.kind === "impact" && i.blocked ? ShieldCheck : POWER_ICON[i.power];
        return (
          <span
            key={i.key}
            className={`mp-outgoing-item is-${i.kind}` + (i.blocked ? " is-blocked" : "")}
            style={{ ["--mp-power" as string]: def.color }}
          >
            <i className="mp-outgoing-ghost" aria-hidden="true" />
            <i className="mp-outgoing-ghost" aria-hidden="true" />
            <i className="mp-outgoing-ghost" aria-hidden="true" />
            <span className="mp-outgoing-orb">
              <Glyph size={26} weight="duotone" />
            </span>
            {i.kind === "impact" && (
              <b>{i.blocked ? "Bloqueado por su escudo" : `${def.label}: impacto`}</b>
            )}
          </span>
        );
      })}
    </div>
  );
}
