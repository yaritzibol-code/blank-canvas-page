/** Panel Admin — Vencimientos (antes "Accesos y membresías", PRD 9.8): quién entra a FlightPath, por qué y hasta cuándo. */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { AdminShell, Flash, fmtDate, fmtDateTime, useFlash } from "@/components/admin/AdminShell";
import {
  Avatar,
  Button,
  buttonClass,
  DataTable,
  EmptyState,
  KpiTile,
  Notice,
  Pager,
  Panel,
  Pill,
  SearchInput,
  SelectInput,
  Timeline,
  type Column,
} from "@/components/admin/ui";
import { daysLeftText, SegmentBadge } from "@/components/admin/StudentPanels";
import { subsNotice, useAdminSubscriptions } from "@/components/admin/use-admin-subscriptions";
import { AccessActionsMenu, useAccessActions } from "@/components/admin/AccessActions";
import {
  ACCESS_STATUS_LABEL,
  classifyStudent,
  compareStudents,
  matchesSearch,
  SEGMENT_FILTERS,
  SOURCE_LABEL,
  type StudentClassification,
  type StudentSegment,
} from "@/lib/admin/student-status";
import { daysLeftTone, shortDate, type AdminTone } from "@/lib/admin/admin-presentation";
import {
  getAccessChanges,
  getUserById,
  getUsers,
  planLabel,
  useStore,
  useStoreVersion,
  type User,
} from "@/lib/store";

const WINDOW_VALUES = ["todos", "semana", "mes", "vencidos", "sin"] as const;

export const Route = createFileRoute("/admin/estudiantes/vencimientos")({
  component: AdminAccesosPage,
  /** `win` abre la lista ya filtrada (p. ej. desde Hoy: "Pro vence en 7 días"). */
  validateSearch: (s: Record<string, unknown>): { win?: (typeof WINDOW_VALUES)[number] } => ({
    win:
      typeof s.win === "string" && (WINDOW_VALUES as readonly string[]).includes(s.win)
        ? (s.win as (typeof WINDOW_VALUES)[number])
        : undefined,
  }),
});

const PAGE_SIZE = 25;

/** Ventanas de vencimiento (filtro de presentación sobre `daysLeft`). */
type Window = "todos" | "semana" | "mes" | "vencidos" | "sin";
const WINDOWS: {
  value: Window;
  label: string;
  tone: AdminTone;
  icon: Parameters<typeof KpiTile>[0]["icon"];
  hint: string;
}[] = [
  {
    value: "semana",
    label: "Vencen en 7 días",
    tone: "warning",
    icon: "alert",
    hint: "Atender primero",
  },
  { value: "mes", label: "Vencen en 30 días", tone: "gold", icon: "calendar", hint: "Próximo mes" },
  { value: "vencidos", label: "Ya vencidos", tone: "danger", icon: "clock", hint: "Fecha pasada" },
  {
    value: "sin",
    label: "Sin vencimiento",
    tone: "neutral",
    icon: "shield",
    hint: "Básica o sin fecha",
  },
  { value: "todos", label: "Todos", tone: "info", icon: "users", hint: "Sin filtro de fecha" },
];

function inWindow(k: StudentClassification, w: Window): boolean {
  const d = k.daysLeft;
  switch (w) {
    case "semana":
      return d !== null && d >= 0 && d <= 7;
    case "mes":
      return d !== null && d >= 0 && d <= 30;
    case "vencidos":
      return d !== null && d < 0;
    case "sin":
      return d === null;
    default:
      return true;
  }
}

type Row = { u: User; k: StudentClassification };

function AdminAccesosPage() {
  const { flash, showFlash } = useFlash();
  const version = useStoreVersion();
  const subs = useAdminSubscriptions();
  const [fSeg, setFSeg] = useState<StudentSegment | "todos" | "pro">("todos");
  const search = Route.useSearch();
  const [win, setWin] = useState<Window>(search.win ?? "todos");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  // Extender, activar, pausar y cancelar (con "Cancelar también en Stripe"):
  // lógica y diálogo compartidos con Estudiantes y el Perfil.
  const access = useAccessActions({ subs, onFlash: showFlash, origin: "desde Vencimientos" });
  const changes = useStore(() => getAccessChanges().slice(0, 12));

  const rows: Row[] = useMemo(() => {
    const now = Date.now();
    return (
      getUsers()
        .filter((u) => u.role === "student")
        .map((u) => ({
          u,
          k: classifyStudent(u, subs.subs ? (subs.subs.get(u.id) ?? null) : undefined, now),
        }))
        // Lo que vence antes, primero: es lo que hay que atender.
        .sort((a, b) =>
          compareStudents(
            {
              name: a.u.nombre,
              createdAt: a.u.createdAt,
              lastAccess: a.u.lastAccess,
              endsAt: a.k.endsAt,
            },
            {
              name: b.u.nombre,
              createdAt: b.u.createdAt,
              lastAccess: b.u.lastAccess,
              endsAt: b.k.endsAt,
            },
            "vencimiento",
            "asc",
          ),
        )
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, subs.subs]);

  // Plan y búsqueda primero; las ventanas cuentan sobre ese resultado.
  const base = rows.filter(
    (r) =>
      (fSeg === "todos" || (fSeg === "pro" ? r.k.isPro : r.k.segment === fSeg)) &&
      matchesSearch(q, [r.u.nombre, r.u.email, r.u.whatsapp]),
  );
  const windowCount = (w: Window) => base.filter((r) => inWindow(r.k, w)).length;
  const filtered = base.filter((r) => inWindow(r.k, win));
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages - 1);
  const visibles = filtered.slice(pageSafe * PAGE_SIZE, (pageSafe + 1) * PAGE_SIZE);

  const actions = (u: User, k: StudentClassification, card = false) => {
    const name = u.nombre || u.email;
    // En tarjeta (móvil): tres botones de la misma altura, con texto.
    return (
      <div
        className={card ? "adm-card-actions" : "adm-btn-row"}
        style={card ? undefined : { flexWrap: "nowrap", gap: 6 }}
      >
        <Button
          size="sm"
          variant="primary"
          icon="plus"
          onClick={() => access.extend30(u)}
          title="Extender 30 días (Pro otorgado por admin)"
          aria-label={`Extender 30 días a ${name}`}
        >
          30 días
        </Button>
        <AccessActionsMenu
          user={u}
          {...access.handlersFor(u)}
          onExtend={undefined}
          profileId={undefined}
          triggerLabel={card ? "Más" : undefined}
        />
        <Link
          to="/admin/estudiantes/perfil"
          search={{ id: u.id }}
          className={card ? buttonClass("secondary", "sm") : "adm-icon-btn is-sm"}
          title={`Perfil · ${SOURCE_LABEL[k.source]}`}
          aria-label={`Abrir perfil de ${name}`}
        >
          {card && "Perfil"}
          <Icon n="chevR" size={15} />
        </Link>
      </div>
    );
  };

  const columns: Column<Row>[] = [
    {
      key: "estudiante",
      header: "Estudiante",
      cell: ({ u }) => (
        <span className="adm-cell-main" style={{ maxWidth: 230 }}>
          <Avatar name={u.nombre || u.email} size={30} />
          <span style={{ minWidth: 0 }}>
            <span className="adm-cell-title">{u.nombre || "Sin nombre"}</span>
            <span className="adm-cell-sub">{u.email}</span>
          </span>
        </span>
      ),
    },
    {
      key: "acceso",
      header: "Acceso",
      cell: ({ k }) => (
        <span style={{ display: "grid", gap: 4, justifyItems: "start" }}>
          <SegmentBadge k={k} />
          {k.warnings.length > 0 && (
            <Pill size="sm" tone="warning" icon="alert" title={k.warnings.join("\n")}>
              Revisar datos
            </Pill>
          )}
        </span>
      ),
    },
    {
      key: "plan",
      header: "Plan guardado",
      cell: ({ u }) => (
        <>
          <span className="adm-cell-title" style={{ fontWeight: 600 }}>
            {u.planNombre}
          </span>
          <span className="adm-cell-sub">
            Estado: {ACCESS_STATUS_LABEL[u.accessStatus] ?? u.accessStatus}
          </span>
        </>
      ),
    },
    {
      key: "vencimiento",
      header: "Vencimiento",
      cell: ({ u, k }) => (
        <span style={{ display: "grid", gap: 4, justifyItems: "start" }}>
          {k.endsAt ? (
            <>
              <span className="adm-num" title={fmtDate(k.endsAt)}>
                {shortDate(k.endsAt)}
              </span>
              <Pill
                size="sm"
                tone={daysLeftTone(k.daysLeft)}
                dot={k.daysLeft !== null && k.daysLeft <= 7}
              >
                {daysLeftText(k)}
              </Pill>
            </>
          ) : (
            <span className="adm-muted">Sin vencimiento</span>
          )}
          <span className="adm-cell-sub" title={`Inicio: ${fmtDate(u.accessStart)}`}>
            Desde {shortDate(u.accessStart)}
          </span>
        </span>
      ),
    },
    {
      key: "acciones",
      header: "Acciones",
      align: "right",
      cell: ({ u, k }) => actions(u, k),
    },
  ];

  const notice = subsNotice(subs);
  const filtersActive = q !== "" || fSeg !== "todos" || win !== "todos";

  return (
    <AdminShell
      title="Vencimientos"
      active="accesos"
      maxWidth={1320}
      description="Quién tiene acceso, de dónde viene (Stripe, administración o prueba) y cuándo vence. Ordenado por el vencimiento más próximo. Extender y activar cambian solo el acceso guardado en el perfil; al pausar o cancelar puedes cancelar también la suscripción de Stripe (la casilla aparece si tiene una)."
      actions={
        <Link to="/admin/estudiantes" className={buttonClass("secondary")}>
          <Icon n="users" size={16} /> Lista de estudiantes
        </Link>
      }
    >
      <Flash flash={flash} />
      <div className="adm-stack">
        {notice && <Notice tone={subs.state === "error" ? "error" : "info"}>{notice}</Notice>}

        {/* Ventanas de vencimiento: también son filtros */}
        <div className="adm-rail" role="group" aria-label="Filtrar por vencimiento">
          {WINDOWS.map((w) => (
            <KpiTile
              key={w.value}
              compact
              icon={w.icon}
              tone={w.tone}
              label={w.label}
              value={windowCount(w.value).toLocaleString("es-MX")}
              hint={w.hint}
              active={win === w.value}
              onClick={() => {
                setWin(w.value);
                setPage(0);
              }}
            />
          ))}
        </div>

        <div className="adm-filter-panel">
          <div className="adm-toolbar">
            <SearchInput
              className="adm-grow"
              value={q}
              onChange={(v) => {
                setQ(v);
                setPage(0);
              }}
              placeholder="Buscar por nombre, correo o WhatsApp"
              label="Buscar"
            />
            <SelectInput
              value={fSeg}
              onChange={(e) => {
                setFSeg(e.target.value as StudentSegment | "todos" | "pro");
                setPage(0);
              }}
              aria-label="Filtrar por plan y estado"
              style={{ width: "auto", flex: "1 1 220px", maxWidth: 320 }}
            >
              {SEGMENT_FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </SelectInput>
          </div>
        </div>

        <div className="adm-result-line">
          <span aria-live="polite">
            <strong>{filtered.length}</strong> de <strong>{rows.length}</strong> estudiantes
          </span>
          {filtersActive && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setQ("");
                setFSeg("todos");
                setWin("todos");
                setPage(0);
              }}
            >
              Limpiar filtros
            </Button>
          )}
        </div>

        <div>
          <DataTable
            caption="Accesos y vencimientos, ordenados por vencimiento"
            columns={columns}
            rows={visibles}
            rowKey={(r) => r.u.id}
            sort={{ key: "vencimiento", dir: "asc" }}
            minWidth={940}
            empty={{
              icon: "shield",
              title: "Sin resultados",
              text:
                win === "semana"
                  ? "Nadie vence en los próximos 7 días."
                  : "No hay estudiantes con ese filtro.",
            }}
            renderCard={({ u, k }) => (
              <>
                <div className="adm-card-row-head">
                  <span className="adm-cell-main">
                    <Avatar name={u.nombre || u.email} size={34} />
                    <span style={{ minWidth: 0 }}>
                      <span className="adm-cell-title">{u.nombre || "Sin nombre"}</span>
                      <span
                        className="adm-cell-sub"
                        style={{ overflowWrap: "anywhere", whiteSpace: "normal" }}
                      >
                        {u.email}
                      </span>
                    </span>
                  </span>
                </div>
                <div className="adm-card-row-meta" style={{ alignItems: "center" }}>
                  <SegmentBadge k={k} />
                  <span>{planLabel(u)}</span>
                  <Pill size="sm" tone={daysLeftTone(k.daysLeft)}>
                    {daysLeftText(k)}
                  </Pill>
                  {k.warnings.length > 0 && (
                    <Pill size="sm" tone="warning" icon="alert" title={k.warnings.join("\n")}>
                      Revisar datos
                    </Pill>
                  )}
                </div>
                {actions(u, k, true)}
              </>
            )}
          />
          <Pager
            page={pageSafe}
            totalPages={totalPages}
            onPage={setPage}
            total={filtered.length}
            pageSize={PAGE_SIZE}
            noun="estudiantes"
          />
        </div>

        <Panel
          icon="list"
          title="Historial de cambios recientes"
          subtitle="Las últimas 12 acciones sobre accesos, de cualquier estudiante."
        >
          <Timeline
            empty={
              <EmptyState compact icon="list" title="Sin cambios de acceso registrados todavía" />
            }
            items={changes.map((c) => {
              const who = getUserById(c.userId);
              return {
                id: c.id,
                tone: /cancel|paus/i.test(c.accion)
                  ? "danger"
                  : /extend|garant|activ/i.test(c.accion)
                    ? "success"
                    : "gold",
                title: (
                  <>
                    {c.accion}
                    <span className="adm-muted" style={{ fontWeight: 500 }}>
                      {" · "}
                      {who ? (
                        <Link
                          to="/admin/estudiantes/perfil"
                          search={{ id: c.userId }}
                          className="adm-link"
                          style={{ fontWeight: 600 }}
                        >
                          {who.nombre}
                        </Link>
                      ) : (
                        "Estudiante"
                      )}
                    </span>
                  </>
                ),
                body: c.detalle,
                time: fmtDateTime(c.fecha),
              };
            })}
          />
        </Panel>
      </div>

      {access.dialog}
    </AdminShell>
  );
}
