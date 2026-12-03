/** Panel Admin — Accesos y membresías (PRD 9.8): quién entra a FlightPath, por qué y hasta cuándo. */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import {
  AdminShell,
  cardHeadStyle,
  cardStyle,
  Flash,
  fmtDate,
  fmtDateTime,
  inputStyle,
  useFlash,
} from "@/components/admin/AdminShell";
import {
  ConfirmDialog,
  dangerBtnStyle,
  EmptyState,
  Notice,
  PageIntro,
  Pager,
  smallBtnStyle,
  tableStyle,
  tableWrapStyle,
  tdStyle,
  thStyle,
} from "@/components/admin/ui";
import { daysLeftColor, daysLeftText, SegmentBadge } from "@/components/admin/StudentPanels";
import { subsNotice, useAdminSubscriptions } from "@/components/admin/use-admin-subscriptions";
import {
  ACCESS_STATUS_LABEL,
  adminAccessStatusFor,
  classifyStudent,
  compareStudents,
  matchesSearch,
  SEGMENT_FILTERS,
  SOURCE_LABEL,
  type StudentClassification,
  type StudentSegment,
} from "@/lib/admin/student-status";
import {
  getAccessChanges,
  getUserById,
  getUsers,
  logAccessChange,
  planLabel,
  updateUser,
  useStore,
  useStoreVersion,
  type User,
} from "@/lib/store";

export const Route = createFileRoute("/admin/accesos")({
  component: AdminAccesosPage,
});

const PAGE_SIZE = 25;
type Pending = { kind: "cancel" | "pause"; u: User } | null;

function AdminAccesosPage() {
  const { flash, showFlash } = useFlash();
  const version = useStoreVersion();
  const subs = useAdminSubscriptions();
  const [fSeg, setFSeg] = useState<StudentSegment | "todos" | "pro">("todos");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [pending, setPending] = useState<Pending>(null);
  const changes = useStore(() => getAccessChanges().slice(0, 12));

  const rows = useMemo(() => {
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

  const filtered = rows.filter(
    (r) =>
      (fSeg === "todos" || (fSeg === "pro" ? r.k.isPro : r.k.segment === fSeg)) &&
      matchesSearch(q, [r.u.nombre, r.u.email, r.u.whatsapp]),
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages - 1);
  const visibles = filtered.slice(pageSafe * PAGE_SIZE, (pageSafe + 1) * PAGE_SIZE);

  const doExtend = (u: User) => {
    // Desde hoy si ya venció (antes podía seguir vencido tras "extender") y
    // con plan de pago: sin eso una cuenta Básica no recibía nada.
    const base =
      u.accessEnd && Date.parse(u.accessEnd) > Date.now() ? new Date(u.accessEnd) : new Date();
    updateUser(u.id, {
      plan: "paga",
      ...(u.plan !== "paga" ? { planNombre: "FlightPath Pro (extendido)" } : {}),
      accessEnd: new Date(base.getTime() + 30 * 86400000).toISOString(),
      accessStatus: "extendido",
    });
    logAccessChange(u.id, "Extender acceso", "30 días — desde Accesos y membresías");
    showFlash(`Acceso de ${u.nombre.split(" ")[0] || u.email} extendido 30 días`);
  };

  const doPauseToggle = (u: User) => {
    const paused = u.accessStatus === "pausado";
    updateUser(u.id, { accessStatus: paused ? adminAccessStatusFor(u.plan) : "pausado" });
    logAccessChange(
      u.id,
      paused ? "Reactivar acceso" : "Pausar acceso",
      paused ? "Acceso reactivado" : "Acceso pausado",
    );
    showFlash(paused ? "Acceso reactivado" : "Acceso pausado");
  };

  const doActivate = (u: User) => {
    updateUser(u.id, { accessStatus: adminAccessStatusFor(u.plan) });
    logAccessChange(u.id, "Activar acceso", "Acceso activado por la administradora");
    showFlash("Acceso activado");
  };

  const doCancel = (u: User) => {
    updateUser(u.id, { accessStatus: "cancelado" });
    logAccessChange(u.id, "Cancelar acceso", "Acceso cancelado por la administradora");
    showFlash("Acceso cancelado", true);
  };

  const actions = (u: User, k: StudentClassification) => (
    <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
      <button
        type="button"
        style={smallBtnStyle}
        onClick={() => doExtend(u)}
        title="Extender 30 días (Pro otorgado por admin)"
      >
        +30 días
      </button>
      {u.accessStatus === "cancelado" || u.accessStatus === "vencido" ? (
        <button
          type="button"
          style={{ ...smallBtnStyle, color: "#7be3a6", borderColor: "rgba(46,204,113,.4)" }}
          onClick={() => doActivate(u)}
        >
          Activar
        </button>
      ) : u.accessStatus === "pausado" ? (
        <button type="button" style={smallBtnStyle} onClick={() => doPauseToggle(u)}>
          Reactivar
        </button>
      ) : (
        <button
          type="button"
          style={dangerBtnStyle}
          onClick={() => setPending({ kind: "pause", u })}
        >
          Pausar
        </button>
      )}
      {u.accessStatus !== "cancelado" && (
        <button
          type="button"
          style={dangerBtnStyle}
          onClick={() => setPending({ kind: "cancel", u })}
        >
          Cancelar
        </button>
      )}
      <Link
        to="/admin/perfil"
        search={{ id: u.id }}
        style={{ ...smallBtnStyle, textDecoration: "none" }}
        title={SOURCE_LABEL[k.source]}
      >
        Perfil →
      </Link>
    </div>
  );

  const notice = subsNotice(subs);

  return (
    <AdminShell title="Accesos y membresías" active="accesos" maxWidth={1240}>
      <Flash flash={flash} />
      <PageIntro text="Quién tiene acceso, de dónde viene (Stripe, administración o prueba) y cuándo vence. Ordenado por el vencimiento más próximo. Estas acciones cambian el acceso guardado en el perfil; no tocan Stripe." />
      {notice && <Notice tone={subs.state === "error" ? "error" : "info"}>{notice}</Notice>}

      <div
        style={{
          ...cardStyle,
          padding: 14,
          marginBottom: 12,
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          alignItems: "center",
        }}
      >
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(0);
          }}
          placeholder="Buscar por nombre, correo o WhatsApp"
          aria-label="Buscar"
          style={{ ...inputStyle, flex: "1 1 240px", width: "auto" }}
        />
        <select
          value={fSeg}
          onChange={(e) => {
            setFSeg(e.target.value as StudentSegment | "todos" | "pro");
            setPage(0);
          }}
          aria-label="Filtrar por plan y estado"
          style={{ ...inputStyle, width: "auto", flex: "1 1 200px", maxWidth: 300 }}
        >
          {SEGMENT_FILTERS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
        <span style={{ fontSize: ".76rem", color: "#93A4BF" }} aria-live="polite">
          {filtered.length} de {rows.length} estudiantes
        </span>
      </div>

      <div className="adm-desktop-only" style={{ ...tableWrapStyle, marginBottom: 14 }}>
        <table style={{ ...tableStyle, minWidth: 1000 }}>
          <thead>
            <tr>
              <th style={thStyle}>Estudiante</th>
              <th style={thStyle}>Acceso</th>
              <th style={thStyle}>Plan guardado</th>
              <th style={thStyle}>Inicio</th>
              <th style={thStyle}>Vencimiento</th>
              <th style={thStyle}>Notas</th>
              <th style={thStyle}>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {visibles.length === 0 && (
              <tr>
                <td colSpan={7} style={tdStyle}>
                  <EmptyState title="Sin resultados" text="No hay estudiantes con ese filtro." />
                </td>
              </tr>
            )}
            {visibles.map(({ u, k }) => (
              <tr key={u.id}>
                <td
                  style={{
                    ...tdStyle,
                    maxWidth: 240,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  <div style={{ fontWeight: 700 }}>{u.nombre || "Sin nombre"}</div>
                  <div style={{ fontSize: ".72rem", color: "#93A4BF" }}>{u.email}</div>
                </td>
                <td style={tdStyle}>
                  <SegmentBadge k={k} />
                  {k.warnings.length > 0 && (
                    <div
                      style={{ fontSize: ".68rem", color: "#f3c26b", marginTop: 3 }}
                      title={k.warnings.join("\n")}
                    >
                      ⚠ Revisar datos
                    </div>
                  )}
                </td>
                <td style={tdStyle}>
                  {u.planNombre}
                  <div style={{ fontSize: ".7rem", color: "#93A4BF" }}>
                    Estado: {ACCESS_STATUS_LABEL[u.accessStatus] ?? u.accessStatus}
                  </div>
                </td>
                <td style={tdStyle}>{fmtDate(u.accessStart)}</td>
                <td style={{ ...tdStyle, color: daysLeftColor(k) }}>
                  {k.endsAt ? fmtDate(k.endsAt) : "Sin vencimiento"}
                  {k.endsAt && <div style={{ fontSize: ".7rem" }}>{daysLeftText(k)}</div>}
                </td>
                <td
                  style={{
                    ...tdStyle,
                    maxWidth: 160,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                  title={u.notasInternas}
                >
                  {u.notasInternas || "—"}
                </td>
                <td style={tdStyle}>{actions(u, k)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="adm-mobile-only" style={{ marginBottom: 14 }}>
        {visibles.length === 0 ? (
          <div style={cardStyle}>
            <EmptyState title="Sin resultados" />
          </div>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {visibles.map(({ u, k }) => (
              <div key={u.id} style={{ ...cardStyle, padding: "12px 14px" }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 8,
                    alignItems: "flex-start",
                    marginBottom: 6,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: ".86rem", color: "#FFFFFF" }}>
                      {u.nombre || "Sin nombre"}
                    </div>
                    <div style={{ fontSize: ".72rem", color: "#93A4BF", overflowWrap: "anywhere" }}>
                      {u.email}
                    </div>
                  </div>
                  <SegmentBadge k={k} />
                </div>
                <div style={{ fontSize: ".74rem", color: daysLeftColor(k), marginBottom: 8 }}>
                  {planLabel(u)} · {daysLeftText(k)}
                </div>
                {actions(u, k)}
              </div>
            ))}
          </div>
        )}
      </div>

      <Pager page={pageSafe} totalPages={totalPages} onPage={setPage} />

      <div style={{ ...cardStyle, marginTop: 14 }}>
        <div style={cardHeadStyle}>
          <Icon n="list" size={15} /> Historial de cambios recientes
        </div>
        {changes.length === 0 ? (
          <p style={{ fontSize: ".82rem", color: "#93A4BF" }}>
            Sin cambios de acceso registrados todavía.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {changes.map((c, i) => (
              <div
                key={c.id}
                style={{
                  display: "flex",
                  gap: 10,
                  padding: "8px 0",
                  borderBottom:
                    i < changes.length - 1 ? "1px solid rgba(147,164,191,.08)" : undefined,
                  flexWrap: "wrap",
                  alignItems: "baseline",
                }}
              >
                <span style={{ fontSize: ".72rem", color: "#93A4BF", width: 150, flexShrink: 0 }}>
                  {fmtDateTime(c.fecha)}
                </span>
                <span
                  style={{
                    fontSize: ".78rem",
                    fontWeight: 700,
                    color: "#FFFFFF",
                    width: 170,
                    flexShrink: 0,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {getUserById(c.userId)?.nombre ?? "Estudiante"}
                </span>
                <span style={{ fontSize: ".78rem", fontWeight: 700, color: "#B8C5DA" }}>
                  {c.accion}
                </span>
                <span style={{ fontSize: ".76rem", color: "#93A4BF", flex: 1, minWidth: 160 }}>
                  {c.detalle}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={pending !== null}
        danger
        title={pending?.kind === "cancel" ? "Cancelar acceso" : "Pausar acceso"}
        body={
          pending ? (
            <>
              ¿{pending.kind === "cancel" ? "Cancelar" : "Pausar"} el acceso de{" "}
              <strong>{pending.u.nombre || pending.u.email}</strong>? Pierde Pro de inmediato. No
              cancela ninguna suscripción de Stripe.
            </>
          ) : null
        }
        confirmLabel={pending?.kind === "cancel" ? "Sí, cancelar" : "Sí, pausar"}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending?.kind === "cancel") doCancel(pending.u);
          else if (pending) doPauseToggle(pending.u);
          setPending(null);
        }}
      />
    </AdminShell>
  );
}
