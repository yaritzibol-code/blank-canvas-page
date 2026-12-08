/**
 * Comentario de cancelación que deja el admin al revocar una suscripción en
 * Stripe. El webhook lo reconoce para cortar el acceso en ese momento (una
 * cancelación hecha por la alumna conserva el Pro hasta el fin del periodo).
 */
export const ADMIN_REVOKE_COMMENT = "flightpath:admin_revoke";

/** ¿Esta suscripción eliminada la revocó el admin? */
export function isAdminRevoke(sub: {
  cancellation_details?: { comment?: string | null } | null;
}): boolean {
  return sub?.cancellation_details?.comment === ADMIN_REVOKE_COMMENT;
}
