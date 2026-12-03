/** Panel Admin — Resumen general (PRD 9.2). */
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Icon, type FPIconName } from "@/components/ui/fp-icon";
import {
  AdminShell,
  Badge,
  cardHeadStyle,
  cardStyle,
  generalStateColor,
  scoreColor,
  timeAgo,
  activityVisual,
} from "@/components/admin/AdminShell";
import { BackendAudit } from "@/components/admin/BackendAudit";
import { LaminasAudit } from "@/components/admin/LaminasAudit";
import { adminResumen, type AdminResumen } from "@/lib/admin.functions";
import { MATERIAS_DEF } from "@/lib/store/materias";
import { Notice, StatCard, statGridStyle } from "@/components/admin/ui";
import { subsNotice, useAdminSubscriptions } from "@/components/admin/use-admin-subscriptions";
import { computeStudentCounters } from "@/lib/admin/student-status";
import {
  cloudEnabled,
  getReports,
  getUserById,
  getUsers,
  globalAnalytics,
  recentActivity,
  studentGeneralState,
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

const REPORT_STATE_COLOR: Record<string, string> = {
  pendiente: "#e74c3c",
  en_proceso: "#f39c12",
};

const sectionTitle: CSSProperties = {
  fontSize: ".72rem",
  fontWeight: 800,
  color: "#C7A052",
  textTransform: "uppercase",
  letterSpacing: ".7px",
  margin: "4px 0 10px",
};

function AdminResumenPage() {
  const version = useStoreVersion();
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

  return (
    <AdminShell title="Resumen general" active="resumen" maxWidth={1180}>
      {demo && (
        <Notice tone="info">
          Modo demo: las cifras salen de los datos locales de esta demostración, no de la base real.
        </Notice>
      )}
      {errReal && (
        <Notice tone="warn">
          No se pudieron leer las métricas académicas de la base ({errReal}). Las de cuestionarios y
          simuladores se calculan con los datos cargados en el panel.
        </Notice>
      )}

      <h2 style={sectionTitle}>Estudiantes</h2>
      <div style={statGridStyle}>
        <StatCard
          icon="users"
          value={counters.students}
          label="Estudiantes"
          color="#B8C5DA"
          hint={`Sin admins${counters.deactivated ? ` ni ${counters.deactivated} baja(s) pendiente(s)` : ""}`}
        />
        <StatCard
          icon="check"
          value={counters.activeToday}
          label="Activos hoy"
          color="#2ecc71"
          hint="Último acceso hoy (hora CDMX)"
        />
        <StatCard
          icon="calendar"
          value={counters.activeWeek}
          label="Activos (7 días)"
          color="#2ecc71"
          hint="Incluye hoy, hora CDMX"
        />
        <StatCard
          icon="clock"
          value={Math.max(counters.students - counters.activeWeek, 0)}
          label="Inactivos (7+ días)"
          color="#f39c12"
        />
        <StatCard icon="spark" value={counters.newWeek} label="Nuevos (7 días)" color="#E2C990" />
      </div>

      <h2 style={sectionTitle}>Planes y acceso</h2>
      {notice && !demo && <Notice tone={subs.state === "error" ? "error" : "info"}>{notice}</Notice>}
      <div style={statGridStyle}>
        <StatCard
          icon="star"
          value={counters.pro}
          label="Con acceso Pro hoy"
          color="#2ecc71"
          hint="Misma regla que la app"
        />
        <StatCard
          icon="check"
          value={counters.stripeKnown ? counters.proStripe : "—"}
          label="Pro · Stripe"
          color="#2ecc71"
          hint={counters.stripeKnown ? "Suscripción vigente" : "Sin datos de Stripe"}
        />
        <StatCard
          icon="shield"
          value={counters.proAdmin}
          label="Pro · otorgado por admin"
          color="#E2C990"
        />
        {counters.proSinVerificar > 0 && (
          <StatCard
            icon="alert"
            value={counters.proSinVerificar}
            label="Pro sin suscripción verificada"
            color="#f39c12"
            hint="El perfil dice Pro; revísalos en Estudiantes"
          />
        )}
        <StatCard
          icon="spark"
          value={counters.pruebaActiva}
          label="Prueba activa"
          color="#a98be0"
        />
        <StatCard
          icon="clock"
          value={counters.pruebaVencida}
          label="Prueba vencida"
          color="#e67e22"
          hint="Ya no tienen Pro"
        />
        <StatCard
          icon="close"
          value={counters.canceladoVencido}
          label="Cancelado / vencido"
          color="#e74c3c"
        />
        <StatCard icon="user" value={counters.basica} label="Básica" color="#93A4BF" />
        <StatCard
          icon="target"
          value={counters.couponRedemptions}
          label="Canjearon 14FLYFREE"
          color="#a98be0"
          hint="Incluye el código anterior YARIS"
        />
      </div>
      <div style={{ marginTop: -8, marginBottom: 18 }}>
        <Link
          to="/admin/estudiantes"
          style={{ fontSize: ".78rem", fontWeight: 700, color: "#E2C990", textDecoration: "none" }}
        >
          Ver y filtrar estudiantes por plan →
        </Link>
      </div>

      <h2 style={sectionTitle}>Estudio</h2>
      <div style={statGridStyle}>
        <StatCard
          icon="help"
          value={real ? real.quiz_count : summary.quizCount}
          label="Cuestionarios"
          color="#B8C5DA"
          hint={real ? "Base de datos" : "Datos del panel, sin admins"}
        />
        <StatCard
          icon="sim"
          value={real ? real.sim_count : summary.simCount}
          label="Simuladores"
          color="#B8C5DA"
          hint={real ? "Base de datos" : "Datos del panel, sin admins"}
        />
        <StatCard
          icon="chart"
          value={(real ? real.answered : summary.answered).toLocaleString("es-MX")}
          label="Reactivos respondidos"
          color="#B8C5DA"
        />
        <StatCard
          icon="target"
          value={
            real ? `${real.avg_score}%` : summary.avgScore !== null ? `${summary.avgScore}%` : "—"
          }
          label="Acierto promedio"
          color="#E2C990"
          hint={
            real
              ? "Cuestionarios, promedio por alumno"
              : "Cuestionarios y simuladores, todas las respuestas"
          }
        />
      </div>
      <BackendAudit localUsers={totalUsers} localReports={pending.length} />
      <LaminasAudit />

      {/* Alertas */}
      {alerts.length > 0 && (
        <div
          style={{
            background: "rgba(243,156,18,.06)",
            border: "2px solid rgba(243,156,18,.2)",
            borderRadius: 12,
            padding: "14px 16px",
            marginBottom: 20,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <Icon n="alert" size={18} color="#f39c12" />
            <h4 style={{ fontSize: ".88rem", fontWeight: 700, color: "#f3c26b" }}>
              Estudiantes que requieren atención ({alerts.length})
            </h4>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {alerts.slice(0, 6).map(({ u, state }) => (
              <div
                key={u.id}
                style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}
              >
                <span style={{ fontSize: ".82rem", fontWeight: 600, color: "#FFFFFF" }}>
                  {u.nombre}
                </span>
                <Badge text={state} color={generalStateColor(state)} />
                <Link
                  to="/admin/perfil"
                  search={{ id: u.id }}
                  style={{
                    marginLeft: "auto",
                    fontSize: ".76rem",
                    fontWeight: 700,
                    color: "#B8C5DA",
                    textDecoration: "none",
                  }}
                >
                  Abrir perfil →
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Two-col: materias débiles + soporte */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
          gap: 18,
          marginBottom: 20,
        }}
      >
        {/* Materias con menor desempeño */}
        <div style={cardStyle}>
          <div style={cardHeadStyle}>
            <Icon n="book" size={15} /> Materias con menor desempeño
          </div>
          {weakest.length === 0 ? (
            <p style={{ fontSize: ".82rem", color: "#93A4BF" }}>
              Aún no hay datos suficientes de cuestionarios o simuladores.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {weakest.map((m) => (
                <div key={m.name} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span
                    style={{
                      fontSize: ".78rem",
                      color: "#FFFFFF",
                      width: 170,
                      flexShrink: 0,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {m.name}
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
                        background: scoreColor(m.avg),
                        width: `${m.avg}%`,
                      }}
                    />
                  </div>
                  <span
                    style={{
                      fontSize: ".74rem",
                      fontWeight: 700,
                      width: 34,
                      textAlign: "right",
                      flexShrink: 0,
                      color: scoreColor(m.avg),
                    }}
                  >
                    {m.avg}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Soporte pendiente */}
        <div style={cardStyle}>
          <div style={cardHeadStyle}>
            <Icon n="headset" size={15} /> Soporte pendiente
          </div>
          {pending.length === 0 ? (
            <p style={{ fontSize: ".82rem", color: "#93A4BF" }}>
              No hay reportes pendientes. Todo al día.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {pending.slice(0, 5).map((r, i) => (
                <div
                  key={r.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "8px 0",
                    borderBottom:
                      i < Math.min(pending.length, 5) - 1
                        ? "1px solid rgba(61,93,145,.05)"
                        : undefined,
                  }}
                >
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
                      {r.userName}
                    </div>
                    <div style={{ fontSize: ".7rem", color: "#93A4BF" }}>
                      {r.tipo} · {timeAgo(r.fecha)}
                    </div>
                  </div>
                  <Badge
                    text={r.estado === "pendiente" ? "Pendiente" : "En proceso"}
                    color={REPORT_STATE_COLOR[r.estado] ?? "#C7A052"}
                  />
                </div>
              ))}
            </div>
          )}
          <div style={{ marginTop: 10 }}>
            <Link
              to="/admin/soporte"
              style={{
                fontSize: ".78rem",
                fontWeight: 700,
                color: "#B8C5DA",
                textDecoration: "none",
              }}
            >
              Ver soporte y feedback →
            </Link>
          </div>
        </div>
      </div>

      {/* Actividad reciente global */}
      <div style={cardStyle}>
        <div style={cardHeadStyle}>
          <Icon n="clock" size={15} /> Actividad reciente
        </div>
        {activity.length === 0 ? (
          <p style={{ fontSize: ".82rem", color: "#93A4BF" }}>Sin actividad registrada todavía.</p>
        ) : (
          activity.map((a, i) => {
            const vis = activityVisual(a.kind);
            const student = getUserById(a.userId);
            return (
              <div
                key={a.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "9px 0",
                  borderBottom:
                    i < activity.length - 1 ? "1px solid rgba(61,93,145,.05)" : undefined,
                }}
              >
                <div
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 8,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    background: vis.bg,
                  }}
                >
                  <Icon n={vis.icon} size={16} color="#FFFFFF" />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: ".82rem",
                      fontWeight: 600,
                      color: "#FFFFFF",
                      marginBottom: 1,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {a.label}
                  </div>
                  <div style={{ fontSize: ".72rem", color: "#93A4BF" }}>
                    {student?.nombre ?? "Estudiante"}
                  </div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div
                    style={{
                      fontFamily: "'Bricolage Grotesque', sans-serif",
                      fontSize: ".95rem",
                      fontWeight: 900,
                      color: scoreColor(a.score),
                    }}
                  >
                    {a.score !== null ? `${a.score}%` : "—"}
                  </div>
                  <div style={{ fontSize: ".68rem", color: "#93A4BF" }}>{timeAgo(a.date)}</div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </AdminShell>
  );
}
