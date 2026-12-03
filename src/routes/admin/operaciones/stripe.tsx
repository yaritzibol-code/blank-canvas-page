/** Bitácora de eventos de Stripe. */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { AdminShell, Flash, useFlash } from "@/components/admin/AdminShell";
import {
  Button,
  buttonClass,
  ConfirmDialog,
  DataTable,
  DescriptionList,
  Drawer,
  DrawerSection,
  FilterChip,
  KpiTile,
  Notice,
  Panel,
  Pill,
  SearchInput,
  SelectInput,
  type Column,
} from "@/components/admin/ui";
import { JsonBlock } from "@/components/admin/ui-extra-ops";
import {
  adminListStripeEvents,
  adminReprocessStripeEvent,
  adminListBillingAudit,
  type StripeEventRow,
  type BillingAuditRow,
} from "@/lib/admin.functions";
import { getAdminEnv } from "@/lib/admin-env";
import {
  BILLING_EVENT,
  billingEvent,
  shortDateTime,
  stripeEventStatus,
  stripeTypeLabel,
} from "@/lib/admin/ops-presentation";
import { cloudEnabled } from "@/lib/store";
import type { AdminTone } from "@/lib/admin/admin-presentation";

type StatusFilter = "all" | "processed" | "failed" | "ignored" | "received";
const STATUS_VALUES = new Set<StatusFilter>(["all", "processed", "failed", "ignored", "received"]);

export const Route = createFileRoute("/admin/operaciones/stripe")({
  component: StripeEventsPage,
  validateSearch: (s: Record<string, unknown>): { status?: StatusFilter } => ({
    status:
      typeof s.status === "string" &&
      STATUS_VALUES.has(s.status as StatusFilter) &&
      s.status !== "all"
        ? (s.status as StatusFilter)
        : undefined,
  }),
  head: () => ({
    meta: [{ title: "Eventos de Stripe | Panel admin FlightPath" }],
  }),
});

const STATUS_RAIL: {
  value: StatusFilter;
  label: string;
  tone: AdminTone;
  icon: "list" | "check" | "alert" | "minus" | "clock";
  hint: string;
}[] = [
  { value: "all", label: "Todos", tone: "neutral", icon: "list", hint: "Últimos 200" },
  {
    value: "failed",
    label: "Fallidos",
    tone: "danger",
    icon: "alert",
    hint: "Revisar y reprocesar",
  },
  {
    value: "received",
    label: "Pendientes",
    tone: "gold",
    icon: "clock",
    hint: "Recibidos sin procesar",
  },
  {
    value: "ignored",
    label: "Ignorados",
    tone: "warning",
    icon: "minus",
    hint: "Sin acción necesaria",
  },
  { value: "processed", label: "Procesados", tone: "success", icon: "check", hint: "Aplicados" },
];

function StripeEventsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/admin/operaciones/stripe" });
  const status: StatusFilter = search.status ?? "all";
  const setStatus = (s: StatusFilter) =>
    void navigate({ search: { status: s === "all" ? undefined : s }, replace: true });
  const { flash, showFlash } = useFlash();
  const [rows, setRows] = useState<StripeEventRow[]>([]);
  const [allCounts, setAllCounts] = useState<Record<string, number> | null>(null);
  const [open, setOpen] = useState<StripeEventRow | null>(null);
  const [confirm, setConfirm] = useState<StripeEventRow | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [soloError, setSoloError] = useState(false);
  const env = getAdminEnv();
  const demo = !cloudEnabled();

  async function load() {
    if (!cloudEnabled()) {
      setLoading(false);
      return;
    }
    setErr(null);
    setLoading(true);
    try {
      const res = await adminListStripeEvents({ data: { environment: env, status, limit: 200 } });
      if ("error" in res) setErr(res.error);
      else {
        setRows(res);
        // Los contadores del riel salen de la consulta sin filtro.
        if (status === "all") {
          const c: Record<string, number> = { all: res.length };
          for (const r of res) c[r.status] = (c[r.status] ?? 0) + 1;
          setAllCounts(c);
        }
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No se pudo cargar la bitácora.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, env]);

  async function reprocess(r: StripeEventRow) {
    setBusy(r.stripe_event_id);
    try {
      const res = await adminReprocessStripeEvent({ data: { stripeEventId: r.stripe_event_id } });
      if ("error" in res) {
        setErr(res.error);
        showFlash("No se pudo reprocesar el evento", true);
      } else showFlash("Evento reprocesado");
      await load();
    } catch (e) {
      showFlash(e instanceof Error ? e.message : "No se pudo reprocesar el evento", true);
    } finally {
      setBusy(null);
    }
  }

  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!soloError || !!r.error_message) &&
        (!t ||
          r.type.toLowerCase().includes(t) ||
          stripeTypeLabel(r.type).toLowerCase().includes(t) ||
          (r.user_id ?? "").toLowerCase().includes(t) ||
          (r.stripe_subscription_id ?? "").toLowerCase().includes(t) ||
          (r.stripe_customer_id ?? "").toLowerCase().includes(t) ||
          r.stripe_event_id.toLowerCase().includes(t) ||
          (r.error_message ?? "").toLowerCase().includes(t)),
    );
  }, [rows, q, soloError]);

  const canReprocess = (r: StripeEventRow) => r.status === "failed" || r.status === "ignored";

  const columns: Column<StripeEventRow>[] = [
    {
      key: "fecha",
      header: "Fecha",
      numeric: true,
      cell: (r) => (
        <span title={new Date(r.received_at).toLocaleString("es-MX")}>
          {shortDateTime(r.received_at)}
        </span>
      ),
    },
    {
      key: "tipo",
      header: "Evento",
      cell: (r) => (
        <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
          <span className="adm-cell-title">{stripeTypeLabel(r.type)}</span>
          <span className="adm-cell-sub adm-num">{r.type}</span>
        </span>
      ),
    },
    {
      key: "estado",
      header: "Estado",
      cell: (r) => {
        const s = stripeEventStatus(r.status);
        return (
          <Pill size="sm" dot tone={s.tone}>
            {s.label}
          </Pill>
        );
      },
    },
    {
      key: "usuario",
      header: "Usuario / Suscripción",
      stopRowClick: true,
      cell: (r) => (
        <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
          {r.user_id ? (
            <Link
              to="/admin/perfil"
              search={{ id: r.user_id }}
              className="adm-link adm-num"
              style={{ fontSize: 12 }}
            >
              {r.user_id.slice(0, 8)}… <Icon n="chevR" size={12} />
            </Link>
          ) : (
            <span className="adm-muted">—</span>
          )}
          {r.stripe_subscription_id && (
            <span className="adm-cell-sub adm-num">{r.stripe_subscription_id}</span>
          )}
        </span>
      ),
    },
    {
      key: "error",
      header: "Error",
      wrap: true,
      width: 260,
      cell: (r) =>
        r.error_message ? (
          <span style={{ color: "var(--adm-danger)", fontSize: 12.5, overflowWrap: "anywhere" }}>
            {r.error_message}
          </span>
        ) : (
          <span className="adm-muted">—</span>
        ),
    },
    {
      key: "acciones",
      header: "Acciones",
      srHeader: true,
      align: "right",
      stopRowClick: true,
      cell: (r) => (
        <span style={{ display: "inline-flex", gap: 6 }}>
          <Button size="sm" variant="ghost" onClick={() => setOpen(r)}>
            Detalle
          </Button>
          {canReprocess(r) && (
            <Button
              size="sm"
              icon="refresh"
              loading={busy === r.stripe_event_id}
              onClick={() => setConfirm(r)}
            >
              Reprocesar
            </Button>
          )}
        </span>
      ),
    },
  ];

  const openStatus = open ? stripeEventStatus(open.status) : null;

  return (
    <AdminShell
      title="Eventos de Stripe"
      active="operaciones_stripe"
      maxWidth={1320}
      backTo={{ label: "Panel de control", to: "/admin/operaciones" }}
      description={`Cada webhook que manda Stripe y cómo lo procesó FlightPath. Si uno falla, revisa el error y reprocésalo. Ambiente: ${env === "live" ? "real (live)" : "pruebas (sandbox)"}, se cambia en el Panel de control.`}
      actions={
        <Button
          icon="refresh"
          loading={loading && !demo}
          disabled={demo}
          onClick={() => void load()}
        >
          Actualizar
        </Button>
      }
    >
      <Flash flash={flash} />
      <div className="adm-stack-lg">
        <div className="adm-stack">
          {demo && (
            <Notice tone="info" title="Modo demo">
              Los webhooks de Stripe se guardan en la base real. Aquí verás la estructura de la
              bitácora sin eventos.
            </Notice>
          )}
          {err && (
            <Notice
              tone="error"
              title="No se pudo completar la operación"
              action={
                <Button size="sm" icon="refresh" onClick={() => void load()}>
                  Reintentar
                </Button>
              }
            >
              {err}
            </Notice>
          )}

          <div className="adm-rail" role="group" aria-label="Filtrar por estado">
            {STATUS_RAIL.map((s) => (
              <KpiTile
                key={s.value}
                compact
                icon={s.icon}
                tone={s.tone}
                label={s.label}
                value={allCounts ? (allCounts[s.value] ?? 0).toLocaleString("es-MX") : "—"}
                hint={s.hint}
                active={status === s.value}
                onClick={() => setStatus(s.value)}
              />
            ))}
          </div>

          <div className="adm-filter-panel">
            <div className="adm-toolbar">
              <SearchInput
                className="adm-grow"
                value={q}
                onChange={setQ}
                placeholder="Buscar por tipo, usuario, suscripción, ID de evento o error"
                label="Buscar evento"
              />
              <FilterChip
                pressed={soloError}
                onClick={() => setSoloError((x) => !x)}
                icon="alert"
                tone="danger"
              >
                Solo con error
              </FilterChip>
            </div>
          </div>

          <div className="adm-result-line" aria-live="polite">
            <span>
              <strong>{visibles.length}</strong> de <strong>{rows.length}</strong> eventos
              {status !== "all" &&
                ` · ${STATUS_RAIL.find((s) => s.value === status)?.label.toLowerCase()}`}
            </span>
            {(q || soloError || status !== "all") && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setQ("");
                  setSoloError(false);
                  setStatus("all");
                }}
              >
                Limpiar filtros
              </Button>
            )}
          </div>

          <DataTable
            caption="Bitácora de eventos de Stripe"
            columns={columns}
            rows={visibles}
            rowKey={(r) => r.id}
            onRowClick={setOpen}
            rowLabel={(r) => `Ver detalle de ${stripeTypeLabel(r.type)}`}
            selectedKey={open?.id ?? null}
            loading={loading && rows.length === 0 && !demo}
            minWidth={1000}
            maxHeight="70vh"
            empty={{
              icon: "refresh",
              title: demo
                ? "Disponible con la base real"
                : rows.length
                  ? "Ningún evento coincide"
                  : "Sin eventos registrados aún",
              text: rows.length ? "Cambia la búsqueda o los filtros." : undefined,
            }}
            renderCard={(r) => {
              const s = stripeEventStatus(r.status);
              return (
                <>
                  <div className="adm-card-row-head">
                    <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
                      <span className="adm-cell-title">{stripeTypeLabel(r.type)}</span>
                      <span
                        className="adm-cell-sub adm-num"
                        style={{ overflowWrap: "anywhere", whiteSpace: "normal" }}
                      >
                        {r.type}
                      </span>
                    </span>
                    <Pill size="sm" dot tone={s.tone}>
                      {s.label}
                    </Pill>
                  </div>
                  {r.error_message && (
                    <p
                      style={{
                        margin: "8px 0 0",
                        color: "var(--adm-danger)",
                        fontSize: 12.5,
                        overflowWrap: "anywhere",
                      }}
                    >
                      {r.error_message}
                    </p>
                  )}
                  <div className="adm-card-row-meta">
                    <span className="adm-num">{shortDateTime(r.received_at)}</span>
                    {r.user_id && <span className="adm-num">{r.user_id.slice(0, 8)}…</span>}
                  </div>
                </>
              );
            }}
          />
        </div>

        <BillingAuditCard env={env} demo={demo} />
      </div>

      <Drawer
        open={open !== null}
        onClose={() => setOpen(null)}
        width={600}
        label={open ? `Evento ${open.type}` : "Evento"}
        title={
          open && (
            <div style={{ minWidth: 0 }}>
              <p className="adm-eyebrow">Evento de Stripe</p>
              <div className="adm-display" style={{ fontSize: 24, lineHeight: 1.1 }}>
                {stripeTypeLabel(open.type)}
              </div>
              <div className="adm-num adm-muted" style={{ fontSize: 12, overflowWrap: "anywhere" }}>
                {open.type}
              </div>
            </div>
          )
        }
        footer={
          open && (
            <div className="adm-btn-row" style={{ width: "100%", justifyContent: "flex-end" }}>
              {open.user_id && (
                <Link
                  to="/admin/perfil"
                  search={{ id: open.user_id }}
                  className={buttonClass("secondary")}
                >
                  Abrir perfil
                </Link>
              )}
              {canReprocess(open) && (
                <Button
                  variant="primary"
                  icon="refresh"
                  loading={busy === open.stripe_event_id}
                  onClick={() => setConfirm(open)}
                >
                  Reprocesar
                </Button>
              )}
            </div>
          )
        }
      >
        {open && openStatus && (
          <>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
              <Pill dot tone={openStatus.tone}>
                {openStatus.label}
              </Pill>
              <Pill tone="neutral" mono>
                {open.environment}
              </Pill>
            </div>
            {open.error_message && (
              <Notice tone="error" title="Error al procesar">
                <span style={{ overflowWrap: "anywhere" }}>{open.error_message}</span>
              </Notice>
            )}
            <DrawerSection title="Datos">
              <DescriptionList
                layout="rows"
                items={[
                  { label: "Recibido", value: new Date(open.received_at).toLocaleString("es-MX") },
                  {
                    label: "Procesado",
                    value: open.processed_at
                      ? new Date(open.processed_at).toLocaleString("es-MX")
                      : "—",
                  },
                  {
                    label: "ID de evento",
                    value: (
                      <span className="adm-num" style={{ overflowWrap: "anywhere" }}>
                        {open.stripe_event_id}
                      </span>
                    ),
                  },
                  {
                    label: "Suscripción",
                    value: (
                      <span className="adm-num" style={{ overflowWrap: "anywhere" }}>
                        {open.stripe_subscription_id ?? "—"}
                      </span>
                    ),
                  },
                  {
                    label: "Cliente",
                    value: (
                      <span className="adm-num" style={{ overflowWrap: "anywhere" }}>
                        {open.stripe_customer_id ?? "—"}
                      </span>
                    ),
                  },
                  {
                    label: "Usuario",
                    value: (
                      <span className="adm-num" style={{ overflowWrap: "anywhere" }}>
                        {open.user_id ?? "—"}
                      </span>
                    ),
                  },
                ]}
              />
            </DrawerSection>
            <DrawerSection title="Carga útil">
              <JsonBlock value={open.payload} label="JSON del webhook" />
            </DrawerSection>
          </>
        )}
      </Drawer>

      <ConfirmDialog
        open={confirm !== null}
        title="Reprocesar evento"
        body={
          confirm ? (
            <>
              Se volverá a aplicar <strong>{stripeTypeLabel(confirm.type)}</strong> (
              <span className="adm-num">{confirm.stripe_event_id}</span>). Puede cambiar el plan o
              la suscripción del usuario según lo que diga Stripe.
            </>
          ) : null
        }
        confirmLabel="Sí, reprocesar"
        busy={confirm !== null && busy === confirm.stripe_event_id}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const r = confirm;
          setConfirm(null);
          if (r) void reprocess(r);
        }}
      />
    </AdminShell>
  );
}

/** Bitácora de la app: checkout, portal, sincronización de plan y webhooks. */
function BillingAuditCard({ env, demo }: { env: "sandbox" | "live"; demo: boolean }) {
  const [rows, setRows] = useState<BillingAuditRow[]>([]);
  const [event, setEvent] = useState("all");
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<BillingAuditRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [soloFallos, setSoloFallos] = useState(false);

  useEffect(() => {
    if (!cloudEnabled()) {
      setLoading(false);
      return;
    }
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const res = await adminListBillingAudit({ data: { environment: env, event, limit: 200 } });
        if (!alive) return;
        if ("error" in res) setErr(res.error);
        else {
          setErr(null);
          setRows(res);
        }
      } catch (e) {
        if (alive) setErr(e instanceof Error ? e.message : "No se pudo cargar la bitácora.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [env, event]);

  const visibles = soloFallos ? rows.filter((r) => !r.ok) : rows;

  const columns: Column<BillingAuditRow>[] = [
    {
      key: "fecha",
      header: "Fecha",
      numeric: true,
      cell: (r) => (
        <span title={new Date(r.created_at).toLocaleString("es-MX")}>
          {shortDateTime(r.created_at)}
        </span>
      ),
    },
    {
      key: "evento",
      header: "Evento",
      wrap: true,
      cell: (r) => {
        const e = billingEvent(r.event);
        return (
          <span style={{ display: "grid", gap: 4, justifyItems: "start" }}>
            <Pill size="sm" tone={e.tone} icon={r.ok ? undefined : "alert"}>
              {e.label}
            </Pill>
            {!r.ok && r.message && (
              <span style={{ color: "var(--adm-danger)", fontSize: 12, overflowWrap: "anywhere" }}>
                {r.message}
              </span>
            )}
          </span>
        );
      },
    },
    {
      key: "origen",
      header: "Origen",
      cell: (r) => (
        <span className="adm-num" style={{ fontSize: 12 }}>
          {r.source}
        </span>
      ),
    },
    {
      key: "usuario",
      header: "Usuario",
      stopRowClick: true,
      cell: (r) =>
        r.user_id ? (
          <Link
            to="/admin/perfil"
            search={{ id: r.user_id }}
            className="adm-link adm-num"
            style={{ fontSize: 12 }}
          >
            {r.user_id.slice(0, 8)}…
          </Link>
        ) : (
          <span className="adm-muted">—</span>
        ),
    },
    {
      key: "detalle",
      header: "Detalle",
      srHeader: true,
      align: "right",
      stopRowClick: true,
      cell: (r) => (
        <Button size="sm" variant="ghost" onClick={() => setOpen(r)}>
          Ver
        </Button>
      ),
    },
  ];

  return (
    <Panel
      icon="list"
      title="Bitácora de facturación (app)"
      subtitle="Lo que hizo la app de su lado: checkout, portal, cambios y sincronización de plan, webhooks. Sirve para explicar diferencias entre lo que ve el alumno y lo que dice Stripe."
    >
      <div className="adm-stack" style={{ gap: 12 }}>
        <div className="adm-toolbar">
          <SelectInput
            value={event}
            onChange={(e) => setEvent(e.target.value)}
            aria-label="Filtrar por evento"
            style={{ width: "auto", flex: "1 1 220px", maxWidth: 320 }}
          >
            <option value="all">Todos los eventos</option>
            {Object.entries(BILLING_EVENT).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </SelectInput>
          <FilterChip
            pressed={soloFallos}
            onClick={() => setSoloFallos((x) => !x)}
            icon="alert"
            tone="danger"
          >
            Solo fallidos
          </FilterChip>
          <span className="adm-result-line" aria-live="polite" style={{ marginLeft: "auto" }}>
            <span>
              <strong>{visibles.length}</strong> registros
            </span>
          </span>
        </div>
        {err && <Notice tone="error">{err}</Notice>}
        <DataTable
          caption="Bitácora de facturación de la app"
          columns={columns}
          rows={visibles}
          rowKey={(r) => r.id}
          onRowClick={setOpen}
          rowLabel={(r) => `Ver detalle de ${billingEvent(r.event).label}`}
          selectedKey={open?.id ?? null}
          loading={loading && rows.length === 0 && !demo}
          minWidth={760}
          maxHeight="60vh"
          dense
          empty={{
            icon: "list",
            title: demo ? "Disponible con la base real" : "Sin registros todavía",
          }}
          renderCard={(r) => {
            const e = billingEvent(r.event);
            return (
              <>
                <div className="adm-card-row-head">
                  <Pill size="sm" tone={e.tone} icon={r.ok ? undefined : "alert"}>
                    {e.label}
                  </Pill>
                  <span className="adm-num adm-muted" style={{ fontSize: 11.5 }}>
                    {shortDateTime(r.created_at)}
                  </span>
                </div>
                {!r.ok && r.message && (
                  <p
                    style={{
                      margin: "8px 0 0",
                      color: "var(--adm-danger)",
                      fontSize: 12.5,
                      overflowWrap: "anywhere",
                    }}
                  >
                    {r.message}
                  </p>
                )}
                <div className="adm-card-row-meta">
                  <span className="adm-num">{r.source}</span>
                  {r.user_id && <span className="adm-num">{r.user_id.slice(0, 8)}…</span>}
                </div>
              </>
            );
          }}
        />
      </div>

      <Drawer
        open={open !== null}
        onClose={() => setOpen(null)}
        width={560}
        label={open ? `Registro ${billingEvent(open.event).label}` : "Registro"}
        title={
          open && (
            <div style={{ minWidth: 0 }}>
              <p className="adm-eyebrow">Bitácora de facturación</p>
              <div className="adm-display" style={{ fontSize: 24, lineHeight: 1.1 }}>
                {billingEvent(open.event).label}
              </div>
              <div className="adm-num adm-muted" style={{ fontSize: 12 }}>
                {open.event}
              </div>
            </div>
          )
        }
        footer={
          open?.user_id ? (
            <Link
              to="/admin/perfil"
              search={{ id: open.user_id }}
              className={buttonClass("primary", "md", "is-block")}
            >
              Abrir perfil <Icon n="chevR" size={15} />
            </Link>
          ) : undefined
        }
      >
        {open && (
          <>
            {!open.ok && (
              <Notice tone="error" title="Falló">
                {open.message ?? "Sin mensaje"}
              </Notice>
            )}
            <DrawerSection title="Datos">
              <DescriptionList
                layout="rows"
                items={[
                  { label: "Fecha", value: new Date(open.created_at).toLocaleString("es-MX") },
                  { label: "Origen", value: <span className="adm-num">{open.source}</span> },
                  { label: "Ambiente", value: <span className="adm-num">{open.environment}</span> },
                  {
                    label: "Usuario",
                    value: (
                      <span className="adm-num" style={{ overflowWrap: "anywhere" }}>
                        {open.user_id ?? "—"}
                      </span>
                    ),
                  },
                ]}
              />
            </DrawerSection>
            <DrawerSection title="Detalle">
              <JsonBlock value={open.detail} label="JSON del registro" />
            </DrawerSection>
          </>
        )}
      </Drawer>
    </Panel>
  );
}
