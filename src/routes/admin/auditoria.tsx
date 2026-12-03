/**
 * Panel Admin — Auditoría de cuestionarios.
 *
 * Muestra qué respondió cada estudiante, separado en dos rutas de estudio:
 * CIAAC se agrupa por materia y Línea Aérea por manual y capítulo. Cada
 * intento se abre en un cajón para revisarlo pregunta por pregunta.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import {
  Avatar,
  Button,
  DataTable,
  ErrorState,
  KpiGrid,
  KpiTile,
  nextSort,
  Notice,
  Pager,
  Panel,
  SearchInput,
  Segmented,
  SkeletonRows,
  type Column,
  type SortState,
} from "@/components/admin/ui";
import {
  agrupar,
  attemptTitle,
  AttemptDrawer,
  auditTone,
  BucketBars,
  fechaCompacta,
  fechaHora,
  PERIOD_OPTIONS,
  PERIOD_TEXT,
  ScoreCell,
  TrackPill,
  useDemoMode,
  type PeriodValue,
} from "@/components/admin/ui-extra-audit";
import { adminAttemptsAudit, type AuditAttempt } from "@/lib/audit.functions";
import { cloudEnabled } from "@/lib/store/cloud";

export const Route = createFileRoute("/admin/auditoria")({
  component: AuditoriaPage,
});

type Track = "todos" | "ciaac" | "la";
type Kind = "todos" | "quiz" | "sim";
const PAGE_SIZE = 25;

const rowKey = (r: AuditAttempt) => `${r.userId}-${r.id}`;
const who = (r: AuditAttempt) => r.nombre || r.email || r.userId.slice(0, 8);

function AuditoriaPage() {
  const demo = useDemoMode();
  const [rows, setRows] = useState<AuditAttempt[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<PeriodValue>("30");
  const [track, setTrack] = useState<Track>("todos");
  const [kind, setKind] = useState<Kind>("todos");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortState>({ key: "fecha", dir: "desc" });
  const [page, setPage] = useState(0);
  const [abierto, setAbierto] = useState<string | null>(null);
  const days = Number(period);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    if (!cloudEnabled()) {
      // Modo demo: no hay base que consultar.
      setRows([]);
      setCargando(false);
      return;
    }
    try {
      const res = await adminAttemptsAudit({ data: { days, track, limit: 400 } });
      if ("error" in res) setError(res.error);
      else setRows(res.rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo consultar la auditoría.");
    }
    setCargando(false);
  }, [days, track]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (kind !== "todos" && r.kind !== kind) return false;
      if (!needle) return true;
      return (
        (r.nombre ?? "").toLowerCase().includes(needle) ||
        (r.email ?? "").toLowerCase().includes(needle) ||
        (r.titulo ?? "").toLowerCase().includes(needle)
      );
    });
  }, [rows, kind, q]);

  // Resumen global de las respuestas visibles, separado por ruta de estudio.
  const todas = useMemo(() => filtered.flatMap((r) => r.answers), [filtered]);
  const resumenCiaac = useMemo(() => agrupar(todas, "ciaac"), [todas]);
  const resumenLa = useMemo(() => agrupar(todas, "la"), [todas]);
  const aciertos = useMemo(
    () => todas.filter((a) => a.selectedIndex === a.correctIndex).length,
    [todas],
  );
  const pctGlobal = todas.length > 0 ? Math.round((aciertos * 100) / todas.length) : null;
  const estudiantes = useMemo(() => new Set(filtered.map((r) => r.userId)).size, [filtered]);

  const sorted = useMemo(() => {
    const dir = sort.dir === "asc" ? 1 : -1;
    return filtered.slice().sort((a, b) => {
      if (sort.key === "resultado") return (a.pct - b.pct) * dir;
      if (sort.key === "estudiante") return who(a).localeCompare(who(b), "es") * dir;
      return a.date.localeCompare(b.date) * dir;
    });
  }, [filtered, sort]);
  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages - 1);
  const visibles = sorted.slice(pageSafe * PAGE_SIZE, (pageSafe + 1) * PAGE_SIZE);
  const selected = abierto ? (rows.find((r) => rowKey(r) === abierto) ?? null) : null;
  const filtersActive = q !== "" || kind !== "todos" || track !== "todos";

  const columns: Column<AuditAttempt>[] = [
    {
      key: "estudiante",
      header: "Estudiante",
      sortable: true,
      cell: (r) => (
        <span className="adm-cell-main" style={{ maxWidth: 260 }}>
          <Avatar name={who(r)} size={30} />
          <span style={{ minWidth: 0 }}>
            <span className="adm-cell-title">{who(r)}</span>
            {r.email && r.nombre && <span className="adm-cell-sub">{r.email}</span>}
          </span>
        </span>
      ),
    },
    {
      key: "intento",
      header: "Intento",
      cell: (r) => (
        <span style={{ display: "block", maxWidth: 280 }}>
          <span className="adm-cell-title" style={{ fontWeight: 600 }} title={attemptTitle(r)}>
            {attemptTitle(r)}
          </span>
          <span className="adm-cell-sub">
            {r.kind === "sim" ? "Simulador" : "Cuestionario"} · {r.answers.length} respuestas
          </span>
        </span>
      ),
    },
    { key: "ruta", header: "Ruta", cell: (r) => <TrackPill track={r.track} /> },
    {
      key: "fecha",
      header: "Fecha",
      sortable: true,
      cell: (r) => (
        <span className="adm-num" title={fechaHora(r.date)}>
          {fechaCompacta(r.date)}
        </span>
      ),
    },
    {
      key: "resultado",
      header: "Resultado",
      sortable: true,
      width: 170,
      cell: (r) => <ScoreCell correct={r.correct} total={r.total} pct={r.pct} />,
    },
  ];

  return (
    <AdminShell
      title="Auditoría de cuestionarios"
      active="auditoria"
      maxWidth={1320}
      description="Qué respondió cada estudiante en cuestionarios y simuladores. CIAAC se agrupa por materia y Línea Aérea por manual y capítulo. Abre un intento para revisarlo pregunta por pregunta."
      actions={
        <Button icon="refresh" onClick={() => void cargar()} loading={cargando && !demo}>
          Actualizar
        </Button>
      }
    >
      <div className="adm-stack">
        {demo && (
          <Notice tone="info" title="Modo demo">
            La auditoría lee los intentos guardados en la base real. En esta demostración no hay
            conexión, así que no hay intentos que mostrar.
          </Notice>
        )}

        <div className="adm-filter-panel adm-x-fit">
          <div className="adm-toolbar">
            <SearchInput
              className="adm-grow"
              value={q}
              onChange={(v) => {
                setQ(v);
                setPage(0);
              }}
              placeholder="Buscar estudiante, correo o cuestionario"
              label="Buscar intentos"
            />
            <Segmented
              label="Periodo"
              value={period}
              onChange={(v) => {
                setPeriod(v);
                setPage(0);
              }}
              options={PERIOD_OPTIONS}
            />
          </div>
          <div className="adm-filter-extra">
            <Segmented
              label="Ruta de estudio"
              value={track}
              onChange={(v) => {
                setTrack(v);
                setPage(0);
              }}
              options={[
                { value: "todos", label: "Todas las rutas" },
                { value: "ciaac", label: "CIAAC", icon: "book" },
                { value: "la", label: "Línea Aérea", icon: "plane" },
              ]}
            />
            <Segmented
              label="Tipo de intento"
              value={kind}
              onChange={(v) => {
                setKind(v);
                setPage(0);
              }}
              options={[
                { value: "todos", label: "Todo" },
                { value: "quiz", label: "Cuestionarios" },
                { value: "sim", label: "Simuladores" },
              ]}
            />
          </div>
        </div>

        {error ? (
          <ErrorState
            title="No se pudo cargar la auditoría"
            detail={error}
            onRetry={() => void cargar()}
          />
        ) : (
          <>
            <KpiGrid compact>
              <KpiTile
                compact
                icon="doc"
                tone="gold"
                label="Intentos"
                value={demo ? "—" : cargando ? "…" : filtered.length.toLocaleString("es-MX")}
                hint={`En ${PERIOD_TEXT[period]}`}
              />
              <KpiTile
                compact
                icon="users"
                tone="info"
                label="Estudiantes"
                value={demo ? "—" : cargando ? "…" : estudiantes.toLocaleString("es-MX")}
                hint="Con al menos un intento"
              />
              <KpiTile
                compact
                icon="list"
                tone="neutral"
                label="Respuestas auditables"
                value={demo ? "—" : cargando ? "…" : todas.length.toLocaleString("es-MX")}
              />
              <KpiTile
                compact
                icon="target"
                tone={pctGlobal === null ? "neutral" : auditTone(pctGlobal)}
                label="Aciertos"
                value={cargando || pctGlobal === null ? "—" : `${pctGlobal}%`}
                hint={
                  pctGlobal === null
                    ? "Sin respuestas"
                    : `${aciertos.toLocaleString("es-MX")} de ${todas.length.toLocaleString("es-MX")}`
                }
              />
            </KpiGrid>

            <div className="adm-grid-2">
              <Panel
                icon="book"
                iconTone="gold"
                title="CIAAC"
                subtitle="Aciertos por materia en los intentos visibles."
              >
                {cargando ? (
                  <SkeletonRows rows={3} />
                ) : (
                  <BucketBars
                    buckets={resumenCiaac}
                    empty="Sin respuestas de CIAAC en este periodo"
                  />
                )}
              </Panel>
              <Panel
                icon="plane"
                iconTone="violet"
                title="Línea Aérea"
                subtitle="Aciertos por manual y capítulo en los intentos visibles."
              >
                {cargando ? (
                  <SkeletonRows rows={3} />
                ) : (
                  <BucketBars
                    buckets={resumenLa}
                    empty="Sin respuestas de Línea Aérea en este periodo"
                  />
                )}
              </Panel>
            </div>

            <div className="adm-result-line">
              <span aria-live="polite">
                <strong>{filtered.length.toLocaleString("es-MX")}</strong> intentos ·{" "}
                <strong>{todas.length.toLocaleString("es-MX")}</strong> respuestas auditables
              </span>
              {filtersActive && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setQ("");
                    setKind("todos");
                    setTrack("todos");
                    setPage(0);
                  }}
                >
                  Limpiar filtros
                </Button>
              )}
            </div>

            <div>
              <DataTable
                caption="Intentos de cuestionarios y simuladores"
                columns={columns}
                rows={visibles}
                rowKey={rowKey}
                sort={sort}
                onSort={(key) => {
                  setSort(nextSort(sort, key, key === "estudiante" ? "asc" : "desc"));
                  setPage(0);
                }}
                onRowClick={(r) => setAbierto(rowKey(r))}
                rowLabel={(r) => `Ver respuestas de ${who(r)} en ${attemptTitle(r)}`}
                selectedKey={abierto}
                loading={cargando && !demo}
                minWidth={880}
                empty={{
                  icon: "doc",
                  title: demo ? "Sin intentos en modo demo" : "No hay intentos con estos filtros",
                  text: demo
                    ? "Conecta la base para auditar cuestionarios y simuladores."
                    : filtersActive
                      ? "Prueba con otra búsqueda o quita los filtros."
                      : `Nadie respondió cuestionarios ni simuladores en ${PERIOD_TEXT[period]}.`,
                }}
                renderCard={(r) => (
                  <>
                    <div className="adm-card-row-head">
                      <span className="adm-cell-main">
                        <Avatar name={who(r)} size={32} />
                        <span style={{ minWidth: 0 }}>
                          <span className="adm-cell-title">{who(r)}</span>
                          <span className="adm-cell-sub" style={{ whiteSpace: "normal" }}>
                            {attemptTitle(r)}
                          </span>
                        </span>
                      </span>
                      <span className="adm-num" style={{ fontSize: 11.5 }}>
                        {fechaCompacta(r.date)}
                      </span>
                    </div>
                    <div className="adm-card-row-meta" style={{ alignItems: "center" }}>
                      <TrackPill track={r.track} />
                      <span style={{ flex: "1 1 140px" }}>
                        <ScoreCell correct={r.correct} total={r.total} pct={r.pct} />
                      </span>
                    </div>
                  </>
                )}
              />
              <Pager
                page={pageSafe}
                totalPages={totalPages}
                onPage={setPage}
                total={sorted.length}
                pageSize={PAGE_SIZE}
                noun="intentos"
              />
            </div>
          </>
        )}
      </div>

      <AttemptDrawer attempt={selected} onClose={() => setAbierto(null)} />
    </AdminShell>
  );
}
