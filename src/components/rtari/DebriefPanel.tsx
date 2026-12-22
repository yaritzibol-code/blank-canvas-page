import { useState } from "react";
import { Icon, type FPIconName } from "@/components/ui/fp-icon";
import { ICAO_NIVEL_OPERACIONAL, ICAO_SKILLS, icaoLevel } from "@/modules/rtari/icao";
import {
  nivelGlobalDe,
  rubricaAnterior,
  type CumplioItem,
  type DebriefItem,
  type DebriefNivelArea,
  type RtariDebrief,
} from "@/modules/rtari/debrief";
import { EXAMEN_SECCIONES } from "@/modules/rtari/examen-formato";
import { getRtariQuestion } from "@/modules/rtari/questions";
import { esExamenRtari, type RtariSessionRecord } from "@/lib/store/rtari";
import { enlaceClip } from "@/lib/rtari-examen-cliente";
import "./rtari.css";

const NAVY = "#081A35";
const CORAL = "#7A5C1E";
const CREAM = "#F5F5F7";
const HAZE = "#4A5872";
const SALMON = "#EEE1C5";
const SERIF = "'Instrument Serif', serif";
const MONO = "'JetBrains Mono', monospace";

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontFamily: MONO,
        fontSize: "0.6rem",
        letterSpacing: "0.22em",
        textTransform: "uppercase",
        fontWeight: 700,
        color: "var(--fd-muted, #081A3566)",
        marginBottom: 10,
      }}
    >
      {children}
    </div>
  );
}

function Card({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div
      style={{
        background: "var(--fd-panel, white)",
        border: `1px solid ${NAVY}14`,
        borderRadius: "var(--fd-radius, 22px)",
        padding: "22px 24px",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** Barra de un área de la escala, del 1 al 6. */
function SkillBar({ id, nivel }: { id: string; nivel: number | undefined }) {
  const skill = ICAO_SKILLS.find((s) => s.id === id)!;
  const def = nivel ? icaoLevel(nivel) : null;

  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ display: "flex", color: def?.color ?? `${NAVY}44` }}>
          <Icon n={skill.icon as FPIconName} size={15} />
        </span>
        <span
          style={{
            fontSize: "0.86rem",
            fontWeight: 700,
            color: "var(--fd-text, #081A35)",
            flex: 1,
          }}
        >
          {skill.nombre}
        </span>
        <span
          style={{
            fontFamily: MONO,
            fontSize: "0.7rem",
            fontWeight: 800,
            color: def?.color ?? `${NAVY}55`,
          }}
        >
          {nivel ? `NIVEL ${nivel}` : "—"}
        </span>
      </div>
      <div style={{ display: "flex", gap: 3 }}>
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <span
            key={n}
            title={`Nivel ${n} — ${icaoLevel(n).nombre}`}
            style={{
              flex: 1,
              height: 6,
              borderRadius: 999,
              background: nivel && n <= nivel ? (def?.color ?? NAVY) : `${NAVY}12`,
              // El 4 es el corte operacional: se marca siempre.
              outline: n === ICAO_NIVEL_OPERACIONAL ? `1px dashed ${NAVY}55` : "none",
              outlineOffset: 2,
            }}
          />
        ))}
      </div>
      <div style={{ fontSize: "0.74rem", color: "var(--fd-muted, #4A5872)", lineHeight: 1.4 }}>
        {skill.descripcion}
      </div>
    </div>
  );
}

const CUMPLIO_TXT: Record<CumplioItem, string> = {
  si: "Completo",
  parcial: "A medias",
  no: "No lo lograste",
  sin_respuesta: "Sin respuesta",
  no_evaluable: "Sin audio, no cuenta",
};

function confianzaTxt(d: RtariDebrief): string {
  const oido = d.conAudio
    ? "Calificado con tu audio"
    : "Calificado sólo con la transcripción: sin audio no se puede medir pronunciación ni fluidez";
  if ((d.evaluadores ?? 1) < 2) return `${oido}.`;
  const veces = d.evaluadores === 3 ? "tres veces" : "dos veces";
  const acuerdo =
    d.confianza === "alta"
      ? "coincidió en las seis áreas"
      : d.confianza === "media"
        ? "varió un nivel en alguna área"
        : "varió dos niveles o más en alguna área, así que tómalo con reserva";
  return `${oido}, ${veces} por separado. El resultado ${acuerdo}.`;
}

const tono = (nivel: number) => (nivel >= ICAO_NIVEL_OPERACIONAL ? "#6fd6a0" : "#f2a65a");

function AreaDetalle({ a }: { a: DebriefNivelArea }) {
  const skill = ICAO_SKILLS.find((s) => s.id === a.skill)!;
  const def = a.nivel ? icaoLevel(a.nivel) : null;
  return (
    <details className="rt-area">
      <summary>
        <span className="rt-area-nivel" style={a.nivel ? { color: tono(a.nivel) } : undefined}>
          {a.nivel ?? "—"}
        </span>
        <span>
          <strong>{skill.nombre}</strong>
          <small>{def ? def.nombre : "Sin evidencia suficiente"}</small>
        </span>
        <span className="rt-area-barra" aria-hidden="true">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <i
              key={n}
              className={n === ICAO_NIVEL_OPERACIONAL ? "is-corte" : undefined}
              style={a.nivel && n <= a.nivel ? { background: tono(a.nivel) } : undefined}
            />
          ))}
        </span>
        <Icon n="chevD" size={16} />
      </summary>
      <div className="rt-area-cuerpo">
        {a.motivo && <p>{a.motivo}</p>}
        {a.evidencias.map((e, i) => (
          <blockquote key={i}>“{e.cita}”</blockquote>
        ))}
        {a.paraSubir && (
          <p>
            <strong>Para subir:</strong> {a.paraSubir}
          </p>
        )}
      </div>
    </details>
  );
}

function ItemDetalle({
  item,
  titulo,
  consigna,
  escuchar,
}: {
  item: DebriefItem;
  titulo: string;
  consigna?: string;
  escuchar?: () => Promise<string | null>;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [estado, setEstado] = useState<"" | "cargando" | "error">("");
  const oir = async () => {
    if (!escuchar) return;
    setEstado("cargando");
    const u = await escuchar();
    setUrl(u);
    setEstado(u ? "" : "error");
  };
  return (
    <details className="rt-item">
      <summary>
        <b>{item.n}</b>
        <span>{titulo}</span>
        <em data-cumplio={item.cumplio}>{CUMPLIO_TXT[item.cumplio]}</em>
        <Icon n="chevD" size={16} />
      </summary>
      <div className="rt-item-cuerpo">
        {consigna && <p className="rt-item-consigna">{consigna}</p>}
        {item.oiste && (
          <p>
            <small>Lo que decía el audio</small>
            {item.oiste}
          </p>
        )}
        {item.transcripcion && (
          <p>
            <small>Lo que contestaste</small>
            {item.transcripcion}
          </p>
        )}
        {escuchar &&
          (url ? (
            <audio controls autoPlay src={url} />
          ) : (
            <button
              type="button"
              className="rt-boton"
              onClick={() => void oir()}
              disabled={estado === "cargando"}
            >
              <Icon n="audio" size={15} />
              {estado === "error" ? "No cargó. Reintentar" : "Oír tu respuesta"}
            </button>
          ))}
        {(item.logrado.length > 0 || item.falto.length > 0) && (
          <ul>
            {item.logrado.map((x) => (
              <li key={`l-${x}`} className="is-logrado">
                <Icon n="check" size={14} /> {x}
              </li>
            ))}
            {item.falto.map((x) => (
              <li key={`f-${x}`}>
                <Icon n="close" size={14} /> {x}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

export function DebriefPanel({
  debrief,
  sesion,
  calificando,
  onRepetir,
  onRecalificar,
}: {
  debrief: RtariDebrief;
  sesion: RtariSessionRecord;
  calificando?: boolean;
  onRepetir: () => void;
  onRecalificar?: () => void;
}) {
  const { durationSec, turns } = sesion;
  const examen = esExamenRtari(sesion);
  const anterior = rubricaAnterior(debrief);
  const items = debrief.items ?? [];
  const seccionDe = (n: number) => (n <= 8 ? 1 : n <= 14 ? 2 : 3);
  const [verTranscripcion, setVerTranscripcion] = useState(false);
  const global = nivelGlobalDe(debrief);
  const def = global ? icaoLevel(global) : null;
  const aprueba = global !== null && global >= ICAO_NIVEL_OPERACIONAL;
  const min = `${Math.floor(durationSec / 60)}:${String(durationSec % 60).padStart(2, "0")}`;

  const repetir = (
    <div className="rt-pie">
      <button type="button" className="rt-boton is-oro" onClick={onRepetir}>
        <Icon n="refresh" size={16} /> {examen ? "Hacer otro examen" : "Hacer otra entrevista"}
      </button>
    </div>
  );

  if (debrief.noEvaluable)
    return (
      <div style={{ display: "grid", gap: 18 }}>
        <section className="rt-sin-nivel">
          <p>Sin calificación</p>
          <h2>
            {debrief.noEvaluable.motivo === "tecnico"
              ? "El audio no alcanzó para calificarte"
              : "Faltó que hablaras más"}
          </h2>
          <p>{debrief.noEvaluable.mensaje}</p>
        </section>
        {repetir}
      </div>
    );

  return (
    <div style={{ display: "grid", gap: 18 }}>
      {anterior && (
        <section className="rt-anterior">
          <p>
            <strong>Esta calificación usó la rúbrica anterior.</strong> No oía tu audio y podía
            tomar el eco del sinodal como respuesta tuya, así que no la compares con las nuevas.
          </p>
          {onRecalificar && (
            <button
              type="button"
              className="rt-boton is-oro"
              onClick={onRecalificar}
              disabled={calificando}
            >
              {calificando ? "Calificando" : "Recalificar"}
            </button>
          )}
        </section>
      )}
      {anterior && debrief.muestraCorta && (
        <div
          style={{
            display: "flex",
            gap: 10,
            alignItems: "flex-start",
            background: "var(--fd-panel, #FFF6E6)",
            border: "1px solid #E7C27D",
            borderRadius: "var(--fd-radius, 14px)",
            padding: "12px 16px",
            color: "#7A5310",
            fontSize: "0.86rem",
            lineHeight: 1.5,
          }}
        >
          <span style={{ display: "flex", paddingTop: 2 }}>
            <Icon n="alert" size={16} />
          </span>
          <span>
            Hablaste muy poco en esta entrevista, así que la calificación es sólo una referencia.
            Repítela contestando cada pregunta con al menos tres o cuatro oraciones.
          </span>
        </div>
      )}
      <div
        style={{
          background: NAVY,
          color: "white",
          borderRadius: "var(--fd-radius, 22px)",
          padding: "26px 28px",
          display: "grid",
          gridTemplateColumns: "auto minmax(0, 1fr)",
          gap: 24,
          alignItems: "center",
        }}
        className="fp-rtari-verdict"
      >
        <div style={{ textAlign: "center", minWidth: 130 }}>
          <div
            style={{
              fontFamily: MONO,
              fontSize: "0.56rem",
              letterSpacing: "0.2em",
              textTransform: "uppercase",
              color: "rgba(255,255,255,0.55)",
              fontWeight: 700,
            }}
          >
            Nivel OACI
          </div>
          <div
            style={{
              fontFamily: SERIF,
              fontStyle: "italic",
              fontSize: "4.2rem",
              lineHeight: 1,
              color: aprueba ? "#8FE3B0" : "#C7A052",
            }}
          >
            {global ?? "—"}
          </div>
          <div
            style={{
              fontFamily: MONO,
              fontSize: "0.62rem",
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              fontWeight: 700,
              color: "rgba(255,255,255,0.8)",
            }}
          >
            {def?.nombre ?? "sin evaluar"}
          </div>
        </div>

        <div>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 12px",
              borderRadius: 999,
              background: aprueba ? "rgba(143,227,176,0.16)" : "rgba(199,160,82,0.16)",
              color: aprueba ? "#8FE3B0" : "#C7A052",
              fontFamily: MONO,
              fontSize: "0.6rem",
              fontWeight: 800,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              marginBottom: 12,
            }}
          >
            <Icon n={aprueba ? "checkCircle" : "alert"} size={13} />
            {aprueba
              ? "Alcanza el nivel operacional"
              : global === null
                ? "Sin nivel global"
                : "Aún no llega al nivel 4"}
          </div>
          <p
            style={{
              margin: 0,
              fontSize: "1rem",
              lineHeight: 1.6,
              color: "rgba(255,255,255,0.92)",
            }}
          >
            {debrief.veredicto}
          </p>
          <div
            style={{
              marginTop: 14,
              display: "flex",
              gap: 16,
              flexWrap: "wrap",
              fontFamily: MONO,
              fontSize: "0.62rem",
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: "rgba(255,255,255,0.5)",
            }}
          >
            <span>Duración · {min}</span>
            {!examen && (
              <span>Turnos tuyos · {turns.filter((t) => t.role === "candidate").length}</span>
            )}
            <span>La calificación global es la más baja de las seis áreas</span>
          </div>
        </div>
      </div>

      {debrief.detalle && (
        <Card>
          <Eyebrow>Escala OACI · las seis áreas</Eyebrow>
          <p className="rt-confianza">{confianzaTxt(debrief)}</p>
          <div>
            {debrief.detalle.map((a) => (
              <AreaDetalle key={a.skill} a={a} />
            ))}
          </div>
        </Card>
      )}

      {items.length > 0 && (
        <Card>
          <Eyebrow>{examen ? "Ítem por ítem" : "Pregunta por pregunta"}</Eyebrow>
          {examen
            ? EXAMEN_SECCIONES.map((x) => (
                <section key={x.n} className="rt-grupo">
                  <h3>{x.nombre}</h3>
                  {items
                    .filter((it) => seccionDe(it.n) === x.n)
                    .map((it) => {
                      const clip = sesion.clips?.find((c) => c.n === it.n);
                      return (
                        <ItemDetalle
                          key={it.n}
                          item={it}
                          titulo={it.consigna ?? x.nombre}
                          escuchar={
                            clip && sesion.serverSessionId
                              ? () => enlaceClip(sesion.userId, sesion.serverSessionId!, clip)
                              : undefined
                          }
                        />
                      );
                    })}
                </section>
              ))
            : items.map((it) => (
                <ItemDetalle
                  key={it.n}
                  item={it}
                  titulo={
                    getRtariQuestion(sesion.questionIds[it.n - 1] ?? "")?.en ?? `Pregunta ${it.n}`
                  }
                />
              ))}
        </Card>
      )}

      {!debrief.detalle && (
        <Card>
          <Eyebrow>Escala OACI · las seis áreas</Eyebrow>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              gap: 20,
            }}
          >
            {ICAO_SKILLS.map((s) => (
              <SkillBar key={s.id} id={s.id} nivel={debrief.niveles[s.id]} />
            ))}
          </div>
        </Card>
      )}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
          gap: 18,
        }}
      >
        {debrief.fortalezas.length > 0 && (
          <Card>
            <Eyebrow>Lo que sí hiciste bien</Eyebrow>
            <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 8 }}>
              {debrief.fortalezas.map((f) => (
                <li
                  key={f}
                  style={{ fontSize: "0.9rem", color: "var(--fd-text, #081A35)", lineHeight: 1.55 }}
                >
                  {f}
                </li>
              ))}
            </ul>
          </Card>
        )}

        {!debrief.detalle && debrief.areas.length > 0 && (
          <Card>
            <Eyebrow>Lo que te está costando</Eyebrow>
            <div style={{ display: "grid", gap: 14 }}>
              {debrief.areas.map((a, i) => {
                const skill = ICAO_SKILLS.find((s) => s.id === a.skill);
                return (
                  <div key={`${a.skill}-${i}`}>
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        fontFamily: MONO,
                        fontSize: "0.6rem",
                        fontWeight: 800,
                        letterSpacing: "0.12em",
                        textTransform: "uppercase",
                        color: "var(--fd-gold, #7A5C1E)",
                        marginBottom: 4,
                      }}
                    >
                      <Icon n={(skill?.icon ?? "alert") as FPIconName} size={12} />
                      {skill?.nombre ?? a.skill}
                    </div>
                    <div
                      style={{
                        fontSize: "0.9rem",
                        color: "var(--fd-text, #081A35)",
                        lineHeight: 1.55,
                      }}
                    >
                      {a.comentario}
                    </div>
                    {a.ejemplo && (
                      <div
                        style={{
                          marginTop: 6,
                          padding: "8px 12px",
                          background: "var(--fd-panel, #F5F5F7)",
                          borderLeft: `3px solid ${SALMON}`,
                          borderRadius: 6,
                          fontFamily: SERIF,
                          fontStyle: "italic",
                          fontSize: "0.86rem",
                          color: "var(--fd-muted, #4A5872)",
                        }}
                      >
                        “{a.ejemplo}”
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        )}
      </div>
      {debrief.correcciones.length > 0 && (
        <Card>
          <Eyebrow>Cómo se dice bien</Eyebrow>
          <div style={{ display: "grid", gap: 12 }}>
            {debrief.correcciones.map((c, i) => (
              <div
                key={`${c.dijiste}-${i}`}
                style={{
                  border: `1px solid ${NAVY}12`,
                  borderRadius: "var(--fd-radius, 14px)",
                  padding: "12px 16px",
                  background: "var(--fd-panel, #F5F5F7)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    gap: 8,
                    alignItems: "flex-start",
                    fontSize: "0.9rem",
                    color: "var(--fd-muted, #4A5872)",
                    textDecoration: "line-through",
                    textDecorationColor: `${CORAL}66`,
                  }}
                >
                  <span
                    style={{
                      display: "flex",
                      color: "var(--fd-gold, #7A5C1E)",
                      paddingTop: 3,
                      textDecoration: "none",
                    }}
                  >
                    <Icon n="close" size={13} />
                  </span>
                  {c.dijiste}
                </div>
                <div
                  style={{
                    display: "flex",
                    gap: 8,
                    alignItems: "flex-start",
                    fontSize: "0.95rem",
                    color: "var(--fd-text, #081A35)",
                    fontWeight: 600,
                    marginTop: 6,
                  }}
                >
                  <span style={{ display: "flex", color: "#2F7D4F", paddingTop: 3 }}>
                    <Icon n="check" size={13} />
                  </span>
                  {c.mejor}
                </div>
                {c.porque && (
                  <div
                    style={{
                      fontSize: "0.8rem",
                      color: "var(--fd-muted, #4A5872)",
                      marginTop: 6,
                      paddingLeft: 21,
                    }}
                  >
                    {c.porque}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
          gap: 18,
        }}
      >
        {debrief.vocabulario.length > 0 && (
          <Card>
            <Eyebrow>Vocabulario para la próxima</Eyebrow>
            <div style={{ display: "grid", gap: 10 }}>
              {debrief.vocabulario.map((v) => (
                <div key={v.en}>
                  <div
                    style={{
                      fontSize: "0.9rem",
                      fontWeight: 700,
                      color: "var(--fd-text, #081A35)",
                    }}
                  >
                    {v.en}
                    <span style={{ fontWeight: 400, color: "var(--fd-muted, #4A5872)" }}>
                      {" "}
                      — {v.es}
                    </span>
                  </div>
                  {v.uso && (
                    <div
                      style={{
                        fontFamily: SERIF,
                        fontStyle: "italic",
                        fontSize: "0.85rem",
                        color: "var(--fd-muted, #4A5872)",
                        marginTop: 2,
                      }}
                    >
                      “{v.uso}”
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}

        {debrief.siguientes.length > 0 && (
          <Card>
            <Eyebrow>Tu siguiente práctica</Eyebrow>
            <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 8 }}>
              {debrief.siguientes.map((s) => (
                <li
                  key={s}
                  style={{ fontSize: "0.9rem", color: "var(--fd-text, #081A35)", lineHeight: 1.55 }}
                >
                  {s}
                </li>
              ))}
            </ol>
          </Card>
        )}
      </div>

      {turns.length > 0 && (
        <Card style={{ padding: verTranscripcion ? "22px 24px" : "16px 24px" }}>
          <button
            onClick={() => setVerTranscripcion((v) => !v)}
            aria-expanded={verTranscripcion}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              background: "none",
              border: "none",
              cursor: "pointer",
              font: "inherit",
              padding: 0,
              color: "var(--fd-text, #081A35)",
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700 }}>
              <Icon n="doc" size={16} />
              {verTranscripcion ? "Ocultar" : "Ver"} la transcripción completa
            </span>
            <Icon n={verTranscripcion ? "chevU" : "chevD"} size={16} />
          </button>
          {verTranscripcion && (
            <div style={{ display: "grid", gap: 10, marginTop: 16 }}>
              {turns.map((t, i) => (
                <div key={i} style={{ display: "flex", gap: 10 }}>
                  <span
                    style={{
                      fontFamily: MONO,
                      fontSize: "0.56rem",
                      fontWeight: 800,
                      letterSpacing: "0.1em",
                      textTransform: "uppercase",
                      color:
                        t.role === "examiner"
                          ? "var(--fd-gold, #7A5C1E)"
                          : "var(--fd-muted, #4A5872)",
                      minWidth: 66,
                      paddingTop: 4,
                    }}
                  >
                    {t.role === "examiner" ? "Sinodal" : "Tú"}
                  </span>
                  <span
                    style={{
                      fontSize: "0.9rem",
                      color: "var(--fd-text, #081A35)",
                      lineHeight: 1.55,
                    }}
                  >
                    {t.text}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {repetir}

      <style>{`
        @media (max-width: 640px) {
          .fp-rtari-verdict { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
