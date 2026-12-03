/**
 * Admin — Gamificación (FlightPoints).
 *
 * Reglas configurables, economía, historial de cambios, ajustes manuales y
 * alertas de comportamiento raro. Cambiar un monto aquí no reescribe el pasado:
 * las transacciones guardan el snapshot de la regla con la que se otorgaron.
 */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { AdminShell, Flash, useFlash } from "@/components/admin/AdminShell";
import {
  Avatar,
  Button,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  FilterChip,
  FormField,
  KpiGrid,
  KpiTile,
  Notice,
  Panel,
  Pill,
  SearchInput,
  SkeletonRows,
  TabPanel,
  Tabs,
  TextInput,
  Timeline,
  Toggle,
  type Column,
} from "@/components/admin/ui";
import { BarList } from "@/components/admin/ui-extra-ops";
import {
  adminCommunityDirectory,
  adminFpAdjust,
  adminFpBackfill,
  adminFpPanel,
  adminFpRevert,
  adminSaveFpRule,
  type AdminComunidadFila,
} from "@/lib/fp/fp.functions";
import { fpFormat } from "@/lib/fp/shared";
import { fpRuleDiff, shortDateTime } from "@/lib/admin/ops-presentation";
import { cloudEnabled } from "@/lib/store";
import { Callsign, Insignia } from "@/components/comunidad/pieces";

type Tab = "reglas" | "economia" | "historial" | "ajustes" | "alertas";
const TABS: Tab[] = ["reglas", "economia", "historial", "ajustes", "alertas"];

export const Route = createFileRoute("/admin/gamificacion")({
  component: GamificacionPage,
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } => ({
    tab:
      typeof s.tab === "string" && (TABS as string[]).includes(s.tab) ? (s.tab as Tab) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Gamificación — Admin FlightPath" },
      { name: "description", content: "Reglas, economía y auditoría del sistema de FlightPoints." },
      { property: "og:title", content: "Gamificación — Admin FlightPath" },
      { property: "og:description", content: "Panel interno de FlightPoints." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

interface Regla {
  key: string;
  label: string;
  categoria: string;
  fp: number;
  enabled: boolean;
}
interface PanelData {
  reglas: Regla[];
  historial: { id: string; key: string; antes: string; despues: string; createdAt: string }[];
  alertas: { id: string; userId: string; mensaje: string; createdAt: string }[];
  economia: string;
  top: { userId: string; total: number }[];
}

type Pending =
  | { kind: "backfill" }
  | {
      kind: "ajuste";
      userId: string;
      quien: AdminComunidadFila | null;
      amount: number;
      motivo: string;
    }
  | { kind: "reversa"; txId: string; motivo: string }
  | null;

function GamificacionPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/admin/gamificacion" });
  const tab: Tab = search.tab ?? "reglas";
  const setTab = (t: Tab) =>
    void navigate({ search: { tab: t === "reglas" ? undefined : t }, replace: true });
  const { flash, showFlash } = useFlash();
  const [panel, setPanel] = useState<PanelData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [directorio, setDirectorio] = useState<AdminComunidadFila[]>([]);
  const [ajuste, setAjuste] = useState({ userId: "", amount: 0, motivo: "" });
  const [reversa, setReversa] = useState({ txId: "", motivo: "" });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [savingRule, setSavingRule] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [backfillMsg, setBackfillMsg] = useState<string | null>(null);
  const demo = !cloudEnabled();

  const cargar = () => {
    if (!cloudEnabled()) return;
    void adminFpPanel()
      .then((p) => {
        setPanel(p as unknown as PanelData);
        setLoadError(null);
      })
      .catch(() => setLoadError("No se pudo cargar el panel."));
    void adminCommunityDirectory()
      .then(setDirectorio)
      .catch(() => undefined);
  };
  useEffect(cargar, []);

  /** Quién es: indicativo + nombre real, para no mostrar ids crudos. */
  const quien = (userId: string) => directorio.find((f) => f.userId === userId) ?? null;

  /** Acepta id, correo o indicativo del alumno y devuelve su id. */
  const resolverUsuario = (texto: string): string => {
    const t = texto.trim().toLowerCase();
    const f = directorio.find(
      (x) => x.userId === t || x.email.toLowerCase() === t || x.callsign.toLowerCase() === t,
    );
    return f?.userId ?? texto.trim();
  };
  const ajusteQuien = ajuste.userId.trim() ? quien(resolverUsuario(ajuste.userId)) : null;

  const guardarRegla = async (r: Regla, fp: number, enabled: boolean) => {
    setSavingRule(r.key);
    try {
      await adminSaveFpRule({ data: { key: r.key, fp, enabled } });
      showFlash(`Regla “${r.label}” actualizada.`);
      setDraft((d) => {
        const n = { ...d };
        delete n[r.key];
        return n;
      });
      cargar();
    } catch {
      showFlash("No se pudo guardar la regla.", true);
    } finally {
      setSavingRule(null);
    }
  };

  const eco: Record<string, unknown> = useMemo(() => {
    try {
      return panel ? (JSON.parse(panel.economia) as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }, [panel]);
  const porActividad =
    (eco["por_actividad"] as { tipo: string; fp: number; n: number }[] | undefined) ?? [];
  const reglas = panel?.reglas ?? [];
  const categorias = Array.from(new Set(reglas.map((r) => r.categoria))).sort();
  const reglaLabel = (key: string) => reglas.find((r) => r.key === key)?.label ?? key;
  const reglasVisibles = reglas.filter(
    (r) =>
      (!cat || r.categoria === cat) &&
      (!q.trim() || `${r.label} ${r.key}`.toLowerCase().includes(q.trim().toLowerCase())),
  );
  const activas = reglas.filter((r) => r.enabled).length;
  const n = (k: string) => (panel ? fpFormat(Number(eco[k] ?? 0)) : "—");

  const ejecutar = async () => {
    const p = pending;
    if (!p) return;
    setBusy(true);
    try {
      if (p.kind === "backfill") {
        setBackfillMsg("Recalculando FlightPoints de todos los alumnos…");
        const r = await adminFpBackfill();
        const msg = `Listo: ${r.usuarios} alumnos revisados, ${fpFormat(r.fpNuevo)} FP nuevos.`;
        setBackfillMsg(msg);
        showFlash(msg);
      } else if (p.kind === "ajuste") {
        await adminFpAdjust({ data: { userId: p.userId, amount: p.amount, motivo: p.motivo } });
        showFlash("Ajuste aplicado.");
        setAjuste({ userId: "", amount: 0, motivo: "" });
      } else {
        await adminFpRevert({ data: { txId: p.txId, motivo: p.motivo } });
        showFlash("Transacción revertida.");
        setReversa({ txId: "", motivo: "" });
      }
      cargar();
    } catch (e) {
      if (p.kind === "backfill") setBackfillMsg(null);
      showFlash(
        p.kind === "backfill"
          ? "No se pudo recalcular."
          : e instanceof Error
            ? e.message
            : "No se pudo completar la operación.",
        true,
      );
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  const ruleColumns: Column<Regla>[] = [
    {
      key: "regla",
      header: "Regla",
      cell: (r) => (
        <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
          <span className="adm-cell-title">{r.label}</span>
          <span className="adm-cell-sub adm-num">{r.key}</span>
        </span>
      ),
    },
    {
      key: "categoria",
      header: "Categoría",
      cell: (r) => (
        <Pill size="sm" tone="neutral">
          {r.categoria}
        </Pill>
      ),
    },
    {
      key: "fp",
      header: "FP por evento",
      align: "right",
      stopRowClick: true,
      width: 230,
      cell: (r) => fpEditor(r),
    },
    {
      key: "estado",
      header: "Estado",
      stopRowClick: true,
      width: 150,
      cell: (r) => (
        <Toggle
          checked={r.enabled}
          disabled={demo || savingRule === r.key}
          onChange={(next) => void guardarRegla(r, r.fp, next)}
          label={r.enabled ? "Activa" : "Apagada"}
        />
      ),
    },
  ];

  function fpEditor(r: Regla) {
    const value = draft[r.key] ?? String(r.fp);
    const num = Number(value);
    const dirty = value !== String(r.fp);
    const invalid = value.trim() === "" || !Number.isFinite(num) || num < 0;
    return (
      <span
        style={{ display: "inline-flex", gap: 6, alignItems: "center", justifyContent: "flex-end" }}
      >
        <TextInput
          type="number"
          min={0}
          inputMode="numeric"
          aria-label={`FP de ${r.label}`}
          value={value}
          disabled={demo}
          invalid={dirty && invalid}
          className="adm-num"
          style={{ width: 92, textAlign: "right" }}
          onChange={(e) => setDraft((d) => ({ ...d, [r.key]: e.target.value }))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && dirty && !invalid) void guardarRegla(r, num, r.enabled);
            if (e.key === "Escape" && dirty) {
              e.stopPropagation();
              setDraft((d) => {
                const n2 = { ...d };
                delete n2[r.key];
                return n2;
              });
            }
          }}
        />
        {dirty ? (
          <Button
            size="sm"
            variant="primary"
            disabled={invalid}
            loading={savingRule === r.key}
            onClick={() => void guardarRegla(r, num, r.enabled)}
          >
            Guardar
          </Button>
        ) : (
          <span style={{ width: 74 }} aria-hidden="true" />
        )}
      </span>
    );
  }

  const ajusteValido =
    ajuste.userId.trim() !== "" &&
    ajuste.amount !== 0 &&
    Number.isFinite(ajuste.amount) &&
    ajuste.motivo.trim() !== "";
  const reversaValida = reversa.txId.trim() !== "" && reversa.motivo.trim() !== "";

  return (
    <AdminShell
      title="Gamificación"
      active="gamificacion"
      maxWidth={1240}
      description="FlightPoints: cuánto vale cada actividad, cómo se mueve la economía, quién lidera y qué comportamientos raros detecta el sistema. Cambiar un monto no reescribe el pasado: cada transacción guarda la regla con la que se otorgó."
      actions={
        <Button
          icon="refresh"
          loading={busy && pending?.kind === "backfill"}
          disabled={demo}
          onClick={() => setPending({ kind: "backfill" })}
        >
          Recalcular desde actividad real
        </Button>
      }
    >
      <Flash flash={flash} />
      <div className="adm-stack-lg">
        <div className="adm-stack" style={{ gap: 10 }}>
          {demo && (
            <Notice tone="info" title="Modo demo">
              Las reglas, saldos y transacciones de FlightPoints viven en la base real. Aquí verás
              la estructura del panel sin datos.
            </Notice>
          )}
          {loadError && <ErrorState detail={loadError} onRetry={cargar} />}
          {backfillMsg && (
            <Notice tone="ok" title="Recalcular FlightPoints">
              {backfillMsg} La sincronización también corre sola cada hora.
            </Notice>
          )}
        </div>

        <KpiGrid>
          <KpiTile icon="calendar" tone="gold" label="FP esta semana" value={n("semana")} />
          <KpiTile icon="chart" tone="info" label="FP este mes" value={n("mes")} />
          <KpiTile icon="trophy" tone="violet" label="FP histórico" value={n("historico")} />
          <KpiTile
            icon="users"
            tone="success"
            label="Usuarios con FP"
            value={n("usuarios")}
            hint={panel ? `${n("transacciones")} transacciones` : undefined}
          />
        </KpiGrid>

        <div>
          <Tabs<Tab>
            label="Secciones de gamificación"
            idBase="fp"
            value={tab}
            onChange={setTab}
            tabs={[
              {
                id: "reglas",
                label: "Reglas",
                icon: "settings",
                count: panel ? reglas.length : null,
              },
              { id: "economia", label: "Economía", icon: "chart" },
              {
                id: "historial",
                label: "Historial",
                icon: "clock",
                count: panel ? panel.historial.length : null,
              },
              { id: "ajustes", label: "Ajustes", icon: "edit" },
              {
                id: "alertas",
                label: "Alertas",
                icon: "alert",
                count: panel && panel.alertas.length > 0 ? panel.alertas.length : null,
              },
            ]}
          />

          <TabPanel id="reglas" idBase="fp" active={tab === "reglas"}>
            <div className="adm-stack" style={{ paddingTop: 18 }}>
              <div className="adm-filter-panel">
                <div className="adm-toolbar">
                  <SearchInput
                    className="adm-grow"
                    value={q}
                    onChange={setQ}
                    placeholder="Buscar regla"
                    label="Buscar regla"
                  />
                </div>
                {categorias.length > 1 && (
                  <div className="adm-toolbar-row" role="group" aria-label="Filtrar por categoría">
                    <FilterChip pressed={cat === null} onClick={() => setCat(null)}>
                      Todas
                    </FilterChip>
                    {categorias.map((c) => (
                      <FilterChip
                        key={c}
                        pressed={cat === c}
                        count={reglas.filter((r) => r.categoria === c).length}
                        onClick={() => setCat(cat === c ? null : c)}
                      >
                        {c}
                      </FilterChip>
                    ))}
                  </div>
                )}
              </div>
              <p className="adm-result-line" aria-live="polite">
                <span>
                  <strong>{reglasVisibles.length}</strong> de <strong>{reglas.length}</strong>{" "}
                  reglas · <strong>{activas}</strong> activas
                </span>
                <span>
                  Cambia el monto y pulsa Guardar (o Enter). El interruptor guarda al momento.
                </span>
              </p>
              <DataTable
                caption="Reglas de FlightPoints"
                columns={ruleColumns}
                rows={reglasVisibles}
                rowKey={(r) => r.key}
                loading={!panel && !demo && !loadError}
                minWidth={780}
                empty={{
                  icon: "settings",
                  title: demo ? "Disponible con la base real" : "Ninguna regla coincide",
                }}
                renderCard={(r) => (
                  <>
                    <div className="adm-card-row-head">
                      <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
                        <span className="adm-cell-title">{r.label}</span>
                        <span className="adm-cell-sub">{r.categoria}</span>
                      </span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 10,
                        alignItems: "center",
                        justifyContent: "space-between",
                        marginTop: 10,
                      }}
                    >
                      {fpEditor(r)}
                      <Toggle
                        checked={r.enabled}
                        disabled={demo || savingRule === r.key}
                        onChange={(next) => void guardarRegla(r, r.fp, next)}
                        label={r.enabled ? "Activa" : "Apagada"}
                      />
                    </div>
                  </>
                )}
              />
            </div>
          </TabPanel>

          <TabPanel id="economia" idBase="fp" active={tab === "economia"}>
            <div className="adm-grid-2" style={{ paddingTop: 18 }}>
              <Panel
                icon="chart"
                title="FP por actividad"
                subtitle="Cuántos puntos ha dado cada tipo de actividad."
              >
                {!panel ? (
                  demo ? (
                    <EmptyState compact icon="chart" title="Disponible con la base real" />
                  ) : (
                    <SkeletonRows rows={4} />
                  )
                ) : porActividad.length === 0 ? (
                  <EmptyState compact icon="chart" title="Sin transacciones todavía" />
                ) : (
                  <BarList
                    label="FlightPoints por actividad"
                    rows={[...porActividad]
                      .sort((a, b) => b.fp - a.fp)
                      .map((a) => ({
                        key: a.tipo,
                        label: a.tipo,
                        value: a.fp,
                        display: `${fpFormat(a.fp)} FP`,
                        aside: `${a.n.toLocaleString("es-MX")} transacciones`,
                        tone: a.fp < 0 ? "danger" : "gold",
                      }))}
                  />
                )}
              </Panel>
              <Panel
                icon="trophy"
                title="Top 20 saldos"
                subtitle="Indicativo, alumno real y saldo de FP."
                body="flush"
              >
                {!panel ? (
                  demo ? (
                    <EmptyState compact icon="trophy" title="Disponible con la base real" />
                  ) : (
                    <div style={{ padding: "0 18px" }}>
                      <SkeletonRows rows={5} />
                    </div>
                  )
                ) : panel.top.length === 0 ? (
                  <EmptyState compact icon="trophy" title="Nadie tiene FP todavía" />
                ) : (
                  <ol className="cm-root" style={{ listStyle: "none", margin: 0, padding: 0 }}>
                    {panel.top.map((t, i) => {
                      const qn = quien(t.userId);
                      return (
                        <li key={t.userId}>
                          <Link
                            to="/admin/perfil"
                            search={{ id: t.userId }}
                            className="adm-row"
                            style={{
                              display: "grid",
                              gridTemplateColumns: "24px auto minmax(0,1fr) auto",
                              alignItems: "center",
                              gap: 10,
                              padding: "9px 18px",
                              borderTop: i ? "1px solid var(--adm-line)" : undefined,
                            }}
                          >
                            <span
                              className="adm-num"
                              style={{
                                fontSize: 11,
                                color: i < 3 ? "var(--adm-gold-2)" : "var(--adm-text-3)",
                              }}
                            >
                              {String(i + 1).padStart(2, "0")}
                            </span>
                            {qn ? (
                              <Insignia callsign={qn.callsign} size={28} />
                            ) : (
                              <Avatar name={t.userId} size={28} />
                            )}
                            <span style={{ display: "grid", minWidth: 0 }}>
                              <strong
                                className="adm-truncate"
                                style={{ color: "var(--adm-text)", fontSize: 13 }}
                              >
                                {qn ? (
                                  <Callsign texto={qn.callsign} />
                                ) : (
                                  <span className="adm-num">{t.userId.slice(0, 8)}…</span>
                                )}
                              </strong>
                              {qn && (
                                <small
                                  className="adm-truncate adm-muted"
                                  style={{ fontSize: 11.5 }}
                                >
                                  {qn.nombre || qn.email} ·{" "}
                                  {qn.privacidad === "nombre" ? "muestra su nombre" : "anónimo"}
                                </small>
                              )}
                            </span>
                            <span className="adm-num adm-strong" style={{ fontSize: 13 }}>
                              {fpFormat(t.total)} FP
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </Panel>
            </div>
          </TabPanel>

          <TabPanel id="historial" idBase="fp" active={tab === "historial"}>
            <div style={{ paddingTop: 18 }}>
              <Panel
                icon="clock"
                title="Cambios a las reglas"
                subtitle="Los últimos 50, del más reciente al más antiguo."
              >
                <Timeline
                  empty={
                    <EmptyState
                      compact
                      icon="clock"
                      title={demo ? "Disponible con la base real" : "Sin cambios registrados"}
                    />
                  }
                  items={(panel?.historial ?? []).map((h) => {
                    const diff = fpRuleDiff(h.antes, h.despues);
                    return {
                      id: h.id,
                      tone: "gold",
                      title: reglaLabel(h.key),
                      meta: <span className="adm-num">{h.key}</span>,
                      body:
                        diff.length > 0 ? (
                          <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                            {diff.map((d) => (
                              <Pill key={d} size="sm" tone="neutral" mono>
                                {d}
                              </Pill>
                            ))}
                          </span>
                        ) : (
                          <span className="adm-muted">Guardada sin cambios</span>
                        ),
                      time: shortDateTime(h.createdAt),
                    };
                  })}
                />
              </Panel>
            </div>
          </TabPanel>

          <TabPanel id="ajustes" idBase="fp" active={tab === "ajustes"}>
            <div className="adm-grid-2" style={{ paddingTop: 18 }}>
              <Panel
                icon="plus"
                title="Ajuste manual"
                subtitle="Suma o resta FP a un alumno, con motivo. Queda en su historial como “Ajuste manual del equipo”."
                footer={
                  <Button
                    variant="primary"
                    disabled={demo || !ajusteValido}
                    onClick={() =>
                      setPending({
                        kind: "ajuste",
                        userId: resolverUsuario(ajuste.userId),
                        quien: ajusteQuien,
                        amount: ajuste.amount,
                        motivo: ajuste.motivo.trim(),
                      })
                    }
                  >
                    Aplicar ajuste
                  </Button>
                }
              >
                <div className="adm-stack" style={{ gap: 12 }}>
                  <FormField
                    label="Alumno"
                    htmlFor="fp-aj-user"
                    required
                    hint={
                      !ajuste.userId.trim()
                        ? "ID, correo o indicativo."
                        : ajusteQuien
                          ? `Se aplicará a ${ajusteQuien.callsign} · ${ajusteQuien.nombre || ajusteQuien.email}`
                          : "No está en el directorio de Comunidad: se usará el texto tal cual como ID."
                    }
                  >
                    <TextInput
                      id="fp-aj-user"
                      icon="user"
                      value={ajuste.userId}
                      onChange={(e) => setAjuste({ ...ajuste, userId: e.target.value })}
                      placeholder="ID, correo o indicativo del alumno"
                      disabled={demo}
                      autoComplete="off"
                    />
                  </FormField>
                  <FormField
                    label="FP"
                    htmlFor="fp-aj-amount"
                    required
                    hint="Usa un número negativo para restar."
                  >
                    <TextInput
                      id="fp-aj-amount"
                      type="number"
                      inputMode="numeric"
                      value={ajuste.amount}
                      onChange={(e) => setAjuste({ ...ajuste, amount: Number(e.target.value) })}
                      disabled={demo}
                      className="adm-num"
                    />
                  </FormField>
                  <FormField label="Motivo" htmlFor="fp-aj-motivo" required>
                    <TextInput
                      id="fp-aj-motivo"
                      value={ajuste.motivo}
                      onChange={(e) => setAjuste({ ...ajuste, motivo: e.target.value })}
                      placeholder="Compensación por error en el simulador, etc."
                      disabled={demo}
                    />
                  </FormField>
                </div>
              </Panel>

              <Panel
                icon="refresh"
                iconTone="danger"
                tone="danger"
                title="Revertir transacción"
                subtitle="Crea una transacción inversa y marca la original como revertida. El saldo del alumno se recalcula."
                footer={
                  <Button
                    variant="danger"
                    disabled={demo || !reversaValida}
                    onClick={() =>
                      setPending({
                        kind: "reversa",
                        txId: reversa.txId.trim(),
                        motivo: reversa.motivo.trim(),
                      })
                    }
                  >
                    Revertir
                  </Button>
                }
              >
                <div className="adm-stack" style={{ gap: 12 }}>
                  <FormField label="ID de la transacción" htmlFor="fp-rv-tx" required>
                    <TextInput
                      id="fp-rv-tx"
                      value={reversa.txId}
                      onChange={(e) => setReversa({ ...reversa, txId: e.target.value })}
                      placeholder="UUID de fp_transactions"
                      disabled={demo}
                      className="adm-num"
                      autoComplete="off"
                    />
                  </FormField>
                  <FormField label="Motivo" htmlFor="fp-rv-motivo" required>
                    <TextInput
                      id="fp-rv-motivo"
                      value={reversa.motivo}
                      onChange={(e) => setReversa({ ...reversa, motivo: e.target.value })}
                      placeholder="Puntos otorgados por error"
                      disabled={demo}
                    />
                  </FormField>
                </div>
              </Panel>
            </div>
          </TabPanel>

          <TabPanel id="alertas" idBase="fp" active={tab === "alertas"}>
            <div style={{ paddingTop: 18 }}>
              <Panel
                icon="alert"
                title="Comportamiento raro"
                subtitle="Lo que el sistema marcó para revisar (las últimas 50)."
              >
                <Timeline
                  empty={
                    <EmptyState
                      compact
                      icon="checkCircle"
                      title={demo ? "Disponible con la base real" : "Sin alertas"}
                      text={demo ? undefined : "Nada fuera de lo normal."}
                    />
                  }
                  items={(panel?.alertas ?? []).map((a) => {
                    const qn = quien(a.userId);
                    return {
                      id: a.id,
                      tone: "warning",
                      icon: "alert",
                      title: a.mensaje,
                      meta: (
                        <Link
                          to="/admin/perfil"
                          search={{ id: a.userId }}
                          className="adm-link"
                          style={{ fontWeight: 600 }}
                        >
                          {qn ? (
                            `${qn.callsign} · ${qn.nombre || qn.email}`
                          ) : (
                            <span className="adm-num">{a.userId.slice(0, 8)}…</span>
                          )}
                          <Icon n="chevR" size={12} />
                        </Link>
                      ),
                      time: shortDateTime(a.createdAt),
                    };
                  })}
                />
              </Panel>
            </div>
          </TabPanel>
        </div>
      </div>

      <ConfirmDialog
        open={pending !== null}
        danger={pending?.kind === "reversa" || (pending?.kind === "ajuste" && pending.amount < 0)}
        busy={busy}
        title={
          pending?.kind === "backfill"
            ? "Recalcular FlightPoints"
            : pending?.kind === "ajuste"
              ? pending.amount < 0
                ? "Restar FlightPoints"
                : "Sumar FlightPoints"
              : "Revertir transacción"
        }
        body={
          pending?.kind === "backfill" ? (
            "Se revisará la actividad real de todos los alumnos y se otorgarán los FP que falten. Puede tardar un poco."
          ) : pending?.kind === "ajuste" ? (
            <>
              ¿{pending.amount < 0 ? "Restar" : "Sumar"}{" "}
              <strong className="adm-num">{fpFormat(Math.abs(pending.amount))} FP</strong> a{" "}
              <strong>
                {pending.quien
                  ? `${pending.quien.callsign} (${pending.quien.nombre || pending.quien.email})`
                  : pending.userId}
              </strong>
              ? Motivo: “{pending.motivo}”.
            </>
          ) : pending?.kind === "reversa" ? (
            <>
              Se revertirá la transacción <strong className="adm-num">{pending.txId}</strong> con el
              motivo “{pending.motivo}”. El saldo del alumno baja (o sube) en la misma cantidad.
            </>
          ) : null
        }
        confirmLabel={
          pending?.kind === "backfill"
            ? "Sí, recalcular"
            : pending?.kind === "ajuste"
              ? "Sí, aplicar"
              : "Sí, revertir"
        }
        onCancel={() => setPending(null)}
        onConfirm={() => void ejecutar()}
      />
    </AdminShell>
  );
}
