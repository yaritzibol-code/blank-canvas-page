/**
 * "Cancelar también en Stripe" — decisión del dueño para las acciones que
 * quitan acceso (cancelar, pausar, bajar a Básica).
 *
 * La casilla aparece solo si la estudiante tiene una suscripción de Stripe
 * que todavía puede cancelarse, y viene marcada. Marcada, la acción llama a
 * `adminRevokeSubscription` ANTES de cambiar el acceso; si Stripe falla, el
 * acceso no se toca y el error se muestra en el diálogo (se puede desmarcar
 * para solo quitar el acceso, como antes).
 *
 * Qué hace `adminRevokeSubscription` (src/lib/admin.functions.ts), y por eso
 * dice lo que dice el texto:
 *  - valida `is_admin()` en el servidor;
 *  - toma la fila MÁS RECIENTE de `subscriptions` de la cuenta en ese ambiente;
 *  - `stripe.subscriptions.cancel(id, { prorate: false })`: cancelación
 *    INMEDIATA (no al final del periodo), sin prorrateo y sin reembolso;
 *  - registra `plan_changed → basica` (motivo `admin_revoke`) en la bitácora
 *    de facturación. No es idempotente: si ya estaba cancelada, Stripe
 *    responde con error (por eso la casilla se oculta en ese caso).
 */
import { useState } from "react";
import { adminRevokeSubscription } from "@/lib/admin.functions";
import type { SubscriptionSummary } from "@/lib/admin/student-status";
import type { StripeEnv } from "@/lib/stripe";
import { fmtDate } from "./AdminShell";

/** Estados en los que Stripe ya no tiene nada que cancelar. */
const ENDED = new Set(["canceled", "incomplete_expired"]);

const STATUS_LABEL: Record<string, string> = {
  active: "activa",
  trialing: "en periodo de prueba",
  past_due: "con pago vencido",
  unpaid: "sin pagar",
  incomplete: "incompleta",
  paused: "pausada",
};

/** ¿Hay una suscripción de Stripe que `adminRevokeSubscription` pueda cancelar? */
export function stripeCancellable(sub: SubscriptionSummary | null | undefined): boolean {
  return !!sub && !ENDED.has(sub.status);
}

export type AccessActionKind = "cancel" | "pause" | "downgrade";

export interface StripeCancelState {
  /** Mostrar la casilla (hay suscripción viva). */
  available: boolean;
  checked: boolean;
  setChecked: (v: boolean) => void;
  busy: boolean;
  error: string | null;
  /** Reinicia la casilla (marcada) y el error al abrir otro diálogo. */
  reset: () => void;
  /**
   * Si la casilla está marcada, cancela en Stripe. Devuelve `true` si se puede
   * seguir con el cambio de acceso; `false` si Stripe falló (el error queda en `error`).
   */
  run: () => Promise<{ proceed: boolean; cancelledInStripe: boolean }>;
}

export function useStripeCancel(
  userId: string | null | undefined,
  sub: SubscriptionSummary | null | undefined,
  environment: StripeEnv,
): StripeCancelState {
  const available = !!userId && stripeCancellable(sub);
  const [checked, setChecked] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    if (!available || !checked || !userId) return { proceed: true, cancelledInStripe: false };
    setBusy(true);
    setError(null);
    try {
      const r = await adminRevokeSubscription({ data: { targetUserId: userId, environment } });
      if ("error" in r) {
        setError(r.error);
        return { proceed: false, cancelledInStripe: false };
      }
      return { proceed: true, cancelledInStripe: true };
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cancelar en Stripe.");
      return { proceed: false, cancelledInStripe: false };
    } finally {
      setBusy(false);
    }
  };

  return {
    available,
    checked,
    setChecked: (v) => {
      setChecked(v);
      setError(null);
    },
    busy,
    error,
    reset: () => {
      setChecked(true);
      setError(null);
    },
    run,
  };
}

/** Casilla + consecuencias exactas, para el cuerpo del diálogo de confirmación. */
export function StripeCancelOption({
  state,
  sub,
  kind,
  environment,
}: {
  state: StripeCancelState;
  sub: SubscriptionSummary | null | undefined;
  kind: AccessActionKind;
  environment: StripeEnv;
}) {
  // `undefined` = no se sabe (demo, cargando o error al leer Stripe).
  if (sub === undefined)
    return (
      <p className="adm-stripe-cancel-note">
        No se pudo verificar Stripe: esta acción no cancela ninguna suscripción.
      </p>
    );
  if (!state.available || !sub) return null;
  const status = STATUS_LABEL[sub.status] ?? sub.status;
  const end = sub.currentPeriodEnd ? fmtDate(sub.currentPeriodEnd) : null;
  return (
    <div className="adm-stripe-cancel">
      <p className="adm-stripe-cancel-sub">
        Tiene una suscripción de Stripe {status}
        {environment === "sandbox" ? " (ambiente de pruebas)" : ""}
        {end
          ? sub.cancelAtPeriodEnd
            ? `, ya programada para terminar el ${end}`
            : `; su periodo actual termina el ${end}`
          : ""}
        .
      </p>
      <label className="adm-stripe-cancel-check">
        <input
          type="checkbox"
          checked={state.checked}
          disabled={state.busy}
          onChange={(e) => state.setChecked(e.target.checked)}
        />
        <span>Cancelar también en Stripe</span>
      </label>
      <p className="adm-stripe-cancel-copy" aria-live="polite">
        {state.checked ? (
          <>
            Stripe cancela la suscripción <strong>ahora mismo</strong>, no al final del periodo. No
            se emite reembolso ni saldo a favor por los días que quedan; si corresponde devolver
            dinero, hazlo desde Stripe. No se puede deshacer: para volver a cobrarle tendrá que
            suscribirse de nuevo.
            {kind === "pause" ? " Reactivar el acceso después no reanuda el cobro." : ""}
          </>
        ) : (
          <>
            Solo cambia el acceso en FlightPath. <strong>Stripe seguirá cobrándole</strong>
            {end && !sub.cancelAtPeriodEnd ? ` cada periodo (próximo cargo: ${end}).` : "."}
          </>
        )}
      </p>
      {state.error && (
        <p className="adm-stripe-cancel-error" role="alert">
          Stripe no canceló la suscripción: {state.error}. El acceso no se cambió. Inténtalo de
          nuevo o desmarca la casilla para solo cambiar el acceso.
        </p>
      )}
    </div>
  );
}
