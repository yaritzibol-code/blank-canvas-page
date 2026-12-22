/**
 * Página de planes con checkout embebido de Stripe.
 * Básica $0 MXN — ya activa por defecto. El precio de Pro se lee de Stripe
 * (fuente de verdad del cobro); `@/lib/pricing` sólo aporta el respaldo.
 */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ModuleHeader } from "@/components/shared/ModuleHeader";
import { Icon } from "@/components/ui/fp-icon";
import { useEffect, useState } from "react";
import {
  flashOfferActive,
  marcarCheckoutAbierto,
  ofrecerPorAbandono,
  useFlashOffer,
} from "@/lib/flash-offer";
import { trackAbandon, trackMilestone } from "@/lib/activity-tracker";
import { getAttribution, metaTrack } from "@/lib/meta";
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";
import { getStripe, getStripeEnvironment, isPaymentsConfigured } from "@/lib/stripe";
import {
  createCheckoutSession,
  startFlashOffer as startFlashServer,
  createPortalSession,
  getPublicPricing,
  getPublicSetupPricing,
  getPublicAnnualPricing,
} from "@/lib/payments.functions";
import {
  PRO_ANNUAL_FALLBACK,
  PRO_ANNUAL_LOOKUP_KEY,
  PRO_MONTHLY_LOOKUP_KEY,
  PRO_MONTHLY_FALLBACK,
  PRO_SETUP_FALLBACK,
  PRO_SETUP_LIST_PRICE,
  ENROLLMENT_FEE_AFTER_PROMO,
  ENROLLMENT_PROMO,
  displaySetup,
  mesesAhorrados,
  type PlanPrice,
} from "@/lib/pricing";
import { PromoBanner } from "@/components/shared/PromoBanner";
import { useEnrollmentWaived } from "@/lib/use-enrollment-waiver";
import { refreshCloudProfile } from "@/lib/store/auth";
import { syncPlanIfStale } from "@/lib/plan-sync";
import { useRequireAuth } from "@/lib/store/hooks";
import { supa } from "@/lib/store/cloud";
import { AnnualUpsellModal } from "@/components/shared/AnnualUpsellModal";
import { COUPON_REJECTION_MESSAGE, accessCouponFor, couponRejection } from "@/lib/coupons";
import { isExpiredTrial } from "@/lib/access";
import { isPaid } from "@/lib/store/gating";
import { redeemAccessCoupon } from "@/lib/coupons.functions";

export const Route = createFileRoute("/dashboard/planes")({
  component: PlanesPage,
  // `?checkout=1` abre el checkout de Stripe en cuanto la página está lista
  // y `?plan=anual|mensual` respeta el ciclo elegido en la landing de precios.
  // `?oferta=20` llega del popup de conversión (el servidor revalida el 20%).
  validateSearch: (
    search: Record<string, unknown>,
  ): { checkout?: 1; plan?: "mensual" | "anual"; flash?: 1; oferta?: 20 } => ({
    ...(search.checkout === "1" || search.checkout === 1 || search.checkout === true ? { checkout: 1 as const } : {}),
    ...(search.flash === "1" || search.flash === 1 || search.flash === true ? { flash: 1 as const } : {}),
    ...(search.plan === "anual" || search.plan === "mensual" ? { plan: search.plan } : {}),
    ...(search.oferta === "20" || search.oferta === 20 ? { oferta: 20 as const } : {}),
  }),
});


const FONT = "'Manrope', system-ui, sans-serif";
const DISPLAY = "'Bricolage Grotesque', 'Manrope', sans-serif";
const INK = "#081A35";
const BRAND = "#7A5C1E";

interface SubRow {
  status: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean | null;
  price_id: string;
}

function PlanesPage() {
  const { user, ready } = useRequireAuth();
  const navigate = useNavigate();
  const { checkout, plan, oferta } = Route.useSearch();
  const [cupon, setCupon] = useState("");
  const [sub, setSub] = useState<SubRow | null>(null);
  const [subChecked, setSubChecked] = useState(false);
  const [autoLaunched, setAutoLaunched] = useState(false);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Cupón de acceso canjeado (p. ej. YARIS): fecha en que termina la prueba. */
  const [cuponOk, setCuponOk] = useState<{ days: number; accessEnd: string } | null>(null);
  const [proPrice, setProPrice] = useState<PlanPrice>(PRO_MONTHLY_FALLBACK);
  const [setupPrice, setSetupPrice] = useState<PlanPrice>(PRO_SETUP_FALLBACK);
  const [annualPrice, setAnnualPrice] = useState<PlanPrice>(PRO_ANNUAL_FALLBACK);
  /** Periodicidad elegida para el cobro recurrente de Pro (la landing de
   *  precios la manda en `?plan=` para que el checkout abra el mismo plan). */
  const [ciclo, setCiclo] = useState<"mensual" | "anual">(plan ?? "mensual");
  /** Popup de upsell al anual (se ofrece una sola vez por visita). */
  const [upsell, setUpsell] = useState(false);
  const [upsellVisto, setUpsellVisto] = useState(false);

  const ahorro = mesesAhorrados(proPrice, annualPrice);
  /** Promoción sin costo de inscripción (hasta el 12 de diciembre). Sólo
   *  cambia lo que se ve: el servidor decide si el checkout lleva inscripción. */
  const sinInscripcion = useEnrollmentWaived();
  /** Inscripción que se cobra hoy: $0 en la promoción y $2,000 después. */
  const { active: ofertaActiva } = useFlashOffer();
  const precioRegular = ofertaActiva ? ENROLLMENT_FEE_AFTER_PROMO : PRO_SETUP_LIST_PRICE;
  const setupHoy = displaySetup(setupPrice, ofertaActiva ? { offer: "flash" } : {});
  const configured = isPaymentsConfigured();

  // El precio mostrado sale de Stripe, no de una constante en la vista: es el
  // mismo `lookup_key` que resuelve el checkout, así que no pueden divergir.
  useEffect(() => {
    if (!configured) return;
    let cancelled = false;
    (async () => {
      try {
        const env = getStripeEnvironment();
        const [live, setup, annual] = await Promise.all([
          getPublicPricing({ data: { environment: env } }),
          getPublicSetupPricing({ data: { environment: env } }),
          getPublicAnnualPricing({ data: { environment: env } }),
        ]);
        if (cancelled) return;
        if (live) setProPrice(live);
        if (setup) setSetupPrice(setup);
        if (annual) setAnnualPrice(annual);
      } catch {
        /* se queda el respaldo de @/lib/pricing */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [configured]);

  useEffect(() => {
    if (!user) return;
    const s = supa();
    if (!s) return;
    let cancelled = false;
    (async () => {
      const env = configured ? getStripeEnvironment() : "sandbox";
      const { data } = await s
        .from("subscriptions")
        .select("status,current_period_end,cancel_at_period_end,price_id")
        .eq("user_id", user.id)
        .eq("environment", env)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!cancelled) {
        setSub((data as SubRow | null) ?? null);
        setSubChecked(true);
      }
      // Con ?checkout=1 no vale la pena reconciliar: el usuario viene a pagar
      // y esa consulta sólo retrasa la apertura del checkout.
      if (configured && checkout !== 1) {
        try {
          await syncPlanIfStale();
          await refreshCloudProfile();
          const { data: reconciled } = await s
            .from("subscriptions")
            .select("status,current_period_end,cancel_at_period_end,price_id")
            .eq("user_id", user.id)
            .eq("environment", env)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (!cancelled) setSub((reconciled as SubRow | null) ?? null);
        } catch {
          /* noop */
        }
      }

    })();
    return () => {
      cancelled = true;
    };
  }, [user, configured, checkout]);

  useEffect(() => {
    if (checkout !== 1) setAutoLaunched(false);
  }, [checkout]);

  const isProActive =
    !!sub &&
    (["active", "trialing"].includes(sub.status) ||
      (sub.status === "canceled" && sub.current_period_end && new Date(sub.current_period_end) > new Date()));

  // Con ?checkout=1, abre el pago de Stripe una sola vez en cuanto sabemos
  // que el usuario todavía no es Pro.
  useEffect(() => {
    if (checkout !== 1 || autoLaunched || !ready || !configured || !subChecked) return;
    if (isProActive || clientSecret || loading) return;
    setAutoLaunched(true);
    iniciarPago();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkout, autoLaunched, ready, configured, subChecked, isProActive]);

  /** Prueba de 14 días (14FLYFREE) vigente o ya vencida, según `accessEnd`. */
  const pruebaActiva = !!user && user.accessStatus === "prueba" && isPaid(user);
  const pruebaVencida = !!user && isExpiredTrial(user);
  const fechaFinPrueba = user?.accessEnd
    ? new Date(user.accessEnd).toLocaleDateString("es-MX", { day: "numeric", month: "long" })
    : null;

  /** Mensual: antes de abrir Stripe ofrece el anual una vez. */
  /** Cupón de acceso (YARIS…): activa Pro sin tarjeta en lugar de abrir el pago. */
  const cuponAcceso = accessCouponFor(cupon);

  async function canjearCupon() {
    setError(null);
    // Aviso inmediato con el perfil local (segundo canje, prueba ya usada o
    // Pro vigente). Sólo ahorra el viaje: el servidor vuelve a validarlo todo.
    const local = user
      ? couponRejection(cupon, user, { hasActiveSubscription: Boolean(isProActive) })
      : null;
    if (local && local !== "desconocido") {
      setError(COUPON_REJECTION_MESSAGE[local]);
      return;
    }
    setLoading(true);
    try {
      const result = await redeemAccessCoupon({ data: { code: cupon } });
      if ("error" in result) throw new Error(result.error);
      setCuponOk({ days: result.days, accessEnd: result.accessEnd });
      setCupon("");
      trackMilestone("cupon_acceso_canjeado");
      await refreshCloudProfile();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos activar el cupón.");
    } finally {
      setLoading(false);
    }
  }

  function iniciarPago() {
    if (cuponAcceso) {
      void canjearCupon();
      return;
    }
    if (ciclo === "mensual" && !upsellVisto && configured) {
      setUpsellVisto(true);
      setUpsell(true);
      trackMilestone("upsell_anual_visto");
      return;
    }
    void handleUpgrade(ciclo);
  }

  async function handleUpgrade(c: "mensual" | "anual" = ciclo) {
    if (!configured) {
      setError("Los pagos aún no están habilitados en este ambiente.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const env = getStripeEnvironment();
      const result = await createCheckoutSession({
        data: {
          priceId: c === "anual" ? PRO_ANNUAL_LOOKUP_KEY : PRO_MONTHLY_LOOKUP_KEY,
          returnUrl: `${window.location.origin}/checkout/return?session_id={CHECKOUT_SESSION_ID}&plan=${c}`,
          environment: env,
          // Sin código, el propio checkout deja escribir uno.
          ...(cupon.trim() ? { promoCode: cupon.trim() } : {}),
          // Oferta relámpago viva: el servidor revalida la ventana.
          ...(flashOfferActive() ? { flash: true as const } : {}),
          // Popup del 20%: sólo aplica si la relámpago no está corriendo.
          ...(oferta === 20 ? { oferta20: true as const } : {}),
          // fbclid/UTM del anuncio: el webhook los usa para atribuir la compra en Meta.
          attribution: getAttribution(),
        },
      });
      if ("error" in result) throw new Error(result.error);
      setClientSecret(result.clientSecret);
      if (user) marcarCheckoutAbierto(user.id);
      trackMilestone("pago_abierto");
      const recurrente = c === "anual" ? annualPrice : proPrice;
      metaTrack("InitiateCheckout", {
        value: recurrente.amount + setupHoy.amount,
        currency: recurrente.currency,
        content_name: "FlightPath Pro",
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos iniciar el pago.");
    } finally {
      setLoading(false);
    }
  }

  /**
   * Salir del checkout sin pagar dispara —una sola vez en la vida de la
   * cuenta— la inscripción a mitad de precio por 3 horas.
   */
  function abandonarCheckout() {
    setClientSecret(null);
    trackAbandon("pago_abandonado");
    void navigate({ to: "/dashboard/planes", search: {}, replace: true });
    if (isProActive) return;
    void ofrecerPorAbandono(() => startFlashServer()).catch(() => undefined);
  }

  async function handlePortal() {
    if (!configured) return;
    setLoading(true);
    try {
      const env = getStripeEnvironment();
      const result = await createPortalSession({
        data: { returnUrl: `${window.location.origin}/dashboard/planes`, environment: env },
      });
      if ("error" in result) throw new Error(result.error);
      window.open(result.url, "_blank");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos abrir el portal.");
    } finally {
      setLoading(false);
    }
  }

  if (!ready) return null;

  const upsellModal = upsell ? (
    <AnnualUpsellModal
      monthly={proPrice}
      annual={annualPrice}
      setup={setupPrice}
      onAccept={() => {
        setUpsell(false);
        setCiclo("anual");
        trackMilestone("upsell_anual_aceptado");
        void handleUpgrade("anual");
      }}
      onDecline={() => {
        setUpsell(false);
        void handleUpgrade("mensual");
      }}
    />
  ) : null;

  // Transición continua desde /precios: mientras se pide la sesión de Stripe
  // se muestra el mismo lienzo del checkout, no la tabla de planes.
  const preparando = checkout === 1 && !clientSecret && !error && !isProActive;

  if (preparando) {
    return (
      <div
        style={{
          minHeight: "100vh", background: "var(--fd-panel, #F7F9FC)", fontFamily: FONT,
          display: "grid", placeItems: "center", padding: 24, textAlign: "center",
        }}
        aria-live="polite"
      >
        <div>
          <div
            style={{
              width: 40, height: 40, margin: "0 auto 18px", borderRadius: "50%",
              border: `3px solid ${BRAND}22`, borderTopColor: BRAND,
              animation: "fp-spin .8s linear infinite",
            }}
          />
          <div style={{ fontFamily: DISPLAY, fontSize: 22, color: "var(--fd-text, #081A35)", marginBottom: 6 }}>
            Preparando tu pago seguro
          </div>
          <div style={{ fontSize: 14, color: "#5B6B86" }}>
            Plan Pro {ciclo === "anual" ? "anual" : "mensual"} · conectando con Stripe…
          </div>
        </div>
        <style>{"@keyframes fp-spin{to{transform:rotate(360deg)}}"}</style>
        {upsellModal}
      </div>
    );
  }

  if (clientSecret) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--fd-panel, #F7F9FC)", fontFamily: FONT }}>
        <div style={{ padding: "16px clamp(16px,4vw,32px)" }}>
          <button
            onClick={abandonarCheckout}
            style={{ background: "none", border: "none", color: "var(--fd-text, #163D70)", fontWeight: 700, cursor: "pointer", fontSize: 14 }}
          >
            ← Cancelar y volver
          </button>
        </div>
        <div style={{ maxWidth: 720, margin: "0 auto", padding: "0 16px 60px" }}>
          <EmbeddedCheckoutProvider stripe={getStripe()} options={{ clientSecret }}>
            <EmbeddedCheckout />
          </EmbeddedCheckoutProvider>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--fd-panel, #F7F9FC)", fontFamily: FONT }}>
      {upsellModal}
      <div style={{ maxWidth: 960, margin: "0 auto", padding: "clamp(24px,5vw,48px) 20px 80px" }}>
        <PromoBanner
          variant="card"
          prices={{ monthly: proPrice, annual: annualPrice, setup: setupPrice }}
          onCta={isProActive ? undefined : () => iniciarPago()}
          style={{ marginBottom: 20 }}
        />
        <button
          onClick={() => navigate({ to: "/dashboard" })}
          style={{ background: "none", border: "none", color: "var(--fd-text, #163D70)", fontWeight: 700, cursor: "pointer", fontSize: 14, marginBottom: 20 }}
        >
          ← Volver al dashboard
        </button>

        <ModuleHeader
          eyebrow="Cuenta · Planes"
          title="Elige tu"
          accent="plan"
          tail="."
          subtitle={
            <>
              Empieza gratis con FlightPath Básica y sube a Pro cuando quieras acceso ilimitado, IA y
              todos los módulos.{" "}
              {sinInscripcion ? (
                <>
                  Por tiempo limitado, Pro va <strong>sin costo de inscripción</strong>: solo eliges
                  cómo pagar, mensual o anual.
                </>
              ) : (
                <>
                  Pro se activa con un <strong>pago único de inscripción</strong> y, de ahí, eliges
                  cómo continuar: mensual o anual.
                </>
              )}
            </>
          }
          planes={6}
        />

        {/* Cómo funciona el cobro de Pro */}
        <div
          style={{
            background: "var(--fd-panel, #fff)", border: "1px solid #E3EAF5", borderRadius: "var(--fd-radius, 16px)",
            padding: "18px 22px", marginBottom: 28, display: "grid", gap: 14,
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          }}
        >
          {sinInscripcion ? (
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--fd-gold, #7A5C1E)", marginBottom: 6 }}>
                1 · Inscripción
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontFamily: DISPLAY, fontSize: "1.6rem", fontWeight: 800, color: "var(--fd-text, #081A35)" }}>
                  $0
                </span>
                <span style={{ fontSize: 14, color: "#98A8C0", textDecoration: "line-through" }}>
                  <span className="sr-only">Antes: </span>${setupPrice.amount.toLocaleString("es-MX")}
                </span>
                <span style={{ fontSize: 13, color: "var(--fd-muted, #4A5872)" }}>{setupPrice.currency}</span>
              </div>
              <div style={{ fontSize: 12, color: "var(--fd-gold, #7A5C1E)", fontWeight: 700, marginTop: 4 }}>
                {ENROLLMENT_PROMO.badge}
              </div>
              <div style={{ fontSize: 12.5, color: "var(--fd-muted, #4A5872)", marginTop: 4 }}>
                Oferta especial por Black Friday, Cyber Monday y la nueva convocatoria de Aeroméxico.
              </div>
            </div>
          ) : (
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--fd-gold, #7A5C1E)", marginBottom: 6 }}>
              1 · Inscripción (pago único)
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <span style={{ fontFamily: DISPLAY, fontSize: "1.6rem", fontWeight: 800, color: "var(--fd-text, #081A35)" }}>
                ${setupHoy.amount.toLocaleString("es-MX")}
              </span>
              {setupHoy.amount < precioRegular && (
                <span style={{ fontSize: 14, color: "#98A8C0", textDecoration: "line-through" }}>
                  <span className="sr-only">Precio regular: </span>${precioRegular.toLocaleString("es-MX")}
                </span>
              )}
              <span style={{ fontSize: 13, color: "var(--fd-muted, #4A5872)" }}>{setupHoy.currency}</span>
            </div>
            {setupHoy.amount < precioRegular && (
              <div style={{ fontSize: 12, color: "var(--fd-gold, #7A5C1E)", fontWeight: 700, marginTop: 4 }}>
                Precio regular ${precioRegular.toLocaleString("es-MX")}
              </div>
            )}
            <div style={{ fontSize: 12.5, color: "var(--fd-muted, #4A5872)", marginTop: 4 }}>
              Se cobra una sola vez, junto con tu primer periodo.
            </div>
          </div>
          )}
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--fd-gold, #7A5C1E)", marginBottom: 6 }}>
              2 · Elige cómo continuar
            </div>
            <div style={{ fontSize: 13.5, color: "#4A5F80", lineHeight: 1.7 }}>
              <div>
                <strong>${proPrice.amount.toLocaleString("es-MX")} {proPrice.currency}</strong> al mes, o
              </div>
              <div>
                <strong>${annualPrice.amount.toLocaleString("es-MX")} {annualPrice.currency}</strong> al año
                {ahorro > 0 && (
                  <span style={{ color: "#2E9E63", fontWeight: 700 }}> — te ahorras {ahorro} {ahorro === 1 ? "mes" : "meses"}</span>
                )}
              </div>
            </div>
          </div>
        </div>

        {!cuponOk && (pruebaActiva || pruebaVencida) && (
          <div
            role="status"
            style={{
              background: "var(--fd-panel, #FFF8E6)",
              border: "1px solid #E7C873",
              color: "var(--fd-text, #5C4310)",
              padding: 14,
              borderRadius: "var(--fd-radius, 12px)",
              marginBottom: 20,
              fontSize: 14,
              fontWeight: 600,
            }}
          >
            {pruebaActiva
              ? `Tienes FlightPath Pro gratis${fechaFinPrueba ? ` hasta el ${fechaFinPrueba}` : ""}. Al terminar vuelves a la versión gratuita; puedes suscribirte cuando quieras.`
              : `Tu prueba gratis de FlightPath Pro terminó${fechaFinPrueba ? ` el ${fechaFinPrueba}` : ""}. Ahora tienes la Básica: suscríbete para recuperar el acceso completo.`}
          </div>
        )}

        {cuponOk && (
          <div role="status" style={{ background: "var(--fd-panel, #E7F6EE)", border: "1px solid #86D3A8", color: "#14603A", padding: 14, borderRadius: "var(--fd-radius, 12px)", marginBottom: 20, fontSize: 14, fontWeight: 600 }}>
            ¡Listo! Tienes FlightPath Pro gratis por {cuponOk.days} días, hasta el{" "}
            {new Date(cuponOk.accessEnd).toLocaleDateString("es-MX", { day: "numeric", month: "long" })}. Sin tarjeta y sin cargos: al terminar vuelves a la versión gratuita.
          </div>
        )}

        {error && (
          <div style={{ background: "var(--fd-panel, #FEE2E2)", border: "1px solid #FCA5A5", color: "#991B1B", padding: 12, borderRadius: "var(--fd-radius, 12px)", marginBottom: 20, fontSize: 14 }}>
            {error}
          </div>
        )}

        <div style={{ display: "grid", gap: 20, gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
          <div style={{ background: "var(--fd-panel, #fff)", border: "1px solid #E3EAF5", borderRadius: "var(--fd-radius, 20px)", padding: 28 }}>
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.14em", color: "var(--fd-muted, #4A5872)", textTransform: "uppercase" }}>Básica</div>
            <div style={{ fontFamily: DISPLAY, fontSize: "2.4rem", fontWeight: 800, color: "var(--fd-text, #081A35)", margin: "8px 0 4px" }}>$0 <span style={{ fontSize: 15, color: "var(--fd-muted, #4A5872)", fontWeight: 500 }}>MXN/mes</span></div>
            <div style={{ color: "var(--fd-muted, #4A5872)", fontSize: 13, marginBottom: 20 }}>Gratis para siempre</div>
            <ul style={{ padding: 0, listStyle: "none", color: "#4A5F80", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
              <li style={{ display: "flex", alignItems: "center", gap: 8 }}><Icon n="check" size={15} color="#1a7a4a" /> 10 preguntas por materia</li>
              <li style={{ display: "flex", alignItems: "center", gap: 8 }}><Icon n="check" size={15} color="#1a7a4a" /> Máximo 2 intentos totales</li>
              <li style={{ display: "flex", alignItems: "center", gap: 8 }}><Icon n="check" size={15} color="#1a7a4a" /> Cuestionario y simulador limitados</li>
              <li style={{ display: "flex", alignItems: "center", gap: 8 }}><Icon n="close" size={15} color="#c0392b" /> Sin Yaris IA</li>
              <li style={{ display: "flex", alignItems: "center", gap: 8 }}><Icon n="close" size={15} color="#c0392b" /> Sin módulos avanzados</li>
            </ul>
            <button disabled style={{ width: "100%", background: "var(--fd-panel, #F3F4F6)", color: "var(--fd-muted, #4A5872)", border: "none", padding: "12px 20px", borderRadius: "var(--fd-radius, 12px)", fontWeight: 700, fontSize: 14 }}>
              {isProActive || pruebaActiva ? "Plan gratuito" : "Plan actual"}
            </button>
          </div>

          <div style={{ background: "var(--fd-panel, #fff)", border: `2px solid ${BRAND}`, borderRadius: "var(--fd-radius, 20px)", padding: 28, position: "relative" }}>
            <div style={{ position: "absolute", top: -12, right: 20, background: BRAND, color: "#fff", fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", padding: "4px 10px", borderRadius: 999 }}>Recomendado</div>
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.14em", color: "var(--fd-gold, #7A5C1E)", textTransform: "uppercase" }}>Pro</div>

            {/* Mensual o anual */}
            <div style={{ display: "flex", gap: 6, background: "var(--fd-panel, #F5F5F7)", borderRadius: "var(--fd-radius, 12px)", padding: 4, margin: "12px 0 14px", border: "1px solid #E3EAF5" }}>
              {([
                { key: "mensual" as const, label: "Mensual" },
                { key: "anual" as const, label: ahorro > 0 ? `Anual · −${ahorro} meses` : "Anual" },
              ]).map((opt) => (
                <button
                  key={opt.key}
                  onClick={() => setCiclo(opt.key)}
                  style={{
                    flex: 1, padding: "9px 8px", borderRadius: 9, border: "none", cursor: "pointer",
                    fontSize: 12.5, fontWeight: 700, fontFamily: FONT,
                    background: ciclo === opt.key ? "var(--fd-panel, #fff)" : "transparent",
                    color: ciclo === opt.key ? "var(--fd-text, #081A35)" : "var(--fd-muted, #7E90AD)",
                    boxShadow: ciclo === opt.key ? "0 2px 8px rgba(22,61,112,0.15)" : "none",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div style={{ fontFamily: DISPLAY, fontSize: "2.4rem", fontWeight: 800, color: "var(--fd-text, #081A35)", margin: "0 0 4px" }}>
              ${(ciclo === "anual" ? annualPrice : proPrice).amount.toLocaleString("es-MX")}{" "}
              <span style={{ fontSize: 15, color: "var(--fd-muted, #4A5872)", fontWeight: 500 }}>
                {(ciclo === "anual" ? annualPrice : proPrice).currency}{ciclo === "anual" ? "/año" : "/mes"}
              </span>
            </div>
            <div style={{ color: "var(--fd-muted, #4A5872)", fontSize: 13, marginBottom: 4 }}>
              {sinInscripcion
                ? `${ENROLLMENT_PROMO.badge} · solo pagas tu ${ciclo === "anual" ? "anualidad" : "mensualidad"}`
                : `+ $${setupHoy.amount.toLocaleString("es-MX")} ${setupHoy.currency} de inscripción (pago único, sólo la primera vez)`}
            </div>
            <div style={{ color: "var(--fd-muted, #4A5872)", fontSize: 13, marginBottom: 20 }}>Cancela cuando quieras</div>
            <ul style={{ padding: 0, listStyle: "none", color: "#4A5F80", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
              <li style={{ display: "flex", alignItems: "center", gap: 8 }}><Icon n="check" size={15} color="#1a7a4a" /> Cuestionario y simulador ilimitados</li>
              <li style={{ display: "flex", alignItems: "center", gap: 8 }}><Icon n="check" size={15} color="#1a7a4a" /> Todo el banco de preguntas</li>
              <li style={{ display: "flex", alignItems: "center", gap: 8 }}><Icon n="check" size={15} color="#1a7a4a" /> Yaris con IA, con el contexto del curso</li>
              <li style={{ display: "flex", alignItems: "center", gap: 8 }}><Icon n="check" size={15} color="#1a7a4a" /> Recordatorios por WhatsApp</li>
              <li style={{ display: "flex", alignItems: "center", gap: 8 }}><Icon n="check" size={15} color="#1a7a4a" /> Análisis completo por materia</li>
            </ul>
            {isProActive ? (
              <button onClick={handlePortal} disabled={loading} style={{ width: "100%", background: INK, color: "#fff", border: "none", padding: "12px 20px", borderRadius: "var(--fd-radius, 12px)", fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
                {loading ? "Abriendo..." : "Gestionar suscripción →"}
              </button>
            ) : (
              <>
              {/* Cupón: si se escribe, se aplica al abrir el checkout; si se
                  deja vacío, el propio checkout permite capturarlo. */}
              <label style={{ display: "block", marginBottom: 12 }}>
                <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--fd-muted, #4A5872)", marginBottom: 5 }}>
                  ¿Tienes un cupón?
                </span>
                <input
                  value={cupon}
                  onChange={(e) => setCupon(e.target.value.toUpperCase().slice(0, 40))}
                  placeholder="CÓDIGO DE DESCUENTO"
                  aria-describedby={cuponAcceso ? "cupon-acceso-nota" : undefined}
                  style={{
                    width: "100%", padding: "10px 12px", borderRadius: "var(--fd-radius, 10px)",
                    border: "2px solid #E3EAF5", background: "var(--fd-panel, white)",
                    fontSize: 13, fontWeight: 700, letterSpacing: ".06em",
                    color: "var(--fd-text, #081A35)", outline: "none", fontFamily: "'Manrope', sans-serif",
                  }}
                />
                {cuponAcceso && (
                  <span id="cupon-acceso-nota" style={{ display: "block", marginTop: 6, fontSize: 12, fontWeight: 600, color: "#14603A" }}>
                    Cupón de {cuponAcceso.days} días gratis de Pro · sin tarjeta
                  </span>
                )}
              </label>
              <button onClick={() => iniciarPago()} disabled={loading} style={{ width: "100%", background: BRAND, color: "#fff", border: "none", padding: "12px 20px", borderRadius: "var(--fd-radius, 12px)", fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
                {loading
                  ? cuponAcceso ? "Activando…" : "Preparando pago..."
                  : cuponAcceso
                    ? `Activar ${cuponAcceso.days} días gratis →`
                    : ciclo === "anual" ? "Actualizar a Pro anual →" : "Actualizar a Pro mensual →"}
              </button>
              </>
            )}
          </div>
        </div>

        <p style={{ marginTop: 32, textAlign: "center", color: "var(--fd-muted, #4A5872)", fontSize: 13 }}>
          Pago procesado por Stripe · Los admins tienen acceso completo sin pago
        </p>
      </div>
    </div>
  );
}
