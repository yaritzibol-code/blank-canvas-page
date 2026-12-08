/**
 * Panel Admin — Hoy: qué necesita atención, 4 números clave y el pulso.
 *
 * Responde "¿qué hago primero?" en una pantalla. Cada fila de atención lleva
 * a la lista ya filtrada donde se resuelve. Reglas y fuentes: use-admin-today.
 * Lo que antes vivía aquí y no es de la mañana se movió a su módulo
 * (Estudio → Analítica, Salud de los datos → Ajustes); ver PARIDAD.md.
 */
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AdminShell,
  activityVisual,
  generalStateColor,
  timeAgo,
} from "@/components/admin/AdminShell";
import { SparkChart } from "@/components/admin/SparkChart";
import { ACTIVE_DEFINITIONS } from "@/components/admin/admin-modules";
import {
  useAdminToday,
  type AttentionRow,
  type AttentionSeverity,
} from "@/components/admin/use-admin-today";
import { subsNotice } from "@/components/admin/use-admin-subscriptions";
import {
  Avatar,
  buttonClass,
  cx,
  Dot,
  HelpTip,
  KpiGrid,
  KpiTile,
  Notice,
  PageHeader,
  Panel,
  Pill,
  StackBar,
  Timeline,
} from "@/components/admin/ui";
import { SEGMENT_LABEL, type StudentSegment } from "@/lib/admin/student-status";
import {
  greetingFor,
  scoreTone,
  shortDayLabel,
  todayEyebrow,
  type AdminTone,
} from "@/lib/admin/admin-presentation";
import { fmtMoney } from "@/lib/admin/ops-presentation";
import { estimateAiCost, USD_MXN } from "@/lib/ai-cost";
import { observarPresencia, presenciaActual, presenciaConectada } from "@/lib/presence";
import {
  getUserById,
  getUsers,
  recentActivity,
  studentGeneralState,
  useSessionUser,
  useStore,
} from "@/lib/store";

export const Route = createFileRoute("/admin/")({
  component: AdminHoyPage,
  head: () => ({
    meta: [
      { title: "Hoy | Panel administrativo FlightPath" },
      { name: "description", content: "Lo que requiere atención hoy en FlightPath." },
      { property: "og:title", content: "Panel administrativo | FlightPath" },
      { property: "og:description", content: "Lo que requiere atención hoy en FlightPath." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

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

const SEVERITY_LABEL: Record<AttentionSeverity, string> = {
  danger: "Urgente",
  warning: "Pronto",
  info: "Seguimiento",
};

/** Estudiantes conectados ahora (canal de presencia en vivo). */
function useLiveStudents(): { connected: boolean; count: number } {
  const [state, setState] = useState({ connected: false, count: 0 });
  useEffect(() => {
    const refresh = () =>
      setState({
        connected: presenciaConectada(),
        count: presenciaActual().filter((p) => p.role !== "admin" && !p.inactivo).length,
      });
    const off = observarPresencia(refresh);
    refresh();
    const id = window.setInterval(refresh, 15_000);
    return () => {
      off();
      window.clearInterval(id);
    };
  }, []);
  return state;
}

function AttentionItem({ row }: { row: AttentionRow }) {
  return (
    <li className={cx("adm-todo-row", `adm-tone-${row.severity}`)}>
      <span className="adm-todo-dot" aria-hidden="true" />
      <span className="adm-sr-only">{SEVERITY_LABEL[row.severity]}: </span>
      <span className="adm-todo-main">
        <strong>{row.label}</strong>
        {row.detail && <small>{row.detail}</small>}
      </span>
      <span className="adm-todo-count adm-num">{row.count.toLocaleString("es-MX")}</span>
      <Link
        to={row.to as "/admin"}
        search={row.search as never}
        className={buttonClass("secondary", "sm")}
        aria-label={`${row.action}: ${row.label}`}
      >
        {row.action}
      </Link>
    </li>
  );
}

function StatusRow({
  label,
  tone,
  value,
  to,
}: {
  label: string;
  tone: AdminTone;
  value: string;
  to?: string;
}) {
  const body = (
    <>
      <Dot tone={tone} />
      <span className="adm-status-label">{label}</span>
      <span className="adm-status-value">{value}</span>
    </>
  );
  return (
    <li>
      {to ? (
        <Link to={to as "/admin"} className="adm-status-row is-link">
          {body}
        </Link>
      ) : (
        <span className="adm-status-row">{body}</span>
      )}
    </li>
  );
}

function AdminHoyPage() {
  const me = useSessionUser();
  const { rows, counters, subs, server, pulse } = useAdminToday();
  const live = useLiveStudents();
  const activity = useStore(() => recentActivity(undefined, 8));
  const followUp = useStore(() =>
    getUsers()
      .filter((u) => u.role === "student" && !u.deactivatedAt)
      .map((u) => ({ u, state: studentGeneralState(u) }))
      .filter((x) => x.state === "En riesgo de abandono" || x.state === "Cerca del CIAAC"),
  );

  const firstName = me?.nombre?.trim().split(" ")[0] ?? "";
  const demo = server.state === "demo";
  const notice = subs.state === "demo" ? null : subsNotice(subs);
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

  const s = server.data;
  const serverHint =
    server.state === "demo"
      ? "Disponible con la base real"
      : server.state === "loading"
        ? "Cargando…"
        : server.state === "error"
          ? "Sin datos por ahora"
          : null;
  const ai = useMemo(() => {
    if (!s?.ai7d) return null;
    const est = estimateAiCost(s.ai7d.tokensInEst, s.ai7d.tokensOutEst);
    return { mxn: s.ai7d.costUsd * USD_MXN + est.mxn, calls: s.ai7d.calls };
  }, [s]);

  const urgent = rows.filter((r) => r.severity !== "info").length;
  const peak = Math.max(0, ...pulse.active.map((b) => b.value));
  const activeToday = pulse.active[pulse.active.length - 1]?.value ?? 0;
  const signups14 = pulse.signups.reduce((n, b) => n + b.value, 0);

  const health = s?.health ?? null;
  const healthRow: { tone: AdminTone; value: string } = demo
    ? { tone: "neutral", value: "Disponible con la base real" }
    : !health
      ? { tone: "neutral", value: serverHint ?? "Sin datos" }
      : health.total === 0
        ? { tone: "neutral", value: "Sin revisiones registradas" }
        : health.failing.length > 0
          ? {
              tone: "danger",
              value: `${health.failing.length} de ${health.total} en rojo`,
            }
          : {
              tone: "success",
              value: `${health.total} en verde${health.lastAt ? ` · ${timeAgo(health.lastAt).toLowerCase()}` : ""}`,
            };
  const stripeRow: { tone: AdminTone; value: string } =
    subs.state === "ok"
      ? { tone: "success", value: "Suscripciones al día" }
      : subs.state === "demo"
        ? { tone: "neutral", value: "Sin Stripe en la demo" }
        : subs.state === "loading"
          ? { tone: "neutral", value: "Consultando…" }
          : { tone: "danger", value: "No se pudo leer" };

  return (
    <AdminShell title="Hoy" active="resumen" maxWidth={1320} hideHeader>
      <PageHeader
        eyebrow={`${todayEyebrow()} · Hora CDMX`}
        title="Hoy"
        help={
          <>
            Lo que pasa hoy en FlightPath: quién estudia, quién tiene Pro y qué necesita tu
            atención. Cada fila de "Requiere tu atención" te lleva a la lista ya filtrada donde se
            resuelve; las filas sin nada pendiente no se muestran.
          </>
        }
        description={`${greetingFor()}${firstName ? `, ${firstName}` : ""}.`}
        actions={
          <Link to="/admin/estudiantes" className={buttonClass("secondary")}>
            Ver estudiantes
          </Link>
        }
      />

      <div className="adm-stack-lg">
        {notice && <Notice tone={subs.state === "error" ? "error" : "info"}>{notice}</Notice>}

        {/* ───────── 4 números clave ───────── */}
        <KpiGrid>
          <KpiTile
            icon="bolt"
            tone="success"
            label={
              <span className="adm-kpi-label-help">
                Activos hoy
                <HelpTip size="sm" label="Qué cuenta como activo hoy">
                  <strong>Activos hoy:</strong> {ACTIVE_DEFINITIONS.hoy}
                  <br />
                  <strong>En vivo:</strong> {ACTIVE_DEFINITIONS.enVivo}
                  <br />
                  <strong>Pulso:</strong> {ACTIVE_DEFINITIONS.estudio}
                </HelpTip>
              </span>
            }
            value={counters.activeToday.toLocaleString("es-MX")}
            unit={`de ${counters.students.toLocaleString("es-MX")}`}
            hint={
              live.connected ? (
                <Link to="/admin/estudiantes/en-vivo" className="adm-link">
                  {live.count} en vivo ahora
                </Link>
              ) : (
                `${counters.activeWeek} en 7 días · ${counters.newWeek} nuevos`
              )
            }
          />
          <KpiTile
            icon="star"
            tone="gold"
            label="Con Pro hoy"
            value={counters.pro.toLocaleString("es-MX")}
            unit={`${pct(counters.pro)}%`}
            hint={`Stripe ${counters.stripeKnown ? counters.proStripe : "—"} · Admin ${counters.proAdmin}${counters.proSinVerificar ? ` · Sin verificar ${counters.proSinVerificar}` : ""}`}
            to="/admin/estudiantes"
            search={{ seg: "pro" }}
          />
          <KpiTile
            icon="chart"
            tone="info"
            label="MRR estimado"
            value={s?.mrr !== null && s?.mrr !== undefined ? fmtMoney(s.mrr, "") : "—"}
            unit={s?.mrr !== null && s?.mrr !== undefined ? "MXN" : undefined}
            hint={serverHint ?? "Precio de lista · ver Ingresos"}
            to="/admin/ingresos"
          />
          <KpiTile
            icon="brain"
            tone="violet"
            label="Costo IA 7 días"
            value={ai ? fmtMoney(ai.mxn, "") : "—"}
            unit={ai ? "MXN" : undefined}
            estimate={!!ai}
            hint={ai ? `${ai.calls.toLocaleString("es-MX")} llamadas` : (serverHint ?? "Sin datos")}
            to="/admin/yaris/consumo"
          />
        </KpiGrid>

        {/* ───────── Atención + pulso ───────── */}
        <div className="adm-hoy-grid">
          <div className="adm-stack">
            <Panel
              tone={rows.some((r) => r.severity === "danger") ? "warning" : "default"}
              icon="alert"
              iconTone={urgent > 0 ? "warning" : "success"}
              title="Requiere tu atención"
              actions={
                rows.length > 0 ? (
                  <Pill size="sm" tone={urgent > 0 ? "warning" : "neutral"}>
                    {rows.length} {rows.length === 1 ? "tema" : "temas"}
                  </Pill>
                ) : undefined
              }
              body="flush"
            >
              {rows.length === 0 ? (
                <p className="adm-todo-empty">
                  <Dot tone="success" /> Todo en orden: sin vencimientos, pagos fallidos ni reportes
                  abiertos.
                </p>
              ) : (
                <ul className="adm-todo">
                  {rows.map((r) => (
                    <AttentionItem key={r.id} row={r} />
                  ))}
                </ul>
              )}
              {(subs.state === "error" || subs.state === "loading" || demo) && (
                <p className="adm-todo-note">
                  {demo
                    ? "En la demo no se revisan pagos, disputas ni la salud del sistema."
                    : "Pagos fallidos: sin datos de Stripe por ahora."}
                </p>
              )}
            </Panel>
            <Panel icon="clock" title="Última actividad">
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
                        to="/admin/estudiantes/perfil"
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
          </div>

          <div className="adm-stack">
            <Panel icon="stats" title="Pulso 14 días">
              <div className="adm-pulse-head">
                <span className="adm-num adm-pulse-big">{activeToday}</span>
                <span className="adm-muted">
                  estudiaron hoy (registros de estudio) · máx. {peak} · {signups14}{" "}
                  {signups14 === 1 ? "cuenta nueva" : "cuentas nuevas"} en 14 días
                </span>
                <HelpTip size="sm" label="Qué mide el pulso">
                  {ACTIVE_DEFINITIONS.estudio} No es lo mismo que “Activos hoy”, que cuenta
                  cualquier acceso. Las cuentas nuevas son registros de estudiante.
                </HelpTip>
              </div>
              <SparkChart
                compact
                ariaLabel={`Estudiantes con estudio por día: ${pulse.active.map((b) => `${shortDayLabel(b.day)} ${b.value}`).join(", ")}`}
                height={92}
                points={pulse.active.map((b) => ({ label: b.day, value: b.value }))}
                color="#e3c98a"
                fill="rgba(199,160,82,0.13)"
                formatLabel={shortDayLabel}
              />
              <div className="adm-pulse-axis adm-num adm-muted">
                <span>{shortDayLabel(pulse.active[0]?.day ?? "")}</span>
                <span>Hoy</span>
              </div>
              <dl className="adm-pulse-figs">
                <div>
                  <dt>Activos 7 días</dt>
                  <dd className="adm-num">{counters.activeWeek}</dd>
                </div>
                <div>
                  <dt>Inactivos 7+ días</dt>
                  <dd className="adm-num">
                    {Math.max(counters.students - counters.activeWeek, 0)}
                  </dd>
                </div>
                <div>
                  <dt>Nuevos 7 días</dt>
                  <dd className="adm-num">{counters.newWeek}</dd>
                </div>
              </dl>
            </Panel>

            <Panel icon="gauge" title="Sistema" body="flush">
              <ul className="adm-status-list">
                <StatusRow
                  label="Revisiones automáticas"
                  tone={healthRow.tone}
                  value={healthRow.value}
                  to={demo ? undefined : "/admin/ajustes/sistema"}
                />
                <StatusRow
                  label="Stripe"
                  tone={stripeRow.tone}
                  value={stripeRow.value}
                  to={demo ? undefined : "/admin/ingresos/stripe"}
                />
                <StatusRow
                  label="En vivo ahora"
                  tone={live.connected && live.count > 0 ? "success" : "neutral"}
                  value={
                    live.connected
                      ? `${live.count} ${live.count === 1 ? "estudiante" : "estudiantes"}`
                      : "Canal sin conexión"
                  }
                  to="/admin/estudiantes/en-vivo"
                />
              </ul>
            </Panel>
          </div>
        </div>

        {/* ───────── Seguimiento ───────── */}
        <div className="adm-grid-2">
          <Panel
            icon="shield"
            title="Planes y acceso"
            actions={
              <HelpTip size="sm" label="Cómo se cuentan los planes">
                {counters.stripeKnown
                  ? "Cada estudiante cae en un solo segmento, con la misma regla que la app."
                  : "Sin Stripe: los Pro se muestran según el perfil, sin verificar."}
              </HelpTip>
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
            <ul className="adm-plan-list">
              {PLAN_ROWS.filter((r) => segCount[r.seg] > 0 || r.seg !== "pro_sin_verificar").map(
                (r) => (
                  <li key={r.seg}>
                    <Link
                      to="/admin/estudiantes"
                      search={{ seg: r.seg }}
                      className="adm-row adm-plan-row"
                    >
                      <Dot tone={r.tone} />
                      <span className="adm-plan-name">
                        {r.seg === "prueba_activa"
                          ? "Prueba 14FLYFREE activa"
                          : SEGMENT_LABEL[r.seg]}
                      </span>
                      <span className="adm-num adm-muted adm-plan-pct">
                        {pct(segCount[r.seg])}%
                      </span>
                      <span className="adm-num adm-strong adm-plan-n">
                        {r.seg === "pro_stripe" && !counters.stripeKnown ? "—" : segCount[r.seg]}
                      </span>
                    </Link>
                  </li>
                ),
              )}
              <li>
                <Link
                  to="/admin/estudiantes"
                  search={{ seg: "prueba_activa" }}
                  className="adm-row adm-plan-row is-total"
                >
                  <Dot tone="violet" />
                  <span className="adm-plan-name">Canjearon 14FLYFREE (incluye YARIS)</span>
                  <span className="adm-plan-pct" />
                  <span className="adm-num adm-strong adm-plan-n">
                    {counters.couponRedemptions}
                  </span>
                </Link>
              </li>
            </ul>
          </Panel>

          <Panel
            icon="users"
            title="Estudiantes a seguir"
            actions={
              followUp.length > 0 ? (
                <Pill size="sm" tone="neutral">
                  {followUp.length}
                </Pill>
              ) : undefined
            }
          >
            {followUp.length === 0 ? (
              <p className="adm-muted" style={{ fontSize: 13 }}>
                Nadie en riesgo de abandono ni con el examen CIAAC en 30 días.
              </p>
            ) : (
              <ul className="adm-follow-list">
                {followUp.slice(0, 8).map(({ u, state }) => (
                  <li key={u.id}>
                    <Avatar name={u.nombre} size={26} />
                    <span className="adm-strong adm-truncate adm-follow-name">{u.nombre}</span>
                    <Pill size="sm" color={generalStateColor(state)}>
                      {state}
                    </Pill>
                    <Link
                      to="/admin/estudiantes/perfil"
                      search={{ id: u.id }}
                      className="adm-link adm-follow-go"
                      aria-label={`Abrir perfil de ${u.nombre}`}
                    >
                      Perfil
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </AdminShell>
  );
}
