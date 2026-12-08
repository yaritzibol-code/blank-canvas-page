import { redirect, type ParsedLocation } from "@tanstack/react-router";
import { adminRedirectTarget, type AdminRedirectFrom } from "./admin-redirects";

/**
 * `beforeLoad` de una ruta vieja: redirige a la canónica conservando los
 * parámetros de ruta, la búsqueda completa y el hash.
 */
export function redirectOldAdminRoute(from: AdminRedirectFrom) {
  return ({ location, params }: { location: ParsedLocation; params: Record<string, string> }) => {
    throw redirect({
      to: adminRedirectTarget(from) as "/admin",
      params: params as never,
      search: location.search as never,
      hash: location.hash || undefined,
      replace: true,
    });
  };
}
