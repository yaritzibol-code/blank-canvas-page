/**
 * Yaris e IA › Consumo y límites (fase 4). Reúne lo que estaba repartido:
 * - Consumo y costo de IA (antes en Panel de control, sección IA).
 * - Límites globales por día (antes en Yaris & IA).
 * - Interruptores de Yaris/Pathy y límite del plan básico (antes en
 *   Configuración interna).
 */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { AdminShell, Flash, useFlash } from "@/components/admin/AdminShell";
import {
  Button,
  buttonClass,
  DescriptionList,
  ErrorState,
  FormField,
  KpiGrid,
  KpiTile,
  Panel,
  Section,
  TextInput,
} from "@/components/admin/ui";
import { DayBars } from "@/components/admin/ui-extra-ops";
import { IaConfigPanel } from "@/components/admin/config-fields";
import {
  adminAiDaily,
  adminGetAILimits,
  adminOverview,
  adminRtariStats,
  adminSetAILimit,
  type AdminOverview,
  type AdminRtariStats,
  type AiDailyPoint,
} from "@/lib/admin.functions";
import { getAdminEnv } from "@/lib/admin-env";
import { estimateAiCost, fmtMxn, fmtUsd, USD_MXN } from "@/lib/ai-cost";
import { fmtCompact, fmtMoney, percent, weightedMean } from "@/lib/admin/ops-presentation";
import { cloudEnabled } from "@/lib/store";

export const Route = createFileRoute("/admin/yaris/consumo")({
  component: ConsumoIaPage,
  head: () => ({
    meta: [{ title: "Consumo y límites de IA | Panel admin FlightPath" }],
  }),
});

function ConsumoIaPage() {
  const { flash, showFlash } = useFlash();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [aiSeries, setAiSeries] = useState<AiDailyPoint[]>([]);
  const [rtari, setRtari] = useState<AdminRtariStats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const navigate = useNavigate();
  const demo = !cloudEnabled();
  const goDay = (day: string) => navigate({ to: "/admin/ingresos/dia/$day", params: { day } });

  // Límites globales (antes en Yaris & IA).
  const [tokens, setTokens] = useState(500000);
  const [calls, setCalls] = useState(1000);
  const [savedLimits, setSavedLimits] = useState<{ tokens: number; calls: number } | null>(null);
  const [busyLimits, setBusyLimits] = useState(false);

  useEffect(() => {
    // Sin nube (demo) no hay base que consultar.
    if (!cloudEnabled()) {
      setLoading(false);
      return;
    }
    let cancel = false;
    (async () => {
      setLoading(true);
      setErr(null);
      try {
        const [ov, ai, rt, lim] = await Promise.all([
          adminOverview({ data: { environment: getAdminEnv() } }),
          adminAiDaily({ data: { days: 30 } }),
          adminRtariStats({ data: { days: 30 } }),
          adminGetAILimits(),
        ]);
        if (cancel) return;
        if ("error" in ov) setErr(ov.error);
        else setData(ov);
        if (!("error" in ai)) setAiSeries(ai);
        setRtari("error" in rt ? null : rt);
        if ("error" in lim) setErr(lim.error);
        else {
          setTokens(lim.daily_token_limit);
          setCalls(lim.daily_call_limit);
          setSavedLimits({ tokens: lim.daily_token_limit, calls: lim.daily_call_limit });
        }
      } catch (e) {
        if (!cancel) setErr(e instanceof Error ? e.message : "No se pudieron cargar las métricas.");
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [reload]);

  async function saveLimits() {
    setBusyLimits(true);
    setErr(null);
    try {
      const res = await adminSetAILimit({
        data: { dailyTokenLimit: tokens, dailyCallLimit: calls },
      });
      if ("error" in res) {
        setErr(res.error);
        showFlash("No se pudieron guardar los límites", true);
      } else {
        showFlash("Límites de IA actualizados.");
        setSavedLimits({ tokens, calls });
      }
    } catch (e) {
      showFlash(e instanceof Error ? e.message : "No se pudieron guardar los límites", true);
    } finally {
      setBusyLimits(false);
    }
  }

  const dirtyLimits =
    !!savedLimits && (savedLimits.tokens !== tokens || savedLimits.calls !== calls);
  const limitsInvalid =
    !Number.isFinite(tokens) || !Number.isFinite(calls) || tokens < 0 || calls < 0;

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
      calls: aiSeries.map((r) => ({ day: r.day, value: r.calls })),
      tokens: aiSeries.map((r) => ({ day: r.day, value: r.tokens_in + r.tokens_out })),
      cost: aiSeries.map((r) => ({
        day: r.day,
        value: Number(
          costoTotal(r.cost_usd ?? 0, r.tokens_in_est ?? 0, r.tokens_out_est ?? 0).mxn.toFixed(2),
        ),
      })),
    }),
    [aiSeries],
  );

  const errPct = percent(aiTotals.errors, aiTotals.calls, 1);
  const dash = (cond: boolean, value: () => string) => (cond ? value() : "—");

  return (
    <AdminShell
      title="Consumo y límites"
      active="ia_consumo"
      maxWidth={1240}
      description="Cuánto se usa la IA (Yaris, RTARI y modelos), cuánto cuesta y sus topes: límites globales por día, interruptores de Yaris y Pathy y el límite diario del plan básico. Toca un día en cualquier gráfica para ver su detalle."
      actions={
        <Button
          icon="refresh"
          loading={loading && !demo}
          disabled={demo}
          onClick={() => setReload((n) => n + 1)}
        >
          Actualizar
        </Button>
      }
    >
      <Flash flash={flash} />
      <div className="adm-stack-lg">
        {err && <ErrorState detail={err} onRetry={() => setReload((n) => n + 1)} />}

        {/* ───────── IA ───────── */}
        <Section
          eyebrow="Yaris, RTARI y modelos"
          title="Inteligencia artificial"
          description="Costo estimado, no es la factura."
          help={`Costo estimado con las tarifas del modelo y $${USD_MXN} MXN/USD de referencia; no sustituye la factura.`}
          actions={
            <Link to="/admin/yaris/prompt" className={buttonClass("secondary", "sm")}>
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
                  rtari ? `${rtari.sesiones} prácticas · ${rtari.con_audio} con audio` : undefined
                }
              />
              <KpiTile
                compact
                icon="audio"
                tone="warning"
                label="RTARI · costo de IA"
                value={dash(!!rtari, () => fmtMxn(rtari!.costo_real_usd * USD_MXN))}
                hint={
                  rtari
                    ? `${fmtUsd(rtari.costo_real_usd)} real, voz y calificación · ${rtari.llamadas} registros`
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

        <Section eyebrow="Topes y switches" title="Límites y configuración">
          <div className="adm-grid-2">
            <Panel
              icon="gauge"
              title="Límites globales por día"
              subtitle="Tope para toda la plataforma."
              footer={
                <Button
                  variant={dirtyLimits ? "primary" : "secondary"}
                  block
                  loading={busyLimits}
                  disabled={demo || limitsInvalid || !dirtyLimits}
                  onClick={() => void saveLimits()}
                >
                  Guardar límites
                </Button>
              }
            >
              <div className="adm-stack" style={{ gap: 12 }}>
                <FormField
                  label="Tokens totales / día"
                  htmlFor="yaris-tokens"
                  hint={
                    Number.isFinite(tokens) ? `${tokens.toLocaleString("es-MX")} tokens` : undefined
                  }
                >
                  <TextInput
                    id="yaris-tokens"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={tokens}
                    onChange={(e) => setTokens(Number(e.target.value))}
                    disabled={demo}
                    invalid={tokens < 0}
                    className="adm-num"
                  />
                </FormField>
                <FormField
                  label="Llamadas totales / día"
                  htmlFor="yaris-calls"
                  hint={
                    Number.isFinite(calls) ? `${calls.toLocaleString("es-MX")} llamadas` : undefined
                  }
                >
                  <TextInput
                    id="yaris-calls"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={calls}
                    onChange={(e) => setCalls(Number(e.target.value))}
                    disabled={demo}
                    invalid={calls < 0}
                    className="adm-num"
                  />
                </FormField>
              </div>
            </Panel>
            <IaConfigPanel onFlash={showFlash} />
          </div>
        </Section>
      </div>
    </AdminShell>
  );
}
