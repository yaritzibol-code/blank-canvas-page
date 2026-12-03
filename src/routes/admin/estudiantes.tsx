/** Panel Admin — Lista de estudiantes (PRD 9.3): búsqueda, filtros por plan y vista rápida. */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/fp-icon";
import {
  AdminShell,
  Badge,
  cardStyle,
  Flash,
  fmtDate,
  generalStateColor,
  inputStyle,
  timeAgo,
  useFlash,
} from "@/components/admin/AdminShell";
import {
  ConfirmDialog,
  Drawer,
  EmptyState,
  Field,
  fieldGridStyle,
  Notice,
  Pager,
  smallBtnStyle,
  StatCard,
  statGridStyle,
  tableStyle,
  tableWrapStyle,
  tdStyle,
  thStyle,
} from "@/components/admin/ui";
import {
  applyPlanChange,
  daysLeftColor,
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
import { PLANES, planIdDe, type PlanId } from "@/lib/pricing";
import type { AdminComunidadFila } from "@/lib/fp/fp.functions";
import { fpFormat } from "@/lib/fp/shared";
import { Callsign, Insignia } from "@/components/comunidad/pieces";

type SegFilter = StudentSegment | "todos" | "pro";

interface ListSearch {
  q?: string;
  seg?: SegFilter;
  orden?: StudentSortKey;
  dir?: "asc" | "desc";
}

const SEG_VALUES = new Set(SEGMENT_FILTERS.map((f) => f.value));
const SORT_VALUES = new Set(Object.keys(SORT_LABEL));

export const Route = createFileRoute("/admin/estudiantes")({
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

function AdminEstudiantesPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/admin/estudiantes" });
  const version = useStoreVersion();
  const subs = useAdminSubscriptions();
  const community = useCommunityDirectory();
  const { flash, showFlash } = useFlash();
  const searchRef = useRef<HTMLInputElement | null>(null);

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

  const [showMore, setShowMore] = useState(false);
  const [fMateriaDebil, setFMateriaDebil] = useState("todas");
  const [fVisibilidad, setFVisibilidad] = useState("todas");
  const [soloInactivos, setSoloInactivos] = useState(false);
  const [proxCiaac, setProxCiaac] = useState(false);
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);

  // "/" enfoca la búsqueda desde cualquier parte de la página.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey) return;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      )
        return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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
  const filtersActive =
    Boolean(search.q) ||
    seg !== "todos" ||
    fMateriaDebil !== "todas" ||
    fVisibilidad !== "todas" ||
    soloInactivos ||
    proxCiaac;
  const clearAll = () => {
    setQuery("");
    setSearch({ q: undefined, seg: undefined });
    setFMateriaDebil("todas");
    setFVisibilidad("todas");
    setSoloInactivos(false);
    setProxCiaac(false);
  };

  return (
    <AdminShell title="Estudiantes" active="estudiantes" maxWidth={1240}>
      <Flash flash={flash} />

      {/* Segmentos (también son filtros) */}
      <div style={statGridStyle}>
        <StatCard
          icon="users"
          value={counts.todos}
          label="Todos los estudiantes"
          color="#B8C5DA"
          active={seg === "todos"}
          onClick={() => setSearch({ seg: undefined })}
          hint="Sin admins"
        />
        <StatCard
          icon="star"
          value={counts.pro}
          label="Con acceso Pro hoy"
          color="#2ecc71"
          active={seg === "pro"}
          onClick={() => setSearch({ seg: "pro" })}
          hint="Misma regla que la app"
        />
        <StatCard
          icon="check"
          value={counts.pro_stripe ?? 0}
          label={SEGMENT_LABEL.pro_stripe}
          color="#2ecc71"
          active={seg === "pro_stripe"}
          onClick={() => setSearch({ seg: "pro_stripe" })}
          hint={subs.state === "ok" ? "Suscripción vigente" : "Sin datos de Stripe"}
        />
        <StatCard
          icon="shield"
          value={counts.pro_admin ?? 0}
          label={SEGMENT_LABEL.pro_admin}
          color="#E2C990"
          active={seg === "pro_admin"}
          onClick={() => setSearch({ seg: "pro_admin" })}
        />
        <StatCard
          icon="spark"
          value={counts.prueba_activa ?? 0}
          label="Prueba 14FLYFREE activa"
          color="#a98be0"
          active={seg === "prueba_activa"}
          onClick={() => setSearch({ seg: "prueba_activa" })}
        />
        <StatCard
          icon="clock"
          value={counts.prueba_vencida ?? 0}
          label={SEGMENT_LABEL.prueba_vencida}
          color="#e67e22"
          active={seg === "prueba_vencida"}
          onClick={() => setSearch({ seg: "prueba_vencida" })}
        />
        <StatCard
          icon="close"
          value={counts.cancelado_vencido ?? 0}
          label={SEGMENT_LABEL.cancelado_vencido}
          color="#e74c3c"
          active={seg === "cancelado_vencido"}
          onClick={() => setSearch({ seg: "cancelado_vencido" })}
        />
        <StatCard
          icon="user"
          value={counts.basica ?? 0}
          label={SEGMENT_LABEL.basica}
          color="#93A4BF"
          active={seg === "basica"}
          onClick={() => setSearch({ seg: "basica" })}
        />
        {(counts.pro_sin_verificar ?? 0) > 0 && (
          <StatCard
            icon="alert"
            value={counts.pro_sin_verificar}
            label="Pro sin suscripción verificada"
            color="#f39c12"
            active={seg === "pro_sin_verificar"}
            onClick={() => setSearch({ seg: "pro_sin_verificar" })}
            hint="El perfil dice Pro; Stripe no lo confirma"
          />
        )}
      </div>

      {notice && <Notice tone={subs.state === "error" ? "error" : "info"}>{notice}</Notice>}

      {/* Barra de búsqueda */}
      <div style={{ ...cardStyle, padding: 14, marginBottom: 12 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
          <div style={{ position: "relative", flex: "1 1 260px", minWidth: 0 }}>
            <span
              style={{
                position: "absolute",
                left: 11,
                top: "50%",
                transform: "translateY(-50%)",
                color: "#93A4BF",
                display: "flex",
              }}
            >
              <Icon n="search" size={15} />
            </span>
            <input
              ref={searchRef}
              type="search"
              value={query}
              autoFocus
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setQuery("");
                if (e.key === "Enter" && filtered.length === 1) setOpenId(filtered[0].u.id);
              }}
              placeholder="Buscar por nombre, correo, WhatsApp o indicativo  ( / )"
              aria-label="Buscar estudiante"
              style={{ ...inputStyle, paddingLeft: 34 }}
            />
          </div>
          <select
            value={seg}
            onChange={(e) =>
              setSearch({
                seg: e.target.value === "todos" ? undefined : (e.target.value as SegFilter),
              })
            }
            aria-label="Filtrar por plan y estado"
            style={{ ...inputStyle, width: "auto", flex: "1 1 200px", maxWidth: 280 }}
          >
            {SEGMENT_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <div style={{ display: "flex", gap: 6, flex: "1 1 220px", maxWidth: 300 }}>
            <select
              value={orden}
              onChange={(e) =>
                setSearch({ orden: e.target.value as StudentSortKey, dir: undefined })
              }
              aria-label="Ordenar por"
              style={{ ...inputStyle, flex: 1, minWidth: 0 }}
            >
              {(Object.keys(SORT_LABEL) as StudentSortKey[]).map((k) => (
                <option key={k} value={k}>
                  Orden: {SORT_LABEL[k]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSearch({ dir: dir === "asc" ? "desc" : "asc" })}
              aria-label={
                dir === "asc"
                  ? "Orden ascendente; cambiar a descendente"
                  : "Orden descendente; cambiar a ascendente"
              }
              title={dir === "asc" ? "Ascendente" : "Descendente"}
              style={{ ...smallBtnStyle, padding: "0 10px" }}
            >
              <Icon n={dir === "asc" ? "arrowUp" : "arrowDown"} size={15} />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            aria-expanded={showMore}
            style={{ ...smallBtnStyle, padding: "9px 12px" }}
          >
            <Icon n="filter" size={14} /> Más filtros
          </button>
        </div>
        {showMore && (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 10,
              alignItems: "center",
              marginTop: 10,
            }}
          >
            <select
              value={fMateriaDebil}
              onChange={(e) => setFMateriaDebil(e.target.value)}
              aria-label="Materia débil"
              style={{ ...inputStyle, width: "auto", flex: "1 1 180px", maxWidth: 260 }}
            >
              <option value="todas">Materia débil: todas</option>
              {MATERIAS_DEF.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.name}
                </option>
              ))}
            </select>
            <select
              value={fVisibilidad}
              onChange={(e) => setFVisibilidad(e.target.value)}
              aria-label="Comunidad"
              style={{ ...inputStyle, width: "auto", flex: "1 1 180px", maxWidth: 260 }}
            >
              <option value="todas">Comunidad: todos</option>
              <option value="anonimos">Anónimos (indicativo)</option>
              <option value="nombre">Muestran su nombre</option>
              <option value="sin">Sin perfil de Comunidad</option>
            </select>
            <label style={checkLabel}>
              <input
                type="checkbox"
                checked={soloInactivos}
                onChange={(e) => setSoloInactivos(e.target.checked)}
                style={checkBox}
              />
              Solo inactivos (7+ días)
            </label>
            <label style={checkLabel}>
              <input
                type="checkbox"
                checked={proxCiaac}
                onChange={(e) => setProxCiaac(e.target.checked)}
                style={checkBox}
              />
              CIAAC en 30 días
            </label>
          </div>
        )}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap",
          fontSize: ".76rem",
          color: "#93A4BF",
          marginBottom: 10,
        }}
      >
        <span aria-live="polite">
          {filtered.length} de {rows.length} estudiantes
          {filtered.length > PAGE_SIZE ? ` · mostrando ${visibles.length}` : ""}
        </span>
        {filtersActive && (
          <button type="button" onClick={clearAll} style={{ ...smallBtnStyle, padding: "3px 9px" }}>
            Limpiar filtros
          </button>
        )}
      </div>

      {/* Tabla (escritorio) */}
      <div className="adm-desktop-only" style={tableWrapStyle}>
        <table style={{ ...tableStyle, minWidth: 980 }}>
          <thead>
            <tr>
              <th style={thStyle}>Estudiante</th>
              <th style={thStyle}>Plan y acceso</th>
              <th style={thStyle}>Vencimiento</th>
              <th style={thStyle}>Registro</th>
              <th style={thStyle}>Última actividad</th>
              <th style={thStyle}>Racha</th>
              <th style={thStyle}>Avance</th>
              <th style={thStyle}>Estado</th>
              <th style={thStyle}>
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visibles.length === 0 && (
              <tr>
                <td colSpan={9} style={tdStyle}>
                  <EmptyState
                    title={rows.length === 0 ? "Aún no hay estudiantes" : "Sin resultados"}
                    text={
                      rows.length === 0
                        ? "Cuando alguien se registre aparecerá aquí."
                        : "Prueba con otra búsqueda o limpia los filtros."
                    }
                  />
                </td>
              </tr>
            )}
            {visibles.map((r) => {
              const m = metrics.get(r.u.id);
              return (
                <tr
                  key={r.u.id}
                  className="adm-row"
                  tabIndex={0}
                  onClick={() => setOpenId(r.u.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setOpenId(r.u.id);
                    }
                  }}
                  aria-label={`Vista rápida de ${r.u.nombre || r.u.email}`}
                >
                  <td
                    style={{
                      ...tdStyle,
                      maxWidth: 260,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    <div style={{ fontWeight: 700 }}>{r.u.nombre || "Sin nombre"}</div>
                    <div
                      style={{
                        fontSize: ".72rem",
                        color: "#93A4BF",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {r.u.email}
                      {r.com ? ` · ${r.com.callsign}` : ""}
                    </div>
                  </td>
                  <td style={tdStyle}>
                    <SegmentBadge k={r.k} />
                    <div style={{ fontSize: ".7rem", color: "#93A4BF", marginTop: 3 }}>
                      {planLabel(r.u)}
                    </div>
                  </td>
                  <td style={{ ...tdStyle, color: daysLeftColor(r.k) }}>
                    {r.k.endsAt ? fmtDate(r.k.endsAt) : "—"}
                    <div style={{ fontSize: ".7rem" }}>{daysLeftText(r.k)}</div>
                  </td>
                  <td style={tdStyle}>{fmtDate(r.u.createdAt)}</td>
                  <td style={tdStyle}>{timeAgo(r.u.lastAccess)}</td>
                  <td style={tdStyle}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        fontWeight: 700,
                      }}
                    >
                      <Icon
                        n="flame"
                        size={14}
                        color={(m?.streak ?? 0) > 0 ? "#f39c12" : "#93A4BF"}
                      />{" "}
                      {m?.streak ?? 0}
                    </span>
                  </td>
                  <td style={tdStyle}>
                    <ProgressBar pct={m?.progress ?? 0} />
                  </td>
                  <td style={tdStyle}>
                    {m && <Badge text={m.state} color={generalStateColor(m.state)} />}
                  </td>
                  <td style={tdStyle} onClick={(e) => e.stopPropagation()}>
                    <Link
                      to="/admin/perfil"
                      search={{ id: r.u.id }}
                      style={{ ...smallBtnStyle, textDecoration: "none" }}
                    >
                      Perfil →
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Tarjetas (móvil) */}
      <div className="adm-mobile-only">
        {visibles.length === 0 ? (
          <div style={cardStyle}>
            <EmptyState
              title={rows.length === 0 ? "Aún no hay estudiantes" : "Sin resultados"}
              text="Prueba con otra búsqueda o limpia los filtros."
            />
          </div>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {visibles.map((r) => (
              <button
                key={r.u.id}
                type="button"
                className="adm-row"
                onClick={() => setOpenId(r.u.id)}
                style={{
                  ...cardStyle,
                  padding: "12px 14px",
                  textAlign: "left",
                  fontFamily: "'Manrope', sans-serif",
                  color: "#FFFFFF",
                  width: "100%",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 8,
                    alignItems: "flex-start",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: ".86rem" }}>
                      {r.u.nombre || "Sin nombre"}
                    </div>
                    <div style={{ fontSize: ".72rem", color: "#93A4BF", overflowWrap: "anywhere" }}>
                      {r.u.email}
                    </div>
                  </div>
                  <SegmentBadge k={r.k} />
                </div>
                <div
                  style={{
                    display: "flex",
                    gap: 12,
                    flexWrap: "wrap",
                    fontSize: ".72rem",
                    color: "#B8C5DA",
                    marginTop: 8,
                  }}
                >
                  <span style={{ color: daysLeftColor(r.k) }}>{daysLeftText(r.k)}</span>
                  <span>Actividad: {timeAgo(r.u.lastAccess)}</span>
                  <span>Registro: {fmtDate(r.u.createdAt)}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <Pager page={pageSafe} totalPages={totalPages} onPage={setPage} />

      <QuickView
        row={open}
        subs={subs}
        onClose={() => setOpenId(null)}
        onPlanChanged={(name) => showFlash(`Plan actualizado a ${name}`)}
      />
    </AdminShell>
  );
}

const checkLabel = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  fontSize: ".8rem",
  color: "#FFFFFF",
  fontWeight: 600,
  cursor: "pointer",
} as const;
const checkBox = { accentColor: "#C7A052", width: 15, height: 15 } as const;

function ProgressBar({ pct }: { pct: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
      <div
        style={{
          width: 56,
          height: 6,
          background: "rgba(255,255,255,.08)",
          borderRadius: 10,
          overflow: "hidden",
        }}
      >
        <div
          style={{ height: "100%", borderRadius: 10, background: "#C7A052", width: `${pct}%` }}
        />
      </div>
      <span style={{ fontSize: ".74rem", fontWeight: 700 }}>{pct}%</span>
    </div>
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

  return (
    <Drawer
      open
      onClose={onClose}
      title={
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontFamily: "'Instrument Serif', serif",
              fontSize: "1.3rem",
              color: "#FFFFFF",
              lineHeight: 1.15,
            }}
          >
            {u.nombre || "Sin nombre"}
          </div>
          <div style={{ fontSize: ".74rem", color: "#93A4BF", overflowWrap: "anywhere" }}>
            {u.email}
          </div>
        </div>
      }
      footer={
        <Link
          to="/admin/perfil"
          search={{ id: u.id }}
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            gap: 6,
            padding: 10,
            background: "#C7A052",
            color: "#0B1220",
            borderRadius: 8,
            fontWeight: 700,
            fontSize: ".84rem",
            textDecoration: "none",
          }}
        >
          Abrir perfil completo →
        </Link>
      }
    >
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
        <SegmentBadge k={k} />
        {u.deactivatedAt && <Badge text="Baja solicitada" color="#93A4BF" />}
      </div>
      <WarningsNotice k={k} />

      <Section title="Identidad">
        <div style={fieldGridStyle}>
          <Field label="Registro">{fmtDate(u.createdAt)}</Field>
          <Field label="Último acceso">{timeAgo(u.lastAccess)}</Field>
          <Field label="WhatsApp">{u.whatsapp || "—"}</Field>
          <Field label="Escuela">{u.escuela || "—"}</Field>
        </div>
      </Section>

      <Section title="Plan y acceso">
        <PlanAccessFields u={u} k={k} />
      </Section>

      <Section title="Stripe">
        <StripeFields sub={sub} subs={subs} />
      </Section>

      <Section title="Actividad">
        <div style={fieldGridStyle}>
          <Field label="Cuestionarios">{quizzes}</Field>
          <Field label="Simuladores">
            {sims.length}
            {bestSim !== null ? ` · mejor ${bestSim}%` : ""}
          </Field>
          <Field label="Preparación">{readiness !== null ? `${readiness}%` : "—"}</Field>
          <Field label="Racha">{getStreak(u.id)} días</Field>
          <Field label="Comunidad">
            {com ? (
              <span
                className="cm-root"
                style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <Insignia callsign={com.callsign} size={18} />
                <Callsign texto={com.callsign} />
                <span style={{ color: "#93A4BF", fontSize: ".72rem" }}>
                  {com.privacidad === "nombre" ? "público" : "anónimo"} · {fpFormat(com.total)} FP
                </span>
              </span>
            ) : (
              "Sin perfil de Comunidad"
            )}
          </Field>
        </div>
      </Section>

      <Section title="Cambiar plan">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <select
            value={plan}
            onChange={(e) => setPlan(e.target.value as PlanId)}
            aria-label="Nuevo plan"
            style={{ ...inputStyle, flex: "1 1 160px", width: "auto" }}
          >
            {PLANES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
                {p.id === actual ? " (actual)" : ""}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={plan === actual}
            onClick={() => setConfirm(true)}
            style={{ ...smallBtnStyle, opacity: plan === actual ? 0.5 : 1 }}
          >
            Aplicar
          </button>
        </div>
        <p style={{ fontSize: ".7rem", color: "#93A4BF", marginTop: 6 }}>
          No toca Stripe: cambia el acceso guardado en el perfil y queda en el historial.
        </p>
      </Section>

      <ConfirmDialog
        open={confirm}
        title="Cambiar plan"
        body={
          <>
            ¿Cambiar el plan de <strong>{u.nombre || u.email}</strong> de{" "}
            <strong>{u.planNombre}</strong> a{" "}
            <strong>{PLANES.find((p) => p.id === plan)?.nombre}</strong>?
            {k.source === "stripe"
              ? " Tiene una suscripción de Stripe vigente: este cambio no la cancela."
              : ""}
          </>
        }
        confirmLabel="Sí, cambiar plan"
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          const name = applyPlanChange(u, plan, "desde la lista de estudiantes");
          setConfirm(false);
          onPlanChanged(name);
        }}
      />
    </Drawer>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      style={{
        marginBottom: 16,
        paddingBottom: 14,
        borderBottom: "1px solid rgba(147,164,191,.1)",
      }}
    >
      <h3
        style={{
          fontSize: ".7rem",
          fontWeight: 800,
          color: "#C7A052",
          textTransform: "uppercase",
          letterSpacing: ".6px",
          marginBottom: 10,
        }}
      >
        {title}
      </h3>
      {children}
    </section>
  );
}
