/**
 * Expediente del estudiante (perfil admin → pestaña "Expediente").
 *
 * Todo lo que hizo el estudiante, cuándo, cuánto tiempo y con qué resultado,
 * organizado para navegar rápido:
 *  - barra fija con el estudiante, KPIs clave, periodo e índice de secciones;
 *  - Resumen · Tiempo por página · Línea de tiempo · Ejercicios (AON, Inglés,
 *    COMPASS, RTARI) · Cuestionarios y simuladores · Yaris · Bitácora;
 *  - un único cajón de detalle (anterior/siguiente, Esc) para cualquier registro.
 *
 * El estado navegable (sección, filtros, periodo y registro abierto) vive en
 * la URL (`nav` / `onNav`) para poder recargar o compartir la vista.
 */
import "./dossier.css";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  buildTimeline,
  dossierKpis,
  emptyDossier,
  filterTimeline,
  fmtSecs,
  fmtWhen,
  icaoTone,
  scoreTone,
  type DossierKind,
  type DossierNames,
  type StudentDossier as Dossier,
} from "@/lib/admin/dossier";
import { AON_EXERCISE_MAP } from "@/modules/aon/config";
import { ENGLISH_EXERCISE_MAP } from "@/modules/english/config";
import { COMPASS_MODULE_MAP } from "@/modules/compass/config";
import { LOGROS_POR_ID } from "@/lib/logros/catalog";
import { getClases, getMateriales, useStore } from "@/lib/store";
import {
  Button,
  EmptyState,
  ErrorState,
  KpiGrid,
  KpiTile,
  Notice,
  Panel,
  Segmented,
  SkeletonRows,
} from "../ui";
import { materiaName } from "../ui-extra-audit";
import { DossierDrawer } from "./DossierDrawer";
import {
  BitacoraPanel,
  DossierSection,
  ExercisesPanel,
  PageTime,
  QuizzesPanel,
  TimelinePanel,
  YarisPanel,
} from "./DossierSections";
import { KIND_ORDER, ScoreChip } from "./shared";
import type { DossierLoad } from "./use-student-dossier";
import { toDossierYaris, useYarisPages } from "./use-yaris-pages";

/* ───────────────────────── Navegación (URL) ───────────────────────── */

export interface DossierNav {
  /** Sección a la que saltar. */
  sec?: string;
  /** Tipos filtrados en la línea de tiempo, separados por coma. */
  f?: string;
  /** Registro abierto en el cajón. */
  item?: string;
  /** Periodo: 7 | 30 | 90 | 180 | todo. */
  p?: string;
}

export const DOSSIER_SECTIONS = [
  { id: "resumen", label: "Resumen" },
  { id: "paginas", label: "Tiempo por página" },
  { id: "timeline", label: "Línea de tiempo" },
  { id: "ejercicios", label: "Ejercicios" },
  { id: "cuestionarios", label: "Cuestionarios y simuladores" },
  { id: "yaris", label: "Yaris" },
  { id: "bitacora", label: "Bitácora" },
] as const;

type Period = "7" | "30" | "90" | "180" | "todo";
const PERIODS: { value: Period; label: string }[] = [
  { value: "7", label: "7 d" },
  { value: "30", label: "30 d" },
  { value: "90", label: "90 d" },
  { value: "180", label: "180 d" },
  { value: "todo", label: "Todo" },
];
const isPeriod = (v: unknown): v is Period => PERIODS.some((p) => p.value === v);

/* ───────────────────────── Contenedor con estados ───────────────────────── */

export function StudentDossier({
  load,
  onReload,
  userId,
  header,
  nav,
  onNav,
}: {
  load: DossierLoad;
  onReload: () => void;
  userId: string;
  /** Identidad compacta del estudiante para la barra fija. */
  header?: ReactNode;
  nav: DossierNav;
  onNav: (patch: Partial<DossierNav>) => void;
}) {
  if (load.status === "demo")
    return (
      <Panel>
        <EmptyState
          icon="cloud"
          title="El expediente necesita la nube"
          text="En modo demo (sin backend) no hay vistas de pantalla, sesiones ni historial sincronizado que leer. Conecta Supabase para ver todo lo que hizo cada estudiante."
        />
      </Panel>
    );
  if (load.status === "error")
    return (
      <Panel>
        <ErrorState title="No se pudo leer el expediente" detail={load.error} onRetry={onReload} />
      </Panel>
    );
  if (load.status === "idle" || (load.status === "loading" && !load.data))
    return (
      <Panel>
        <SkeletonRows rows={6} />
      </Panel>
    );
  return (
    <DossierView
      data={load.data!}
      userId={userId}
      refreshing={load.status === "loading"}
      onReload={onReload}
      header={header}
      nav={nav}
      onNav={onNav}
    />
  );
}

/* ───────────────────────── Nombres legibles ───────────────────────── */

/** Resolutores de nombres (ejercicios, módulos, materias, logros, clases…). */
export function useDossierNames(): DossierNames {
  const clases = useStore(getClases);
  const materiales = useStore(getMateriales);
  return useMemo(() => {
    const claseMap = new Map(clases.map((c) => [c.id, c.titulo]));
    const matMap = new Map(materiales.map((m) => [m.id, m.titulo]));
    return {
      aon: (id: string) => AON_EXERCISE_MAP[id as keyof typeof AON_EXERCISE_MAP]?.name,
      english: (id: string) => ENGLISH_EXERCISE_MAP[id as keyof typeof ENGLISH_EXERCISE_MAP]?.name,
      compass: (id: string) => COMPASS_MODULE_MAP[id as keyof typeof COMPASS_MODULE_MAP]?.nombre,
      materia: (slug: string) => materiaName(slug),
      logro: (id: string) => LOGROS_POR_ID.get(id)?.nombre,
      clase: (id: string) => claseMap.get(id),
      material: (id: string) => matMap.get(id),
    };
  }, [clases, materiales]);
}

/* ───────────────────────── Vista ───────────────────────── */

export function DossierView({
  data,
  userId,
  refreshing,
  onReload,
  header,
  nav,
  onNav,
}: {
  data: Dossier;
  userId: string;
  refreshing?: boolean;
  onReload?: () => void;
  header?: ReactNode;
  nav: DossierNav;
  onNav: (patch: Partial<DossierNav>) => void;
}) {
  const period: Period = isPeriod(nav.p) ? nav.p : "30";
  const sinceMs = period === "todo" ? null : Date.now() - Number(period) * 86400000;
  const kinds = useMemo(
    () =>
      new Set(
        (nav.f ?? "")
          .split(",")
          .filter((k): k is DossierKind => (KIND_ORDER as string[]).includes(k)),
      ),
    [nav.f],
  );

  const names = useDossierNames();

  /* Yaris: lista paginada + búsqueda en servidor */
  const yaris = useYarisPages(userId, true);
  const [yq, setYq] = useState("");
  const yarisSearch = useYarisPages(userId, yq.trim().length > 0, yq);

  const timeline = useMemo(
    () => buildTimeline({ ...data, yaris: yaris.rows.map(toDossierYaris) }, names),
    [data, yaris.rows, names],
  );
  const yarisEntries = useMemo(() => timeline.filter((e) => e.kind === "yaris"), [timeline]);
  const searchEntries = useMemo(
    () =>
      buildTimeline(
        { ...emptyDossier(userId, data.since), yaris: yarisSearch.rows.map(toDossierYaris) },
        names,
      ),
    [userId, data.since, yarisSearch.rows, names],
  );
  const inPeriod = useMemo(() => filterTimeline(timeline, { sinceMs }), [timeline, sinceMs]);
  const kpis = useMemo(() => dossierKpis(data, timeline, sinceMs), [data, timeline, sinceMs]);

  /* Cajón de detalle */
  const byId = useMemo(() => {
    const m = new Map(timeline.map((e) => [e.id, e]));
    for (const e of searchEntries) if (!m.has(e.id)) m.set(e.id, e);
    return m;
  }, [timeline, searchEntries]);
  const yarisRows = useMemo(
    () => new Map([...yaris.rows, ...yarisSearch.rows].map((r) => [`yaris-${r.id}`, r])),
    [yaris.rows, yarisSearch.rows],
  );
  const [ctx, setCtx] = useState<string[] | null>(null);
  const openEntry = byId.get(nav.item ?? "") ?? null;
  const ctxList = ctx && openEntry && ctx.includes(openEntry.id) ? ctx : inPeriod.map((e) => e.id);
  const open = useCallback(
    (id: string, list: string[]) => {
      setCtx(list);
      onNav({ item: id });
    },
    [onNav],
  );
  const go = useCallback((id: string) => onNav({ item: id }), [onNav]);
  const close = useCallback(() => {
    setCtx(null);
    onNav({ item: undefined });
  }, [onNav]);

  /* Índice de secciones */
  const [activeSec, setActiveSec] = useState<string>(nav.sec ?? "resumen");
  const jumped = useRef(false);
  // Tras un salto, el observador no debe "corregir" la sección mientras dura
  // el desplazamiento suave.
  const lockUntil = useRef(0);
  const jumpRef = useRef<HTMLElement | null>(null);
  const jump = (id: string) => {
    lockUntil.current = Date.now() + 1200;
    document.getElementById(`dx-sec-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveSec(id);
    onNav({ sec: id === "resumen" ? undefined : id });
  };
  useEffect(() => {
    if (jumped.current || !nav.sec) return;
    jumped.current = true;
    requestAnimationFrame(() =>
      document.getElementById(`dx-sec-${nav.sec}`)?.scrollIntoView({ block: "start" }),
    );
  }, [nav.sec]);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-dx-section]"));
    const obs = new IntersectionObserver(
      (items) => {
        const vis = items.filter((i) => i.isIntersecting);
        if (Date.now() < lockUntil.current) return;
        if (vis.length) setActiveSec(vis[0].target.getAttribute("data-dx-section") ?? "resumen");
      },
      { rootMargin: "-35% 0px -60% 0px" },
    );
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);
  // Mantiene visible el chip activo del índice (scroll horizontal en móvil).
  useEffect(() => {
    const nav = jumpRef.current;
    const btn = nav?.querySelector<HTMLElement>(`[data-sec="${activeSec}"]`);
    if (!nav || !btn) return;
    const left = btn.offsetLeft - nav.clientWidth / 2 + btn.offsetWidth / 2;
    nav.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
  }, [activeSec]);

  const secCount: Record<string, number | null> = {
    timeline: inPeriod.length,
    ejercicios: inPeriod.filter((e) => ["aon", "ingles", "compass", "rtari"].includes(e.kind))
      .length,
    cuestionarios: inPeriod.filter((e) => e.kind === "quiz" || e.kind === "sim").length,
    yaris: yaris.rows.length ? yaris.rows.length : null,
    bitacora: inPeriod.filter((e) => e.kind === "bitacora" || e.kind === "pathy").length,
  };

  // Alto real de la barra fija: los encabezados de día y las anclas se
  // colocan justo debajo de ella.
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stickyRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = stickyRef.current;
    const root = rootRef.current;
    if (!el || !root || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() =>
      root.style.setProperty("--adm-dx-sticky-h", `${el.offsetHeight}px`),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const truncated = Object.keys(data.truncated);
  const platformMs = kpis.engagedMs || kpis.screenMs;
  const selectedId = openEntry?.id ?? null;

  return (
    <div className="adm-dx" ref={rootRef}>
      {/* ───── Barra fija: estudiante, KPIs clave, periodo e índice ───── */}
      <div className="adm-dx-sticky" ref={stickyRef}>
        <div className="adm-dx-sticky-top">
          {header && <div className="adm-dx-who">{header}</div>}
          <dl className="adm-dx-mini">
            <div>
              <dt>Última actividad</dt>
              <dd>{fmtWhen(kpis.lastActivity)}</dd>
            </div>
            <div>
              <dt>Tiempo</dt>
              <dd>{platformMs ? fmtSecs(platformMs / 1000) : "—"}</dd>
            </div>
            <div>
              <dt>Cuestionarios</dt>
              <dd>
                <ScoreChip
                  text={kpis.quizAvg !== null ? `${kpis.quizAvg}%` : "—"}
                  tone={scoreTone(kpis.quizAvg)}
                />
              </dd>
            </div>
            <div>
              <dt>Simulador</dt>
              <dd>
                <ScoreChip
                  text={kpis.simBest !== null ? `${kpis.simBest}%` : "—"}
                  tone={scoreTone(kpis.simBest)}
                />
              </dd>
            </div>
            <div>
              <dt>RTARI</dt>
              <dd>
                <ScoreChip
                  text={kpis.rtariLast !== null ? `N${kpis.rtariLast}` : "—"}
                  tone={icaoTone(kpis.rtariLast)}
                />
              </dd>
            </div>
          </dl>
          <div className="adm-dx-period">
            <Segmented
              label="Periodo del expediente"
              options={PERIODS}
              value={period}
              onChange={(p) => onNav({ p: p === "30" ? undefined : p })}
            />
            {onReload && (
              <Button
                size="sm"
                variant="ghost"
                icon="refresh"
                onClick={onReload}
                loading={refreshing}
                aria-label="Actualizar expediente"
                title="Actualizar expediente"
              />
            )}
          </div>
        </div>
        <nav className="adm-dx-jump" aria-label="Secciones del expediente" ref={jumpRef}>
          {DOSSIER_SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              className="adm-dx-jump-btn"
              data-sec={s.id}
              aria-current={activeSec === s.id ? "location" : undefined}
              onClick={() => jump(s.id)}
            >
              {s.label}
              {typeof secCount[s.id] === "number" && (
                <span className="adm-dx-jump-count">{secCount[s.id]}</span>
              )}
            </button>
          ))}
        </nav>
      </div>

      <div className="adm-stack">
        <DossierSection id="resumen">
          {(data.errors.length > 0 || truncated.length > 0) && (
            <div style={{ marginBottom: 12 }}>
              <Notice tone="warn" title="Expediente parcial">
                {data.errors.length > 0 && <>No se pudo leer: {data.errors.join(" · ")}. </>}
                {truncated.length > 0 && (
                  <>
                    Se muestran los registros más recientes de:{" "}
                    {truncated.map((k) => `${k} (${data.truncated[k]} en total)`).join(", ")}.
                  </>
                )}
              </Notice>
            </div>
          )}
          <div className="adm-dx-kpis">
            <KpiGrid compact>
              <KpiTile
                compact
                icon="clock"
                tone="gold"
                label="Tiempo en plataforma"
                value={platformMs ? fmtSecs(platformMs / 1000) : "—"}
                hint={
                  kpis.studySec
                    ? `${fmtSecs(kpis.studySec)} de estudio registrado`
                    : "Con la pestaña visible"
                }
                spark={kpis.dailyMinutes}
                sparkLabel="Minutos por día, últimos 30 días"
              />
              <KpiTile
                compact
                icon="calendar"
                tone="info"
                label="Días activos"
                value={kpis.activeDays}
                hint={`${kpis.sessions} ${kpis.sessions === 1 ? "sesión" : "sesiones"} de navegación`}
              />
              <KpiTile
                compact
                icon="doc"
                tone={scoreTone(kpis.quizAvg)}
                label="Cuestionarios"
                value={kpis.quizAvg !== null ? `${kpis.quizAvg}%` : "—"}
                hint={`${kpis.quizCount} intentos · ${kpis.answered.toLocaleString("es-MX")} preguntas`}
                onClick={() => jump("cuestionarios")}
              />
              <KpiTile
                compact
                icon="sim"
                tone={scoreTone(kpis.simBest)}
                label="Simulador · mejor"
                value={kpis.simBest !== null ? `${kpis.simBest}%` : "—"}
                hint={`${kpis.simCount} simulacros${kpis.simAvg !== null ? ` · prom. ${kpis.simAvg}%` : ""}`}
                onClick={() => jump("cuestionarios")}
              />
              <KpiTile
                compact
                icon="brain"
                tone={scoreTone(kpis.aonAvg)}
                label="AON · promedio"
                value={kpis.aonAvg ?? "—"}
                hint={`${kpis.aonCount} sesiones`}
                onClick={() => jump("ejercicios")}
              />
              <KpiTile
                compact
                icon="radio"
                tone={scoreTone(kpis.englishAvg)}
                label="Inglés · promedio"
                value={kpis.englishAvg !== null ? `${kpis.englishAvg}%` : "—"}
                hint={`${kpis.englishCount} sesiones`}
                onClick={() => jump("ejercicios")}
              />
              <KpiTile
                compact
                icon="compass"
                tone={scoreTone(kpis.compassAvg)}
                label="COMPASS · promedio"
                value={kpis.compassAvg ?? "—"}
                hint={`${kpis.compassCount} sesiones`}
                onClick={() => jump("ejercicios")}
              />
              <KpiTile
                compact
                icon="headset"
                tone={icaoTone(kpis.rtariLast)}
                label="RTARI · nivel OACI"
                value={kpis.rtariLast ?? "—"}
                hint={`${kpis.rtariCount} entrevistas${kpis.rtariBest !== null ? ` · mejor ${kpis.rtariBest}` : ""}`}
                onClick={() => jump("ejercicios")}
              />
            </KpiGrid>
          </div>
        </DossierSection>

        <DossierSection id="paginas">
          <PageTime data={data} sinceMs={sinceMs} />
        </DossierSection>

        <DossierSection id="timeline">
          <TimelinePanel
            entries={timeline}
            sinceMs={sinceMs}
            kinds={kinds}
            onKinds={(k) =>
              onNav({ f: k.size ? KIND_ORDER.filter((x) => k.has(x)).join(",") : undefined })
            }
            onOpen={open}
            selectedId={selectedId}
            yaris={yaris}
          />
        </DossierSection>

        <DossierSection id="ejercicios">
          <ExercisesPanel entries={inPeriod} onOpen={open} selectedId={selectedId} />
        </DossierSection>

        <DossierSection id="cuestionarios">
          <QuizzesPanel data={data} entries={inPeriod} onOpen={open} selectedId={selectedId} />
        </DossierSection>

        <DossierSection id="yaris">
          <YarisPanel
            entries={yarisEntries}
            pages={yaris}
            search={{ entries: searchEntries, pages: yarisSearch }}
            q={yq}
            onQ={setYq}
            onOpen={open}
            selectedId={selectedId}
          />
        </DossierSection>

        <DossierSection id="bitacora">
          <BitacoraPanel entries={inPeriod} onOpen={open} selectedId={selectedId} />
        </DossierSection>
      </div>

      <DossierDrawer
        data={data}
        entry={openEntry}
        list={ctxList}
        onClose={close}
        onGo={go}
        yarisRow={openEntry ? (yarisRows.get(openEntry.id) ?? null) : null}
      />
    </div>
  );
}
