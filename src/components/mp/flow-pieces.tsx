import type { ReactNode } from "react";
import { Check, Copy } from "@phosphor-icons/react";
import { rankFromRp, type MpIdentity } from "@/lib/mp/shared";
import { RankEmblem } from "./RankEmblem";
import { MpAvatar, Unranked } from "./pieces";

export function Portrait({
  who,
  size,
  tone = "gold",
}: {
  who: Pick<MpIdentity, "display" | "callsign" | "anonimo" | "avatarUrl">;
  size: number;
  tone?: "gold" | "rival" | "steel" | "mute";
}) {
  return (
    <span className={`mpf-portrait is-${tone}`} style={{ width: size + 6, height: size + 6 }}>
      <MpAvatar who={who} size={size} />
    </span>
  );
}

export function RankPlate({ who, size = 64 }: { who: MpIdentity; size?: number }) {
  const rank = rankFromRp(who.rp);
  if (!who.placed) {
    return (
      <div className="mpf-plate is-unranked">
        <Unranked size={Math.round(size * 0.82)} />
        <span>
          <strong>Sin rango</strong>
          <small>En posicionamiento</small>
        </span>
      </div>
    );
  }
  return (
    <div className="mpf-plate" style={{ ["--mp-tier" as string]: rank.tier.glow }}>
      <RankEmblem rank={rank} size={size} />
      <span>
        <strong>{rank.label}</strong>
        <small>
          <b>{rank.rr}</b> RR
        </small>
      </span>
    </div>
  );
}

export function HeroWord({
  word,
  eyebrow,
  children,
}: {
  word: string;
  eyebrow: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mpf-hero">
      <p className="mpf-hero-eyebrow">{eyebrow}</p>
      <div className="mpf-hero-band">
        <i className="mpf-hero-glow" aria-hidden="true" />
        <i className="mpf-hero-rule is-top" aria-hidden="true" />
        <i className="mpf-hero-rule is-bottom" aria-hidden="true" />
        <h1 aria-label={word}>
          <span className="mpf-hero-word" aria-hidden="true">
            {word}
          </span>
          <span className="mpf-hero-shine" aria-hidden="true">
            {word}
          </span>
        </h1>
      </div>
      {children}
    </header>
  );
}

export function Shards({ count = 26 }: { count?: number }) {
  return (
    <span className="mpf-shards" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i
          key={i}
          style={{
            ["--x" as string]: `${(i * 37 + 11) % 100}%`,
            ["--t" as string]: `${0.35 + (i % 7) * 0.11}s`,
            ["--r" as string]: `${((i * 61) % 120) - 60}deg`,
            ["--s" as string]: `${0.6 + ((i * 13) % 9) / 10}`,
            ["--d" as string]: `${2.6 + (i % 5) * 0.35}s`,
          }}
        />
      ))}
    </span>
  );
}

export function Hatch({ className = "" }: { className?: string }) {
  return <i className={`mpf-hatch ${className}`} aria-hidden="true" />;
}

export function CodeTiles({
  code,
  copied,
  onCopy,
}: {
  code: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <button
      type="button"
      className={"mpf-code" + (copied ? " is-copied" : "")}
      onClick={onCopy}
      aria-label={`Copiar código ${code}`}
    >
      <span className="mpf-code-tiles">
        {code.split("").map((ch, i) => (
          <b key={i} style={{ ["--i" as string]: i }}>
            {ch}
          </b>
        ))}
      </span>
      <span className="mpf-code-copy">
        {copied ? <Check size={15} weight="bold" /> : <Copy size={15} weight="duotone" />}
        {copied ? "Copiado" : "Copiar código"}
      </span>
    </button>
  );
}

export function Loader() {
  return (
    <span className="mpf-loader" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}
