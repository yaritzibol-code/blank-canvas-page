import { redirect, type ParsedLocation } from "@tanstack/react-router";
import { adminRedirectHashTarget, type AdminRedirectFrom } from "./admin-redirects";

/**
 * `beforeLoad` de una ruta vieja: redirige a la canónica conservando los
 * parámetros de ruta, la búsqueda completa y el hash (o, si esa sección se
 * mudó a otra pantalla, a su nueva ruta y ancla).
 */
export function redirectOldAdminRoute(from: AdminRedirectFrom) {
  return ({ location, params }: { location: ParsedLocation; params: Record<string, string> }) => {
    const dest = adminRedirectHashTarget(from, location.hash);
    throw redirect({
      to: dest.to as "/admin",
      params: params as never,
      search: location.search as never,
      hash: dest.hash,
      replace: true,
    });
  };
}
