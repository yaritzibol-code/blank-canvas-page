/**
 * Server functions de pagos — checkout embebido, portal de facturación
 * y sincronización del plan Pro al perfil del usuario tras el webhook.
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import type Stripe from "stripe";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasPaidAccess } from "@/lib/access";
import { type StripeEnv, createStripeClient, getStripeErrorMessage } from "@/lib/stripe.server";
import {
  PRO_ANNUAL_LOOKUP_KEY,
  PRO_MONTHLY_LOOKUP_KEY,
  PRO_SETUP_LOOKUP_KEY,
  ENROLLMENT_FEE_AFTER_PROMO,
  PRO_SETUP_LIST_PRICE,
  enrollmentCouponAmountOff,
  enrollmentTarget,
  ENROLLMENT_FLASH_LAUNCH_MS,
  isEnrollmentWaived,
  type EnrollmentOffer,
  type PlanPrice,
} from "@/lib/pricing";
import {
  FLASH_WINDOW_MS,
  enrollmentWaiverMetadata,
  flashWindowLive,
  pickEnrollmentOffer,
  shouldChargeEnrollment,
} from "@/lib/enrollment-waiver";
import { logBillingEvent } from "@/lib/billing-audit.server";
import type { Attribution } from "@/lib/meta";
import {
  OFERTA_PRO_VIGENCIA_MS,
  type OfertaProEstado,
} from "@/lib/oferta-pro";

type CheckoutResult = { clientSecret: string } | { error: string };
type PortalResult = { url: string } | { error: string };

/**
 * Precio público de Pro leído directamente de Stripe (la fuente de verdad del
 * cobro). Sin autenticación: sólo expone el importe de lista, ningún dato del
 * usuario. Devuelve `null` si Stripe no está configurado o el `lookup_key` no
 * existe, para que la UI caiga al respaldo de `@/lib/pricing`.
 */
export const getPublicPricing = createServerFn({ method: "POST" })
  .inputValidator((data: { environment: StripeEnv }) => data)
  .handler(async ({ data }): Promise<PlanPrice | null> => {
    try {
      const stripe = createStripeClient(data.environment);
      const prices = await stripe.prices.list({ lookup_keys: [PRO_MONTHLY_LOOKUP_KEY] });
      const price = prices.data[0];
      if (!price || price.unit_amount == null) return null;
      const interval = price.recurring?.interval;
      return {
        // Stripe entrega centavos; la UI muestra pesos.
        amount: price.unit_amount / 100,
        currency: price.currency.toUpperCase(),
        interval: interval === "month" || interval === "year" ? interval : null,
      };
    } catch {
      return null;
    }
  });

/** Importe de la anualidad de Pro, leído de Stripe. `null` si no existe. */
export const getPublicAnnualPricing = createServerFn({ method: "POST" })
  .inputValidator((data: { environment: StripeEnv }) => data)
  .handler(async ({ data }): Promise<PlanPrice | null> => {
    try {
      const stripe = createStripeClient(data.environment);
      const prices = await stripe.prices.list({ lookup_keys: [PRO_ANNUAL_LOOKUP_KEY] });
      const price = prices.data[0];
      if (!price || price.unit_amount == null) return null;
      const interval = price.recurring?.interval;
      return {
        amount: price.unit_amount / 100,
        currency: price.currency.toUpperCase(),
        interval: interval === "month" || interval === "year" ? interval : null,
      };
    } catch {
      return null;
    }
  });

/**
 * Importe del pago único de inscripción, leído de Stripe con el mismo
 * `lookup_key` que usa el checkout. `null` si no está configurado.
 */
export const getPublicSetupPricing = createServerFn({ method: "POST" })
  .inputValidator((data: { environment: StripeEnv }) => data)
  .handler(async ({ data }): Promise<PlanPrice | null> => {
    try {
      const stripe = createStripeClient(data.environment);
      const prices = await stripe.prices.list({ lookup_keys: [PRO_SETUP_LOOKUP_KEY] });
      const price = prices.data[0];
      if (!price || price.unit_amount == null) return null;
      return { amount: price.unit_amount / 100, currency: price.currency.toUpperCase(), interval: null };
    } catch {
      return null;
    }
  });

export type PlanSyncResult = {
  plan: "basica" | "paga";
  planNombre: string;
  accessStatus: "activo" | "expirado" | "inactivo";
  accessEnd: string | null;
  subscribed: boolean;
  status: string | null;
};

/**
 * Traduce los errores de Stripe (que llegan en inglés y con jerga del API) a
 * un mensaje que un alumno pueda entender. Si no reconocemos el caso, dejamos
 * un mensaje genérico y guardamos el original en la bitácora.
 */
function mensajeDePago(error: unknown): string {
  const crudo = getStripeErrorMessage(error);
  const t = crudo.toLowerCase();
  if (t.includes("valid address")) {
    return "Necesitamos tu dirección de facturación para calcular impuestos. Vuelve a intentarlo y completa el domicilio en el formulario de pago.";
  }
  if (t.includes("card") && (t.includes("declined") || t.includes("decline"))) {
    return "Tu banco rechazó la tarjeta. Intenta con otra o comunícate con tu banco.";
  }
  if (t.includes("insufficient funds")) return "La tarjeta no tiene fondos suficientes.";
  if (t.includes("expired")) return "La tarjeta está vencida. Usa otra tarjeta.";
  if (t.includes("rate limit") || t.includes("too many requests")) {
    return "El sistema de pagos está saturado en este momento. Espera unos segundos y vuelve a intentarlo.";
  }
  if (t.includes("no such") || t.includes("not found")) {
    return "No encontramos ese plan en el sistema de pagos. Escríbenos y lo resolvemos.";
  }
  return "No pudimos completar la operación con el sistema de pagos. Inténtalo de nuevo en un momento.";
}

/** Busca el cliente de Stripe del usuario. NO crea uno nuevo. */
async function findCustomer(
  stripe: ReturnType<typeof createStripeClient>,
  options: { email?: string; userId: string },
): Promise<string | null> {
  if (!/^[a-zA-Z0-9_-]+$/.test(options.userId)) throw new Error("Invalid userId");
  try {
    const found = await stripe.customers.search({
      query: `metadata['userId']:'${options.userId}'`,
      limit: 1,
    });
    if (found.data?.length) return found.data[0].id;
  } catch {
    /* seguimos con el email */
  }
  if (options.email) {
    try {
      const existing = await stripe.customers.list({ email: options.email, limit: 1 });
      const customer = existing.data?.[0];
      if (customer) {
        if (customer.metadata?.userId !== options.userId) {
          await stripe.customers.update(customer.id, {
            metadata: { ...customer.metadata, userId: options.userId },
          });
        }
        return customer.id;
      }
    } catch {
      /* sin cliente localizable */
    }
  }
  return null;
}

async function resolveOrCreateCustomer(
  stripe: ReturnType<typeof createStripeClient>,
  options: { email?: string; userId: string },
): Promise<string> {
  const existente = await findCustomer(stripe, options);
  if (existente) return existente;
  const created = await stripe.customers.create({
    ...(options.email && { email: options.email }),
    metadata: { userId: options.userId },
  });
  return created.id;
}


interface FlashOfferRow {
  startedAt?: number;
  expiresAt?: number;
  done?: boolean;
}

/**
 * Arranca (una única vez por cuenta) la oferta relámpago: inscripción a mitad
 * de precio por 3 horas al abandonar el pago. El servidor guarda la ventana para que el
 * descuento no pueda falsificarse desde el navegador.
 */
export const startFlashOffer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ expiresAt: number } | { none: true }> => {
    // Sin inscripción que descontar (promoción vigente) no se arranca: así la
    // oferta no se gasta y vuelve a estar disponible cuando termine.
    if (isEnrollmentWaived()) return { none: true };
    const { supabase, userId } = context;
    const [{ data: row, error: errorPerfil }, { data: conSuscripcion }] = await Promise.all([
      supabase.from("profiles").select("data").eq("id", userId).maybeSingle(),
      supabase.rpc("has_active_subscription", { user_uuid: userId, check_env: "live" }),
    ]);
    if (errorPerfil || !row || conSuscripcion) return { none: true };
    const perfil = (row.data ?? {}) as Record<string, unknown>;
    if (perfil.inscripcionPagada === true) return { none: true };
    const { lastEnrollmentOffer, recordEnrollmentOffer, trustedOfferStart } =
      await import("@/lib/enrollment-offers.server");
    const guardada = perfil["flashOffer"] as FlashOfferRow | undefined;
    const abierta = trustedOfferStart(
      await lastEnrollmentOffer(userId, "flash"),
      guardada?.startedAt,
    );
    if (abierta !== null && abierta >= ENROLLMENT_FLASH_LAUNCH_MS) {
      // Ya se ofreció antes: si sigue viva, se respeta; si no, no vuelve.
      const expiresAt = abierta + FLASH_WINDOW_MS;
      if (!guardada?.done && expiresAt > Date.now()) return { expiresAt };
      return { none: true };
    }
    const startedAt = Date.now();
    const expiresAt = startedAt + FLASH_WINDOW_MS;
    if (!(await recordEnrollmentOffer(userId, "flash"))) return { none: true };
    const { error } = await supabase
      .from("profiles")
      .update({ data: { ...perfil, flashOffer: { startedAt, expiresAt } } as never })
      .eq("id", userId);
    if (error) return { none: true };
    return { expiresAt };
  });

const mxnCupon = (n: number) => `$${n.toLocaleString("es-MX")}`;

/** Nombre visible del cupón en el checkout de Stripe. */
const NOMBRE_CUPON: Record<EnrollmentOffer, (target: number) => string> = {
  none: (t) => `Inscripción ${mxnCupon(t)} (precio regular ${mxnCupon(PRO_SETUP_LIST_PRICE)})`,
  popup: (t) => `Oferta Pro · inscripción ${mxnCupon(t)}`,
  flash: (t) => `50% de descuento · inscripción ${mxnCupon(t)}`,
};

/**
 * Cupón que deja la línea de inscripción exactamente en el objetivo de la
 * oferta (`enrollmentTarget`): $2,000 sin oferta, $1,000 con el popup y $500
 * con la relámpago. `amount_off` = precio de Stripe − objetivo, restringido al
 * producto de la inscripción para que la suscripción nunca se descuente. Si
 * el precio de Stripe ya es igual o menor que el objetivo, no hay cupón.
 *
 * - `"none"` usa un cupón fijo y reutilizable (id determinista), creado la
 *   primera vez: es el precio normal de después de la promoción.
 * - `"popup"` y `"flash"` crean un cupón de un solo uso por sesión, que vence
 *   al terminar la ventana validada (y al menos en una hora, para que quien
 *   abre el pago al final de la ventana alcance a pagar).
 */
async function enrollmentCoupon(
  stripe: Stripe,
  setupPriceId: string,
  offer: EnrollmentOffer,
  opts: { now: number; venceEn?: number },
): Promise<string | null> {
  const price = await stripe.prices.retrieve(setupPriceId);
  const target = enrollmentTarget({ now: opts.now, offer });
  const off = enrollmentCouponAmountOff(price.unit_amount ?? 0, target);
  if (!off) return null;
  const productId = typeof price.product === "string" ? price.product : price.product.id;
  const base = {
    amount_off: off,
    currency: price.currency,
    duration: "once" as const,
    name: NOMBRE_CUPON[offer](target),
    applies_to: { products: [productId] },
  };

  if (offer === "none") {
    const id = `fp_inscripcion_${ENROLLMENT_FEE_AFTER_PROMO}_${price.currency}_${off}`;
    try {
      await stripe.coupons.retrieve(id);
      return id;
    } catch {
      try {
        const coupon = await stripe.coupons.create({ ...base, id });
        return coupon.id;
      } catch {
        // Otra petición lo creó al mismo tiempo: ya existe.
        await stripe.coupons.retrieve(id);
        return id;
      }
    }
  }

  const venceEn = opts.venceEn ?? opts.now + FLASH_WINDOW_MS;
  const coupon = await stripe.coupons.create({
    ...base,
    max_redemptions: 1,
    redeem_by: Math.floor(Math.max(venceEn, opts.now + 60 * 60_000) / 1000),
  });
  return coupon.id;
}

/** Claves de atribución que el navegador puede mandar al checkout. */
const ATTRIBUTION_KEYS = [
  "fbc",
  "fbp",
  "url",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "fb_ad_id",
] as const satisfies ReadonlyArray<keyof Attribution>;

/** Sólo claves conocidas y cadenas dentro del límite de 500 caracteres de Stripe. */
function cleanAttribution(raw: unknown): Attribution {
  if (!raw || typeof raw !== "object") return {};
  const out: Attribution = {};
  for (const k of ATTRIBUTION_KEYS) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v === "string" && v.trim()) out[k] = v.trim().slice(0, 500);
  }
  return out;
}

/**
 * Metadata de atribución del anuncio para la sesión de checkout. Los `fb_*`
 * los usa el webhook para la API de Conversiones de Meta; los UTM y el
 * `fb_ad_id` también se copian a la suscripción para ver en Stripe qué
 * anuncio trajo cada alta.
 */
function attributionMetadata(attr: Attribution): {
  session: Record<string, string>;
  subscription: Record<string, string>;
} {
  const campaign: Record<string, string> = {};
  for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fb_ad_id"] as const) {
    if (attr[k]) campaign[k] = attr[k];
  }
  const request = (() => {
    try {
      return getRequest();
    } catch {
      return null;
    }
  })();
  const h = request?.headers;
  const ip = (h?.get("cf-connecting-ip") ?? h?.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const ua = h?.get("user-agent") ?? "";
  const session: Record<string, string> = { ...campaign };
  if (attr.fbc) session.fb_fbc = attr.fbc;
  if (attr.fbp) session.fb_fbp = attr.fbp;
  if (attr.url) session.fb_url = attr.url;
  if (ip) session.fb_ip = ip.slice(0, 500);
  if (ua) session.fb_ua = ua.slice(0, 500);
  return { session, subscription: campaign };
}

export const createCheckoutSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: {
      priceId: string;
      returnUrl: string;
      environment: StripeEnv;
      promoCode?: string;
      flash?: boolean;
      /** Viene del popup del 20%: el servidor revalida que siga vigente. */
      oferta20?: boolean;
      attribution?: Attribution;
    }) => {
      if (!/^[a-zA-Z0-9_-]+$/.test(data.priceId)) throw new Error("Invalid priceId");
      const promoCode = data.promoCode?.trim().toUpperCase();
      if (promoCode && !/^[A-Z0-9_-]{2,40}$/.test(promoCode)) throw new Error("Invalid promoCode");
      return { ...data, ...(promoCode ? { promoCode } : {}), attribution: cleanAttribution(data.attribution) };
    },
  )

  .handler(async ({ data, context }): Promise<CheckoutResult> => {
    try {
      const stripe = createStripeClient(data.environment);
      const prices = await stripe.prices.list({ lookup_keys: [data.priceId] });
      if (!prices.data.length) throw new Error("Precio no encontrado");
      const stripePrice = prices.data[0];
      const isRecurring = stripePrice.type === "recurring";

      // Pro se cobra como inscripción única + mensualidad: en la suscripción
      // mensual se añade el pago único como segunda línea del mismo checkout.
      // Si el usuario ya pagó la inscripción antes, no se vuelve a cobrar.
      // Con la promoción "sin costo de inscripción" (`@/lib/pricing`) la línea
      // nunca se agrega: lo decide el servidor, no el navegador.
      const isProRecurring =
        isRecurring && (data.priceId === PRO_MONTHLY_LOOKUP_KEY || data.priceId === PRO_ANNUAL_LOOKUP_KEY);
      const enrollmentWaived = isProRecurring && isEnrollmentWaived();
      let setupPriceId: string | null = null;
      if (shouldChargeEnrollment({ waived: enrollmentWaived, alreadyPaid: false, isProRecurring })) {
        const setup = await stripe.prices.list({ lookup_keys: [PRO_SETUP_LOOKUP_KEY] });
        setupPriceId = setup.data[0]?.id ?? null;
      }

      const { data: { user } } = await context.supabase.auth.getUser();
      const email = user?.email ?? undefined;

      const customerId = await resolveOrCreateCustomer(stripe, {
        email,
        userId: context.userId,
      });

      // ¿Ya pagó la inscripción? Primero la marca guardada en el perfil (sin
      // llamadas a Stripe); si no la hay, una sola consulta con las líneas
      // expandidas —antes eran hasta 21 llamadas antes de abrir el checkout—.
      const { data: perfilPrevio } = await context.supabase
        .from("profiles")
        .select("data")
        .eq("id", context.userId)
        .maybeSingle();
      const perfilData = (perfilPrevio?.data ?? {}) as Record<string, unknown>;

      if (
        setupPriceId &&
        !shouldChargeEnrollment({
          waived: enrollmentWaived,
          alreadyPaid: perfilData.inscripcionPagada === true,
          isProRecurring,
        })
      ) {
        setupPriceId = null;
      }

      if (setupPriceId) {
        try {
          const previous = await stripe.checkout.sessions.list({
            customer: customerId,
            limit: 20,
            expand: ["data.line_items"],
          });
          const yaPagada = (previous.data ?? []).some(
            (prev) =>
              prev.payment_status === "paid" &&
              (prev.line_items?.data ?? []).some((li) => li.price?.id === setupPriceId),
          );
          if (yaPagada) setupPriceId = null;
        } catch {
          // Si Stripe falla aquí preferimos abrir el checkout a bloquear la
          // compra; el cupón/soporte resuelve un cobro duplicado excepcional.
        }
      }


      // Cupones: si llega un código lo resolvemos y lo aplicamos directo;
      // si no, el checkout deja escribir uno. Stripe no admite las dos cosas a
      // la vez (`discounts` y `allow_promotion_codes` son excluyentes) y sólo
      // un descuento por sesión: los cupones nunca se acumulan.
      let discounts: Array<{ promotion_code: string } | { coupon: string }> | null = null;
      if (data.promoCode) {
        const found = await stripe.promotionCodes.list({
          code: data.promoCode,
          active: true,
          limit: 1,
        });
        const promo = found.data[0];
        if (!promo) return { error: `El cupón "${data.promoCode}" no existe o ya no está activo.` };
        discounts = [{ promotion_code: promo.id }];
      }

      // Escalera de la inscripción (sólo si hay línea de inscripción, es decir,
      // fuera de la promoción y sin inscripción pagada): $500 con la relámpago,
      // $1,000 con el popup y $2,000 sin oferta. Las ventanas las valida el
      // servidor contra el perfil, nunca el navegador. Sin línea de inscripción
      // no hay cupón automático y el checkout conserva `allow_promotion_codes`.
      const ahora = Date.now();
      const ofertaPro = perfilData.ofertaPro as OfertaProEstado | undefined;
      const { lastEnrollmentOffer, trustedOfferStart } =
        await import("@/lib/enrollment-offers.server");
      const [flashRegistrada, popupRegistrado] = await Promise.all([
        lastEnrollmentOffer(context.userId, "flash"),
        lastEnrollmentOffer(context.userId, "popup"),
      ]);
      const flashDesde = trustedOfferStart(
        flashRegistrada,
        (perfilData["flashOffer"] as FlashOfferRow | undefined)?.startedAt,
      );
      const popupDesde = trustedOfferStart(popupRegistrado, ofertaPro?.intentos?.at(-1)?.en);
      const enrollmentOffer = pickEnrollmentOffer({
        hasEnrollmentLine: !!setupPriceId,
        promoCode: !!data.promoCode,
        flashRequested: !!data.flash,
        flashLive:
          flashDesde !== null &&
          flashDesde <= ahora &&
          flashWindowLive({ expiresAt: flashDesde + FLASH_WINDOW_MS }, ahora),
        popupRequested: !!data.oferta20,
        popupLive:
          popupDesde !== null &&
          popupDesde <= ahora &&
          ahora - popupDesde < OFERTA_PRO_VIGENCIA_MS,
      });
      if (setupPriceId && enrollmentOffer) {
        let couponId: string | null = null;
        try {
          couponId = await enrollmentCoupon(stripe, setupPriceId, enrollmentOffer, {
            now: ahora,
            ...(enrollmentOffer === "popup" && popupDesde !== null
              ? { venceEn: popupDesde + OFERTA_PRO_VIGENCIA_MS }
              : {}),
          });
        } catch {
          // Si falla el cupón de la oferta, al menos el precio de después de la
          // promoción ($2,000).
          if (enrollmentOffer !== "none") {
            couponId = await enrollmentCoupon(stripe, setupPriceId, "none", { now: ahora }).catch(
              () => null,
            );
          }
        }
        if (couponId) discounts = [{ coupon: couponId }];
      }

      const attrMeta = attributionMetadata(data.attribution);

      const session = await stripe.checkout.sessions.create({
        line_items: [
          { price: stripePrice.id, quantity: 1 },
          ...(setupPriceId ? [{ price: setupPriceId, quantity: 1 }] : []),
        ],
        mode: isRecurring ? "subscription" : "payment",
        ui_mode: "embedded_page",
        return_url: data.returnUrl,
        // El checkout siempre en español y cobrando en pesos: sin esto Stripe
        // convierte el precio a la moneda del visitante (se veía en euros).
        locale: "es-419",
        adaptive_pricing: { enabled: false },
        customer: customerId,
        // El impuesto automático necesita la dirección del cliente. Se pide en
        // el checkout y Stripe la guarda en el customer (`customer_update`);
        // sin esto el cobro falla con "requires a valid address on the customer".
        billing_address_collection: "required",
        customer_update: { address: "auto", name: "auto" },
        automatic_tax: { enabled: true },
        // El `lookup_key` viaja en la metadata para que el webhook sepa QUÉ se
        // compró sin volver a pedirle las líneas a Stripe. Sin esto, un pago
        // único de minutos RTARI sería indistinguible de la inscripción.
        // `enrollmentWaived` deja constancia de la promoción para que el webhook
        // marque la inscripción como cubierta aunque llegue tarde.
        metadata: {
          ...attrMeta.session,
          userId: context.userId,
          priceLookupKey: data.priceId,
          ...enrollmentWaiverMetadata(enrollmentWaived),
        },
        ...(discounts ? { discounts } : { allow_promotion_codes: true }),
        ...(isRecurring && {
          subscription_data: {
            metadata: {
              ...attrMeta.subscription,
              userId: context.userId,
              ...enrollmentWaiverMetadata(enrollmentWaived),
            },
          },
        }),
      });

      await logBillingEvent({
        event: "checkout_session_created",
        environment: data.environment,
        userId: context.userId,
        detail: {
          session_id: session.id,
          price_lookup_key: data.priceId,
          stripe_price_id: stripePrice.id,
          setup_price_id: setupPriceId,
          enrollment_waived: enrollmentWaived,
          promo_code: data.promoCode ?? null,
          discount_coupon: discounts && "coupon" in discounts[0] ? discounts[0].coupon : null,
          enrollment_offer: enrollmentOffer,
          customer: customerId,
          mode: session.mode,
          attribution: attrMeta.subscription,
        },
      });

      return { clientSecret: session.client_secret ?? "" };
    } catch (error) {
      const message = getStripeErrorMessage(error);
      await logBillingEvent({
        event: "checkout_session_failed",
        environment: data.environment,
        userId: context.userId,
        ok: false,
        message,
        detail: { price_lookup_key: data.priceId },
      });
      // Al usuario le llega el mensaje en español; el crudo queda en bitácora.
      return { error: mensajeDePago(error) };
    }

  });

export const createPortalSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { returnUrl?: string; environment: StripeEnv }) => data)
  .handler(async ({ data, context }): Promise<PortalResult> => {
    const { data: sub, error: subError } = await context.supabase
      .from("subscriptions")
      .select("stripe_customer_id")
      .eq("user_id", context.userId)
      .eq("environment", data.environment)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (subError || !sub?.stripe_customer_id) {
      return { error: "Aún no tienes una suscripción activa." };
    }

    try {
      const stripe = createStripeClient(data.environment);
      const portal = await stripe.billingPortal.sessions.create({
        customer: sub.stripe_customer_id as string,
        ...(data.returnUrl && { return_url: data.returnUrl }),
      });
      await logBillingEvent({
        event: "portal_session_created",
        environment: data.environment,
        userId: context.userId,
        detail: { customer: sub.stripe_customer_id },
      });
      return { url: portal.url };
    } catch (error) {
      const message = getStripeErrorMessage(error);
      await logBillingEvent({
        event: "portal_session_failed",
        environment: data.environment,
        userId: context.userId,
        ok: false,
        message,
      });
      return { error: mensajeDePago(error) };

    }
  });

/**
 * Consulta la suscripción activa del usuario en la tabla `subscriptions` y
 * refleja el plan Pro en `profiles.data` (plan, accessStatus, accessEnd).
 * Se llama tras el checkout desde el cliente para reflejar el cambio de
 * inmediato aunque el webhook aún esté por llegar.
 */
export const syncMyPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { environment: StripeEnv; sessionId?: string }) => {
    if (data.sessionId && !/^cs_[a-zA-Z0-9_]+$/.test(data.sessionId)) throw new Error("Sesión de pago inválida");
    return data;
  })
  .handler(async ({ data, context }): Promise<PlanSyncResult> => {
    const { supabase, userId } = context;
    const { data: sub } = await supabase
      .from("subscriptions")
      .select("status,current_period_end,cancel_at_period_end,price_id,stripe_customer_id")

      .eq("user_id", userId)
      .eq("environment", data.environment)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let status: string | null = (sub?.status as string) ?? null;
    let currentPeriodEnd: string | null = (sub?.current_period_end as string | null) ?? null;

    // Stripe es la fuente de verdad en cada sincronización. Esto también repara
    // perfiles con una fila local vieja, y el sessionId activa el acceso apenas
    // el checkout confirma el pago, sin esperar la entrega del webhook.
    try {
      const stripe = createStripeClient(data.environment);
      const candidates = new Map<string, Stripe.Subscription>();

      /**
       * Cada llamada a Stripe se aísla: una respuesta rota o un límite de tasa
       * en un paso ya no tira toda la reconciliación (antes eso dejaba al
       * usuario sin plan y llenaba la bitácora de `plan_reconciliation_failed`).
       */
      const intenta = async <T>(paso: () => Promise<T>): Promise<T | null> => {
        try {
          return await paso();
        } catch (error) {
          await logBillingEvent({
            event: "plan_reconciliation_partial",
            environment: data.environment,
            userId,
            ok: false,
            message: error instanceof Error ? error.message : String(error),
          });
          return null;
        }
      };

      if (data.sessionId) {
        const session = await intenta(() => stripe.checkout.sessions.retrieve(data.sessionId!));
        if (session && session.metadata?.userId !== userId) {
          throw new Error("Esta sesión de pago no pertenece a tu cuenta.");
        }
        if (session && session.payment_status !== "unpaid" && typeof session.subscription === "string") {
          const exact = await intenta(() => stripe.subscriptions.retrieve(session.subscription as string));
          if (exact) candidates.set(exact.id, exact);
        }
      }

      // Ruta barata primero: el cliente de Stripe que ya tenemos guardado.
      const customerIds = new Set<string>();
      const guardado = sub?.stripe_customer_id as string | undefined;
      if (guardado) customerIds.add(guardado);

      if (candidates.size === 0) {
        const byMetadata = await intenta(() =>
          stripe.subscriptions.search({ query: `metadata['userId']:'${userId}'`, limit: 20 }),
        );
        for (const item of byMetadata?.data ?? []) candidates.set(item.id, item);
      }

      // Compatibilidad con cuentas que pagaron antes de que agregáramos
      // metadata.userId: resuelve clientes por metadata y, al final, por email.
      if (candidates.size === 0 && customerIds.size === 0) {
        const { data: { user } } = await supabase.auth.getUser();
        const customers = await intenta(() =>
          stripe.customers.search({ query: `metadata['userId']:'${userId}'`, limit: 20 }),
        );
        for (const customer of customers?.data ?? []) customerIds.add(customer.id);
        if (customerIds.size === 0 && user?.email) {
          const byEmail = await intenta(() => stripe.customers.list({ email: user.email!, limit: 20 }));
          for (const customer of byEmail?.data ?? []) customerIds.add(customer.id);
        }
      }

      for (const customerId of customerIds) {
        const list = await intenta(() =>
          stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 }),
        );
        for (const item of list?.data ?? []) candidates.set(item.id, item);
      }


      const best = [...candidates.values()].sort((a, b) => {
        const rank = (value: string) => ["active", "trialing", "past_due"].includes(value) ? 2 : value === "canceled" ? 1 : 0;
        return rank(b.status) - rank(a.status) || b.created - a.created;
      })[0];

      if (best) {
        const item = best.items.data[0];
        const end = item?.current_period_end;
        currentPeriodEnd = end ? new Date(end * 1000).toISOString() : null;
        status = best.status;
        const customerId = typeof best.customer === "string" ? best.customer : best.customer.id;
        const productId = typeof item?.price.product === "string" ? item.price.product : item?.price.product?.id;
        const priceId = item?.price.lookup_key ?? item?.price.metadata?.lovable_external_id ?? item?.price.id;
        const start = item?.current_period_start;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error: upsertError } = await supabaseAdmin.from("subscriptions").upsert({
          user_id: userId,
          stripe_subscription_id: best.id,
          stripe_customer_id: customerId,
          product_id: productId ?? "",
          price_id: priceId ?? "",
          status: best.status,
          current_period_start: start ? new Date(start * 1000).toISOString() : null,
          current_period_end: currentPeriodEnd,
          cancel_at_period_end: best.cancel_at_period_end ?? false,
          environment: data.environment,
          updated_at: new Date().toISOString(),
        }, { onConflict: "stripe_subscription_id" });
        if (upsertError) throw upsertError;
      }
    } catch (error) {
      await logBillingEvent({
        event: "plan_reconciliation_failed",
        environment: data.environment,
        userId,
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      });
    }

    const now = Date.now();
    const periodEnd = currentPeriodEnd ? new Date(currentPeriodEnd).getTime() : null;
    const inWindow = periodEnd === null || periodEnd > now;
    const subscribed =
      (!!status && inWindow && ["active", "trialing", "past_due"].includes(status)) ||
      (status === "canceled" && !!periodEnd && periodEnd > now);


    const result: PlanSyncResult = subscribed
      ? {
          plan: "paga",
          planNombre: "FlightPath Pro",
          accessStatus: "activo",
          accessEnd: currentPeriodEnd,
          subscribed: true,
          status,
        }
      : {
          plan: "basica",
          planNombre: "Básica (gratis)",
          accessStatus: status && !inWindow ? "expirado" : "activo",
          accessEnd: currentPeriodEnd,
          subscribed: false,
          status,
        };

    // Merge en profiles.data (JSON) sin pisar el resto del perfil.
    const { data: prof } = await supabase.from("profiles").select("data").eq("id", userId).maybeSingle();
    const prevData = (prof?.data ?? {}) as Record<string, unknown>;

    // Sin rastro de suscripción en Stripe ni en la base no degradamos el
    // perfil: el acceso pudo otorgarse a mano desde el panel admin.
    if (!status || (!subscribed && hasPaidAccess(prevData) && prevData.accessStatus === "prueba")) {
      await logBillingEvent({
        event: "plan_sync",
        environment: data.environment,
        userId,
        detail: { outcome: status ? "prueba_vigente" : "sin_suscripcion", profile_plan: prevData.plan ?? null },
      });
      return { ...result, plan: (prevData.plan as PlanSyncResult["plan"]) ?? result.plan };
    }

    const nextData: Record<string, unknown> = {
      ...prevData,
      plan: result.plan,
      planNombre: result.planNombre,
      accessStatus: result.accessStatus,
      accessEnd: result.accessEnd,
    };
    if (result.plan === "paga" && prevData.plan !== "paga") {
      nextData.accessStart = new Date().toISOString();
    }
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ data: nextData as never })
      .eq("id", userId);

    const planChanged = prevData.plan !== result.plan;
    await logBillingEvent({
      event: planChanged ? "plan_changed" : "plan_sync",
      environment: data.environment,
      userId,
      ok: !updateError,
      message: updateError?.message ?? null,
      detail: {
        from: prevData.plan ?? null,
        to: result.plan,
        sub_status: status,
        access_end: result.accessEnd,
        source_of_truth: "stripe+db",
      },
    });

    return result;
  });

export interface BillingState {
  /** Estado de la suscripción en Stripe (`active`, `canceled`…), null si no hay. */
  status: string | null;
  /** Fin del periodo pagado; con `cancelAtPeriodEnd` es la fecha de baja. */
  currentPeriodEnd: string | null;
  /** true cuando ya pidió la baja y sólo espera a que termine el periodo. */
  cancelAtPeriodEnd: boolean;
  /** `lookup_key` del precio contratado, para nombrar el plan. */
  priceId: string | null;
  /** true mientras el acceso Pro siga vigente. */
  active: boolean;
}

/** Estado de facturación del usuario para la vista de suscripción. */
export const getMyBilling = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { environment: StripeEnv }) => data)
  .handler(async ({ data, context }): Promise<BillingState> => {
    const { data: sub } = await context.supabase
      .from("subscriptions")
      .select("status,current_period_end,cancel_at_period_end,price_id")
      .eq("user_id", context.userId)
      .eq("environment", data.environment)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const status = (sub?.status as string | null) ?? null;
    const end = (sub?.current_period_end as string | null) ?? null;
    const vigente = end === null || new Date(end).getTime() > Date.now();
    return {
      status,
      currentPeriodEnd: end,
      cancelAtPeriodEnd: Boolean(sub?.cancel_at_period_end),
      priceId: (sub?.price_id as string | null) ?? null,
      active: Boolean(status) && vigente && ["active", "trialing", "past_due"].includes(status!),
    };
  });

/**
 * Baja de la suscripción desde la propia app.
 *
 * Programa la cancelación al final del periodo ya pagado (no corta el acceso
 * a media mensualidad) y devuelve la fecha en la que terminará. Para cambios
 * de tarjeta o facturas queda el portal de Stripe.
 */
export const cancelMySubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { environment: StripeEnv }) => data)
  .handler(async ({ data, context }): Promise<{ endsAt?: string | null; error?: string }> => {
    const { data: sub } = await context.supabase
      .from("subscriptions")
      .select("stripe_subscription_id,status")
      .eq("user_id", context.userId)
      .eq("environment", data.environment)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const subId = sub?.stripe_subscription_id as string | undefined;
    if (!subId) return { error: "No encontramos una suscripción activa a tu nombre." };

    try {
      const stripe = createStripeClient(data.environment);
      const updated = await stripe.subscriptions.update(subId, { cancel_at_period_end: true });
      const end = updated.items.data[0]?.current_period_end ?? null;
      const endsAt = end ? new Date(end * 1000).toISOString() : null;
      await context.supabase
        .from("subscriptions")
        .update({ cancel_at_period_end: true, updated_at: new Date().toISOString() })
        .eq("stripe_subscription_id", subId);
      await logBillingEvent({
        event: "subscription_cancel_requested",
        environment: data.environment,
        userId: context.userId,
        detail: { subscription: subId, ends_at: endsAt },
      });
      return { endsAt };
    } catch (error) {
      const message = getStripeErrorMessage(error);
      await logBillingEvent({
        event: "subscription_cancel_failed",
        environment: data.environment,
        userId: context.userId,
        ok: false,
        message,
      });
      return { error: mensajeDePago(error) };
    }
  });

/**
 * Reactiva una suscripción que estaba programada para darse de baja.
 */
export const resumeMySubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { environment: StripeEnv }) => data)
  .handler(async ({ data, context }): Promise<{ ok?: true; error?: string }> => {
    const { data: sub } = await context.supabase
      .from("subscriptions")
      .select("stripe_subscription_id")
      .eq("user_id", context.userId)
      .eq("environment", data.environment)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const subId = sub?.stripe_subscription_id as string | undefined;
    if (!subId) return { error: "No encontramos una suscripción a tu nombre." };
    try {
      const stripe = createStripeClient(data.environment);
      await stripe.subscriptions.update(subId, { cancel_at_period_end: false });
      await context.supabase
        .from("subscriptions")
        .update({ cancel_at_period_end: false, updated_at: new Date().toISOString() })
        .eq("stripe_subscription_id", subId);
      await logBillingEvent({
        event: "subscription_resumed",
        environment: data.environment,
        userId: context.userId,
        detail: { subscription: subId },
      });
      return { ok: true };
    } catch (error) {
      return { error: mensajeDePago(error) };
    }
  });

/* ─────────────────── Historial de pagos y cambio de plan ─────────────────── */

export interface InvoiceRow {
  id: string;
  /** `paid`, `open`, `void`, `uncollectible`… tal cual lo reporta Stripe. */
  status: string | null;
  /** Importe pagado en pesos (no centavos). */
  amount: number;
  currency: string;
  /** Fecha del cobro en ISO. */
  date: string | null;
  /** Recibo/factura de Stripe para descargar. */
  hostedUrl: string | null;
  pdfUrl: string | null;
  /** Concepto legible de la primera línea del cobro. */
  concepto: string;
}

/**
 * Historial de cobros del usuario leído directamente de Stripe.
 *
 * Se lee de Stripe y no de la base porque las facturas (recibos, PDF, importes
 * con impuestos y prorrateos) sólo existen allá: la tabla `subscriptions`
 * guarda el estado, no el dinero cobrado.
 */
export const getMyInvoices = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { environment: StripeEnv }) => data)
  .handler(async ({ data, context }): Promise<{ invoices: InvoiceRow[]; error?: string }> => {
    try {
      const stripe = createStripeClient(data.environment);
      // Consultar facturas no debe crear nada en Stripe: antes, con sólo
      // abrir Facturación, una cuenta gratis generaba un cliente fantasma.
      const { data: sub } = await context.supabase
        .from("subscriptions")
        .select("stripe_customer_id")
        .eq("user_id", context.userId)
        .eq("environment", data.environment)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      let customerId = (sub?.stripe_customer_id as string | null) ?? null;
      if (!customerId) {
        const { data: { user } } = await context.supabase.auth.getUser();
        customerId = await findCustomer(stripe, {
          email: user?.email ?? undefined,
          userId: context.userId,
        });
      }
      if (!customerId) return { invoices: [] };
      const list = await stripe.invoices.list({ customer: customerId, limit: 24 });

      const invoices: InvoiceRow[] = list.data.map((inv) => {
        const line = inv.lines?.data?.[0];
        return {
          id: inv.id ?? "",
          status: inv.status ?? null,
          amount: (inv.amount_paid ?? 0) / 100,
          currency: (inv.currency ?? "mxn").toUpperCase(),
          date: inv.created ? new Date(inv.created * 1000).toISOString() : null,
          hostedUrl: inv.hosted_invoice_url ?? null,
          pdfUrl: inv.invoice_pdf ?? null,
          concepto: line?.description ?? inv.description ?? "Suscripción FlightPath Pro",
        };
      });
      return { invoices };
    } catch (error) {
      return { invoices: [], error: mensajeDePago(error) };
    }
  });

/**
 * Cambio entre plan mensual y anual con prorrateo automático.
 *
 * Stripe calcula el crédito de lo no consumido y cobra la diferencia de
 * inmediato (`always_invoice`), de forma que el usuario nunca paga dos veces
 * el mismo periodo. La inscripción no se vuelve a cobrar: es un pago único
 * que vive fuera de la suscripción.
 */
export const switchMyPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { environment: StripeEnv; interval: "month" | "year" }) => {
    if (data.interval !== "month" && data.interval !== "year") throw new Error("Intervalo inválido");
    return data;
  })
  .handler(async ({ data, context }): Promise<{ ok?: true; renewsAt?: string | null; error?: string }> => {
    const { data: sub } = await context.supabase
      .from("subscriptions")
      .select("stripe_subscription_id,price_id,status")
      .eq("user_id", context.userId)
      .eq("environment", data.environment)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const subId = sub?.stripe_subscription_id as string | undefined;
    if (!subId) return { error: "No encontramos una suscripción activa a tu nombre." };
    if (["canceled", "incomplete_expired"].includes((sub?.status as string) ?? "")) {
      return { error: "Tu suscripción ya no está activa. Vuelve a suscribirte desde Planes." };
    }

    const targetKey = data.interval === "year" ? PRO_ANNUAL_LOOKUP_KEY : PRO_MONTHLY_LOOKUP_KEY;
    if (sub?.price_id === targetKey) return { error: "Ya estás en ese plan." };

    try {
      const stripe = createStripeClient(data.environment);
      const prices = await stripe.prices.list({ lookup_keys: [targetKey] });
      const target = prices.data[0];
      if (!target) return { error: "El plan solicitado no está disponible por ahora." };

      const current = await stripe.subscriptions.retrieve(subId);
      const item = current.items.data[0];
      if (!item) return { error: "No pudimos leer tu suscripción en Stripe." };

      const updated = await stripe.subscriptions.update(subId, {
        items: [{ id: item.id, price: target.id }],
        proration_behavior: "always_invoice",
        cancel_at_period_end: false,
        metadata: { userId: context.userId },
      });

      const end = updated.items.data[0]?.current_period_end ?? null;
      const renewsAt = end ? new Date(end * 1000).toISOString() : null;

      await context.supabase
        .from("subscriptions")
        .update({
          price_id: targetKey,
          status: updated.status,
          current_period_end: renewsAt,
          cancel_at_period_end: false,
          updated_at: new Date().toISOString(),
        })
        .eq("stripe_subscription_id", subId);

      await logBillingEvent({
        event: "plan_switched",
        environment: data.environment,
        userId: context.userId,
        detail: { subscription: subId, from: sub?.price_id ?? null, to: targetKey, renews_at: renewsAt },
      });

      return { ok: true, renewsAt };
    } catch (error) {
      const message = getStripeErrorMessage(error);
      await logBillingEvent({
        event: "plan_switch_failed",
        environment: data.environment,
        userId: context.userId,
        ok: false,
        message,
        detail: { to: targetKey },
      });
      return { error: mensajeDePago(error) };
    }
  });
