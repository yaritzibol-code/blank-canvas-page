/**
 * Cupones de acceso: códigos que activan Pro por unos días sin pasar por
 * Stripe ni pedir tarjeta (p. ej. 14FLYFREE → 14 días gratis).
 *
 * Reglas puras, sin dependencias de servidor, para probarlas con node. El
 * canje real lo hace `redeemAccessCoupon` (servidor), que valida todo de
 * nuevo contra el perfil guardado: el navegador nunca decide.
 *
 * Los demás códigos (descuentos) siguen siendo códigos de promoción de
 * Stripe y se aplican en el checkout como siempre.
 */
import { planById } from "@/lib/pricing";
import { hasPaidAccess } from "@/lib/access";
import { isFreeTrial } from "@/lib/free-trial";

export interface AccessCoupon {
  /** Código en mayúsculas, como lo escribe el alumno. */
  code: string;
  /** Días de Pro que concede desde el momento del canje. */
  days: number;
  /**
   * Códigos anteriores de la misma promoción: ya no se aceptan, pero quien
   * canjeó uno de ellos no puede volver a usar la promoción con el nuevo.
   */
  previousCodes?: readonly string[];
}

/** Cupones de acceso vigentes. Para retirar uno, bórralo de aquí. */
export const ACCESS_COUPONS: readonly AccessCoupon[] = [
  { code: "14FLYFREE", days: 14, previousCodes: ["YARIS"] },
];

export function normalizeCoupon(code: string): string {
  return code.trim().toUpperCase();
}

export function accessCouponFor(code: string): AccessCoupon | null {
  const c = normalizeCoupon(code);
  return ACCESS_COUPONS.find((x) => x.code === c) ?? null;
}

export type CouponRejection = "desconocido" | "ya_usado" | "ya_es_pro" | "ya_pago" | "ya_probo";

export const COUPON_REJECTION_MESSAGE: Record<CouponRejection, string> = {
  desconocido: "Ese cupón no existe.",
  ya_usado: "Ya usaste este cupón en tu cuenta.",
  ya_es_pro: "Ya tienes FlightPath Pro activo, no necesitas el cupón.",
  ya_pago: "Este cupón es para quienes todavía no han probado FlightPath Pro.",
  ya_probo: "Ya usaste tu prueba gratis de FlightPath Pro en esta cuenta.",
};

interface CouponProfile {
  plan?: unknown;
  planNombre?: unknown;
  accessStatus?: unknown;
  accessEnd?: unknown;
  inscripcionPagada?: unknown;
  cupones?: unknown;
}

/**
 * ¿Puede esta cuenta canjear el cupón? Una vez por cuenta y sólo para quien
 * no tiene Pro ni lo ha pagado antes (una suscripción o inscripción previa).
 *
 * Además de la marca `cupones`, una prueba ya vencida (`accessStatus:
 * "prueba"`) también cierra el paso: la marca vive en `profiles.data` y el
 * propio perfil la puede reescribir, mientras que `plan`/`accessStatus`/
 * `accessEnd` sólo los cambia el servidor (trigger de `profiles`). Así, borrar
 * `cupones` del perfil no regala otros 14 días.
 */
export function couponRejection(
  code: string,
  profile: CouponProfile,
  opts: { hasActiveSubscription: boolean; now?: number },
): CouponRejection | null {
  const coupon = accessCouponFor(code);
  if (!coupon) return "desconocido";
  const usados = (profile.cupones ?? {}) as Record<string, unknown>;
  if ([coupon.code, ...(coupon.previousCodes ?? [])].some((c) => usados[c])) return "ya_usado";
  const pruebaCorta = isFreeTrial(profile);
  if (opts.hasActiveSubscription || (hasPaidAccess(profile, opts.now) && !pruebaCorta))
    return "ya_es_pro";
  if (profile.inscripcionPagada === true) return "ya_pago";
  if (profile.accessStatus === "prueba" && !pruebaCorta) return "ya_probo";
  return null;
}

/** Perfil resultante tras canjear: Pro de prueba por `days` días. */
export function applyAccessCoupon<T extends Record<string, unknown>>(
  profile: T,
  coupon: AccessCoupon,
  now: number = Date.now(),
): T & Record<string, unknown> {
  const start = new Date(now).toISOString();
  const end = new Date(now + coupon.days * 86_400_000).toISOString();
  const usados = (profile.cupones ?? {}) as Record<string, unknown>;
  return {
    ...profile,
    plan: "paga",
    planNombre: planById("prueba").nombre,
    accessStatus: "prueba",
    accessStart: start,
    accessEnd: end,
    cupones: { ...usados, [coupon.code]: { canjeadoEn: start, dias: coupon.days } },
  };
}
