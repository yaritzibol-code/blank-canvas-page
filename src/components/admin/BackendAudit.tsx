/**
 * Auditoría de conexiones del panel admin.
 *
 * Contrasta lo que muestra el panel (store hidratado desde la nube) contra
 * los conteos reales que devuelve la base de datos vía `admin_platform_stats`.
 * Si algo no cuadra, la admin lo ve aquí en lugar de asumir que el tablero
 * está al día.
 */
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { cloudEnabled } from "@/lib/store/cloud";
import { EmptyState, ErrorState, Panel, Pill, SkeletonRows } from "./ui";
import { useDemoMode } from "./ui-extra-audit";

interface PlatformStats {
  total_users: number;
  admins: number;
  reports_open: number;
  reminders_last_24h: number;
  reminders_failed_24h: number;
  rag_chunks: number;
}

export function BackendAudit({
  localUsers,
  localReports,
}: {
  localUsers: number;
  localReports: number;
}) {
  const demo = useDemoMode();
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vivo = true;
    if (!cloudEnabled()) {
      setCargando(false);
      return;
    }
    void (async () => {
      try {
        const { data, error: err } = await supabase.rpc("admin_platform_stats");
        if (!vivo) return;
        if (err || !data) setError(err?.message ?? "Sin respuesta de la base de datos");
        else setStats(data as unknown as PlatformStats);
      } catch (e) {
        if (vivo) setError(e instanceof Error ? e.message : "Sin respuesta de la base de datos");
      }
      if (vivo) setCargando(false);
    })();
    return () => {
      vivo = false;
    };
  }, []);

  const rows: { lab: string; real: string; local?: string; ok?: boolean }[] = stats
    ? [
        {
          lab: "Perfiles en la base",
          real: String(stats.total_users),
          local: String(localUsers),
          ok: stats.total_users === localUsers,
        },
        { lab: "Administradoras", real: String(stats.admins) },
        {
          lab: "Reportes abiertos",
          real: String(stats.reports_open),
          local: String(localReports),
          ok: stats.reports_open === localReports,
        },
        {
          lab: "Recordatorios (24 h)",
          real: `${stats.reminders_last_24h} · ${stats.reminders_failed_24h} fallidos`,
          ok: stats.reminders_failed_24h === 0,
        },
        {
          lab: "Fragmentos RAG de Yaris",
          real: String(stats.rag_chunks),
          ok: stats.rag_chunks > 0,
        },
      ]
    : [];
  const desajustes = rows.filter((r) => r.ok === false).length;

  return (
    <Panel
      icon="chart"
      title="Auditoría de conexiones"
      subtitle="Conteos reales de la base contra lo que muestra el panel."
      actions={
        stats && (
          <Pill size="sm" tone={desajustes ? "warning" : "success"} dot>
            {desajustes ? `${desajustes} por revisar` : "Todo cuadra"}
          </Pill>
        )
      }
      style={{ marginBottom: 18 }}
    >
      {demo ? (
        <EmptyState
          compact
          icon="cloud"
          title="Sin base en modo demo"
          text="Estos conteos se leen de la base real."
        />
      ) : cargando ? (
        <SkeletonRows rows={3} />
      ) : error ? (
        <ErrorState title="No se pudo leer la base" detail={error} />
      ) : (
        <ul className="adm-au-health">
          {rows.map((r) => (
            <li key={r.lab}>
              <span className="adm-au-health-label">{r.lab}</span>
              <span className="adm-au-health-value">{r.real}</span>
              {r.local !== undefined && (
                <span className="adm-au-health-local">panel: {r.local}</span>
              )}
              {r.ok !== undefined && (
                <Pill size="sm" tone={r.ok ? "success" : "warning"} icon={r.ok ? "check" : "alert"}>
                  {r.ok ? "OK" : "Revisar"}
                </Pill>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
