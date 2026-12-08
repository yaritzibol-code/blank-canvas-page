/**
 * Perfil › Plan y pagos (fase 4): eventos de Stripe de UNA estudiante, con
 * "Reprocesar" (la misma acción que Ingresos › Stripe) y sus disputas con el
 * enlace al expediente de defensa. Así el caso "pagué y no tengo Pro" se
 * resuelve sin salir del perfil.
 */
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  adminListStripeEvents,
  adminReprocessStripeEvent,
  type StripeEventRow,
} from "@/lib/admin.functions";
import { adminListDisputes, type DisputeRow } from "@/lib/evidence.functions";
import {
  disputeReason,
  disputeStatus,
  fmtMoney,
  shortDateTime,
  stripeEventStatus,
  stripeTypeLabel,
} from "@/lib/admin/ops-presentation";
import type { StripeEnv } from "@/lib/stripe";
import { cloudEnabled } from "@/lib/store";
import {
  Button,
  buttonClass,
  ConfirmDialog,
  EmptyState,
  LoadingLine,
  Notice,
  Panel,
  Pill,
  Timeline,
} from "./ui";

type Load<T> =
  { state: "demo" | "loading" } | { state: "error"; error: string } | { state: "ok"; rows: T[] };

const canReprocess = (r: StripeEventRow) => r.status === "failed" || r.status === "ignored";

export function StudentStripeEvents({
  userId,
  email,
  environment,
  onFlash,
}: {
  userId: string;
  email: string;
  environment: StripeEnv;
  onFlash: (msg: string, error?: boolean) => void;
}) {
  const [events, setEvents] = useState<Load<StripeEventRow>>({ state: "loading" });
  const [disputes, setDisputes] = useState<DisputeRow[]>([]);
  const [confirm, setConfirm] = useState<StripeEventRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!cloudEnabled()) {
      setEvents({ state: "demo" });
      return;
    }
    setEvents({ state: "loading" });
    try {
      const [ev, dp] = await Promise.all([
        adminListStripeEvents({ data: { environment, userId, limit: 50 } }),
        adminListDisputes().catch(() => null),
      ]);
      if ("error" in ev) setEvents({ state: "error", error: ev.error });
      else setEvents({ state: "ok", rows: ev });
      if (dp && !("error" in dp)) setDisputes(dp.disputes.filter((d) => d.user_id === userId));
    } catch (e) {
      setEvents({ state: "error", error: e instanceof Error ? e.message : "Error" });
    }
  }, [environment, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function reprocess(r: StripeEventRow) {
    setBusy(r.stripe_event_id);
    try {
      const res = await adminReprocessStripeEvent({ data: { stripeEventId: r.stripe_event_id } });
      if ("error" in res) onFlash(`No se pudo reprocesar el evento: ${res.error}`, true);
      else onFlash("Evento reprocesado");
      await load();
    } catch (e) {
      onFlash(e instanceof Error ? e.message : "No se pudo reprocesar el evento", true);
    } finally {
      setBusy(null);
    }
  }

  const failed = events.state === "ok" ? events.rows.filter(canReprocess).length : 0;
  const openDisputes = disputes.filter((d) => disputeStatus(d.status).open);

  return (
    <Panel
      icon="refresh"
      title="Eventos de Stripe"
      subtitle={`Lo que Stripe avisó sobre esta cuenta${environment === "sandbox" ? " (ambiente de pruebas)" : ""}.`}
      tone={failed > 0 || openDisputes.length > 0 ? "warning" : "default"}
      actions={
        <Link to="/admin/ingresos/stripe" className="adm-link" style={{ fontSize: 12 }}>
          Todos los eventos
        </Link>
      }
    >
      <div className="adm-stack" style={{ gap: 14 }}>
        {disputes.length > 0 && (
          <Notice
            tone={openDisputes.length > 0 ? "warn" : "info"}
            title={
              openDisputes.length > 0
                ? `${openDisputes.length === 1 ? "Tiene una disputa abierta" : `Tiene ${openDisputes.length} disputas abiertas`}`
                : "Tuvo disputas (cerradas)"
            }
            action={
              <Link
                to="/admin/ingresos/disputas"
                search={{ u: email || userId }}
                className={buttonClass(openDisputes.length > 0 ? "primary" : "secondary", "sm")}
              >
                Expediente de defensa
              </Link>
            }
          >
            {disputes
              .slice(0, 3)
              .map((d) => {
                const s = disputeStatus(d.status);
                return `${s.label} · ${disputeReason(d.reason)} · ${fmtMoney(d.amount, (d.currency ?? "").toUpperCase(), 2)}${d.evidence_due_by ? ` · evidencia hasta ${shortDateTime(d.evidence_due_by)}` : ""}`;
              })
              .join(" — ")}
          </Notice>
        )}

        {events.state === "demo" && (
          <EmptyState compact icon="refresh" title="Sin datos en modo demo" />
        )}
        {events.state === "loading" && <LoadingLine text="Consultando eventos de Stripe…" />}
        {events.state === "error" && <Notice tone="error">Sin datos: {events.error}</Notice>}
        {events.state === "ok" && (
          <Timeline
            empty={
              <EmptyState
                compact
                icon="refresh"
                title="Sin eventos de Stripe para esta cuenta"
                text="Si pagó y no tiene Pro, busca su correo en Ingresos › Stripe: el evento pudo llegar sin cuenta asociada."
              />
            }
            items={events.rows.map((r) => {
              const s = stripeEventStatus(r.status);
              return {
                id: r.id,
                tone: s.tone,
                icon: r.status === "failed" ? "alert" : r.status === "processed" ? "check" : "info",
                title: stripeTypeLabel(r.type),
                meta: r.stripe_subscription_id ?? r.type,
                body: r.error_message ? (
                  <span style={{ color: "var(--adm-danger)", overflowWrap: "anywhere" }}>
                    {r.error_message}
                  </span>
                ) : undefined,
                aside: (
                  <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                    <Pill size="sm" dot tone={s.tone}>
                      {s.label}
                    </Pill>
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
                time: shortDateTime(r.received_at),
              };
            })}
          />
        )}
      </div>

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
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const r = confirm;
          setConfirm(null);
          if (r) void reprocess(r);
        }}
      />
    </Panel>
  );
}
