/**
 * Reporte de resultados de un intento AON (Práctica o Examen).
 *
 * Muestra puntuación, precisión, correctas/incorrectas/sin responder, tiempo
 * utilizado y promedio, nivel presentado, métricas propias del ejercicio,
 * desempeño por habilidad/categoría, áreas a reforzar y la comparación con
 * intentos anteriores comparables (mismo ejercicio, modalidad y nivel).
 */
import { useMemo } from "react";
import { AON_EXERCISE_MAP } from "@/modules/aon/config";
import { fmtSec, pct } from "@/modules/aon/report";
import { levelName } from "@/modules/aon/levels";
import type { AonBreakdownRow } from "@/modules/aon/types";
import type { AonSessionRecord } from "@/lib/store";
import { CButton, CCard, Eyebrow, GOLD, GREEN, RED } from "./kit";
import { MetricChip, ScoreRing } from "@/components/compass/ui";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function AonReport({
  record,
  previous,
  onRepeat,
  onPracticeWeak,
  onHub,
}: {
  record: AonSessionRecord;
  /** Intentos previos comparables, del más reciente al más antiguo. */
  previous: AonSessionRecord[];
  onRepeat: () => void;
  onPracticeWeak?: () => void;
  onHub: () => void;
}) {
  const def = AON_EXERCISE_MAP[record.exerciseId];
  const exam = record.mode === "exam";
  const last = previous[0] ?? null;
  const best = previous.length ? Math.max(...previous.map((p) => p.score)) : null;
  const delta = last ? record.score - last.score : null;

  const groups = useMemo(() => {
    const map = new Map<string, AonBreakdownRow[]>();
    record.breakdown.forEach((r) => {
      const list = map.get(r.group) ?? [];
      list.push(r);
      map.set(r.group, list);
    });
    return [...map.entries()];
  }, [record.breakdown]);

  const weak = useMemo(
    () =>
      record.breakdown
        .filter((r) => r.total > 0 && r.correct / r.total < 0.7)
        .sort((a, b) => a.correct / a.total - b.correct / b.total)
        .slice(0, 3),
    [record.breakdown],
  );

  const kpis: {
    key: string;
    label: string;
    value: string;
    higherIsBetter: boolean;
    hint?: string;
  }[] = [
    { key: "acc", label: "Precisión", value: `${record.accuracy}%`, higherIsBetter: true },
    { key: "ok", label: "Correctas", value: String(record.correct), higherIsBetter: true },
    { key: "bad", label: "Incorrectas", value: String(record.incorrect), higherIsBetter: false },
    { key: "om", label: "Sin responder", value: String(record.omitted), higherIsBetter: false },
    {
      key: "time",
      label: "Tiempo utilizado",
      value: fmtSec(record.durationSec, 0),
      higherIsBetter: false,
    },
    {
      key: "avg",
      label: "Tiempo promedio",
      value: fmtSec(record.avgResponseSec),
      higherIsBetter: false,
      hint: "Por respuesta emitida",
    },
    {
      key: "lvl",
      label: "Nivel presentado",
      value: exam
        ? `1 → ${levelName(record.levelReached)}`
        : `${record.level} · ${levelName(record.level)}`,
      higherIsBetter: true,
    },
  ];

  return (
    <>
      <CCard style={{ padding: "28px 26px", marginBottom: 14 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center" }}>
          <ScoreRing score={record.score} label="Puntuación" />
          <div style={{ flex: "1 1 280px", minWidth: 0 }}>
            <Eyebrow>
              Reporte · {def.name} · {exam ? "Examen" : `Práctica · nivel ${record.level}`} ·{" "}
              {fmtDate(record.date)}
            </Eyebrow>
            <div
              style={{
                fontFamily: "'Instrument Serif', serif",
                fontStyle: "italic",
                fontSize: "1.7rem",
                color: "var(--cx-ink)",
                lineHeight: 1.15,
                marginBottom: 10,
              }}
            >
              {record.score >= 85
                ? "Desempeño sólido."
                : record.score >= 60
                  ? "Base estable, con margen claro."
                  : "Sesión de aprendizaje: aquí está el mapa."}
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <span className="cx-chip-mini">
                {exam ? "Resultado de evaluación" : "Resultado de entrenamiento"}
              </span>
              {delta !== null && (
                <span
                  className="cx-chip-mini"
                  style={{ color: delta > 0 ? GREEN : delta < 0 ? RED : undefined }}
                  title="Contra tu intento anterior comparable"
                >
                  {delta > 0 ? "▲" : delta < 0 ? "▼" : "="} {Math.abs(delta)} vs intento anterior
                </span>
              )}
              {best !== null && <span className="cx-chip-mini">Mejor previo {best}</span>}
              {previous.length === 0 && (
                <span className="cx-chip-mini">Primer intento comparable</span>
              )}
              {record.interruptions > 0 && (
                <span className="cx-chip-mini is-alert">
                  {record.interruptions}{" "}
                  {record.interruptions === 1 ? "interrupción" : "interrupciones"}
                </span>
              )}
            </div>
          </div>
        </div>
      </CCard>

      <CCard style={{ padding: "22px 24px", marginBottom: 14 }}>
        <Eyebrow>Resumen</Eyebrow>
        <div className="ax-kpis">
          {kpis.map((m) => (
            <MetricChip key={m.key} m={m} />
          ))}
        </div>
        {record.metrics.length > 0 && (
          <>
            <Eyebrow style={{ marginTop: 18 }}>Métricas del ejercicio</Eyebrow>
            <div className="ax-kpis">
              {record.metrics.map((m) => (
                <MetricChip key={m.key} m={{ ...m, higherIsBetter: m.higherIsBetter ?? true }} />
              ))}
            </div>
          </>
        )}
      </CCard>

      {groups.length > 0 && (
        <CCard style={{ padding: "22px 24px", marginBottom: 14 }}>
          <Eyebrow>Desempeño por habilidad</Eyebrow>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {groups.map(([group, rows]) => (
              <div key={group}>
                <div
                  className="ax-muted"
                  style={{ marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.12em" }}
                >
                  {group}
                </div>
                <div className="ax-bars">
                  {rows.map((r) => {
                    const p = pct(r.correct, r.total);
                    return (
                      <div className="ax-bar" key={r.label}>
                        <span>{r.label}</span>
                        <div>
                          <i
                            style={{
                              width: `${p}%`,
                              background: p >= 75 ? GREEN : p >= 50 ? GOLD : RED,
                            }}
                          />
                        </div>
                        <span>
                          {r.correct}/{r.total} · {p}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </CCard>
      )}

      <CCard style={{ padding: "22px 24px", marginBottom: 14, borderLeft: "3px solid #C7A052" }}>
        <Eyebrow style={{ color: GOLD }}>Áreas que requieren mayor práctica</Eyebrow>
        {weak.length > 0 ? (
          <ul
            style={{
              margin: "0 0 10px",
              paddingLeft: 18,
              color: "var(--cx-ink)",
              lineHeight: 1.6,
              fontSize: "0.9rem",
            }}
          >
            {weak.map((w) => (
              <li key={`${w.group}-${w.label}`}>
                {w.label}{" "}
                <span className="ax-muted">
                  ({w.group.toLowerCase()} · {pct(w.correct, w.total)}%)
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p style={{ margin: "0 0 10px", color: "var(--cx-ink-2)", fontSize: "0.9rem" }}>
            Ninguna categoría quedó por debajo del 70% en este intento.
          </p>
        )}
        <p style={{ margin: 0, fontSize: "0.92rem", color: "var(--cx-ink)", lineHeight: 1.6 }}>
          {record.advice}
        </p>
      </CCard>

      {previous.length > 0 && (
        <CCard style={{ padding: "20px 22px", marginBottom: 18 }}>
          <Eyebrow>
            Evolución · intentos comparables ({exam ? "Examen" : `Práctica nivel ${record.level}`})
          </Eyebrow>
          <Trend records={[...previous.slice(0, 9)].reverse().concat(record)} />
        </CCard>
      )}

      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <CButton variant="ghost" onClick={onHub}>
          Volver al hub
        </CButton>
        {onPracticeWeak && (
          <CButton variant="ghost" onClick={onPracticeWeak}>
            Practicar este ejercicio
          </CButton>
        )}
        <CButton onClick={onRepeat}>{exam ? "Repetir examen" : "Repetir práctica"}</CButton>
      </div>
    </>
  );
}

/** Mini serie de puntuaciones: el último punto es el intento actual. */
function Trend({ records }: { records: AonSessionRecord[] }) {
  const w = 560;
  const h = 120;
  const n = records.length;
  const x = (i: number) => (n === 1 ? w / 2 : 24 + (i * (w - 48)) / (n - 1));
  const y = (s: number) => h - 18 - (s / 100) * (h - 36);
  const d = records.map((r, i) => `${i === 0 ? "M" : "L"}${x(i)} ${y(r.score)}`).join(" ");
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      style={{ width: "100%", height: "auto", display: "block" }}
      role="img"
      aria-label="Evolución de la puntuación"
    >
      {[25, 50, 75].map((g) => (
        <line
          key={g}
          x1={16}
          x2={w - 16}
          y1={y(g)}
          y2={y(g)}
          stroke="rgba(143,163,194,.15)"
          strokeDasharray="3 6"
        />
      ))}
      <path d={d} fill="none" stroke={GOLD} strokeWidth={2} />
      {records.map((r, i) => (
        <g key={r.id}>
          <circle
            cx={x(i)}
            cy={y(r.score)}
            r={i === n - 1 ? 5 : 3.5}
            fill={i === n - 1 ? GOLD : "#8FA3C2"}
          />
          <text
            x={x(i)}
            y={y(r.score) - 9}
            textAnchor="middle"
            fontSize={10}
            fill="#B8C5DA"
            fontFamily="'Geist Mono', monospace"
          >
            {r.score}
          </text>
        </g>
      ))}
    </svg>
  );
}
