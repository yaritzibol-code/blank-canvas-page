/** Drill-down por día: subs activas, eventos de estudio, fallos de webhook, drift. */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { AdminShell } from "@/components/admin/AdminShell";
import {
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  KpiGrid,
  KpiTile,
  Notice,
  Panel,
  Pill,
  Timeline,
  type Column,
} from "@/components/admin/ui";
import { adminDayDrilldown, type DayDrilldown } from "@/lib/admin.functions";
import { getAdminEnv } from "@/lib/admin-env";
import { mxDayKey } from "@/lib/admin/student-status";
import { shortDate } from "@/lib/admin/admin-presentation";
import {
  collectionLabel,
  driftKind,
  isDayKey,
  shiftDayKey,
  shortDateTime,
  stripeTypeLabel,
  subStatus,
} from "@/lib/admin/ops-presentation";
import { cloudEnabled } from "@/lib/store";

export const Route = createFileRoute("/admin/operaciones/dia/$day")({
  component: DrilldownPage,
  head: () => ({
    meta: [
      { title: "Detalle del día · Panel Admin FlightPath" },
      {
        name: "description",
        content:
          "Suscripciones activas, eventos de estudio y errores de sincronización de un día específico.",
      },
    ],
  }),
});

type SubRow = DayDrilldown["active_subscriptions"][number];
type DriftRow = DayDrilldown["drift_users"][number];
interface StudyRow {
  user_id: string;
  email: string | null;
  items: { collection: string; count: number }[];
  total: number;
}

const userCell = (userId: string, email: string | null) => (
  <Link
    to="/admin/perfil"
    search={{ id: userId }}
    className="adm-link"
    style={{ fontWeight: 600, minWidth: 0 }}
  >
    <span className="adm-truncate" style={{ maxWidth: 240 }}>
      {email ?? <span className="adm-num">{userId.slice(0, 8)}…</span>}
    </span>
  </Link>
);

function DrilldownPage() {
  const { day } = Route.useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<DayDrilldown | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const env = getAdminEnv();
  const valid = isDayKey(day);
  const demo = !cloudEnabled();
  const today = mxDayKey(Date.now()) ?? new Date().toISOString().slice(0, 10);

  useEffect(() => {
    if (!valid || !cloudEnabled()) {
      setLoading(false);
      return;
    }
    let cancel = false;
    (async () => {
      setLoading(true);
      setErr(null);
      setData(null);
      try {
        const res = await adminDayDrilldown({ data: { day, environment: env } });
        if (cancel) return;
        if ("error" in res) setErr(res.error);
        else setData(res);
      } catch (e) {
        if (!cancel) setErr(e instanceof Error ? e.message : "No se pudo cargar el día.");
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [day, env, valid, reload]);

  const prettyDay = valid
    ? new Date(`${day}T12:00:00`).toLocaleDateString("es-MX", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : day;

  // Un estudiante por fila con sus colecciones (presentación de las mismas filas).
  const study = useMemo<StudyRow[]>(() => {
    if (!data) return [];
    const m = new Map<string, StudyRow>();
    for (const e of data.study_events) {
      const cur = m.get(e.user_id) ?? { user_id: e.user_id, email: e.email, items: [], total: 0 };
      cur.items.push({ collection: e.collection, count: e.count });
      cur.total += e.count;
      m.set(e.user_id, cur);
    }
    return Array.from(m.values()).sort((a, b) => b.total - a.total);
  }, [data]);
  const subUsers = data ? new Set(data.active_subscriptions.map((s) => s.user_id)).size : 0;

  const go = (d: string) =>
    void navigate({ to: "/admin/operaciones/dia/$day", params: { day: d } });
  const waiting = loading && !data;

  const subColumns: Column<SubRow>[] = [
    { key: "user", header: "Usuario", cell: (s) => userCell(s.user_id, s.email) },
    {
      key: "status",
      header: "Estado",
      cell: (s) => {
        const t = subStatus(s.status);
        return (
          <Pill size="sm" tone={t.tone}>
            {t.label}
          </Pill>
        );
      },
    },
    {
      key: "end",
      header: "Fin de período",
      numeric: true,
      cell: (s) => (
        <span title={s.current_period_end ?? ""}>{shortDate(s.current_period_end)}</span>
      ),
    },
    { key: "created", header: "Alta", numeric: true, cell: (s) => shortDate(s.created_at) },
  ];

  const studyColumns: Column<StudyRow>[] = [
    { key: "user", header: "Estudiante", cell: (r) => userCell(r.user_id, r.email) },
    {
      key: "items",
      header: "Qué actualizó",
      wrap: true,
      cell: (r) => (
        <span style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          {r.items.map((i) => (
            <Pill key={i.collection} size="sm" tone="neutral">
              {collectionLabel(i.collection)}
              {i.count > 1 ? <span className="adm-num"> ×{i.count}</span> : null}
            </Pill>
          ))}
        </span>
      ),
    },
  ];

  const driftColumns: Column<DriftRow>[] = [
    { key: "user", header: "Usuario", cell: (d) => userCell(d.user_id, d.email) },
    {
      key: "kind",
      header: "Tipo",
      cell: (d) => {
        const k = driftKind(d.kind);
        return (
          <Pill size="sm" tone={k.tone} title={k.hint}>
            {k.label}
          </Pill>
        );
      },
    },
    {
      key: "profile",
      header: "Perfil",
      cell: (d) => <span className="adm-num">{d.profile_plan ?? "?"}</span>,
    },
    { key: "sub", header: "Stripe", cell: (d) => subStatus(d.sub_status).label },
  ];

  const cardUser = (userId: string, email: string | null, extra: ReactNode) => (
    <>
      <div className="adm-card-row-head">
        <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{userCell(userId, email)}</span>
      </div>
      <div className="adm-card-row-meta" style={{ alignItems: "center" }}>
        {extra}
      </div>
    </>
  );

  return (
    <AdminShell
      title="Detalle del día"
      active="operaciones"
      maxWidth={1240}
      eyebrow={`Operaciones · ${env === "live" ? "Real" : "Pruebas"}`}
      backTo={{ label: "Panel de control", to: "/admin/operaciones" }}
      description={
        <>
          <span style={{ color: "var(--adm-text)", fontWeight: 600 }}>
            {prettyDay.charAt(0).toUpperCase() + prettyDay.slice(1)}
          </span>
          . Suscripciones activas, estudio y errores de sincronización de ese día.
        </>
      }
      actions={
        valid ? (
          <>
            <Button icon="chevL" onClick={() => go(shiftDayKey(day, -1))}>
              Día anterior
            </Button>
            <Button
              iconRight="chevR"
              onClick={() => go(shiftDayKey(day, 1))}
              disabled={day >= today}
            >
              Siguiente
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="adm-stack-lg">
        {!valid && (
          <ErrorState
            title="Fecha no válida"
            detail={
              <>
                “{day}” no es un día con formato AAAA-MM-DD.{" "}
                <Link to="/admin/operaciones" className="adm-link">
                  Volver al panel
                </Link>
              </>
            }
          />
        )}
        {valid && demo && (
          <Notice tone="info" title="Modo demo">
            El detalle por día se arma con la base real y Stripe. Aquí verás la estructura sin
            datos.
          </Notice>
        )}
        {err && <ErrorState detail={err} onRetry={() => setReload((n) => n + 1)} />}

        {valid && (
          <>
            <KpiGrid>
              <KpiTile
                icon="star"
                tone="success"
                label="Suscripciones activas"
                value={data ? data.totals.subs.toLocaleString("es-MX") : "—"}
                hint={data ? `${subUsers} persona(s) distintas` : "Activas o en prueba ese día"}
              />
              <KpiTile
                icon="book"
                tone="gold"
                label="Estudiantes con estudio"
                value={data ? study.length.toLocaleString("es-MX") : "—"}
                hint={
                  data
                    ? `${data.totals.events} registro(s) de progreso actualizados`
                    : "Cuestionarios, simuladores, clases…"
                }
              />
              <KpiTile
                icon="alert"
                tone={data && data.totals.failures > 0 ? "danger" : "neutral"}
                label="Fallos de webhook"
                value={data ? data.totals.failures.toLocaleString("es-MX") : "—"}
                hint="Eventos de Stripe que no se procesaron"
              />
              <KpiTile
                icon="scale"
                tone={data && data.totals.drift > 0 ? "warning" : "neutral"}
                label="Discrepancias"
                value={data ? data.totals.drift.toLocaleString("es-MX") : "—"}
                hint="Estado de hoy, no de ese día"
              />
            </KpiGrid>

            <Notice tone="info">
              Los días se cortan en horario UTC. Las suscripciones se filtran por su estado actual:
              una que hoy está cancelada no aparece aunque ese día estuviera activa.
            </Notice>

            <div className="adm-grid-2">
              <Panel
                icon="star"
                title="Suscripciones activas ese día"
                subtitle="Activas o en prueba, con período vigente."
              >
                <DataTable
                  caption="Suscripciones activas ese día"
                  columns={subColumns}
                  rows={data?.active_subscriptions ?? []}
                  rowKey={(s) => `${s.user_id}_${s.created_at}`}
                  loading={waiting && !demo}
                  minWidth={420}
                  dense
                  maxHeight="55vh"
                  empty={{
                    icon: "star",
                    title: demo ? "Disponible con la base real" : "Sin suscripciones activas",
                  }}
                  renderCard={(s) => {
                    const t = subStatus(s.status);
                    return cardUser(
                      s.user_id,
                      s.email,
                      <>
                        <Pill size="sm" tone={t.tone}>
                          {t.label}
                        </Pill>
                        <span>Fin: {shortDate(s.current_period_end)}</span>
                      </>,
                    );
                  }}
                />
              </Panel>

              <Panel
                icon="book"
                title="Estudio"
                subtitle="Qué progreso guardó cada estudiante ese día."
              >
                <DataTable
                  caption="Estudio del día por estudiante"
                  columns={studyColumns}
                  rows={study}
                  rowKey={(r) => r.user_id}
                  loading={waiting && !demo}
                  minWidth={380}
                  dense
                  maxHeight="55vh"
                  empty={{
                    icon: "book",
                    title: demo ? "Disponible con la base real" : "Sin estudio registrado ese día",
                  }}
                  renderCard={(r) =>
                    cardUser(
                      r.user_id,
                      r.email,
                      r.items.map((i) => (
                        <Pill key={i.collection} size="sm" tone="neutral">
                          {collectionLabel(i.collection)}
                        </Pill>
                      )),
                    )
                  }
                />
              </Panel>

              <Panel
                icon="alert"
                iconTone={data && data.stripe_failures.length > 0 ? "danger" : undefined}
                title="Errores de sincronización (Stripe)"
                subtitle="Webhooks fallidos recibidos ese día."
                actions={
                  <Link
                    to="/admin/operaciones/stripe"
                    search={{ status: "failed" }}
                    className="adm-link"
                    style={{ fontSize: 12 }}
                  >
                    Ver fallidos
                  </Link>
                }
              >
                <Timeline
                  empty={
                    <EmptyState
                      compact
                      icon="checkCircle"
                      title={
                        demo
                          ? "Disponible con la base real"
                          : waiting
                            ? "Cargando…"
                            : "Sin fallos de webhook"
                      }
                    />
                  }
                  items={(data?.stripe_failures ?? []).map((f) => ({
                    id: f.id,
                    tone: "danger",
                    icon: "alert",
                    title: stripeTypeLabel(f.type),
                    meta: <span className="adm-num">{f.type}</span>,
                    body: f.error_message ? (
                      <span style={{ color: "var(--adm-danger)", overflowWrap: "anywhere" }}>
                        {f.error_message}
                      </span>
                    ) : undefined,
                    time: shortDateTime(f.received_at),
                  }))}
                />
              </Panel>

              <Panel
                icon="scale"
                title="Discrepancias plan ↔ suscripción"
                subtitle="Estado actual (no histórico)."
              >
                <DataTable
                  caption="Discrepancias plan y suscripción"
                  columns={driftColumns}
                  rows={data?.drift_users ?? []}
                  rowKey={(d) => d.user_id}
                  loading={waiting && !demo}
                  minWidth={440}
                  dense
                  maxHeight="55vh"
                  empty={{
                    icon: "checkCircle",
                    title: demo ? "Disponible con la base real" : "Sin desincronizaciones",
                  }}
                  renderCard={(d) => {
                    const k = driftKind(d.kind);
                    return cardUser(
                      d.user_id,
                      d.email,
                      <>
                        <Pill size="sm" tone={k.tone}>
                          {k.label}
                        </Pill>
                        <span>Stripe: {subStatus(d.sub_status).label}</span>
                      </>,
                    );
                  }}
                />
              </Panel>
            </div>

            <p
              className="adm-muted"
              style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}
            >
              <Icon n="info" size={13} /> Abre otro día desde las gráficas del panel de control o
              con los botones de arriba.
            </p>
          </>
        )}
      </div>
    </AdminShell>
  );
}
