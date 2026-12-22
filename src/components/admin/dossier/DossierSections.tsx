/**
 * Secciones del expediente: tiempo por página, línea de tiempo, ejercicios
 * por módulo, cuestionarios y simuladores, Yaris y bitácora. Todas abren el
 * detalle en el mismo cajón (`onOpen(id, lista)`), así anterior/siguiente
 * recorre la lista desde la que se abrió.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/fp-icon";
import {
  clip,
  countByKind,
  dayLabel,
  DOSSIER_KIND_LABEL,
  exerciseRows,
  filterTimeline,
  fmtSecs,
  fmtWhen,
  groupByDay,
  icaoTone,
  pageStats,
  scoreTone,
  type DossierEntry,
  type DossierKind,
  type ExerciseRow,
  type PageStat,
  type StudentDossier,
} from "@/lib/admin/dossier";
import {
  Button,
  EmptyState,
  ErrorState,
  FilterChip,
  KpiGrid,
  KpiTile,
  Panel,
  Pill,
  SearchInput,
  Segmented,
  SkeletonRows,
} from "../ui";
import { agrupar, BucketBars, fechaCompacta, fechaHora, YarisTags } from "../ui-extra-audit";
import { adminYarisUsage, type YarisUsageSummary } from "@/lib/audit.functions";
import { adminRtariGrabaciones, type AdminRtariGrabacion } from "@/lib/admin.functions";
import { cloudEnabled } from "@/lib/store/cloud";
import { EntryButton, KIND_ORDER, KIND_VISUAL, ScoreChip } from "./shared";
import type { YarisPages } from "./use-yaris-pages";

export type OpenEntry = (id: string, list: string[]) => void;

const PAGE_SIZE = 60;

/** Contenedor de sección con ancla para el índice. */
export function DossierSection({ id, children }: { id: string; children: ReactNode }) {
  return (
    <section id={`dx-sec-${id}`} className="adm-dx-section" data-dx-section={id}>
      {children}
    </section>
  );
}

/* ───────────────────────── Tiempo por página ───────────────────────── */

type PageSort = "total" | "visits" | "avg" | "last";

export function PageTime({ data, sinceMs }: { data: StudentDossier; sinceMs: number | null }) {
  const [group, setGroup] = useState<"seccion" | "ruta">("seccion");
  const [sort, setSort] = useState<PageSort>("total");
  const [all, setAll] = useState(false);
  const views = useMemo(
    () => (sinceMs ? data.views.filter((v) => Date.parse(v.at) >= sinceMs) : data.views),
    [data.views, sinceMs],
  );
  const rows = useMemo(() => {
    const s = pageStats(views, group);
    const by: Record<PageSort, (a: PageStat, b: PageStat) => number> = {
      total: (a, b) => b.totalMs - a.totalMs,
      visits: (a, b) => b.visits - a.visits,
      avg: (a, b) => b.avgMs - a.avgMs,
      last: (a, b) => b.lastAt.localeCompare(a.lastAt),
    };
    return s.sort(by[sort]);
  }, [views, group, sort]);
  const max = Math.max(1, ...rows.map((r) => r.totalMs));
  const total = rows.reduce((a, r) => a + r.totalMs, 0);
  const shown = all ? rows : rows.slice(0, 10);

  const head = (key: PageSort, label: string) => (
    <button type="button" aria-pressed={sort === key} onClick={() => setSort(key)}>
      {label}
      {sort === key ? " ↓" : ""}
    </button>
  );

  return (
    <Panel
      icon="eye"
      iconTone="info"
      title="Tiempo por página"
      subtitle={
        views.length
          ? `${views.length.toLocaleString("es-MX")} vistas · ${fmtSecs(total / 1000)} en pantalla. Cada vista cuenta como máximo 90 min.`
          : "Pantallas que visitó y cuánto tiempo pasó en cada una."
      }
      actions={
        <Segmented
          label="Agrupar páginas"
          value={group}
          onChange={setGroup}
          options={[
            { value: "seccion", label: "Sección" },
            { value: "ruta", label: "Pantalla" },
          ]}
        />
      }
    >
      {rows.length === 0 ? (
        <EmptyState
          compact
          icon="eye"
          title="Sin vistas de pantalla en el periodo"
          text="El tiempo por página se registra desde que existe el tracker de actividad."
        />
      ) : (
        <>
          <div className="adm-dx-sortbar" role="group" aria-label="Ordenar páginas por">
            <span>Ordenar:</span>
            {(
              [
                ["total", "Tiempo"],
                ["visits", "Visitas"],
                ["avg", "Promedio"],
                ["last", "Reciente"],
              ] as const
            ).map(([k, l]) => (
              <FilterChip key={k} pressed={sort === k} onClick={() => setSort(k)}>
                {l}
              </FilterChip>
            ))}
          </div>
          <ul className="adm-dx-pages" aria-label="Tiempo por página">
            {/* Sin aria-hidden: los botones de orden son el único control de
                orden en escritorio y deben ser accesibles. */}
            <li className="adm-dx-page is-head">
              <span>Página</span>
              <span>Proporción</span>
              <span className="adm-dx-num">{head("total", "Total")}</span>
              <span className="adm-dx-num">{head("visits", "Visitas")}</span>
              <span className="adm-dx-num">{head("avg", "Promedio")}</span>
              <span className="adm-dx-num">{head("last", "Última")}</span>
            </li>
            {shown.map((r) => (
              <li key={r.key} className="adm-dx-page">
                <span className="adm-dx-page-name" title={r.paths.join("\n")}>
                  <strong>{r.name}</strong>
                  <small>
                    {r.paths[0]}
                    {r.paths.length > 1 ? ` +${r.paths.length - 1}` : ""}
                  </small>
                </span>
                <span
                  className="adm-dx-hbar"
                  role="img"
                  aria-label={`${Math.round((r.totalMs * 100) / Math.max(1, total))}% del tiempo`}
                >
                  <span style={{ width: `${(r.totalMs / max) * 100}%` }} />
                </span>
                <span className="adm-dx-num">
                  <span className="adm-dx-page-cell-label">Total </span>
                  <strong>{fmtSecs(r.totalMs / 1000)}</strong>
                </span>
                <span className="adm-dx-num">
                  <span className="adm-dx-page-cell-label">Visitas </span>
                  {r.visits}
                </span>
                <span className="adm-dx-num">
                  <span className="adm-dx-page-cell-label">Prom. </span>
                  {fmtSecs(r.avgMs / 1000)}
                </span>
                <span className="adm-dx-num" title={new Date(r.lastAt).toLocaleString("es-MX")}>
                  <span className="adm-dx-page-cell-label">Última </span>
                  {fmtWhen(r.lastAt)}
                </span>
              </li>
            ))}
          </ul>
          {rows.length > 10 && (
            <div className="adm-dx-more">
              <Button size="sm" variant="ghost" onClick={() => setAll((v) => !v)}>
                {all ? "Ver menos" : `Ver las ${rows.length} páginas`}
              </Button>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}

/* ───────────────────────── Línea de tiempo ───────────────────────── */

export function TimelinePanel({
  entries,
  sinceMs,
  kinds,
  onKinds,
  onOpen,
  selectedId,
  yaris,
}: {
  entries: DossierEntry[];
  sinceMs: number | null;
  kinds: Set<DossierKind>;
  onKinds: (k: Set<DossierKind>) => void;
  onOpen: OpenEntry;
  selectedId: string | null;
  yaris: YarisPages;
}) {
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const inPeriod = useMemo(() => filterTimeline(entries, { sinceMs }), [entries, sinceMs]);
  const counts = useMemo(() => countByKind(inPeriod), [inPeriod]);
  const filtered = useMemo(() => filterTimeline(inPeriod, { kinds, q }), [inPeriod, kinds, q]);
  const ids = useMemo(() => filtered.map((e) => e.id), [filtered]);
  const visible = filtered.slice(0, limit);
  const days = groupByDay(visible);
  const allOpen = collapsed.size === 0;

  const toggleKind = (k: DossierKind) => {
    setLimit(PAGE_SIZE);
    const next = new Set(kinds);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    onKinds(next);
  };
  const toggleDay = (day: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });

  const yarisOnlyMore =
    yaris.hasMore && (kinds.size === 0 || kinds.has("yaris")) && filtered.length <= limit;

  return (
    <Panel
      icon="list"
      iconTone="gold"
      title="Línea de tiempo"
      subtitle="Todo lo que hizo, del más reciente al más antiguo. Abre cualquier registro para ver el detalle."
      actions={
        days.length > 1 && (
          <Button
            size="sm"
            variant="ghost"
            icon={allOpen ? "chevU" : "chevD"}
            onClick={() => setCollapsed(allOpen ? new Set(days.map((d) => d.day)) : new Set())}
          >
            {allOpen ? "Contraer días" : "Expandir días"}
          </Button>
        )
      }
    >
      <div className="adm-stack" style={{ gap: 12 }}>
        <SearchInput
          value={q}
          onChange={(v) => {
            setQ(v);
            setLimit(PAGE_SIZE);
          }}
          label="Buscar en la línea de tiempo"
          placeholder="Buscar: materia, ejercicio, pantalla, lo que dijo o escribió…"
          shortcut={false}
        />
        <div className="adm-dx-filters" role="group" aria-label="Filtrar por tipo de actividad">
          <FilterChip
            pressed={kinds.size === 0}
            onClick={() => onKinds(new Set())}
            count={inPeriod.length}
          >
            Todo
          </FilterChip>
          {KIND_ORDER.filter((k) => counts[k] || kinds.has(k)).map((k) => (
            <FilterChip
              key={k}
              pressed={kinds.has(k)}
              onClick={() => toggleKind(k)}
              count={counts[k] ?? 0}
              icon={KIND_VISUAL[k].icon}
            >
              {DOSSIER_KIND_LABEL[k]}
            </FilterChip>
          ))}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon="search"
            title={inPeriod.length === 0 ? "Sin actividad en este periodo" : "Nada coincide"}
            text={
              inPeriod.length === 0
                ? "Prueba con un periodo más largo."
                : "Quita filtros o cambia la búsqueda."
            }
          />
        ) : (
          <div>
            <p className="adm-dx-count" aria-live="polite">
              {filtered.length.toLocaleString("es-MX")} registros
              {filtered.length > visible.length ? ` · mostrando ${visible.length}` : ""}
            </p>
            {days.map((g) => {
              const isOpen = !collapsed.has(g.day);
              const kindsOfDay = countByKind(g.entries);
              return (
                <section key={g.day} className="adm-dx-day">
                  <h3 className="adm-dx-day-h">
                    <button
                      type="button"
                      className="adm-dx-day-head"
                      aria-expanded={isOpen}
                      aria-controls={`dx-day-${g.day}`}
                      onClick={() => toggleDay(g.day)}
                    >
                      <Icon n={isOpen ? "chevD" : "chevR"} size={14} />
                      <span className="adm-dx-day-title">{dayLabel(g.day)}</span>
                      <span className="adm-dx-day-kinds" aria-hidden="true">
                        {KIND_ORDER.filter((k) => kindsOfDay[k])
                          .slice(0, 6)
                          .map((k) => (
                            <span
                              key={k}
                              className={`adm-dx-day-kind adm-tone-${KIND_VISUAL[k].tone}`}
                            >
                              <Icon n={KIND_VISUAL[k].icon} size={11} />
                              {kindsOfDay[k]}
                            </span>
                          ))}
                      </span>
                      <span className="adm-dx-day-meta">
                        {g.entries.length} {g.entries.length === 1 ? "registro" : "registros"}
                        {g.totalSec > 0 ? ` · ${fmtSecs(g.totalSec)}` : ""}
                      </span>
                    </button>
                  </h3>
                  {isOpen && (
                    <ul className="adm-dx-entries" id={`dx-day-${g.day}`}>
                      {g.entries.map((e) => (
                        <li key={e.id} className="adm-dx-entry">
                          <EntryButton
                            e={e}
                            when="time"
                            selected={selectedId === e.id}
                            onOpen={(id) => onOpen(id, ids)}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
            {(filtered.length > limit || yarisOnlyMore) && (
              <div className="adm-dx-more">
                {filtered.length > limit ? (
                  <Button size="sm" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
                    Mostrar más ({(filtered.length - limit).toLocaleString("es-MX")} restantes)
                  </Button>
                ) : (
                  <Button size="sm" loading={yaris.loadingMore} onClick={yaris.loadMore}>
                    Cargar conversaciones de Yaris más antiguas
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

/* ───────────────────────── Ejercicios por módulo ───────────────────────── */

function Sparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return <span className="adm-dx-spark is-empty" aria-hidden="true" />;
  const w = 96;
  const h = 26;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(1, max - min);
  const pts = values.map((v, i) => [
    (i / (values.length - 1)) * (w - 4) + 2,
    h - 3 - ((v - min) / span) * (h - 6),
  ]);
  const last = pts[pts.length - 1];
  return (
    <svg className="adm-dx-spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img">
      <title>{label}</title>
      <polyline
        points={pts.map((p) => p.join(",")).join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={last[0]} cy={last[1]} r="2.6" fill="currentColor" />
    </svg>
  );
}

function scoreFmt(kind: DossierKind, v: number | null): string | null {
  if (v === null) return null;
  if (kind === "rtari") return `N${v}`;
  if (kind === "aon" || kind === "compass") return String(Math.round(v));
  return `${Math.round(v)}%`;
}
const toneFor = (kind: DossierKind, v: number | null) =>
  kind === "rtari" ? icaoTone(v) : scoreTone(v);

function ExerciseList({
  rows,
  onOpen,
  selectedId,
  emptyText,
}: {
  rows: ExerciseRow[];
  onOpen: OpenEntry;
  selectedId: string | null;
  emptyText: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  if (rows.length === 0) return <EmptyState compact icon="target" title={emptyText} />;
  return (
    <ul className="adm-dx-ex-list">
      {rows.map((r) => {
        const isOpen = open === r.key;
        const ids = r.attempts.map((a) => a.id);
        const attempts = showAll && isOpen ? r.attempts : r.attempts.slice(0, 12);
        const trendTone =
          r.trend === null
            ? "neutral"
            : r.trend > 2
              ? "success"
              : r.trend < -2
                ? "danger"
                : "neutral";
        return (
          <li key={r.key} className={`adm-dx-ex${isOpen ? " is-open" : ""}`}>
            <button
              type="button"
              className="adm-dx-ex-btn"
              aria-expanded={isOpen}
              aria-controls={`dx-ex-${r.key}`}
              onClick={() => {
                setOpen(isOpen ? null : r.key);
                setShowAll(false);
              }}
            >
              <span className="adm-dx-ex-name">
                <strong>{r.label}</strong>
                <small>
                  {r.count} {r.count === 1 ? "intento" : "intentos"} · último {fmtWhen(r.lastAt)}
                </small>
              </span>
              <span className={`adm-dx-ex-trend adm-tone-${toneFor(r.kind, r.last)}`}>
                <Sparkline
                  values={r.series}
                  label={`Evolución: ${r.series.map((v) => scoreFmt(r.kind, v)).join(", ")}`}
                />
              </span>
              <span className="adm-dx-ex-stats">
                <span className="adm-dx-ex-stat">
                  <small>Último</small>
                  <ScoreChip
                    text={scoreFmt(r.kind, r.last) ?? "—"}
                    tone={toneFor(r.kind, r.last)}
                  />
                </span>
                <span className="adm-dx-ex-stat">
                  <small>Mejor</small>
                  <ScoreChip
                    text={scoreFmt(r.kind, r.best) ?? "—"}
                    tone={toneFor(r.kind, r.best)}
                  />
                </span>
                <span className="adm-dx-ex-stat">
                  <small>Prom.</small>
                  <ScoreChip text={scoreFmt(r.kind, r.avg) ?? "—"} tone={toneFor(r.kind, r.avg)} />
                </span>
                {r.trend !== null && (
                  <span
                    className={`adm-dx-ex-delta adm-tone-${trendTone}`}
                    title="Último intento frente al promedio de los anteriores"
                  >
                    <Icon n={r.trend >= 0 ? "arrowUp" : "arrowDown"} size={11} />
                    {Math.abs(Math.round(r.trend))}
                  </span>
                )}
              </span>
              <Icon n={isOpen ? "chevU" : "chevD"} size={14} />
            </button>
            {isOpen && (
              <ul className="adm-dx-entries is-nested" id={`dx-ex-${r.key}`}>
                {attempts.map((a) => (
                  <li key={a.id} className="adm-dx-entry">
                    <EntryButton
                      e={a}
                      selected={selectedId === a.id}
                      onOpen={(id) => onOpen(id, ids)}
                    />
                  </li>
                ))}
                {r.attempts.length > attempts.length && (
                  <li className="adm-dx-more">
                    <Button size="sm" variant="ghost" onClick={() => setShowAll(true)}>
                      Ver los {r.attempts.length} intentos
                    </Button>
                  </li>
                )}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

type ExModule = "aon" | "ingles" | "compass" | "rtari";
const EX_MODULES: { id: ExModule; label: string }[] = [
  { id: "aon", label: "AON" },
  { id: "ingles", label: "Inglés" },
  { id: "compass", label: "COMPASS" },
  { id: "rtari", label: "RTARI" },
];

/**
 * Minutos hablados y costo real de voz de las entrevistas RTARI (todo el
 * historial), con `adminRtariGrabaciones`. Es opcional: si falla, no se muestra.
 */
function RtariVoiceKpis({ userId }: { userId: string }) {
  const [rows, setRows] = useState<AdminRtariGrabacion[] | null>(null);
  useEffect(() => {
    let alive = true;
    setRows(null);
    if (!cloudEnabled()) return;
    void adminRtariGrabaciones({ data: { userId } })
      .then((r) => {
        if (alive && !("error" in r)) setRows(r);
      })
      .catch(() => {
        /* opcional */
      });
    return () => {
      alive = false;
    };
  }, [userId]);
  if (!rows || rows.length === 0) return null;
  const minutos = rows.reduce((a, f) => a + f.duration_sec, 0) / 60;
  const costo = rows.reduce((a, f) => a + (f.cost_usd ?? 0), 0);
  return (
    <div className="adm-dx-subkpis" aria-label="Uso de voz RTARI (todo el historial)">
      <KpiGrid compact>
        <KpiTile
          compact
          icon="audio"
          tone="gold"
          label="Prácticas grabadas"
          value={rows.length}
          hint="Todo el historial"
        />
        <KpiTile
          compact
          icon="timer"
          tone="info"
          label="Minutos hablados"
          value={minutos.toFixed(1)}
        />
        <KpiTile
          compact
          icon="stats"
          tone="neutral"
          label="Costo de voz (entrevistas)"
          value={costo > 0 ? `US$${costo.toFixed(2)}` : "—"}
          hint={costo > 0 ? undefined : "Sin registro"}
        />
      </KpiGrid>
    </div>
  );
}

export function ExercisesPanel({
  userId,
  entries,
  onOpen,
  selectedId,
}: {
  userId: string;
  entries: DossierEntry[];
  onOpen: OpenEntry;
  selectedId: string | null;
}) {
  const counts = useMemo(() => countByKind(entries), [entries]);
  const first = EX_MODULES.find((m) => counts[m.id])?.id ?? "aon";
  const [mod, setMod] = useState<ExModule>(first);
  const rows = useMemo(() => exerciseRows(entries, [mod]), [entries, mod]);
  return (
    <Panel
      icon="brain"
      iconTone="gold"
      title="Ejercicios"
      subtitle="Por ejercicio: intentos, último, mejor y promedio, con su evolución. Abre uno para ver cada intento."
      actions={
        <Segmented
          label="Módulo"
          value={mod}
          onChange={setMod}
          options={EX_MODULES.map((m) => ({
            value: m.id,
            label: m.label,
            count: counts[m.id] ?? 0,
          }))}
        />
      }
    >
      {mod === "rtari" && <RtariVoiceKpis userId={userId} />}
      <ExerciseList
        key={mod}
        rows={rows}
        onOpen={onOpen}
        selectedId={selectedId}
        emptyText={`Sin sesiones de ${EX_MODULES.find((m) => m.id === mod)?.label} en este periodo`}
      />
    </Panel>
  );
}

/* ───────────────────────── Cuestionarios y simuladores ───────────────────────── */

export function QuizzesPanel({
  data,
  entries,
  onOpen,
  selectedId,
}: {
  data: StudentDossier;
  entries: DossierEntry[];
  onOpen: OpenEntry;
  selectedId: string | null;
}) {
  const rows = useMemo(() => exerciseRows(entries, ["sim", "quiz"]), [entries]);
  const ids = useMemo(
    () => new Set(entries.filter((e) => e.kind === "quiz" || e.kind === "sim").map((e) => e.id)),
    [entries],
  );
  const answers = useMemo(
    () =>
      [
        ...data.quizzes.filter((q) => ids.has(`quiz-${q.id}`)),
        ...data.sims.filter((s) => ids.has(`sim-${s.id}`)),
      ].flatMap((a) => a.answers ?? []),
    [data.quizzes, data.sims, ids],
  );
  const [view, setView] = useState<"intentos" | "materias">("intentos");
  return (
    <Panel
      icon="doc"
      iconTone="gold"
      title="Cuestionarios y simuladores"
      subtitle={`${ids.size} intentos · ${answers.length.toLocaleString("es-MX")} respuestas auditables en el periodo.`}
      actions={
        <Segmented
          label="Vista"
          value={view}
          onChange={setView}
          options={[
            { value: "intentos", label: "Intentos" },
            { value: "materias", label: "Por materia" },
          ]}
        />
      }
    >
      {view === "intentos" ? (
        <ExerciseList
          rows={rows}
          onOpen={onOpen}
          selectedId={selectedId}
          emptyText="Sin cuestionarios ni simuladores en este periodo"
        />
      ) : (
        <div className="adm-grid-2">
          <div>
            <p className="adm-dx-eyebrow">CIAAC · por materia</p>
            <BucketBars buckets={agrupar(answers, "ciaac")} empty="Sin respuestas de CIAAC" />
          </div>
          <div>
            <p className="adm-dx-eyebrow">Línea Aérea · por capítulo</p>
            <BucketBars buckets={agrupar(answers, "la")} empty="Sin respuestas de Línea Aérea" />
          </div>
        </div>
      )}
    </Panel>
  );
}

/* ───────────────────────── Yaris ───────────────────────── */

/**
 * Resumen de uso de Yaris en el periodo (`adminYarisUsage`): intercambios,
 * llamadas al modelo, modo socrático, tokens, errores, último uso y uso por
 * sección. Es opcional: sin él se muestra solo la lista de conversaciones.
 */
function YarisUsageKpis({ userId, days }: { userId: string; days: number }) {
  const [sum, setSum] = useState<YarisUsageSummary | null>(null);
  useEffect(() => {
    let alive = true;
    setSum(null);
    if (!cloudEnabled()) return;
    void adminYarisUsage({ data: { userId, days } })
      .then((res) => {
        if (alive && !("error" in res)) setSum(res);
      })
      .catch(() => {
        /* opcional */
      });
    return () => {
      alive = false;
    };
  }, [userId, days]);
  if (!sum) return null;
  return (
    <div className="adm-dx-subkpis" aria-label="Resumen de uso de Yaris en el periodo">
      <KpiGrid compact>
        <KpiTile compact icon="chat" tone="gold" label="Intercambios" value={sum.conversaciones} />
        <KpiTile compact icon="bolt" tone="info" label="Llamadas al modelo" value={sum.llamadas} />
        <KpiTile
          compact
          icon="lightbulb"
          tone="gold"
          label="Modo socrático"
          value={sum.socratico}
        />
        <KpiTile
          compact
          icon="stats"
          tone="neutral"
          label="Tokens"
          value={sum.tokens.toLocaleString("es-MX")}
        />
        <KpiTile
          compact
          icon="alert"
          tone={sum.errores > 0 ? "danger" : "success"}
          label="Errores"
          value={sum.errores}
        />
        <KpiTile
          compact
          icon="clock"
          tone="neutral"
          label="Último uso"
          value={
            <span style={{ fontSize: 15 }}>{sum.ultimo ? fechaCompacta(sum.ultimo) : "—"}</span>
          }
          title={sum.ultimo ? fechaHora(sum.ultimo) : undefined}
        />
      </KpiGrid>
      {sum.porSeccion.length > 0 && (
        <div
          className="adm-toolbar-row"
          style={{ gap: 6, marginTop: 10 }}
          aria-label="Uso por sección"
        >
          {sum.porSeccion.map((x) => (
            <Pill key={x.seccion} size="sm" tone="neutral">
              {x.seccion} · <span className="adm-num">{x.total}</span>
            </Pill>
          ))}
        </div>
      )}
      {sum.sinTranscripcion > 0 && (
        <p className="adm-muted" style={{ fontSize: 12.5, marginTop: 8 }}>
          {sum.sinTranscripcion} usos de IA sin transcripción (anteriores a la bitácora o de
          análisis de Pathy).
        </p>
      )}
    </div>
  );
}

export function YarisPanel({
  userId,
  usageDays,
  entries,
  pages,
  search,
  q,
  onQ,
  onOpen,
  selectedId,
}: {
  userId: string;
  /** Ventana del resumen de uso (sigue el periodo del expediente). */
  usageDays: number;
  /** Entradas de Yaris de la lista paginada (sin búsqueda). */
  entries: DossierEntry[];
  pages: YarisPages;
  /** Resultado de la búsqueda en servidor (cuando `q` no está vacío). */
  search: { entries: DossierEntry[]; pages: YarisPages };
  q: string;
  onQ: (v: string) => void;
  onOpen: OpenEntry;
  selectedId: string | null;
}) {
  const active = q.trim() ? search : { entries, pages };
  const ids = active.entries.map((e) => e.id);
  const rowsById = useMemo(
    () => new Map(active.pages.rows.map((r) => [`yaris-${r.id}`, r])),
    [active.pages.rows],
  );
  return (
    <Panel
      icon="chat"
      iconTone="info"
      title="Conversaciones con Yaris"
      subtitle="Qué preguntó y qué le respondió la tutora. Se cargan por páginas, de la más reciente a la más antigua."
    >
      <div className="adm-stack" style={{ gap: 12 }}>
        <YarisUsageKpis userId={userId} days={usageDays} />
        <SearchInput
          value={q}
          onChange={onQ}
          label="Buscar en conversaciones con Yaris"
          placeholder="Buscar en preguntas y respuestas (todo el historial)…"
          shortcut={false}
        />
        {active.pages.status === "demo" ? (
          <EmptyState compact icon="cloud" title="Sin conversaciones en modo demo" />
        ) : active.pages.status === "error" ? (
          <ErrorState
            title="No se pudieron leer las conversaciones"
            detail={active.pages.error ?? ""}
          />
        ) : active.pages.status === "loading" ? (
          <SkeletonRows rows={4} />
        ) : active.entries.length === 0 ? (
          <EmptyState
            compact
            icon="chat"
            title={q.trim() ? "Ninguna conversación coincide" : "No ha usado Yaris"}
          />
        ) : (
          <>
            <ul className="adm-dx-entries is-plain">
              {active.entries.map((e) => {
                const row = rowsById.get(e.id);
                return (
                  <li key={e.id} className="adm-dx-entry">
                    <EntryButton
                      e={e}
                      selected={selectedId === e.id}
                      onOpen={(id) => onOpen(id, ids)}
                    />
                    {row && (
                      <span className="adm-dx-yaris-tags">
                        {/* La materia ya va en el subtítulo de la fila. */}
                        <YarisTags row={row} withMateria={false} />
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            {active.pages.hasMore && (
              <div className="adm-dx-more">
                <Button
                  size="sm"
                  loading={active.pages.loadingMore}
                  onClick={active.pages.loadMore}
                >
                  Cargar conversaciones más antiguas
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}

/* ───────────────────────── Bitácora ───────────────────────── */

export function BitacoraPanel({
  entries,
  onOpen,
  selectedId,
}: {
  entries: DossierEntry[];
  onOpen: OpenEntry;
  selectedId: string | null;
}) {
  const list = entries.filter((e) => e.kind === "bitacora" || e.kind === "pathy");
  const ids = list.map((e) => e.id);
  const [limit, setLimit] = useState(20);
  return (
    <Panel
      icon="pencil"
      iconTone="violet"
      title="Bitácora e informes de Pathy"
      subtitle="Cómo se sentía, lo que escribió y lo que le respondió Pathy."
    >
      {list.length === 0 ? (
        <EmptyState compact icon="pencil" title="Sin entradas de bitácora en este periodo" />
      ) : (
        <>
          <ul className="adm-dx-entries is-plain">
            {list.slice(0, limit).map((e) => {
              // Lo que escribió, visible sin abrir el cajón.
              const text = e.detail.kind === "bitacora" ? e.detail.rec.text?.trim() : "";
              return (
                <li key={e.id} className="adm-dx-entry">
                  <EntryButton
                    e={e}
                    selected={selectedId === e.id}
                    onOpen={(id) => onOpen(id, ids)}
                  />
                  {text && <p className="adm-dx-excerpt">“{clip(text, 280)}”</p>}
                </li>
              );
            })}
          </ul>
          {list.length > limit && (
            <div className="adm-dx-more">
              <Button size="sm" variant="ghost" onClick={() => setLimit((n) => n + 20)}>
                Ver más ({list.length - limit})
              </Button>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
