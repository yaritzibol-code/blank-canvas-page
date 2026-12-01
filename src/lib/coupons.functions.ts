/**
 * Canje de cupones de acceso (p. ej. 14FLYFREE: 14 días de Pro sin tarjeta).
 *
 * Todo se valida en el servidor contra el perfil guardado: el código, que no
 * se haya usado en la cuenta y que la cuenta no tenga ni haya pagado Pro.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  COUPON_REJECTION_MESSAGE,
  accessCouponFor,
  applyAccessCoupon,
  couponRejection,
} from "@/lib/coupons";

type Res = { ok: true; accessEnd: string; days: number } | { error: string };

export const redeemAccessCoupon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { code: string }) => {
    const code = String(data?.code ?? "")
      .trim()
      .toUpperCase();
    if (!/^[A-Z0-9_-]{2,40}$/.test(code)) throw new Error("Cupón inválido");
    return { code };
  })
  .handler(async ({ data, context }): Promise<Res> => {
    const coupon = accessCouponFor(data.code);
    if (!coupon) return { error: COUPON_REJECTION_MESSAGE.desconocido };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: prof, error: readError }, { data: hasSub }] = await Promise.all([
      supabaseAdmin.from("profiles").select("data").eq("id", context.userId).maybeSingle(),
      context.supabase.rpc("has_active_subscription", {
        user_uuid: context.userId,
        check_env: "live",
      }),
    ]);
    if (readError) return { error: "No pudimos revisar tu cuenta. Intenta de nuevo." };
    const prev = (prof?.data ?? {}) as Record<string, unknown>;

    const rejection = couponRejection(coupon.code, prev, {
      hasActiveSubscription: Boolean(hasSub),
    });
    if (rejection) return { error: COUPON_REJECTION_MESSAGE[rejection] };

    const next = applyAccessCoupon(prev, coupon);
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ data: next as never })
      .eq("id", context.userId);
    if (error) return { error: "No pudimos activar el cupón. Intenta de nuevo." };

    const { logBillingEvent } = await import("@/lib/billing-audit.server");
    await logBillingEvent({
      event: "plan_changed",
      environment: "live",
      source: "app",
      userId: context.userId,
      detail: {
        from: prev.plan ?? null,
        to: "paga",
        reason: "access_coupon",
        coupon: coupon.code,
        days: coupon.days,
        access_end: next.accessEnd,
      },
    });
    return { ok: true, accessEnd: String(next.accessEnd), days: coupon.days };
  });
