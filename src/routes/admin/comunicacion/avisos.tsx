/**
 * Panel Admin — Notificaciones.
 *
 * La admin escribe una "transmisión de radio" para todas las alumnas o para
 * las que elija (una a una o por segmento), decide cuánto tiempo aparece y ve
 * en vivo cómo le llegará. Abajo, lo enviado: quién ya lo recibió, terminarlo
 * antes o usarlo de nuevo.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AdminShell, Flash, fmtDateTime, timeAgo, useFlash } from "@/components/admin/AdminShell";
import {
  Button,
  buttonClass,
  ConfirmDialog,
  DescriptionList,
  Dialog,
  EmptyState,
  FilterChip,
  FormField,
  IconButton,
  Meter,
  Notice,
  Panel,
  Pill,
  SearchInput,
  Segmented,
  SkeletonRows,
  TextArea,
  TextInput,
  toneAttrs,
  cx,
} from "@/components/admin/ui";
import {
  BigOptions,
  CharCount,
  ComposerStep,
  ComposerSteps,
} from "@/components/admin/ui-extra-comms";
import { useAdminSubscriptions } from "@/components/admin/use-admin-subscriptions";
import { RadioTransmission } from "@/components/notificaciones/RadioTransmission";
import {
  ahoraLocalInput,
  DURACIONES,
  fechaCorta,
  finDeVigencia,
  KIND_COLOR,
  KIND_LABEL,
  TIPOS,
  type DuracionId,
} from "@/components/notificaciones/opciones";
import {
  classifyStudent,
  type StudentClassification,
  type StudentSegment,
} from "@/lib/admin/student-status";
import type { AdminTone } from "@/lib/admin/admin-presentation";
import {
  eliminarNotificacion,
  enviarNotificacion,
  estadoNotificacion,
  getNotiLecturas,
  getNotificaciones,
  getUsers,
  NOTIFICACIONES_NO_DISPONIBLES,
  notificacionesDisponibles,
  refreshNotificaciones,
  terminarNotificacion,
  useStore,
  type Notificacion,
  type NotiKind,
  type User,
} from "@/lib/store";

export const Route = createFileRoute("/admin/comunicacion/avisos")({
  component: AdminNotificacionesPage,
});

type Tipo = Exclude<NotiKind, "reporte">;

const MAX_TITULO = 80;
const MAX_MENSAJE = 600;

const PLANTILLAS: { label: string; tipo: Tipo; titulo: string; mensaje: string }[] = [
  {
    label: "Contenido nuevo",
    tipo: "aviso",
    titulo: "Nuevo contenido en FlightPath",
    mensaje: "Acabamos de agregar material nuevo para tu preparación. Entra y échale un vistazo.",
  },
  {
    label: "Recordatorio",
    tipo: "aviso",
    titulo: "Recordatorio",
    mensaje: "Te recordamos que ",
  },
  {
    label: "Mantenimiento",
    tipo: "importante",
    titulo: "Mantenimiento programado",
    mensaje:
      "La plataforma estará en mantenimiento unos minutos. Guarda tu avance antes; al volver todo seguirá donde lo dejaste.",
  },
  {
    label: "Felicitar",
    tipo: "logro",
    titulo: "¡Felicidades!",
    mensaje:
      "Vas increíble. Tu constancia se nota: sigue así, cada sesión te acerca a tu despegue.",
  },
];

const KIND_TONE: Record<NotiKind, AdminTone> = {
  aviso: "gold",
  importante: "danger",
  logro: "success",
  reporte: "info",
};

/** Segmentos para elegir alumnas de golpe (misma regla de Pro que la app). */
const SEGMENTOS: {
  id: string;
  label: string;
  tone: AdminTone;
  match: (k: StudentClassification) => boolean;
}[] = [
  { id: "pro", label: "Con Pro hoy", tone: "success", match: (k) => k.isPro },
  {
    id: "prueba_activa",
    label: "Prueba activa",
    tone: "violet",
    match: (k) => k.segment === "prueba_activa",
  },
  {
    id: "prueba_vencida",
    label: "Prueba vencida",
    tone: "warning",
    match: (k) => k.segment === "prueba_vencida",
  },
  { id: "basica", label: "Básica", tone: "neutral", match: (k) => k.segment === "basica" },
  {
    id: "cancelado",
    label: "Cancelado / vencido",
    tone: "danger",
    match: (k) => k.segment === "cancelado_vencido",
  },
];

/** Etiqueta corta del segmento en la lista (la completa va en el title). */
const SEG_CORTO: Record<StudentSegment, string> = {
  admin: "Admin",
  pro_stripe: "Pro",
  pro_admin: "Pro",
  pro_sin_verificar: "Pro",
  prueba_activa: "Prueba",
  prueba_vencida: "Prueba vencida",
  cancelado_vencido: "Cancelado",
  basica: "Básica",
};

/** Sin acentos ni mayúsculas, para buscar alumnas. */
function plano(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function nombreDe(u: User | undefined): string {
  return u?.nombre?.trim() || u?.email || "Alumna sin perfil";
}

function listaNombres(ids: string[], porId: Map<string, User>, max = 2): string {
  const nombres = ids.map((id) => nombreDe(porId.get(id)));
  if (nombres.length <= max) return nombres.join(" y ");
  return `${nombres.slice(0, max).join(", ")} y ${nombres.length - max} más`;
}

const alumnasTxt = (n: number) => (n === 1 ? "1 alumna" : `${n.toLocaleString("es-MX")} alumnas`);

function AdminNotificacionesPage() {
  const { flash, showFlash } = useFlash();
  const usuarios = useStore(getUsers);
  const alumnas = useMemo(
    () =>
      usuarios
        .filter((u) => u.role !== "admin")
        .sort((a, b) => nombreDe(a).localeCompare(nombreDe(b), "es")),
    [usuarios],
  );
  const porId = useMemo(() => new Map(usuarios.map((u) => [u.id, u])), [usuarios]);
  const lista = useStore(getNotificaciones);
  const disponible = useStore(notificacionesDisponibles);
  const subs = useAdminSubscriptions();
  const clasif = useMemo(() => {
    const now = Date.now();
    return new Map(
      alumnas.map((u) => [
        u.id,
        classifyStudent(u, subs.subs ? (subs.subs.get(u.id) ?? null) : undefined, now),
      ]),
    );
  }, [alumnas, subs.subs]);

  // No esperar al siguiente refresco en vivo (20 s) para ver lo enviado.
  useEffect(() => {
    void refreshNotificaciones();
  }, []);

  /* ── Composición ── */
  const [para, setPara] = useState<"all" | "users">("all");
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [tipo, setTipo] = useState<Tipo>("aviso");
  const [titulo, setTitulo] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [duracion, setDuracion] = useState<DuracionId>("1s");
  const [fecha, setFecha] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const [plantillaPend, setPlantillaPend] = useState<(typeof PLANTILLAS)[number] | null>(null);
  const [verTodasElegidas, setVerTodasElegidas] = useState(false);
  const composerRef = useRef<HTMLDivElement>(null);

  const fin = finDeVigencia(duracion, fecha);
  const destinatarias = para === "all" ? alumnas.length : elegidas.length;
  const faltantes = [
    !mensaje.trim() && "escribir el mensaje",
    para === "users" && elegidas.length === 0 && "elegir al menos una alumna",
    !fin && "elegir una fecha futura",
  ].filter(Boolean) as string[];
  const listo = faltantes.length === 0 && disponible !== false;

  const resultados = useMemo(() => {
    const q = plano(busqueda.trim());
    const hits = q ? alumnas.filter((u) => plano(`${u.nombre} ${u.email}`).includes(q)) : alumnas;
    return hits.slice(0, 60);
  }, [alumnas, busqueda]);

  const alternar = (id: string) =>
    setElegidas((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));

  const idsDeSegmento = (match: (k: StudentClassification) => boolean) =>
    alumnas
      .filter((u) => {
        const k = clasif.get(u.id);
        return k ? match(k) : false;
      })
      .map((u) => u.id);

  /** Añade el segmento entero; si ya estaba completo, lo quita. */
  const alternarSegmento = (ids: string[]) => {
    if (ids.length === 0) return;
    setElegidas((xs) => {
      const todos = ids.every((id) => xs.includes(id));
      if (todos) return xs.filter((x) => !ids.includes(x));
      return [...xs, ...ids.filter((id) => !xs.includes(id))];
    });
  };

  const aplicarPlantilla = (p: (typeof PLANTILLAS)[number]) => {
    setTipo(p.tipo);
    setTitulo(p.titulo);
    setMensaje(p.mensaje);
    setPreviewKey((k) => k + 1);
  };

  const usarPlantilla = (p: (typeof PLANTILLAS)[number]) => {
    if (titulo.trim() || mensaje.trim()) setPlantillaPend(p);
    else aplicarPlantilla(p);
  };

  const reusar = (n: Notificacion) => {
    setPara(n.audience);
    setElegidas(n.recipients.filter((id) => porId.has(id)));
    if (n.kind !== "reporte") setTipo(n.kind);
    setTitulo(n.title);
    setMensaje(n.body);
    setPreviewKey((k) => k + 1);
    composerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    showFlash("Copiada al compositor: revisa y envía cuando quieras");
  };

  const enviar = async () => {
    if (!fin) return;
    setEnviando(true);
    const res = await enviarNotificacion({
      audience: para,
      recipients: para === "all" ? [] : elegidas,
      kind: tipo,
      title: titulo,
      body: mensaje,
      endsAt: fin,
    });
    setEnviando(false);
    setConfirmar(false);
    if (!res.ok) {
      showFlash(res.error, true);
      return;
    }
    showFlash(
      para === "all"
        ? `Transmisión enviada a todas las alumnas`
        : `Transmisión enviada a ${destinatarias === 1 ? "1 alumna" : `${destinatarias} alumnas`}`,
    );
    setTitulo("");
    setMensaje("");
    setElegidas([]);
    setBusqueda("");
    setPara("all");
    setDuracion("1s");
    setFecha("");
  };

  const previewDestino =
    para === "all"
      ? "Todas las alumnas"
      : elegidas.length === 1
        ? nombreDe(porId.get(elegidas[0])).split(/\s+/)[0]
        : elegidas.length > 1
          ? `${elegidas.length} alumnas`
          : "Tu alumna";

  const destinoTexto =
    para === "all"
      ? `todas las alumnas (${destinatarias})`
      : destinatarias === 1
        ? nombreDe(porId.get(elegidas[0]))
        : `${destinatarias} alumnas`;

  /* ── Lista ── */
  const [filtro, setFiltro] = useState<"activa" | "terminada" | "todas">("activa");
  const [accion, setAccion] = useState<{ tipo: "terminar" | "eliminar"; n: Notificacion } | null>(
    null,
  );
  const [trabajando, setTrabajando] = useState(false);
  const conteo = {
    activa: lista.filter((n) => estadoNotificacion(n) === "activa").length,
    terminada: lista.filter((n) => estadoNotificacion(n) === "terminada").length,
  };
  const visibles = lista.filter((n) => filtro === "todas" || estadoNotificacion(n) === filtro);

  const ejecutar = async () => {
    if (!accion) return;
    setTrabajando(true);
    const ok =
      accion.tipo === "terminar"
        ? await terminarNotificacion(accion.n.id)
        : await eliminarNotificacion(accion.n.id);
    setTrabajando(false);
    setAccion(null);
    showFlash(
      ok
        ? accion.tipo === "terminar"
          ? "La transmisión dejó de mostrarse"
          : "Transmisión eliminada"
        : "No se pudo completar. Revisa tu conexión e inténtalo de nuevo.",
      !ok,
    );
  };

  const tipoDef = TIPOS.find((t) => t.id === tipo);
  const fechaInvalida = duracion === "fecha" && !fin;
  const MAX_CHIPS = 8;
  const chipsVisibles = verTodasElegidas ? elegidas : elegidas.slice(0, MAX_CHIPS);
  const sinElegirVisibles = resultados.filter((u) => !elegidas.includes(u.id));

  return (
    <AdminShell
      title="Notificaciones"
      active="notificaciones"
      maxWidth={1240}
      description="Escribe una transmisión para todas las alumnas o para las que elijas, decide cuánto tiempo aparece y mira en vivo cómo les llega. Abajo, el historial con quién ya la recibió."
      actions={
        <a href="#noti-enviadas" className={buttonClass("secondary")}>
          Historial
          <span className="adm-seg-count" style={{ marginLeft: 2 }}>
            {lista.length}
          </span>
        </a>
      }
    >
      <Flash flash={flash} />
      <div className="adm-stack-lg">
        {disponible === false && (
          <Notice tone="error" title="Falta activar las notificaciones.">
            {NOTIFICACIONES_NO_DISPONIBLES} En cuanto se aplique, este módulo funciona sin más
            cambios.
          </Notice>
        )}

        <div className="adm-split">
          {/* ── Composición ── */}
          <div ref={composerRef} style={{ scrollMarginTop: 82 }}>
            <Panel
              icon="radio"
              eyebrow="Nueva transmisión"
              title="Redactar"
              subtitle="Cuatro pasos. La vista previa se actualiza mientras escribes."
              footer={
                <div
                  className="adm-cm-compose-foot"
                  style={{ borderTop: 0, paddingTop: 0, width: "100%" }}
                >
                  <p aria-live="polite">
                    {disponible === false ? (
                      <>No se puede enviar hasta activar las notificaciones.</>
                    ) : faltantes.length > 0 ? (
                      <>Para enviar falta {faltantes.join(" y ")}.</>
                    ) : (
                      <>
                        Se envía a <strong className="adm-strong">{destinoTexto}</strong>
                        {fin && (
                          <>
                            {" "}
                            y aparece hasta el{" "}
                            <strong className="adm-strong">{fechaCorta(fin)}</strong>
                          </>
                        )}
                        .
                      </>
                    )}
                  </p>
                  <Button
                    variant="primary"
                    size="lg"
                    icon="send"
                    disabled={!listo}
                    onClick={() => setConfirmar(true)}
                  >
                    Revisar y enviar
                  </Button>
                </div>
              }
            >
              <ComposerSteps>
                <ComposerStep
                  n={1}
                  id="noti-paso-1"
                  title="¿A quién le llega?"
                  done={para === "all" || elegidas.length > 0}
                  aside={<span className="adm-num">{alumnasTxt(destinatarias)}</span>}
                >
                  <BigOptions
                    label="Destinatarias"
                    value={para}
                    onChange={setPara}
                    options={[
                      {
                        value: "all",
                        icon: "users",
                        title: "Todas las alumnas",
                        sub: "Cualquier plan",
                        count: alumnas.length.toLocaleString("es-MX"),
                      },
                      {
                        value: "users",
                        icon: "target",
                        title: "Elegir alumnas",
                        sub:
                          elegidas.length > 0
                            ? `${elegidas.length} ${elegidas.length === 1 ? "elegida" : "elegidas"}`
                            : "Por segmento o una a una",
                        count:
                          para === "users" ? elegidas.length.toLocaleString("es-MX") : undefined,
                      },
                    ]}
                  />

                  {para === "users" && (
                    <div className="adm-cm-picker">
                      <div className="adm-stack" style={{ gap: 8 }}>
                        <span className="adm-cm-picker-label" id="noti-seg-label">
                          Añadir un segmento completo
                        </span>
                        <div
                          className="adm-toolbar-row"
                          role="group"
                          aria-labelledby="noti-seg-label"
                        >
                          {SEGMENTOS.map((s) => {
                            const ids = idsDeSegmento(s.match);
                            const todos =
                              ids.length > 0 && ids.every((id) => elegidas.includes(id));
                            return (
                              <FilterChip
                                key={s.id}
                                tone={s.tone}
                                pressed={todos}
                                count={ids.length}
                                onClick={() => alternarSegmento(ids)}
                              >
                                {s.label}
                              </FilterChip>
                            );
                          })}
                        </div>
                        {subs.state !== "ok" && (
                          <span className="adm-hint">
                            {subs.state === "loading"
                              ? "Consultando Stripe; los segmentos Pro pueden ajustarse en unos segundos."
                              : "Sin datos de Stripe: Pro se calcula con el perfil, igual que en la app."}
                          </span>
                        )}
                      </div>

                      {elegidas.length > 0 && (
                        <div className="adm-stack" style={{ gap: 8 }}>
                          <div
                            className="adm-toolbar-row"
                            style={{ justifyContent: "space-between" }}
                          >
                            <span className="adm-cm-picker-label">
                              Elegidas · <span className="adm-num">{elegidas.length}</span>
                            </span>
                            <Button size="sm" variant="ghost" onClick={() => setElegidas([])}>
                              Quitar todas
                            </Button>
                          </div>
                          <div className="adm-cm-chosen">
                            {chipsVisibles.map((id) => (
                              <FilterChip key={id} onRemove={() => alternar(id)}>
                                {nombreDe(porId.get(id))}
                              </FilterChip>
                            ))}
                            {elegidas.length > MAX_CHIPS && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setVerTodasElegidas((v) => !v)}
                              >
                                {verTodasElegidas
                                  ? "Ver menos"
                                  : `y ${elegidas.length - MAX_CHIPS} más`}
                              </Button>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="adm-toolbar">
                        <SearchInput
                          className="adm-grow"
                          value={busqueda}
                          onChange={setBusqueda}
                          placeholder="Busca por nombre o correo…"
                          label="Buscar alumnas"
                          shortcut={false}
                        />
                        {sinElegirVisibles.length > 0 && busqueda.trim() && (
                          <Button
                            size="sm"
                            icon="plus"
                            onClick={() =>
                              setElegidas((xs) => [...xs, ...sinElegirVisibles.map((u) => u.id)])
                            }
                          >
                            Añadir {sinElegirVisibles.length}
                          </Button>
                        )}
                      </div>
                      <div className="adm-cm-pick-list" role="group" aria-label="Alumnas">
                        {resultados.length === 0 ? (
                          <EmptyState
                            compact
                            icon="search"
                            title={`Ninguna alumna coincide con “${busqueda.trim()}”`}
                          />
                        ) : (
                          resultados.map((u) => {
                            const on = elegidas.includes(u.id);
                            const k = clasif.get(u.id);
                            return (
                              <label key={u.id} className={cx("adm-cm-pick-row", on && "is-on")}>
                                <input
                                  type="checkbox"
                                  className="adm-checkbox"
                                  checked={on}
                                  onChange={() => alternar(u.id)}
                                />
                                <span className="adm-cm-pick-main">
                                  <span className="adm-cell-title">{nombreDe(u)}</span>
                                  <span className="adm-cell-sub adm-truncate">{u.email}</span>
                                </span>
                                {/* Misma regla que la app: una prueba vencida ya no es Pro. */}
                                {k && k.segment !== "basica" && (
                                  <Pill size="sm" color={k.color} title={k.label}>
                                    {SEG_CORTO[k.segment]}
                                  </Pill>
                                )}
                              </label>
                            );
                          })
                        )}
                      </div>
                      {resultados.length === 60 && (
                        <span className="adm-hint">
                          Se muestran 60. Escribe un nombre o usa un segmento para llegar a las
                          demás.
                        </span>
                      )}
                    </div>
                  )}
                </ComposerStep>

                <ComposerStep
                  n={2}
                  id="noti-paso-2"
                  title="¿Qué tipo de mensaje es?"
                  done
                  aside={KIND_LABEL[tipo]}
                >
                  <BigOptions
                    variant="kinds"
                    label="Tipo de mensaje"
                    value={tipo}
                    onChange={setTipo}
                    options={TIPOS.map((t) => ({
                      value: t.id,
                      title: t.label,
                      dot: true,
                      tone: KIND_TONE[t.id],
                    }))}
                  />
                  <span className="adm-hint">{tipoDef?.ayuda}</span>
                </ComposerStep>

                <ComposerStep
                  n={3}
                  id="noti-paso-3"
                  title="Escribe el mensaje"
                  done={!!mensaje.trim()}
                  aside={mensaje.trim() ? "Listo" : "Obligatorio"}
                >
                  <div className="adm-toolbar-row">
                    <span className="adm-cm-picker-label">Plantillas:</span>
                    {PLANTILLAS.map((p) => (
                      <FilterChip key={p.label} icon="doc" onClick={() => usarPlantilla(p)}>
                        {p.label}
                      </FilterChip>
                    ))}
                  </div>
                  <FormField
                    htmlFor="noti-titulo"
                    label={
                      <>
                        Título{" "}
                        <span className="adm-muted" style={{ fontWeight: 500 }}>
                          (opcional)
                        </span>
                      </>
                    }
                  >
                    <TextInput
                      id="noti-titulo"
                      value={titulo}
                      maxLength={MAX_TITULO}
                      onChange={(e) => setTitulo(e.target.value)}
                      placeholder="Ej. Nuevo simulador disponible"
                    />
                    <CharCount value={titulo} max={MAX_TITULO} />
                  </FormField>
                  <FormField
                    htmlFor="noti-mensaje"
                    label="Mensaje"
                    required
                    hint="Corto y claro funciona mejor."
                  >
                    <TextArea
                      id="noti-mensaje"
                      value={mensaje}
                      maxLength={MAX_MENSAJE}
                      onChange={(e) => setMensaje(e.target.value)}
                      rows={5}
                      placeholder="Lo que quieres que lean."
                    />
                    <CharCount value={mensaje} max={MAX_MENSAJE} />
                  </FormField>
                </ComposerStep>

                <ComposerStep
                  n={4}
                  id="noti-paso-4"
                  title="¿Cuánto tiempo aparece?"
                  done={!!fin}
                  aside={fin ? `hasta ${fechaCorta(fin)}` : undefined}
                >
                  <div className="adm-toolbar-row" role="group" aria-label="Duración">
                    {DURACIONES.map((d) => (
                      <FilterChip
                        key={d.id}
                        pressed={duracion === d.id}
                        onClick={() => setDuracion(d.id)}
                      >
                        {d.label}
                      </FilterChip>
                    ))}
                  </div>
                  {duracion === "fecha" && (
                    <FormField
                      htmlFor="noti-fecha"
                      label="Aparece hasta"
                      error={fecha && fechaInvalida ? "Elige una fecha y hora futuras." : undefined}
                    >
                      <TextInput
                        id="noti-fecha"
                        type="datetime-local"
                        value={fecha}
                        min={ahoraLocalInput()}
                        invalid={!!fecha && fechaInvalida}
                        onChange={(e) => setFecha(e.target.value)}
                        style={{ maxWidth: 280 }}
                      />
                    </FormField>
                  )}
                  <span className="adm-hint">
                    {fin ? (
                      <>
                        Le aparece a cada alumna al entrar, hasta el{" "}
                        <strong className="adm-strong">{fechaCorta(fin)}</strong>. Sale una sola
                        vez: al tocar «Recibido» ya no le vuelve a aparecer.
                      </>
                    ) : (
                      "Elige el día y la hora en que deja de aparecer."
                    )}
                  </span>
                </ComposerStep>
              </ComposerSteps>
            </Panel>
          </div>

          {/* ── Vista previa y resumen ── */}
          <aside className="adm-cm-sticky adm-stack" aria-label="Vista previa">
            <Panel
              icon="eye"
              title="Así le llega a tu alumna"
              actions={
                <IconButton
                  icon="refresh"
                  size="sm"
                  ghost
                  label="Repetir la animación"
                  onClick={() => setPreviewKey((k) => k + 1)}
                />
              }
            >
              <RadioTransmission
                key={previewKey}
                modo="preview"
                noti={{
                  kind: tipo,
                  title: titulo.trim(),
                  body: mensaje.trim() || "Escribe tu mensaje y aquí verás cómo le llega.",
                  data: {},
                  createdAt: new Date().toISOString(),
                }}
                destinatario={previewDestino}
                onRecibido={() => setPreviewKey((k) => k + 1)}
              />
            </Panel>
            <Panel icon="users" title="Alcance" body="tight">
              <div className="adm-stack" style={{ gap: 12 }}>
                <div className="adm-cm-reach">
                  <span className="adm-cm-reach-num">{destinatarias.toLocaleString("es-MX")}</span>
                  <span className="adm-cm-reach-label">
                    {destinatarias === 1 ? "alumna la recibirá" : "alumnas la recibirán"}
                    <br />
                    <span className="adm-muted">
                      {para === "all"
                        ? "Todas las registradas"
                        : elegidas.length > 0
                          ? listaNombres(elegidas, porId, 2)
                          : "Aún no eliges a nadie"}
                    </span>
                  </span>
                </div>
                <DescriptionList
                  layout="rows"
                  items={[
                    {
                      label: "Tipo",
                      value: (
                        <Pill size="sm" tone={KIND_TONE[tipo]} dot>
                          {KIND_LABEL[tipo]}
                        </Pill>
                      ),
                    },
                    { label: "Aparece hasta", value: fin ? fechaCorta(fin) : "—" },
                  ]}
                />
              </div>
            </Panel>
          </aside>
        </div>

        {/* ── Enviadas ── */}
        <section aria-labelledby="noti-enviadas-t" id="noti-enviadas" className="adm-cm-anchor">
          <div className="adm-section-head">
            <div style={{ minWidth: 0 }}>
              <p className="adm-eyebrow">Historial</p>
              <h2 id="noti-enviadas-t" className="adm-section-title">
                Transmisiones enviadas
              </h2>
              <p className="adm-section-desc">
                Las activas siguen apareciendo a quien aún no toca «Recibido».
              </p>
            </div>
            <Segmented
              label="Filtrar transmisiones"
              value={filtro}
              onChange={setFiltro}
              options={[
                { value: "activa", label: "Activas", count: conteo.activa },
                { value: "terminada", label: "Terminadas", count: conteo.terminada },
                { value: "todas", label: "Todas", count: lista.length },
              ]}
            />
          </div>

          {visibles.length === 0 ? (
            disponible === null && lista.length === 0 ? (
              <Panel>
                <SkeletonRows rows={3} />
              </Panel>
            ) : (
              <Panel>
                <EmptyState
                  icon="radio"
                  title={
                    filtro === "activa"
                      ? "No hay transmisiones activas"
                      : filtro === "terminada"
                        ? "Todavía no termina ninguna transmisión"
                        : "Aún no has enviado transmisiones"
                  }
                  text={
                    filtro === "activa"
                      ? "Escribe una arriba y aparecerá aquí."
                      : filtro === "todas"
                        ? "Cuando envíes la primera, verás aquí quién ya la recibió."
                        : undefined
                  }
                />
              </Panel>
            )
          ) : (
            <div className="adm-cm-tx-list">
              {visibles.map((n) => (
                <FilaTransmision
                  key={n.id}
                  n={n}
                  alumnas={alumnas}
                  porId={porId}
                  onReusar={() => reusar(n)}
                  onTerminar={() => setAccion({ tipo: "terminar", n })}
                  onEliminar={() => setAccion({ tipo: "eliminar", n })}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {/* ── Confirmación de envío ── */}
      <Dialog
        open={confirmar}
        onClose={() => !enviando && setConfirmar(false)}
        icon="send"
        title="¿Enviar esta transmisión?"
        description="Revisa a quién le llega: una vez enviada, les aparece al entrar."
        size="md"
        footer={
          <>
            <Button disabled={enviando} onClick={() => setConfirmar(false)}>
              Revisar
            </Button>
            <Button
              variant="primary"
              icon="send"
              loading={enviando}
              onClick={() => void enviar()}
              data-autofocus=""
            >
              {enviando
                ? "Enviando…"
                : para === "all"
                  ? "Enviar a todas"
                  : `Enviar a ${alumnasTxt(destinatarias)}`}
            </Button>
          </>
        }
      >
        <div className="adm-stack" style={{ gap: 16 }}>
          <div
            className="adm-cm-readonly"
            style={{ borderStyle: "solid", borderColor: "var(--adm-line-gold)" }}
          >
            <span className="adm-eyebrow">La recibe</span>
            <div className="adm-cm-reach">
              <span className="adm-cm-reach-num">{destinatarias.toLocaleString("es-MX")}</span>
              <span className="adm-cm-reach-label">
                {para === "all"
                  ? "alumnas: todas las registradas"
                  : destinatarias === 1
                    ? "alumna"
                    : "alumnas elegidas"}
                <br />
                <span className="adm-muted">
                  {para === "all"
                    ? "Le aparece a cada una la próxima vez que entre."
                    : listaNombres(elegidas, porId, 3)}
                </span>
              </span>
            </div>
          </div>
          <DescriptionList
            layout="rows"
            items={[
              {
                label: "Tipo",
                value: (
                  <Pill size="sm" tone={KIND_TONE[tipo]} dot>
                    {KIND_LABEL[tipo]}
                  </Pill>
                ),
              },
              { label: "Aparece hasta", value: fin ? fechaCorta(fin) : "—" },
            ]}
          />
          <div className="adm-stack" style={{ gap: 6 }}>
            <span className="adm-eyebrow is-quiet">Mensaje</span>
            <blockquote className="adm-cm-quote">
              {titulo.trim() && (
                <strong className="adm-strong" style={{ display: "block" }}>
                  {titulo.trim()}
                </strong>
              )}
              {mensaje.trim()}
            </blockquote>
          </div>
        </div>
      </Dialog>

      <ConfirmDialog
        open={!!accion}
        danger={accion?.tipo === "eliminar"}
        busy={trabajando}
        title={
          accion?.tipo === "eliminar" ? "¿Eliminar la transmisión?" : "¿Terminar la transmisión?"
        }
        body={
          accion?.tipo === "eliminar"
            ? "Deja de aparecer y se borra de la lista junto con sus confirmaciones de recibido. No se puede deshacer."
            : "Deja de aparecerles desde ahora a las alumnas que aún no la reciben. Queda en la lista como terminada."
        }
        confirmLabel={
          trabajando ? "Un momento…" : accion?.tipo === "eliminar" ? "Eliminar" : "Terminar ahora"
        }
        cancelLabel="Cancelar"
        onConfirm={() => void ejecutar()}
        onCancel={() => !trabajando && setAccion(null)}
      />

      <ConfirmDialog
        open={!!plantillaPend}
        title="¿Reemplazar lo que llevas escrito?"
        body={
          plantillaPend ? (
            <>
              La plantilla <strong className="adm-strong">«{plantillaPend.label}»</strong> sustituye
              el título, el mensaje y el tipo actuales.
            </>
          ) : null
        }
        confirmLabel="Usar plantilla"
        cancelLabel="Conservar lo mío"
        onConfirm={() => {
          if (plantillaPend) aplicarPlantilla(plantillaPend);
          setPlantillaPend(null);
        }}
        onCancel={() => setPlantillaPend(null)}
      />
    </AdminShell>
  );
}

/* ───────────────────────── Piezas ───────────────────────── */

function FilaTransmision({
  n,
  alumnas,
  porId,
  onReusar,
  onTerminar,
  onEliminar,
}: {
  n: Notificacion;
  alumnas: User[];
  porId: Map<string, User>;
  onReusar: () => void;
  onTerminar: () => void;
  onEliminar: () => void;
}) {
  const lecturas = useStore(() => getNotiLecturas(n.id));
  const [verQuien, setVerQuien] = useState(false);
  const estado = estadoNotificacion(n);
  const t = toneAttrs(null, KIND_COLOR[n.kind]);

  const destinatarias = n.audience === "all" ? alumnas.map((u) => u.id) : n.recipients;
  const recibio = new Map(lecturas.map((l) => [l.userId, l.readAt]));
  const recibidas = destinatarias.filter((id) => recibio.has(id));
  const pendientes = destinatarias.filter((id) => !recibio.has(id));
  const total = destinatarias.length;
  const pct = total > 0 ? Math.round((recibidas.length / total) * 100) : 0;
  const titulo = n.title || n.body.split("\n")[0].slice(0, 80);

  return (
    <article
      className={cx("adm-cm-tx", t.className, estado === "terminada" && "is-ended")}
      style={t.style}
    >
      <div className="adm-cm-tx-head">
        <div className="adm-cm-tx-main">
          <div className="adm-cm-tx-pills">
            <Pill size="sm" tone={KIND_TONE[n.kind]}>
              {KIND_LABEL[n.kind]}
            </Pill>
            <Pill
              size="sm"
              tone={estado === "activa" ? "success" : "neutral"}
              dot={estado === "activa"}
            >
              {estado === "activa" ? "Activa" : "Terminada"}
            </Pill>
          </div>
          <h3 className="adm-cm-tx-title">{titulo}</h3>
          <p className="adm-cm-tx-body">{n.body}</p>
          {n.kind === "reporte" && n.data.pregunta && (
            <p className="adm-muted" style={{ margin: 0, fontSize: 12 }}>
              Sobre la pregunta: “{n.data.pregunta.slice(0, 120)}
              {n.data.pregunta.length > 120 ? "…" : ""}”
            </p>
          )}
        </div>
        <div className="adm-btn-row" style={{ gap: 6 }}>
          {n.kind !== "reporte" && (
            <Button
              size="sm"
              variant="ghost"
              icon="refresh"
              onClick={onReusar}
              aria-label={`Usar de nuevo: ${titulo}`}
            >
              Usar de nuevo
            </Button>
          )}
          {estado === "activa" && (
            <Button
              size="sm"
              icon="pause"
              onClick={onTerminar}
              aria-label={`Terminar ahora: ${titulo}`}
            >
              Terminar
            </Button>
          )}
          <IconButton
            icon="trash"
            size="sm"
            label={`Eliminar transmisión: ${titulo}`}
            onClick={onEliminar}
          />
        </div>
      </div>

      <div className="adm-cm-tx-meta">
        <span>
          <b>Para:</b>{" "}
          {n.audience === "all" ? "Todas las alumnas" : listaNombres(n.recipients, porId)}
        </span>
        <span title={fmtDateTime(n.createdAt)}>
          <b>Enviada:</b> {timeAgo(n.createdAt)} · {fechaCorta(n.createdAt)}
        </span>
        <span>
          <b>{estado === "activa" ? "Aparece hasta:" : "Terminó:"}</b>{" "}
          {n.endsAt ? fechaCorta(n.endsAt) : "Sin fecha de fin"}
        </span>
      </div>

      <div className="adm-cm-tx-reach">
        <Meter value={pct} tone={KIND_TONE[n.kind]} label="Alumnas que ya la recibieron" />
        <span className="adm-cm-tx-reach-text">
          Recibida por <strong className="adm-strong adm-num">{recibidas.length}</strong> de{" "}
          <span className="adm-num">{total}</span>
        </span>
        {total > 0 && (
          <Button
            size="sm"
            variant="ghost"
            iconRight={verQuien ? "chevU" : "chevD"}
            aria-expanded={verQuien}
            onClick={() => setVerQuien((v) => !v)}
          >
            {verQuien ? "Ocultar" : "Ver quién"}
          </Button>
        )}
      </div>
      {verQuien && (
        <div className="adm-cm-who">
          <ListaNombres
            titulo={`Ya la recibieron (${recibidas.length})`}
            vacia="Nadie todavía."
            tone="success"
            items={recibidas.map((id) => ({
              id,
              nombre: nombreDe(porId.get(id)),
              extra: fechaCorta(recibio.get(id) ?? ""),
            }))}
          />
          <ListaNombres
            titulo={`${estado === "activa" ? "Aún no la ven" : "No la vieron"} (${pendientes.length})`}
            vacia="Todas la recibieron."
            tone="neutral"
            items={pendientes.map((id) => ({ id, nombre: nombreDe(porId.get(id)) }))}
          />
        </div>
      )}
    </article>
  );
}

function ListaNombres({
  titulo,
  vacia,
  items,
  tone,
}: {
  titulo: string;
  vacia: string;
  items: { id: string; nombre: string; extra?: string }[];
  tone: AdminTone;
}) {
  return (
    <div className="adm-cm-who-box">
      <Pill size="sm" tone={tone} dot>
        {titulo}
      </Pill>
      {items.length === 0 ? (
        <p className="adm-muted" style={{ margin: "8px 0 0" }}>
          {vacia}
        </p>
      ) : (
        <ul>
          {items.map((it) => (
            <li key={it.id}>
              <span className="adm-truncate">{it.nombre}</span>
              {it.extra && (
                <span
                  className="adm-muted adm-num"
                  style={{ whiteSpace: "nowrap", fontSize: 11.5 }}
                >
                  {it.extra}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
