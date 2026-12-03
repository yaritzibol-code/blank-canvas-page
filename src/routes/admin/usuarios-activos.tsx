/** Panel Admin — Usuarios activos en tiempo real. */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { AdminShell } from "@/components/admin/AdminShell";
import {
  Avatar,
  Button,
  buttonClass,
  DataTable,
  EmptyState,
  KpiTile,
  Notice,
  Panel,
  Pill,
  SearchInput,
  type Column,
} from "@/components/admin/ui";
import { BarList } from "@/components/admin/ui-extra-ops";
import { SegmentBadge } from "@/components/admin/StudentPanels";
import { useAdminSubscriptions } from "@/components/admin/use-admin-subscriptions";
import { classifyStudent } from "@/lib/admin/student-status";
import { tally } from "@/lib/admin/ops-presentation";
import { cloudEnabled, getUserById, useStoreVersion } from "@/lib/store";
import {
  observarPresencia,
  presenciaActual,
  presenciaConectada,
  IDLE_MS,
  type PresenciaUsuario,
} from "@/lib/presence";
import { adminPresenciaReciente, type PresenciaRecienteRow } from "@/lib/admin.functions";

export const Route = createFileRoute("/admin/usuarios-activos")({
  component: UsuariosActivosPage,
  head: () => ({
    meta: [{ title: "Usuarios activos | Panel admin FlightPath" }],
  }),
});

function duracion(desdeIso: string, ahora: number): string {
  const min = Math.max(0, Math.round((ahora - new Date(desdeIso).getTime()) / 60000));
  if (min < 1) return "recién";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} h ${min % 60} min`;
}

/** Filtro del riel: los contadores son los filtros. */
type Vista = "todos" | "activos" | "reposo" | "admin";

function UsuariosActivosPage() {
  const navigate = useNavigate();
  const [presencias, setPresencias] = useState<PresenciaUsuario[]>([]);
  const [conectado, setConectado] = useState(false);
  const [vista, setVista] = useState<Vista>("todos");
  const [busqueda, setBusqueda] = useState("");
  const [ahora, setAhora] = useState(() => Date.now());
  const [respaldo, setRespaldo] = useState<PresenciaRecienteRow[]>([]);
  const [usandoRespaldo, setUsandoRespaldo] = useState(false);
  const [respaldoError, setRespaldoError] = useState<string | null>(null);
  const demo = !cloudEnabled();

  // Reloj local: los "hace X min" se refrescan sin depender de eventos.
  useEffect(() => {
    const id = window.setInterval(() => setAhora(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  // Canal compartido: la misma conexión que publica la presencia de esta
  // pestaña. Abrir un segundo canal con el mismo tema deja la lista vacía.
  useEffect(() => {
    const refrescar = () => {
      setPresencias(presenciaActual());
      setConectado(presenciaConectada());
    };
    const off = observarPresencia(refrescar);
    refrescar();
    // Respaldo por si el canal se reconecta sin emitir eventos.
    const id = window.setInterval(refrescar, 10_000);
    return () => {
      off();
      window.clearInterval(id);
    };
  }, []);

  // Respaldo: si el canal en vivo no reporta a nadie, se consultan las
  // sesiones con actividad reciente (`last_seen_at`) para no mostrar 0 falso.
  // En la demo no hay base que consultar.
  useEffect(() => {
    if (!cloudEnabled()) return;
    let cancel = false;
    const consultar = async () => {
      try {
        const r = await adminPresenciaReciente({ data: { minutes: 15 } });
        if (cancel) return;
        if ("error" in r) setRespaldoError(r.error);
        else {
          setRespaldo(r);
          setRespaldoError(null);
        }
      } catch (e) {
        if (!cancel) setRespaldoError(e instanceof Error ? e.message : "Sin conexión");
      }
    };
    void consultar();
    const id = window.setInterval(() => void consultar(), 60_000);
    return () => {
      cancel = true;
      window.clearInterval(id);
    };
  }, []);

  const lista: PresenciaUsuario[] = useMemo(() => {
    if (presencias.length > 0) return presencias;
    return respaldo.map((r) => ({
      userId: r.user_id,
      nombre: r.nombre || r.email || "Sin nombre",
      email: r.email ?? "",
      role: r.role,
      plan: r.plan,
      ruta: r.path ?? "/",
      pantalla: r.label ?? r.path ?? "—",
      actividad: `Última señal ${new Date(r.last_seen).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}`,
      desde: r.started_at,
      pestanas: 1,
      inactivo: ahora - new Date(r.last_seen).getTime() > IDLE_MS,
    })) as PresenciaUsuario[];
  }, [presencias, respaldo, ahora]);

  useEffect(() => {
    setUsandoRespaldo(presencias.length === 0 && respaldo.length > 0);
  }, [presencias, respaldo]);

  // Las cuentas admin (el equipo revisando el panel) no son estudiantes: se
  // cuentan aparte para no inflar "en la plataforma ahora".
  const activos = lista.filter((p) => !p.inactivo && p.role !== "admin").length;
  const adminsDentro = lista.filter((p) => p.role === "admin").length;
  const enReposo = lista.filter((p) => p.inactivo && p.role !== "admin").length;
  const pestanas = lista.reduce((n, p) => n + p.pestanas, 0);

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return lista
      .filter((p) =>
        vista === "activos"
          ? !p.inactivo && p.role !== "admin"
          : vista === "reposo"
            ? p.inactivo && p.role !== "admin"
            : vista === "admin"
              ? p.role === "admin"
              : true,
      )
      .filter((p) => !q || p.nombre.toLowerCase().includes(q) || p.email.toLowerCase().includes(q))
      .sort(
        (a, b) =>
          Number(a.role === "admin") - Number(b.role === "admin") ||
          Number(a.inactivo) - Number(b.inactivo) ||
          a.nombre.localeCompare(b.nombre, "es"),
      );
  }, [lista, vista, busqueda]);

  // Dónde está la gente ahora (solo estudiantes).
  const pantallas = useMemo(
    () =>
      tally(
        lista.filter((p) => p.role !== "admin"),
        (p) => p.pantalla || "—",
      ),
    [lista],
  );

  const version = useStoreVersion();
  const subs = useAdminSubscriptions();
  // Plan con la regla real (una prueba vencida ya no es Pro aunque el perfil
  // diga plan "paga"). Si la cuenta no está cargada se muestra el plan guardado.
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

  const planBadge = (p: PresenciaUsuario) => {
    if (p.role === "admin")
      return (
        <Pill size="sm" tone="gold" icon="shield">
          Admin
        </Pill>
      );
    const k = clasificar(p.userId);
    if (k) return <SegmentBadge k={k} />;
    const etiqueta = p.plan === "paga" ? "Plan Pro (sin verificar)" : "Básica";
    return (
      <Pill size="sm" tone="neutral">
        {etiqueta}
      </Pill>
    );
  };

  const estado = (p: PresenciaUsuario) => (
    <Pill size="sm" dot tone={p.inactivo ? "warning" : "success"}>
      {p.inactivo ? "En reposo" : "Activa ahora"}
    </Pill>
  );

  const toggle = (v: Vista) => setVista((cur) => (cur === v ? "todos" : v));

  const live: { tone: "success" | "warning" | "info" | "neutral"; text: string } = demo
    ? { tone: "neutral", text: "Demo · sin canal en vivo" }
    : usandoRespaldo
      ? { tone: "info", text: "Respaldo por actividad" }
      : conectado
        ? { tone: "success", text: "En vivo" }
        : { tone: "warning", text: "Conectando…" };

  const columns: Column<PresenciaUsuario>[] = [
    {
      key: "persona",
      header: "Persona",
      cell: (p) => (
        <span className="adm-cell-main">
          <Avatar
            name={p.nombre || p.email}
            size={32}
            variant={p.role === "admin" ? "gold" : "navy"}
          />
          <span style={{ minWidth: 0 }}>
            <span className="adm-cell-title">{p.nombre}</span>
            <span className="adm-cell-sub">{p.email || "—"}</span>
          </span>
        </span>
      ),
    },
    { key: "plan", header: "Plan", cell: planBadge },
    {
      key: "pantalla",
      header: "Dónde está",
      wrap: true,
      cell: (p) => (
        <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
          <span className="adm-strong" style={{ fontSize: 13 }}>
            {p.pantalla}
          </span>
          <span className="adm-cell-sub" style={{ overflowWrap: "anywhere" }}>
            {p.actividad ? p.actividad : <span className="adm-num">{p.ruta}</span>}
          </span>
        </span>
      ),
    },
    { key: "estado", header: "Estado", cell: estado },
    {
      key: "desde",
      header: "Conectada",
      align: "right",
      numeric: true,
      cell: (p) => (
        <span style={{ display: "grid", justifyItems: "end", gap: 2 }}>
          <span>{duracion(p.desde, ahora)}</span>
          {p.pestanas > 1 && <span className="adm-cell-sub">{p.pestanas} pestañas</span>}
        </span>
      ),
    },
    {
      key: "acciones",
      header: "Acciones",
      srHeader: true,
      align: "right",
      stopRowClick: true,
      cell: (p) => (
        <Link
          to="/admin/perfil"
          search={{ id: p.userId }}
          className="adm-link"
          style={{ fontSize: 12 }}
        >
          Perfil <Icon n="chevR" size={13} />
        </Link>
      ),
    },
  ];

  return (
    <AdminShell
      title="Usuarios activos"
      active="usuarios_activos"
      maxWidth={1240}
      description="Quién está dentro de FlightPath en este momento y en qué pantalla. La lista se actualiza sola; las cuentas admin se cuentan aparte."
      actions={
        <>
          <Pill tone={live.tone} dot>
            {live.text}
          </Pill>
          <Link to="/admin/activity-ratio" className={buttonClass("secondary")}>
            Activity Ratio
          </Link>
        </>
      }
    >
      <div className="adm-stack">
        {demo && (
          <Notice tone="info" title="Modo demo">
            La presencia en vivo necesita la base real. Aquí solo aparecería esta misma pestaña si
            el canal estuviera conectado.
          </Notice>
        )}
        {!demo && usandoRespaldo && (
          <Notice tone="info" title="Mostrando el respaldo por actividad">
            El canal en vivo no reportó a nadie; se listan las sesiones con señal en los últimos 15
            minutos.
          </Notice>
        )}
        {!demo && respaldoError && presencias.length === 0 && (
          <Notice tone="warn" title="No se pudo consultar el respaldo">
            {respaldoError}
          </Notice>
        )}

        <div className="adm-rail" role="group" aria-label="Filtrar por estado">
          <KpiTile
            compact
            icon="bolt"
            tone="success"
            label="Estudiantes activos ahora"
            value={activos}
            hint="Interactuaron en los últimos 5 min"
            active={vista === "activos"}
            onClick={() => toggle("activos")}
          />
          <KpiTile
            compact
            icon="clock"
            tone="warning"
            label="En reposo"
            value={enReposo}
            hint="Pestaña abierta, sin interactuar"
            active={vista === "reposo"}
            onClick={() => toggle("reposo")}
          />
          <KpiTile
            compact
            icon="shield"
            tone="gold"
            label="Equipo admin"
            value={adminsDentro}
            hint="No cuentan como estudiantes"
            active={vista === "admin"}
            onClick={() => toggle("admin")}
          />
          <KpiTile
            compact
            icon="grid"
            tone="neutral"
            label="Pestañas abiertas"
            value={pestanas}
            hint={`${lista.length} persona(s) en total`}
          />
        </div>

        <div className="adm-stack">
          <Panel
            icon="users"
            title="Quién está dentro"
            subtitle="Primero quien está activo; toca una fila para abrir su perfil."
          >
            <div className="adm-stack" style={{ gap: 12 }}>
              <div className="adm-toolbar">
                <SearchInput
                  className="adm-grow"
                  value={busqueda}
                  onChange={setBusqueda}
                  placeholder="Buscar por nombre o correo"
                  label="Buscar persona conectada"
                />
                {vista !== "todos" && (
                  <Button size="sm" variant="ghost" icon="close" onClick={() => setVista("todos")}>
                    Quitar filtro
                  </Button>
                )}
              </div>
              <p className="adm-result-line" aria-live="polite">
                <span>
                  <strong>{filtradas.length}</strong> de <strong>{lista.length}</strong> conectadas
                </span>
              </p>
              <DataTable
                caption="Personas conectadas ahora"
                columns={columns}
                rows={filtradas}
                rowKey={(p) => p.userId}
                minWidth={760}
                onRowClick={(p) => void navigate({ to: "/admin/perfil", search: { id: p.userId } })}
                rowLabel={(p) => `Abrir el perfil de ${p.nombre}`}
                empty={
                  lista.length === 0
                    ? {
                        icon: "users",
                        title: "Nadie conectado en este momento",
                        text: "En cuanto alguien entre a la plataforma aparecerá aquí, sin recargar.",
                      }
                    : {
                        icon: "search",
                        title: "Nadie coincide",
                        text: "Prueba con otro nombre o quita el filtro.",
                      }
                }
                renderCard={(p) => (
                  <>
                    <div className="adm-card-row-head">
                      <span className="adm-cell-main">
                        <Avatar
                          name={p.nombre || p.email}
                          size={34}
                          variant={p.role === "admin" ? "gold" : "navy"}
                        />
                        <span style={{ minWidth: 0 }}>
                          <span className="adm-cell-title">{p.nombre}</span>
                          <span
                            className="adm-cell-sub"
                            style={{ overflowWrap: "anywhere", whiteSpace: "normal" }}
                          >
                            {p.email}
                          </span>
                        </span>
                      </span>
                      {estado(p)}
                    </div>
                    <div className="adm-card-row-meta" style={{ alignItems: "center" }}>
                      {planBadge(p)}
                      <span>
                        <Icon n="eye" size={12} /> {p.pantalla}
                      </span>
                      <span className="adm-num">{duracion(p.desde, ahora)}</span>
                      {p.pestanas > 1 && <span>{p.pestanas} pestañas</span>}
                    </div>
                  </>
                )}
              />
            </div>
          </Panel>

          <Panel icon="eye" title="Dónde están" subtitle="Estudiantes por pantalla, ahora mismo.">
            {pantallas.length === 0 ? (
              <EmptyState compact icon="eye" title="Sin estudiantes dentro" />
            ) : (
              <BarList
                label="Estudiantes por pantalla"
                tone="success"
                rows={pantallas.slice(0, 10).map((s) => ({
                  key: s.key,
                  label: s.key,
                  value: s.count,
                }))}
              />
            )}
          </Panel>
        </div>
      </div>
    </AdminShell>
  );
}
