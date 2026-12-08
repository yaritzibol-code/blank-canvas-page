/**
 * Ajustes › Sistema (fase 4): lo técnico del panel en un solo lugar.
 * - Ambiente de cobros (real / pruebas), antes en Panel de control.
 * - Revisiones automáticas de salud y cifras de la plataforma, antes en
 *   Panel de control.
 * - Salud de los datos (conexiones y láminas), antes en Resumen / Configuración.
 * - Errores de la app registrados en el navegador de las alumnas
 *   (`adminListClientErrors`, que no tenía pantalla).
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AdminShell, Flash, useFlash } from "@/components/admin/AdminShell";
import {
  Button,
  DescriptionList,
  EmptyState,
  ErrorState,
  Notice,
  Panel,
  Pill,
  Section,
  Segmented,
  Timeline,
} from "@/components/admin/ui";
import { DataHealthSection } from "@/components/admin/DataHealthSection";
import {
  adminHealthChecks,
  adminListClientErrors,
  adminOverview,
  adminRunHealthChecks,
  type AdminOverview,
  type HealthCheckRow,
} from "@/lib/admin.functions";
import { getAdminEnv, setAdminEnv } from "@/lib/admin-env";
import { latestHealthByKey, shortDateTime } from "@/lib/admin/ops-presentation";
import { cloudEnabled } from "@/lib/store";

export const Route = createFileRoute("/admin/ajustes/sistema")({
  component: SistemaPage,
  head: () => ({
    meta: [{ title: "Sistema | Panel admin FlightPath" }],
  }),
});

type ClientError = {
  id: string;
  route: string | null;
  message: string;
  stack: string | null;
  user_id: string | null;
  created_at: string;
};

function SistemaPage() {
  const { flash, showFlash } = useFlash();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [salud, setSalud] = useState<HealthCheckRow[]>([]);
  const [errores, setErrores] = useState<ClientError[] | null>(null);
  const [revisando, setRevisando] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [verLog, setVerLog] = useState(false);
  const [verErrores, setVerErrores] = useState(false);
  const demo = !cloudEnabled();

  // Ambiente de cobros (única fuente; Ingresos solo lo muestra y enlaza aquí): lo usan Ingresos, Stripe, el detalle por día y las
  // revisiones de salud. Se guarda en este navegador.
  const [env, setEnv] = useState<"live" | "sandbox">(() => getAdminEnv());
  const setEnvPersist = (v: "live" | "sandbox") => {
    setEnv(v);
    setAdminEnv(v);
  };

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
    if (!cloudEnabled()) {
      setLoading(false);
      return;
    }
    let cancel = false;
    (async () => {
      setLoading(true);
      setErr(null);
      try {
        const [ov, ce] = await Promise.all([
          adminOverview({ data: { environment: env } }),
          adminListClientErrors({ data: { limit: 50 } }),
        ]);
        if (cancel) return;
        if ("error" in ov) setErr(ov.error);
        else setData(ov);
        setErrores("error" in ce ? null : ce);
        void cargarSalud();
      } catch (e) {
        if (!cancel) setErr(e instanceof Error ? e.message : "No se pudo cargar el sistema.");
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [env, reload]);

  const checks = useMemo(() => latestHealthByKey(salud), [salud]);
  const checksFail = checks.filter((c) => !c.ok).length;
  const erroresVisibles = errores ? (verErrores ? errores : errores.slice(0, 8)) : [];

  return (
    <AdminShell
      title="Sistema"
      active="sistema"
      maxWidth={1240}
      description="Lo técnico del panel: con qué ambiente de Stripe se leen los cobros, las revisiones automáticas de salud, cifras de la plataforma, la salud de los datos y los errores que la app registró en el navegador de las alumnas."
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

        <Section id="ambiente" eyebrow="Cobros" title="Ambiente de Stripe">
          <Panel
            icon="cloud"
            title="Qué ambiente lee el panel"
            subtitle="Aplica a Ingresos, Stripe, Disputas, el detalle por día y las revisiones de salud."
            actions={
              <Segmented<"live" | "sandbox">
                label="Ambiente de cobros"
                value={env}
                onChange={setEnvPersist}
                options={[
                  { value: "live", label: "Real (live)" },
                  { value: "sandbox", label: "Pruebas (sandbox)" },
                ]}
              />
            }
          >
            {env === "sandbox" && !demo ? (
              <Notice tone="warn" title="Estás viendo el ambiente de pruebas">
                Las cifras de cobros vienen de Stripe sandbox, no de dinero real.
              </Notice>
            ) : (
              <p className="adm-muted" style={{ margin: 0, fontSize: 13 }}>
                Leyendo cobros reales. Este es el único lugar donde se cambia; lo ves en{" "}
                <Link to="/admin/ingresos" className="adm-link">
                  Ingresos › Resumen
                </Link>
                .
              </p>
            )}
          </Panel>
        </Section>

        <Section eyebrow="Salud operativa" title="Plataforma y revisiones">
          <div className="adm-grid-2">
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
                      <Link to="/admin/comunicacion" className="adm-link">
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

        <Section eyebrow="Navegador de las alumnas" title="Errores de la app">
          <Panel
            icon="alert"
            iconTone={errores && errores.length > 0 ? "warning" : undefined}
            title="Últimos errores registrados"
            subtitle="Fallos de JavaScript en el navegador."
            help="Fallos de JavaScript que la app reportó desde el navegador, con la ruta donde ocurrieron."
            actions={
              errores && errores.length > 0 ? (
                <Pill tone="warning" size="sm">
                  <span className="adm-num">{errores.length}</span>
                </Pill>
              ) : undefined
            }
            body="flush"
          >
            {!errores ? (
              <EmptyState
                compact
                icon="alert"
                title={demo ? "Disponible con la base real" : loading ? "Cargando…" : "Sin datos"}
              />
            ) : errores.length === 0 ? (
              <EmptyState compact icon="checkCircle" title="Sin errores registrados" />
            ) : (
              <div className="adm-stack" style={{ gap: 0 }}>
                <DescriptionList
                  layout="rows"
                  items={erroresVisibles.map((e) => ({
                    label: (
                      <span className="adm-num" style={{ fontSize: 12 }}>
                        {shortDateTime(e.created_at)}
                      </span>
                    ),
                    value: (
                      <span style={{ overflowWrap: "anywhere" }} title={e.stack ?? undefined}>
                        {e.message}
                      </span>
                    ),
                    hint: [e.route, e.user_id ? "con sesión" : "sin sesión"]
                      .filter(Boolean)
                      .join(" · "),
                  }))}
                />
                {errores.length > 8 && (
                  <div style={{ padding: "10px 18px" }}>
                    <Button size="sm" variant="ghost" onClick={() => setVerErrores((x) => !x)}>
                      {verErrores ? "Ver solo los 8 más recientes" : `Ver los ${errores.length}`}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </Panel>
        </Section>

        <DataHealthSection />
      </div>
    </AdminShell>
  );
}
