/**
 * Miniaturas de los ejercicios AON: una escena vectorial por ejercicio, con el
 * lenguaje de la cabina (cian de instrumento, oro y rejilla HUD).
 */
import { useId, type ReactNode } from "react";
import type { AonExerciseId } from "@/modules/aon/types";
import { AVION_PATH } from "@/components/compass/sprites";
import { AON_COVER_ART } from "./art";

const W = 320;
const H = 170;
const CYAN = "#5FD4E6";
const GOLD = "#E3C98A";
const LIME = "#C6F26B";
const RED = "#F0826E";
const MONO = "'Geist Mono', 'JetBrains Mono', monospace";
const SERIF = "'Instrument Serif', serif";

export function AonCover({ id, vector = false }: { id: AonExerciseId; vector?: boolean }) {
  const uid = `axc${useId().replace(/[^\w-]/g, "")}`;
  const art = AON_COVER_ART[id];
  if (art && !vector) {
    return <img className="cx-cover" src={art} alt="" loading="lazy" decoding="async" />;
  }
  return (
    <svg
      className="cx-cover"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`${uid}-bg`} cx="0.5" cy="0.45" r="0.85">
          <stop offset="0" stopColor="#0d2e4d" />
          <stop offset="1" stopColor="#030a18" />
        </radialGradient>
        <pattern id={`${uid}-grid`} width="16" height="16" patternUnits="userSpaceOnUse">
          <path d="M16 0H0V16" fill="none" stroke="rgba(95,212,230,.08)" strokeWidth="1" />
        </pattern>
        <filter id={`${uid}-glow`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <rect width={W} height={H} fill={`url(#${uid}-bg)`} />
      <rect width={W} height={H} fill={`url(#${uid}-grid)`} />
      <g filter={`url(#${uid}-glow)`}>{SCENES[id]()}</g>
    </svg>
  );
}

const line = { fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

function Plane({
  x,
  y,
  rot = 0,
  s = 1,
  color = "#EAF6FF",
}: {
  x: number;
  y: number;
  rot?: number;
  s?: number;
  color?: string;
}) {
  return (
    <path
      d={AVION_PATH}
      transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}
      fill={color}
      opacity={0.92}
    />
  );
}

const SCENES: Record<AonExerciseId, () => ReactNode> = {
  calculos: () => (
    <>
      {[
        ["+", 70, 62, CYAN],
        ["−", 118, 62, GOLD],
        ["/", 160, 62, CYAN],
        ["×", 70, 112, GOLD],
        ["÷", 118, 112, CYAN],
        ["%", 160, 112, GOLD],
      ].map(([t, x, y, c]) => (
        <text
          key={String(t)}
          x={Number(x)}
          y={Number(y)}
          fill={String(c)}
          fontFamily={MONO}
          fontSize={34}
          fontWeight={700}
          textAnchor="middle"
        >
          {t}
        </text>
      ))}
      <g stroke="rgba(234,246,255,.7)" strokeWidth={1.4} {...line}>
        <path d="M222 40 L262 30 L292 50 L252 60 Z M222 40 L222 85 L252 105 L252 60 M292 50 L292 95 L252 105" />
        <path d="M244 118 L270 150 L218 150 Z M244 118 L232 150" />
      </g>
    </>
  ),
  conteo: () => (
    <>
      <circle cx={160} cy={74} r={52} stroke={CYAN} strokeWidth={2.4} fill="rgba(95,212,230,.06)" />
      <circle cx={160} cy={74} r={36} stroke="rgba(95,212,230,.2)" strokeWidth={1} fill="none" />
      {[
        [140, 52],
        [178, 58],
        [160, 76],
        [130, 86],
        [186, 90],
        [152, 104],
        [196, 70],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={4.5} fill={LIME} />
      ))}
      {["9", "7", "10", "5", "8"].map((n, i) => (
        <g key={n}>
          <rect
            x={86 + i * 31}
            y={136}
            width={26}
            height={16}
            rx={8}
            fill="rgba(3,10,24,.8)"
            stroke={i === 2 ? GOLD : "rgba(143,163,194,.4)"}
          />
          <text
            x={99 + i * 31}
            y={148}
            fill={i === 2 ? GOLD : "#cfe2ff"}
            fontFamily={MONO}
            fontSize={9.5}
            textAnchor="middle"
          >
            {n}
          </text>
        </g>
      ))}
    </>
  ),
  figuras: () => (
    <>
      {[90, 230].map((cx, i) => (
        <g key={cx}>
          <rect
            x={cx - 42}
            y={32}
            width={84}
            height={84}
            rx={6}
            fill="rgba(3,10,24,.55)"
            stroke="rgba(95,212,230,.35)"
          />
          {i === 0 ? (
            <path
              d={`M${cx} 50 L${cx + 26} 96 L${cx - 26} 96 Z`}
              stroke={CYAN}
              strokeWidth={2.4}
              {...line}
            />
          ) : (
            <path
              d={`M${cx} 46 L${cx + 28} 74 L${cx} 102 L${cx - 28} 74 Z`}
              stroke={CYAN}
              strokeWidth={2.4}
              {...line}
            />
          )}
        </g>
      ))}
      <rect x={130} y={130} width={60} height={20} rx={10} fill={GOLD} />
      <text
        x={160}
        y={144}
        fill="#081A35"
        fontFamily={MONO}
        fontSize={9}
        fontWeight={800}
        textAnchor="middle"
      >
        IGUAL
      </text>
    </>
  ),
  flechas: () => (
    <>
      <circle cx={160} cy={84} r={34} stroke={CYAN} strokeWidth={2} fill="rgba(95,212,230,.06)" />
      <path d="M160 64 L176 100 L160 92 L144 100 Z" stroke={CYAN} strokeWidth={2.2} {...line} />
      <g stroke={GOLD} strokeWidth={2.4} {...line}>
        <path d="M160 18 L160 38 M152 26 L160 18 L168 26" />
        <path d="M160 150 L160 130 M152 142 L160 150 L168 142" />
        <path d="M96 84 L116 84 M104 76 L96 84 L104 92" />
        <path d="M224 84 L204 84 M216 76 L224 84 L216 92" />
      </g>
    </>
  ),
  instrumentos: () => (
    <>
      {[110, 210].map((cx, k) => (
        <g key={cx}>
          <circle
            cx={cx}
            cy={66}
            r={38}
            fill="#0a1424"
            stroke="rgba(234,246,255,.55)"
            strokeWidth={2}
          />
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i * 30 * Math.PI) / 180;
            return (
              <line
                key={i}
                x1={cx + Math.sin(a) * 30}
                y1={66 - Math.cos(a) * 30}
                x2={cx + Math.sin(a) * 36}
                y2={66 - Math.cos(a) * 36}
                stroke="rgba(234,246,255,.6)"
                strokeWidth={1.2}
              />
            );
          })}
          {k === 0 ? (
            <Plane x={cx} y={66} s={0.75} />
          ) : (
            <path
              d={`M${cx} 38 L${cx} 94 M${cx - 6} 46 L${cx} 36 L${cx + 6} 46`}
              stroke={GOLD}
              strokeWidth={2.4}
              {...line}
            />
          )}
        </g>
      ))}
      <text x={110} y={124} fill="#9fb3cf" fontFamily={MONO} fontSize={8} textAnchor="middle">
        GYRO
      </text>
      <text x={210} y={124} fill="#9fb3cf" fontFamily={MONO} fontSize={8} textAnchor="middle">
        RBI
      </text>
      <circle cx={160} cy={148} r={7} stroke={CYAN} strokeWidth={2} fill="none" />
      <circle cx={160} cy={148} r={2.5} fill={CYAN} />
    </>
  ),
  multitarea: () => (
    <>
      <rect
        x={30}
        y={22}
        width={150}
        height={128}
        rx={8}
        fill="rgba(3,10,24,.55)"
        stroke="rgba(95,212,230,.3)"
      />
      {[70, 110, 140].map((x) => (
        <line
          key={x}
          x1={x}
          y1={26}
          x2={x}
          y2={146}
          stroke="rgba(95,212,230,.18)"
          strokeDasharray="4 6"
        />
      ))}
      <rect x={66} y={46} width={14} height={18} fill="none" stroke={GOLD} strokeWidth={1.6} />
      <path d="M126 70 L134 84 L118 84 Z" stroke={CYAN} strokeWidth={1.6} {...line} />
      <Plane x={104} y={124} s={0.6} />
      <rect
        x={196}
        y={36}
        width={104}
        height={30}
        rx={6}
        fill="rgba(3,10,24,.7)"
        stroke={GOLD}
        strokeOpacity={0.6}
      />
      <text
        x={248}
        y={56}
        fill={GOLD}
        fontFamily={MONO}
        fontSize={13}
        fontWeight={700}
        textAnchor="middle"
      >
        4 − 5 + 7 = 6
      </text>
      <g stroke={CYAN} strokeWidth={1.6} {...line}>
        <path d="M206 96 L218 116 L194 116 Z" />
        <circle cx={240} cy={106} r={10} />
        <rect x={258} y={96} width={18} height={18} />
        <path d="M296 96 L306 106 L296 116 L286 106 Z" />
      </g>
    </>
  ),
  tunel: () => (
    <>
      {[72, 56, 40, 26, 14].map((r, i) => (
        <circle
          key={r}
          cx={160}
          cy={85}
          r={r}
          stroke={CYAN}
          strokeOpacity={0.25 + i * 0.12}
          strokeWidth={1.6}
          fill="none"
        />
      ))}
      <path
        d="M160 13 A72 72 0 0 1 160 157"
        stroke={CYAN}
        strokeWidth={3}
        fill="rgba(95,212,230,.08)"
      />
      <circle cx={196} cy={62} r={16} stroke={GOLD} strokeWidth={2.4} fill="none" />
      <circle cx={130} cy={110} r={9} stroke={CYAN} strokeWidth={2} fill="none" />
      <path d="M182 96 L198 104 L186 108 L182 120 Z" fill="#EAF6FF" />
    </>
  ),
  memoria: () => (
    <>
      {Array.from({ length: 4 }, (_, r) =>
        Array.from({ length: 6 }, (_, c) => (
          <circle
            key={`${r}-${c}`}
            cx={60 + c * 26}
            cy={36 + r * 30}
            r={3.5}
            fill="rgba(143,163,194,.35)"
          />
        )),
      )}
      <circle cx={138} cy={66} r={7} fill={RED} />
      <circle cx={138} cy={66} r={13} fill="none" stroke={RED} strokeOpacity={0.4} />
      <g fill={CYAN}>
        <rect x={238} y={40} width={16} height={16} />
        <rect x={256} y={58} width={16} height={16} />
        <rect x={238} y={76} width={16} height={16} />
        <rect x={274} y={94} width={16} height={16} />
      </g>
    </>
  ),
  sudoku: () => (
    <>
      <g stroke="rgba(95,212,230,.35)" strokeWidth={1}>
        {Array.from({ length: 6 }, (_, i) => (
          <g key={i}>
            <line x1={95 + i * 26} y1={20} x2={95 + i * 26} y2={150} />
            <line x1={95} y1={20 + i * 26} x2={225} y2={20 + i * 26} />
          </g>
        ))}
      </g>
      {[
        [0, 0, "c"],
        [1, 0, "t"],
        [3, 0, "s"],
        [0, 1, "x"],
        [2, 1, "c"],
        [4, 2, "t"],
        [1, 3, "s"],
        [3, 3, "c"],
        [0, 4, "t"],
        [4, 4, "x"],
      ].map(([c, r, k]) => {
        const cx = 108 + Number(c) * 26;
        const cy = 33 + Number(r) * 26;
        const col = Number(r) % 2 ? GOLD : CYAN;
        return (
          <g key={`${c}${r}`} stroke={col} strokeWidth={1.8} {...line}>
            {k === "c" && <circle cx={cx} cy={cy} r={7} />}
            {k === "t" && (
              <path d={`M${cx} ${cy - 8} L${cx + 8} ${cy + 6} L${cx - 8} ${cy + 6} Z`} />
            )}
            {k === "s" && <rect x={cx - 7} y={cy - 7} width={14} height={14} />}
            {k === "x" && <path d={`M${cx - 7} ${cy} H${cx + 7} M${cx} ${cy - 7} V${cy + 7}`} />}
          </g>
        );
      })}
      <text
        x={186}
        y={90}
        fill={GOLD}
        fontFamily={SERIF}
        fontSize={20}
        fontStyle="italic"
        textAnchor="middle"
      >
        ?
      </text>
    </>
  ),
  razonamiento: () => (
    <>
      {Array.from({ length: 9 }, (_, i) => {
        const r = Math.floor(i / 3);
        const c = i % 3;
        const x = 84 + c * 46;
        const y = 16 + r * 46;
        const cx = x + 20;
        const cy = y + 20;
        return (
          <g key={i}>
            <rect
              x={x}
              y={y}
              width={40}
              height={40}
              rx={5}
              fill="rgba(3,10,24,.5)"
              stroke={i === 8 ? GOLD : "rgba(95,212,230,.35)"}
              strokeWidth={i === 8 ? 1.6 : 1}
            />
            {i < 8 && (
              <path
                d={`M${cx} ${cy - 11} L${cx + 8} ${cy - 2} L${cx + 3} ${cy - 2} L${cx + 3} ${cy + 11} L${cx - 3} ${cy + 11} L${cx - 3} ${cy - 2} L${cx - 8} ${cy - 2} Z`}
                transform={`rotate(${(c + r) * 90} ${cx} ${cy})`}
                {...line}
                stroke={CYAN}
                strokeWidth={1.6}
                fill={r === 0 ? "none" : r === 1 ? "rgba(95,212,230,.35)" : CYAN}
              />
            )}
          </g>
        );
      })}
      <text
        x={196}
        y={134}
        fill={GOLD}
        fontFamily={SERIF}
        fontSize={24}
        fontStyle="italic"
        textAnchor="middle"
      >
        ?
      </text>
      {[0, 1, 2].map((k) => (
        <rect
          key={k}
          x={244}
          y={34 + k * 36}
          width={28}
          height={28}
          rx={4}
          fill="none"
          stroke={k === 1 ? LIME : "rgba(143,163,194,.4)"}
          strokeWidth={1.2}
        />
      ))}
    </>
  ),
};
