/** Panel Admin — Analítica › Comportamiento (antes "Activity Ratio"): bounce rate y comportamiento real de uso. */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { AdminShell } from "@/components/admin/AdminShell";
import {
  Avatar,
  Button,
  buttonClass,
  DataTable,
  Drawer,
  DrawerSection,
  EmptyState,
  ErrorState,
  KpiGrid,
  KpiTile,
  Meter,
  nextSort,
  Panel,
  Pill,
  SearchInput,
  Segmented,
  SkeletonRows,
  Timeline,
  type Column,
  type SortState,
} from "@/components/admin/ui";
import { BarList } from "@/components/admin/ui-extra-ops";
import { SegmentBadge } from "@/components/admin/StudentPanels";
import { useAdminSubscriptions } from "@/components/admin/use-admin-subscriptions";
import { classifyStudent } from "@/lib/admin/student-status";
import { bounceTone, fmtDuration, percent, shortDateTime } from "@/lib/admin/ops-presentation";
import { cloudEnabled, getUserById, useStoreVersion } from "@/lib/store";
import {
  adminActivityReport,
  adminActivityTimeline,
  type ActivityFunnelRow,
  type ActivityOverview,
  type ActivityScreenRow,
  type ActivityTimelineRow,
  type ActivityUserRow,
} from "@/lib/activity.functions";

export const Route = createFileRoute("/admin/analitica/comportamiento")({
  component: ActivityRatioPage,
  head: () => ({
    meta: [{ title: "Comportamiento | Panel admin FlightPath" }],
  }),
});

const PASOS_LEGIBLES: Record<string, string> = {
  onboarding_inicio: "Abrió el onboarding",
  onboarding_nombre: "Escribió su nombre",
  onboarding_whatsapp: "Dejó su WhatsApp",
  onboarding_escuela: "Eligió escuela de aviación",
  onboarding_tono: "Eligió el tono de Yaris",
  onboarding_avatar: "Subió foto de perfil",
  onboarding_completado: "Terminó el onboarding",
  tour_inicio: "Abrió el recorrido de Pathy",
  tour_completado: "Terminó el recorrido de Pathy",
  tour_omitido: "Saltó el recorrido de Pathy",
  tour_abandonado: "Dejó el recorrido de Pathy a medias",
  perfil_editado: "Editó su perfil",
  perfil_completo: "Perfil completo",
  pago_abierto: "Abrió el pago",
  pago_abandonado: "Se salió del pago",
  cuestionario_iniciado: "Inició un cuestionario",
  cuestionario_abandonado: "Dejó el cuestionario a medias",
  simulador_iniciado: "Inició un simulador",
  simulador_abandonado: "Dejó el simulador a medias",
  yaris_abierto: "Abrió a Yaris",
};

function pasoLabel(step: string): string {
  return PASOS_LEGIBLES[step] ?? step.replace(/_/g, " ");
}

const esAbandono = (step: string) => /abandon|omitido/.test(step);

type Rango = "1" | "7" | "30";
const RANGO_LABEL: Record<Rango, string> = { "1": "24 h", "7": "7 días", "30": "30 días" };

function ActivityRatioPage() {
  const [days, setDays] = useState(7);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<ActivityOverview | null>(null);
  const [screens, setScreens] = useState<ActivityScreenRow[]>([]);
  const [funnel, setFunnel] = useState<ActivityFunnelRow[]>([]);
  const [users, setUsers] = useState<ActivityUserRow[]>([]);
  const [abierto, setAbierto] = useState<ActivityUserRow | null>(null);
  const [timeline, setTimeline] = useState<ActivityTimelineRow[]>([]);
  const [cargandoTimeline, setCargandoTimeline] = useState(false);
  const [screenSort, setScreenSort] = useState<SortState>({ key: "entries", dir: "desc" });
  const [userSort, setUserSort] = useState<SortState>({ key: "last_seen", dir: "desc" });
  const [q, setQ] = useState("");
  const demo = !cloudEnabled();

  const cargar = useCallback(async () => {
    // En la demo no hay base: antes la llamada fallaba sin aviso.
    if (!cloudEnabled()) {
      setCargando(false);
      return;
    }
    setCargando(true);
    setError(null);
    try {
      const res = await adminActivityReport({ data: { days } });
      if ("error" in res && res.error) {
        setError(res.error);
      } else if ("overview" in res) {
        setOverview(res.overview ?? null);
        setScreens(res.screens ?? []);
        setFunnel(res.funnel ?? []);
        setUsers(res.users ?? []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar la actividad.");
    } finally {
      setCargando(false);
    }
  }, [days]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const abrirUsuario = async (u: ActivityUserRow) => {
    setAbierto(u);
    setTimeline([]);
    setCargandoTimeline(true);
    try {
      const res = await adminActivityTimeline({ data: { userId: u.user_id } });
      if ("rows" in res && res.rows) setTimeline(res.rows);
    } catch {
      /* noop */
    } finally {
      setCargandoTimeline(false);
    }
  };

  const version = useStoreVersion();
  const subs = useAdminSubscriptions();
  // Plan con la regla real; si la cuenta no está cargada, el plan guardado.
  const clasificar = useMemo(() => {
    const now = Date.now();
    return (id: string) => {
      const u = getUserById(id);
      return u
        ? classifyStudent(u, subs.subs ? (subs.subs.get(id) ?? null) : undefined, now)
        : null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, subs.subs]);

  const planBadge = (u: ActivityUserRow) => {
    const k = clasificar(u.user_id);
    if (k) return <SegmentBadge k={k} />;
    const etiqueta = u.plan === "paga" ? "Plan Pro (sin verificar)" : u.plan ? "Básica" : "—";
    return (
      <Pill size="sm" tone="neutral">
        {etiqueta}
      </Pill>
    );
  };

  const screenRows = useMemo(() => {
    const dir = screenSort.dir === "asc" ? 1 : -1;
    const k = screenSort.key as keyof ActivityScreenRow;
    return [...screens].sort((a, b) => {
      if (k === "label") return a.label.localeCompare(b.label, "es") * dir;
      return (Number(a[k]) - Number(b[k])) * dir;
    });
  }, [screens, screenSort]);

  const userRows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const dir = userSort.dir === "asc" ? 1 : -1;
    return users
      .filter(
        (u) =>
          !t ||
          (u.nombre ?? "").toLowerCase().includes(t) ||
          (u.email ?? "").toLowerCase().includes(t),
      )
      .sort((a, b) => {
        switch (userSort.key) {
          case "nombre":
            return (a.nombre || a.email || "").localeCompare(b.nombre || b.email || "", "es") * dir;
          case "sessions":
            return (a.sessions - b.sessions) * dir;
          case "engaged_ms":
            return (Number(a.engaged_ms) - Number(b.engaged_ms)) * dir;
          case "screens":
            return (a.screens - b.screens) * dir;
          default:
            return a.last_seen.localeCompare(b.last_seen) * dir;
        }
      });
  }, [users, q, userSort]);

  const pasos = funnel.filter((f) => !esAbandono(f.step));
  const abandonos = funnel.filter((f) => esAbandono(f.step));
  const maxFunnel = Math.max(1, ...funnel.map((f) => f.people));
  const bounce = overview?.bounce_rate ?? null;
  const onbPct = overview ? percent(overview.onboarding_done, overview.onboarding_started) : null;
  const loadingFirst = cargando && !overview;
  const v = (
    n: number | null | undefined,
    fmt: (x: number) => string = (x) => x.toLocaleString("es-MX"),
  ) => (loadingFirst || n === null || n === undefined ? "—" : fmt(n));

  const screenColumns: Column<ActivityScreenRow>[] = [
    {
      key: "label",
      header: "Pantalla de entrada",
      sortable: true,
      cell: (s) => (
        <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
          <span className="adm-cell-title">{s.label}</span>
          <span className="adm-cell-sub adm-num">{s.path}</span>
        </span>
      ),
    },
    {
      key: "entries",
      header: "Entradas",
      sortable: true,
      numeric: true,
      align: "right",
      cell: (s) => s.entries.toLocaleString("es-MX"),
    },
    {
      key: "bounce_rate",
      header: "Rebote",
      sortable: true,
      width: 190,
      cell: (s) => (
        <Meter
          value={Number(s.bounce_rate)}
          tone={bounceTone(s.bounce_rate)}
          label={`Rebote en ${s.label}`}
        />
      ),
    },
    {
      key: "views",
      header: "Vistas",
      sortable: true,
      numeric: true,
      align: "right",
      cell: (s) => s.views.toLocaleString("es-MX"),
    },
    {
      key: "exits",
      header: "Salidas",
      sortable: true,
      numeric: true,
      align: "right",
      cell: (s) => s.exits.toLocaleString("es-MX"),
    },
    {
      key: "avg_ms",
      header: "Tiempo prom.",
      sortable: true,
      numeric: true,
      align: "right",
      cell: (s) => fmtDuration(s.avg_ms),
    },
  ];

  const userColumns: Column<ActivityUserRow>[] = [
    {
      key: "nombre",
      header: "Usuario",
      sortable: true,
      cell: (u) => (
        <span className="adm-cell-main">
          <Avatar name={u.nombre || u.email} size={30} />
          <span style={{ minWidth: 0 }}>
            <span className="adm-cell-title">{u.nombre || "Sin nombre"}</span>
            <span className="adm-cell-sub">{u.email ?? "—"}</span>
          </span>
        </span>
      ),
    },
    { key: "plan", header: "Plan", cell: planBadge },
    {
      key: "sessions",
      header: "Sesiones",
      sortable: true,
      numeric: true,
      align: "right",
      cell: (u) => (
        <span style={{ display: "grid", justifyItems: "end", gap: 1 }}>
          <span>{u.sessions}</span>
          {u.bounces > 0 && (
            <span className="adm-cell-sub">
              {u.bounces} rebote{u.bounces === 1 ? "" : "s"}
            </span>
          )}
        </span>
      ),
    },
    {
      key: "engaged_ms",
      header: "Tiempo",
      sortable: true,
      numeric: true,
      align: "right",
      cell: (u) => fmtDuration(Number(u.engaged_ms)),
    },
    {
      key: "screens",
      header: "Pantallas",
      sortable: true,
      numeric: true,
      align: "right",
      cell: (u) => u.screens,
    },
    {
      key: "onboarding",
      detail: true,
      header: "Onboarding",
      cell: (u) => (
        <Pill size="sm" dot tone={u.onboarding_done ? "success" : "warning"}>
          {u.onboarding_done ? "Completo" : "Incompleto"}
        </Pill>
      ),
    },
    {
      key: "last",
      detail: true,
      header: "Última pantalla",
      cell: (u) => (
        <span className="adm-truncate" style={{ display: "block", maxWidth: 200 }}>
          {u.last_label || u.last_path || "—"}
        </span>
      ),
    },
    {
      key: "last_seen",
      header: "Visto",
      sortable: true,
      numeric: true,
      align: "right",
      cell: (u) => (
        <span title={new Date(u.last_seen).toLocaleString("es-MX")}>
          {shortDateTime(u.last_seen)}
        </span>
      ),
    },
  ];

  return (
    <AdminShell
      title="Comportamiento"
      active="activity_ratio"
      maxWidth={1240}
      description="Cómo se comporta la gente dentro de la app (antes «Activity Ratio»): cuánto rebota, cuánto tiempo pone atención, hasta dónde llega en el onboarding y qué hizo cada persona."
      actions={
        <>
          <Segmented<Rango>
            label="Rango de tiempo"
            value={String(days) as Rango}
            onChange={(r) => setDays(Number(r))}
            options={(["1", "7", "30"] as Rango[]).map((r) => ({
              value: r,
              label: RANGO_LABEL[r],
            }))}
          />
          <Button
            icon="refresh"
            loading={cargando && !demo}
            onClick={() => void cargar()}
            disabled={demo}
          >
            Actualizar
          </Button>
        </>
      }
    >
      <div className="adm-stack-lg">
        {error && <ErrorState detail={error} onRetry={() => void cargar()} />}

        <KpiGrid>
          <KpiTile
            icon="radio"
            tone="info"
            label="Sesiones"
            value={v(overview?.sessions)}
            unit={overview ? `${overview.users.toLocaleString("es-MX")} usuarios` : undefined}
            hint={
              overview
                ? `${overview.anon_sessions.toLocaleString("es-MX")} sin cuenta · usuarios = con sesión iniciada · ${RANGO_LABEL[String(days) as Rango]}`
                : `Usuarios con sesión iniciada · ${RANGO_LABEL[String(days) as Rango]}`
            }
          />
          <KpiTile
            icon="arrowDown"
            tone={bounce === null ? "neutral" : bounceTone(bounce)}
            label="Bounce rate"
            value={v(bounce, (x) => `${x}%`)}
            hint={
              overview
                ? `${overview.bounces.toLocaleString("es-MX")} rebotes · alerta arriba de 55 %`
                : "Sesiones sin interacción"
            }
          />
          <KpiTile
            icon="clock"
            tone="gold"
            label="Atención promedio"
            value={v(overview?.avg_engaged_ms, fmtDuration)}
            hint={overview ? `${overview.avg_screens} pantallas por sesión` : "Por sesión"}
          />
          <KpiTile
            icon="checkCircle"
            tone="success"
            label="Onboarding completado"
            value={v(onbPct, (x) => `${x}%`)}
            hint={
              overview
                ? `${overview.onboarding_done} de ${overview.onboarding_started} que lo iniciaron`
                : "Terminados / iniciados"
            }
          />
        </KpiGrid>

        <Panel
          icon="arrowDown"
          title="Rebote por pantalla de entrada"
          subtitle="Dónde llega la gente y se va sin hacer nada."
          help="Dónde llega la gente y se va sin hacer nada. Ordena por cualquier columna."
        >
          <DataTable
            caption="Rebote por pantalla de entrada"
            columns={screenColumns}
            rows={screenRows}
            rowKey={(s) => s.path}
            sort={screenSort}
            onSort={(k) => setScreenSort((cur) => nextSort(cur, k, k === "label" ? "asc" : "desc"))}
            loading={loadingFirst && !demo}
            minWidth={760}
            dense
            empty={{
              icon: "chart",
              title: "Sin datos en este rango",
              text: demo ? "Disponible con la base real." : "Prueba con un rango más amplio.",
            }}
            renderCard={(s) => (
              <>
                <div className="adm-card-row-head">
                  <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
                    <span className="adm-cell-title">{s.label}</span>
                    <span
                      className="adm-cell-sub adm-num"
                      style={{ overflowWrap: "anywhere", whiteSpace: "normal" }}
                    >
                      {s.path}
                    </span>
                  </span>
                  <Pill size="sm" tone={bounceTone(s.bounce_rate)}>
                    <span className="adm-num">{s.bounce_rate}%</span> rebote
                  </Pill>
                </div>
                <div className="adm-card-row-meta">
                  <span>
                    <span className="adm-num">{s.entries}</span> entradas
                  </span>
                  <span>
                    <span className="adm-num">{s.views}</span> vistas
                  </span>
                  <span>
                    <span className="adm-num">{s.exits}</span> salidas
                  </span>
                  <span className="adm-num">{fmtDuration(s.avg_ms)}</span>
                </div>
              </>
            )}
          />
        </Panel>

        <Panel
          icon="target"
          title="Embudo de onboarding y abandonos"
          subtitle="Personas que llegaron a cada hito."
          help="Personas que llegaron a cada hito en el rango. Las barras se comparan con el hito más alcanzado."
        >
          {loadingFirst && !demo ? (
            <SkeletonRows rows={4} />
          ) : funnel.length === 0 ? (
            <EmptyState compact icon="target" title="Sin hitos registrados en este rango" />
          ) : (
            <div className="adm-grid-2">
              <div>
                <p className="adm-eyebrow is-quiet" style={{ marginBottom: 8 }}>
                  Avance
                </p>
                <BarList
                  label="Hitos alcanzados"
                  max={maxFunnel}
                  rows={pasos.map((f) => ({
                    key: f.step,
                    label: pasoLabel(f.step),
                    value: f.people,
                    aside: `${f.sessions} ses.`,
                    tone: "gold",
                  }))}
                />
              </div>
              <div>
                <p className="adm-eyebrow is-quiet" style={{ marginBottom: 8 }}>
                  Abandonos
                </p>
                {abandonos.length === 0 ? (
                  <EmptyState compact icon="checkCircle" title="Sin abandonos registrados" />
                ) : (
                  <BarList
                    label="Abandonos"
                    max={maxFunnel}
                    rows={abandonos.map((f) => ({
                      key: f.step,
                      label: pasoLabel(f.step),
                      value: f.people,
                      aside: `${f.sessions} ses.`,
                      tone: "danger",
                    }))}
                  />
                )}
              </div>
            </div>
          )}
        </Panel>

        <Panel
          icon="user"
          title="Actividad por usuario"
          subtitle="Toca a alguien para ver su línea de tiempo completa."
        >
          <div className="adm-stack" style={{ gap: 12 }}>
            <div className="adm-toolbar">
              <SearchInput
                className="adm-grow"
                value={q}
                onChange={setQ}
                placeholder="Buscar por nombre o correo"
                label="Buscar usuario"
              />
            </div>
            <p className="adm-result-line" aria-live="polite">
              <span>
                <strong>{userRows.length}</strong> de <strong>{users.length}</strong> usuarios con
                cuenta
              </span>
            </p>
            <DataTable
              caption="Actividad por usuario"
              columns={userColumns}
              rows={userRows}
              rowKey={(u) => u.user_id}
              sort={userSort}
              onSort={(k) =>
                setUserSort((cur) => nextSort(cur, k, k === "nombre" ? "asc" : "desc"))
              }
              onRowClick={(u) => void abrirUsuario(u)}
              rowLabel={(u) => `Ver la línea de tiempo de ${u.nombre || u.email}`}
              selectedKey={abierto?.user_id ?? null}
              loading={loadingFirst && !demo}
              minWidth={820}
              maxHeight="70vh"
              empty={{
                icon: "users",
                title: q ? "Nadie coincide" : "Nadie con cuenta ha navegado en este rango",
                text: q ? "Prueba con otro nombre." : undefined,
              }}
              renderCard={(u) => (
                <>
                  <div className="adm-card-row-head">
                    <span className="adm-cell-main">
                      <Avatar name={u.nombre || u.email} size={32} />
                      <span style={{ minWidth: 0 }}>
                        <span className="adm-cell-title">{u.nombre || "Sin nombre"}</span>
                        <span
                          className="adm-cell-sub"
                          style={{ overflowWrap: "anywhere", whiteSpace: "normal" }}
                        >
                          {u.email}
                        </span>
                      </span>
                    </span>
                    <span
                      className="adm-num adm-muted"
                      style={{ fontSize: 11.5, whiteSpace: "nowrap" }}
                    >
                      {shortDateTime(u.last_seen)}
                    </span>
                  </div>
                  <div className="adm-card-row-meta" style={{ alignItems: "center" }}>
                    {planBadge(u)}
                    <span>
                      <span className="adm-num">{u.sessions}</span> sesiones
                    </span>
                    <span className="adm-num">{fmtDuration(Number(u.engaged_ms))}</span>
                    <Pill size="sm" dot tone={u.onboarding_done ? "success" : "warning"}>
                      {u.onboarding_done ? "Onboarding completo" : "Onboarding incompleto"}
                    </Pill>
                  </div>
                </>
              )}
            />
          </div>
        </Panel>
      </div>

      <Drawer
        open={abierto !== null}
        onClose={() => setAbierto(null)}
        label={
          abierto ? `Línea de tiempo de ${abierto.nombre || abierto.email}` : "Línea de tiempo"
        }
        width={520}
        title={
          abierto && (
            <div style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
              <Avatar name={abierto.nombre || abierto.email} size={44} ring />
              <div style={{ minWidth: 0 }}>
                <p className="adm-eyebrow">Línea de tiempo</p>
                <div
                  className="adm-display"
                  style={{ fontSize: 24, lineHeight: 1.1, overflowWrap: "anywhere" }}
                >
                  {abierto.nombre || "Sin nombre"}
                </div>
                <div className="adm-muted" style={{ fontSize: 12.5, overflowWrap: "anywhere" }}>
                  {abierto.email}
                </div>
              </div>
            </div>
          )
        }
        footer={
          abierto && (
            <Link
              to="/admin/estudiantes/perfil"
              search={{ id: abierto.user_id }}
              className={buttonClass("primary", "md", "is-block")}
            >
              Abrir perfil completo <Icon n="chevR" size={15} />
            </Link>
          )
        }
      >
        {abierto && (
          <>
            <KpiGrid compact>
              <KpiTile
                compact
                tone="info"
                label="Sesiones"
                value={abierto.sessions}
                unit={abierto.bounces ? `${abierto.bounces} rebote(s)` : undefined}
              />
              <KpiTile
                compact
                tone="gold"
                label="Tiempo"
                value={fmtDuration(Number(abierto.engaged_ms))}
              />
              <KpiTile compact tone="neutral" label="Pantallas" value={abierto.screens} />
            </KpiGrid>
            <DrawerSection title={`Eventos${timeline.length ? ` (${timeline.length})` : ""}`}>
              {cargandoTimeline ? (
                <SkeletonRows rows={5} />
              ) : (
                <Timeline
                  empty={<EmptyState compact icon="clock" title="Sin eventos registrados" />}
                  items={timeline.map((t, i) => ({
                    id: `${t.created_at}_${i}`,
                    tone:
                      t.type === "abandon" ? "danger" : t.type === "milestone" ? "gold" : "neutral",
                    icon:
                      t.type === "abandon" ? "alert" : t.type === "milestone" ? "flag" : undefined,
                    title: t.step ? pasoLabel(t.step) : t.label || t.path || "Vista",
                    meta: (
                      <>
                        {t.duration_ms ? `${fmtDuration(t.duration_ms)} · ` : ""}
                        {t.path ? <span className="adm-num">{t.path}</span> : null}
                      </>
                    ),
                    time: shortDateTime(t.created_at),
                  }))}
                />
              )}
            </DrawerSection>
          </>
        )}
      </Drawer>
    </AdminShell>
  );
}
