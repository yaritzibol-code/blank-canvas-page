/**
 * Piezas extra del design system admin para Operaciones y Analítica.
 *
 * Viven aparte de `ui.tsx` para no tocar su estructura (los tests revisan
 * literales del shell). Usan los mismos tokens `--adm-*` y el mismo `--tone`.
 *
 * - `DayBars`: barras diarias accesibles (cada día es un botón con nombre;
 *   flechas para moverse) con lectura del día enfocado. Sustituye los puntos
 *   diminutos del SVG como forma de abrir el detalle de un día.
 * - `BarList`: ranking horizontal etiqueta · barra · cifra (uso, embudos…).
 * - `JsonBlock`: carga útil JSON legible con botón de copiar.
 */
import { Link } from "@tanstack/react-router";
import { useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { shortDayLabel, type AdminTone } from "@/lib/admin/admin-presentation";
import { cx } from "./ui";

const CSS = `
.adm-x-bars{--tone:var(--adm-gold);display:grid;gap:8px;min-width:0}
.adm-x-bars-read{display:flex;align-items:baseline;justify-content:space-between;gap:10px;min-height:20px;font-size:12px;color:var(--adm-text-3)}
.adm-x-bars-read strong{color:var(--adm-text);font:600 13px var(--adm-mono);font-variant-numeric:tabular-nums}
.adm-x-bars-plot{position:relative;display:flex;align-items:flex-end;gap:2px;height:var(--h,120px);padding-top:4px;border-bottom:1px solid var(--adm-line-2);background:repeating-linear-gradient(to top,transparent 0,transparent calc(25% - 1px),var(--adm-line) calc(25% - 1px),var(--adm-line) 25%)}
.adm-x-bar{position:relative;flex:1 1 0;min-width:0;height:100%;display:flex;align-items:flex-end;padding:0;border:0;background:transparent;border-radius:3px 3px 0 0;cursor:default}
button.adm-x-bar{cursor:pointer}
.adm-x-bar>i{display:block;width:100%;min-height:2px;border-radius:3px 3px 0 0;background:linear-gradient(180deg,var(--tone),color-mix(in srgb,var(--tone) 45%,transparent));opacity:.72;transition:opacity .15s}
.adm-x-bar.is-zero>i{background:var(--adm-line-2);opacity:.6}
.adm-x-bar:hover>i,.adm-x-bar:focus-visible>i,.adm-x-bar[aria-current="true"]>i{opacity:1}
.adm-x-bar:focus-visible{outline:2px solid var(--adm-focus);outline-offset:1px}
.adm-x-bars-axis{display:flex;justify-content:space-between;font:500 10.5px var(--adm-mono);color:var(--adm-text-3)}
.adm-x-barlist{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.adm-x-barrow{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(70px,1fr) auto;align-items:center;gap:12px;padding:7px 8px;margin:0 -8px;border-radius:7px;color:inherit;text-decoration:none}
a.adm-x-barrow:hover,a.adm-x-barrow:focus-visible{background:rgba(199,160,82,.07)}
.adm-x-barrow-label{min-width:0;display:grid;gap:1px}
.adm-x-barrow-label>span:first-child{color:var(--adm-text);font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.adm-x-barrow-label>small{color:var(--adm-text-3);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.adm-x-barrow-track{--tone:var(--adm-gold);height:6px;border-radius:999px;background:rgba(255,255,255,.08);overflow:hidden}
.adm-x-barrow-track>i{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,color-mix(in srgb,var(--tone) 65%,transparent),var(--tone))}
.adm-x-barrow-value{text-align:right;color:var(--adm-text);font:600 12.5px var(--adm-mono);font-variant-numeric:tabular-nums;white-space:nowrap}
.adm-x-barrow-value small{display:block;color:var(--adm-text-3);font-weight:500;font-size:10.5px}
@media (max-width:520px){.adm-x-barrow{grid-template-columns:minmax(0,1fr) auto;row-gap:6px}.adm-x-barrow-track{grid-column:1/-1;grid-row:2}}
.adm-x-json{position:relative;margin:0;max-height:var(--max-h,420px);overflow:auto;padding:14px 16px;border:1px solid var(--adm-line);border-radius:var(--adm-radius);background:var(--adm-surface-sunken);color:var(--adm-text-2);font:500 11.5px/1.55 var(--adm-mono);white-space:pre-wrap;overflow-wrap:anywhere}
.adm-x-json-bar{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}
`;

/** Inserta la hoja de estilo una sola vez (React 19 deduplica por `href`). */
function ExtraStyles() {
  return (
    <style href="adm-ui-extra-ops" precedence="default">
      {CSS}
    </style>
  );
}

export interface DayPoint {
  /** "YYYY-MM-DD" */
  day: string;
  value: number;
}

/**
 * Serie diaria en barras. Con `onSelect`, cada barra es un botón (Enter abre
 * el día; flechas izquierda/derecha recorren la serie).
 */
export function DayBars({
  points,
  tone = "gold",
  height = 120,
  formatValue = (n) => n.toLocaleString("es-MX"),
  onSelect,
  label,
  selectHint = "Abrir el detalle del día",
  empty = "Sin datos en este periodo",
}: {
  points: DayPoint[];
  tone?: AdminTone;
  height?: number;
  formatValue?: (n: number) => string;
  onSelect?: (day: string) => void;
  /** Nombre accesible de la gráfica ("MRR diario, últimos 30 días"). */
  label: string;
  selectHint?: string;
  empty?: ReactNode;
}) {
  const [focus, setFocus] = useState<number | null>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  if (points.length === 0)
    return (
      <div
        className="adm-muted"
        style={{
          height: height + 46,
          display: "grid",
          placeItems: "center",
          fontSize: 13,
          border: "1px dashed var(--adm-line-2)",
          borderRadius: "var(--adm-radius)",
        }}
      >
        <ExtraStyles />
        {empty}
      </div>
    );
  const max = Math.max(...points.map((p) => p.value), 0);
  const total = points.reduce((s, p) => s + p.value, 0);
  const shown = focus !== null ? points[focus] : points[points.length - 1];
  const allZero = max <= 0;
  return (
    <div
      className={cx("adm-x-bars", `adm-tone-${tone}`)}
      style={{ ["--h" as string]: `${height}px` } as CSSProperties}
    >
      <ExtraStyles />
      <div className="adm-x-bars-read" aria-live="polite" id={`${id}-read`}>
        <span>
          {focus !== null ? shortDayLabel(shown.day) : "Último día"} ·{" "}
          <strong>{formatValue(shown.value)}</strong>
        </span>
        <span className="adm-num" style={{ fontSize: 11 }}>
          máx. {formatValue(max)}
        </span>
      </div>
      <div
        className="adm-x-bars-plot"
        role={onSelect ? "group" : "img"}
        aria-label={`${label}. Total ${formatValue(total)}, máximo ${formatValue(max)}.${onSelect ? ` ${selectHint}.` : ""}`}
        onMouseLeave={() => setFocus(null)}
      >
        {points.map((p, i) => {
          const h = allZero ? 0 : Math.max(2, (p.value / max) * 100);
          const name = `${shortDayLabel(p.day)}: ${formatValue(p.value)}`;
          const bar = <i style={{ height: `${h}%` }} />;
          return onSelect ? (
            <button
              key={p.day}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              className={cx("adm-x-bar", p.value <= 0 && "is-zero")}
              aria-label={name}
              aria-current={focus === i ? "true" : undefined}
              title={`${name} · ${selectHint}`}
              tabIndex={i === points.length - 1 ? 0 : -1}
              onMouseEnter={() => setFocus(i)}
              onFocus={() => setFocus(i)}
              onBlur={() => setFocus(null)}
              onClick={() => onSelect(p.day)}
              onKeyDown={(e) => {
                const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                const n =
                  e.key === "Home" ? 0 : e.key === "End" ? points.length - 1 : d ? i + d : -1;
                if (n < 0 || n >= points.length) return;
                e.preventDefault();
                refs.current[n]?.focus();
              }}
            >
              {bar}
            </button>
          ) : (
            <span
              key={p.day}
              className={cx("adm-x-bar", p.value <= 0 && "is-zero")}
              title={name}
              onMouseEnter={() => setFocus(i)}
            >
              {bar}
            </span>
          );
        })}
      </div>
      <div className="adm-x-bars-axis" aria-hidden="true">
        <span>{shortDayLabel(points[0].day)}</span>
        {points.length > 6 && (
          <span>{shortDayLabel(points[Math.floor(points.length / 2)].day)}</span>
        )}
        <span>{shortDayLabel(points[points.length - 1].day)}</span>
      </div>
    </div>
  );
}

export interface BarRow {
  key: string;
  label: ReactNode;
  sub?: ReactNode;
  value: number;
  /** Texto de la cifra (por defecto, el número con separadores). */
  display?: ReactNode;
  /** Línea pequeña bajo la cifra ("12 %"). */
  aside?: ReactNode;
  tone?: AdminTone;
  to?: string;
  search?: Record<string, unknown>;
}

/** Ranking horizontal: etiqueta, barra relativa al máximo (o a `max`) y cifra. */
export function BarList({
  rows,
  max,
  tone = "gold",
  label,
}: {
  rows: BarRow[];
  /** Escala fija (p. ej. 100 para porcentajes); por defecto, el mayor valor. */
  max?: number;
  tone?: AdminTone;
  label?: string;
}) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="adm-x-barlist" aria-label={label}>
      <ExtraStyles />
      {rows.map((r) => {
        const w = top > 0 ? Math.max(0, Math.min(100, (r.value / top) * 100)) : 0;
        const inner = (
          <>
            <span className="adm-x-barrow-label">
              <span>{r.label}</span>
              {r.sub && <small>{r.sub}</small>}
            </span>
            <span
              className={cx("adm-x-barrow-track", `adm-tone-${r.tone ?? tone}`)}
              aria-hidden="true"
            >
              <i style={{ width: `${w}%` }} />
            </span>
            <span className="adm-x-barrow-value">
              {r.display ?? r.value.toLocaleString("es-MX")}
              {r.aside && <small>{r.aside}</small>}
            </span>
          </>
        );
        return (
          <li key={r.key}>
            {r.to ? (
              <Link to={r.to as "/admin"} search={r.search as never} className="adm-x-barrow">
                {inner}
              </Link>
            ) : (
              <div className="adm-x-barrow">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** JSON legible (mono, con saltos) y botón de copiar al portapapeles. */
export function JsonBlock({
  value,
  label = "Carga útil",
  maxHeight = 420,
}: {
  value: unknown;
  label?: string;
  maxHeight?: number;
}) {
  const [copied, setCopied] = useState(false);
  const text = (() => {
    try {
      return JSON.stringify(value ?? null, null, 2);
    } catch {
      return String(value);
    }
  })();
  return (
    <div>
      <ExtraStyles />
      <div className="adm-x-json-bar">
        <span className="adm-eyebrow is-quiet">{label}</span>
        <button
          type="button"
          className="adm-btn adm-btn-ghost is-sm"
          onClick={() => {
            void navigator.clipboard?.writeText(text).then(
              () => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1800);
              },
              () => undefined,
            );
          }}
        >
          <Icon n={copied ? "check" : "doc"} size={14} />
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
      <pre
        className="adm-x-json"
        style={{ ["--max-h" as string]: `${maxHeight}px` } as CSSProperties}
        tabIndex={0}
        aria-label={label}
      >
        {text}
      </pre>
    </div>
  );
}
