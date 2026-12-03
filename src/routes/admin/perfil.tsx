/** Panel Admin — Perfil de estudiante (PRD 9.4/9.5): todo lo importante a la vista y acciones agrupadas. */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Icon, type FPIconName } from "@/components/ui/fp-icon";
import {
  AdminShell,
  Badge,
  cancelBtnStyle,
  cardHeadStyle,
  cardStyle,
  confirmBtnStyle,
  Flash,
  fmtDate,
  fmtDateTime,
  inputStyle,
  labelStyle,
  Modal,
  modalSubStyle,
  modalTitleStyle,
  scoreColor,
  timeAgo,
  useFlash,
  activityVisual,
} from "@/components/admin/AdminShell";
import {
  ConfirmDialog,
  EmptyState,
  Field,
  fieldGridStyle,
  LoadingLine,
  Notice,
  smallBtnStyle,
  dangerBtnStyle,
} from "@/components/admin/ui";
import {
  applyPlanChange,
  daysLeftColor,
  daysLeftText,
  PlanAccessFields,
  SegmentBadge,
  StripeFields,
  useCommunityDirectory,
  WarningsNotice,
} from "@/components/admin/StudentPanels";
import { subsNotice, useAdminSubscriptions } from "@/components/admin/use-admin-subscriptions";
import {
  adminAccessStatusFor,
  ACCESS_STATUS_LABEL,
  classifyStudent,
  matchesSearch,
  summarizeToolSessions,
} from "@/lib/admin/student-status";
import { adminListBillingAudit, type BillingAuditRow } from "@/lib/admin.functions";
import {
  cloudEnabled,
  getAccessChanges,
  getAonSessions,
  getCompassSessions,
  getEnglishSessions,
  getSimAttempts,
  getStreak,
  getUserById,
  getUsers,
  isAuthSettled,
  logAccessChange,
  progresoPorRuta,
  type RutaPerf,
  recentActivity,
  resetPassword,
  studentStats,
  updateUser,
  useStore,
  type User,
} from "@/lib/store";
import { StudentAudit } from "@/components/admin/StudentAudit";
import { CompassLogCard } from "@/components/compass/CompassLogCard";
import { PLANES, planIdDe, type PlanId } from "@/lib/pricing";
import { fpFormat } from "@/lib/fp/shared";
import { Callsign, Insignia } from "@/components/comunidad/pieces";

export const Route = createFileRoute("/admin/perfil")({
  component: AdminPerfilPage,
  validateSearch: (search: Record<string, unknown>): { id?: string } => ({
    id: typeof search.id === "string" ? search.id : undefined,
  }),
});

type ModalType =
  | "wa"
  | "extend"
  | "garantia"
  | "change"
  | "cancel"
  | "reset"
  | "fechas"
  | "pause"
  | null;

const BILLING_EVENT_LABEL: Record<string, string> = {
  checkout_created: "Checkout creado",
  checkout_completed: "Checkout completado",
  plan_changed: "Cambio de plan",
  plan_synced: "Plan sincronizado con Stripe",
  portal_opened: "Portal de Stripe abierto",
  webhook: "Webhook de Stripe",
};

function AdminPerfilPage() {
  const { id } = Route.useSearch();
  const settled = useStore(isAuthSettled);
  // Antes, un id inexistente mostraba en silencio a OTRO estudiante (el primero
  // de la lista). Ahora sin id se elige a quién ver, y un id que no existe lo dice.
  const student: User | null = useStore(() => (id ? getUserById(id) : null));

  if (!id) return <StudentPicker />;
  if (!student || student.role !== "student") {
    return (
      <AdminShell
        title="Perfil de estudiante"
        active="estudiantes"
        backTo={{ label: "Estudiantes", to: "/admin/estudiantes" }}
        maxWidth={900}
      >
        <div style={cardStyle}>
          {!settled ? (
            <LoadingLine text="Cargando perfil…" />
          ) : (
            <EmptyState
              icon="user"
              title={
                student ? "Esa cuenta es de administración" : "No encontramos a ese estudiante"
              }
              text={
                <Link to="/admin/estudiantes" style={{ color: "#E2C990" }}>
                  Volver a la lista de estudiantes
                </Link>
              }
            />
          )}
        </div>
      </AdminShell>
    );
  }
  return <StudentProfile student={student} />;
}

/* ───────────────────────── Selector (sin id) ───────────────────────── */

function StudentPicker() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const students = useStore(() => getUsers().filter((u) => u.role === "student"));
  const found = q.trim()
    ? students.filter((u) => matchesSearch(q, [u.nombre, u.email, u.whatsapp])).slice(0, 12)
    : [];
  return (
    <AdminShell
      title="Perfil de estudiante"
      active="estudiantes"
      backTo={{ label: "Estudiantes", to: "/admin/estudiantes" }}
      maxWidth={720}
    >
      <div style={cardStyle}>
        <label style={labelStyle} htmlFor="perfil-buscar">
          ¿A quién quieres ver?
        </label>
        <input
          id="perfil-buscar"
          type="search"
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && found[0])
              void navigate({ to: "/admin/perfil", search: { id: found[0].id } });
          }}
          placeholder="Nombre, correo o WhatsApp"
          style={inputStyle}
        />
        <div style={{ marginTop: 10, display: "grid", gap: 4 }}>
          {q.trim() && found.length === 0 && <EmptyState title="Sin resultados" />}
          {found.map((u) => (
            <Link
              key={u.id}
              to="/admin/perfil"
              search={{ id: u.id }}
              className="adm-row"
              style={{
                display: "block",
                padding: "8px 10px",
                borderRadius: 6,
                color: "#FFFFFF",
                textDecoration: "none",
              }}
            >
              <strong style={{ fontSize: ".84rem" }}>{u.nombre || "Sin nombre"}</strong>
              <span style={{ fontSize: ".74rem", color: "#93A4BF" }}> · {u.email}</span>
            </Link>
          ))}
        </div>
      </div>
    </AdminShell>
  );
}

/* ───────────────────────── Perfil ───────────────────────── */

function StudentProfile({ student }: { student: User }) {
  const subs = useAdminSubscriptions();
  const community = useCommunityDirectory();
  const comunidad = community.rows.get(student.id) ?? null;
  const sub = subs.subs ? (subs.subs.get(student.id) ?? null) : undefined;
  const k = classifyStudent(student, sub);

  const stats = useStore(() => studentStats(student.id));
  const streak = useStore(() => getStreak(student.id));
  const rutas = useStore(() => progresoPorRuta(student.id));
  const activity = useStore(() => recentActivity(student.id, 6));
  const changes = useStore(() => getAccessChanges(student.id));
  const sims = useStore(() => getSimAttempts(student.id));
  const aonS = useStore(() => getAonSessions(student.id));
  const engS = useStore(() => getEnglishSessions(student.id));
  const compS = useStore(() => getCompassSessions(student.id));
  const tools = useMemo(
    () => ({
      aon: summarizeToolSessions(aonS),
      ingles: summarizeToolSessions(engS),
      compass: summarizeToolSessions(compS),
    }),
    [aonS, engS, compS],
  );
  const bestSim = sims.length > 0 ? Math.round(Math.max(...sims.map((s) => s.scorePct))) : null;

  const [modal, setModal] = useState<ModalType>(null);
  const { flash, showFlash } = useFlash();
  const [notes, setNotes] = useState("");
  const [waMsg, setWaMsg] = useState("");
  const [extendDays, setExtendDays] = useState("30");
  const [extendReason, setExtendReason] = useState("Cortesía");
  const [garantiaDays, setGarantiaDays] = useState("30");
  const [newPlan, setNewPlan] = useState<PlanId>("pro_anual");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");

  const firstName = student.nombre.split(" ")[0] || "el estudiante";

  // Bitácora de facturación (checkout, webhooks, cambios de plan): solo admin, en el servidor.
  const [audit, setAudit] = useState<{
    state: "demo" | "loading" | "ok" | "error";
    rows: BillingAuditRow[];
    error?: string;
  }>({ state: "loading", rows: [] });
  useEffect(() => {
    if (!cloudEnabled()) {
      setAudit({ state: "demo", rows: [] });
      return;
    }
    let alive = true;
    setAudit({ state: "loading", rows: [] });
    adminListBillingAudit({ data: { userId: student.id, limit: 8 } })
      .then((r) => {
        if (!alive) return;
        if ("error" in r) setAudit({ state: "error", rows: [], error: r.error });
        else setAudit({ state: "ok", rows: r });
      })
      .catch((e: unknown) => {
        if (alive)
          setAudit({ state: "error", rows: [], error: e instanceof Error ? e.message : "Error" });
      });
    return () => {
      alive = false;
    };
  }, [student.id]);

  // Precarga los datos editables cuando cambia el estudiante.
  useEffect(() => {
    setNotes(student.notasInternas ?? "");
    setEditStart(student.accessStart ? student.accessStart.slice(0, 10) : "");
    setEditEnd(student.accessEnd ? student.accessEnd.slice(0, 10) : "");
    setWaMsg(
      `Hola ${firstName}! Soy Yaris de FlightPath. ${streak > 0 ? `Vi que llevas ${streak} ${streak === 1 ? "día" : "días"} de racha — ¡sigue así!` : "Te extrañamos por la plataforma."} Estás cada vez más cerca de dominar el CIAAC.`,
    );
    setNewPlan(planIdDe(student));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student.id]);

  /* ───────── Acciones reales ───────── */

  const extendBy = (days: number, accion: string, detalle: string) => {
    const base =
      student.accessEnd && Date.parse(student.accessEnd) > Date.now()
        ? new Date(student.accessEnd)
        : new Date();
    // Antes solo cambiaba el estado: a una cuenta Básica la "extensión" no le
    // daba nada (hasPaidAccess exige plan "paga") y una fecha ya vencida podía
    // seguir vencida tras extender. Ahora cuenta desde hoy si ya venció.
    updateUser(student.id, {
      plan: "paga",
      ...(student.plan !== "paga" ? { planNombre: "FlightPath Pro (extendido)" } : {}),
      accessEnd: new Date(base.getTime() + days * 86400000).toISOString(),
      accessStatus: "extendido",
    });
    logAccessChange(student.id, accion, detalle);
  };

  const doExtend = () => {
    const days = Math.max(1, parseInt(extendDays, 10) || 0);
    extendBy(days, "Extender acceso", `${days} días — ${extendReason}`);
    setModal(null);
    showFlash(`Acceso extendido ${days} días`);
  };

  const doGarantia = () => {
    const days = Math.max(1, parseInt(garantiaDays, 10) || 30);
    extendBy(days, "Garantía activada", `${days} días adicionales de acceso sin costo`);
    setModal(null);
    showFlash("Garantía activada correctamente");
  };

  const doChangePlan = () => {
    const name = applyPlanChange(student, newPlan, "desde el perfil");
    setModal(null);
    showFlash(`Plan actualizado a ${name}`);
  };

  const isPaused = student.accessStatus === "pausado";
  const isOff = student.accessStatus === "cancelado" || student.accessStatus === "vencido";

  const doPauseToggle = () => {
    updateUser(student.id, {
      accessStatus: isPaused ? adminAccessStatusFor(student.plan) : "pausado",
    });
    logAccessChange(
      student.id,
      isPaused ? "Reactivar acceso" : "Pausar acceso",
      isPaused ? "Acceso reactivado por la administradora" : "Acceso pausado por la administradora",
    );
    setModal(null);
    showFlash(isPaused ? "Acceso reactivado" : "Acceso pausado");
  };

  const doActivate = () => {
    updateUser(student.id, { accessStatus: adminAccessStatusFor(student.plan) });
    logAccessChange(student.id, "Activar acceso", "Acceso reactivado por la administradora");
    showFlash("Acceso activado");
  };

  const doEditDates = () => {
    updateUser(student.id, {
      accessStart: editStart
        ? new Date(`${editStart}T12:00:00`).toISOString()
        : student.accessStart,
      accessEnd: editEnd ? new Date(`${editEnd}T12:00:00`).toISOString() : null,
    });
    logAccessChange(
      student.id,
      "Editar fechas",
      `Inicio: ${editStart || "sin cambio"} · Vencimiento: ${editEnd || "sin vencimiento"}`,
    );
    setModal(null);
    showFlash("Fechas de acceso actualizadas");
  };

  const doCancel = () => {
    updateUser(student.id, { accessStatus: "cancelado" });
    logAccessChange(student.id, "Cancelar acceso", "Acceso cancelado por la administradora");
    setModal(null);
    showFlash("Acceso cancelado", true);
  };

  const doReset = async () => {
    const res = await resetPassword(student.email, "flightpath123");
    if (res.ok)
      logAccessChange(
        student.id,
        "Reset de contraseña",
        res.info ? "Correo de restablecimiento enviado" : "Contraseña temporal asignada",
      );
    setModal(null);
    showFlash(
      res.ok
        ? (res.info ?? "Contraseña temporal: flightpath123")
        : (res.error ?? "No se pudo restablecer la contraseña"),
      !res.ok,
    );
  };

  const doWa = () => {
    logAccessChange(student.id, "Mensaje WhatsApp", waMsg.slice(0, 80));
    setModal(null);
    showFlash("Mensaje registrado (el envío se activará con el proveedor de WhatsApp)");
  };

  const doSaveNotes = () => {
    updateUser(student.id, { notasInternas: notes });
    showFlash("Nota guardada correctamente");
  };

  /* ───────── Render ───────── */

  const initials =
    student.nombre
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w.charAt(0).toUpperCase())
      .join("") || "?";

  const barColor = (avg: number | null) => {
    if (avg === null) return "#93A4BF";
    if (avg >= 80) return "#2ecc71";
    if (avg >= 60) return "#f39c12";
    if (avg >= 40) return "#C7A052";
    return "#e74c3c";
  };
  const close = () => setModal(null);
  const notice = subsNotice(subs);
  const toolText = (t: ReturnType<typeof summarizeToolSessions>) =>
    t.sessions === 0
      ? "Sin sesiones"
      : `${t.sessions} ${t.sessions === 1 ? "sesión" : "sesiones"} · mejor ${t.best ?? "—"}${t.bestExam !== null ? ` · examen ${t.bestExam}` : ""}`;

  return (
    <AdminShell
      title={student.nombre || student.email}
      active="estudiantes"
      backTo={{ label: "Estudiantes", to: "/admin/estudiantes" }}
      maxWidth={1040}
    >
      <Flash flash={flash} />

      {/* ───────── Modales ───────── */}
      <Modal open={modal === "wa"} onClose={close}>
        <h2 style={modalTitleStyle}>
          <Icon n="chat" size={20} color="#25D366" /> Enviar WhatsApp
        </h2>
        <p style={modalSubStyle}>
          El mensaje llegará al {student.whatsapp || "número registrado"} de {firstName}.
        </p>
        <label style={labelStyle} htmlFor="wa-msg">
          Mensaje
        </label>
        <textarea
          id="wa-msg"
          value={waMsg}
          onChange={(e) => setWaMsg(e.target.value)}
          rows={4}
          style={{ ...inputStyle, resize: "vertical", marginBottom: 14 }}
        />
        <ModalButtons onCancel={close} onConfirm={doWa} label="Enviar" icon="chat" />
      </Modal>

      <Modal open={modal === "extend"} onClose={close}>
        <h2 style={modalTitleStyle}>
          <Icon n="calendar" size={20} color="#C7A052" /> Extender acceso Pro
        </h2>
        <p style={modalSubStyle}>
          {student.accessEnd && Date.parse(student.accessEnd) > Date.now() ? (
            <>
              Vence el <strong>{fmtDate(student.accessEnd)}</strong>; los días se suman a esa fecha.
            </>
          ) : (
            <>
              Sin vencimiento vigente: la extensión cuenta <strong>desde hoy</strong>.
            </>
          )}{" "}
          Queda como Pro otorgado por la administración (no toca Stripe).
        </p>
        <label style={labelStyle} htmlFor="ext-days">
          Días adicionales
        </label>
        <input
          id="ext-days"
          type="number"
          value={extendDays}
          onChange={(e) => setExtendDays(e.target.value)}
          min="1"
          style={{ ...inputStyle, marginBottom: 14 }}
        />
        <label style={labelStyle} htmlFor="ext-reason">
          Motivo
        </label>
        <select
          id="ext-reason"
          value={extendReason}
          onChange={(e) => setExtendReason(e.target.value)}
          style={{ ...inputStyle, marginBottom: 14 }}
        >
          <option>Cortesía</option>
          <option>Activación de garantía</option>
          <option>Error técnico</option>
          <option>Otro</option>
        </select>
        <ModalButtons
          onCancel={close}
          onConfirm={doExtend}
          label="Extender acceso"
          icon="calendar"
        />
      </Modal>

      <Modal open={modal === "garantia"} onClose={close}>
        <h2 style={modalTitleStyle}>
          <Icon n="shield" size={20} color="#f39c12" /> Activar garantía de mejora
        </h2>
        <p style={modalSubStyle}>
          Si {firstName} completó su ruta pero no llegó al 80% en el simulador, recibe{" "}
          <strong>{garantiaDays || "30"} días adicionales sin costo</strong>. Mejor simulador:{" "}
          {bestSim !== null ? `${bestSim}%` : "sin simuladores"}.
        </p>
        <label style={labelStyle} htmlFor="gar-days">
          Días de extensión
        </label>
        <input
          id="gar-days"
          type="number"
          value={garantiaDays}
          onChange={(e) => setGarantiaDays(e.target.value)}
          min="1"
          style={{ ...inputStyle, marginBottom: 14 }}
        />
        <ModalButtons
          onCancel={close}
          onConfirm={doGarantia}
          label="Activar garantía"
          icon="check"
        />
      </Modal>

      <Modal open={modal === "change"} onClose={close}>
        <h2 style={modalTitleStyle}>
          <Icon n="refresh" size={20} color="#C7A052" /> Cambiar plan
        </h2>
        <p style={modalSubStyle}>
          Plan actual: <strong>{student.planNombre}</strong>. El cambio no toca Stripe
          {k.source === "stripe" ? " (tiene una suscripción vigente que seguirá cobrándose)" : ""}.
        </p>
        <div
          style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}
          role="radiogroup"
          aria-label="Nuevo plan"
        >
          {PLANES.map((p) => {
            const sel = newPlan === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={sel}
                onClick={() => setNewPlan(p.id)}
                style={{
                  textAlign: "left",
                  padding: "11px 13px",
                  borderRadius: 10,
                  cursor: "pointer",
                  border: `2px solid ${sel ? "#C7A052" : "rgba(255,255,255,.08)"}`,
                  background: sel ? "rgba(199,160,82,.12)" : "transparent",
                  fontFamily: "'Manrope', sans-serif",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                  <Icon
                    n={p.tier === "paga" ? "star" : "user"}
                    size={15}
                    color={sel ? "#C7A052" : "#93A4BF"}
                  />
                  <span style={{ fontSize: ".88rem", fontWeight: 700, color: "#FFFFFF" }}>
                    {p.nombre}
                  </span>
                  <span
                    style={{
                      marginLeft: "auto",
                      fontSize: ".7rem",
                      fontWeight: 700,
                      color: "#93A4BF",
                    }}
                  >
                    {p.dias === null ? "Sin vencimiento" : `${p.dias} días`}
                  </span>
                </div>
                <div style={{ fontSize: ".76rem", color: "#93A4BF", lineHeight: 1.45 }}>
                  {p.descripcion}
                </div>
              </button>
            );
          })}
        </div>
        <ModalButtons
          onCancel={close}
          onConfirm={doChangePlan}
          label="Cambiar plan"
          icon="refresh"
        />
      </Modal>

      <Modal open={modal === "fechas"} onClose={close}>
        <h2 style={modalTitleStyle}>
          <Icon n="calendar" size={20} color="#C7A052" /> Editar fechas de acceso
        </h2>
        <p style={modalSubStyle}>Deja el vencimiento vacío para acceso sin fecha límite.</p>
        <label style={labelStyle} htmlFor="f-ini">
          Fecha de inicio
        </label>
        <input
          id="f-ini"
          type="date"
          value={editStart}
          onChange={(e) => setEditStart(e.target.value)}
          style={{ ...inputStyle, marginBottom: 14 }}
        />
        <label style={labelStyle} htmlFor="f-fin">
          Fecha de vencimiento
        </label>
        <input
          id="f-fin"
          type="date"
          value={editEnd}
          onChange={(e) => setEditEnd(e.target.value)}
          style={{ ...inputStyle, marginBottom: 14 }}
        />
        <ModalButtons
          onCancel={close}
          onConfirm={doEditDates}
          label="Guardar fechas"
          icon="check"
        />
      </Modal>

      <Modal open={modal === "reset"} onClose={close}>
        <h2 style={modalTitleStyle}>
          <Icon n="lock" size={20} color="#C7A052" /> Resetear contraseña
        </h2>
        <p style={modalSubStyle}>
          Se enviará un restablecimiento (o se asignará la contraseña temporal{" "}
          <strong>flightpath123</strong>) a <strong>{student.email}</strong>.
        </p>
        <ModalButtons
          onCancel={close}
          onConfirm={() => void doReset()}
          label="Resetear contraseña"
          icon="lock"
        />
      </Modal>

      <ConfirmDialog
        open={modal === "cancel"}
        danger
        title="Cancelar acceso"
        body={
          <>
            ¿Cancelar el acceso de <strong>{student.nombre || student.email}</strong>? Pierde Pro de
            inmediato.
            {k.source === "stripe"
              ? " Ojo: esto no cancela su suscripción en Stripe (usa Operaciones → Stripe)."
              : ""}
          </>
        }
        confirmLabel="Sí, cancelar acceso"
        onCancel={close}
        onConfirm={doCancel}
      />
      <ConfirmDialog
        open={modal === "pause"}
        danger={!isPaused}
        title={isPaused ? "Reactivar acceso" : "Pausar acceso"}
        body={
          isPaused ? (
            <>
              ¿Reactivar el acceso de <strong>{student.nombre}</strong>?
            </>
          ) : (
            <>
              ¿Pausar el acceso de <strong>{student.nombre}</strong>? Pierde Pro mientras esté
              pausado.
            </>
          )
        }
        confirmLabel={isPaused ? "Sí, reactivar" : "Sí, pausar"}
        onCancel={close}
        onConfirm={doPauseToggle}
      />

      {/* ───────── Encabezado ───────── */}
      <div
        style={{
          ...cardStyle,
          display: "flex",
          gap: 16,
          alignItems: "center",
          flexWrap: "wrap",
          marginBottom: 14,
          background: "linear-gradient(135deg,#0A1B33,#14233F)",
        }}
      >
        <div
          aria-hidden="true"
          style={{
            width: 60,
            height: 60,
            borderRadius: "50%",
            background: "linear-gradient(135deg,#C7A052,#5A86CB)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "1.3rem",
            fontWeight: 900,
            color: "#fff",
            flexShrink: 0,
          }}
        >
          {initials}
        </div>
        <div style={{ flex: "1 1 220px", minWidth: 0 }}>
          <h1
            style={{
              fontFamily: "'Instrument Serif', serif",
              fontSize: "1.6rem",
              color: "#FFFFFF",
              fontWeight: 400,
              lineHeight: 1.1,
              margin: 0,
              overflowWrap: "anywhere",
            }}
          >
            {student.nombre || "Sin nombre"}
          </h1>
          <div
            style={{
              fontSize: ".8rem",
              color: "#B8C5DA",
              margin: "3px 0 8px",
              overflowWrap: "anywhere",
            }}
          >
            {student.email}
            {student.whatsapp ? ` · ${student.whatsapp}` : ""}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <SegmentBadge k={k} />
            <Badge
              text={`Estado: ${ACCESS_STATUS_LABEL[student.accessStatus] ?? student.accessStatus}`}
              color="#93A4BF"
            />
            {student.deactivatedAt && <Badge text="Baja solicitada" color="#e74c3c" />}
            {comunidad && (
              <span
                className="cm-root"
                title="Indicativo con el que aparece en Comunidad"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "2px 9px 2px 3px",
                  borderRadius: 20,
                  background: "rgba(255,255,255,.08)",
                  fontSize: ".7rem",
                  fontWeight: 700,
                  color: "#DCE4F0",
                }}
              >
                <Insignia callsign={comunidad.callsign} size={18} />
                <Callsign texto={comunidad.callsign} />
                <span style={{ opacity: 0.7 }}>
                  · {comunidad.privacidad === "nombre" ? "público" : "anónimo"}
                </span>
              </span>
            )}
          </div>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(110px, 1fr))",
            gap: "8px 18px",
            flex: "1 1 260px",
          }}
        >
          <Field label="Registro">{fmtDate(student.createdAt)}</Field>
          <Field label="Último acceso">{timeAgo(student.lastAccess)}</Field>
          <Field label="Vencimiento">
            <span style={{ color: daysLeftColor(k) }}>{daysLeftText(k)}</span>
          </Field>
          <Field label="Racha">
            {streak} {streak === 1 ? "día" : "días"}
          </Field>
        </div>
      </div>

      <WarningsNotice k={k} />
      {notice && <Notice tone={subs.state === "error" ? "error" : "info"}>{notice}</Notice>}

      {/* ───────── Plan / Facturación ───────── */}
      <div style={twoCol}>
        <Card icon="shield" title="Plan y acceso">
          <PlanAccessFields u={student} k={k} />
        </Card>
        <Card icon="doc" title="Facturación">
          <StripeFields sub={sub} subs={subs} />
          <div style={{ ...cardHeadStyle, marginTop: 16, marginBottom: 8 }}>
            Eventos recientes de facturación
          </div>
          {audit.state === "demo" && <p style={muted}>Sin datos en modo demo.</p>}
          {audit.state === "loading" && <LoadingLine text="Consultando bitácora…" />}
          {audit.state === "error" && (
            <p style={{ ...muted, color: "#ff8a7d" }}>Sin datos: {audit.error}</p>
          )}
          {audit.state === "ok" && audit.rows.length === 0 && (
            <p style={muted}>Sin eventos de facturación registrados.</p>
          )}
          {audit.state === "ok" &&
            audit.rows.map((r) => (
              <div
                key={r.id}
                style={{
                  display: "flex",
                  gap: 8,
                  padding: "6px 0",
                  borderBottom: "1px solid rgba(147,164,191,.08)",
                  fontSize: ".76rem",
                  flexWrap: "wrap",
                }}
              >
                <span style={{ color: r.ok ? "#2ecc71" : "#ff8a7d", fontWeight: 700 }}>
                  {r.ok ? "✓" : "✕"}
                </span>
                <span style={{ color: "#FFFFFF", fontWeight: 600 }}>
                  {BILLING_EVENT_LABEL[r.event] ?? r.event}
                </span>
                <span style={{ color: "#93A4BF" }}>
                  {r.source} · {r.environment}
                </span>
                <span style={{ color: "#93A4BF", marginLeft: "auto" }}>
                  {fmtDateTime(r.created_at)}
                </span>
                {r.message && (
                  <span style={{ color: "#93A4BF", flexBasis: "100%" }}>{r.message}</span>
                )}
              </div>
            ))}
        </Card>
      </div>

      {/* ───────── Acciones agrupadas ───────── */}
      <Card icon="settings" title="Acciones de administración">
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
            gap: 14,
          }}
        >
          <ActionGroup title="Acceso Pro">
            <button type="button" style={smallBtnStyle} onClick={() => setModal("extend")}>
              <Icon n="calendar" size={14} /> Extender
            </button>
            <button type="button" style={smallBtnStyle} onClick={() => setModal("garantia")}>
              <Icon n="shield" size={14} /> Garantía
            </button>
            <button type="button" style={smallBtnStyle} onClick={() => setModal("change")}>
              <Icon n="refresh" size={14} /> Cambiar plan
            </button>
            <button type="button" style={smallBtnStyle} onClick={() => setModal("fechas")}>
              <Icon n="pencil" size={14} /> Editar fechas
            </button>
          </ActionGroup>
          <ActionGroup title="Contacto y cuenta">
            <button type="button" style={smallBtnStyle} onClick={() => setModal("wa")}>
              <Icon n="chat" size={14} /> WhatsApp
            </button>
            <button type="button" style={smallBtnStyle} onClick={() => setModal("reset")}>
              <Icon n="lock" size={14} /> Resetear contraseña
            </button>
          </ActionGroup>
          <ActionGroup title="Zona de riesgo">
            {isOff ? (
              <button
                type="button"
                style={{ ...smallBtnStyle, color: "#7be3a6", borderColor: "rgba(46,204,113,.4)" }}
                onClick={doActivate}
              >
                <Icon n="play" size={14} /> Activar acceso
              </button>
            ) : (
              <button
                type="button"
                style={isPaused ? smallBtnStyle : dangerBtnStyle}
                onClick={() => setModal("pause")}
              >
                <Icon n={isPaused ? "play" : "pause"} size={14} />{" "}
                {isPaused ? "Reactivar" : "Pausar"}
              </button>
            )}
            {student.accessStatus !== "cancelado" && (
              <button type="button" style={dangerBtnStyle} onClick={() => setModal("cancel")}>
                <Icon n="close" size={14} /> Cancelar acceso
              </button>
            )}
          </ActionGroup>
        </div>
      </Card>

      {/* ───────── Actividad ───────── */}
      <Card icon="stats" title="Actividad y desempeño">
        <div style={fieldGridStyle}>
          <Field label="Cuestionarios">{stats.quizCount}</Field>
          <Field label="Simuladores">
            {stats.simCount}
            {bestSim !== null ? ` · mejor ${bestSim}%` : ""}
          </Field>
          <Field label="Promedio de aciertos">
            {stats.avgScore !== null ? `${stats.avgScore}%` : "—"}
          </Field>
          <Field label="Preguntas respondidas">{stats.answered}</Field>
          <Field label="Preparación estimada">
            {stats.readiness !== null ? `${stats.readiness}%` : "—"}
          </Field>
          <Field label="Avance del curso">{stats.courseProgress}%</Field>
          <Field label="AON">{toolText(tools.aon)}</Field>
          <Field label="Inglés">{toolText(tools.ingles)}</Field>
          <Field label="COMPASS">{toolText(tools.compass)}</Field>
          <Field label="Tiempo de estudio">{stats.studyHours} h</Field>
          <Field label="Learning Paths">{stats.temasDone} completados</Field>
          <Field label="Clases / flashcards">
            {stats.clasesVistas} clases · {stats.flashDominadas} dominadas
          </Field>
          <Field label="FlightPoints">
            {community.state === "demo"
              ? "Sin datos (demo)"
              : comunidad
                ? `${fpFormat(comunidad.total)} FP · racha máx. ${comunidad.rachaMax} · ${comunidad.logros} logros`
                : community.state === "loading"
                  ? "Cargando…"
                  : "—"}
          </Field>
          <Field label="Comunidad">
            {community.state === "demo"
              ? "Sin datos (demo)"
              : comunidad
                ? `${comunidad.callsign} · ${comunidad.privacidad === "nombre" ? "muestra su nombre" : "anónimo"}${comunidad.privacidadElegida ? "" : " (aún no elige)"}`
                : community.state === "loading"
                  ? "Cargando…"
                  : "Sin perfil de Comunidad"}
          </Field>
        </div>
        {(() => {
          const conDatos = [...rutas.ciaac, ...rutas.lineaAerea].filter((m) => m.avg !== null);
          if (conDatos.length === 0) return null;
          const fuerte = conDatos.reduce((a, b) => ((a.avg ?? 0) >= (b.avg ?? 0) ? a : b));
          const debil = conDatos.reduce((a, b) => ((a.avg ?? 100) <= (b.avg ?? 100) ? a : b));
          return (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
              <Badge text={`Más fuerte: ${fuerte.name} (${fuerte.avg}%)`} color="#2ecc71" />
              {debil.key !== fuerte.key && (
                <Badge text={`Más débil: ${debil.name} (${debil.avg}%)`} color="#e74c3c" />
              )}
            </div>
          );
        })()}
      </Card>

      {/* ───────── Info + actividad reciente ───────── */}
      <div style={twoCol}>
        <Card icon="user" title="Información personal">
          <div style={fieldGridStyle}>
            <Field label="WhatsApp">{student.whatsapp || "—"}</Field>
            <Field label="Escuela">{student.escuela || "—"}</Field>
            <Field label="Perfil CIAAC">{student.perfilCiaac || "—"}</Field>
            <Field label="Fecha de examen">
              {student.fechaCiaac ? fmtDate(student.fechaCiaac) : "—"}
            </Field>
          </div>
        </Card>
        <Card icon="clock" title="Actividad reciente">
          {activity.length === 0 ? (
            <p style={muted}>Sin actividad registrada todavía.</p>
          ) : (
            activity.map((a, i) => {
              const vis = activityVisual(a.kind);
              return (
                <div
                  key={a.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "8px 0",
                    borderBottom:
                      i < activity.length - 1 ? "1px solid rgba(147,164,191,.08)" : undefined,
                  }}
                >
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      background: vis.bg,
                    }}
                  >
                    <Icon n={vis.icon} size={15} color="#FFFFFF" />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: ".8rem",
                        fontWeight: 600,
                        color: "#FFFFFF",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {a.label}
                    </div>
                    <div style={{ fontSize: ".7rem", color: "#93A4BF" }}>
                      {a.durationMin > 0 ? `${a.durationMin} min · ` : ""}
                      {timeAgo(a.date)}
                    </div>
                  </div>
                  <div style={{ fontSize: ".86rem", fontWeight: 800, color: scoreColor(a.score) }}>
                    {a.score !== null ? `${a.score}%` : "—"}
                  </div>
                </div>
              );
            })
          )}
        </Card>
      </div>

      {/* ───────── Progreso por materia ───────── */}
      <Card icon="book" title="Progreso por materia">
        {(
          [
            { titulo: "CIAAC · materias", items: rutas.ciaac },
            { titulo: "Línea Aérea · manuales", items: rutas.lineaAerea },
          ] as { titulo: string; items: RutaPerf[] }[]
        ).map((grupo) => (
          <div key={grupo.titulo} style={{ marginBottom: 14 }}>
            <div
              style={{
                fontSize: ".7rem",
                fontWeight: 800,
                letterSpacing: ".06em",
                textTransform: "uppercase",
                color: "#93A4BF",
                marginBottom: 8,
              }}
            >
              {grupo.titulo}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {grupo.items.length === 0 ? (
                <p style={muted}>Sin datos.</p>
              ) : (
                grupo.items.map((m) => (
                  <div key={m.key} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{
                        fontSize: ".75rem",
                        color: "#FFFFFF",
                        width: "min(170px, 42%)",
                        flexShrink: 0,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Icon n={m.icon as FPIconName} size={14} color="#93A4BF" /> {m.name}
                    </span>
                    <div
                      style={{
                        flex: 1,
                        height: 6,
                        background: "rgba(255,255,255,.08)",
                        borderRadius: 10,
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          height: "100%",
                          borderRadius: 10,
                          background: barColor(m.avg),
                          width: `${m.avg ?? 0}%`,
                        }}
                      />
                    </div>
                    <span
                      style={{
                        fontSize: ".72rem",
                        fontWeight: 700,
                        width: 34,
                        textAlign: "right",
                        flexShrink: 0,
                        color: barColor(m.avg),
                      }}
                    >
                      {m.avg !== null ? `${m.avg}%` : "—"}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        ))}
      </Card>

      <CompassLogCard userId={student.id} style={{ ...cardStyle, marginBottom: 16 }} />
      <StudentAudit userId={student.id} />

      {/* ───────── Notas internas ───────── */}
      <Card icon="pencil" title="Notas internas">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          aria-label="Notas internas"
          placeholder="Agrega notas sobre este estudiante..."
          style={{ ...inputStyle, minHeight: 100, resize: "vertical", lineHeight: 1.6 }}
        />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: 8,
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: ".72rem", color: "#93A4BF" }}>
            Solo el equipo de administración ve estas notas
          </span>
          <button
            type="button"
            onClick={doSaveNotes}
            disabled={notes === (student.notasInternas ?? "")}
            style={{
              ...confirmBtnStyle,
              flex: "none",
              padding: "7px 16px",
              opacity: notes === (student.notasInternas ?? "") ? 0.5 : 1,
            }}
          >
            Guardar nota
          </button>
        </div>
      </Card>

      {/* ───────── Historial ───────── */}
      <Card icon="list" title="Historial de cambios de acceso">
        {changes.length === 0 ? (
          <p style={muted}>Sin cambios registrados.</p>
        ) : (
          changes.map((c, i) => (
            <div
              key={c.id}
              style={{
                display: "flex",
                gap: 10,
                padding: "7px 0",
                borderBottom:
                  i < changes.length - 1 ? "1px solid rgba(147,164,191,.08)" : undefined,
                flexWrap: "wrap",
                alignItems: "baseline",
              }}
            >
              <span style={{ fontSize: ".72rem", color: "#93A4BF", width: 160, flexShrink: 0 }}>
                {fmtDateTime(c.fecha)}
              </span>
              <span style={{ fontSize: ".8rem", fontWeight: 700, color: "#FFFFFF" }}>
                {c.accion}
              </span>
              <span style={{ fontSize: ".78rem", color: "#93A4BF", flex: 1, minWidth: 160 }}>
                {c.detalle}
              </span>
            </div>
          ))
        )}
      </Card>
    </AdminShell>
  );
}

/* ───────────────────────── Piezas locales ───────────────────────── */

const twoCol: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))",
  gap: 14,
  marginBottom: 0,
};
const muted: CSSProperties = { fontSize: ".8rem", color: "#93A4BF" };

function Card({ icon, title, children }: { icon: FPIconName; title: string; children: ReactNode }) {
  return (
    <section style={{ ...cardStyle, marginBottom: 14, minWidth: 0 }}>
      <h2 style={cardHeadStyle}>
        <Icon n={icon} size={15} /> {title}
      </h2>
      {children}
    </section>
  );
}

function ActionGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div
        style={{
          fontSize: ".68rem",
          fontWeight: 800,
          color: "#C7A052",
          textTransform: "uppercase",
          letterSpacing: ".5px",
          marginBottom: 8,
        }}
      >
        {title}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{children}</div>
    </div>
  );
}

function ModalButtons({
  onCancel,
  onConfirm,
  label,
  icon,
}: {
  onCancel: () => void;
  onConfirm: () => void;
  label: string;
  icon: FPIconName;
}) {
  return (
    <div style={{ display: "flex", gap: 10 }}>
      <button type="button" onClick={onCancel} style={cancelBtnStyle}>
        Cancelar
      </button>
      <button
        type="button"
        onClick={onConfirm}
        style={{
          ...confirmBtnStyle,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
        }}
      >
        <Icon n={icon} size={16} /> {label}
      </button>
    </div>
  );
}
