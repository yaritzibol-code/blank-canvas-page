/** Panel Admin — Resumen general (PRD 9.2): el tablero de la mañana. */
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AdminShell,
  activityVisual,
  generalStateColor,
  timeAgo,
} from "@/components/admin/AdminShell";
import { BackendAudit } from "@/components/admin/BackendAudit";
import { LaminasAudit } from "@/components/admin/LaminasAudit";
import { SparkChart } from "@/components/admin/SparkChart";
import {
  AlertList,
  Avatar,
  buttonClass,
  Dot,
  EmptyState,
  KpiGrid,
  KpiTile,
  Meter,
  Notice,
  PageHeader,
  Panel,
  Pill,
  QuickLink,
  Section,
  StackBar,
  Timeline,
  type AlertItem,
} from "@/components/admin/ui";
import { adminResumen, type AdminResumen } from "@/lib/admin.functions";
import { MATERIAS_DEF } from "@/lib/store/materias";
import { subsNotice, useAdminSubscriptions } from "@/components/admin/use-admin-subscriptions";
import {
  classifyStudent,
  computeStudentCounters,
  SEGMENT_LABEL,
  type StudentSegment,
} from "@/lib/admin/student-status";
import {
  countByDay,
  cumulative,
  greetingFor,
  scoreTone,
  shortDayLabel,
  sumSeries,
  todayEyebrow,
  uniqueByDay,
  type AdminTone,
} from "@/lib/admin/admin-presentation";
import {
  cloudEnabled,
  getActivity,
  getReports,
  getUserById,
  getUsers,
  globalAnalytics,
  recentActivity,
  studentGeneralState,
  useSessionUser,
  useStore,
  useStoreVersion,
} from "@/lib/store";

export const Route = createFileRoute("/admin/")({
  component: AdminResumenPage,
  head: () => ({
    meta: [
      { title: "Panel administrativo | FlightPath" },
      { name: "description", content: "Resumen operativo y académico de FlightPath." },
      { property: "og:title", content: "Panel administrativo | FlightPath" },
      { property: "og:description", content: "Resumen operativo y académico de FlightPath." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const materiaNombre = (slug: string) => MATERIAS_DEF.find((m) => m.slug === slug)?.name ?? slug;

const TREND_DAYS = 14;

/** Orden y tono de los segmentos en la distribución de planes. */
const PLAN_ROWS: { seg: StudentSegment; tone: AdminTone }[] = [
  { seg: "pro_stripe", tone: "success" },
  { seg: "pro_admin", tone: "gold" },
  { seg: "pro_sin_verificar", tone: "warning" },
  { seg: "prueba_activa", tone: "violet" },
  { seg: "prueba_vencida", tone: "warning" },
  { seg: "cancelado_vencido", tone: "danger" },
  { seg: "basica", tone: "neutral" },
];

function AdminResumenPage() {
  const version = useStoreVersion();
  const me = useSessionUser();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const summary = useMemo(() => globalAnalytics(), [version]);
  const subs = useAdminSubscriptions();
  // Contadores de estudiantes con la MISMA regla que la lista y la app:
  // sin admins, sin duplicados, días calendario de CDMX.
  const counters = useMemo(
    () => computeStudentCounters(getUsers(), subs.subs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version, subs.subs],
  );
  const pending = useStore(() =>
    getReports().filter((r) => r.estado === "pendiente" || r.estado === "en_proceso"),
  );
  const activity = useStore(() => recentActivity(undefined, 8));
  const alerts = useStore(() =>
    getUsers()
      .filter((u) => u.role === "student" && !u.deactivatedAt)
      .map((u) => ({ u, state: studentGeneralState(u) }))
      .filter((x) => x.state === "En riesgo de abandono" || x.state === "Cerca del CIAAC"),
  );

  // Tendencias y avisos de vencimiento: solo presentación sobre los mismos datos.
  const pulse = useMemo(() => {
    const now = Date.now();
    const seen = new Set<string>();
    const students = getUsers().filter(
      (u) => u.role === "student" && !u.deactivatedAt && !seen.has(u.id) && seen.add(u.id),
    );
    const ids = new Set(students.map((u) => u.id));
    const signups = countByDay(
      students.map((u) => u.createdAt),
      TREND_DAYS,
      now,
    );
    const accounts = cumulative(signups, Math.max(0, students.length - sumSeries(signups)));
    const active = uniqueByDay(
      getActivity().filter((a) => ids.has(a.userId)),
      TREND_DAYS,
      now,
    );
    let expiring = 0;
    let trialsEnding = 0;
    let failed = 0;
    for (const u of students) {
      const sub = subs.subs ? (subs.subs.get(u.id) ?? null) : undefined;
      const k = classifyStudent(u, sub, now);
      const d = k.daysLeft;
      if (k.isPro && d !== null && d >= 0 && d <= 7 && k.segment !== "prueba_activa") expiring++;
      if (k.segment === "prueba_activa" && d !== null && d >= 0 && d <= 3) trialsEnding++;
      if (sub && (sub.status === "past_due" || sub.status === "unpaid")) failed++;
    }
    return { signups, accounts, active, expiring, trialsEnding, failed };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, subs.subs]);

  const [real, setReal] = useState<AdminResumen | null>(null);
  const [errReal, setErrReal] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    // Sin nube (demo) no hay base que consultar: antes se llamaba igual y
    // aparecía un error rojo con el mensaje técnico de Supabase.
    if (!cloudEnabled()) {
      setDemo(true);
      return;
    }
    let cancel = false;
    adminResumen()
      .then((r) => {
        if (cancel) return;
        if ("error" in r) setErrReal(r.error);
        else setReal(r);
      })
      .catch((e: unknown) => {
        if (!cancel) setErrReal(e instanceof Error ? e.message : "Error desconocido");
      });
    return () => {
      cancel = true;
    };
  }, []);

  const weakest = real
    ? real.weakest_materias.slice(0, 3).map((m) => ({ name: materiaNombre(m.name), avg: m.avg }))
    : summary.weakestMaterias;

  const totalUsers = useStore(() => getUsers().length);
  const notice = subsNotice(subs);
  const firstName = me?.nombre?.trim().split(" ")[0] ?? "";
  const pct = (n: number) =>
    counters.students > 0 ? Math.round((n / counters.students) * 100) : 0;
  const segCount: Record<StudentSegment, number> = {
    admin: 0,
    pro_stripe: counters.proStripe,
    pro_admin: counters.proAdmin,
    pro_sin_verificar: counters.proSinVerificar,
    prueba_activa: counters.pruebaActiva,
    prueba_vencida: counters.pruebaVencida,
    cancelado_vencido: counters.canceladoVencido,
    basica: counters.basica,
  };
  const riesgo = alerts.filter((a) => a.state === "En riesgo de abandono").length;
  const cerca = alerts.length - riesgo;

  const attention: AlertItem[] = [];
  if (pulse.expiring > 0)
    attention.push({
      id: "expiring",
      tone: "warning",
      count: pulse.expiring,
      title: "Accesos Pro que vencen en 7 días",
      text: "Renueva, extiende o avisa antes de que pierdan Pro.",
      action: (
        <Link to="/admin/accesos" className={buttonClass("secondary", "sm")}>
          Revisar
        </Link>
      ),
    });
  if (pulse.trialsEnding > 0)
    attention.push({
      id: "trials",
      tone: "violet",
      count: pulse.trialsEnding,
      title: "Pruebas 14FLYFREE que terminan en 3 días",
      text: "Buen momento para invitarles a suscribirse.",
      action: (
        <Link
          to="/admin/estudiantes"
          search={{ seg: "prueba_activa" }}
          className={buttonClass("secondary", "sm")}
        >
          Ver
        </Link>
      ),
    });
  if (subs.state === "ok" && pulse.failed > 0)
    attention.push({
      id: "failed",
      tone: "danger",
      count: pulse.failed,
      title: "Pagos fallidos en Stripe",
      text: "Suscripciones con pago vencido o sin pagar: ya no dan Pro.",
      action: (
        <Link to="/admin/operaciones/stripe" className={buttonClass("secondary", "sm")}>
          Abrir Stripe
        </Link>
      ),
    });
  if (counters.proSinVerificar > 0)
    attention.push({
      id: "sinverificar",
      tone: "warning",
      count: counters.proSinVerificar,
      title: "Pro sin suscripción verificada",
      text: "El perfil dice Pro pero Stripe no lo confirma.",
      action: (
        <Link
          to="/admin/estudiantes"
          search={{ seg: "pro_sin_verificar" }}
          className={buttonClass("secondary", "sm")}
        >
          Revisar
        </Link>
      ),
    });
  if (counters.withWarnings > 0)
    attention.push({
      id: "warnings",
      tone: "neutral",
      count: counters.withWarnings,
      title: "Perfiles con datos por revisar",
      text: "Plan y acceso no cuadran; el detalle está en cada perfil.",
      action: (
        <Link to="/admin/accesos" className={buttonClass("ghost", "sm")}>
          Ver
        </Link>
      ),
    });
  if (pending.length > 0)
    attention.push({
      id: "support",
      tone: "info",
      count: pending.length,
      title: "Reportes de soporte sin cerrar",
      text: "Pendientes o en proceso.",
      action: (
        <Link to="/admin/soporte" className={buttonClass("secondary", "sm")}>
          Atender
        </Link>
      ),
    });
  if (riesgo > 0)
    attention.push({
      id: "riesgo",
      tone: "danger",
      count: riesgo,
      title: "En riesgo de abandono",
      text: "Sin actividad reciente y con poco avance.",
    });
  if (cerca > 0)
    attention.push({
      id: "cerca",
      tone: "gold",
      count: cerca,
      title: "Cerca del examen CIAAC",
      text: "Su fecha de examen se acerca: dales seguimiento.",
    });

  const activeToday = pulse.active[pulse.active.length - 1]?.value ?? 0;

  return (
    <AdminShell title="Resumen general" active="resumen" maxWidth={1240} hideHeader>
      <PageHeader
        eyebrow={`${todayEyebrow()} · Hora CDMX`}
        title={
          <>
            {greetingFor()}
            {firstName ? (
              <>
                , <em>{firstName}</em>
              </>
            ) : null}
          </>
        }
        description="Lo que pasa hoy en FlightPath: quién estudia, quién tiene Pro y qué necesita tu atención."
        actions={
          <>
            <Link to="/admin/accesos" className={buttonClass("secondary")}>
              Accesos
            </Link>
            <Link to="/admin/estudiantes" className={buttonClass("primary")}>
              Ver estudiantes
            </Link>
          </>
        }
      />

      <div className="adm-stack-lg">
        {(demo || errReal || (notice && !demo)) && (
          <div className="adm-stack" style={{ gap: 10 }}>
            {demo && (
              <Notice tone="info" title="Modo demo">
                Las cifras salen de los datos locales de esta demostración, no de la base real.
              </Notice>
            )}
            {errReal && (
              <Notice tone="warn" title="Métricas académicas sin conexión">
                No se pudieron leer de la base ({errReal}). Las de cuestionarios y simuladores se
                calculan con los datos cargados en el panel.
              </Notice>
            )}
            {notice && !demo && (
              <Notice tone={subs.state === "error" ? "error" : "info"}>{notice}</Notice>
            )}
          </div>
        )}

        {/* ───────── KPIs principales ───────── */}
        <KpiGrid>
          <KpiTile
            icon="users"
            tone="info"
            label="Estudiantes"
            value={counters.students.toLocaleString("es-MX")}
            trend={{ value: counters.newWeek, label: "en 7 días" }}
            hint={`Sin admins${counters.deactivated ? ` ni ${counters.deactivated} baja(s) pendiente(s)` : ""}`}
            spark={pulse.accounts.map((b) => b.value)}
            sparkLabel={`Cuentas de estudiante en los últimos ${TREND_DAYS} días`}
            to="/admin/estudiantes"
          />
          <KpiTile
            icon="bolt"
            tone="success"
            label="Activos hoy"
            value={counters.activeToday.toLocaleString("es-MX")}
            unit={`de ${counters.students}`}
            hint={`${counters.activeWeek} en 7 días · último acceso, hora CDMX`}
            spark={pulse.active.map((b) => b.value)}
            sparkLabel={`Estudiantes con actividad registrada por día, últimos ${TREND_DAYS} días`}
          />
          <KpiTile
            icon="star"
            tone="gold"
            label="Con acceso Pro hoy"
            value={counters.pro.toLocaleString("es-MX")}
            unit={`${pct(counters.pro)}%`}
            hint={`Stripe ${counters.stripeKnown ? counters.proStripe : "—"} · Admin ${counters.proAdmin}${counters.proSinVerificar ? ` · Sin verificar ${counters.proSinVerificar}` : ""}`}
            to="/admin/estudiantes"
            search={{ seg: "pro" }}
          />
          <KpiTile
            icon="target"
            tone="violet"
            label="Canjearon 14FLYFREE"
            value={counters.couponRedemptions.toLocaleString("es-MX")}
            hint={`Prueba activa ${counters.pruebaActiva} · vencida ${counters.pruebaVencida} · incluye el código anterior YARIS`}
            to="/admin/estudiantes"
            search={{ seg: "prueba_activa" }}
          />
        </KpiGrid>

        {/* ───────── Atención + planes ───────── */}
        <div className="adm-grid-2">
          <Panel
            tone={attention.length > 0 ? "warning" : "default"}
            icon="alert"
            iconTone={attention.length > 0 ? "warning" : "success"}
            title="Requiere tu atención"
            subtitle={
              attention.length > 0
                ? "Ordenado por urgencia. Cada fila te lleva a donde se resuelve."
                : "Nada urgente por ahora."
            }
            body="flush"
          >
            <AlertList
              items={attention}
              empty={
                <EmptyState
                  compact
                  icon="checkCircle"
                  title="Todo en orden"
                  text="Sin vencimientos próximos, pagos fallidos ni reportes abiertos."
                />
              }
            />
            {subs.state !== "ok" && (
              <p className="adm-muted" style={{ padding: "10px 18px 6px", fontSize: 12 }}>
                Pagos fallidos: sin datos de Stripe{" "}
                {subs.state === "demo" ? "en modo demo" : "por ahora"}.
              </p>
            )}
            {alerts.length > 0 && (
              <div style={{ padding: "12px 18px 6px", borderTop: "1px solid var(--adm-line)" }}>
                <p className="adm-eyebrow is-quiet" style={{ marginBottom: 8 }}>
                  Estudiantes a seguir ({alerts.length})
                </p>
                <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6 }}>
                  {alerts.slice(0, 6).map(({ u, state }) => (
                    <li
                      key={u.id}
                      style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}
                    >
                      <Avatar name={u.nombre} size={26} />
                      <span
                        className="adm-strong adm-truncate"
                        style={{ fontSize: 13, flex: "0 1 auto" }}
                      >
                        {u.nombre}
                      </span>
                      <Pill size="sm" color={generalStateColor(state)}>
                        {state}
                      </Pill>
                      <Link
                        to="/admin/perfil"
                        search={{ id: u.id }}
                        className="adm-link"
                        style={{ marginLeft: "auto", fontSize: 12, flexShrink: 0 }}
                      >
                        Abrir perfil
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>

          <Panel
            icon="shield"
            title="Planes y acceso"
            subtitle={
              counters.stripeKnown
                ? "Cada estudiante cae en un solo segmento (misma regla que la app)."
                : "Sin Stripe: los Pro se muestran según el perfil, sin verificar."
            }
            actions={
              <Link to="/admin/estudiantes" className="adm-link" style={{ fontSize: 12 }}>
                Filtrar lista
              </Link>
            }
          >
            <StackBar
              label="Distribución de estudiantes por plan"
              segments={PLAN_ROWS.map((r) => ({
                value: segCount[r.seg],
                tone: r.tone,
                label: SEGMENT_LABEL[r.seg],
              }))}
            />
            <ul style={{ listStyle: "none", margin: "14px 0 0", padding: 0 }}>
              {PLAN_ROWS.filter((r) => segCount[r.seg] > 0 || r.seg !== "pro_sin_verificar").map(
                (r) => (
                  <li key={r.seg}>
                    <Link
                      to="/admin/estudiantes"
                      search={{ seg: r.seg }}
                      className="adm-row"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: "8px 8px",
                        margin: "0 -8px",
                        borderRadius: 7,
                      }}
                    >
                      <Dot tone={r.tone} />
                      <span
                        style={{ flex: 1, minWidth: 0, color: "var(--adm-text)", fontSize: 13 }}
                      >
                        {r.seg === "prueba_activa"
                          ? "Prueba 14FLYFREE activa"
                          : SEGMENT_LABEL[r.seg]}
                      </span>
                      <span
                        className="adm-num adm-muted"
                        style={{ fontSize: 11.5, width: 40, textAlign: "right" }}
                      >
                        {pct(segCount[r.seg])}%
                      </span>
                      <span
                        className="adm-num adm-strong"
                        style={{ width: 44, textAlign: "right" }}
                      >
                        {r.seg === "pro_stripe" && !counters.stripeKnown ? "—" : segCount[r.seg]}
                      </span>
                    </Link>
                  </li>
                ),
              )}
            </ul>
          </Panel>
        </div>

        {/* ───────── Pulso de actividad ───────── */}
        <Panel
          icon="stats"
          title="Pulso de los últimos 14 días"
          subtitle="Estudiantes con actividad registrada por día y nuevas cuentas."
        >
          <div className="adm-split is-narrow-side">
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 8 }}>
                <span className="adm-num" style={{ fontSize: 26, color: "#fff", fontWeight: 600 }}>
                  {activeToday}
                </span>
                <span className="adm-muted" style={{ fontSize: 12 }}>
                  con actividad hoy · máx. {Math.max(0, ...pulse.active.map((b) => b.value))} en el
                  periodo
                </span>
              </div>
              <SparkChart
                compact
                ariaLabel={`Estudiantes con actividad por día: ${pulse.active.map((b) => `${shortDayLabel(b.day)} ${b.value}`).join(", ")}`}
                height={150}
                points={pulse.active.map((b) => ({ label: b.day, value: b.value }))}
                color="#e3c98a"
                fill="rgba(199,160,82,0.13)"
                formatLabel={shortDayLabel}
              />
              <div
                className="adm-num adm-muted"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 10.5,
                  marginTop: 6,
                }}
              >
                <span>{shortDayLabel(pulse.active[0]?.day ?? "")}</span>
                <span>Hoy</span>
              </div>
            </div>
            <KpiGrid compact>
              <KpiTile
                compact
                icon="calendar"
                tone="success"
                label="Activos (7 días)"
                value={counters.activeWeek}
                hint="Incluye hoy, hora CDMX"
              />
              <KpiTile
                compact
                icon="clock"
                tone="warning"
                label="Inactivos (7+ días)"
                value={Math.max(counters.students - counters.activeWeek, 0)}
              />
              <KpiTile
                compact
                icon="spark"
                tone="gold"
                label="Nuevos (7 días)"
                value={counters.newWeek}
                spark={pulse.signups.map((b) => b.value)}
                sparkLabel="Altas por día, últimos 14 días"
              />
            </KpiGrid>
          </div>
        </Panel>

        {/* ───────── Estudio ───────── */}
        <Section
          eyebrow="Desempeño académico"
          title="Estudio"
          description={
            real
              ? "Calculado en la base de datos."
              : "Calculado con los datos cargados en el panel, sin admins."
          }
        >
          <div className="adm-stack">
            <KpiGrid compact>
              <KpiTile
                compact
                icon="help"
                tone="info"
                label="Cuestionarios"
                value={(real ? real.quiz_count : summary.quizCount).toLocaleString("es-MX")}
                hint={real ? "Base de datos" : "Datos del panel, sin admins"}
              />
              <KpiTile
                compact
                icon="sim"
                tone="info"
                label="Simuladores"
                value={(real ? real.sim_count : summary.simCount).toLocaleString("es-MX")}
                hint={real ? "Base de datos" : "Datos del panel, sin admins"}
              />
              <KpiTile
                compact
                icon="chart"
                tone="neutral"
                label="Reactivos respondidos"
                value={(real ? real.answered : summary.answered).toLocaleString("es-MX")}
              />
              <KpiTile
                compact
                icon="target"
                tone="gold"
                label="Acierto promedio"
                value={
                  real
                    ? `${real.avg_score}%`
                    : summary.avgScore !== null
                      ? `${summary.avgScore}%`
                      : "—"
                }
                hint={
                  real
                    ? "Cuestionarios, promedio por alumno"
                    : "Cuestionarios y simuladores, todas las respuestas"
                }
              />
            </KpiGrid>
            <div className="adm-grid-2">
              <Panel
                icon="book"
                title="Materias con menor desempeño"
                subtitle="Dónde reforzar contenido primero."
              >
                {weakest.length === 0 ? (
                  <EmptyState
                    compact
                    icon="book"
                    title="Aún sin datos suficientes"
                    text="Aparecerán cuando haya cuestionarios o simuladores."
                  />
                ) : (
                  <ol
                    style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 }}
                  >
                    {weakest.map((m, i) => (
                      <li
                        key={m.name}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "22px minmax(0,1fr) minmax(110px, 44%)",
                          gap: 10,
                          alignItems: "center",
                        }}
                      >
                        <span className="adm-num adm-muted" style={{ fontSize: 11 }}>
                          0{i + 1}
                        </span>
                        <span
                          className="adm-truncate"
                          style={{ color: "var(--adm-text)", fontSize: 13 }}
                        >
                          {m.name}
                        </span>
                        <Meter
                          value={m.avg}
                          tone={scoreTone(m.avg)}
                          label={`Acierto en ${m.name}`}
                        />
                      </li>
                    ))}
                  </ol>
                )}
              </Panel>

              <Panel
                icon="headset"
                title="Soporte pendiente"
                subtitle={
                  pending.length ? `${pending.length} reporte(s) sin cerrar` : "Todo al día"
                }
                actions={
                  <Link to="/admin/soporte" className="adm-link" style={{ fontSize: 12 }}>
                    Ver soporte
                  </Link>
                }
                body="flush"
              >
                {pending.length === 0 ? (
                  <EmptyState
                    compact
                    icon="checkCircle"
                    title="No hay reportes pendientes"
                    text="Todo al día."
                  />
                ) : (
                  <div style={{ padding: "0 18px" }}>
                    <Timeline
                      items={pending.slice(0, 5).map((r) => ({
                        id: r.id,
                        tone: r.estado === "pendiente" ? "danger" : "warning",
                        title: r.userName,
                        meta: `${r.tipo} · ${timeAgo(r.fecha)}`,
                        aside: (
                          <Pill size="sm" tone={r.estado === "pendiente" ? "danger" : "warning"}>
                            {r.estado === "pendiente" ? "Pendiente" : "En proceso"}
                          </Pill>
                        ),
                      }))}
                    />
                  </div>
                )}
              </Panel>
            </div>
          </div>
        </Section>

        {/* ───────── Actividad + accesos rápidos ───────── */}
        <div className="adm-split">
          <Panel
            icon="clock"
            title="Actividad reciente"
            subtitle="Últimos eventos de estudio en la plataforma."
          >
            <Timeline
              items={activity.map((a) => {
                const vis = activityVisual(a.kind);
                const student = getUserById(a.userId);
                return {
                  id: a.id,
                  icon: vis.icon,
                  tone: vis.tone,
                  title: a.label,
                  meta: student ? (
                    <Link
                      to="/admin/perfil"
                      search={{ id: a.userId }}
                      className="adm-link"
                      style={{ fontWeight: 600, color: "var(--adm-text-3)" }}
                    >
                      {student.nombre}
                    </Link>
                  ) : (
                    "Estudiante"
                  ),
                  aside:
                    a.score !== null ? (
                      <Pill size="sm" tone={scoreTone(a.score)}>
                        <span className="adm-num">{a.score}%</span>
                      </Pill>
                    ) : undefined,
                  time: timeAgo(a.date),
                };
              })}
            />
          </Panel>
          <Panel icon="bolt" title="Accesos rápidos" subtitle="Lo que más se usa del panel.">
            <div className="adm-quicklinks" style={{ gridTemplateColumns: "1fr" }}>
              <QuickLink
                to="/admin/estudiantes"
                icon="users"
                title="Estudiantes"
                text="Buscar, filtrar y vista rápida"
              />
              <QuickLink
                to="/admin/accesos"
                icon="shield"
                title="Accesos y membresías"
                text="Vencimientos y extensiones"
                tone="success"
              />
              <QuickLink
                to="/admin/soporte"
                icon="headset"
                title="Soporte y feedback"
                text="Reportes de estudiantes"
                tone="info"
              />
              <QuickLink
                to="/admin/notificaciones"
                icon="radio"
                title="Notificaciones"
                text="Avisos a estudiantes"
                tone="violet"
              />
              <QuickLink
                to="/admin/operaciones"
                icon="chart"
                title="Panel de control"
                text="Ingresos, IA y operación"
                tone="neutral"
              />
            </div>
          </Panel>
        </div>

        {/* ───────── Salud del sistema ───────── */}
        <Section
          eyebrow="Diagnóstico"
          title="Salud de los datos"
          description="Conexiones con la base y láminas de las preguntas."
        >
          <div>
            <BackendAudit localUsers={totalUsers} localReports={pending.length} />
            <LaminasAudit />
          </div>
        </Section>
      </div>
    </AdminShell>
  );
}
