import { useId } from "react";
import { rankFromRp, type MpRank } from "@/lib/mp/shared";

const BODY = "60,20 86,42 86,70 60,100 34,70 34,42";
const FEATHER = "M0 0 C-12 -7 -28 -10 -44 -6 C-33 1 -17 6 0 7 Z";

export function RankEmblem({
  rp,
  rank,
  size = 96,
  animated = true,
  className = "",
}: {
  rp?: number;
  rank?: MpRank;
  size?: number;
  animated?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const r = rank ?? rankFromRp(rp ?? 0);
  const t = r.tier;
  const wings = r.tierIndex;
  const feathers = Array.from({ length: wings }, (_, i) => i);
  const pips = r.top ? 0 : r.division;
  return (
    <svg
      className={`mp-emblem ${animated ? "is-live" : ""} ${className}`}
      data-tier={t.id}
      width={size}
      height={size}
      viewBox="0 0 120 120"
      role="img"
      aria-label={r.label}
      style={{ ["--mp-tier" as string]: t.base, ["--mp-tier-glow" as string]: t.glow }}
    >
      <defs>
        <linearGradient id={`g${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={t.light} />
          <stop offset="0.48" stopColor={t.base} />
          <stop offset="1" stopColor={t.dark} />
        </linearGradient>
        <linearGradient id={`w${uid}`} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={t.light} />
          <stop offset="1" stopColor={t.dark} />
        </linearGradient>
        <radialGradient id={`h${uid}`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor={t.glow} stopOpacity="0.55" />
          <stop offset="1" stopColor={t.glow} stopOpacity="0" />
        </radialGradient>
        <clipPath id={`c${uid}`}>
          <polygon points={BODY} />
        </clipPath>
        <linearGradient id={`s${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.75" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle className="mp-emblem-halo" cx="60" cy="60" r="58" fill={`url(#h${uid})`} />
      {feathers.map((i) => {
        const angle = -6 + i * (wings > 3 ? 15 : 19);
        const scale = 1 - i * 0.09;
        const y = 66 - i * 1.5;
        return (
          <g key={i} className="mp-emblem-wing" style={{ ["--i" as string]: i }}>
            <path
              d={FEATHER}
              transform={`translate(38 ${y}) rotate(${angle}) scale(${scale})`}
              fill={`url(#w${uid})`}
              stroke={t.dark}
              strokeWidth="0.8"
            />
            <path
              d={FEATHER}
              transform={`translate(82 ${y}) scale(-1 1) rotate(${angle}) scale(${scale})`}
              fill={`url(#w${uid})`}
              stroke={t.dark}
              strokeWidth="0.8"
            />
          </g>
        );
      })}
      {r.top && (
        <path
          className="mp-emblem-crown"
          d="M42 22 L48 6 L54 16 L60 2 L66 16 L72 6 L78 22 Z"
          fill={`url(#g${uid})`}
          stroke={t.dark}
          strokeWidth="1"
        />
      )}
      <polygon points={BODY} fill={`url(#g${uid})`} stroke={t.dark} strokeWidth="1.6" />
      <polygon points="60,20 86,42 60,54 34,42" fill="#fff" opacity="0.22" />
      <polygon points="60,54 86,42 86,70 60,100" fill="#000" opacity="0.2" />
      <polygon points="60,54 34,42 34,70 60,100" fill="#000" opacity="0.06" />
      <polyline
        points="34,42 60,54 86,42"
        fill="none"
        stroke={t.light}
        strokeOpacity="0.55"
        strokeWidth="0.8"
      />
      <line
        x1="60"
        y1="54"
        x2="60"
        y2="100"
        stroke={t.light}
        strokeOpacity="0.4"
        strokeWidth="0.8"
      />
      <polygon
        points="60,27 80,44 80,68 60,92 40,68 40,44"
        fill="none"
        stroke="#fff"
        strokeOpacity="0.3"
        strokeWidth="0.8"
      />
      <path
        d="M60 38 L63.4 52 L78 60 L78 63.5 L63.6 60.5 L62.6 72 L67 75.6 L67 78 L60 76.4 L53 78 L53 75.6 L57.4 72 L56.4 60.5 L42 63.5 L42 60 L56.6 52 Z"
        fill="#fff"
        opacity="0.94"
      />
      <g clipPath={`url(#c${uid})`}>
        <rect
          className="mp-emblem-shine"
          x="-40"
          y="10"
          width="34"
          height="100"
          fill={`url(#s${uid})`}
        />
      </g>
      {Array.from({ length: pips }, (_, i) => (
        <rect
          key={i}
          x={60 + (i - (pips - 1) / 2) * 12 - 3.4}
          y={106}
          width="6.8"
          height="6.8"
          transform={`rotate(45 ${60 + (i - (pips - 1) / 2) * 12} 109.4)`}
          fill={t.light}
          stroke={t.dark}
          strokeWidth="0.8"
        />
      ))}
    </svg>
  );
}
