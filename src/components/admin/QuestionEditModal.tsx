/**
 * Editor de la pregunta reportada, dentro del panel de Soporte.
 *
 * Lee la fila real de `content` (colección `questions`) por id — no la copia
 * del ticket — para que la admin edite exactamente lo que ven las alumnas.
 * Si la pregunta ya no existe en la nube, cae al snapshot guardado con el
 * reporte y lo muestra en solo lectura.
 *
 * Presentación: clases `adm-` del design system (diálogo, campos, botones).
 * Este archivo no importa `ui.tsx` ni usa portal: su test lo ejecuta aislado
 * con un conjunto cerrado de módulos. El overlay es `position: fixed` y Soporte
 * no tiene contenedores con `transform`/`backdrop-filter` que lo recorten.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { QuestionImages } from "@/components/banco/QuestionImages";
import { supabase } from "@/integrations/supabase/client";
import { capLabel } from "@/lib/store/linea-aerea-meta";
import { rememberQuestion, type BankQuestion, type ReportQuestionSnapshot } from "@/lib/store";

interface CloudQuestion {
  id: string;
  text: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
  cite?: string;
  status?: string;
  materia?: string;
  fuente?: string;
  capitulo?: number;
  imagenes?: string[];
  [k: string]: unknown;
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

const metaPill = (text: string, mono = false) => (
  <span className={`adm-pill is-sm adm-tone-neutral${mono ? " is-mono" : ""}`}>
    <span>{text}</span>
  </span>
);

export function QuestionEditModal({
  questionId,
  snapshot,
  onClose,
  onFlash,
}: {
  questionId: string;
  snapshot?: ReportQuestionSnapshot;
  onClose: () => void;
  onFlash: (msg: string, error?: boolean) => void;
}) {
  const [row, setRow] = useState<CloudQuestion | null>(null);
  const [missing, setMissing] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [askDiscard, setAskDiscard] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const snapshotRef = useRef(snapshot);
  const loadedAs = useRef("");
  const panel = useRef<HTMLDivElement | null>(null);
  const uid = useId();

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  // Foco al abrir, scroll de la página bloqueado y foco devuelto al cerrar.
  useEffect(() => {
    panel.current?.focus();
    if (typeof document === "undefined") return;
    const prev = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      if (prev && document.contains(prev)) prev.focus?.();
    };
  }, []);

  useEffect(() => {
    let vivo = true;
    // La copia del reporte sólo sirve para la carga inicial. Los refrescos del
    // store crean nuevas referencias y no deben reinicializar el borrador.
    const initialSnapshot = snapshotRef.current;
    setCargando(true);
    setMissing(false);
    setRow(null);
    setAskDiscard(false);
    setLoadError(null);
    void (async () => {
      let data: { data?: unknown } | null = null;
      try {
        ({ data } = await supabase
          .from("content")
          .select("data")
          .eq("collection", "questions")
          .eq("id", questionId)
          .maybeSingle());
      } catch (e) {
        // Sin conexión (p. ej. modo demo): se explica en lugar de quedarse cargando.
        if (!vivo) return;
        setLoadError(e instanceof Error ? e.message : "No se pudo leer la pregunta.");
        setCargando(false);
        return;
      }
      if (!vivo) return;
      const q = (data?.data ?? null) as CloudQuestion | null;
      let loaded: CloudQuestion | null = null;
      if (q) {
        // "archivada" era una opción sólo de este editor: el Banco la llama "oculta".
        const status = q.status === "archivada" ? "oculta" : q.status;
        loaded = { ...q, status, options: [...(q.options ?? [])] };
      } else {
        setMissing(true);
        if (initialSnapshot) {
          loaded = {
            id: initialSnapshot.id,
            text: initialSnapshot.text,
            options: [...initialSnapshot.options],
            correctIndex: initialSnapshot.correctIndex,
            explanation: initialSnapshot.explanation ?? "",
            materia: initialSnapshot.materia,
            fuente: initialSnapshot.fuente,
            capitulo: initialSnapshot.capitulo,
            imagenes: initialSnapshot.imagenes,
          };
        }
      }
      loadedAs.current = JSON.stringify(loaded);
      setRow(loaded);
      setCargando(false);
    })();
    return () => {
      vivo = false;
    };
  }, [questionId]);

  const guardar = async () => {
    if (!row) return;
    setGuardando(true);
    const next = { ...row, updatedAt: new Date().toISOString() };
    const { error } = await supabase
      .from("content")
      .upsert({ collection: "questions", id: String(row.id), data: next });
    setGuardando(false);
    if (error) {
      onFlash("No se pudo guardar la pregunta", true);
      return;
    }
    // El Banco (si está abierto en esta sesión) debe ver ya la corrección y no
    // volver a subir su copia vieja.
    rememberQuestion(next as unknown as BankQuestion);
    onFlash("Pregunta actualizada");
    onClose();
  };

  const setField = (patch: Partial<CloudQuestion>) =>
    setRow((prev) => (prev ? { ...prev, ...patch } : prev));

  const dirty = !!row && JSON.stringify(row) !== loadedAs.current;
  /** Escape o clic fuera: si hay cambios, primero se pregunta. "Cancelar" descarta directo. */
  const softClose = () => {
    if (guardando) return;
    if (dirty) setAskDiscard(true);
    else onClose();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (askDiscard) setAskDiscard(false);
      else softClose();
      return;
    }
    if (e.key !== "Tab" || !panel.current) return;
    const list = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (list.length === 0) return;
    const first = list[0];
    const last = list[list.length - 1];
    const active = e.target as HTMLElement;
    if (e.shiftKey && (active === first || active === panel.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const reportedIndex =
    snapshot?.selectedIndex != null && snapshot.selectedIndex >= 0 ? snapshot.selectedIndex : null;
  const textEmpty = !!row && !row.text.trim();
  const correctEmpty = !!row && !(row.options[row.correctIndex] ?? "").trim();

  return (
    <div
      className="adm-dialog-layer is-top"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) softClose();
      }}
      onKeyDown={onKeyDown}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="Editar pregunta reportada"
        aria-describedby={`${uid}-d`}
        tabIndex={-1}
        data-adm-dialog=""
        className="adm-dialog"
        style={{ ["--adm-dialog-w" as string]: "760px" } as CSSProperties}
      >
        <div
          className="adm-dialog-head"
          style={{ paddingBottom: 14, borderBottom: "1px solid var(--adm-line)" }}
        >
          <span className="adm-dialog-icon adm-tone-gold" aria-hidden="true">
            <Icon n="help" size={18} />
          </span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2 className="adm-dialog-title">Pregunta reportada</h2>
            <div id={`${uid}-d`} className="adm-dialog-desc">
              Corrige el reactivo tal como lo ven las alumnas. Se guarda en el banco al pulsar
              Guardar.
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
              {metaPill(questionId, true)}
              {row?.materia ? metaPill(row.materia) : null}
              {row?.fuente ? metaPill(row.fuente) : null}
              {row?.capitulo ? metaPill(`${capLabel(row.fuente)} ${row.capitulo}`) : null}
              {dirty && (
                <span className="adm-pill is-sm adm-tone-gold">
                  <i className="adm-pill-dot" aria-hidden="true" />
                  <span>Cambios sin guardar</span>
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            title="Cerrar"
            className="adm-icon-btn is-sm is-ghost adm-dialog-close"
          >
            <Icon n="close" size={15} />
          </button>
        </div>

        <div className="adm-dialog-body" style={{ display: "grid", gap: 14 }}>
          {cargando && (
            <div role="status" aria-label="Cargando pregunta" style={{ display: "grid", gap: 10 }}>
              <span className="adm-skeleton" style={{ height: 70, borderRadius: 8 }} />
              <span className="adm-skeleton" style={{ height: 38, borderRadius: 8 }} />
              <span className="adm-skeleton" style={{ height: 38, borderRadius: 8 }} />
              <span className="adm-skeleton" style={{ height: 38, borderRadius: 8 }} />
            </div>
          )}

          {!cargando && !row && (
            <div className="adm-notice adm-tone-danger" role="alert">
              <span className="adm-notice-icon" aria-hidden="true">
                <Icon n="alert" size={16} />
              </span>
              <div className="adm-notice-body">
                {loadError ? (
                  <>
                    <strong className="adm-notice-title">
                      No se pudo leer la pregunta del banco
                    </strong>
                    {loadError}
                  </>
                ) : (
                  "Esta pregunta ya no existe en el banco y el reporte no incluye una copia."
                )}
              </div>
            </div>
          )}

          {!cargando && row && (
            <>
              {missing && (
                <div className="adm-notice adm-tone-warning" role="status">
                  <span className="adm-notice-icon" aria-hidden="true">
                    <Icon n="alert" size={16} />
                  </span>
                  <div className="adm-notice-body">
                    <strong className="adm-notice-title">Se muestra la copia del reporte</strong>
                    La pregunta ya no está en el banco. Al guardar se vuelve a publicar con este
                    contenido.
                  </div>
                </div>
              )}

              <div className="adm-field">
                <label htmlFor={`${uid}-text`} className="adm-label">
                  Enunciado
                </label>
                <textarea
                  id={`${uid}-text`}
                  className="adm-textarea"
                  value={row.text}
                  onChange={(e) => setField({ text: e.target.value })}
                  rows={3}
                  aria-invalid={textEmpty || undefined}
                />
                {textEmpty && <span className="adm-error-text">El enunciado está vacío.</span>}
              </div>

              {!!row.imagenes?.length && (
                <section aria-label="Imagen / recurso visual" style={{ minWidth: 0 }}>
                  <div className="adm-label" style={{ marginBottom: 6 }}>
                    Imagen / recurso visual
                  </div>
                  <QuestionImages
                    key={questionId}
                    files={row.imagenes}
                    fuente={row.fuente}
                    adminReview
                  />
                </section>
              )}

              <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
                <legend className="adm-label" style={{ marginBottom: 6, padding: 0 }}>
                  Opciones · marca la correcta
                </legend>
                <div style={{ display: "grid", gap: 8 }}>
                  {row.options.map((opt, i) => {
                    const letter = String.fromCharCode(65 + i);
                    const correct = row.correctIndex === i;
                    return (
                      <div
                        key={i}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "auto auto minmax(0, 1fr)",
                          alignItems: "center",
                          gap: 10,
                          padding: "6px 8px 6px 10px",
                          borderRadius: "var(--adm-radius)",
                          border: `1px solid ${correct ? "color-mix(in srgb, var(--adm-success) 45%, transparent)" : "var(--adm-line)"}`,
                          background: correct
                            ? "color-mix(in srgb, var(--adm-success) 8%, transparent)"
                            : "var(--adm-surface-sunken)",
                        }}
                      >
                        <input
                          type="radio"
                          name={`${uid}-correcta`}
                          checked={correct}
                          onChange={() => setField({ correctIndex: i })}
                          aria-label={`Marcar opción ${letter} como correcta`}
                          style={{ width: 18, height: 18, accentColor: "#7fd6a4", margin: 0 }}
                        />
                        <span
                          aria-hidden="true"
                          style={{
                            fontFamily: "var(--adm-mono)",
                            fontSize: 12,
                            fontWeight: 700,
                            color: correct ? "var(--adm-success)" : "var(--adm-text-3)",
                            width: 14,
                          }}
                        >
                          {letter}
                        </span>
                        <span
                          style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}
                        >
                          <input
                            className="adm-input"
                            value={opt}
                            aria-label={`Opción ${letter}`}
                            aria-invalid={(correct && correctEmpty) || undefined}
                            onChange={(e) => {
                              const options = [...row.options];
                              options[i] = e.target.value;
                              setField({ options });
                            }}
                            style={{ flex: 1, minWidth: 0 }}
                          />
                          {(correct || reportedIndex === i) && (
                            <span
                              style={{
                                display: "grid",
                                gap: 2,
                                justifyItems: "end",
                                fontFamily: "var(--adm-mono)",
                                fontSize: 10,
                                letterSpacing: ".08em",
                                textTransform: "uppercase",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {correct && (
                                <span style={{ color: "var(--adm-success)" }}>Correcta</span>
                              )}
                              {reportedIndex === i && (
                                <span style={{ color: "var(--adm-warning)" }}>
                                  Eligió la alumna
                                </span>
                              )}
                            </span>
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {reportedIndex !== null && (
                  <span className="adm-hint" style={{ display: "block", marginTop: 6 }}>
                    Respuesta elegida al reportar:{" "}
                    <strong style={{ color: "var(--adm-text)" }}>
                      {String.fromCharCode(65 + reportedIndex)}
                    </strong>
                  </span>
                )}
              </fieldset>

              <div className="adm-field">
                <label htmlFor={`${uid}-exp`} className="adm-label">
                  Explicación
                </label>
                <textarea
                  id={`${uid}-exp`}
                  className="adm-textarea"
                  value={row.explanation ?? ""}
                  onChange={(e) => setField({ explanation: e.target.value })}
                  rows={3}
                />
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
                  gap: 12,
                }}
              >
                <div className="adm-field">
                  <label htmlFor={`${uid}-cite`} className="adm-label">
                    Referencia
                  </label>
                  <input
                    id={`${uid}-cite`}
                    className="adm-input"
                    value={row.cite ?? ""}
                    onChange={(e) => setField({ cite: e.target.value })}
                  />
                </div>
                <div className="adm-field">
                  <label htmlFor={`${uid}-status`} className="adm-label">
                    Estado
                  </label>
                  <select
                    id={`${uid}-status`}
                    className="adm-select"
                    value={row.status ?? "publicada"}
                    onChange={(e) => setField({ status: e.target.value })}
                  >
                    <option value="publicada">Publicada</option>
                    <option value="borrador">Borrador</option>
                    <option value="oculta">Oculta</option>
                  </select>
                </div>
              </div>
            </>
          )}
        </div>

        {askDiscard && (
          <div
            role="alertdialog"
            aria-label="Descartar cambios"
            className="adm-notice adm-tone-warning"
            style={{ margin: "0 20px 12px" }}
          >
            <span className="adm-notice-icon" aria-hidden="true">
              <Icon n="alert" size={16} />
            </span>
            <div className="adm-notice-body">
              <strong className="adm-notice-title">¿Descartar los cambios?</strong>
              Tienes cambios sin guardar en esta pregunta.
            </div>
            <div className="adm-notice-action" style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className="adm-btn adm-btn-ghost is-sm"
                onClick={() => setAskDiscard(false)}
              >
                Seguir editando
              </button>
              <button type="button" className="adm-btn adm-btn-danger is-sm" onClick={onClose}>
                Descartar
              </button>
            </div>
          </div>
        )}

        <div className="adm-dialog-foot">
          <button type="button" onClick={onClose} className="adm-btn adm-btn-secondary">
            Cancelar
          </button>
          {row && (
            <button
              type="button"
              onClick={() => void guardar()}
              disabled={guardando}
              aria-busy={guardando || undefined}
              className="adm-btn adm-btn-primary"
            >
              {guardando ? (
                <span className="adm-spinner" aria-hidden="true" />
              ) : (
                <Icon n="check" size={16} />
              )}
              {guardando ? "Guardando…" : "Guardar cambios"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
