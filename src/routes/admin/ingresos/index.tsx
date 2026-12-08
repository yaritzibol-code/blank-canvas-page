/** Ingresos › Resumen (ex Panel de control): negocio y salud de cobros en Stripe. */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { AdminShell } from "@/components/admin/AdminShell";
import {
  Button,
  EmptyState,
  ErrorState,
  KpiGrid,
  KpiTile,
  Notice,
  Panel,
  Pill,
  Section,
  buttonClass,
} from "@/components/admin/ui";
import { DayBars } from "@/components/admin/ui-extra-ops";
import {
  adminOverview,
  adminMrrDaily,
  adminTotalGanado,
  type AdminOverview,
  type MrrDailyPoint,
  type TotalGanado,
} from "@/lib/admin.functions";
import { getAdminEnv } from "@/lib/admin-env";
import { driftKind, fmtMoney, subStatus } from "@/lib/admin/ops-presentation";
import { cloudEnabled } from "@/lib/store";

export const Route = createFileRoute("/admin/ingresos/")({
  component: OperacionesPage,
  head: () => ({
    meta: [{ title: "Ingresos | Panel admin FlightPath" }],
  }),
});

function OperacionesPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [mrrSeries, setMrrSeries] = useState<MrrDailyPoint[]>([]);
  const [ganado, setGanado] = useState<TotalGanado | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const navigate = useNavigate();
  const demo = !cloudEnabled();
  // El panel debe mostrar dinero real por defecto. El ambiente de datos se
  // elige en un solo lugar, Ajustes › Sistema (se guarda en este navegador);
  // aquí solo se lee y se enlaza (no se deriva del token del preview, que
  // siempre es de prueba).
  const [env] = useState<"live" | "sandbox">(() => getAdminEnv());

  const goDay = (day: string) => navigate({ to: "/admin/ingresos/dia/$day", params: { day } });

  useEffect(() => {
    // Sin nube (demo) no hay base ni Stripe que consultar.
    if (!cloudEnabled()) {
      setLoading(false);
      return;
    }
    let cancel = false;
    (async () => {
      setLoading(true);
      setErr(null);
      try {
        const [ov, mrr, tot] = await Promise.all([
          adminOverview({ data: { environment: env } }),
          adminMrrDaily({ data: { environment: env, days: 30 } }),
          adminTotalGanado({ data: { environment: env } }),
        ]);
        if (cancel) return;
        if ("error" in ov) setErr(ov.error);
        else setData(ov);
        if (!("error" in mrr)) setMrrSeries(mrr);
        setGanado("error" in tot ? null : tot);
      } catch (e) {
        if (!cancel) setErr(e instanceof Error ? e.message : "No se pudieron cargar las métricas.");
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [env, reload]);

  const series = useMemo(
    () => ({
      mrr: mrrSeries.map((r) => ({ day: r.day, value: r.mrr })),
      subs: mrrSeries.map((r) => ({ day: r.day, value: r.active_count })),
    }),
    [mrrSeries],
  );

  const waiting = loading && !data;
  const dash = (cond: boolean, value: () => string) => (cond ? value() : "—");
  const envLabel = env === "live" ? "Real" : "Pruebas";

  return (
    <AdminShell
      title="Ingresos"
      active="operaciones"
      maxWidth={1240}
      description="Ingresos y suscripciones, y la salud de los cobros en Stripe. Toca un día en cualquier gráfica para ver su detalle. El ambiente de Stripe (real o pruebas) se cambia en Ajustes › Sistema. El consumo de IA está en Yaris e IA › Consumo y límites; las revisiones automáticas y la plataforma, en Ajustes › Sistema."
      actions={
        <>
          <Link
            to="/admin/ajustes/sistema"
            hash="ambiente"
            className={buttonClass("ghost")}
            title="El ambiente de cobros se cambia en Ajustes › Sistema"
          >
            <Icon n="cloud" size={15} /> Stripe:{" "}
            {env === "live" ? "Real (live)" : "Pruebas (sandbox)"}
            <span className="adm-muted" style={{ fontWeight: 600 }}>
              · Cambiar
            </span>
          </Link>
          <Button
            icon="refresh"
            loading={loading && !demo}
            disabled={demo}
            onClick={() => setReload((n) => n + 1)}
          >
            Actualizar
          </Button>
        </>
      }
    >
      <div className="adm-stack-lg">
        {env === "sandbox" && !demo && (
          <Notice tone="warn" title="Estás viendo el ambiente de pruebas">
            Las cifras de cobros vienen de Stripe sandbox, no de dinero real.{" "}
            <Link to="/admin/ajustes/sistema" hash="ambiente" className="adm-link">
              Cambiar en Ajustes › Sistema
            </Link>
          </Notice>
        )}
        {err && <ErrorState detail={err} onRetry={() => setReload((n) => n + 1)} />}

        {/* ───────── Negocio ───────── */}
        <Section
          eyebrow={`Negocio · ${envLabel}`}
          title="Ingresos y suscripciones"
          description="El MRR es una estimación a precio de lista; lo cobrado sale de Stripe."
        >
          <div className="adm-stack">
            <KpiGrid>
              <KpiTile
                icon="chart"
                tone="gold"
                label="MRR estimado"
                estimate
                value={dash(!!data, () => fmtMoney(data!.mrr))}
                hint="Precio de lista por plan; incluye pruebas y pagos vencidos, sin cupones"
                spark={series.mrr.map((p) => p.value)}
                sparkLabel="MRR estimado por día, últimos 30 días"
              />
              <KpiTile
                icon="checkCircle"
                tone="success"
                label="Total cobrado (neto)"
                value={dash(!!ganado, () => fmtMoney(ganado!.total, ganado!.currency))}
                hint={
                  ganado
                    ? `${ganado.charges.toLocaleString("es-MX")} cobros${ganado.refunded > 0 ? ` · ${fmtMoney(ganado.refunded, "")} reembolsado` : ""}${ganado.truncado ? " · histórico parcial" : ""}`
                    : demo
                      ? "Disponible con Stripe real"
                      : waiting
                        ? "Consultando Stripe…"
                        : "Sin datos de Stripe"
                }
              />
              <KpiTile
                icon="star"
                tone="info"
                label="Suscripciones activas"
                value={dash(!!data, () => data!.pro.active.toLocaleString("es-MX"))}
                hint={
                  data
                    ? `Incluye ${data.pro.trialing} en prueba · ${data.pro.past_due} con pago vencido aparte`
                    : "Filas de suscripción, no personas"
                }
                spark={series.subs.map((p) => p.value)}
                sparkLabel="Suscripciones activas por día, últimos 30 días"
              />
              <KpiTile
                icon="arrowDown"
                tone="danger"
                label="Cancelaciones (30 días)"
                value={dash(!!data, () => data!.pro.canceled_last_30d.toLocaleString("es-MX"))}
                hint={
                  data ? `${data.pro.renewing_next_7d} renuevan en los próximos 7 días` : undefined
                }
              />
            </KpiGrid>

            <div className="adm-grid-2">
              <Panel
                icon="chart"
                title="MRR estimado por día"
                subtitle="Reconstruido con el estado actual de cada suscripción."
              >
                <DayBars
                  label="MRR estimado por día, últimos 30 días"
                  points={series.mrr}
                  tone="gold"
                  formatValue={(n) => fmtMoney(n, "")}
                  onSelect={goDay}
                  empty={demo ? "Disponible con la base real" : waiting ? "Cargando…" : "Sin datos"}
                />
              </Panel>
              <Panel
                icon="users"
                title="Suscripciones activas por día"
                subtitle="Cuenta filas de suscripción (activas, en prueba o con pago vencido)."
              >
                <DayBars
                  label="Suscripciones activas por día, últimos 30 días"
                  points={series.subs}
                  tone="success"
                  onSelect={goDay}
                  empty={demo ? "Disponible con la base real" : waiting ? "Cargando…" : "Sin datos"}
                />
              </Panel>
            </div>
          </div>
        </Section>

        {/* ───────── Salud ───────── */}
        <Section eyebrow="Salud de cobros" title="Stripe">
          <div className="adm-grid-2">
            <Panel
              icon="refresh"
              title="Eventos de Stripe · últimas 24 h"
              subtitle="Webhooks recibidos y cómo se procesaron."
              tone={data && data.stripe.failed > 0 ? "warning" : "default"}
              actions={
                <Link to="/admin/ingresos/stripe" className="adm-link" style={{ fontSize: 12 }}>
                  Bitácora
                </Link>
              }
            >
              <KpiGrid compact>
                <KpiTile
                  compact
                  tone="success"
                  label="Procesados"
                  value={data ? data.stripe.processed : "—"}
                  to="/admin/ingresos/stripe"
                  search={{ status: "processed" }}
                />
                <KpiTile
                  compact
                  tone="danger"
                  label="Fallidos"
                  value={data ? data.stripe.failed : "—"}
                  to="/admin/ingresos/stripe"
                  search={{ status: "failed" }}
                />
                <KpiTile
                  compact
                  tone="warning"
                  label="Ignorados"
                  value={data ? data.stripe.ignored : "—"}
                  to="/admin/ingresos/stripe"
                  search={{ status: "ignored" }}
                />
                <KpiTile
                  compact
                  tone="gold"
                  label="Pendientes"
                  value={data ? data.stripe.received : "—"}
                  to="/admin/ingresos/stripe"
                  search={{ status: "received" }}
                />
              </KpiGrid>
            </Panel>

            <Panel
              icon="alert"
              iconTone={data && data.drift.length > 0 ? "warning" : "success"}
              title="Discrepancias plan ↔ suscripción"
              subtitle="Perfiles cuyo plan no coincide con Stripe (estado actual)."
              actions={
                data && data.drift.length > 0 ? (
                  <Pill tone="warning" size="sm">
                    <span className="adm-num">{data.drift.length}</span>
                  </Pill>
                ) : undefined
              }
              body="flush"
            >
              {!data ? (
                <EmptyState
                  compact
                  icon="alert"
                  title={demo ? "Disponible con la base real" : "Sin datos"}
                />
              ) : data.drift.length === 0 ? (
                <EmptyState
                  compact
                  icon="checkCircle"
                  title="Sin discrepancias"
                  text="Todos los planes cuadran con Stripe."
                />
              ) : (
                <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                  {data.drift.slice(0, 8).map((d) => {
                    const k = driftKind(d.kind);
                    const s = subStatus(d.sub_status);
                    return (
                      <li key={d.user_id}>
                        <Link
                          to="/admin/estudiantes/perfil"
                          search={{ id: d.user_id }}
                          className="adm-row"
                          style={{
                            display: "grid",
                            gap: 4,
                            padding: "10px 18px",
                            borderTop: "1px solid var(--adm-line)",
                          }}
                        >
                          <span
                            style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}
                          >
                            <span
                              className="adm-strong adm-truncate"
                              style={{ fontSize: 13, flex: "1 1 auto" }}
                            >
                              {d.email}
                            </span>
                            <Icon n="chevR" size={14} />
                          </span>
                          <span
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              gap: 6,
                              alignItems: "center",
                            }}
                          >
                            <Pill size="sm" tone={k.tone} title={k.hint}>
                              {k.label}
                            </Pill>
                            <span className="adm-muted" style={{ fontSize: 11.5 }}>
                              Perfil: {d.profile_plan ?? "?"} · Stripe: {s.label}
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                  {data.drift.length > 8 && (
                    <li
                      className="adm-muted"
                      style={{
                        padding: "10px 18px",
                        fontSize: 12,
                        borderTop: "1px solid var(--adm-line)",
                      }}
                    >
                      y {data.drift.length - 8} más: ábrelas desde el detalle de cualquier día.
                    </li>
                  )}
                </ul>
              )}
            </Panel>
          </div>
        </Section>
      </div>
    </AdminShell>
  );
}
