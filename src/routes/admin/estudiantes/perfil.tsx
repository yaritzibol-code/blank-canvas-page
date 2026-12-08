/** Panel Admin — Perfil de estudiante (PRD 9.4/9.5): encabezado claro, pestañas y acciones agrupadas. */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon, type FPIconName } from "@/components/ui/fp-icon";
import {
  AdminShell,
  activityVisual,
  cardStyle,
  Flash,
  fmtDate,
  fmtDateTime,
  timeAgo,
  useFlash,
} from "@/components/admin/AdminShell";
import {
  ActionGroup,
  Avatar,
  Button,
  buttonClass,
  ChoiceList,
  ConfirmDialog,
  DescriptionList,
  Dialog,
  EmptyState,
  FormField,
  KpiGrid,
  KpiTile,
  Kbd,
  LoadingLine,
  Meter,
  Notice,
  Panel,
  Pill,
  SearchInput,
  SelectInput,
  SkeletonRows,
  TabPanel,
  Tabs,
  TextArea,
  TextInput,
  Timeline,
  type AdminTone,
} from "@/components/admin/ui";
import {
  applyPlanChange,
  daysLeftText,
  PlanAccessFields,
  SegmentBadge,
  StripeFields,
  useCommunityDirectory,
  WarningsNotice,
} from "@/components/admin/StudentPanels";
import { subsNotice, useAdminSubscriptions } from "@/components/admin/use-admin-subscriptions";
import { StripeCancelOption, useStripeCancel } from "@/components/admin/StripeCancelOption";
import { AccessActionsMenu } from "@/components/admin/AccessActions";
import { StudentStripeEvents } from "@/components/admin/StudentStripeEvents";
import { CompassLogCard } from "@/components/compass/CompassLogCard";
import {
  adminAccessStatusFor,
  ACCESS_STATUS_LABEL,
  classifyStudent,
  matchesSearch,
} from "@/lib/admin/student-status";
import { daysLeftTone } from "@/lib/admin/admin-presentation";
import { adminListBillingAudit, type BillingAuditRow } from "@/lib/admin.functions";
import {
  cloudEnabled,
  getAccessChanges,
  getSimAttempts,
  getStreak,
  getUserById,
  getUsers,
  isAuthSettled,
  logAccessChange,
  planLabel,
  progresoPorRuta,
  type RutaPerf,
  recentActivity,
  resetPassword,
  studentStats,
  updateUser,
  useStore,
  type User,
} from "@/lib/store";
import {
  StudentDossier,
  useDossierNames,
  type DossierNav,
} from "@/components/admin/dossier/StudentDossier";
import { useStudentDossier } from "@/components/admin/dossier/use-student-dossier";
import { KIND_VISUAL } from "@/components/admin/dossier/shared";
// Una sola escala de color para calificaciones en todo el perfil (80 / 60, el
// corte CIAAC), la misma del Expediente.
import { buildTimeline, dossierStudyStats, fmtSecs, fmtWhen, scoreTone } from "@/lib/admin/dossier";
import { PLANES, planById, planIdDe, type PlanId } from "@/lib/pricing";
import { fpFormat } from "@/lib/fp/shared";
import { Callsign, Insignia } from "@/components/comunidad/pieces";

const TABS = ["resumen", "expediente", "plan", "notas", "historial"] as const;
type ProfileTab = (typeof TABS)[number];

/**
 * Búsqueda de la URL del perfil. `sec`, `f`, `item` y `p` son el estado
 * navegable del Expediente (sección, filtros de la línea de tiempo, registro
 * abierto y periodo) para poder recargar o compartir la vista.
 */
interface PerfilSearch extends DossierNav {
  id?: string;
  tab?: ProfileTab;
}

/** Pestañas antiguas que ahora viven dentro del Expediente. */
const LEGACY_TABS: Record<string, string> = {
  actividad: "ejercicios",
  auditoria: "cuestionarios",
};

const optStr = (v: unknown, max = 200) =>
  typeof v === "string" && v.length > 0 && v.length <= max ? v : undefined;

export const Route = createFileRoute("/admin/estudiantes/perfil")({
  component: AdminPerfilPage,
  validateSearch: (search: Record<string, unknown>): PerfilSearch => {
    const legacy = typeof search.tab === "string" ? LEGACY_TABS[search.tab] : undefined;
    const tab: ProfileTab | undefined = legacy
      ? "expediente"
      : typeof search.tab === "string" && (TABS as readonly string[]).includes(search.tab)
        ? (search.tab as ProfileTab)
        : undefined;
    return {
      id: typeof search.id === "string" ? search.id : undefined,
      tab,
      sec: optStr(search.sec, 40) ?? legacy,
      f: optStr(search.f),
      item: optStr(search.item),
      p: optStr(search.p, 8),
    };
  },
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
        <Panel>
          {!settled ? (
            <SkeletonRows rows={3} />
          ) : (
            <EmptyState
              icon="user"
              title={
                student ? "Esa cuenta es de administración" : "No encontramos a ese estudiante"
              }
              text="Puede que el enlace sea antiguo o que la cuenta se haya eliminado."
              action={
                <Link to="/admin/estudiantes" className={buttonClass("primary", "sm")}>
                  Volver a la lista de estudiantes
                </Link>
              }
            />
          )}
        </Panel>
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
    : students
        .slice()
        .sort((a, b) => String(b.lastAccess ?? "").localeCompare(String(a.lastAccess ?? "")))
        .slice(0, 8);
  return (
    <AdminShell
      title="Perfil de estudiante"
      active="estudiantes"
      backTo={{ label: "Estudiantes", to: "/admin/estudiantes" }}
      description="Escribe un nombre, correo o WhatsApp y pulsa Enter para abrir el primer resultado."
      maxWidth={760}
    >
      <Panel body="tight">
        <SearchInput
          id="perfil-buscar"
          value={q}
          onChange={setQ}
          autoFocus
          label="¿A quién quieres ver?"
          placeholder="Nombre, correo o WhatsApp"
          onEnter={() => {
            if (found[0])
              void navigate({ to: "/admin/estudiantes/perfil", search: { id: found[0].id } });
          }}
        />
        <p className="adm-eyebrow is-quiet" style={{ margin: "16px 4px 6px" }}>
          {q.trim() ? `${found.length} resultado(s)` : "Actividad más reciente"}
        </p>
        {found.length === 0 ? (
          <EmptyState
            compact
            title="Sin resultados"
            text="Prueba con otra parte del nombre o el correo."
          />
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 2 }}>
            {found.map((u, i) => (
              <li key={u.id}>
                <Link
                  to="/admin/estudiantes/perfil"
                  search={{ id: u.id }}
                  className="adm-row"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "9px 10px",
                    borderRadius: 8,
                  }}
                >
                  <Avatar name={u.nombre || u.email} size={34} />
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span className="adm-cell-title">{u.nombre || "Sin nombre"}</span>
                    <span className="adm-cell-sub">
                      {u.email} · {planLabel(u)}
                    </span>
                  </span>
                  <span className="adm-muted" style={{ fontSize: 12, flexShrink: 0 }}>
                    {timeAgo(u.lastAccess)}
                  </span>
                  {i === 0 && q.trim() && <Kbd>Enter</Kbd>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </AdminShell>
  );
}

/* ───────────────────────── Perfil ───────────────────────── */

function StudentProfile({ student }: { student: User }) {
  const navigate = useNavigate({ from: "/admin/estudiantes/perfil" });
  const search = Route.useSearch();
  const tab: ProfileTab = search.tab ?? "resumen";
  const setTab = (t: ProfileTab, extra?: Partial<DossierNav>) => {
    void navigate({
      search: (prev: PerfilSearch) => ({
        id: prev.id,
        tab: t === "resumen" ? undefined : t,
        // El periodo se conserva; sección, filtros y registro son del Expediente.
        p: prev.p,
        ...(t === "expediente" ? { sec: prev.sec, f: prev.f } : {}),
        ...extra,
      }),
      replace: true,
      // Cambiar de pestaña no debe mandar la página arriba (scrollRestoration)…
      resetScroll: false,
    });
    // …pero si las pestañas quedaron fuera de vista, se vuelve a ellas para
    // empezar a leer la pestaña nueva desde arriba.
    if (!extra?.sec && typeof window !== "undefined")
      requestAnimationFrame(() => {
        const el = document.getElementById(`perfil-tab-${t}`);
        if (el && el.getBoundingClientRect().top < 64) el.scrollIntoView({ block: "start" });
      });
  };
  const dossierNav: DossierNav = { sec: search.sec, f: search.f, item: search.item, p: search.p };
  const onDossierNav = useCallback(
    (patch: Partial<DossierNav>, opts?: { push?: boolean }) =>
      void navigate({
        search: (prev: PerfilSearch) => ({ ...prev, ...patch }),
        // Abrir un registro crea entrada de historial: Atrás cierra el cajón.
        replace: !opts?.push,
        // Filtros, periodo y cajón cambian la URL: sin esto el router
        // regresaba la página arriba en cada clic y se perdía el lugar.
        resetScroll: false,
      }),
    [navigate],
  );

  const subs = useAdminSubscriptions();
  const community = useCommunityDirectory();
  const comunidad = community.rows.get(student.id) ?? null;
  const sub = subs.subs ? (subs.subs.get(student.id) ?? null) : undefined;
  const k = classifyStudent(student, sub);

  const localStats = useStore(() => studentStats(student.id));
  const streak = useStore(() => getStreak(student.id));
  const rutas = useStore(() => progresoPorRuta(student.id));
  const activity = useStore(() => recentActivity(student.id, 6));
  const changes = useStore(() => getAccessChanges(student.id));
  const sims = useStore(() => getSimAttempts(student.id));
  // Los datos de estudio de OTRA cuenta (user_state) no llegan al navegador de
  // la admin: el expediente los lee en el servidor. Mientras carga (o en modo
  // demo) se usa lo que haya en el store local.
  const dossier = useStudentDossier(student.id, tab === "resumen" || tab === "expediente");
  const dx = dossier.data;
  const stats = useMemo(
    () => (dx ? { ...localStats, ...dossierStudyStats(dx) } : localStats),
    [dx, localStats],
  );
  const dossierNames = useDossierNames();
  const recentDx = useMemo(
    () =>
      dx
        ? buildTimeline(dx, dossierNames)
            .filter((e) => e.kind !== "paginas" && e.kind !== "fp")
            .slice(0, 6)
        : null,
    [dx, dossierNames],
  );
  const bestSim = dx
    ? dossierStudyStats(dx).bestSim
    : sims.length > 0
      ? Math.round(Math.max(...sims.map((s) => s.scorePct)))
      : null;

  const [modal, setModal] = useState<ModalType>(null);
  // "Cancelar también en Stripe": marcada al abrir cada diálogo que quita acceso.
  const stripeCancel = useStripeCancel(student.id, sub, subs.environment);
  useEffect(() => {
    if (modal === "cancel" || modal === "pause" || modal === "change") stripeCancel.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modal]);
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

  const downgrading = planById(newPlan).tier === "basica";
  const doChangePlan = async () => {
    const { proceed, cancelledInStripe } = downgrading
      ? await stripeCancel.run()
      : { proceed: true, cancelledInStripe: false };
    if (!proceed) return;
    const name = applyPlanChange(
      student,
      newPlan,
      `desde el perfil${cancelledInStripe ? " · suscripción cancelada en Stripe" : ""}`,
    );
    setModal(null);
    showFlash(
      `Plan actualizado a ${name}${cancelledInStripe ? " y suscripción cancelada en Stripe" : ""}`,
    );
  };

  const isPaused = student.accessStatus === "pausado";
  const isOff = student.accessStatus === "cancelado" || student.accessStatus === "vencido";

  const doPauseToggle = async () => {
    const { proceed, cancelledInStripe } = isPaused
      ? { proceed: true, cancelledInStripe: false }
      : await stripeCancel.run();
    if (!proceed) return;
    updateUser(student.id, {
      accessStatus: isPaused ? adminAccessStatusFor(student.plan) : "pausado",
    });
    logAccessChange(
      student.id,
      isPaused ? "Reactivar acceso" : "Pausar acceso",
      (isPaused
        ? "Acceso reactivado por la administradora"
        : "Acceso pausado por la administradora") +
        (cancelledInStripe ? " · suscripción cancelada en Stripe" : ""),
    );
    setModal(null);
    showFlash(
      isPaused
        ? "Acceso reactivado"
        : cancelledInStripe
          ? "Acceso pausado y suscripción cancelada en Stripe"
          : "Acceso pausado",
    );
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

  const doCancel = async () => {
    const { proceed, cancelledInStripe } = await stripeCancel.run();
    if (!proceed) return;
    updateUser(student.id, { accessStatus: "cancelado" });
    logAccessChange(
      student.id,
      "Cancelar acceso",
      "Acceso cancelado por la administradora" +
        (cancelledInStripe ? " · suscripción cancelada en Stripe" : ""),
    );
    setModal(null);
    showFlash(
      cancelledInStripe ? "Acceso cancelado y suscripción cancelada en Stripe" : "Acceso cancelado",
      true,
    );
  };

  const [resetting, setResetting] = useState(false);
  const doReset = async () => {
    setResetting(true);
    const res = await resetPassword(student.email, "flightpath123");
    setResetting(false);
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

  const notesDirty = notes !== (student.notasInternas ?? "");
  const doSaveNotes = () => {
    updateUser(student.id, { notasInternas: notes });
    showFlash("Nota guardada correctamente");
  };

  /* ───────── Render ───────── */

  const close = () => setModal(null);
  const notice = subsNotice(subs);

  const conDatos = [...rutas.ciaac, ...rutas.lineaAerea].filter((m) => m.avg !== null);
  const fuerte = conDatos.length
    ? conDatos.reduce((a, b) => ((a.avg ?? 0) >= (b.avg ?? 0) ? a : b))
    : null;
  const debil = conDatos.length
    ? conDatos.reduce((a, b) => ((a.avg ?? 100) <= (b.avg ?? 100) ? a : b))
    : null;

  const activityItems = recentDx
    ? recentDx.map((e) => ({
        id: e.id,
        icon: KIND_VISUAL[e.kind].icon,
        tone: e.tone === "neutral" ? ("info" as const) : e.tone,
        title: e.title,
        meta: e.durationSec ? fmtSecs(e.durationSec) : undefined,
        aside: e.scoreText ? (
          <Pill size="sm" tone={e.tone}>
            <span className="adm-num">{e.scoreText}</span>
          </Pill>
        ) : undefined,
        time: fmtWhen(e.at),
      }))
    : activity.map((a) => {
        const vis = activityVisual(a.kind);
        return {
          id: a.id,
          icon: vis.icon,
          tone: vis.tone,
          title: a.label,
          meta: a.durationMin > 0 ? `${a.durationMin} min` : undefined,
          aside:
            a.score !== null ? (
              <Pill size="sm" tone={scoreTone(a.score)}>
                <span className="adm-num">{a.score}%</span>
              </Pill>
            ) : undefined,
          time: timeAgo(a.date),
        };
      });

  const comunidadPill = comunidad && (
    <span
      className="cm-root adm-pill"
      title="Indicativo con el que aparece en Comunidad"
      style={{ paddingLeft: 3 }}
    >
      <Insignia callsign={comunidad.callsign} size={18} />
      <Callsign texto={comunidad.callsign} />
      <span style={{ opacity: 0.7 }}>
        · {comunidad.privacidad === "nombre" ? "público" : "anónimo"}
      </span>
    </span>
  );

  return (
    <AdminShell
      title={student.nombre || student.email}
      active="estudiantes"
      backTo={{ label: "Estudiantes", to: "/admin/estudiantes" }}
      maxWidth={1160}
      hideHeader
    >
      <Flash flash={flash} />

      {/* ───────── Diálogos ───────── */}
      <Dialog
        open={modal === "wa"}
        onClose={close}
        icon="chat"
        tone="success"
        title="Enviar WhatsApp"
        description={`El mensaje llegará al ${student.whatsapp || "número registrado"} de ${firstName}.`}
        footer={
          <>
            <Button onClick={close}>Cancelar</Button>
            <Button variant="primary" icon="send" onClick={doWa} disabled={!waMsg.trim()}>
              Enviar
            </Button>
          </>
        }
      >
        <FormField label="Mensaje" htmlFor="wa-msg" hint={`${waMsg.length} caracteres`}>
          <TextArea id="wa-msg" value={waMsg} onChange={(e) => setWaMsg(e.target.value)} rows={5} />
        </FormField>
      </Dialog>

      <Dialog
        open={modal === "extend"}
        onClose={close}
        icon="calendar"
        title="Extender acceso Pro"
        description={
          <>
            {student.accessEnd && Date.parse(student.accessEnd) > Date.now() ? (
              <>
                Vence el <strong>{fmtDate(student.accessEnd)}</strong>; los días se suman a esa
                fecha.
              </>
            ) : (
              <>
                Sin vencimiento vigente: la extensión cuenta <strong>desde hoy</strong>.
              </>
            )}{" "}
            Queda como Pro otorgado por la administración (no toca Stripe).
          </>
        }
        footer={
          <>
            <Button onClick={close}>Cancelar</Button>
            <Button variant="primary" icon="calendar" onClick={doExtend}>
              Extender acceso
            </Button>
          </>
        }
      >
        <div style={{ display: "grid", gap: 14 }}>
          <FormField label="Días adicionales" htmlFor="ext-days">
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <TextInput
                id="ext-days"
                type="number"
                value={extendDays}
                onChange={(e) => setExtendDays(e.target.value)}
                min="1"
                style={{ width: 110 }}
              />
              {["7", "15", "30", "90"].map((d) => (
                <Button
                  key={d}
                  size="sm"
                  variant={extendDays === d ? "primary" : "ghost"}
                  onClick={() => setExtendDays(d)}
                  aria-pressed={extendDays === d}
                  style={{ minHeight: 38 }}
                >
                  {d} días
                </Button>
              ))}
            </div>
          </FormField>
          <FormField label="Motivo" htmlFor="ext-reason">
            <SelectInput
              id="ext-reason"
              value={extendReason}
              onChange={(e) => setExtendReason(e.target.value)}
            >
              <option>Cortesía</option>
              <option>Activación de garantía</option>
              <option>Error técnico</option>
              <option>Otro</option>
            </SelectInput>
          </FormField>
        </div>
      </Dialog>

      <Dialog
        open={modal === "garantia"}
        onClose={close}
        icon="shield"
        tone="warning"
        title="Activar garantía de mejora"
        description={
          <>
            Si {firstName} completó su ruta pero no llegó al 80% en el simulador, recibe{" "}
            <strong>{garantiaDays || "30"} días adicionales sin costo</strong>. Mejor simulador:{" "}
            <strong>{bestSim !== null ? `${bestSim}%` : "sin simuladores"}</strong>.
          </>
        }
        footer={
          <>
            <Button onClick={close}>Cancelar</Button>
            <Button variant="primary" icon="check" onClick={doGarantia}>
              Activar garantía
            </Button>
          </>
        }
      >
        <FormField label="Días de extensión" htmlFor="gar-days">
          <TextInput
            id="gar-days"
            type="number"
            value={garantiaDays}
            onChange={(e) => setGarantiaDays(e.target.value)}
            min="1"
            style={{ maxWidth: 140 }}
          />
        </FormField>
      </Dialog>

      <Dialog
        open={modal === "change"}
        onClose={close}
        icon="refresh"
        size="lg"
        title="Cambiar plan"
        description={
          <>
            Plan actual: <strong>{student.planNombre}</strong>.
            {downgrading && stripeCancel.available
              ? ""
              : " El cambio no toca Stripe" +
                (k.source === "stripe"
                  ? " (tiene una suscripción vigente que seguirá cobrándose)."
                  : ".")}
          </>
        }
        footer={
          <>
            <Button onClick={close} disabled={stripeCancel.busy}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              icon="refresh"
              loading={stripeCancel.busy}
              onClick={() => void doChangePlan()}
            >
              Cambiar plan
            </Button>
          </>
        }
      >
        {downgrading && (
          <StripeCancelOption
            state={stripeCancel}
            sub={sub}
            kind="downgrade"
            environment={subs.environment}
          />
        )}
        <ChoiceList
          label="Nuevo plan"
          value={newPlan}
          onChange={setNewPlan}
          options={PLANES.map((p) => ({
            value: p.id,
            title: (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Icon
                  n={p.tier === "paga" ? "star" : "user"}
                  size={14}
                  color={p.tier === "paga" ? "#e3c98a" : "#8fa3c2"}
                />
                {p.nombre}
                {p.id === planIdDe(student) && (
                  <Pill size="sm" tone="neutral">
                    actual
                  </Pill>
                )}
              </span>
            ),
            meta: p.dias === null ? "Sin vencimiento" : `${p.dias} días`,
            description: p.descripcion,
          }))}
        />
      </Dialog>

      <Dialog
        open={modal === "fechas"}
        onClose={close}
        icon="calendar"
        title="Editar fechas de acceso"
        description="Deja el vencimiento vacío para acceso sin fecha límite."
        footer={
          <>
            <Button onClick={close}>Cancelar</Button>
            <Button variant="primary" icon="check" onClick={doEditDates}>
              Guardar fechas
            </Button>
          </>
        }
      >
        <div className="adm-grid-2" style={{ gap: 14 }}>
          <FormField label="Fecha de inicio" htmlFor="f-ini">
            <TextInput
              id="f-ini"
              type="date"
              value={editStart}
              onChange={(e) => setEditStart(e.target.value)}
            />
          </FormField>
          <FormField
            label="Fecha de vencimiento"
            htmlFor="f-fin"
            hint={editEnd ? undefined : "Sin vencimiento"}
          >
            <TextInput
              id="f-fin"
              type="date"
              value={editEnd}
              onChange={(e) => setEditEnd(e.target.value)}
            />
          </FormField>
        </div>
      </Dialog>

      <Dialog
        open={modal === "reset"}
        onClose={close}
        icon="lock"
        title="Resetear contraseña"
        description={
          <>
            Se enviará un restablecimiento (o se asignará la contraseña temporal{" "}
            <strong>flightpath123</strong>) a <strong>{student.email}</strong>.
          </>
        }
        footer={
          <>
            <Button onClick={close}>Cancelar</Button>
            <Button
              variant="primary"
              icon="lock"
              loading={resetting}
              onClick={() => void doReset()}
            >
              Resetear contraseña
            </Button>
          </>
        }
      />

      <ConfirmDialog
        open={modal === "cancel"}
        danger
        title="Cancelar acceso"
        body={
          <>
            ¿Cancelar el acceso de <strong>{student.nombre || student.email}</strong>? Pierde Pro de
            inmediato.
            <StripeCancelOption
              state={stripeCancel}
              sub={sub}
              kind="cancel"
              environment={subs.environment}
            />
          </>
        }
        confirmLabel={
          stripeCancel.available && stripeCancel.checked
            ? "Cancelar acceso y Stripe"
            : "Sí, cancelar acceso"
        }
        busy={stripeCancel.busy}
        onCancel={() => {
          if (!stripeCancel.busy) close();
        }}
        onConfirm={() => void doCancel()}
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
              <StripeCancelOption
                state={stripeCancel}
                sub={sub}
                kind="pause"
                environment={subs.environment}
              />
            </>
          )
        }
        confirmLabel={
          isPaused
            ? "Sí, reactivar"
            : stripeCancel.available && stripeCancel.checked
              ? "Pausar y cancelar Stripe"
              : "Sí, pausar"
        }
        busy={stripeCancel.busy}
        onCancel={() => {
          if (!stripeCancel.busy) close();
        }}
        onConfirm={() => void doPauseToggle()}
      />

      {/* ───────── Encabezado ───────── */}
      <Link to="/admin/estudiantes" className="adm-page-back">
        <Icon n="chevL" size={14} /> Estudiantes
      </Link>
      <Panel tone="highlight" body="none" as="header" style={{ marginBottom: 18 }}>
        <div className="adm-hero">
          <div className="adm-hero-id">
            <Avatar name={student.nombre || student.email} size={72} ring />
            <div style={{ minWidth: 0 }}>
              <p className="adm-eyebrow">Perfil de estudiante</p>
              <h1 className="adm-hero-name">{student.nombre || "Sin nombre"}</h1>
              <p className="adm-hero-contact">
                {student.email}
                {student.whatsapp ? ` · ${student.whatsapp}` : ""}
              </p>
              <div className="adm-hero-pills">
                <SegmentBadge k={k} />
                <Pill tone="neutral" title="Estado guardado en el perfil">
                  Estado: {ACCESS_STATUS_LABEL[student.accessStatus] ?? student.accessStatus}
                </Pill>
                {student.deactivatedAt && <Pill tone="danger">Baja solicitada</Pill>}
                {comunidadPill}
              </div>
            </div>
          </div>
          <dl className="adm-hero-facts" style={{ margin: 0 }}>
            <HeroFact label="Registro">{fmtDate(student.createdAt)}</HeroFact>
            <HeroFact label="Último acceso">{timeAgo(student.lastAccess)}</HeroFact>
            <HeroFact label="Vencimiento" tone={daysLeftTone(k.daysLeft)}>
              {daysLeftText(k)}
            </HeroFact>
            <HeroFact label="Racha">
              {streak} {streak === 1 ? "día" : "días"}
            </HeroFact>
          </dl>
          <div className="adm-hero-actions">
            <Button variant="primary" icon="calendar" onClick={() => setModal("extend")}>
              Extender acceso
            </Button>
            <Button icon="refresh" onClick={() => setModal("change")}>
              Cambiar plan
            </Button>
            <Button icon="chat" onClick={() => setModal("wa")}>
              WhatsApp
            </Button>
            <AccessActionsMenu
              user={student}
              size="md"
              triggerLabel="Más"
              extendLabel="Extender acceso"
              onExtend={() => setModal("extend")}
              onGarantia={() => setModal("garantia")}
              onChangePlan={() => setModal("change")}
              onEditDates={() => setModal("fechas")}
              onActivate={doActivate}
              onPauseToggle={() => setModal("pause")}
              onCancel={() => setModal("cancel")}
              onWhatsApp={() => setModal("wa")}
              onResetPassword={() => setModal("reset")}
            />
            <Button
              variant="ghost"
              icon="settings"
              onClick={() => setTab("plan")}
              style={{ marginLeft: "auto" }}
            >
              Todas las acciones
            </Button>
          </div>
        </div>
      </Panel>

      {(k.warnings.length > 0 || notice) && (
        <div className="adm-stack" style={{ gap: 10, marginBottom: 18 }}>
          <WarningsNotice k={k} />
          {notice && <Notice tone={subs.state === "error" ? "error" : "info"}>{notice}</Notice>}
        </div>
      )}

      <Tabs
        idBase="perfil"
        label="Secciones del perfil"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "resumen", label: "Resumen", icon: "gauge" },
          { id: "expediente", label: "Expediente", icon: "eye" },
          { id: "plan", label: "Plan y pagos", icon: "shield" },
          { id: "notas", label: "Notas", icon: "pencil", count: student.notasInternas ? 1 : null },
          { id: "historial", label: "Historial", icon: "list", count: changes.length },
        ]}
      />

      {/* ───────── Resumen ───────── */}
      <TabPanel idBase="perfil" id="resumen" active={tab === "resumen"}>
        <div className="adm-stack">
          <KpiGrid compact>
            <KpiTile
              compact
              icon="target"
              tone="gold"
              label="Preparación estimada"
              value={stats.readiness !== null ? `${stats.readiness}%` : "—"}
              hint="Corte CIAAC · 80%"
            />
            <KpiTile
              compact
              icon="graduation"
              tone="info"
              label="Avance del curso"
              value={`${stats.courseProgress}%`}
            />
            <KpiTile
              compact
              icon="checkCircle"
              tone={scoreTone(stats.avgScore)}
              label="Promedio de aciertos"
              value={stats.avgScore !== null ? `${stats.avgScore}%` : "—"}
            />
            <KpiTile
              compact
              icon="sim"
              tone="violet"
              label="Simuladores"
              value={stats.simCount}
              unit={bestSim !== null ? `mejor ${bestSim}%` : undefined}
            />
            <KpiTile
              compact
              icon="clock"
              tone="neutral"
              label="Tiempo de estudio"
              value={stats.studyHours}
              unit="h"
            />
          </KpiGrid>

          <div className="adm-split">
            <Panel
              icon="book"
              title="Progreso por materia"
              subtitle="Promedio de aciertos en cada ruta."
              actions={
                <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {fuerte && (
                    <Pill size="sm" tone="success" icon="arrowUp">
                      {fuerte.name} {fuerte.avg}%
                    </Pill>
                  )}
                  {debil && fuerte && debil.key !== fuerte.key && (
                    <Pill size="sm" tone="danger" icon="arrowDown">
                      {debil.name} {debil.avg}%
                    </Pill>
                  )}
                </span>
              }
            >
              {(
                [
                  { titulo: "CIAAC · materias", items: rutas.ciaac },
                  { titulo: "Línea Aérea · manuales", items: rutas.lineaAerea },
                ] as { titulo: string; items: RutaPerf[] }[]
              ).map((grupo) => (
                <div key={grupo.titulo} style={{ marginBottom: 18 }}>
                  <p className="adm-eyebrow is-quiet" style={{ marginBottom: 10 }}>
                    {grupo.titulo}
                  </p>
                  {grupo.items.length === 0 ? (
                    <p className="adm-muted" style={{ fontSize: 13 }}>
                      Sin datos.
                    </p>
                  ) : (
                    <ul
                      style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 9 }}
                    >
                      {grupo.items.map((m) => (
                        <li
                          key={m.key}
                          style={{
                            display: "grid",
                            gridTemplateColumns: "minmax(0, 1fr) minmax(120px, 46%)",
                            gap: 12,
                            alignItems: "center",
                          }}
                        >
                          <span
                            className="adm-truncate"
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              color: "var(--adm-text)",
                              fontSize: 13,
                            }}
                          >
                            <Icon n={m.icon as FPIconName} size={14} color="#8fa3c2" />
                            <span className="adm-truncate">{m.name}</span>
                          </span>
                          <Meter
                            value={m.avg}
                            tone={scoreTone(m.avg)}
                            label={`Aciertos en ${m.name}`}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </Panel>

            <div className="adm-stack">
              <Panel icon="user" title="Información personal">
                <DescriptionList
                  min={140}
                  items={[
                    { label: "WhatsApp", value: student.whatsapp || "—" },
                    { label: "Escuela", value: student.escuela || "—" },
                    { label: "Perfil CIAAC", value: student.perfilCiaac || "—" },
                    {
                      label: "Fecha de examen",
                      value: student.fechaCiaac ? fmtDate(student.fechaCiaac) : "—",
                    },
                  ]}
                />
              </Panel>
              <Panel
                icon="clock"
                title="Actividad reciente"
                subtitle="Últimos 6 eventos."
                actions={
                  <button
                    type="button"
                    className="adm-link"
                    style={{ background: "none", border: 0, fontSize: 12, cursor: "pointer" }}
                    onClick={() => setTab("expediente", { sec: "timeline" })}
                  >
                    Ver todo en el expediente
                  </button>
                }
              >
                <Timeline items={activityItems.slice(0, 6)} />
              </Panel>
            </div>
          </div>

          <Panel
            icon="stats"
            title="Actividad y desempeño"
            subtitle={
              dx
                ? "Calculado con los datos sincronizados del estudiante."
                : dossier.state.status === "loading"
                  ? "Cargando los datos del estudiante…"
                  : undefined
            }
            actions={
              <Button size="sm" icon="eye" onClick={() => setTab("expediente")}>
                Abrir expediente
              </Button>
            }
          >
            <DescriptionList
              min={180}
              items={[
                {
                  label: "Cuestionarios",
                  value: <span className="adm-num">{stats.quizCount}</span>,
                },
                {
                  label: "Simuladores",
                  value: (
                    <>
                      <span className="adm-num">{stats.simCount}</span>
                      {bestSim !== null ? ` · mejor ${bestSim}%` : ""}
                    </>
                  ),
                },
                {
                  label: "Promedio de aciertos",
                  value: stats.avgScore !== null ? `${stats.avgScore}%` : "—",
                },
                {
                  label: "Preguntas respondidas",
                  value: <span className="adm-num">{stats.answered.toLocaleString("es-MX")}</span>,
                },
                {
                  label: "Preparación estimada",
                  value: stats.readiness !== null ? `${stats.readiness}%` : "—",
                },
                { label: "Avance del curso", value: `${stats.courseProgress}%` },
                { label: "Tiempo de estudio", value: `${stats.studyHours} h` },
                { label: "Learning Paths", value: `${stats.temasDone} completados` },
                {
                  label: "Clases / flashcards",
                  value: `${stats.clasesVistas} clases · ${stats.flashDominadas} dominadas`,
                },
                {
                  label: "FlightPoints",
                  value:
                    community.state === "demo"
                      ? "Sin datos (demo)"
                      : comunidad
                        ? `${fpFormat(comunidad.total)} FP · racha máx. ${comunidad.rachaMax} · ${comunidad.logros} logros`
                        : community.state === "loading"
                          ? "Cargando…"
                          : "—",
                },
                {
                  label: "Comunidad",
                  value:
                    community.state === "demo"
                      ? "Sin datos (demo)"
                      : comunidad
                        ? `${comunidad.callsign} · ${comunidad.privacidad === "nombre" ? "muestra su nombre" : "anónimo"}${comunidad.privacidadElegida ? "" : " (aún no elige)"}`
                        : community.state === "loading"
                          ? "Cargando…"
                          : "Sin perfil de Comunidad",
                },
              ]}
            />
          </Panel>

          {/* Perfil de aptitudes COMPASS (radar, score por módulo y bitácora). Las
              sesiones de otra cuenta llegan con el expediente; mientras carga (o
              en demo) se usa el store local, como antes. `adm-compass-host` adapta
              sus colores al tema oscuro del panel. */}
          <div className="adm-compass-host">
            <CompassLogCard userId={student.id} sessions={dx?.compass} style={{ ...cardStyle }} />
          </div>
        </div>
      </TabPanel>

      {/* ───────── Expediente ───────── */}
      <TabPanel idBase="perfil" id="expediente" active={tab === "expediente"}>
        <StudentDossier
          load={dossier.state}
          onReload={dossier.reload}
          userId={student.id}
          nav={dossierNav}
          onNav={onDossierNav}
          header={
            <>
              <Avatar name={student.nombre || student.email} size={34} />
              <span style={{ minWidth: 0 }}>
                <span className="adm-cell-title">{student.nombre || "Sin nombre"}</span>
                <span className="adm-cell-sub">
                  {planLabel(student)} · acceso {timeAgo(student.lastAccess)}
                </span>
              </span>
            </>
          }
        />
      </TabPanel>

      {/* ───────── Plan y facturación ───────── */}
      <TabPanel idBase="perfil" id="plan" active={tab === "plan"}>
        <div className="adm-stack">
          <Panel
            icon="settings"
            title="Acciones de administración"
            subtitle="Cambian el acceso guardado."
            help="Cambian el acceso guardado en el perfil y quedan en el historial. Pausar, cancelar o bajar a Básica ofrecen cancelar también en Stripe."
          >
            <div className="adm-action-groups">
              <ActionGroup
                title="Acceso Pro"
                description="Dar o ajustar días de Pro otorgado por la administración."
              >
                <Button size="sm" icon="calendar" onClick={() => setModal("extend")}>
                  Extender
                </Button>
                <Button size="sm" icon="shield" onClick={() => setModal("garantia")}>
                  Garantía
                </Button>
                <Button size="sm" icon="refresh" onClick={() => setModal("change")}>
                  Cambiar plan
                </Button>
                <Button size="sm" icon="pencil" onClick={() => setModal("fechas")}>
                  Editar fechas
                </Button>
              </ActionGroup>
              <ActionGroup
                title="Contacto y cuenta"
                description="Escribirle o ayudarle a recuperar su acceso."
              >
                <Button size="sm" icon="chat" onClick={() => setModal("wa")}>
                  WhatsApp
                </Button>
                <Button size="sm" icon="lock" onClick={() => setModal("reset")}>
                  Resetear contraseña
                </Button>
              </ActionGroup>
              <ActionGroup
                danger
                title="Zona de riesgo"
                description="Quitan Pro de inmediato. Siempre piden confirmación."
              >
                {isOff ? (
                  <Button size="sm" variant="success" icon="play" onClick={doActivate}>
                    Activar acceso
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant={isPaused ? "secondary" : "danger"}
                    icon={isPaused ? "play" : "pause"}
                    onClick={() => setModal("pause")}
                  >
                    {isPaused ? "Reactivar" : "Pausar"}
                  </Button>
                )}
                {student.accessStatus !== "cancelado" && (
                  <Button
                    size="sm"
                    variant="danger"
                    icon="close"
                    onClick={() => setModal("cancel")}
                  >
                    Cancelar acceso
                  </Button>
                )}
              </ActionGroup>
            </div>
          </Panel>

          <div className="adm-grid-2">
            <Panel icon="shield" title="Plan y acceso">
              <PlanAccessFields u={student} k={k} />
            </Panel>
            <Panel icon="doc" title="Facturación" subtitle="Stripe y bitácora de cobros.">
              <StripeFields sub={sub} subs={subs} />
              <p className="adm-eyebrow is-quiet" style={{ margin: "20px 0 6px" }}>
                Eventos recientes de facturación
              </p>
              {audit.state === "demo" && (
                <EmptyState compact icon="doc" title="Sin datos en modo demo" />
              )}
              {audit.state === "loading" && <LoadingLine text="Consultando bitácora…" />}
              {audit.state === "error" && <Notice tone="error">Sin datos: {audit.error}</Notice>}
              {audit.state === "ok" && (
                <Timeline
                  empty={
                    <EmptyState compact icon="doc" title="Sin eventos de facturación registrados" />
                  }
                  items={audit.rows.map((r) => ({
                    id: String(r.id),
                    tone: r.ok ? "success" : "danger",
                    icon: r.ok ? "check" : "alert",
                    title: BILLING_EVENT_LABEL[r.event] ?? r.event,
                    meta: `${r.source} · ${r.environment}`,
                    body: r.message || undefined,
                    time: fmtDateTime(r.created_at),
                  }))}
                />
              )}
            </Panel>
          </div>

          <StudentStripeEvents
            userId={student.id}
            email={student.email}
            environment={subs.environment}
            onFlash={showFlash}
          />
        </div>
      </TabPanel>

      {/* ───────── Notas ───────── */}
      <TabPanel idBase="perfil" id="notas" active={tab === "notas"}>
        <Panel
          icon="pencil"
          title="Notas internas"
          subtitle="Solo el equipo de administración ve estas notas."
          footer={
            <>
              <span className="adm-hint" aria-live="polite">
                {notesDirty ? (
                  <>
                    Cambios sin guardar · <Kbd>Ctrl</Kbd> + <Kbd>Enter</Kbd> para guardar
                  </>
                ) : student.notasInternas ? (
                  "Guardado"
                ) : (
                  "Sin notas todavía"
                )}
              </span>
              <div className="adm-btn-row">
                {notesDirty && (
                  <Button variant="ghost" onClick={() => setNotes(student.notasInternas ?? "")}>
                    Descartar
                  </Button>
                )}
                <Button variant="primary" icon="check" onClick={doSaveNotes} disabled={!notesDirty}>
                  Guardar nota
                </Button>
              </div>
            </>
          }
        >
          <TextArea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && notesDirty) {
                e.preventDefault();
                doSaveNotes();
              }
            }}
            aria-label="Notas internas"
            placeholder="Agrega notas sobre este estudiante..."
            style={{ minHeight: 180 }}
          />
        </Panel>
      </TabPanel>

      {/* ───────── Historial ───────── */}
      <TabPanel idBase="perfil" id="historial" active={tab === "historial"}>
        <Panel
          icon="list"
          title="Historial de cambios de acceso"
          subtitle="Cada acción de la administración sobre este perfil."
        >
          <Timeline
            empty={<EmptyState compact icon="list" title="Sin cambios registrados" />}
            items={changes.map((c) => ({
              id: c.id,
              tone: /cancel|paus/i.test(c.accion)
                ? "danger"
                : /extend|garant|activ/i.test(c.accion)
                  ? "success"
                  : "gold",
              title: c.accion,
              body: c.detalle,
              time: fmtDateTime(c.fecha),
            }))}
          />
        </Panel>
      </TabPanel>
    </AdminShell>
  );
}

/* ───────────────────────── Piezas locales ───────────────────────── */

function HeroFact({
  label,
  tone,
  children,
}: {
  label: string;
  tone?: AdminTone;
  children: ReactNode;
}) {
  const color =
    tone === "danger"
      ? "var(--adm-danger)"
      : tone === "warning"
        ? "var(--adm-warning)"
        : tone === "gold"
          ? "var(--adm-gold-2)"
          : undefined;
  return (
    <div style={{ minWidth: 0 }}>
      <dt className="adm-dl-label">{label}</dt>
      <dd className="adm-hero-fact" style={{ margin: 0, color }}>
        {children}
      </dd>
    </div>
  );
}
