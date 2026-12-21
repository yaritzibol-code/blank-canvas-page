import { useCallback, useEffect, useState } from "react";
import { mpAdminHistory } from "@/lib/mp/mp.functions";
import { rankFromRp, type MpAdminHistory, type MpAdminMatch } from "@/lib/mp/shared";
import { DataTable, ErrorState, KpiGrid, KpiTile, Panel, Pill, type Column } from "../ui";

const OUTCOME = {
  win: { label: "Victoria", tone: "success" },
  loss: { label: "Derrota", tone: "danger" },
  draw: { label: "Empate", tone: "info" },
} as const;

const REASON: Record<string, string> = {
  score: "Por puntos",
  time: "Por tiempo",
  forfeit: "Rendición",
  abandon: "Abandono",
};

function when(at: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("es-MX", {
    timeZone: "America/Mexico_City",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const COLUMNS: Column<MpAdminMatch>[] = [
  { key: "at", header: "Fecha", cell: (r) => when(r.at), width: 170 },
  {
    key: "mode",
    header: "Modo",
    wrap: true,
    cell: (r) => (
      <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {r.title}
        <Pill size="sm" tone={r.ranked ? "gold" : "neutral"}>
          {r.ranked ? "Ranked" : "Amistoso"}
        </Pill>
      </span>
    ),
  },
  {
    key: "opp",
    header: "Rival",
    wrap: true,
    cell: (r) => (
      <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {r.opp || "—"}
        {r.simulated && (
          <Pill size="sm" tone="violet" title="Rival simulado por FlightPath">
            Simulado
          </Pill>
        )}
      </span>
    ),
  },
  {
    key: "outcome",
    header: "Resultado",
    cell: (r) => (
      <Pill size="sm" tone={OUTCOME[r.outcome].tone}>
        {OUTCOME[r.outcome].label}
      </Pill>
    ),
  },
  { key: "score", header: "Marcador", numeric: true, cell: (r) => `${r.mine} – ${r.theirs}` },
  {
    key: "rr",
    header: "RR",
    numeric: true,
    align: "right",
    cell: (r) => (r.ranked ? `${r.dRr > 0 ? "+" : ""}${r.dRr}` : "—"),
  },
  { key: "reason", header: "Cierre", cell: (r) => REASON[r.reason] ?? r.reason },
];

export function MpPanel({ userId }: { userId: string }) {
  const [data, setData] = useState<MpAdminHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await mpAdminHistory({ data: { userId } }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer el historial");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    setData(null);
    void load();
  }, [load]);

  const rating = data?.rating ?? null;
  const rank = rating ? rankFromRp(rating.rp) : null;
  const matches = data?.matches ?? [];

  return (
    <Panel
      icon="target"
      iconTone="gold"
      title="Multijugador"
      subtitle={
        matches.length
          ? `Últimas ${matches.length} partidas terminadas, de la más reciente a la más antigua.`
          : "Partidas 1 contra 1 y Battle Royale del estudiante."
      }
    >
      {error ? (
        <ErrorState
          title="No se pudo leer el historial"
          detail={error}
          onRetry={() => void load()}
        />
      ) : (
        <>
          {rating && rank && (
            <KpiGrid compact>
              <KpiTile
                compact
                label="Rango"
                value={rating.placed ? rank.label : "Sin rango"}
                hint={rating.placed ? `${rank.rr} RR` : "En posicionamiento"}
              />
              <KpiTile compact label="Partidas ranked" value={rating.games} />
              <KpiTile
                compact
                tone="success"
                label="Victorias"
                value={rating.wins}
                hint={
                  rating.games > 0
                    ? `${Math.round((rating.wins / rating.games) * 100)}% de efectividad`
                    : undefined
                }
              />
              <KpiTile compact tone="danger" label="Derrotas" value={rating.losses} />
              <KpiTile compact tone="info" label="Racha actual" value={rating.streak} />
            </KpiGrid>
          )}
          <DataTable
            columns={COLUMNS}
            rows={matches}
            rowKey={(r) => r.id}
            dense
            loading={loading}
            minWidth={760}
            maxHeight="60vh"
            caption="Historial de partidas multijugador"
            empty={{
              icon: "target",
              title: "Sin partidas todavía",
              text: "Cuando el estudiante juegue en Multijugador, sus partidas aparecerán aquí.",
            }}
          />
        </>
      )}
    </Panel>
  );
}
