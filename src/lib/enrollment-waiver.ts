/**
 * Reglas puras de la inscripción de Pro, compartidas por el checkout
 * (`createCheckoutSession`) y el webhook de Stripe. Viven aparte, sin
 * dependencias de servidor, para poder probarlas con node (tests/*.cjs).
 *
 * El interruptor de la promoción está en `@/lib/pricing`
 * (`ENROLLMENT_FEE_WAIVED` / `isEnrollmentWaived`), junto con los importes de
 * la escalera de después ($2,000 / $1,000 / $500).
 */
import { ENROLLMENT_FLASH_MINUTES, type EnrollmentOffer } from "@/lib/pricing";

/** Ventana de la oferta relámpago en ms ($500 por 10 minutos). */
export const FLASH_WINDOW_MS = ENROLLMENT_FLASH_MINUTES * 60_000;

/**
 * Clave de metadata de la sesión de checkout que marca que la inscripción se
 * condonó por la promoción. La escribe el checkout; el webhook la lee.
 */
export const ENROLLMENT_WAIVED_METADATA_KEY = "enrollmentWaived";

/**
 * ¿Se agrega la línea de inscripción al checkout?
 *
 * Sólo en suscripciones Pro (mensual o anual), sólo si el alumno no la pagó
 * antes y nunca mientras la promoción está vigente.
 */
export function shouldChargeEnrollment(opts: {
  waived: boolean;
  alreadyPaid: boolean;
  isProRecurring: boolean;
}): boolean {
  return opts.isProRecurring && !opts.waived && !opts.alreadyPaid;
}

/** Metadata que el checkout agrega a la sesión cuando condona la inscripción. */
export function enrollmentWaiverMetadata(waived: boolean): Record<string, string> {
  return waived ? { [ENROLLMENT_WAIVED_METADATA_KEY]: "1" } : {};
}

export interface CheckoutSessionLike {
  payment_status?: string | null;
  metadata?: Record<string, string | undefined> | null;
}

/**
 * Qué hace el webhook con `profiles.data.inscripcionPagada` al completarse un
 * checkout de Pro (los paquetes de minutos RTARI se resuelven antes y no
 * llegan aquí).
 *
 * - `mark`: si se deja la marca. Cualquier checkout de Pro liquidado la deja,
 *   como siempre: o pagó la inscripción, o ya la tenía, o se le condonó.
 * - `waived`: la sesión se abrió con la promoción. Se decide por la metadata
 *   que escribió el checkout, NUNCA por la hora actual: un webhook que llega
 *   tarde (o se reprocesa desde el panel cuando la promoción ya terminó) marca
 *   igual a quien se suscribió sin inscripción, para no cobrársela si vuelve.
 */
export function enrollmentFlagFromCheckout(session: CheckoutSessionLike): {
  mark: boolean;
  waived: boolean;
} {
  const meta = session.metadata ?? {};
  const waived = meta[ENROLLMENT_WAIVED_METADATA_KEY] === "1";
  if (session.payment_status === "unpaid" || !meta.userId) return { mark: false, waived };
  return { mark: true, waived };
}

/**
 * Qué cupón automático lleva la línea de inscripción de un checkout.
 *
 * - `null`: ninguno — no hay línea de inscripción (ya pagada o condonada por
 *   la promoción) o el alumno escribió su propio código, que ocupa el único
 *   descuento que admite la sesión (los cupones nunca se acumulan).
 * - `"flash"` ($500) gana sobre `"popup"` ($1,000), que gana sobre `"none"`
 *   ($2,000, el precio de después de la promoción). Cada oferta sólo cuenta si
 *   el servidor la validó viva (`flashLive` / `popupLive`), nunca porque la
 *   pida el navegador.
 */
export function pickEnrollmentOffer(o: {
  hasEnrollmentLine: boolean;
  promoCode: boolean;
  flashRequested: boolean;
  flashLive: boolean;
  popupRequested: boolean;
  popupLive: boolean;
}): EnrollmentOffer | null {
  if (!o.hasEnrollmentLine || o.promoCode) return null;
  if (o.flashRequested && o.flashLive) return "flash";
  if (o.popupRequested && o.popupLive) return "popup";
  return "none";
}

/** ¿Sigue viva la ventana de la relámpago guardada en el perfil? */
export function flashWindowLive(
  row: { expiresAt?: number; done?: boolean } | undefined,
  now: number,
): boolean {
  return !!row?.expiresAt && !row.done && row.expiresAt > now;
}
