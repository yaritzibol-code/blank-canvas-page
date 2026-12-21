import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { ShieldCheck } from "@phosphor-icons/react";
import type { SfxName } from "@/lib/game-audio";
import { MP_POWERS, type MpEvent, type MpPowerId } from "@/lib/mp/shared";
import { POWER_ICON, play } from "./pieces";
import "./mp.css";
import "./mp-play.css";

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

function powerSound(id: MpPowerId): SfxName {
  return ("mp_power_" + id) as SfxName;
}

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
        const mine = e.from === slot;
        push({
          key: `s${e.id}`,
          kind: mine ? "shield-me" : "shield-opp",
          power: e.power,
          blocked: false,
        });
        play(powerSound("escudo"), mine ? 1 : 0.55);
        continue;
      }
      if (e.to === slot) {
        if (e.outcome === "pending") continue;
        push({ key: `i${e.id}`, kind: "in", power: e.power, blocked });
        play(blocked ? "mp_block" : powerSound(e.power));
        continue;
      }
      if (before === undefined) {
        push({ key: `o${e.id}`, kind: "out", power: e.power, blocked: false });
        play("mp_send");
      }
      if (e.outcome !== "pending") {
        const wait = before === undefined ? 750 : 0;
        push({ key: `r${e.id}`, kind: "impact", power: e.power, blocked }, wait);
        const t = window.setTimeout(
          () => play(blocked ? "mp_block" : powerSound(e.power), blocked ? 0.85 : 0.5),
          wait,
        );
        timers.current.push(t);
      }
    }
  }, [events, slot]);

  return items;
}

function Bolt({ d, delay }: { d: string; delay: number }) {
  return (
    <svg
      className="mpp-sig-bolt"
      viewBox="0 0 100 300"
      preserveAspectRatio="none"
      style={{ ["--d" as string]: `${delay}ms` }}
      aria-hidden="true"
    >
      <path d={d} pathLength={1} />
    </svg>
  );
}

function Signature({ power }: { power: MpPowerId }) {
  if (power === "niebla") {
    return (
      <span className="mpp-sig mpp-sig-fog" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
    );
  }
  if (power === "turbulencia") {
    return (
      <span className="mpp-sig mpp-sig-wind" aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => (
          <i
            key={i}
            style={{
              ["--y" as string]: `${8 + ((i * 37) % 86)}%`,
              ["--d" as string]: `${(i * 70) % 420}ms`,
              ["--w" as string]: `${28 + ((i * 23) % 40)}vw`,
            }}
          />
        ))}
      </span>
    );
  }
  if (power === "combustible") {
    return (
      <span className="mpp-sig mpp-sig-gauge" aria-hidden="true">
        <svg viewBox="0 0 200 120">
          <path className="mpp-gauge-arc" d="M20 105 A80 80 0 0 1 180 105" pathLength={1} />
          <path className="mpp-gauge-red" d="M20 105 A80 80 0 0 1 44 48" pathLength={1} />
          {Array.from({ length: 9 }, (_, i) => {
            const a = Math.PI - (Math.PI * i) / 8;
            const x1 = 100 + Math.cos(a) * 70;
            const y1 = 105 - Math.sin(a) * 70;
            const x2 = 100 + Math.cos(a) * 80;
            const y2 = 105 - Math.sin(a) * 80;
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />;
          })}
          <text x="14" y="98">
            E
          </text>
          <text x="176" y="98">
            F
          </text>
        </svg>
        <i className="mpp-gauge-needle" />
      </span>
    );
  }
  if (power === "falla") {
    return (
      <span className="mpp-sig mpp-sig-alarm" aria-hidden="true">
        <i className="mpp-alarm-strobe" />
        <b className="mpp-alarm-tape is-a">
          <span>MAYDAY · MAYDAY · MAYDAY · MAYDAY · MAYDAY · MAYDAY · MAYDAY · MAYDAY ·</span>
        </b>
        <b className="mpp-alarm-tape is-b">
          <span>FALLA DE MOTOR · FALLA DE MOTOR · FALLA DE MOTOR · FALLA DE MOTOR ·</span>
        </b>
      </span>
    );
  }
  if (power === "tormenta") {
    return (
      <span className="mpp-sig mpp-sig-storm" aria-hidden="true">
        <i className="mpp-storm-rain" />
        <i className="mpp-storm-flash" />
        <Bolt d="M60 0 L38 110 L58 112 L30 210 L50 212 L22 300" delay={120} />
        <Bolt d="M40 0 L62 90 L44 94 L70 190 L52 194 L78 300" delay={620} />
        <Bolt d="M55 0 L45 70 L60 74 L40 160" delay={1450} />
      </span>
    );
  }
  if (power === "descompresion") {
    return (
      <span className="mpp-sig mpp-sig-decomp" aria-hidden="true">
        <i className="mpp-decomp-ring" />
        <i className="mpp-decomp-ring is-2" />
        <i className="mpp-decomp-ring is-3" />
        {Array.from({ length: 6 }, (_, i) => (
          <em
            key={i}
            className="mpp-decomp-mask"
            style={{
              ["--x" as string]: `${10 + i * 16}%`,
              ["--d" as string]: `${260 + ((i * 97) % 260)}ms`,
              ["--l" as string]: `${18 + ((i * 41) % 22)}vh`,
            }}
          >
            <i />
          </em>
        ))}
      </span>
    );
  }
  if (power === "cizalladura") {
    return (
      <span className="mpp-sig mpp-sig-shear" aria-hidden="true">
        <i className="mpp-shear-slab is-top" />
        <i className="mpp-shear-slab is-bottom" />
        {Array.from({ length: 7 }, (_, i) => (
          <b
            key={i}
            className="mpp-shear-streak"
            style={{
              ["--y" as string]: `${6 + i * 14}%`,
              ["--d" as string]: `${(i * 53) % 300}ms`,
            }}
          />
        ))}
      </span>
    );
  }
  if (power === "derribo") {
    return (
      <span className="mpp-sig mpp-sig-reticle" aria-hidden="true">
        <svg viewBox="0 0 200 200">
          <circle className="mpp-ret-outer" cx="100" cy="100" r="88" pathLength={1} />
          <circle className="mpp-ret-inner" cx="100" cy="100" r="46" />
          <path className="mpp-ret-ticks" d="M100 0 V30 M100 170 V200 M0 100 H30 M170 100 H200" />
          <circle className="mpp-ret-dot" cx="100" cy="100" r="4" />
        </svg>
        <i className="mpp-ret-wave" />
        <i className="mpp-ret-wave is-2" />
      </span>
    );
  }
  return null;
}

export function PowerTakeover({ items, rival }: { items: FxItem[]; rival: string }) {
  const incoming = items.filter((i) => i.kind === "in");
  const top = incoming[incoming.length - 1];
  if (!top) return null;
  const def = MP_POWERS[top.power];
  const big = def.big && !top.blocked;
  const Glyph = POWER_ICON[top.power];
  return (
    <div
      key={top.key}
      className={"mpp-tk" + (top.blocked ? " is-blocked" : "") + (big ? " is-big" : "")}
      data-power={top.power}
      style={{ ["--c" as string]: top.blocked ? MP_POWERS.escudo.color : def.color }}
      role="alert"
    >
      <i className="mpp-tk-dim" aria-hidden="true" />
      <i className="mpp-tk-edge" aria-hidden="true" />
      {top.blocked ? (
        <span className="mpp-sig mpp-sig-block" aria-hidden="true">
          <svg viewBox="0 0 200 200">
            <path
              className="mpp-hex"
              d="M100 8 L180 54 L180 146 L100 192 L20 146 L20 54 Z"
              pathLength={1}
            />
            <path
              className="mpp-hex is-inner"
              d="M100 36 L156 68 L156 132 L100 164 L44 132 L44 68 Z"
            />
          </svg>
          <span className="mpp-block-hit" style={{ ["--c" as string]: def.color }}>
            <Glyph size={44} weight="duotone" />
          </span>
          {Array.from({ length: 8 }, (_, i) => (
            <i
              key={i}
              className="mpp-block-shard"
              style={{ ["--a" as string]: `${i * 45 + 20}deg` }}
            />
          ))}
        </span>
      ) : (
        <Signature power={top.power} />
      )}
      <div className="mpp-tk-band">
        <i className="mpp-tk-band-fill" aria-hidden="true" />
        <i className="mpp-tk-band-line" aria-hidden="true" />
        <span className="mpp-tk-icon" aria-hidden="true">
          {top.blocked ? (
            <ShieldCheck size={40} weight="duotone" />
          ) : (
            <Glyph size={40} weight="duotone" />
          )}
        </span>
        <span className="mpp-tk-copy">
          <small className="mpp-tk-from">
            {top.blocked ? "ESCUDO ACTIVO" : <>{rival} te envía</>}
          </small>
          <strong>{top.blocked ? "Bloqueado" : def.call}</strong>
          <em>
            {top.blocked
              ? `Tu escudo detuvo ${def.label}.`
              : def.big
                ? `${def.label} · racha de ${def.streak}`
                : def.label}
          </em>
        </span>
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
    const from = center(".mpp-dock");
    const to = center(".mpp-plate.is-opp .mpp-plate-avatar");
    if (!from || !to) return;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    setPath({
      ["--x0" as string]: `${from.x}px`,
      ["--y0" as string]: `${from.y}px`,
      ["--x1" as string]: `${to.x}px`,
      ["--y1" as string]: `${to.y}px`,
      ["--dx" as string]: `${dx}px`,
      ["--dy" as string]: `${dy}px`,
      ["--ang" as string]: `${Math.atan2(dy, dx)}rad`,
    });
  }, [active]);
  if (!active) return null;
  const launch = list.filter((i) => i.kind === "out").at(-1);
  const launchDef = launch ? MP_POWERS[launch.power] : null;
  return (
    <div className="mpp-out" aria-live="polite" style={path}>
      {launch && launchDef && (
        <div
          key={`c${launch.key}`}
          className={"mpp-out-call" + (launchDef.big ? " is-big" : "")}
          style={{ ["--c" as string]: launchDef.color }}
        >
          <small>LANZASTE</small>
          <strong>{launchDef.big ? launchDef.call : launchDef.label}</strong>
        </div>
      )}
      {list.map((i) => {
        const def = MP_POWERS[i.power];
        const Glyph = i.kind === "impact" && i.blocked ? ShieldCheck : POWER_ICON[i.power];
        return (
          <span
            key={i.key}
            className={
              `mpp-out-item is-${i.kind}` +
              (i.blocked ? " is-blocked" : "") +
              (def.big ? " is-big" : "")
            }
            style={{ ["--c" as string]: i.blocked ? MP_POWERS.escudo.color : def.color }}
          >
            {i.kind === "out" ? (
              <>
                <i className="mpp-out-burst" aria-hidden="true" />
                <span className="mpp-out-comet" aria-hidden="true">
                  <i className="mpp-out-tail" />
                  <span className="mpp-out-orb">
                    <Glyph size={22} weight="fill" />
                  </span>
                </span>
              </>
            ) : (
              <span className="mpp-out-hit">
                <i className="mpp-out-ring" aria-hidden="true" />
                <i className="mpp-out-ring is-2" aria-hidden="true" />
                <span className="mpp-out-orb" aria-hidden="true">
                  <Glyph size={24} weight="duotone" />
                </span>
                <b>{i.blocked ? "Bloqueado por su escudo" : `${def.label}: impacto`}</b>
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}
