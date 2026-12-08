/** Panel Admin — Soporte y feedback (PRD 9.9): bandeja de reportes con lector y estados rápidos. */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { REPORT_TYPES } from "@/components/shared/ReportProblemModal";
import { QuestionEditModal } from "@/components/admin/QuestionEditModal";
import {
  ResponderReporteModal,
  RespuestasDelReporte,
} from "@/components/notificaciones/ResponderReporte";
import { sePuedeResponder } from "@/components/notificaciones/opciones";
import { AdminShell, Flash, fmtDateTime, timeAgo, useFlash } from "@/components/admin/AdminShell";
// La bandeja usa las clases `adm-cm-*`: sin este import, al entrar directo
// (recarga o enlace) la página se veía sin estilos.
import "@/components/admin/admin-comms.css";
import { SupportAutoReplyPanel } from "@/components/admin/config-fields";
import {
  Avatar,
  Button,
  DescriptionList,
  Drawer,
  DrawerSection,
  EmptyState,
  FormField,
  IconButton,
  KpiTile,
  Notice,
  Panel,
  Pill,
  SearchInput,
  Segmented,
  SelectInput,
  Skeleton,
  TextArea,
  toneAttrs,
  cx,
} from "@/components/admin/ui";
import type { AdminTone } from "@/lib/admin/admin-presentation";
import {
  cloudEnabled,
  flushCloudWrites,
  getReports,
  notificacionesDisponibles,
  refreshNotificaciones,
  updateReport,
  useStore,
  type Report,
  type ReportStatus,
} from "@/lib/store";

export const Route = createFileRoute("/admin/comunicacion/")({
  component: AdminSoportePage,
});

const ESTADOS: ReportStatus[] = ["pendiente", "en_proceso", "resuelto", "cerrado"];

const ESTADO_LABEL: Record<ReportStatus, string> = {
  pendiente: "Pendiente",
  en_proceso: "En proceso",
  resuelto: "Resuelto",
  cerrado: "Cerrado",
};

const ESTADO_TONE: Record<ReportStatus, AdminTone> = {
  pendiente: "warning",
  en_proceso: "info",
  resuelto: "success",
  cerrado: "neutral",
};

type Filtro = ReportStatus | "abiertos" | "todos";

const RAIL: {
  value: Filtro;
  label: string;
  tone: AdminTone;
  icon: Parameters<typeof KpiTile>[0]["icon"];
  hint: string;
}[] = [
  {
    value: "abiertos",
    label: "Abiertos",
    tone: "gold",
    icon: "headset",
    hint: "Pendientes + en proceso",
  },
  { value: "pendiente", label: "Pendientes", tone: "warning", icon: "alert", hint: "Sin atender" },
  { value: "en_proceso", label: "En proceso", tone: "info", icon: "clock", hint: "En revisión" },
  {
    value: "resuelto",
    label: "Resueltos",
    tone: "success",
    icon: "checkCircle",
    hint: "Atendidos",
  },
  { value: "cerrado", label: "Cerrados", tone: "neutral", icon: "lock", hint: "Archivados" },
  { value: "todos", label: "Todos", tone: "neutral", icon: "list", hint: "Sin filtro de estado" },
];

const enFiltro = (r: Report, f: Filtro) =>
  f === "todos"
    ? true
    : f === "abiertos"
      ? r.estado === "pendiente" || r.estado === "en_proceso"
      : r.estado === f;

const esPregunta = (r: Report) => Boolean(r.pregunta) || r.recurso.startsWith("q_");

function AdminSoportePage() {
  const { flash, showFlash } = useFlash();
  const navigate = useNavigate();
  const [fEstado, setFEstado] = useState<Filtro>("abiertos");
  const [fTipo, setFTipo] = useState("todos");
  const [query, setQuery] = useState("");
  const [abierto, setAbierto] = useState<string | null>(null);
  const [responder, setResponder] = useState(false);
  const [verPregunta, setVerPregunta] = useState(false);

  const reports = useStore(getReports);
  const disponibles = useStore(notificacionesDisponibles);
  // Para saber al momento si la alumna ya recibió cada respuesta.
  useEffect(() => {
    void refreshNotificaciones();
  }, []);

  const q = query.trim().toLowerCase();
  const base = reports.filter((r) => {
    if (fTipo !== "todos" && r.tipo !== fTipo) return false;
    if (
      q &&
      !(
        r.userName.toLowerCase().includes(q) ||
        r.userEmail.toLowerCase().includes(q) ||
        r.mensaje.toLowerCase().includes(q) ||
        r.seccion.toLowerCase().includes(q) ||
        r.recurso.toLowerCase().includes(q)
      )
    )
      return false;
    return true;
  });
  const filtered = base.filter((r) => enFiltro(r, fEstado));
  const conteo = (f: Filtro) => base.filter((r) => enFiltro(r, f)).length;
  const pendientes = reports.filter((r) => r.estado === "pendiente").length;

  const sel = reports.find((r) => r.id === abierto) ?? null;
  const idx = sel ? filtered.findIndex((r) => r.id === sel.id) : -1;

  const cambiarEstado = (r: Report, estado: ReportStatus) => {
    if (estado === r.estado) return;
    updateReport(r.id, { estado });
    // El aviso espera a la nube: si no se guardó, que se note.
    void flushCloudWrites(["reports"]).then((ok) =>
      showFlash(
        ok
          ? `Reporte marcado como "${ESTADO_LABEL[estado]}"`
          : "No se pudo guardar el estado en la nube. Se reintentará en unos segundos.",
        !ok,
      ),
    );
  };

  const abrir = (id: string | null) => {
    setAbierto(id);
    setResponder(false);
    setVerPregunta(false);
  };

  const puedeResponder = sel ? sePuedeResponder(sel) && disponibles !== false : false;
  const motivoNoResponder =
    disponibles === false
      ? "Falta activar las notificaciones en la base de datos"
      : "Este reporte no tiene una alumna registrada a quien avisarle";
  const filtrosActivos = q !== "" || fTipo !== "todos" || fEstado !== "abiertos";

  return (
    <AdminShell
      title="Soporte y feedback"
      active="soporte"
      maxWidth={1180}
      description="Reportes y comentarios de las estudiantes, del más reciente al más antiguo. Abre uno para leerlo completo, responderle a la alumna y dejar notas internas."
      actions={
        pendientes > 0 ? (
          <Pill tone="warning" dot>
            {pendientes} {pendientes === 1 ? "pendiente" : "pendientes"}
          </Pill>
        ) : (
          <Pill tone="success" icon="check">
            Bandeja al día
          </Pill>
        )
      }
    >
      <Flash flash={flash} />
      <div className="adm-stack">
        {disponibles === false && (
          <Notice tone="warn" title="Las respuestas a la alumna están desactivadas">
            Falta activar las notificaciones en la base de datos. Puedes cambiar estados y dejar
            notas, pero no responder desde aquí.
          </Notice>
        )}

        <div className="adm-rail" role="group" aria-label="Filtrar por estado">
          {RAIL.map((r) => (
            <KpiTile
              key={r.value}
              compact
              icon={r.icon}
              tone={r.tone}
              label={r.label}
              value={conteo(r.value).toLocaleString("es-MX")}
              hint={r.hint}
              active={fEstado === r.value}
              onClick={() => setFEstado(r.value)}
            />
          ))}
        </div>

        <div className="adm-filter-panel">
          <div className="adm-toolbar">
            <SearchInput
              className="adm-grow"
              value={query}
              onChange={setQuery}
              placeholder="Buscar por estudiante, mensaje, sección o recurso"
            />
            <SelectInput
              value={fTipo}
              onChange={(e) => setFTipo(e.target.value)}
              aria-label="Filtrar por tipo de reporte"
              style={{ width: "auto", flex: "1 1 220px", maxWidth: 300 }}
            >
              <option value="todos">Todos los tipos</option>
              {REPORT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </SelectInput>
          </div>
        </div>

        <div className="adm-result-line">
          <span aria-live="polite">
            <strong>{filtered.length}</strong> de <strong>{reports.length}</strong> reportes ·{" "}
            <strong>{pendientes}</strong> pendientes
          </span>
          {filtrosActivos && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setQuery("");
                setFTipo("todos");
                setFEstado("abiertos");
              }}
            >
              Limpiar filtros
            </Button>
          )}
        </div>

        <Panel body="none">
          {filtered.length === 0 ? (
            reports.length === 0 ? (
              <EmptyState
                icon="headset"
                title="Aún no hay reportes"
                text="Cuando una estudiante reporte un problema o deje un comentario, aparecerá aquí."
              />
            ) : fEstado === "abiertos" && !q && fTipo === "todos" ? (
              <EmptyState
                icon="checkCircle"
                title="Bandeja al día"
                text="No hay reportes pendientes ni en proceso."
                action={
                  <Button size="sm" onClick={() => setFEstado("todos")}>
                    Ver todos los reportes
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon="search"
                title="Sin resultados"
                text="No hay reportes que coincidan con los filtros."
              />
            )
          ) : (
            <ul className="adm-cm-inbox" aria-label="Reportes">
              {filtered.map((r) => {
                const t = toneAttrs(ESTADO_TONE[r.estado]);
                const respondido = (r.respuestas?.length ?? 0) > 0;
                return (
                  <li
                    key={r.id}
                    className={cx("adm-cm-inbox-item", t.className)}
                    style={t.style}
                    data-selected={abierto === r.id || undefined}
                  >
                    <button
                      type="button"
                      className="adm-cm-inbox-open"
                      data-report-row=""
                      onClick={() => abrir(r.id)}
                      aria-label={`Abrir reporte de ${r.userName}: ${r.tipo}, ${ESTADO_LABEL[r.estado]}`}
                    >
                      <Avatar name={r.userName || r.userEmail} size={34} />
                      <span className="adm-cm-inbox-main">
                        <span className="adm-cm-inbox-top">
                          <span className="adm-cm-inbox-name">
                            {r.userName || r.userEmail || "Anónimo"}
                          </span>
                          <span className="adm-cm-inbox-time" title={fmtDateTime(r.fecha)}>
                            {timeAgo(r.fecha)}
                          </span>
                        </span>
                        <span className="adm-cm-inbox-msg">{r.mensaje}</span>
                        <span className="adm-cm-inbox-meta">
                          <Pill size="sm" tone="violet">
                            {r.tipo}
                          </Pill>
                          {r.seccion && <span>{r.seccion}</span>}
                          {r.recurso && <span className="adm-num">{r.recurso}</span>}
                          {respondido && (
                            <Pill size="sm" tone="info" icon="radio">
                              Respondido
                            </Pill>
                          )}
                        </span>
                      </span>
                    </button>
                    <div className="adm-cm-inbox-quick">
                      <SelectInput
                        className={cx("adm-cm-status-select", t.className)}
                        style={t.style}
                        value={r.estado}
                        aria-label={`Estado del reporte de ${r.userName}`}
                        onChange={(e) => cambiarEstado(r, e.target.value as ReportStatus)}
                      >
                        {ESTADOS.map((k) => (
                          <option key={k} value={k}>
                            {ESTADO_LABEL[k]}
                          </option>
                        ))}
                      </SelectInput>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <SupportAutoReplyPanel onFlash={showFlash} />
      </div>

      <Drawer
        open={sel !== null}
        onClose={() => abrir(null)}
        width={600}
        label={sel ? `Reporte de ${sel.userName}` : "Reporte"}
        title={
          sel && (
            <span className="adm-cell-main">
              <Avatar name={sel.userName || sel.userEmail} size={38} />
              <span style={{ minWidth: 0 }}>
                <span className="adm-cell-title">{sel.userName || "Anónimo"}</span>
                <span className="adm-cell-sub">{sel.userEmail}</span>
              </span>
            </span>
          )
        }
        footer={
          sel && (
            <div className="adm-btn-row" style={{ width: "100%", flexWrap: "nowrap" }}>
              <IconButton
                icon="chevL"
                label="Reporte anterior"
                disabled={idx <= 0}
                onClick={() => idx > 0 && abrir(filtered[idx - 1].id)}
              />
              <IconButton
                icon="chevR"
                label="Reporte siguiente"
                disabled={idx < 0 || idx >= filtered.length - 1}
                onClick={() => idx >= 0 && idx < filtered.length - 1 && abrir(filtered[idx + 1].id)}
              />
              {idx >= 0 && (
                <span className="adm-muted adm-num" style={{ fontSize: 12 }}>
                  {idx + 1}/{filtered.length}
                </span>
              )}
              <span style={{ flex: 1 }} />
              {sel.estado === "resuelto" || sel.estado === "cerrado" ? (
                <Button size="sm" icon="refresh" onClick={() => cambiarEstado(sel, "pendiente")}>
                  Reabrir
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="success"
                  icon="check"
                  onClick={() => cambiarEstado(sel, "resuelto")}
                >
                  Marcar resuelto
                </Button>
              )}
            </div>
          )
        }
      >
        {sel && (
          <>
            <DrawerSection title="Estado">
              <Segmented
                label="Estado del reporte"
                value={sel.estado}
                onChange={(v) => cambiarEstado(sel, v)}
                options={ESTADOS.map((k) => ({ value: k, label: ESTADO_LABEL[k] }))}
              />
            </DrawerSection>

            <DrawerSection title="Reporte">
              <div className="adm-stack" style={{ gap: 12 }}>
                <blockquote className="adm-cm-quote">{sel.mensaje}</blockquote>
                <DescriptionList
                  items={[
                    {
                      label: "Tipo",
                      value: (
                        <Pill size="sm" tone="violet">
                          {sel.tipo}
                        </Pill>
                      ),
                    },
                    { label: "Recibido", value: fmtDateTime(sel.fecha), hint: timeAgo(sel.fecha) },
                    { label: "Sección", value: sel.seccion || "—" },
                    {
                      label: "Recurso",
                      value: (
                        <span className="adm-num" style={{ overflowWrap: "anywhere" }}>
                          {sel.recurso || "—"}
                        </span>
                      ),
                    },
                  ]}
                />
                {sel.pregunta && (
                  <div className="adm-stack" style={{ gap: 6 }}>
                    <span className="adm-eyebrow is-quiet">Pregunta reportada</span>
                    <p className="adm-cm-quote is-quiet">{sel.pregunta.text}</p>
                  </div>
                )}
              </div>
            </DrawerSection>

            <DrawerSection title="Acciones">
              <div className="adm-stack" style={{ gap: 10 }}>
                <div className="adm-btn-row">
                  <Button
                    variant="primary"
                    icon="radio"
                    onClick={() => setResponder(true)}
                    disabled={!puedeResponder}
                    title={puedeResponder ? undefined : motivoNoResponder}
                  >
                    {sel.respuestas?.length ? "Responder de nuevo" : "Responder a la alumna"}
                  </Button>
                  {esPregunta(sel) && (
                    <>
                      <Button icon="edit" onClick={() => setVerPregunta(true)}>
                        Ver y editar pregunta
                      </Button>
                      <Button
                        variant="ghost"
                        icon="help"
                        onClick={() =>
                          navigate({
                            to: "/admin/contenido/banco",
                            search: { q: sel.pregunta?.id || sel.recurso },
                          })
                        }
                      >
                        Abrir en Banco
                      </Button>
                    </>
                  )}
                </div>
                {!puedeResponder && <span className="adm-hint">{motivoNoResponder}.</span>}
                <RespuestasDelReporte r={sel} />
              </div>
            </DrawerSection>

            <DrawerSection title="Notas internas">
              <NotasInternas key={sel.id} reportId={sel.id} onFlash={showFlash} />
            </DrawerSection>
          </>
        )}
      </Drawer>

      {sel && (
        <ResponderReporteModal
          r={sel}
          open={responder}
          onClose={() => setResponder(false)}
          onFlash={showFlash}
        />
      )}
      {sel && verPregunta && (
        <QuestionEditModal
          questionId={sel.pregunta?.id || sel.recurso}
          snapshot={sel.pregunta}
          onClose={() => setVerPregunta(false)}
          onFlash={showFlash}
        />
      )}
    </AdminShell>
  );
}

/**
 * Las notas internas NO viven en `reports.data`: esa fila la puede leer la
 * alumna dueña del ticket. Se guardan en `report_admin_notes`, cuya RLS sólo
 * admite al equipo admin.
 */
function NotasInternas({
  reportId,
  onFlash,
}: {
  reportId: string;
  onFlash: (msg: string, error?: boolean) => void;
}) {
  const nube = cloudEnabled();
  const [notas, setNotas] = useState("");
  const [guardadas, setGuardadas] = useState("");
  const [notasListas, setNotasListas] = useState(false);
  const [errorCarga, setErrorCarga] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!nube) return;
    let vivo = true;
    void (async () => {
      try {
        const { data, error } = await supabase
          .from("report_admin_notes")
          .select("notes")
          .eq("report_id", reportId)
          .maybeSingle();
        if (!vivo) return;
        if (error) setErrorCarga(true);
        setNotas(data?.notes ?? "");
        setGuardadas(data?.notes ?? "");
        setNotasListas(true);
      } catch {
        if (vivo) setErrorCarga(true);
      }
    })();
    return () => {
      vivo = false;
    };
  }, [reportId, nube]);

  const guardarNotas = async () => {
    setGuardando(true);
    try {
      const { error } = await supabase
        .from("report_admin_notes")
        .upsert({ report_id: reportId, notes: notas, updated_at: new Date().toISOString() });
      if (!error) setGuardadas(notas);
      onFlash(error ? "No se pudieron guardar las notas" : "Notas guardadas", Boolean(error));
    } catch {
      onFlash("No se pudieron guardar las notas", true);
    } finally {
      setGuardando(false);
    }
  };

  if (!nube)
    return (
      <Notice tone="info">
        Las notas internas se guardan en la nube (solo las ve el equipo admin). En modo demo no
        están disponibles.
      </Notice>
    );

  if (!notasListas && !errorCarga)
    return (
      <div className="adm-stack" style={{ gap: 8 }} aria-busy="true">
        <Skeleton height={70} radius={8} />
        <Skeleton width={120} height={30} radius={8} style={{ justifySelf: "end" }} />
      </div>
    );

  const sucias = notas !== guardadas;
  return (
    <div className="adm-stack" style={{ gap: 10 }}>
      {errorCarga && (
        <Notice tone="error">
          {notasListas
            ? "No se pudieron leer las notas guardadas. Si guardas ahora, se reemplazan."
            : "No se pudieron cargar las notas de este reporte. Revisa tu conexión y vuelve a abrirlo."}
        </Notice>
      )}
      <FormField
        label="Notas de seguimiento"
        htmlFor={`notas-${reportId}`}
        hint="Solo visibles para el equipo admin; la alumna no las ve."
      >
        <TextArea
          id={`notas-${reportId}`}
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          rows={3}
          placeholder="Qué se revisó, a quién se escaló, qué falta…"
        />
      </FormField>
      <div className="adm-btn-row is-end">
        {sucias && <span className="adm-hint">Cambios sin guardar</span>}
        <Button
          size="sm"
          variant={sucias ? "primary" : "secondary"}
          icon="check"
          loading={guardando}
          disabled={!notasListas}
          onClick={() => void guardarNotas()}
        >
          Guardar notas
        </Button>
      </div>
    </div>
  );
}
