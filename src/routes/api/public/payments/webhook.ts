/**
 * Webhook de Stripe — actualiza `subscriptions`, espeja el plan en `profiles.data`
 * y bitacoriza cada evento en `stripe_events` para auditoría desde el panel admin.
 * La ruta debe permanecer exactamente en /api/public/payments/webhook.
 */
import { createFileRoute } from "@tanstack/react-router";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { type StripeEnv, verifyWebhook } from "@/lib/stripe.server";
import { logBillingEvent } from "@/lib/billing-audit.server";
import { enrollmentFlagFromCheckout } from "@/lib/enrollment-waiver";
import { ADMIN_REVOKE_COMMENT, isAdminRevoke } from "@/lib/stripe-revoke";

let _supabase: SupabaseClient | null = null;
function getSupabase(): SupabaseClient {
  if (!_supabase) {
    _supabase = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } },
    );
  }
  return _supabase;
}

function priceLookup(item: any): string {
  return item?.price?.lookup_key || item?.price?.metadata?.lovable_external_id || item?.price?.id || "";
}

/** Payload mínimo persistido para diagnóstico (no toda la carga de Stripe). */
function minimalPayload(obj: any) {
  const item = obj?.items?.data?.[0];
  return {
    id: obj?.id,
    customer: obj?.customer,
    status: obj?.status,
    current_period_end: item?.current_period_end ?? obj?.current_period_end ?? null,
    cancel_at_period_end: obj?.cancel_at_period_end ?? null,
    // Guarda solo nuestra marca, no comentarios libres de cancelación.
    ...(isAdminRevoke(obj) ? {
      cancellation_details: { comment: ADMIN_REVOKE_COMMENT },
      ended_at: obj.ended_at ?? null,
      canceled_at: obj.canceled_at ?? null,
    } : {}),
    ...(invoiceSubscriptionId(obj) ? { subscription: invoiceSubscriptionId(obj) } : {}),
    price: priceLookup(item),
    metadata: obj?.metadata ?? {},
  };
}

/**
 * Nombre del plan a partir del precio contratado, con los mismos rótulos que
 * ofrece el panel admin ("Pro Mensual" / "Pro Anual"): si el webhook escribiera
 * un nombre distinto, la administradora vería el plan mal clasificado.
 */
function planNombreDeLookup(lookup: string): string {
  return /annual|anual|year/i.test(lookup) ? "Pro Anual" : "Pro Mensual";
}

function hasSubscriptionAccess(status: string, periodEnd: string | null, now = Date.now()) {
  const end = periodEnd ? new Date(periodEnd).getTime() : null;
  return (
    (["active", "trialing", "past_due"].includes(status) && (end === null || end > now)) ||
    (status === "canceled" && end !== null && end > now)
  );
}

/** Conserva otra suscripción vigente o una extensión manual del mismo perfil. */
export async function applyAdminRevocation(
  sub: { id: string; ended_at?: number | null; canceled_at?: number | null; metadata?: { userId?: string } },
  env: StripeEnv,
  knownUserId?: string,
) {
  const supabase = getSupabase();
  const endedAt = sub.ended_at ?? sub.canceled_at;
  const now = Date.now();
  const proposedEnd = typeof endedAt === "number" && Number.isFinite(endedAt)
    ? Math.min(endedAt * 1000, now)
    : now;
  const { data: row, error: readError } = await supabase
    .from("subscriptions")
    .select("user_id,status,current_period_end")
    .eq("stripe_subscription_id", sub.id)
    .eq("environment", env)
    .maybeSingle();
  if (readError) throw readError;
  const recordedEnd = row?.status === "canceled" && row.current_period_end
    ? Date.parse(row.current_period_end)
    : NaN;
  const accessEnd = new Date(Number.isFinite(recordedEnd) ? Math.min(proposedEnd, recordedEnd) : proposedEnd).toISOString();
  const userId = row?.user_id ?? knownUserId ?? sub.metadata?.userId;

  // La fila y el espejo del perfil deben acordar: cualquiera puede conceder acceso.
  if (row) {
    const { error } = await supabase
      .from("subscriptions")
      .update({ status: "canceled", current_period_end: accessEnd, cancel_at_period_end: false, updated_at: new Date(now).toISOString() })
      .eq("stripe_subscription_id", sub.id)
      .eq("environment", env);
    if (error) throw error;
  }
  if (!userId) return;

  const { data: other, error: otherError } = await supabase
    .from("subscriptions")
    .select("status,current_period_end")
    .eq("user_id", userId)
    .eq("environment", env)
    .neq("stripe_subscription_id", sub.id);
  if (otherError) throw otherError;
  if (other?.some((candidate) => hasSubscriptionAccess(candidate.status, candidate.current_period_end, now))) return;

  const { data: profile, error: profileError } = await supabase.from("profiles").select("data").eq("id", userId).maybeSingle();
  if (profileError) throw profileError;
  const prev = (profile?.data ?? {}) as Record<string, unknown>;
  if (prev.accessStatus === "extendido" && typeof prev.accessEnd === "string" && Date.parse(prev.accessEnd) > now) return;
  const { error } = await supabase.from("profiles").update({
    data: { ...prev, plan: "basica", planNombre: "Básica (gratis)", accessStatus: prev.accessStatus === "pausado" ? "pausado" : "cancelado", accessEnd } as never,
  }).eq("id", userId);
  if (error) throw error;
}

async function syncProfileFromSubscription(
  userId: string,
  status: string,
  periodEndISO: string | null,
  priceLookupKey = "",
) {
  const now = Date.now();
  const periodEndMs = periodEndISO ? new Date(periodEndISO).getTime() : null;
  const inWindow = periodEndMs === null || periodEndMs > now;
  const subscribed = hasSubscriptionAccess(status, periodEndISO, now);

  const supabase = getSupabase();
  const { data: prof } = await supabase.from("profiles").select("data").eq("id", userId).maybeSingle();
  const prevData = ((prof?.data ?? {}) as Record<string, unknown>) || {};

  const nextData: Record<string, unknown> = {
    ...prevData,
    plan: subscribed ? "paga" : "basica",
    planNombre: subscribed
      ? planNombreDeLookup(priceLookupKey)
      : (prevData.planNombre ?? "Básica (gratis)"),
    accessStatus: subscribed ? "activo" : periodEndMs && !inWindow ? "expirado" : (prevData.accessStatus ?? "activo"),
    accessEnd: periodEndISO,
  };
  if (subscribed && prevData.plan !== "paga") {
    nextData.accessStart = new Date().toISOString();
  }
  const { error } = await supabase.from("profiles").update({ data: nextData as never }).eq("id", userId);
  if (error) throw error;
}

async function handleSubscriptionUpsert(sub: any, env: StripeEnv) {
  if (isAdminRevoke(sub)) {
    await applyAdminRevocation(sub, env);
    return;
  }
  let userId = sub.metadata?.userId as string | undefined;
  // Suscripciones antiguas pueden no llevar metadata. Recuperamos la relación
  // desde el Customer y, como último respaldo, desde su correo verificado.
  if (!userId && typeof sub.customer === "string") {
    const { createStripeClient } = await import("@/lib/stripe.server");
    const stripe = createStripeClient(env);
    const customer = await stripe.customers.retrieve(sub.customer);
    if (!("deleted" in customer && customer.deleted)) {
      userId = customer.metadata?.userId;
      if (!userId && customer.email) {
        const { data: profile, error } = await getSupabase()
          .from("profiles")
          .select("id")
          .ilike("email", customer.email)
          .maybeSingle();
        if (error) throw error;
        userId = profile?.id;
      }
      if (userId) {
        await stripe.customers.update(customer.id, { metadata: { ...customer.metadata, userId } });
        await stripe.subscriptions.update(sub.id, { metadata: { ...sub.metadata, userId } });
      }
    }
  }
  if (!userId) throw new Error("subscription could not be linked to a FlightPath account");
  const item = sub.items?.data?.[0];
  const periodEnd = item?.current_period_end ?? sub.current_period_end;
  const periodEndISO = periodEnd ? new Date(periodEnd * 1000).toISOString() : null;
  const periodStart = item?.current_period_start ?? sub.current_period_start;

  const { error: upsertError } = await getSupabase().from("subscriptions").upsert(
    {
      user_id: userId,
      stripe_subscription_id: sub.id,
      stripe_customer_id: sub.customer,
      product_id: item?.price?.product ?? "",
      price_id: priceLookup(item),
      status: sub.status,
      current_period_start: periodStart ? new Date(periodStart * 1000).toISOString() : null,
      current_period_end: periodEndISO,
      cancel_at_period_end: sub.cancel_at_period_end ?? false,
      environment: env,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "stripe_subscription_id" },
  );
  if (upsertError) throw upsertError;

  await syncProfileFromSubscription(userId, sub.status, periodEndISO, priceLookup(item));
}

async function handleSubscriptionDeleted(sub: any, env: StripeEnv) {
  const userId = sub.metadata?.userId;
  if (isAdminRevoke(sub)) {
    await applyAdminRevocation(sub, env);
    return;
  }
  await getSupabase()
    .from("subscriptions")
    .update({ status: "canceled", updated_at: new Date().toISOString() })
    .eq("stripe_subscription_id", sub.id)
    .eq("environment", env);
  if (userId) {
    const item = sub.items?.data?.[0];
    const periodEnd = item?.current_period_end ?? sub.current_period_end;
    const periodEndISO = periodEnd ? new Date(periodEnd * 1000).toISOString() : null;
    await syncProfileFromSubscription(userId, "canceled", periodEndISO, priceLookup(item));
  }
}

/**
 * Cobros de factura: alta cobrada, renovación mensual/anual y fallo de cobro.
 *
 * La factura sólo trae el id de la suscripción, así que releemos la
 * suscripción de Stripe para reutilizar exactamente la misma lógica de
 * sincronización que usan los eventos `customer.subscription.*`. Así una
 * renovación queda reflejada en `subscriptions` y en el perfil aunque el
 * evento de suscripción llegue después o se pierda.
 */
function invoiceSubscriptionId(invoice: any): string | undefined {
  for (const reference of [
    invoice?.subscription,
    invoice?.parent?.subscription_details?.subscription,
    invoice?.lines?.data?.[0]?.parent?.subscription_item_details?.subscription,
  ]) {
    const id = typeof reference === "string" ? reference : reference?.id;
    if (typeof id === "string" && id.startsWith("sub_")) return id;
  }
}

async function retrieveSubscription(subId: string, env: StripeEnv) {
  const { createStripeClient } = await import("@/lib/stripe.server");
  return await createStripeClient(env).subscriptions.retrieve(subId);
}

async function handleInvoiceEvent(invoice: any, env: StripeEnv) {
  const subId = invoiceSubscriptionId(invoice);
  if (!subId) return "ignored" as const;
  await handleSubscriptionUpsert(await retrieveSubscription(subId, env), env);
  return "processed" as const;
}

/** Procesa un evento Stripe (reutilizable por reprocesado manual desde admin). */
export async function processStripeEvent(event: { type: string; data: { object: any } }, env: StripeEnv) {
  switch (event.type) {
    case "customer.subscription.created":
    case "customer.subscription.updated": {
      const sub = event.data.object;
      if (typeof sub?.id !== "string" || !sub.id.startsWith("sub_")) return "ignored" as const;
      // Stripe puede entregar un snapshot anterior después de cancelar. Consulta
      // el estado actual en lugar de conceder acceso a partir de ese snapshot.
      await handleSubscriptionUpsert(await retrieveSubscription(sub.id, env), env);
      return "processed" as const;
    }
    case "customer.subscription.deleted":
      await handleSubscriptionDeleted(event.data.object, env);
      return "processed" as const;
    // Alta cobrada y renovaciones (mensual o anual). `invoice.payment_failed`
    // también se sincroniza: Stripe deja la suscripción en `past_due` y la app
    // debe mostrar ese estado en Facturación en vez de un "activo" falso.
    case "invoice.paid":
    case "invoice.payment_succeeded":
    case "invoice.payment_failed":
      return await handleInvoiceEvent(event.data.object, env);
    case "checkout.session.completed": {
      // Con métodos de pago diferidos el cobro aún puede no haberse liquidado.
      const session = event.data.object;
      if (session?.payment_status === "unpaid") return "ignored" as const;
      const userId: string | undefined = session?.metadata?.userId;
      const lookupKey: string = session?.metadata?.priceLookupKey ?? "";

      // Paquete de minutos de entrevista RTARI: se acredita y ya. NO toca el
      // plan ni la inscripción — comprar minutos no da acceso a nada más.
      const { paquetePorLookupKey } = await import("@/modules/rtari/config");
      const paquete = paquetePorLookupKey(lookupKey);
      if (paquete) {
        if (!userId) throw new Error("compra de minutos sin usuario en la metadata");
        const { error } = await getSupabase().rpc("rtari_acreditar_compra", {
          p_user: userId,
          p_segundos: paquete.minutos * 60,
          // Idempotencia: el mismo checkout no acredita dos veces.
          p_ref: String(session.id),
          p_detalle: { lookup_key: lookupKey, minutos: paquete.minutos },
        });
        if (error) throw error;
        return "processed" as const;
      }

      // La inscripción es un pago único: al liquidarse dejamos la marca en el
      // perfil para no volver a cobrarla ni tener que rastrear sesiones viejas.
      // Con la promoción "sin costo de inscripción" también se marca: lo dice
      // la metadata `enrollmentWaived` que escribió el checkout (no la hora
      // actual), así que un webhook tardío o reprocesado marca igual y quien
      // se suscribió sin inscripción no la paga si cancela y vuelve después.
      const inscripcion = enrollmentFlagFromCheckout(session ?? {});
      if (userId && inscripcion.mark) {
        const { data: perfil } = await getSupabase()
          .from("profiles")
          .select("data")
          .eq("id", userId)
          .maybeSingle();
        const prev = ((perfil?.data ?? {}) as Record<string, unknown>) || {};
        if (prev.inscripcionPagada !== true) {
          const { error } = await getSupabase()
            .from("profiles")
            .update({ data: { ...prev, inscripcionPagada: true } as never })
            .eq("id", userId);
          if (error) throw error;
          await logBillingEvent({
            event: "enrollment_marked_paid",
            environment: env,
            source: "webhook",
            userId,
            detail: {
              checkout_session: session?.id ?? null,
              enrollment_waived: inscripcion.waived,
            },
          }).catch(() => {});
        }
      }
      // Meta: la suscripción pagada se atribuye al anuncio (API de Conversiones).
      const { sendMetaSubscriptionEvents } = await import("@/lib/meta-capi.server");
      const meta = await sendMetaSubscriptionEvents(session, env);
      await logBillingEvent({
        event: `meta_capi_${meta.status}`,
        environment: env,
        source: "webhook",
        ok: meta.status === "sent",
        userId: userId ?? null,
        message: meta.reason ?? null,
        detail: { checkout_session: session?.id ?? null, ...(meta.detail ?? {}) },
      }).catch(() => {});

      if (typeof session?.subscription === "string") {
        const { createStripeClient } = await import("@/lib/stripe.server");
        const sub = await createStripeClient(env).subscriptions.retrieve(session.subscription);
        await handleSubscriptionUpsert(sub as unknown as Record<string, unknown>, env);
        return "processed" as const;
      }
      return "ignored" as const;
    }

    // Evidence Engine: cada disputa queda registrada con su expediente listo
    // para armarse desde el panel admin (Operaciones → Disputas y evidencias).
    case "charge.dispute.created":
    case "charge.dispute.updated":
    case "charge.dispute.closed": {
      const { upsertDisputeFromStripe } = await import("@/lib/evidence.server");
      await upsertDisputeFromStripe(
        { ...event.data.object, __eventType: event.type.split(".").at(-1) },
        env,
      );
      return "processed" as const;
    }
    default:
      return "ignored" as const;
  }
}

/** Los eventos viejos guardaron snapshots sin el motivo de cancelación. */
export async function replayStripeEvent(event: { type: string; data: { object: any } }, env: StripeEnv) {
  if (event.type === "customer.subscription.deleted") {
    const object = event.data.object;
    if (typeof object?.id !== "string" || !object.id.startsWith("sub_")) return "ignored" as const;
    const current = await retrieveSubscription(object.id, env);
    if (current.status !== "canceled") return "ignored" as const;
    await handleSubscriptionDeleted(current, env);
    return "processed" as const;
  }
  if (["invoice.paid", "invoice.payment_succeeded", "invoice.payment_failed"].includes(event.type)) {
    const invoice = event.data.object;
    // Los registros anteriores omitieron la referencia a la suscripción.
    if (!invoiceSubscriptionId(invoice) && typeof invoice?.id === "string" && invoice.id.startsWith("in_")) {
      const { createStripeClient } = await import("@/lib/stripe.server");
      return handleInvoiceEvent(await createStripeClient(env).invoices.retrieve(invoice.id), env);
    }
  }
  return processStripeEvent(event, env);
}

async function logEvent(
  event: any,
  env: StripeEnv,
  status: "processed" | "ignored" | "failed",
  errorMessage: string | null,
) {
  const obj = event?.data?.object ?? {};
  await getSupabase().from("stripe_events").upsert(
    {
      stripe_event_id: event?.id ?? `unknown_${Date.now()}`,
      type: event?.type ?? "unknown",
      environment: env,
      status,
      error_message: errorMessage,
      user_id: obj?.metadata?.userId ?? null,
      stripe_subscription_id: obj?.id?.startsWith?.("sub_") ? obj.id : null,
      stripe_customer_id: typeof obj?.customer === "string" ? obj.customer : null,
      payload: minimalPayload(obj) as never,
      processed_at: new Date().toISOString(),
    },
    { onConflict: "stripe_event_id" },
  );
}

export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawEnv = new URL(request.url).searchParams.get("env");
        if (rawEnv !== "sandbox" && rawEnv !== "live") {
          return Response.json({ received: true, ignored: "invalid env" });
        }
        const env: StripeEnv = rawEnv;
        let event: any = null;
        try {
          event = await verifyWebhook(request, env);
          await logBillingEvent({
            event: "webhook_received",
            environment: env,
            source: "webhook",
            userId: event?.data?.object?.metadata?.userId ?? null,
            detail: { stripe_event_id: event?.id, type: event?.type },
          });
          const outcome = await processStripeEvent(event, env);
          await logEvent(event, env, outcome, null);
          await logBillingEvent({
            event: "webhook_processed",
            environment: env,
            source: "webhook",
            userId: event?.data?.object?.metadata?.userId ?? null,
            detail: { stripe_event_id: event?.id, type: event?.type, outcome },
          });
          return Response.json({ received: true });
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          console.error("webhook error", msg);
          await logBillingEvent({
            event: "webhook_failed",
            environment: env,
            source: "webhook",
            ok: false,
            message: msg,
            detail: { stripe_event_id: event?.id ?? null, type: event?.type ?? null },
          });
          if (event) {
            try {
              await logEvent(event, env, "failed", msg);
            } catch (logErr) {
              console.error("failed to log stripe event", logErr);
            }
          }
          return new Response("Webhook error", { status: 400 });
        }
      },
    },
  },
});
