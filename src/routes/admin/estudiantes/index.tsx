/** Panel Admin — Lista de estudiantes (PRD 9.3): búsqueda, filtros por plan y vista rápida. */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import {
  AdminShell,
  Flash,
  fmtDate,
  generalStateColor,
  timeAgo,
  useFlash,
} from "@/components/admin/AdminShell";
import {
  Avatar,
  Button,
  buttonClass,
  ConfirmDialog,
  DataTable,
  DescriptionList,
  Drawer,
  DrawerSection,
  FilterChip,
  KpiGrid,
  KpiTile,
  Meter,
  Notice,
  Pager,
  Pill,
  SearchInput,
  Segmented,
  SelectInput,
  SortControl,
  useLocalPref,
  type Column,
} from "@/components/admin/ui";
import {
  applyPlanChange,
  daysLeftText,
  PlanAccessFields,
  SegmentBadge,
  StripeFields,
  useCommunityDirectory,
  WarningsNotice,
} from "@/components/admin/StudentPanels";
import {
  subsNotice,
  useAdminSubscriptions,
  type AdminSubscriptions,
} from "@/components/admin/use-admin-subscriptions";
import {
  classifyStudent,
  compareStudents,
  matchesSearch,
  SEGMENT_FILTERS,
  SEGMENT_LABEL,
  SORT_LABEL,
  type StudentClassification,
  type StudentSegment,
  type StudentSortKey,
} from "@/lib/admin/student-status";
import { daysLeftTone, shortDate, type AdminTone } from "@/lib/admin/admin-presentation";
import {
  courseProgress,
  estimatedReadiness,
  getQuizAttempts,
  getSimAttempts,
  getStreak,
  getUsers,
  isStudentActive,
  materiaPerformance,
  MATERIAS_DEF,
  planLabel,
  studentGeneralState,
  useStoreVersion,
  type User,
} from "@/lib/store";
import { PLANES, planById, planIdDe, type PlanId } from "@/lib/pricing";
import { StripeCancelOption, useStripeCancel } from "@/components/admin/StripeCancelOption";
import { AccessActionsMenu, useAccessActions } from "@/components/admin/AccessActions";
import type { AdminComunidadFila } from "@/lib/fp/fp.functions";
import { fpFormat } from "@/lib/fp/shared";
import { Callsign, Insignia } from "@/components/comunidad/pieces";

type SegFilter = StudentSegment | "todos" | "pro";

interface ListSearch {
  q?: string;
  seg?: SegFilter;
  orden?: StudentSortKey;
  dir?: "asc" | "desc";
  /** Enlaces desde Hoy: abre con "Solo inactivos" / "CIAAC en 30 días" ya marcados. */
  inactivos?: boolean;
  ciaac?: boolean;
}

const flag = (v: unknown): boolean | undefined =>
  v === true || v === 1 || v === "1" || v === "true" ? true : undefined;

const SEG_VALUES = new Set(SEGMENT_FILTERS.map((f) => f.value));
const SORT_VALUES = new Set(Object.keys(SORT_LABEL));

export const Route = createFileRoute("/admin/estudiantes/")({
  component: AdminEstudiantesPage,
  validateSearch: (s: Record<string, unknown>): ListSearch => ({
    q: typeof s.q === "string" && s.q ? s.q : undefined,
    seg:
      typeof s.seg === "string" && SEG_VALUES.has(s.seg as SegFilter)
        ? (s.seg as SegFilter)
        : undefined,
    orden:
      typeof s.orden === "string" && SORT_VALUES.has(s.orden)
        ? (s.orden as StudentSortKey)
        : undefined,
    dir: s.dir === "asc" || s.dir === "desc" ? s.dir : undefined,
    inactivos: flag(s.inactivos),
    ciaac: flag(s.ciaac),
  }),
});

const PAGE_SIZE = 25;

interface Row {
  u: User;
  k: StudentClassification;
  com: AdminComunidadFila | null;
}

/** Dirección natural de cada orden: fechas recientes primero, vencimientos próximos primero. */
const DEFAULT_DIR: Record<StudentSortKey, "asc" | "desc"> = {
  actividad: "desc",
  registro: "desc",
  vencimiento: "asc",
  nombre: "asc",
};

/** Riel de segmentos: también son los filtros. Orden = lectura natural de "quién paga". */
const RAIL: {
  value: SegFilter;
  label: string;
  tone: AdminTone;
  icon: Parameters<typeof KpiTile>[0]["icon"];
}[] = [
  { value: "todos", label: "Todos", tone: "neutral", icon: "users" },
  { value: "pro", label: "Con Pro hoy", tone: "success", icon: "star" },
  { value: "pro_stripe", label: SEGMENT_LABEL.pro_stripe, tone: "success", icon: "check" },
  { value: "pro_admin", label: SEGMENT_LABEL.pro_admin, tone: "gold", icon: "shield" },
  { value: "pro_sin_verificar", label: "Pro sin verificar", tone: "warning", icon: "alert" },
  { value: "prueba_activa", label: "Prueba 14FLYFREE", tone: "violet", icon: "spark" },
  { value: "prueba_vencida", label: SEGMENT_LABEL.prueba_vencida, tone: "warning", icon: "clock" },
  {
    value: "cancelado_vencido",
    label: SEGMENT_LABEL.cancelado_vencido,
    tone: "danger",
    icon: "close",
  },
  { value: "basica", label: SEGMENT_LABEL.basica, tone: "neutral", icon: "user" },
];

const COMUNIDAD_LABEL: Record<string, string> = {
  anonimos: "Anónimos (indicativo)",
  nombre: "Muestran su nombre",
  sin: "Sin perfil de Comunidad",
};

function AdminEstudiantesPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/admin/estudiantes/" });
  const version = useStoreVersion();
  const subs = useAdminSubscriptions();
  const community = useCommunityDirectory();
  const { flash, showFlash } = useFlash();
  // Menú "⋯" de cada fila: mismas acciones de acceso que Vencimientos y el Perfil.
  const access = useAccessActions({
    subs,
    onFlash: showFlash,
    origin: "desde la lista de estudiantes",
  });
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [density, setDensity] = useLocalPref<"comodo" | "compacto">("fp-admin-density", "comodo");

  // La búsqueda responde al instante; la URL (para volver con los mismos
  // filtros desde el perfil) se actualiza sin crear historial.
  const [query, setQuery] = useState(search.q ?? "");
  const seg: SegFilter = search.seg ?? "todos";
  const orden: StudentSortKey = search.orden ?? "actividad";
  const dir = search.dir ?? DEFAULT_DIR[orden];
  const setSearch = useCallback(
    (patch: Partial<ListSearch>) =>
      void navigate({ search: (prev: ListSearch) => ({ ...prev, ...patch }), replace: true }),
    [navigate],
  );
  useEffect(() => {
    const t = window.setTimeout(() => setSearch({ q: query.trim() || undefined }), 250);
    return () => window.clearTimeout(t);
  }, [query, setSearch]);

  const [showMore, setShowMore] = useState(search.inactivos === true || search.ciaac === true);
  const [fMateriaDebil, setFMateriaDebil] = useState("todas");
  const [fVisibilidad, setFVisibilidad] = useState("todas");
  const [soloInactivos, setSoloInactivos] = useState(search.inactivos === true);
  const [proxCiaac, setProxCiaac] = useState(search.ciaac === true);
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);

  const rows: Row[] = useMemo(() => {
    const now = Date.now();
    const seen = new Set<string>();
    return getUsers()
      .filter((u) => u.role === "student" && !seen.has(u.id) && seen.add(u.id))
      .map((u) => ({
        u,
        k: classifyStudent(u, subs.subs ? (subs.subs.get(u.id) ?? null) : undefined, now),
        com: community.rows.get(u.id) ?? null,
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, subs.subs, community.rows]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { todos: rows.length, pro: 0 };
    for (const r of rows) {
      c[r.k.segment] = (c[r.k.segment] ?? 0) + 1;
      if (r.k.isPro) c.pro++;
    }
    return c;
  }, [rows]);

  useEffect(() => {
    setPage(0);
  }, [search.q, seg, orden, dir, fMateriaDebil, fVisibilidad, soloInactivos, proxCiaac]);

  const filtered = useMemo(() => {
    const q = search.q ?? "";
    const weakOf = (id: string) => {
      const perf = materiaPerformance(id).filter((m) => m.avg !== null);
      if (perf.length === 0) return null;
      return perf.reduce((a, b) => ((a.avg ?? 100) <= (b.avg ?? 100) ? a : b)).slug;
    };
    return rows
      .filter((r) => {
        if (seg === "pro" ? !r.k.isPro : seg !== "todos" && r.k.segment !== seg) return false;
        if (
          q &&
          !matchesSearch(q, [
            r.u.nombre,
            r.u.email,
            r.u.escuela,
            r.u.whatsapp,
            r.com?.callsign,
            r.com?.folio,
          ])
        )
          return false;
        if (fVisibilidad === "anonimos" && (!r.com || r.com.privacidad === "nombre")) return false;
        if (fVisibilidad === "nombre" && r.com?.privacidad !== "nombre") return false;
        if (fVisibilidad === "sin" && r.com) return false;
        if (soloInactivos && isStudentActive(r.u)) return false;
        if (proxCiaac) {
          if (!r.u.fechaCiaac) return false;
          const days = (new Date(`${r.u.fechaCiaac}T12:00:00`).getTime() - Date.now()) / 86400000;
          if (days < 0 || days > 30) return false;
        }
        if (fMateriaDebil !== "todas" && weakOf(r.u.id) !== fMateriaDebil) return false;
        return true;
      })
      .sort((a, b) =>
        compareStudents(
          {
            name: a.u.nombre || a.u.email,
            createdAt: a.u.createdAt,
            lastAccess: a.u.lastAccess,
            endsAt: a.k.endsAt,
          },
          {
            name: b.u.nombre || b.u.email,
            createdAt: b.u.createdAt,
            lastAccess: b.u.lastAccess,
            endsAt: b.k.endsAt,
          },
          orden,
          dir,
        ),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    rows,
    search.q,
    seg,
    orden,
    dir,
    fMateriaDebil,
    fVisibilidad,
    soloInactivos,
    proxCiaac,
    version,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages - 1);
  const visibles = filtered.slice(pageSafe * PAGE_SIZE, pageSafe * PAGE_SIZE + PAGE_SIZE);

  // Métricas académicas solo de la página visible (son costosas por alumno).
  const metrics = useMemo(() => {
    const m = new Map<string, { streak: number; progress: number; state: string }>();
    for (const r of visibles)
      m.set(r.u.id, {
        streak: getStreak(r.u.id),
        progress: courseProgress(r.u.id),
        state: studentGeneralState(r.u),
      });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibles.map((r) => r.u.id).join(","), version]);

  const open = openId ? (rows.find((r) => r.u.id === openId) ?? null) : null;
  const notice = subsNotice(subs);
  const extraActive =
    (fMateriaDebil !== "todas" ? 1 : 0) +
    (fVisibilidad !== "todas" ? 1 : 0) +
    (soloInactivos ? 1 : 0) +
    (proxCiaac ? 1 : 0);
  const filtersActive = Boolean(search.q) || seg !== "todos" || extraActive > 0;
  const clearAll = () => {
    setQuery("");
    setSearch({ q: undefined, seg: undefined });
    setFMateriaDebil("todas");
    setFVisibilidad("todas");
    setSoloInactivos(false);
    setProxCiaac(false);
  };
  const onSort = (key: string) => {
    const k = key as StudentSortKey;
    if (k === orden) setSearch({ dir: dir === "asc" ? "desc" : "asc" });
    else setSearch({ orden: k, dir: undefined });
  };

  const columns: Column<Row>[] = [
    {
      key: "nombre",
      header: "Estudiante",
      sortable: true,
      cell: (r) => (
        <span className="adm-cell-main" style={{ maxWidth: 250 }}>
          <Avatar name={r.u.nombre || r.u.email} size={density === "compacto" ? 26 : 32} />
          <span style={{ minWidth: 0 }}>
            <span className="adm-cell-title">{r.u.nombre || "Sin nombre"}</span>
            <span className="adm-cell-sub">{r.u.email}</span>
          </span>
        </span>
      ),
    },
    {
      key: "comunidad",
      detail: true,
      header: "Nombre en Comunidad",
      cell: (r) =>
        r.com ? (
          <span
            className="cm-root"
            style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}
            title={`${r.com.callsign} · ${r.com.privacidad === "nombre" ? "muestra su nombre" : "anónimo"}`}
          >
            <Insignia callsign={r.com.callsign} size={density === "compacto" ? 18 : 22} />
            <span style={{ minWidth: 0 }}>
              <span className="adm-cell-title" style={{ whiteSpace: "nowrap" }}>
                <Callsign texto={r.com.callsign} />
              </span>
              {density !== "compacto" && (
                <span className="adm-cell-sub">
                  {r.com.privacidad === "nombre" ? "Muestra su nombre" : "Anónimo"}
                </span>
              )}
            </span>
          </span>
        ) : (
          <span className="adm-muted" style={{ fontSize: 12.5 }}>
            —
          </span>
        ),
    },
    {
      key: "plan",
      header: "Plan y acceso",
      cell: (r) => (
        <>
          <SegmentBadge k={r.k} />
          {density !== "compacto" && <span className="adm-cell-sub">{planLabel(r.u)}</span>}
        </>
      ),
    },
    {
      key: "vencimiento",
      header: "Vencimiento",
      sortable: true,
      cell: (r) => (
        <>
          <span className="adm-num" style={{ fontSize: 12.5 }}>
            {r.k.endsAt ? shortDate(r.k.endsAt) : "—"}
          </span>
          <span className="adm-cell-sub">
            <DaysLeft k={r.k} />
          </span>
        </>
      ),
    },
    {
      key: "registro",
      detail: true,
      header: "Registro",
      sortable: true,
      cell: (r) => (
        <span className="adm-num" style={{ fontSize: 12.5 }} title={fmtDate(r.u.createdAt)}>
          {shortDate(r.u.createdAt)}
        </span>
      ),
    },
    {
      key: "actividad",
      header: "Última actividad",
      sortable: true,
      cell: (r) => timeAgo(r.u.lastAccess),
    },
    {
      key: "racha",
      detail: true,
      header: "Racha",
      numeric: true,
      cell: (r) => {
        const s = metrics.get(r.u.id)?.streak ?? 0;
        return (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <Icon n="flame" size={14} color={s > 0 ? "#f3c969" : "#5c6f8f"} />
            {s}
          </span>
        );
      },
    },
    {
      key: "avance",
      detail: true,
      header: "Avance",
      cell: (r) => (
        <Meter value={metrics.get(r.u.id)?.progress ?? 0} width={96} label="Avance del curso" />
      ),
    },
    {
      key: "estado",
      header: "Estado",
      cell: (r) => {
        const st = metrics.get(r.u.id)?.state;
        return st ? (
          <Pill size="sm" color={generalStateColor(st)}>
            {st}
          </Pill>
        ) : null;
      },
    },
    {
      key: "acciones",
      header: "Acciones",
      srHeader: true,
      align: "right",
      stopRowClick: true,
      cell: (r) => (
        <span className="adm-btn-row" style={{ flexWrap: "nowrap", gap: 4 }}>
          <Link
            to="/admin/estudiantes/perfil"
            search={{ id: r.u.id }}
            className={buttonClass("ghost", "sm")}
            aria-label={`Abrir perfil de ${r.u.nombre || r.u.email}`}
          >
            Perfil <Icon n="chevR" size={13} />
          </Link>
          <AccessActionsMenu
            user={r.u}
            {...access.handlersFor(r.u)}
            onChangePlan={() => setOpenId(r.u.id)}
            profileId={undefined}
          />
        </span>
      ),
    },
  ];

  const railItems = RAIL.filter(
    (r) =>
      r.value !== "pro_sin_verificar" || (counts.pro_sin_verificar ?? 0) > 0 || seg === r.value,
  );

  return (
    <AdminShell
      title="Estudiantes"
      active="estudiantes"
      maxWidth={1320}
      description="Busca a cualquier estudiante, filtra por plan con un clic y abre su vista rápida sin salir de la lista."
    >
      <Flash flash={flash} />
      <div className="adm-stack">
        {/* Segmentos (también son filtros) */}
        <div className="adm-rail" role="group" aria-label="Filtrar por plan y estado">
          {railItems.map((r) => (
            <KpiTile
              key={r.value}
              compact
              icon={r.icon}
              tone={r.tone}
              label={r.label}
              value={(counts[r.value] ?? 0).toLocaleString("es-MX")}
              active={seg === r.value}
              onClick={() => setSearch({ seg: r.value === "todos" ? undefined : r.value })}
              title={
                r.value === "pro"
                  ? "Con acceso Pro hoy: misma regla que la app"
                  : r.value === "pro_stripe" && subs.state !== "ok"
                    ? "Sin datos de Stripe"
                    : r.value === "pro_sin_verificar"
                      ? "El perfil dice Pro; Stripe no lo confirma"
                      : undefined
              }
            />
          ))}
        </div>

        {notice && <Notice tone={subs.state === "error" ? "error" : "info"}>{notice}</Notice>}

        {/* Barra de búsqueda y filtros */}
        <div className="adm-filter-panel">
          <div className="adm-toolbar">
            <SearchInput
              className="adm-grow"
              inputRef={searchRef}
              value={query}
              autoFocus
              onChange={setQuery}
              onEnter={() => {
                if (filtered.length === 1) setOpenId(filtered[0].u.id);
              }}
              placeholder="Nombre, correo, WhatsApp, escuela o indicativo"
              label="Buscar estudiante"
            />
            {/* Orden visible siempre: Registro vive en el expansor de la fila. */}
            <span className="adm-sort-slot">
              <SortControl
                options={SORT_LABEL}
                value={orden}
                dir={dir}
                onChange={(o, d) => setSearch({ orden: o, dir: d })}
              />
            </span>
            <Button
              icon="filter"
              onClick={() => setShowMore((v) => !v)}
              aria-expanded={showMore}
              aria-controls="est-mas-filtros"
            >
              Más filtros
              {extraActive > 0 && <span className="adm-chip-count">{extraActive}</span>}
            </Button>
            <Segmented
              className="adm-desktop-only"
              label="Densidad de la tabla"
              value={density}
              onChange={setDensity}
              options={[
                { value: "comodo", label: "Cómoda" },
                { value: "compacto", label: "Compacta" },
              ]}
            />
          </div>
          {showMore && (
            <div id="est-mas-filtros" className="adm-filter-extra">
              <SelectInput
                value={fMateriaDebil}
                onChange={(e) => setFMateriaDebil(e.target.value)}
                aria-label="Materia débil"
              >
                <option value="todas">Materia débil: todas</option>
                {MATERIAS_DEF.map((m) => (
                  <option key={m.slug} value={m.slug}>
                    {m.name}
                  </option>
                ))}
              </SelectInput>
              <SelectInput
                value={fVisibilidad}
                onChange={(e) => setFVisibilidad(e.target.value)}
                aria-label="Comunidad"
              >
                <option value="todas">Comunidad: todos</option>
                <option value="anonimos">{COMUNIDAD_LABEL.anonimos}</option>
                <option value="nombre">{COMUNIDAD_LABEL.nombre}</option>
                <option value="sin">{COMUNIDAD_LABEL.sin}</option>
              </SelectInput>
              <FilterChip
                pressed={soloInactivos}
                onClick={() => setSoloInactivos((v) => !v)}
                icon="clock"
                tone="warning"
              >
                Solo inactivos (7+ días)
              </FilterChip>
              <FilterChip
                pressed={proxCiaac}
                onClick={() => setProxCiaac((v) => !v)}
                icon="calendar"
                tone="gold"
              >
                CIAAC en 30 días
              </FilterChip>
            </div>
          )}
        </div>

        {/* Resultado + filtros activos */}
        <div className="adm-result-line">
          <span aria-live="polite">
            <strong>{filtered.length}</strong> de <strong>{rows.length}</strong> estudiantes
          </span>
          {seg !== "todos" && (
            <FilterChip onRemove={() => setSearch({ seg: undefined })}>
              {SEGMENT_FILTERS.find((f) => f.value === seg)?.label ?? seg}
            </FilterChip>
          )}
          {search.q && <FilterChip onRemove={() => setQuery("")}>{`“${search.q}”`}</FilterChip>}
          {fMateriaDebil !== "todas" && (
            <FilterChip onRemove={() => setFMateriaDebil("todas")}>
              {`Débil en ${MATERIAS_DEF.find((m) => m.slug === fMateriaDebil)?.name ?? fMateriaDebil}`}
            </FilterChip>
          )}
          {fVisibilidad !== "todas" && (
            <FilterChip onRemove={() => setFVisibilidad("todas")}>
              {COMUNIDAD_LABEL[fVisibilidad]}
            </FilterChip>
          )}
          {soloInactivos && (
            <FilterChip onRemove={() => setSoloInactivos(false)}>Inactivos 7+ días</FilterChip>
          )}
          {proxCiaac && (
            <FilterChip onRemove={() => setProxCiaac(false)}>CIAAC en 30 días</FilterChip>
          )}
          {filtersActive && (
            <Button size="sm" variant="ghost" onClick={clearAll}>
              Limpiar filtros
            </Button>
          )}
        </div>

        <div>
          <DataTable
            caption="Estudiantes"
            columns={columns}
            rows={visibles}
            rowKey={(r) => r.u.id}
            sort={{ key: orden, dir }}
            onSort={onSort}
            onRowClick={(r) => setOpenId(r.u.id)}
            rowLabel={(r) => `Vista rápida de ${r.u.nombre || r.u.email}`}
            selectedKey={openId}
            dense={density === "compacto"}
            minWidth={820}
            empty={{
              icon: rows.length === 0 ? "users" : "search",
              title: rows.length === 0 ? "Aún no hay estudiantes" : "Sin resultados",
              text:
                rows.length === 0
                  ? "Cuando alguien se registre aparecerá aquí."
                  : "Prueba con otra búsqueda o limpia los filtros.",
              action: filtersActive ? (
                <Button size="sm" onClick={clearAll}>
                  Limpiar filtros
                </Button>
              ) : undefined,
            }}
            renderCard={(r) => (
              <>
                <div className="adm-card-row-head">
                  <span className="adm-cell-main">
                    <Avatar name={r.u.nombre || r.u.email} size={34} />
                    <span style={{ minWidth: 0 }}>
                      <span className="adm-cell-title">{r.u.nombre || "Sin nombre"}</span>
                      <span
                        className="adm-cell-sub"
                        style={{ overflowWrap: "anywhere", whiteSpace: "normal" }}
                      >
                        {r.u.email}
                      </span>
                    </span>
                  </span>
                  {/* Mismo menú "⋯" que la fila de escritorio. El clic (también el de
                      los elementos del menú, que burbujean por el portal) no abre
                      la vista rápida de la tarjeta. */}
                  <span
                    className="adm-card-row-menu"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <AccessActionsMenu
                      user={r.u}
                      {...access.handlersFor(r.u)}
                      onChangePlan={() => setOpenId(r.u.id)}
                      profileId={undefined}
                    />
                  </span>
                </div>
                <div className="adm-card-row-meta">
                  <SegmentBadge k={r.k} />
                  <DaysLeft k={r.k} />
                  <span>Actividad: {timeAgo(r.u.lastAccess)}</span>
                  <span>Registro: {fmtDate(r.u.createdAt)}</span>
                </div>
              </>
            )}
          />
          <Pager
            page={pageSafe}
            totalPages={totalPages}
            onPage={setPage}
            total={filtered.length}
            pageSize={PAGE_SIZE}
            noun="estudiantes"
          />
        </div>
      </div>

      {access.dialog}
      <QuickView
        row={open}
        subs={subs}
        onClose={() => setOpenId(null)}
        onPlanChanged={(name) => showFlash(`Plan actualizado a ${name}`)}
      />
    </AdminShell>
  );
}

/** "Vence en 5 días" con el tono de urgencia. */
function DaysLeft({ k }: { k: StudentClassification }) {
  const tone = daysLeftTone(k.daysLeft);
  const color =
    tone === "danger"
      ? "var(--adm-danger)"
      : tone === "warning"
        ? "var(--adm-warning)"
        : tone === "gold"
          ? "var(--adm-gold-2)"
          : "var(--adm-text-3)";
  return (
    <span style={{ color, fontWeight: tone === "neutral" ? 500 : 700 }}>{daysLeftText(k)}</span>
  );
}

/* ───────────────────────── Vista rápida ───────────────────────── */

function QuickView({
  row,
  subs,
  onClose,
  onPlanChanged,
}: {
  row: Row | null;
  subs: AdminSubscriptions;
  onClose: () => void;
  onPlanChanged: (name: string) => void;
}) {
  const [plan, setPlan] = useState<PlanId>("basica");
  const [confirm, setConfirm] = useState(false);
  const id = row?.u.id;
  const rowSub = row && subs.subs ? (subs.subs.get(row.u.id) ?? null) : undefined;
  const stripeCancel = useStripeCancel(id, rowSub, subs.environment);
  const downgrading = planById(plan).tier === "basica";
  useEffect(() => {
    if (row) setPlan(planIdDe(row.u));
    setConfirm(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (!row) return null;
  const { u, k, com } = row;
  const quizzes = getQuizAttempts(u.id).length;
  const sims = getSimAttempts(u.id);
  const bestSim = sims.length > 0 ? Math.round(Math.max(...sims.map((s) => s.scorePct))) : null;
  const readiness = estimatedReadiness(u.id);
  const sub = subs.subs ? (subs.subs.get(u.id) ?? null) : undefined;
  const actual = planIdDe(u);
  const streak = getStreak(u.id);

  return (
    <Drawer
      open
      onClose={onClose}
      label={`Vista rápida de ${u.nombre || u.email}`}
      title={
        <div style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
          <Avatar name={u.nombre || u.email} size={46} ring />
          <div style={{ minWidth: 0 }}>
            <p className="adm-eyebrow">Vista rápida</p>
            <div
              className="adm-display"
              style={{ fontSize: 25, lineHeight: 1.08, overflowWrap: "anywhere" }}
            >
              {u.nombre || "Sin nombre"}
            </div>
            <div className="adm-muted" style={{ fontSize: 12.5, overflowWrap: "anywhere" }}>
              {u.email}
            </div>
          </div>
        </div>
      }
      footer={
        <Link
          to="/admin/estudiantes/perfil"
          search={{ id: u.id }}
          className={buttonClass("primary", "md", "is-block")}
        >
          Abrir perfil completo <Icon n="chevR" size={15} />
        </Link>
      }
    >
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
        <SegmentBadge k={k} />
        <Pill size="sm" tone={daysLeftTone(k.daysLeft)}>
          {daysLeftText(k)}
        </Pill>
        {u.deactivatedAt && (
          <Pill size="sm" tone="neutral">
            Baja solicitada
          </Pill>
        )}
      </div>

      <KpiGrid compact>
        <KpiTile compact tone="info" label="Cuestionarios" value={quizzes} />
        <KpiTile
          compact
          tone="gold"
          label="Simuladores"
          value={sims.length}
          unit={bestSim !== null ? `mejor ${bestSim}%` : undefined}
        />
        <KpiTile
          compact
          tone="success"
          label="Preparación"
          value={readiness !== null ? `${readiness}%` : "—"}
        />
        <KpiTile
          compact
          tone="warning"
          label="Racha"
          value={streak}
          unit={streak === 1 ? "día" : "días"}
        />
      </KpiGrid>

      {k.warnings.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <WarningsNotice k={k} />
        </div>
      )}

      <DrawerSection title="Identidad">
        <DescriptionList
          min={150}
          items={[
            { label: "Registro", value: fmtDate(u.createdAt) },
            { label: "Último acceso", value: timeAgo(u.lastAccess) },
            { label: "WhatsApp", value: u.whatsapp || "—" },
            { label: "Escuela", value: u.escuela || "—" },
            {
              label: "Comunidad",
              value: com ? (
                <span
                  className="cm-root"
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}
                >
                  <Insignia callsign={com.callsign} size={18} />
                  <Callsign texto={com.callsign} />
                  <span className="adm-muted" style={{ fontSize: 12 }}>
                    {com.privacidad === "nombre" ? "público" : "anónimo"} · {fpFormat(com.total)} FP
                  </span>
                </span>
              ) : (
                "Sin perfil de Comunidad"
              ),
            },
          ]}
        />
      </DrawerSection>

      <DrawerSection title="Plan y acceso">
        <PlanAccessFields u={u} k={k} />
      </DrawerSection>

      <DrawerSection title="Stripe">
        <StripeFields sub={sub} subs={subs} />
      </DrawerSection>

      <DrawerSection title="Cambiar plan">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <SelectInput
            value={plan}
            onChange={(e) => setPlan(e.target.value as PlanId)}
            aria-label="Nuevo plan"
            style={{ flex: "1 1 180px", width: "auto" }}
          >
            {PLANES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
                {p.id === actual ? " (actual)" : ""}
              </option>
            ))}
          </SelectInput>
          <Button
            variant="primary"
            disabled={plan === actual}
            onClick={() => {
              stripeCancel.reset();
              setConfirm(true);
            }}
          >
            Aplicar
          </Button>
        </div>
        <p className="adm-hint" style={{ marginTop: 8 }}>
          Cambia el acceso guardado en el perfil y queda en el historial. Al bajar a Básica puedes
          cancelar también su suscripción de Stripe.
        </p>
      </DrawerSection>

      <ConfirmDialog
        open={confirm}
        title="Cambiar plan"
        body={
          <>
            ¿Cambiar el plan de <strong>{u.nombre || u.email}</strong> de{" "}
            <strong>{u.planNombre}</strong> a{" "}
            <strong>{PLANES.find((p) => p.id === plan)?.nombre}</strong>?
            {downgrading && stripeCancel.available ? (
              <StripeCancelOption
                state={stripeCancel}
                sub={sub}
                kind="downgrade"
                environment={subs.environment}
              />
            ) : k.source === "stripe" ? (
              " Tiene una suscripción de Stripe vigente: este cambio no la cancela."
            ) : (
              ""
            )}
          </>
        }
        confirmLabel={
          downgrading && stripeCancel.available && stripeCancel.checked
            ? "Cambiar plan y cancelar Stripe"
            : "Sí, cambiar plan"
        }
        busy={stripeCancel.busy}
        onCancel={() => {
          if (!stripeCancel.busy) setConfirm(false);
        }}
        onConfirm={() => {
          void (async () => {
            const { proceed, cancelledInStripe } = downgrading
              ? await stripeCancel.run()
              : { proceed: true, cancelledInStripe: false };
            if (!proceed) return;
            const name = applyPlanChange(
              u,
              plan,
              `desde la lista de estudiantes${cancelledInStripe ? " · suscripción cancelada en Stripe" : ""}`,
            );
            setConfirm(false);
            onPlanChanged(cancelledInStripe ? `${name} (Stripe cancelado)` : name);
          })();
        }}
      />
    </Drawer>
  );
}
