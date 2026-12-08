/**
 * Panel Admin — Disputas y evidencias (Evidence Engine).
 *
 * Lista las disputas de Stripe recibidas por webhook (charge.dispute.*) y
 * genera el expediente de defensa de cualquier estudiante: score de
 * ganabilidad con razones, resumen ejecutivo, línea de tiempo cronológica
 * (evidencias + facturación + Stripe + soporte), uso real del producto,
 * términos aceptados y cobros con señal de riesgo. Exportable como JSON o
 * imprimible como PDF (Ctrl/Cmd+P) listo para subir a Stripe.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { AdminShell, Flash, useFlash } from "@/components/admin/AdminShell";
import {
  Button,
  DataTable,
  DescriptionList,
  EmptyState,
  FilterChip,
  FormField,
  KpiGrid,
  KpiTile,
  Meter,
  Notice,
  Panel,
  Pill,
  Segmented,
  TextInput,
  Timeline,
  type Column,
} from "@/components/admin/ui";
import { cloudEnabled } from "@/lib/store";
import {
  adminEvidenceDossier,
  adminListDisputes,
  type DisputeRow,
  type EvidenceDossier,
} from "@/lib/evidence.functions";
import type { StripeEnv } from "@/lib/stripe.server";
import { shortDate } from "@/lib/admin/admin-presentation";
import {
  daysUntil,
  deadlineText,
  deadlineTone,
  disputeReason,
  disputeStatus,
  dossierSourceTone,
  fmtMoney,
  subStatus,
  winScoreTone,
} from "@/lib/admin/ops-presentation";

export const Route = createFileRoute("/admin/ingresos/disputas")({
  /** `u` (correo o ID): abre el expediente de esa estudiante (p. ej. desde su Perfil). */
  validateSearch: (s: Record<string, unknown>): { u?: string } => ({
    u: typeof s.u === "string" && s.u.trim() ? s.u.trim() : undefined,
  }),
  component: AdminDisputasPage,
  head: () => ({
    meta: [{ title: "Disputas y evidencias | Panel admin FlightPath" }],
  }),
});

const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" }) : "—";

const SOURCES = ["evidencia", "facturación", "stripe", "soporte"] as const;

/** Impresión del expediente: solo el expediente, en tinta negra sobre blanco. */
const PRINT_CSS = `
@media print {
  body * { visibility: hidden !important; }
  #expediente-print, #expediente-print * { visibility: visible !important; }
  #expediente-print { position: absolute; left: 0; top: 0; width: 100%; padding: 24px; }
  #expediente-print, #expediente-print * {
    color: #111 !important; background: transparent !important; box-shadow: none !important;
    border-color: #ccc !important; text-shadow: none !important;
  }
  #expediente-print .adm-panel { break-inside: avoid; margin-bottom: 14px; }
  #expediente-print .adm-meter-fill { background: #555 !important; }
  #expediente-print [data-print-hide] { display: none !important; }
  #expediente-print .adm-x-scroll { max-height: none !important; overflow: visible !important; }
}
`;

function AdminDisputasPage() {
  const { flash, showFlash } = useFlash();
  const [env, setEnv] = useState<StripeEnv>("live");
  const [disputes, setDisputes] = useState<DisputeRow[]>([]);
  const [disputesError, setDisputesError] = useState<string | null>(null);
  const [disputesLoading, setDisputesLoading] = useState(true);
  const { u: prefill } = Route.useSearch();
  const [who, setWho] = useState(prefill ?? "");
  const [loading, setLoading] = useState(false);
  const [dossier, setDossier] = useState<EvidenceDossier | null>(null);
  const [sources, setSources] = useState<Set<string>>(new Set(SOURCES));
  const dossierRef = useRef<HTMLDivElement | null>(null);
  const demo = !cloudEnabled();

  useEffect(() => {
    if (!cloudEnabled()) {
      setDisputesLoading(false);
      return;
    }
    (async () => {
      try {
        const res = await adminListDisputes();
        if ("error" in res) setDisputesError(res.error);
        else setDisputes(res.disputes);
      } catch (e) {
        setDisputesError(e instanceof Error ? e.message : "No se pudieron cargar las disputas.");
      } finally {
        setDisputesLoading(false);
      }
    })();
  }, []);

  async function generate(target?: string) {
    const needle = (target ?? who).trim();
    if (!needle) {
      showFlash("Escribe el correo o ID del estudiante", true);
      return;
    }
    if (!cloudEnabled()) {
      showFlash("El expediente necesita la base real; en la demo no está disponible.", true);
      return;
    }
    setLoading(true);
    setDossier(null);
    try {
      const res = await adminEvidenceDossier({ data: { userIdOrEmail: needle, environment: env } });
      if ("error" in res) showFlash(res.error, true);
      else {
        setDossier(res);
        setSources(new Set(SOURCES));
        showFlash("Expediente generado");
        requestAnimationFrame(() =>
          dossierRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
        );
      }
    } catch (e) {
      showFlash(e instanceof Error ? e.message : "No se pudo generar el expediente.", true);
    } finally {
      setLoading(false);
    }
  }

  // Desde el Perfil (`?u=`): genera el expediente de esa estudiante al entrar.
  useEffect(() => {
    if (prefill && cloudEnabled()) {
      setWho(prefill);
      void generate(prefill);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  function downloadJson() {
    if (!dossier) return;
    const blob = new Blob([JSON.stringify(dossier, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `expediente-${dossier.user.email}-${dossier.generatedAt.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // Resumen de las disputas que ya llegaron (solo presentación).
  const summary = useMemo(() => {
    const now = Date.now();
    let open = 0;
    let dueSoon = 0;
    let won = 0;
    let lost = 0;
    const amountOpen = new Map<string, number>();
    for (const d of disputes) {
      const s = disputeStatus(d.status);
      if (s.open) {
        open++;
        const days = daysUntil(d.evidence_due_by, now);
        if (days !== null && days >= 0 && days <= 7) dueSoon++;
        if (d.amount != null) {
          const cur = (d.currency ?? "").toUpperCase();
          amountOpen.set(cur, (amountOpen.get(cur) ?? 0) + d.amount);
        }
      }
      if (d.status === "won") won++;
      if (d.status === "lost") lost++;
    }
    return { open, dueSoon, won, lost, amountOpen: Array.from(amountOpen) };
  }, [disputes]);

  const timeline = useMemo(
    () => (dossier ? dossier.timeline.filter((t) => sources.has(t.source)) : []),
    [dossier, sources],
  );
  const sourceCount = (s: string) =>
    dossier ? dossier.timeline.filter((t) => t.source === s).length : 0;

  const pickDispute = (d: DisputeRow) => {
    const target = d.email ?? d.user_id ?? "";
    setWho(target);
    void generate(target);
  };

  const columns: Column<DisputeRow>[] = [
    {
      key: "fecha",
      header: "Fecha",
      numeric: true,
      cell: (d) => <span title={fmtDate(d.created_at)}>{shortDate(d.created_at)}</span>,
    },
    {
      key: "estudiante",
      header: "Estudiante",
      stopRowClick: true,
      cell: (d) =>
        d.user_id ? (
          <Link
            to="/admin/estudiantes/perfil"
            search={{ id: d.user_id }}
            className="adm-link"
            style={{ fontWeight: 600 }}
          >
            <span className="adm-truncate" style={{ maxWidth: 220 }}>
              {d.email ?? d.user_id}
            </span>
          </Link>
        ) : (
          <span className="adm-muted">{d.email ?? "—"}</span>
        ),
    },
    { key: "motivo", header: "Motivo", detail: true, cell: (d) => disputeReason(d.reason) },
    {
      key: "monto",
      header: "Monto",
      numeric: true,
      align: "right",
      cell: (d) => (d.amount != null ? fmtMoney(d.amount, d.currency ?? "", 2) : "—"),
    },
    {
      key: "estado",
      header: "Estado",
      cell: (d) => {
        const s = disputeStatus(d.status);
        return (
          <Pill size="sm" dot tone={s.tone}>
            {s.label}
          </Pill>
        );
      },
    },
    {
      key: "vence",
      header: "Evidencia vence",
      cell: (d) => {
        const s = disputeStatus(d.status);
        const days = daysUntil(d.evidence_due_by);
        return (
          <span style={{ display: "grid", gap: 3, justifyItems: "start" }}>
            <span className="adm-num" title={fmtDate(d.evidence_due_by)}>
              {shortDate(d.evidence_due_by)}
            </span>
            {s.open && d.evidence_due_by && (
              <Pill size="sm" tone={deadlineTone(days)}>
                {deadlineText(days)}
              </Pill>
            )}
          </span>
        );
      },
    },
    {
      key: "acciones",
      header: "Acciones",
      srHeader: true,
      align: "right",
      stopRowClick: true,
      cell: (d) =>
        d.email || d.user_id ? (
          <Button
            size="sm"
            variant="primary"
            iconRight="chevR"
            onClick={() => pickDispute(d)}
            disabled={loading}
          >
            Expediente
          </Button>
        ) : null,
    },
  ];

  return (
    <AdminShell
      title="Disputas y evidencias"
      active="operaciones_disputas"
      maxWidth={1180}
      description="Contracargos que llegan de Stripe y el expediente de defensa de cualquier estudiante: uso real, términos aceptados, sesiones, cobros con señal de riesgo y una línea de tiempo lista para imprimir como PDF."
    >
      <Flash flash={flash} />
      <style>{PRINT_CSS}</style>

      <div className="adm-stack-lg">
        {disputesError && (
          <Notice tone="error" title="No se pudieron cargar las disputas">
            {disputesError}
          </Notice>
        )}

        <KpiGrid>
          <KpiTile
            icon="scale"
            tone={summary.open > 0 ? "danger" : "neutral"}
            label="Disputas abiertas"
            value={demo ? "—" : summary.open}
            hint="Requieren respuesta o están en revisión"
          />
          <KpiTile
            icon="clock"
            tone={summary.dueSoon > 0 ? "warning" : "neutral"}
            label="Evidencia vence en 7 días"
            value={demo ? "—" : summary.dueSoon}
            hint="Sube el expediente antes de la fecha"
          />
          <KpiTile
            icon="alert"
            tone="gold"
            label="Monto en disputa"
            value={
              demo
                ? "—"
                : summary.amountOpen.length === 0
                  ? fmtMoney(0)
                  : summary.amountOpen.map(([c, n]) => fmtMoney(n, c)).join(" · ")
            }
            hint="Solo disputas abiertas"
          />
          <KpiTile
            icon="trophy"
            tone="success"
            label="Ganadas / perdidas"
            value={demo ? "—" : `${summary.won} / ${summary.lost}`}
            hint={`De ${disputes.length} disputa(s) registradas`}
          />
        </KpiGrid>

        <Panel
          icon="shield"
          title="Disputas de Stripe"
          subtitle="Llegan solas por webhook."
          help="Llegan solas por webhook (charge.dispute.*). Abre el expediente de la persona con un clic."
        >
          <DataTable
            caption="Disputas de Stripe"
            columns={columns}
            rows={disputes}
            rowKey={(d) => d.id}
            loading={disputesLoading && !demo}
            minWidth={780}
            cardDetails={false}
            empty={{
              icon: "shield",
              title: demo ? "Disponible con la base real" : "Sin disputas registradas",
              text: demo ? undefined : (
                <>
                  Cuando Stripe envíe <span className="adm-num">charge.dispute.created</span>,
                  aparecerá aquí con su expediente a un clic.
                </>
              ),
            }}
            renderCard={(d) => {
              const s = disputeStatus(d.status);
              const days = daysUntil(d.evidence_due_by);
              return (
                <>
                  <div className="adm-card-row-head">
                    <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
                      <span
                        className="adm-cell-title"
                        style={{ overflowWrap: "anywhere", whiteSpace: "normal" }}
                      >
                        {d.email ?? d.user_id ?? "—"}
                      </span>
                      <span className="adm-cell-sub">{disputeReason(d.reason)}</span>
                    </span>
                    <Pill size="sm" dot tone={s.tone}>
                      {s.label}
                    </Pill>
                  </div>
                  <div className="adm-card-row-meta" style={{ alignItems: "center" }}>
                    <span className="adm-num">
                      {d.amount != null ? fmtMoney(d.amount, d.currency ?? "", 2) : "—"}
                    </span>
                    <span>{shortDate(d.created_at)}</span>
                    {s.open && d.evidence_due_by && (
                      <Pill size="sm" tone={deadlineTone(days)}>
                        {deadlineText(days)}
                      </Pill>
                    )}
                  </div>
                  {(d.email || d.user_id) && (
                    <div style={{ marginTop: 12 }}>
                      <Button
                        size="sm"
                        variant="primary"
                        block
                        onClick={() => pickDispute(d)}
                        disabled={loading}
                      >
                        Generar expediente
                      </Button>
                    </div>
                  )}
                </>
              );
            }}
          />
        </Panel>

        <Panel
          icon="doc"
          title="Generar expediente de defensa"
          subtitle="Todo lo necesario para defender un cargo."
          help="Reúne el ledger de evidencias (registro, términos aceptados, logins con IP, uso real), la bitácora de facturación, los eventos de Stripe con señal de riesgo (Radar, 3DS) y el historial de soporte, en orden cronológico y con score de ganabilidad."
        >
          <form
            className="adm-toolbar"
            style={{ alignItems: "flex-end" }}
            onSubmit={(e) => {
              e.preventDefault();
              void generate();
            }}
          >
            <FormField label="Correo o ID del estudiante" htmlFor="disp-who" className="adm-grow">
              <TextInput
                id="disp-who"
                icon="user"
                value={who}
                onChange={(e) => setWho(e.target.value)}
                placeholder="estudiante@correo.com"
                autoComplete="off"
              />
            </FormField>
            <div className="adm-field">
              <span className="adm-label" aria-hidden="true">
                Ambiente de Stripe
              </span>
              <Segmented<StripeEnv>
                label="Ambiente de Stripe"
                value={env}
                onChange={setEnv}
                options={[
                  { value: "live", label: "Real" },
                  { value: "sandbox", label: "Pruebas" },
                ]}
              />
            </div>
            <Button type="submit" variant="primary" icon="doc" loading={loading} size="lg">
              {loading ? "Generando…" : "Generar expediente"}
            </Button>
          </form>
        </Panel>

        {/* ───────── Expediente ───────── */}
        {dossier && (
          <div
            id="expediente-print"
            ref={dossierRef}
            className="adm-stack"
            style={{ scrollMarginTop: 80 }}
          >
            <Panel
              tone="highlight"
              eyebrow={`Expediente de defensa · ${fmtDate(dossier.generatedAt)} · ${dossier.environment}`}
              title={
                <span className="adm-display" style={{ fontSize: 28, lineHeight: 1.1 }}>
                  {dossier.user.nombre ?? dossier.user.email}
                </span>
              }
              subtitle={
                <span className="adm-num" style={{ overflowWrap: "anywhere" }}>
                  {dossier.user.email} · {dossier.user.id}
                </span>
              }
              actions={
                <span data-print-hide style={{ display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
                  <Button icon="download" onClick={downloadJson}>
                    JSON
                  </Button>
                  <Button variant="primary" icon="doc" onClick={() => window.print()}>
                    Imprimir / PDF
                  </Button>
                </span>
              }
            >
              <div className="adm-split is-narrow-side" style={{ alignItems: "start" }}>
                <div className="adm-stack" style={{ gap: 14 }}>
                  <DescriptionList
                    min={160}
                    items={[
                      { label: "Plan en el perfil", value: dossier.user.plan ?? "—" },
                      { label: "Acceso desde", value: fmtDate(dossier.user.accessStart) },
                      { label: "Acceso hasta", value: fmtDate(dossier.user.accessEnd) },
                    ]}
                  />
                  <div>
                    <p className="adm-eyebrow is-quiet" style={{ marginBottom: 8 }}>
                      Razones del score
                    </p>
                    <ul
                      style={{
                        listStyle: "none",
                        margin: 0,
                        padding: 0,
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))",
                        gap: "6px 16px",
                      }}
                    >
                      {dossier.score.reasons.map((r) => (
                        <li
                          key={r.label}
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            gap: 8,
                            fontSize: 13,
                            color: r.ok ? "var(--adm-text)" : "var(--adm-text-3)",
                          }}
                        >
                          <span
                            style={{
                              marginTop: 2,
                              flexShrink: 0,
                              color: r.ok ? "var(--adm-success)" : "var(--adm-text-3)",
                            }}
                            aria-label={r.ok ? "A favor" : "Falta"}
                          >
                            <Icon n={r.ok ? "checkCircle" : "minus"} size={14} />
                          </span>
                          {r.label}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div
                  className={`adm-tone-${winScoreTone(dossier.score.pct)}`}
                  style={{
                    border: "1px solid var(--adm-line)",
                    borderRadius: "var(--adm-radius)",
                    background: "var(--adm-surface-sunken)",
                    padding: "18px 16px",
                    display: "grid",
                    gap: 10,
                  }}
                >
                  <p className="adm-eyebrow is-quiet">Probabilidad de ganar</p>
                  <span
                    className="adm-num"
                    style={{ fontSize: 40, fontWeight: 600, color: "var(--tone)", lineHeight: 1 }}
                  >
                    {dossier.score.pct}%
                  </span>
                  <Meter
                    value={dossier.score.pct}
                    tone={winScoreTone(dossier.score.pct)}
                    showValue={false}
                    label="Probabilidad de ganar la disputa"
                  />
                  <span className="adm-muted" style={{ fontSize: 12 }}>
                    {dossier.score.reasons.filter((r) => r.ok).length} de{" "}
                    {dossier.score.reasons.length} señales a favor
                  </span>
                </div>
              </div>
            </Panel>

            <div className="adm-grid-3">
              <Panel icon="doc" title="Términos aceptados" body="tight">
                {dossier.terms.accepted ? (
                  <DescriptionList
                    layout="rows"
                    items={[
                      {
                        label: "Versión",
                        value: <span className="adm-num">{dossier.terms.version ?? "—"}</span>,
                      },
                      { label: "Fecha", value: fmtDate(dossier.terms.at) },
                      {
                        label: "IP",
                        value: <span className="adm-num">{dossier.terms.ip ?? "—"}</span>,
                      },
                    ]}
                  />
                ) : (
                  <EmptyState
                    compact
                    icon="doc"
                    title="Sin registro"
                    text="Cuenta previa al ledger de evidencias."
                  />
                )}
              </Panel>
              <Panel icon="user" title="Sesiones" body="tight">
                <DescriptionList
                  layout="rows"
                  items={[
                    {
                      label: "Inicios de sesión",
                      value: <span className="adm-num">{dossier.logins.total}</span>,
                    },
                    {
                      label: "IP distintas",
                      value: <span className="adm-num">{dossier.logins.distinctIps}</span>,
                    },
                    { label: "Primero", value: fmtDate(dossier.logins.first) },
                    { label: "Último", value: fmtDate(dossier.logins.last) },
                    {
                      label: "IP principal",
                      value: <span className="adm-num">{dossier.logins.topIp ?? "—"}</span>,
                    },
                  ]}
                />
              </Panel>
              <Panel icon="stats" title="Uso real del producto" body="tight">
                <DescriptionList
                  layout="rows"
                  items={[
                    {
                      label: "Cuestionarios",
                      value: <span className="adm-num">{dossier.usage.quizzes}</span>,
                    },
                    {
                      label: "Simulacros",
                      value: <span className="adm-num">{dossier.usage.sims}</span>,
                    },
                    {
                      label: "Preguntas",
                      value: (
                        <span className="adm-num">
                          {dossier.usage.questionsAnswered.toLocaleString("es-MX")}
                        </span>
                      ),
                      hint:
                        dossier.usage.avgScorePct != null
                          ? `${dossier.usage.avgScorePct}% aciertos`
                          : undefined,
                    },
                    {
                      label: "Estudio",
                      value: (
                        <span className="adm-num">
                          {dossier.usage.studyMinutes.toLocaleString("es-MX")} min
                        </span>
                      ),
                      hint: `${dossier.usage.activeDays} días activos`,
                    },
                    {
                      label: "Flashcards",
                      value: <span className="adm-num">{dossier.usage.flashSessions}</span>,
                    },
                    {
                      label: "Clases vistas",
                      value: <span className="adm-num">{dossier.usage.clasesVistas}</span>,
                    },
                  ]}
                />
              </Panel>
            </div>

            <Panel
              icon="shield"
              title="Cobros y señal de riesgo (Stripe)"
              subtitle="Radar, 3D Secure y verificación de CVC de cada cargo."
            >
              <DataTable
                caption="Cobros del estudiante"
                rows={dossier.charges}
                rowKey={(c) => c.id}
                dense
                minWidth={760}
                empty={{ icon: "shield", title: "Sin cobros consultables para este ambiente" }}
                columns={[
                  { key: "fecha", header: "Fecha", numeric: true, cell: (c) => fmtDate(c.created) },
                  {
                    key: "monto",
                    header: "Monto",
                    numeric: true,
                    align: "right",
                    cell: (c) => fmtMoney(c.amount, c.currency, 2),
                  },
                  { key: "estado", header: "Estado", cell: (c) => c.status },
                  {
                    key: "radar",
                    header: "Radar",
                    cell: (c) => (
                      <span>
                        {c.riskLevel ?? "—"}
                        {c.riskScore != null && (
                          <span className="adm-num adm-muted"> ({c.riskScore})</span>
                        )}
                      </span>
                    ),
                  },
                  {
                    // 3DS y CVC en una columna (≤6 columnas; también se imprime).
                    key: "3ds",
                    header: "3DS / CVC",
                    cell: (c) => (
                      <span>
                        <span className="adm-muted">3DS</span> {c.threeDSecure ?? "—"}
                        <span className="adm-muted"> · CVC</span> {c.cvcCheck ?? "—"}
                      </span>
                    ),
                  },
                  {
                    key: "disputado",
                    header: "Disputado",
                    cell: (c) => (
                      <Pill size="sm" tone={c.disputed ? "danger" : "neutral"}>
                        {c.disputed ? "Sí" : "No"}
                      </Pill>
                    ),
                  },
                ]}
              />
              {dossier.subscriptions.length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <p className="adm-eyebrow is-quiet" style={{ marginBottom: 8 }}>
                    Suscripciones
                  </p>
                  <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6 }}>
                    {dossier.subscriptions.map((s) => {
                      const st = subStatus(s.status);
                      return (
                        <li
                          key={s.stripe_subscription_id}
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 8,
                            alignItems: "center",
                            fontSize: 12.5,
                          }}
                        >
                          <Pill size="sm" tone={st.tone}>
                            {st.label}
                          </Pill>
                          <span className="adm-num">{s.price_id}</span>
                          <span className="adm-muted">hasta {fmtDate(s.current_period_end)}</span>
                          {s.cancel_at_period_end && (
                            <Pill size="sm" tone="warning">
                              Cancela al terminar el período
                            </Pill>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </Panel>

            <Panel
              icon="clock"
              title={`Línea de tiempo (${dossier.timeline.length} eventos)`}
              subtitle="Todo lo que pasó, en orden."
              help="Todo lo que pasó con la cuenta, en orden cronológico. Filtra por fuente."
            >
              <div className="adm-toolbar-row" style={{ marginBottom: 12 }} data-print-hide>
                {SOURCES.map((s) => (
                  <FilterChip
                    key={s}
                    pressed={sources.has(s)}
                    count={sourceCount(s)}
                    tone={dossierSourceTone(s)}
                    onClick={() =>
                      setSources((cur) => {
                        const next = new Set(cur);
                        if (next.has(s)) next.delete(s);
                        else next.add(s);
                        return next;
                      })
                    }
                  >
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </FilterChip>
                ))}
              </div>
              <div
                className="adm-x-scroll"
                style={{ maxHeight: 480, overflowY: "auto", paddingRight: 4 }}
              >
                <Timeline
                  empty={
                    <EmptyState
                      compact
                      icon="clock"
                      title={
                        dossier.timeline.length
                          ? "Ninguna fuente seleccionada"
                          : "Aún no hay eventos registrados"
                      }
                    />
                  }
                  items={timeline.map((t, i) => ({
                    id: `${t.at}_${i}`,
                    tone: dossierSourceTone(t.source),
                    title: t.event,
                    meta: (
                      <>
                        <span style={{ textTransform: "capitalize" }}>{t.source}</span>
                        {t.ip ? <span className="adm-num"> · {t.ip}</span> : null}
                      </>
                    ),
                    body: t.detail ? (
                      <span style={{ overflowWrap: "anywhere" }}>{t.detail}</span>
                    ) : undefined,
                    time: fmtDate(t.at),
                  }))}
                />
              </div>
            </Panel>

            {dossier.support.length > 0 && (
              <Panel icon="headset" title="Historial de soporte">
                <Timeline
                  items={dossier.support.map((s, i) => ({
                    id: `${s.at}_${i}`,
                    tone: "warning",
                    title: <span style={{ overflowWrap: "anywhere" }}>{s.detail}</span>,
                    time: fmtDate(s.at),
                  }))}
                />
              </Panel>
            )}
          </div>
        )}
      </div>
    </AdminShell>
  );
}
