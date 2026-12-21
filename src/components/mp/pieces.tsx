import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  Cloud,
  CloudFog,
  CloudLightning,
  Crosshair,
  Gauge,
  Tornado,
  Fire,
  GasPump,
  Airplane,
  ShieldCheck,
  Star,
  Wind,
  type Icon,
} from "@phosphor-icons/react";
import { insigniaCallsign, partesCallsign } from "@/lib/fp/callsign";
import { gameAudio, type SfxName } from "@/lib/game-audio";
import { MP_POWERS, rankFromRp, type MpIdentity, type MpPowerId } from "@/lib/mp/shared";
import { RankEmblem } from "./RankEmblem";

export const POWER_ICON: Record<MpPowerId, Icon> = {
  niebla: CloudFog,
  turbulencia: Wind,
  escudo: ShieldCheck,
  combustible: GasPump,
  falla: Fire,
  tormenta: CloudLightning,
  descompresion: Gauge,
  cizalladura: Tornado,
  derribo: Crosshair,
};

const INSIGNIA_ICON = { cloud: Cloud, plane: Airplane, star: Star } as const;

export function play(name: SfxName, volume = 1, rate = 1): void {
  try {
    gameAudio.play(name, { volume, rate });
  } catch {
    return;
  }
}

export function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "FP";
}

export function MpAvatar({
  who,
  size = 56,
  ring = false,
}: {
  who: Pick<MpIdentity, "display" | "callsign" | "anonimo" | "avatarUrl">;
  size?: number;
  ring?: boolean;
}) {
  const style: CSSProperties = { width: size, height: size, fontSize: size * 0.36 };
  if (who.anonimo) {
    const { hue, icono } = insigniaCallsign(who.callsign);
    const Glyph = INSIGNIA_ICON[icono];
    return (
      <span
        className={"mp-avatar is-insignia" + (ring ? " has-ring" : "")}
        style={{ ...style, ["--h" as string]: hue }}
        aria-hidden="true"
      >
        <Glyph size={Math.round(size * 0.5)} weight="duotone" />
      </span>
    );
  }
  return (
    <span className={"mp-avatar" + (ring ? " has-ring" : "")} style={style} aria-hidden="true">
      {who.avatarUrl ? <img src={who.avatarUrl} alt="" /> : initials(who.display)}
    </span>
  );
}

export function PlayerName({
  who,
  className = "",
}: {
  who: Pick<MpIdentity, "display" | "anonimo">;
  className?: string;
}) {
  if (!who.anonimo) return <span className={className}>{who.display}</span>;
  const p = partesCallsign(who.display);
  return (
    <span className={className}>
      {p.nombre}
      {p.numero && <em className="mp-callsign-num">{p.numero}</em>}
    </span>
  );
}

export function Unranked({ size = 30 }: { size?: number }) {
  return (
    <span className="mp-unranked" style={{ width: size, height: size, fontSize: size * 0.5 }}>
      ?
    </span>
  );
}

export function RankLine({
  rp,
  size = 30,
  placed = true,
}: {
  rp: number;
  size?: number;
  placed?: boolean;
}) {
  const rank = rankFromRp(rp);
  if (!placed) {
    return (
      <span className="mp-rankline is-unranked">
        <Unranked size={size} />
        <strong>Sin rango</strong>
        <small>Posicionamiento</small>
      </span>
    );
  }
  return (
    <span className="mp-rankline" style={{ ["--mp-tier" as string]: rank.tier.glow }}>
      <RankEmblem rank={rank} size={size} animated={false} />
      <strong>{rank.label}</strong>
      <small>{rank.rr} RR</small>
    </span>
  );
}

export function PowerChip({
  id,
  size = 22,
  children,
}: {
  id: MpPowerId;
  size?: number;
  children?: ReactNode;
}) {
  const Glyph = POWER_ICON[id];
  const def = MP_POWERS[id];
  return (
    <span className="mp-power-chip" style={{ ["--mp-power" as string]: def.color }}>
      <Glyph size={size} weight="duotone" />
      {children}
    </span>
  );
}

export function useTicker(active: boolean, everyMs = 100): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(t);
  }, [active, everyMs]);
  return now;
}

export function useCountUp(value: number, duration = 900, delay = 0): number {
  const [shown, setShown] = useState(value);
  const prev = useRef(value);
  useEffect(() => {
    if (reducedMotion() || prev.current === value) {
      setShown(value);
      prev.current = value;
      return;
    }
    const from = prev.current;
    let raf = 0;
    let t0 = 0;
    const tick = (t: number) => {
      if (!t0) t0 = t;
      const p = Math.min(1, Math.max(0, (t - t0 - delay) / duration));
      const e = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(from + (value - from) * e));
      if (p < 1) raf = requestAnimationFrame(tick);
      else prev.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, delay]);
  return shown;
}

export function clockText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function Sparks({ count = 14 }: { count?: number }) {
  return (
    <span className="mp-sparks" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i
          key={i}
          style={{
            ["--a" as string]: `${(360 / count) * i + (i % 2 ? 9 : -7)}deg`,
            ["--d" as string]: `${60 + ((i * 37) % 70)}px`,
            ["--t" as string]: `${(i % 5) * 40}ms`,
          }}
        />
      ))}
    </span>
  );
}
