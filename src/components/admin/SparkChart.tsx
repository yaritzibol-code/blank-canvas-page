/**
 * Gráfico de línea/área SVG minimalista, sin dependencias.
 * Ideal para series diarias cortas del panel admin.
 */
import { useMemo, useState } from "react";

export interface SparkPoint {
  label: string;
  value: number;
}

export function SparkChart({
  points,
  height = 140,
  color = "#C7A052",
  fill = "rgba(61,93,145,0.14)",
  formatValue = (n: number) => n.toLocaleString("es-MX"),
  formatLabel = (l: string) => l,
  onPointClick,
  compact = false,
  ariaLabel,
}: {
  points: SparkPoint[];
  height?: number;
  color?: string;
  fill?: string;
  formatValue?: (n: number) => string;
  formatLabel?: (l: string) => string;
  onPointClick?: (point: SparkPoint, index: number) => void;
  /** Mini-gráfica para KPIs: sin etiquetas max/min ni puntos (solo línea y área). */
  compact?: boolean;
  /** Descripción accesible; en modo compacto la gráfica es decorativa si se omite. */
  ariaLabel?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const { path, area, max, min, coords } = useMemo(() => {
    if (points.length === 0)
      return { path: "", area: "", max: 0, min: 0, coords: [] as Array<{ x: number; y: number }> };
    const values = points.map((p) => p.value);
    const max = Math.max(...values, 1);
    const min = Math.min(...values, 0);
    const w = 100;
    const h = 100;
    const range = max - min || 1;
    const coords = points.map((p, i) => ({
      x: points.length === 1 ? w / 2 : (i / (points.length - 1)) * w,
      y: h - ((p.value - min) / range) * h,
    }));
    const path = coords
      .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(2)},${c.y.toFixed(2)}`)
      .join(" ");
    const area = `${path} L${coords[coords.length - 1].x.toFixed(2)},100 L${coords[0].x.toFixed(2)},100 Z`;
    return { path, area, max, min, coords };
  }, [points]);

  if (points.length === 0) {
    if (compact) return <div style={{ height }} aria-hidden="true" />;
    return (
      <div
        style={{
          height,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#93A4BF",
          fontSize: ".85rem",
        }}
      >
        Sin datos suficientes
      </div>
    );
  }

  return (
    <div style={{ position: "relative", height }}>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        width="100%"
        height="100%"
        style={{ display: "block", overflow: "visible" }}
        role={ariaLabel ? "img" : undefined}
        aria-label={ariaLabel}
        aria-hidden={ariaLabel ? undefined : compact ? true : undefined}
      >
        <path d={area} fill={fill} />
        <path
          d={path}
          fill="none"
          stroke={color}
          strokeWidth={compact ? 1.6 : 1.2}
          vectorEffect="non-scaling-stroke"
        />
        {!compact &&
          coords.map((c, i) => (
            <circle
              key={i}
              cx={c.x}
              cy={c.y}
              r={hover === i ? 1.8 : 1.0}
              fill={color}
              vectorEffect="non-scaling-stroke"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onClick={() => onPointClick?.(points[i], i)}
              style={{ cursor: onPointClick ? "pointer" : "default" }}
            />
          ))}
      </svg>
      {!compact && (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "space-between",
            fontSize: ".68rem",
            color: "#93A4BF",
          }}
        >
          <span>max {formatValue(max)}</span>
          <span>min {formatValue(min)}</span>
        </div>
      )}
      {!compact && hover !== null && (
        <div
          style={{
            position: "absolute",
            bottom: 4,
            left: `${(hover / Math.max(1, points.length - 1)) * 100}%`,
            transform: "translateX(-50%)",
            background: "#0A1B33",
            color: "white",
            padding: "3px 8px",
            borderRadius: 6,
            fontSize: ".72rem",
            whiteSpace: "nowrap",
            pointerEvents: "none",
          }}
        >
          {formatLabel(points[hover].label)}: <strong>{formatValue(points[hover].value)}</strong>
        </div>
      )}
    </div>
  );
}
