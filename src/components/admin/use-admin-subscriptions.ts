/**
 * Índice de suscripciones de Stripe para el panel admin (lista, perfil y
 * resumen comparten una sola consulta por minuto).
 *
 * Estados:
 *  - "demo": no hay nube (modo demo local): no existe Stripe que consultar.
 *  - "loading" / "error": aún no hay datos; la UI debe decir "sin datos" en vez
 *    de afirmar que alguien es o no es cliente de Stripe.
 */
import { useEffect, useState } from "react";
import { adminStudentSubscriptions } from "@/lib/admin.functions";
import { summarizeSubscriptions, type SubscriptionSummary } from "@/lib/admin/student-status";
import { cloudEnabled } from "@/lib/store";
import { getStripeEnvironment, type StripeEnv } from "@/lib/stripe";

export type SubsState = "demo" | "loading" | "ok" | "error";

export interface AdminSubscriptions {
  state: SubsState;
  /** null mientras no haya datos confiables. */
  subs: Map<string, SubscriptionSummary> | null;
  error: string | null;
  environment: StripeEnv;
}

const TTL_MS = 60_000;
let cache: { at: number; value: AdminSubscriptions } | null = null;
let inflight: Promise<AdminSubscriptions> | null = null;

function environment(): StripeEnv {
  try {
    return getStripeEnvironment();
  } catch {
    // Igual que `loadRouteProfile`: sin token configurado se mira "live".
    return "live";
  }
}

async function load(): Promise<AdminSubscriptions> {
  const env = environment();
  try {
    const r = await adminStudentSubscriptions({ data: { environment: env } });
    if ("error" in r) return { state: "error", subs: null, error: r.error, environment: env };
    return { state: "ok", subs: summarizeSubscriptions(r), error: null, environment: env };
  } catch (e) {
    return {
      state: "error",
      subs: null,
      error: e instanceof Error ? e.message : "No se pudo consultar Stripe.",
      environment: env,
    };
  }
}

export function useAdminSubscriptions(): AdminSubscriptions {
  const [value, setValue] = useState<AdminSubscriptions>(() => {
    if (typeof window !== "undefined" && !cloudEnabled())
      return { state: "demo", subs: null, error: null, environment: "live" };
    if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
    return { state: "loading", subs: null, error: null, environment: "live" };
  });

  useEffect(() => {
    if (!cloudEnabled()) {
      setValue({ state: "demo", subs: null, error: null, environment: "live" });
      return;
    }
    if (cache && Date.now() - cache.at < TTL_MS) {
      setValue(cache.value);
      return;
    }
    let alive = true;
    inflight ??= load().finally(() => {
      inflight = null;
    });
    void inflight.then((v) => {
      if (v.state === "ok") cache = { at: Date.now(), value: v };
      if (alive) setValue(v);
    });
    return () => {
      alive = false;
    };
  }, []);

  return value;
}

/** Texto honesto sobre la fuente de Stripe para mostrar junto a los datos. */
export function subsNotice(s: AdminSubscriptions): string | null {
  if (s.state === "demo")
    return "Modo demo: sin conexión a Stripe. Los Pro se muestran según el perfil, sin verificar la suscripción.";
  if (s.state === "loading") return "Consultando suscripciones de Stripe…";
  if (s.state === "error")
    return `No se pudo leer Stripe (${s.error ?? "error"}). Los Pro se muestran según el perfil, sin verificar.`;
  return null;
}
