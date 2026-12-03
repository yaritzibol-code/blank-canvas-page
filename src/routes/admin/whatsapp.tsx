/** Panel Admin — WhatsApp y recordatorios (PRD 9.10): vista operativa, sin conversaciones. */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { AdminShell, Flash, fmtDateTime, timeAgo, useFlash } from "@/components/admin/AdminShell";
import {
  Avatar,
  Button,
  buttonClass,
  DataTable,
  DescriptionList,
  Drawer,
  DrawerSection,
  EmptyState,
  KpiTile,
  Notice,
  Panel,
  Pill,
  SearchInput,
  Toggle,
  type Column,
} from "@/components/admin/ui";
import { DayDots } from "@/components/admin/ui-extra-comms";
import { diasTexto } from "@/components/admin/comms-format";
import { matchesSearch } from "@/lib/admin/student-status";
import type { AdminTone } from "@/lib/admin/admin-presentation";
import {
  getConfig,
  getReminders,
  getUsers,
  saveReminder,
  useStore,
  type Reminder,
  type User,
} from "@/lib/store";

export const Route = createFileRoute("/admin/whatsapp")({
  component: AdminWhatsappPage,
});

const WA_ESTADO_LABEL: Record<User["whatsappEstado"], string> = {
  registrado: "Registrado",
  confirmado: "Confirmado",
  no_confirmado: "No confirmado",
  sin_numero: "Sin número",
  con_error: "Con error",
};

const WA_ESTADO_TONE: Record<User["whatsappEstado"], AdminTone> = {
  registrado: "gold",
  confirmado: "success",
  no_confirmado: "warning",
  sin_numero: "neutral",
  con_error: "danger",
};

interface Row {
  u: User;
  reminders: Reminder[];
  activos: number;
  pausados: number;
  hora: string | null;
  dias: boolean[];
  ultimoEnvio: string | null;
}

type Estado =
  | "OK"
  | "Pausado"
  | "Por confirmar"
  | "Error de número"
  | "Sin número"
  | "Sin recordatorios";

function estadoGeneral(row: Row): { label: Estado; tone: AdminTone } {
  const { u, activos, reminders } = row;
  if (!u.whatsapp || u.whatsappEstado === "sin_numero")
    return { label: "Sin número", tone: "neutral" };
  if (u.whatsappEstado === "con_error") return { label: "Error de número", tone: "danger" };
  if (u.whatsappEstado !== "confirmado") return { label: "Por confirmar", tone: "warning" };
  if (activos > 0) return { label: "OK", tone: "success" };
  if (reminders.length > 0) return { label: "Pausado", tone: "warning" };
  return { label: "Sin recordatorios", tone: "neutral" };
}

type Filtro = Estado | "todos";
const RAIL: {
  value: Filtro;
  label: string;
  tone: AdminTone;
  icon: Parameters<typeof KpiTile>[0]["icon"];
  hint: string;
}[] = [
  {
    value: "OK",
    label: "Recibiendo",
    tone: "success",
    icon: "checkCircle",
    hint: "Número confirmado y activos",
  },
  {
    value: "Pausado",
    label: "Pausados",
    tone: "warning",
    icon: "pause",
    hint: "Todos sus recordatorios en pausa",
  },
  {
    value: "Por confirmar",
    label: "Por confirmar",
    tone: "warning",
    icon: "clock",
    hint: "Número sin confirmar",
  },
  {
    value: "Error de número",
    label: "Con error",
    tone: "danger",
    icon: "alert",
    hint: "Revisar el número",
  },
  {
    value: "Sin número",
    label: "Sin número",
    tone: "neutral",
    icon: "user",
    hint: "No registró WhatsApp",
  },
  {
    value: "Sin recordatorios",
    label: "Sin recordatorios",
    tone: "neutral",
    icon: "bell",
    hint: "Confirmado, sin ninguno",
  },
];

const nombreCorto = (u: User) => u.nombre.split(" ")[0] || u.email;

function AdminWhatsappPage() {
  const { flash, showFlash } = useFlash();
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [abierto, setAbierto] = useState<string | null>(null);
  const cfg = useStore(getConfig);

  const rows: Row[] = useStore(() =>
    getUsers()
      .filter((u) => u.role === "student" && !u.deactivatedAt)
      .map((u) => {
        const reminders = getReminders(u.id);
        const act = reminders.filter((r) => r.enabled);
        const freq: Record<string, number> = {};
        act.forEach((r) => {
          freq[r.hora] = (freq[r.hora] ?? 0) + 1;
        });
        const hora = Object.entries(freq).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
        const dias = [false, false, false, false, false, false, false];
        act.forEach((r) =>
          r.dias.forEach((d, i) => {
            if (d) dias[i] = true;
          }),
        );
        const ultimoEnvio =
          reminders
            .map((r) => r.ultimoEnvio)
            .filter((x): x is string => !!x)
            .sort()
            .pop() ?? null;
        return {
          u,
          reminders,
          activos: act.length,
          pausados: reminders.length - act.length,
          hora,
          dias,
          ultimoEnvio,
        };
      }),
  );

  const pauseAll = (row: Row) => {
    row.reminders.filter((r) => r.enabled).forEach((r) => saveReminder({ ...r, enabled: false }));
    showFlash(`Recordatorios de ${row.u.nombre.split(" ")[0]} pausados`);
  };

  const resumeAll = (row: Row) => {
    row.reminders.filter((r) => !r.enabled).forEach((r) => saveReminder({ ...r, enabled: true }));
    showFlash(`Recordatorios de ${row.u.nombre.split(" ")[0]} reactivados`);
  };

  const toggleOne = (row: Row, r: Reminder, enabled: boolean) => {
    saveReminder({ ...r, enabled });
    showFlash(`«${r.titulo}» de ${nombreCorto(row.u)} ${enabled ? "reactivado" : "pausado"}`);
  };

  const base = rows.filter((r) => matchesSearch(q, [r.u.nombre, r.u.email, r.u.whatsapp]));
  const conteo = (f: Filtro) =>
    f === "todos" ? base.length : base.filter((r) => estadoGeneral(r).label === f).length;
  const visibles = base.filter((r) => filtro === "todos" || estadoGeneral(r).label === filtro);
  const sel = rows.find((r) => r.u.id === abierto) ?? null;

  const totalActivos = rows.reduce((s, r) => s + r.activos, 0);
  const totalPausados = rows.reduce((s, r) => s + r.pausados, 0);

  // Plantillas: los recordatorios de todas las alumnas agrupados por tipo.
  const plantillas = useMemo(() => {
    const m = new Map<
      string,
      {
        tipo: string;
        alumnas: Set<string>;
        activos: number;
        total: number;
        horas: Record<string, number>;
      }
    >();
    for (const row of rows)
      for (const r of row.reminders) {
        const k = r.tipo || r.titulo || "Recordatorio";
        const g = m.get(k) ?? { tipo: k, alumnas: new Set(), activos: 0, total: 0, horas: {} };
        g.alumnas.add(row.u.id);
        g.total += 1;
        if (r.enabled) g.activos += 1;
        g.horas[r.hora] = (g.horas[r.hora] ?? 0) + 1;
        m.set(k, g);
      }
    return [...m.values()]
      .map((g) => ({
        ...g,
        hora: Object.entries(g.horas).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—",
      }))
      .sort((a, b) => b.total - a.total);
  }, [rows]);

  const acciones = (row: Row, full = false) =>
    row.reminders.length === 0 ? (
      <span className="adm-muted">—</span>
    ) : (
      <div className="adm-btn-row" style={{ gap: 6, flexWrap: full ? "wrap" : "nowrap" }}>
        {row.activos > 0 && (
          <Button
            size="sm"
            variant="ghost"
            icon="pause"
            onClick={() => pauseAll(row)}
            aria-label={`Pausar los ${row.activos} recordatorios activos de ${row.u.nombre}`}
            title="Pausar todos sus recordatorios activos"
          >
            {full ? "Pausar todos" : "Pausar"}
          </Button>
        )}
        {row.pausados > 0 && (
          <Button
            size="sm"
            variant="success"
            icon="play"
            onClick={() => resumeAll(row)}
            aria-label={`Reactivar los ${row.pausados} recordatorios pausados de ${row.u.nombre}`}
            title="Reactivar todos sus recordatorios pausados"
          >
            {full ? "Reactivar pausados" : "Reactivar"}
          </Button>
        )}
      </div>
    );

  const columns: Column<Row>[] = [
    {
      key: "estudiante",
      header: "Estudiante",
      cell: ({ u }) => (
        <span className="adm-cell-main" style={{ maxWidth: 240 }}>
          <Avatar name={u.nombre || u.email} size={30} />
          <span style={{ minWidth: 0 }}>
            <span className="adm-cell-title">{u.nombre || "Sin nombre"}</span>
            <span className="adm-cell-sub">{u.email}</span>
          </span>
        </span>
      ),
    },
    {
      key: "whatsapp",
      header: "WhatsApp",
      cell: ({ u }) => (
        <span style={{ display: "grid", gap: 4, justifyItems: "start" }}>
          <span className="adm-num" style={{ color: u.whatsapp ? "var(--adm-text)" : undefined }}>
            {u.whatsapp || "—"}
          </span>
          <Pill size="sm" tone={WA_ESTADO_TONE[u.whatsappEstado]}>
            {WA_ESTADO_LABEL[u.whatsappEstado]}
          </Pill>
        </span>
      ),
    },
    {
      key: "recordatorios",
      header: "Recordatorios",
      cell: (row) => (
        <span style={{ display: "grid", gap: 2 }}>
          <span className="adm-strong">
            <span className="adm-num">{row.activos}</span> activos
            <span className="adm-muted" style={{ fontWeight: 500 }}>
              {" "}
              · <span className="adm-num">{row.pausados}</span> en pausa
            </span>
          </span>
          <span
            className="adm-cell-sub"
            title={row.ultimoEnvio ? fmtDateTime(row.ultimoEnvio) : undefined}
          >
            Último envío: {row.ultimoEnvio ? timeAgo(row.ultimoEnvio) : "nunca"}
          </span>
        </span>
      ),
    },
    {
      key: "horario",
      header: "Horario",
      cell: (row) =>
        row.activos > 0 ? (
          <span style={{ display: "grid", gap: 5 }}>
            <span className="adm-num adm-strong">{row.hora ?? "—"}</span>
            <DayDots dias={row.dias} />
          </span>
        ) : (
          <span className="adm-muted">Sin horario</span>
        ),
    },
    {
      key: "estado",
      header: "Estado",
      cell: (row) => {
        const eg = estadoGeneral(row);
        return (
          <Pill tone={eg.tone} dot>
            {eg.label}
          </Pill>
        );
      },
    },
    {
      key: "acciones",
      header: "Acciones",
      srHeader: true,
      stopRowClick: true,
      align: "right",
      cell: (row) => acciones(row),
    },
  ];

  return (
    <AdminShell
      title="WhatsApp y recordatorios"
      active="whatsapp"
      maxWidth={1320}
      description="Quién recibe recordatorios por WhatsApp, a qué hora y con qué número. Pausa o reactiva los de cada estudiante. No se muestran conversaciones privadas, solo información operativa."
      actions={
        <Link
          to="/admin/configuracion"
          hash="cfg-recordatorios"
          className={buttonClass("secondary")}
        >
          <Icon n="settings" size={16} /> Valores sugeridos
        </Link>
      }
    >
      <Flash flash={flash} />
      <div className="adm-stack">
        {cfg.proveedorWhatsApp.trim() ? (
          <Notice tone="ok" title={`Proveedor conectado: ${cfg.proveedorWhatsApp}`} />
        ) : (
          <Notice
            tone="warn"
            title="Los envíos aún no salen por WhatsApp"
            action={
              <Link
                to="/admin/configuracion"
                hash="cfg-operacion"
                className={buttonClass("secondary", "sm")}
              >
                Configurar
              </Link>
            }
          >
            El envío real requiere conectar el proveedor de WhatsApp Business en Configuración
            interna.
          </Notice>
        )}

        <div
          className="adm-rail"
          role="group"
          aria-label="Filtrar por estado (púlsalo de nuevo para ver todos)"
        >
          {RAIL.map((r) => (
            <KpiTile
              key={r.value}
              compact
              icon={r.icon}
              tone={r.tone}
              label={r.label}
              value={conteo(r.value).toLocaleString("es-MX")}
              hint={r.hint}
              active={filtro === r.value}
              onClick={() => setFiltro(filtro === r.value ? "todos" : r.value)}
            />
          ))}
        </div>

        <div className="adm-filter-panel">
          <div className="adm-toolbar">
            <SearchInput
              className="adm-grow"
              value={q}
              onChange={setQ}
              placeholder="Buscar por nombre, correo o número"
            />
          </div>
        </div>

        <div className="adm-result-line">
          <span aria-live="polite">
            <strong>{visibles.length}</strong> de <strong>{rows.length}</strong> estudiantes ·{" "}
            <strong>{totalActivos}</strong> recordatorios activos · <strong>{totalPausados}</strong>{" "}
            en pausa
          </span>
          {(q || filtro !== "todos") && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setQ("");
                setFiltro("todos");
              }}
            >
              Limpiar filtros
            </Button>
          )}
        </div>

        <DataTable
          caption="Estado de WhatsApp y recordatorios por estudiante"
          columns={columns}
          rows={visibles}
          rowKey={(r) => r.u.id}
          onRowClick={(r) => setAbierto(r.u.id)}
          rowLabel={(r) => `Ver recordatorios de ${r.u.nombre || r.u.email}`}
          selectedKey={abierto}
          minWidth={900}
          empty={
            rows.length === 0
              ? {
                  icon: "users",
                  title: "No hay estudiantes registrados",
                  text: "Cuando se registren aparecerán aquí con su número y recordatorios.",
                }
              : {
                  icon: "search",
                  title: "Sin resultados",
                  text: "Nadie coincide con ese filtro o búsqueda.",
                }
          }
          renderCard={(row) => {
            const eg = estadoGeneral(row);
            return (
              <>
                <div className="adm-card-row-head">
                  <span className="adm-cell-main">
                    <Avatar name={row.u.nombre || row.u.email} size={34} />
                    <span style={{ minWidth: 0 }}>
                      <span className="adm-cell-title">{row.u.nombre || "Sin nombre"}</span>
                      <span className="adm-cell-sub adm-num">{row.u.whatsapp || "Sin número"}</span>
                    </span>
                  </span>
                  <Pill size="sm" tone={eg.tone} dot>
                    {eg.label}
                  </Pill>
                </div>
                <div className="adm-card-row-meta" style={{ alignItems: "center" }}>
                  <span>
                    <b className="adm-strong adm-num">{row.activos}</b> activos · {row.pausados}{" "}
                    pausados
                  </span>
                  {row.activos > 0 && (
                    <>
                      <span className="adm-num">{row.hora}</span>
                      <DayDots dias={row.dias} />
                    </>
                  )}
                </div>
                {row.reminders.length > 0 && (
                  <div
                    style={{
                      marginTop: 12,
                      paddingTop: 12,
                      borderTop: "1px solid var(--adm-line)",
                    }}
                  >
                    {acciones(row, true)}
                  </div>
                )}
              </>
            );
          }}
        />

        <div className="adm-grid-2">
          <Panel
            icon="list"
            title="Plantillas de recordatorio"
            subtitle="Tipos de recordatorio que usan las estudiantes, del más común al menos."
            body="flush"
          >
            {plantillas.length === 0 ? (
              <EmptyState
                compact
                icon="bell"
                title="Nadie ha creado recordatorios todavía"
                text="Las estudiantes los crean desde su panel; aquí verás cuáles usan más."
              />
            ) : (
              <ul className="adm-cm-templates">
                {plantillas.map((p) => (
                  <li key={p.tipo} className="adm-cm-template">
                    <span style={{ minWidth: 0 }}>
                      <span className="adm-cell-title">{p.tipo}</span>
                      <span className="adm-cell-sub">
                        {p.alumnas.size} {p.alumnas.size === 1 ? "estudiante" : "estudiantes"} ·
                        hora más común <span className="adm-num">{p.hora}</span>
                      </span>
                    </span>
                    <Pill size="sm" tone={p.activos > 0 ? "success" : "neutral"}>
                      {p.activos}/{p.total} activos
                    </Pill>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel
            icon="clock"
            title="Valores sugeridos"
            subtitle="Lo que se propone al crear un recordatorio nuevo."
            actions={
              <Link
                to="/admin/configuracion"
                hash="cfg-recordatorios"
                className={buttonClass("ghost", "sm")}
              >
                Editar
              </Link>
            }
          >
            <DescriptionList
              layout="rows"
              items={[
                {
                  label: "Horario",
                  value: <span className="adm-num">{cfg.recordatorioHorario || "—"}</span>,
                },
                { label: "Días", value: cfg.recordatorioDias || "—" },
                { label: "Proveedor", value: cfg.proveedorWhatsApp || "Pendiente de integración" },
              ]}
            />
          </Panel>
        </div>
      </div>

      <Drawer
        open={sel !== null}
        onClose={() => setAbierto(null)}
        label={sel ? `Recordatorios de ${sel.u.nombre || sel.u.email}` : "Recordatorios"}
        title={
          sel && (
            <span className="adm-cell-main">
              <Avatar name={sel.u.nombre || sel.u.email} size={38} />
              <span style={{ minWidth: 0 }}>
                <span className="adm-cell-title">{sel.u.nombre || "Sin nombre"}</span>
                <span className="adm-cell-sub">{sel.u.email}</span>
              </span>
            </span>
          )
        }
        footer={
          sel && (
            <div className="adm-btn-row" style={{ width: "100%" }}>
              <Link
                to="/admin/perfil"
                search={{ id: sel.u.id }}
                className={buttonClass("ghost", "sm")}
              >
                Ver perfil
              </Link>
              <span style={{ flex: 1 }} />
              {sel.activos > 0 && (
                <Button size="sm" icon="pause" onClick={() => pauseAll(sel)}>
                  Pausar todos
                </Button>
              )}
              {sel.pausados > 0 && (
                <Button size="sm" variant="success" icon="play" onClick={() => resumeAll(sel)}>
                  Reactivar todos
                </Button>
              )}
            </div>
          )
        }
      >
        {sel && (
          <>
            <DrawerSection title="WhatsApp">
              <DescriptionList
                items={[
                  {
                    label: "Número",
                    value: <span className="adm-num">{sel.u.whatsapp || "—"}</span>,
                  },
                  {
                    label: "Estado del número",
                    value: (
                      <Pill size="sm" tone={WA_ESTADO_TONE[sel.u.whatsappEstado]}>
                        {WA_ESTADO_LABEL[sel.u.whatsappEstado]}
                      </Pill>
                    ),
                  },
                  {
                    label: "Estado general",
                    value: (
                      <Pill size="sm" tone={estadoGeneral(sel).tone} dot>
                        {estadoGeneral(sel).label}
                      </Pill>
                    ),
                  },
                  {
                    label: "Último envío",
                    value: sel.ultimoEnvio ? fmtDateTime(sel.ultimoEnvio) : "Nunca",
                  },
                ]}
              />
              {estadoGeneral(sel).label !== "OK" &&
                estadoGeneral(sel).label !== "Pausado" &&
                sel.reminders.length > 0 && (
                  <Notice tone="warn" style={{ marginTop: 12 }}>
                    Sus recordatorios no le llegarán por WhatsApp hasta que tenga un número
                    confirmado.
                  </Notice>
                )}
            </DrawerSection>
            <DrawerSection title={`Recordatorios (${sel.reminders.length})`}>
              {sel.reminders.length === 0 ? (
                <EmptyState
                  compact
                  icon="bell"
                  title="Sin recordatorios"
                  text="Esta estudiante no ha programado ninguno."
                />
              ) : (
                <ul className="adm-cm-reminders">
                  {sel.reminders.map((r) => (
                    <li
                      key={r.id}
                      className={r.enabled ? "adm-cm-reminder" : "adm-cm-reminder is-off"}
                    >
                      <div style={{ minWidth: 0 }}>
                        <span className="adm-cell-title">{r.titulo}</span>
                        {r.tipo !== r.titulo && <span className="adm-cell-sub">{r.tipo}</span>}
                        <div className="adm-cm-reminder-meta">
                          <span className="adm-num adm-strong">{r.hora}</span>
                          <DayDots dias={r.dias} />
                          <span>{diasTexto(r.dias)}</span>
                          <span>Último: {r.ultimoEnvio ? timeAgo(r.ultimoEnvio) : "nunca"}</span>
                        </div>
                      </div>
                      <Toggle
                        checked={r.enabled}
                        onChange={(v) => toggleOne(sel, r, v)}
                        label={<span className="adm-sr-only">{r.titulo}: </span>}
                        description={r.enabled ? "Activo" : "En pausa"}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </DrawerSection>
          </>
        )}
      </Drawer>
    </AdminShell>
  );
}
