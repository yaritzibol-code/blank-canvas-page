import type { ReactNode } from "react";
import { MP_CARD_TIERS, cardOf, cardUrl } from "@/lib/mp/cards";

export function CardArt({
  id,
  children,
  className = "",
}: {
  id: string;
  children?: ReactNode;
  className?: string;
}) {
  const card = cardOf(id);
  return (
    <span
      className={`mpk-card ${className}`}
      style={{ ["--t" as string]: MP_CARD_TIERS[card.tier].color }}
    >
      <img src={cardUrl(id)} alt={card.name} loading="lazy" decoding="async" />
      {children}
    </span>
  );
}

export function CardLabel({ id }: { id: string }) {
  const card = cardOf(id);
  return (
    <span className="mpk-label">
      <small style={{ color: MP_CARD_TIERS[card.tier].color }}>
        {MP_CARD_TIERS[card.tier].label} · {card.style}
      </small>
      <strong>{card.name}</strong>
    </span>
  );
}
