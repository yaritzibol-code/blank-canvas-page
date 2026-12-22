/**
 * Detalle expandible de cada actividad del expediente: respuestas de un
 * cuestionario, métricas de AON, respuesta por respuesta de Inglés, la
 * entrevista RTARI completa (audio, niveles OACI, debrief y transcripción),
 * la bitácora con lo que escribió y lo que le contestó Pathy, etc.
 */
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/fp-icon";
import {
  clip,
  compassModeLabel,
  fmtSecs,
  icaoTone,
  scoreTone,
  screenName,
  VIEW_CAP_MS,
  type DossierDetail,
  type ScoreTone,
} from "@/lib/admin/dossier";
import { ICAO_SKILLS } from "@/modules/rtari/icao";
import { rubricaAnterior } from "@/modules/rtari/debrief";
import { esExamenRtari } from "@/lib/store/rtari";
import { ENGLISH_EXERCISE_MAP } from "@/modules/english/config";
import { Button, Meter, Pill } from "../ui";
import { AttemptDetail, materiaName, YarisThread } from "../ui-extra-audit";
import type { AuditAttempt, YarisLogRow } from "@/lib/audit.functions";

const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });

const fullDate = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    // 24 h, como el resto del expediente ("hoy 14:05").
    hour12: false,
  });

function Section({ title, children, id }: { title: ReactNode; children: ReactNode; id?: string }) {
  return (
    <div id={id}>
      <p className="adm-dx-eyebrow">{title}</p>
      {children}
    </div>
  );
}

export function Facts({
  items,
}: {
  items: { label: string; value: ReactNode; tone?: ScoreTone; hint?: string; wide?: boolean }[];
}) {
  return (
    <dl className="adm-dx-facts" style={{ margin: 0 }}>
      {items.map((it) => (
        <div
          key={it.label}
          className={`adm-dx-fact${it.wide ? " is-wide" : ""}${it.tone && it.tone !== "neutral" ? ` adm-tone-${it.tone}` : ""}`}
          title={it.hint}
        >
          <dt>{it.label}</dt>
          <dd>{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Metrics({
  metrics,
}: {
  metrics: { key: string; label: string; value: string; hint?: string }[];
}) {
  if (!metrics?.length) return null;
  return (
    <Section title="Métricas">
      <div className="adm-dx-metrics">
        {metrics.map((m) => (
          <div key={m.key} className="adm-dx-metric" title={m.hint}>
            <span>{m.label}</span>
            <b>{m.value}</b>
            {m.hint && <span style={{ fontSize: 11 }}>{m.hint}</span>}
          </div>
        ))}
      </div>
    </Section>
  );
}

function PorMateria({ data }: { data?: Record<string, { correct: number; total: number }> }) {
  const rows = Object.entries(data ?? {}).filter(([, v]) => v && v.total > 0);
  if (rows.length === 0) return null;
  return (
    <Section title="Por materia">
      <div className="adm-dx-table-wrap" style={{ maxHeight: 260 }}>
        <table className="adm-dx-table">
          <tbody>
            {rows.map(([slug, v]) => {
              const p = Math.round((v.correct * 100) / v.total);
              return (
                <tr key={slug}>
                  <td>{materiaName(slug)}</td>
                  <td className="is-num" style={{ width: 70 }}>
                    {v.correct}/{v.total}
                  </td>
                  <td style={{ width: "40%" }}>
                    <Meter value={p} tone={scoreTone(p)} label={`${p}% en ${materiaName(slug)}`} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

/** Atajo a la transcripción, que queda al final tras la evaluación. */
function TranscriptLink({ count }: { count: number }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      icon="list"
      style={{ marginTop: 6 }}
      onClick={() => document.getElementById("dx-transcript")?.scrollIntoView({ block: "start" })}
    >
      Ir a la transcripción ({count} turnos)
    </Button>
  );
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function EntryDetail({
  detail,
  attempt,
  yarisRow,
}: {
  detail: DossierDetail;
  /** Intento listo para `AttemptDetail` (cuestionarios y simuladores). */
  attempt?: AuditAttempt | null;
  /** Fila original de Yaris (para mostrar el hilo con formato). */
  yarisRow?: YarisLogRow | null;
}) {
  switch (detail.kind) {
    case "paginas": {
      const s = detail.session;
      const max = Math.max(1, ...s.views.map((v) => Math.min(v.durationMs, VIEW_CAP_MS)));
      return (
        <Section
          title={`Sesión ${hhmm(s.start)}–${hhmm(s.end)} · ${s.views.length} pantallas · ${fmtSecs(s.totalMs / 1000)}`}
        >
          <ul className="adm-dx-views">
            {s.views.map((v) => {
              const ms = Math.min(v.durationMs, VIEW_CAP_MS);
              return (
                <li key={v.id} className="adm-dx-view">
                  <span className="adm-dx-time">{hhmm(v.at)}</span>
                  <span className="adm-dx-page-name">
                    <strong>{screenName(v.path, v.label)}</strong>
                    <small>{v.path}</small>
                  </span>
                  <span className="adm-dx-hbar is-info" aria-hidden="true">
                    <span style={{ width: `${(ms / max) * 100}%` }} />
                  </span>
                  <span className="adm-dx-num">
                    {fmtSecs(v.durationMs / 1000)}
                    {v.durationMs > VIEW_CAP_MS ? "*" : ""}
                  </span>
                </li>
              );
            })}
          </ul>
          {s.views.some((v) => v.durationMs > VIEW_CAP_MS) && (
            <p className="adm-hint" style={{ marginTop: 6 }}>
              * Pantalla abierta más de 90 min (probablemente pestaña olvidada); en los totales
              cuenta como 90 min.
            </p>
          )}
        </Section>
      );
    }

    case "quiz":
    case "sim": {
      const r = detail.rec;
      const answers = r.answers ?? [];
      const blank = answers.filter((a) => a.selectedIndex == null || a.selectedIndex < 0).length;
      const wrong =
        answers.length - blank - answers.filter((a) => a.selectedIndex === a.correctIndex).length;
      const p =
        detail.kind === "sim"
          ? Math.round(detail.rec.scorePct)
          : r.total > 0
            ? Math.round((r.correct * 100) / r.total)
            : null;
      const dur =
        detail.kind === "sim"
          ? detail.rec.durationSecs
          : detail.rec.durationMin
            ? detail.rec.durationMin * 60
            : null;
      return (
        <>
          <Facts
            items={[
              { label: "Calificación", value: p === null ? "—" : `${p}%`, tone: scoreTone(p) },
              { label: "Correctas", value: `${r.correct}/${r.total}` },
              ...(answers.length
                ? [
                    {
                      label: "Incorrectas",
                      value: wrong,
                      tone: wrong ? ("danger" as const) : undefined,
                    },
                    { label: "En blanco", value: blank },
                  ]
                : []),
              { label: "Duración", value: fmtSecs(dur) },
              ...(detail.kind === "sim"
                ? [
                    {
                      label: "Resultado",
                      value: detail.rec.passed ? "Aprobado" : "No aprobado",
                      tone: detail.rec.passed ? ("success" as const) : ("danger" as const),
                    },
                  ]
                : []),
              { label: "Fecha", value: <small>{fullDate(r.date)}</small>, wide: true },
            ]}
          />
          {/* Con respuestas, AttemptDetail ya desglosa por materia. */}
          {!(answers.length > 0 && attempt) && <PorMateria data={r.porMateria} />}
          {answers.length > 0 && attempt ? (
            <AttemptDetail attempt={attempt} />
          ) : (
            <p className="adm-hint">Intento antiguo: no guardó el detalle pregunta por pregunta.</p>
          )}
        </>
      );
    }

    case "aon": {
      const a = detail.rec;
      const groups = new Map<string, typeof a.breakdown>();
      for (const b of a.breakdown ?? []) groups.set(b.group, [...(groups.get(b.group) ?? []), b]);
      return (
        <>
          <Facts
            items={[
              { label: "Puntuación", value: Math.round(a.score), tone: scoreTone(a.score) },
              {
                label: "Precisión",
                value: `${Math.round(a.accuracy)}%`,
                tone: scoreTone(a.accuracy),
              },
              { label: "Correctas", value: a.correct, tone: "success" },
              {
                label: "Incorrectas",
                value: a.incorrect,
                tone: a.incorrect ? "danger" : undefined,
              },
              { label: "Omitidas", value: a.omitted, tone: a.omitted ? "warning" : undefined },
              {
                label: "Resp. promedio",
                value: a.avgResponseSec === null ? "—" : `${a.avgResponseSec.toFixed(2)} s`,
              },
              {
                label: "Modalidad",
                value: <small>{a.mode === "exam" ? "Examen" : `Práctica N${a.level}`}</small>,
              },
              {
                label: "Nivel alcanzado",
                value: a.levelReached === 6 ? "Reto final" : a.levelReached,
              },
              { label: "Duración", value: <small>{fmtSecs(a.durationSec)}</small> },
              {
                label: "Interrupciones",
                value: a.interruptions,
                tone: a.interruptions ? "warning" : undefined,
                hint: "Veces que salió de la pestaña o pausó durante el ejercicio.",
              },
            ]}
          />
          <Metrics metrics={a.metrics ?? []} />
          {groups.size > 0 && (
            <Section title="Desglose">
              <div className="adm-dx-table-wrap">
                <table className="adm-dx-table">
                  <thead>
                    <tr>
                      <th>Grupo</th>
                      <th>Concepto</th>
                      <th className="is-num">Aciertos</th>
                      <th style={{ width: "34%" }}>%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from(groups.entries()).flatMap(([g, rows]) =>
                      rows.map((b, i) => {
                        const p = b.total > 0 ? Math.round((b.correct * 100) / b.total) : null;
                        return (
                          <tr key={`${g}-${b.label}-${i}`}>
                            <td style={{ color: "var(--adm-text-3)" }}>{i === 0 ? g : ""}</td>
                            <td>{b.label}</td>
                            <td className="is-num">
                              {b.correct}/{b.total}
                            </td>
                            <td>
                              <Meter
                                value={p}
                                tone={scoreTone(p)}
                                label={`${b.label}: ${p ?? 0}%`}
                              />
                            </td>
                          </tr>
                        );
                      }),
                    )}
                  </tbody>
                </table>
              </div>
            </Section>
          )}
          {a.advice && (
            <Section title="Consejo que recibió">
              <p className="adm-dx-advice">{a.advice}</p>
            </Section>
          )}
        </>
      );
    }

    case "ingles": {
      const e = detail.rec;
      const answers = e.answers ?? [];
      return (
        <>
          <Facts
            items={[
              { label: "Calificación", value: `${Math.round(e.score)}%`, tone: scoreTone(e.score) },
              { label: "Precisión", value: `${Math.round(e.accuracy)}%` },
              { label: "Correctas", value: `${e.correct}/${e.total}` },
              { label: "Omitidas", value: e.omitted, tone: e.omitted ? "warning" : undefined },
              { label: "Nivel alcanzado", value: e.levelReached },
              {
                label: "Modalidad",
                value: <small>{e.mode === "exam" ? "Examen" : `Práctica N${e.level}`}</small>,
              },
              { label: "Duración", value: <small>{fmtSecs(e.durationSec)}</small> },
              ...(e.playsUsed !== undefined
                ? [{ label: "Reproducciones", value: e.playsUsed }]
                : []),
            ]}
          />
          {answers.length > 0 && (
            <Section title={`Respuesta por respuesta (${answers.length})`}>
              <div className="adm-dx-table-wrap">
                <table className="adm-dx-table">
                  <thead>
                    <tr>
                      <th className="is-num">#</th>
                      <th>Ejercicio</th>
                      {/* Resultado primero: el id del reactivo es largo y en
                          móvil empujaba el resultado fuera de vista. */}
                      <th>Resultado</th>
                      <th className="is-num">Nivel</th>
                      <th className="is-num">Tiempo</th>
                      <th className="is-num">Audio</th>
                      <th>Reactivo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {answers.map((a, i) => (
                      <tr key={`${a.itemId}-${i}`}>
                        <td className="is-num">{i + 1}</td>
                        <td>{ENGLISH_EXERCISE_MAP[a.exerciseId]?.name ?? a.exerciseId}</td>
                        <td>
                          {a.choice === null ? (
                            <Pill size="sm" tone="warning">
                              Sin responder
                            </Pill>
                          ) : a.correct ? (
                            <Pill size="sm" tone="success" icon="check">
                              Correcta
                            </Pill>
                          ) : (
                            <Pill size="sm" tone="danger" icon="close">
                              Incorrecta
                            </Pill>
                          )}
                        </td>
                        <td className="is-num">{a.level}</td>
                        <td className="is-num">{a.timeSec.toFixed(1)} s</td>
                        <td className="is-num">{a.plays ?? "—"}</td>
                        <td
                          style={{
                            fontFamily: "var(--adm-mono)",
                            fontSize: 11.5,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {a.itemId}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          )}
        </>
      );
    }

    case "compass": {
      const c = detail.rec;
      return (
        <>
          <Facts
            items={[
              { label: "Puntuación", value: Math.round(c.score), tone: scoreTone(c.score) },
              {
                label: "Modalidad",
                value: <small>{compassModeLabel(c.mode, c.level)}</small>,
              },
              { label: "Duración", value: <small>{fmtSecs(c.durationSec)}</small> },
              {
                label: "Interrupciones",
                value: c.interruptions,
                tone: c.interruptions ? "warning" : undefined,
              },
              ...(c.interactions !== undefined
                ? [{ label: "Interacciones", value: c.interactions }]
                : []),
            ]}
          />
          <Metrics metrics={c.metrics ?? []} />
          {c.advice && (
            <Section title="Consejo que recibió">
              <p className="adm-dx-advice">{c.advice}</p>
            </Section>
          )}
        </>
      );
    }

    case "rtari": {
      const r = detail.rec;
      const d = r.debrief;
      const turns = r.turns ?? [];
      const examen = esExamenRtari(r);
      return (
        <>
          <Facts
            items={[
              {
                label: "Nivel OACI global",
                value: r.nivelGlobal ?? "—",
                tone: icaoTone(r.nivelGlobal),
                hint: "El más bajo de las seis áreas; 4 = operacional.",
              },
              {
                label: examen ? "Modo" : "Exigencia",
                value: (
                  <small>
                    {examen
                      ? "Examen de práctica"
                      : r.nivel === "exigente"
                        ? "Exigente"
                        : "Estándar"}
                  </small>
                ),
              },
              {
                label: examen ? "Tiempo hablado" : "Duración",
                value: <small>{fmtSecs(r.durationSec)}</small>,
              },
              {
                label: examen ? "Respuestas con voz" : "Intervenciones",
                value: examen
                  ? `${(r.clips ?? []).filter((c) => c.voz).length}`
                  : `${turns.filter((t) => t.role === "candidate").length}`,
                hint: "Veces que habló el estudiante.",
              },
              { label: examen ? "Ítems" : "Preguntas", value: r.questionIds?.length ?? 0 },
              ...(d?.confianza
                ? [
                    {
                      label: "Confianza",
                      value: <small>{d.confianza}</small>,
                      hint: `${d.evaluadores ?? 1} evaluaciones, ${d.conAudio ? "con audio" : "sólo con texto"}.`,
                    },
                  ]
                : []),
            ]}
          />
          {detail.recording?.audioUrl ? (
            <Section title="Grabación">
              <audio
                className="adm-dx-audio"
                controls
                preload="none"
                src={detail.recording.audioUrl}
              >
                <track kind="captions" />
              </audio>
              <p className="adm-hint" style={{ marginTop: 4 }}>
                Enlace temporal (1 h). Si caduca, recarga el expediente.
              </p>
              {turns.length > 0 && <TranscriptLink count={turns.length} />}
            </Section>
          ) : (
            <>
              {detail.recording && (
                <p className="adm-hint">
                  La grabación existe pero no tiene archivo de audio disponible.
                </p>
              )}
              {turns.length > 0 && <TranscriptLink count={turns.length} />}
            </>
          )}
          {d?.noEvaluable ? (
            <Section title="No evaluable">
              <p className="adm-dx-advice">{d.noEvaluable.mensaje}</p>
            </Section>
          ) : d ? (
            <>
              <Section title="Evaluación por área (escala OACI 1–6)">
                {rubricaAnterior(d) && (
                  <p className="adm-hint">
                    Rúbrica anterior: se calificó sin audio y no es comparable con las nuevas.
                  </p>
                )}
                <div className="adm-dx-icao">
                  {ICAO_SKILLS.map((s) => {
                    const lvl = d.niveles?.[s.id];
                    const tone = icaoTone(lvl);
                    return (
                      <div
                        key={s.id}
                        className={`adm-dx-icao-cell${tone !== "neutral" ? ` adm-tone-${tone}` : ""}`}
                        title={s.descripcion}
                      >
                        <span>{s.nombre}</span>
                        <strong>{lvl ?? "—"}</strong>
                        <span className="adm-dx-pips" aria-hidden="true">
                          {[1, 2, 3, 4, 5, 6].map((n) => (
                            <i key={n} className={lvl && n <= lvl ? "is-on" : undefined} />
                          ))}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {d.muestraCorta && (
                  <p className="adm-hint" style={{ marginTop: 6 }}>
                    Habló muy poco: la calificación no es confiable.
                  </p>
                )}
              </Section>
              {d.veredicto && (
                <Section title="Veredicto del examinador">
                  <p className="adm-dx-advice">{d.veredicto}</p>
                </Section>
              )}
              {d.areas?.length > 0 && (
                <Section title="Áreas a mejorar">
                  <div style={{ display: "grid", gap: 8 }}>
                    {d.areas.map((a, i) => (
                      <div key={i} className="adm-dx-fix">
                        <strong style={{ color: "var(--adm-text)" }}>
                          {ICAO_SKILLS.find((s) => s.id === a.skill)?.nombre ?? a.skill}
                        </strong>
                        <span style={{ color: "var(--adm-text-2)", fontSize: 13 }}>
                          {a.comentario}
                        </span>
                        {a.ejemplo && <span>Ejemplo: “{a.ejemplo}”</span>}
                      </div>
                    ))}
                  </div>
                </Section>
              )}
              {examen && (d.items?.length ?? 0) > 0 && (
                <Section title="Ítem por ítem">
                  <div style={{ display: "grid", gap: 8 }}>
                    {d.items!.map((it) => (
                      <div key={it.n} className="adm-dx-fix">
                        <strong style={{ color: "var(--adm-text)" }}>
                          {it.n}. {it.consigna ?? "Ítem"} · {it.cumplio.replace("_", " ")}
                        </strong>
                        {it.transcripcion && <span>“{it.transcripcion}”</span>}
                        {it.falto.length > 0 && <span>Faltó: {it.falto.join("; ")}</span>}
                      </div>
                    ))}
                  </div>
                </Section>
              )}
              {d.fortalezas?.length > 0 && (
                <Section title="Fortalezas">
                  <ul className="adm-dx-list">
                    {d.fortalezas.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </Section>
              )}
              {d.correcciones?.length > 0 && (
                <Section title="Correcciones de lo que dijo">
                  <div style={{ display: "grid", gap: 8 }}>
                    {d.correcciones.map((c, i) => (
                      <div key={i} className="adm-dx-fix">
                        <span>
                          Dijo: <s>{c.dijiste}</s>
                        </span>
                        <span>
                          Mejor: <b>{c.mejor}</b>
                        </span>
                        {c.porque && <span>{c.porque}</span>}
                      </div>
                    ))}
                  </div>
                </Section>
              )}
              {d.siguientes?.length > 0 && (
                <Section title="Siguientes pasos sugeridos">
                  <ul className="adm-dx-list">
                    {d.siguientes.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </Section>
              )}
            </>
          ) : (
            turns.length > 0 && (
              <p className="adm-hint">Esta entrevista no tiene evaluación guardada.</p>
            )
          )}
          <Section id="dx-transcript" title={`Transcripción (${turns.length} turnos)`}>
            {turns.length === 0 ? (
              <p className="adm-hint">
                {examen
                  ? "En el examen no hay conversación: cada respuesta está en Ítem por ítem."
                  : "Sin transcripción sincronizada."}
              </p>
            ) : (
              <div className="adm-dx-chat">
                {turns.map((t, i) => (
                  <div key={i} className={`adm-dx-msg is-${t.role}`}>
                    <span className="adm-dx-msg-who">
                      {t.role === "examiner" ? "Examinador" : "Estudiante"} · {mmss(t.at)}
                    </span>
                    <span className="adm-dx-msg-text">{t.text || "…"}</span>
                  </div>
                ))}
              </div>
            )}
          </Section>
        </>
      );
    }

    case "bitacora": {
      const b = detail.rec;
      return (
        <>
          <Facts
            items={[
              {
                label: "Estado de ánimo",
                value: (
                  <span style={{ fontFamily: "var(--adm-font)", fontSize: 14 }}>
                    {b.emotionIcon} {b.moodLabel || "—"}
                  </span>
                ),
              },
            ]}
          />
          <div className="adm-dx-meters">
            {(
              [
                ["Motivación", b.motiv],
                ["Concentración", b.conc],
                ...(b.conf ? [["Confianza", b.conf] as const] : []),
              ] as const
            ).map(([label, v]) => (
              <div key={label}>
                <label>
                  {label} · {v ? `${v}/5` : "—"}
                </label>
                <Meter
                  value={v ? v * 20 : null}
                  tone={v >= 4 ? "success" : v === 3 ? "warning" : "danger"}
                  label={label}
                  showValue={false}
                />
              </div>
            ))}
          </div>
          {b.materias?.length > 0 && (
            <Section title="Materias que se le dificultaron">
              <div className="adm-dx-metrics">
                {b.materias.map((m) => (
                  <Pill key={m} size="sm" tone="warning">
                    {m}
                  </Pill>
                ))}
              </div>
            </Section>
          )}
          <Section title="Lo que escribió">
            {b.text ? (
              <p className="adm-dx-quote">{b.text}</p>
            ) : (
              <p className="adm-hint">No escribió texto.</p>
            )}
          </Section>
          {b.pathyMsg && (
            <Section title="Respuesta de Pathy">
              <p className="adm-dx-quote is-pathy">{b.pathyMsg}</p>
            </Section>
          )}
        </>
      );
    }

    case "pathy": {
      const p = detail.rec;
      return (
        <>
          <Facts
            items={[
              {
                label: "Calificación",
                value: `${Math.round(p.scorePct)}%`,
                tone: scoreTone(p.scorePct),
              },
              { label: "Respondidas", value: p.answered },
              { label: "Errores", value: p.wrong, tone: p.wrong ? "danger" : undefined },
              { label: "Origen", value: <small>{p.origen}</small> },
            ]}
          />
          {p.puntos?.length > 0 && (
            <Section title="Puntos flojos detectados">
              <div className="adm-dx-metrics">
                {p.puntos.map((w, i) => (
                  <div key={i} className="adm-dx-metric">
                    <span>{w.label}</span>
                    <b>
                      {w.correct}/{w.total} · {Math.round(w.pct)}%
                    </b>
                  </div>
                ))}
              </div>
            </Section>
          )}
          {p.diagnostico && (
            <Section title="Diagnóstico">
              <p className="adm-dx-quote is-pathy">{p.diagnostico}</p>
            </Section>
          )}
          {p.confusiones?.length > 0 && (
            <Section title="Confusiones">
              <ul className="adm-dx-list">
                {p.confusiones.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </Section>
          )}
          {p.acciones?.length > 0 && (
            <Section title="Acciones sugeridas">
              <ul className="adm-dx-list">
                {p.acciones.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </Section>
          )}
        </>
      );
    }

    case "yaris": {
      const y = detail.rec;
      return (
        <>
          <Facts
            items={[
              {
                label: "Materia",
                value: <small>{y.materia ? materiaName(y.materia) : "—"}</small>,
              },
              { label: "Sección", value: <small>{y.seccion || "—"}</small> },
              { label: "Fuente", value: <small>{y.fuente || "—"}</small> },
              {
                label: "Estado",
                value: <small>{y.success ? "Respondida" : "Falló"}</small>,
                tone: y.success ? undefined : "danger",
              },
            ]}
          />
          {yarisRow ? (
            <YarisThread row={yarisRow} />
          ) : (
            <>
              <Section title="Preguntó">
                <p className="adm-dx-quote">{y.pregunta}</p>
              </Section>
              <Section title="Yaris respondió">
                <p className="adm-dx-quote is-pathy">{clip(y.respuesta, 4000)}</p>
              </Section>
            </>
          )}
        </>
      );
    }

    case "flash": {
      const f = detail.rec;
      const p = f.total > 0 ? Math.round((f.knew * 100) / f.total) : null;
      return (
        <Facts
          items={[
            { label: "Tarjetas", value: f.total },
            { label: "Las sabía", value: f.knew, tone: "success" },
            { label: "A repasar", value: f.review, tone: f.review ? "warning" : undefined },
            { label: "Dominio", value: p === null ? "—" : `${p}%`, tone: scoreTone(p) },
            { label: "Materia", value: <small>{materiaName(f.materia)}</small> },
          ]}
        />
      );
    }

    case "clase": {
      const c = detail.rec;
      return (
        <Facts
          items={[
            {
              label: "Visto",
              value: `${Math.round(c.pctVisto)}%`,
              tone: c.completada ? "success" : undefined,
            },
            { label: "Tiempo reproducido", value: <small>{fmtSecs(c.tiempoVistoSecs)}</small> },
            { label: "Completada", value: c.completada ? "Sí" : "No" },
            { label: "Última vez", value: <small>{fullDate(c.updatedAt)}</small> },
          ]}
        />
      );
    }

    case "lp":
      return detail.tema ? (
        <Facts
          items={[
            { label: "Tema", value: <small>{detail.tema.temaId}</small> },
            { label: "Estado", value: detail.tema.completado ? "Completado" : "En curso" },
            {
              label: "Dificultad percibida",
              value: detail.tema.dificultad ? `${detail.tema.dificultad}/5` : "—",
            },
          ]}
        />
      ) : detail.lp ? (
        <Facts
          items={[
            { label: "Learning Path", value: <small>{detail.lp.lpId}</small> },
            {
              label: "Iniciado",
              value: <small>{detail.lp.startedAt ? fullDate(detail.lp.startedAt) : "—"}</small>,
            },
            {
              label: "Último avance",
              value: <small>{detail.lp.updatedAt ? fullDate(detail.lp.updatedAt) : "—"}</small>,
            },
          ]}
        />
      ) : null;

    case "biblioteca": {
      const b = detail.rec;
      return (
        <Facts
          items={[
            { label: "Página actual", value: `${b.lastPage}/${b.totalPages}` },
            { label: "Más lejos", value: b.furthestPage },
            { label: "Páginas vistas", value: b.visited },
            { label: "Marcadores", value: b.bookmarks },
          ]}
        />
      );
    }

    case "fp": {
      const f = detail.rec;
      return (
        <Facts
          items={[
            {
              label: "Puntos",
              value: `${f.amount > 0 ? "+" : ""}${f.amount}`,
              tone: f.amount >= 0 ? "success" : "danger",
            },
            { label: "Regla", value: <small>{f.ruleKey}</small> },
            { label: "Actividad", value: <small>{f.activityType || "—"}</small> },
            { label: "Estado", value: <small>{f.status}</small> },
            ...(f.detail ? [{ label: "Detalle", value: <small>{f.detail}</small> }] : []),
          ]}
        />
      );
    }

    case "logro":
      return (
        <p className="adm-hint" style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Icon n="trophy" size={14} /> Desbloqueado el {fullDate(detail.rec.at)}.
        </p>
      );

    case "otros":
      return (
        <Facts
          items={[
            { label: "Evento", value: <small>{detail.rec.kind}</small> },
            { label: "Etiqueta", value: <small>{detail.rec.label || "—"}</small> },
          ]}
        />
      );
  }
}
