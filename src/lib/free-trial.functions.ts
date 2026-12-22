import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  FREE_TRIAL_DAYS,
  FREE_TRIAL_REASON,
  applyFreeTrial,
  canStartFreeTrial,
} from "@/lib/free-trial";

export const startFreeTrial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ granted: boolean; accessEnd?: string }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [perfil, suscripcion, previas] = await Promise.all([
      supabaseAdmin.from("profiles").select("role,data").eq("id", context.userId).maybeSingle(),
      context.supabase.rpc("has_active_subscription", {
        user_uuid: context.userId,
        check_env: "live",
      }),
      supabaseAdmin
        .from("billing_audit")
        .select("id")
        .eq("user_id", context.userId)
        .eq("event", "plan_changed")
        .eq("detail->>reason", FREE_TRIAL_REASON)
        .limit(1),
    ]);
    if (perfil.error || suscripcion.error || previas.error) {
      throw new Error("No pudimos revisar tu cuenta");
    }
    if (!perfil.data) return { granted: false };
    const previo = (perfil.data.data ?? {}) as Record<string, unknown>;
    const permitido = canStartFreeTrial(previo, {
      isAdmin: perfil.data.role === "admin",
      hasActiveSubscription: Boolean(suscripcion.data),
      alreadyGranted: (previas.data ?? []).length > 0,
    });
    if (!permitido) return { granted: false };

    const siguiente = applyFreeTrial(previo);
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ data: siguiente as never })
      .eq("id", context.userId);
    if (error) throw new Error("No pudimos activar tu prueba");

    const { logBillingEvent } = await import("@/lib/billing-audit.server");
    await logBillingEvent({
      event: "plan_changed",
      environment: "live",
      source: "app",
      userId: context.userId,
      detail: {
        from: previo.plan ?? null,
        to: "paga",
        reason: FREE_TRIAL_REASON,
        days: FREE_TRIAL_DAYS,
        access_end: siguiente.accessEnd,
      },
    });
    return { granted: true, accessEnd: siguiente.accessEnd };
  });
