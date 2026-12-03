/** Panel de Operaciones — observabilidad general del SaaS. */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { AdminShell, Flash, useFlash } from "@/components/admin/AdminShell";
import {
  Button,
  buttonClass,
  DescriptionList,
  EmptyState,
  ErrorState,
  KpiGrid,
  KpiTile,
  Notice,
  Panel,
  Pill,
  Section,
  Segmented,
  Timeline,
} from "@/components/admin/ui";
import { DayBars } from "@/components/admin/ui-extra-ops";
import {
  adminOverview,
  adminMrrDaily,
  adminAiDaily,
  adminTotalGanado,
  adminHealthChecks,
  adminRunHealthChecks,
  type AdminOverview,
  type MrrDailyPoint,
  type AiDailyPoint,
  type TotalGanado,
  type HealthCheckRow,
  adminRtariStats,
  type AdminRtariStats,
} from "@/lib/admin.functions";
import { getAdminEnv, setAdminEnv } from "@/lib/admin-env";
import { estimateAiCost, fmtMxn, fmtUsd, USD_MXN } from "@/lib/ai-cost";
import {
  driftKind,
  fmtCompact,
  fmtMoney,
  latestHealthByKey,
  percent,
  shortDateTime,
  subStatus,
  weightedMean,
} from "@/lib/admin/ops-presentation";
import { cloudEnabled } from "@/lib/store";

export const Route = createFileRoute("/admin/operaciones/")({
  component: OperacionesPage,
  head: () => ({
    meta: [{ title: "Panel de control | Panel admin FlightPath" }],
  }),
});

function OperacionesPage() {
  const { flash, showFlash } = useFlash();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [mrrSeries, setMrrSeries] = useState<MrrDailyPoint[]>([]);
  const [aiSeries, setAiSeries] = useState<AiDailyPoint[]>([]);
  const [ganado, setGanado] = useState<TotalGanado | null>(null);
  const [salud, setSalud] = useState<HealthCheckRow[]>([]);
  const [rtari, setRtari] = useState<AdminRtariStats | null>(null);
  const [revisando, setRevisando] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [verLog, setVerLog] = useState(false);
  const navigate = useNavigate();
  const demo = !cloudEnabled();
  // El panel debe mostrar dinero real por defecto: el ambiente de datos se
  // elige aquí (no se deriva del token del preview, que siempre es de prueba).

  const [env, setEnv] = useState<"live" | "sandbox">(() => getAdminEnv());
  const setEnvPersist = (v: "live" | "sandbox") => {
    setEnv(v);
    setAdminEnv(v);
  };

  const goDay = (day: string) => navigate({ to: "/admin/operaciones/dia/$day", params: { day } });

  const cargarSalud = async () => {
    const filas = await adminHealthChecks({ data: { limit: 40 } });
    if (!("error" in filas)) setSalud(filas);
  };

  const revisarAhora = async () => {
    setRevisando(true);
    try {
      await adminRunHealthChecks({ data: { environment: env } });
      await cargarSalud();
      showFlash("Revisión terminada");
    } catch (e) {
      showFlash(e instanceof Error ? e.message : "No se pudo correr la revisión", true);
    } finally {
      setRevisando(false);
    }
  };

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
        const [ov, mrr, ai, tot, rt] = await Promise.all([
          adminOverview({ data: { environment: env } }),
          adminMrrDaily({ data: { environment: env, days: 30 } }),
          adminAiDaily({ data: { days: 30 } }),
          adminTotalGanado({ data: { environment: env } }),
          adminRtariStats({ data: { days: 30 } }),
        ]);
        if (cancel) return;
        if ("error" in ov) setErr(ov.error);
        else setData(ov);
        if (!("error" in mrr)) setMrrSeries(mrr);
        if (!("error" in ai)) setAiSeries(ai);
        setGanado("error" in tot ? null : tot);
        setRtari("error" in rt ? null : rt);
        void cargarSalud();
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

  const aiTotals = aiSeries.reduce(
    (acc, r) => ({
      calls: acc.calls + r.calls,
      errors: acc.errors + r.errors,
      tokens: acc.tokens + r.tokens_in + r.tokens_out,
      tokensIn: acc.tokensIn + r.tokens_in,
      tokensOut: acc.tokensOut + r.tokens_out,
    }),
    { calls: 0, errors: 0, tokens: 0, tokensIn: 0, tokensOut: 0 },
  );
  // Latencia media de 30 días ponderada por llamadas (antes: promedio simple
  // de los promedios diarios, donde un día con 2 llamadas pesaba como uno con 2,000).
  const avgLatency = weightedMean(
    aiSeries.map((r) => ({ value: r.avg_latency_ms, weight: r.calls })),
  );

  // Costo de IA. Las llamadas que conocen su tarifa (la voz de RTARI) escriben
  // `cost_usd`; para las que no —Yaris, que sólo guardó tokens— se sigue
  // estimando con la tarifa de texto. Sumar ambas cosas es lo único honesto:
  // aplicarle la tarifa de texto al audio reportaría una fracción del gasto.
  const costoTotal = (realUsd: number, tokensIn: number, tokensOut: number) => {
    const est = estimateAiCost(tokensIn, tokensOut);
    return { usd: realUsd + est.usd, mxn: realUsd * USD_MXN + est.mxn };
  };
  const cost30 = costoTotal(
    aiSeries.reduce((acc, r) => acc + (r.cost_usd ?? 0), 0),
    aiSeries.reduce((acc, r) => acc + (r.tokens_in_est ?? 0), 0),
    aiSeries.reduce((acc, r) => acc + (r.tokens_out_est ?? 0), 0),
  );
  const cost24 = data
    ? costoTotal(data.ai.cost_usd ?? 0, data.ai.tokens_in_est ?? 0, data.ai.tokens_out_est ?? 0)
    : { usd: 0, mxn: 0 };
  const costPerCall = aiTotals.calls > 0 ? cost30.mxn / aiTotals.calls : 0;

  const series = useMemo(
    () => ({
      mrr: mrrSeries.map((r) => ({ day: r.day, value: r.mrr })),
      subs: mrrSeries.map((r) => ({ day: r.day, value: r.active_count })),
      calls: aiSeries.map((r) => ({ day: r.day, value: r.calls })),
      tokens: aiSeries.map((r) => ({ day: r.day, value: r.tokens_in + r.tokens_out })),
      cost: aiSeries.map((r) => ({
        day: r.day,
        value: Number(
          costoTotal(r.cost_usd ?? 0, r.tokens_in_est ?? 0, r.tokens_out_est ?? 0).mxn.toFixed(2),
        ),
      })),
    }),
    [mrrSeries, aiSeries],
  );

  const checks = useMemo(() => latestHealthByKey(salud), [salud]);
  const checksFail = checks.filter((c) => !c.ok).length;
  const errPct = percent(aiTotals.errors, aiTotals.calls, 1);
  const waiting = loading && !data;
  const dash = (cond: boolean, value: () => string) => (cond ? value() : "—");
  const envLabel = env === "live" ? "Real" : "Pruebas";

  return (
    <AdminShell
      title="Panel de control"
      active="operaciones"
      maxWidth={1240}
      description="El negocio en una pantalla: ingresos y suscripciones, consumo y costo de IA, y la salud de Stripe y de la plataforma. Toca un día en cualquier gráfica para ver su detalle."
      actions={
        <>
          <Segmented<"live" | "sandbox">
            label="Ambiente de cobros"
            value={env}
            onChange={setEnvPersist}
            options={[
              { value: "live", label: "Real (live)" },
              { value: "sandbox", label: "Pruebas (sandbox)" },
            ]}
          />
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
      <Flash flash={flash} />
      <div className="adm-stack-lg">
        {demo && (
          <Notice tone="info" title="Modo demo">
            Ingresos, suscripciones, IA y salud se leen de la base real y de Stripe. En la demo
            verás la estructura del panel sin cifras.
          </Notice>
        )}
        {env === "sandbox" && !demo && (
          <Notice tone="warn" title="Estás viendo el ambiente de pruebas">
            Las cifras de cobros vienen de Stripe sandbox, no de dinero real.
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

        {/* ───────── IA ───────── */}
        <Section
          eyebrow="Yaris, RTARI y modelos"
          title="Inteligencia artificial"
          description={`Costo estimado con las tarifas del modelo y $${USD_MXN} MXN/USD de referencia; no sustituye la factura.`}
          actions={
            <Link to="/admin/operaciones/yaris" className={buttonClass("secondary", "sm")}>
              <Icon n="settings" size={14} /> Configurar Yaris
            </Link>
          }
        >
          <div className="adm-stack">
            <KpiGrid compact>
              <KpiTile
                compact
                icon="spark"
                tone="violet"
                label="Costo IA (30 días)"
                estimate
                value={dash(aiSeries.length > 0, () => fmtMxn(cost30.mxn))}
                hint={
                  aiSeries.length
                    ? `${fmtUsd(cost30.usd)} · ${fmtMxn(cost24.mxn)} en 24 h`
                    : undefined
                }
              />
              <KpiTile
                compact
                icon="chat"
                tone="info"
                label="Llamadas (30 días)"
                value={dash(aiSeries.length > 0, () => aiTotals.calls.toLocaleString("es-MX"))}
                hint={
                  aiSeries.length
                    ? `${aiTotals.errors.toLocaleString("es-MX")} errores (${errPct ?? 0}%)`
                    : undefined
                }
              />
              <KpiTile
                compact
                icon="timer"
                tone="neutral"
                label="Latencia media"
                value={
                  avgLatency !== null ? `${Math.round(avgLatency).toLocaleString("es-MX")} ms` : "—"
                }
                hint={
                  data
                    ? `24 h: p50 ${data.ai.latency_p50} ms · p95 ${data.ai.latency_p95} ms`
                    : "Ponderada por llamadas"
                }
              />
              <KpiTile
                compact
                icon="audio"
                tone="gold"
                label="RTARI · minutos (30 días)"
                value={dash(!!rtari, () => rtari!.minutos.toLocaleString("es-MX"))}
                hint={
                  rtari ? `${rtari.sesiones} entrevistas · ${rtari.con_audio} con audio` : undefined
                }
              />
              <KpiTile
                compact
                icon="audio"
                tone="warning"
                label="RTARI · costo de voz"
                value={dash(!!rtari, () => fmtMxn(rtari!.costo_real_usd * USD_MXN))}
                hint={
                  rtari
                    ? `${fmtUsd(rtari.costo_real_usd)} real · ${rtari.llamadas} sesiones cobradas`
                    : undefined
                }
              />
            </KpiGrid>

            <div className="adm-grid-3">
              <Panel icon="chat" title="Llamadas por día" body="tight">
                <DayBars
                  label="Llamadas a la IA por día, últimos 30 días"
                  points={series.calls}
                  tone="info"
                  height={100}
                  onSelect={goDay}
                  empty={demo ? "Disponible con la base real" : "Sin datos"}
                />
                <div style={{ marginTop: 14 }}>
                  <DescriptionList
                    layout="rows"
                    items={[
                      {
                        label: "Llamadas 24 h",
                        value: (
                          <span className="adm-num">
                            {data ? data.ai.calls.toLocaleString("es-MX") : "—"}
                          </span>
                        ),
                      },
                      {
                        label: "Errores 30 días",
                        value: (
                          <span className="adm-num">
                            {aiSeries.length ? `${aiTotals.errors} (${errPct ?? 0}%)` : "—"}
                          </span>
                        ),
                      },
                    ]}
                  />
                </div>
              </Panel>
              <Panel icon="bolt" title="Tokens por día" body="tight">
                <DayBars
                  label="Tokens totales por día, últimos 30 días"
                  points={series.tokens}
                  tone="violet"
                  height={100}
                  formatValue={fmtCompact}
                  onSelect={goDay}
                  empty={demo ? "Disponible con la base real" : "Sin datos"}
                />
                <div style={{ marginTop: 14 }}>
                  <DescriptionList
                    layout="rows"
                    items={[
                      {
                        label: "Tokens 30 días",
                        value: (
                          <span className="adm-num">
                            {aiSeries.length ? fmtCompact(aiTotals.tokens) : "—"}
                          </span>
                        ),
                      },
                      {
                        label: "Entrada / salida",
                        value: (
                          <span className="adm-num">
                            {aiSeries.length
                              ? `${fmtCompact(aiTotals.tokensIn)} / ${fmtCompact(aiTotals.tokensOut)}`
                              : "—"}
                          </span>
                        ),
                      },
                    ]}
                  />
                </div>
              </Panel>
              <Panel icon="spark" title="Costo estimado por día" body="tight">
                <DayBars
                  label="Costo estimado de IA por día en pesos, últimos 30 días"
                  points={series.cost}
                  tone="gold"
                  height={100}
                  formatValue={(n) => fmtMoney(n, "", 2)}
                  onSelect={goDay}
                  empty={demo ? "Disponible con la base real" : "Sin datos"}
                />
                <div style={{ marginTop: 14 }}>
                  <DescriptionList
                    layout="rows"
                    items={[
                      {
                        label: "Últimas 24 h",
                        value: <span className="adm-num">{data ? fmtMxn(cost24.mxn) : "—"}</span>,
                      },
                      {
                        label: "Por llamada",
                        value: (
                          <span className="adm-num">
                            {aiSeries.length ? fmtMxn(costPerCall) : "—"}
                          </span>
                        ),
                      },
                    ]}
                  />
                </div>
              </Panel>
            </div>
          </div>
        </Section>

        {/* ───────── Salud ───────── */}
        <Section eyebrow="Salud operativa" title="Stripe y plataforma">
          <div className="adm-grid-2">
            <Panel
              icon="refresh"
              title="Eventos de Stripe · últimas 24 h"
              subtitle="Webhooks recibidos y cómo se procesaron."
              tone={data && data.stripe.failed > 0 ? "warning" : "default"}
              actions={
                <Link to="/admin/operaciones/stripe" className="adm-link" style={{ fontSize: 12 }}>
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
                  to="/admin/operaciones/stripe"
                  search={{ status: "processed" }}
                />
                <KpiTile
                  compact
                  tone="danger"
                  label="Fallidos"
                  value={data ? data.stripe.failed : "—"}
                  to="/admin/operaciones/stripe"
                  search={{ status: "failed" }}
                />
                <KpiTile
                  compact
                  tone="warning"
                  label="Ignorados"
                  value={data ? data.stripe.ignored : "—"}
                  to="/admin/operaciones/stripe"
                  search={{ status: "ignored" }}
                />
                <KpiTile
                  compact
                  tone="gold"
                  label="Pendientes"
                  value={data ? data.stripe.received : "—"}
                  to="/admin/operaciones/stripe"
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
                          to="/admin/perfil"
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

            <Panel
              icon="gauge"
              title="Plataforma"
              subtitle="Usuarios, soporte, recordatorios y base de conocimiento."
            >
              <DescriptionList
                layout="rows"
                items={[
                  {
                    label: "Usuarios totales",
                    value: (
                      <span className="adm-num">
                        {data ? data.platform.total_users.toLocaleString("es-MX") : "—"}
                      </span>
                    ),
                    hint: data ? `incluye ${data.platform.admins} admin(s)` : undefined,
                  },
                  {
                    label: "Reportes abiertos",
                    value: data ? (
                      <Link to="/admin/soporte" className="adm-link">
                        <span className="adm-num">{data.platform.reports_open}</span>
                      </Link>
                    ) : (
                      "—"
                    ),
                  },
                  {
                    label: "Recordatorios (24 h)",
                    value: (
                      <span className="adm-num">
                        {data ? `${data.platform.reminders_last_24h} enviados` : "—"}
                      </span>
                    ),
                    hint:
                      data && data.platform.reminders_failed_24h > 0
                        ? `${data.platform.reminders_failed_24h} fallidos`
                        : undefined,
                  },
                  {
                    label: "Fragmentos RAG",
                    value: (
                      <span className="adm-num">
                        {data ? data.platform.rag_chunks.toLocaleString("es-MX") : "—"}
                      </span>
                    ),
                  },
                ]}
              />
            </Panel>

            <Panel
              icon="shield"
              iconTone={checks.length === 0 ? undefined : checksFail > 0 ? "danger" : "success"}
              title="Revisiones automáticas de salud"
              subtitle={`Stripe ${env} y consultas críticas del panel. Corren solas cada hora.`}
              actions={
                <Button
                  size="sm"
                  variant="primary"
                  icon="refresh"
                  loading={revisando}
                  disabled={demo}
                  onClick={() => void revisarAhora()}
                >
                  Revisar ahora
                </Button>
              }
            >
              {checks.length === 0 ? (
                <EmptyState
                  compact
                  icon="shield"
                  title={demo ? "Disponible con la base real" : "Aún no hay revisiones registradas"}
                />
              ) : (
                <div className="adm-stack" style={{ gap: 12 }}>
                  <p className="adm-result-line">
                    {checksFail > 0 ? (
                      <Pill tone="danger" size="sm" dot>
                        {checksFail} con fallo
                      </Pill>
                    ) : (
                      <Pill tone="success" size="sm" dot>
                        Todo en orden
                      </Pill>
                    )}
                    <span>
                      Último resultado de <strong>{checks.length}</strong> revisiones
                    </span>
                  </p>
                  <Timeline
                    items={(verLog ? salud : checks).map((h) => ({
                      id: h.id,
                      tone: h.ok ? "success" : "danger",
                      icon: h.ok ? "check" : "alert",
                      title: (
                        <span className="adm-num" style={{ fontSize: 12.5 }}>
                          {h.check_key}
                        </span>
                      ),
                      body: h.message ? (
                        <span style={{ overflowWrap: "anywhere" }}>{h.message}</span>
                      ) : undefined,
                      time: shortDateTime(h.created_at),
                    }))}
                  />
                  {salud.length > checks.length && (
                    <Button size="sm" variant="ghost" onClick={() => setVerLog((x) => !x)}>
                      {verLog
                        ? "Ver solo el último resultado"
                        : `Ver bitácora completa (${salud.length})`}
                    </Button>
                  )}
                </div>
              )}
            </Panel>
          </div>
        </Section>
      </div>
    </AdminShell>
  );
}
