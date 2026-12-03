/**
 * ¿La cuenta tiene acceso de pago vigente según su perfil?
 *
 * Única regla compartida por el navegador (`isPaid`) y el servidor
 * (`loadRouteProfile` y las funciones con IA o materiales Pro), para que no
 * diverjan. La suscripción activa de Stripe y el rol de administración se
 * suman aparte en cada lugar, como antes.
 *
 * Los accesos de prueba (`accessStatus: "prueba"`, p. ej. el cupón 14FLYFREE de
 * 14 días) vencen en `accessEnd`: pasada esa fecha ya no cuentan como Pro.
 * Los estados "activo" (Stripe) y "extendido" (admin) conservan su
 * comportamiento: su vencimiento lo resuelven el webhook y la administración.
 */
export const PAID_ACCESS_STATUSES = ["activo", "extendido", "prueba"] as const;

export interface AccessFields {
  plan?: unknown;
  accessStatus?: unknown;
  accessEnd?: unknown;
}

export function hasPaidAccess(
  u: AccessFields | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!u || u.plan !== "paga") return false;
  const status = String(u.accessStatus ?? "activo");
  if (!(PAID_ACCESS_STATUSES as readonly string[]).includes(status)) return false;
  if (status === "prueba" && typeof u.accessEnd === "string") {
    const end = Date.parse(u.accessEnd);
    if (Number.isFinite(end) && end <= now) return false;
  }
  return true;
}

/**
 * ¿Es un acceso de prueba que ya venció? El perfil conserva `plan: "paga"`,
 * `accessStatus: "prueba"` y el nombre "Acceso de prueba" después de
 * `accessEnd`, así que las pantallas que muestran el plan deben preguntar esto
 * (o `hasPaidAccess`) en vez de leer esos campos tal cual.
 */
export function isExpiredTrial(
  u: AccessFields | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!u || u.plan !== "paga" || u.accessStatus !== "prueba") return false;
  return !hasPaidAccess(u, now);
}
