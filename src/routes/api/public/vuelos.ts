/**
 * Vuelos en vivo para el globo del Director. La llave de Flightradar24 y la
 * cache viven en `@/lib/vuelos.server`.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/vuelos")({
  server: {
    handlers: {
      GET: async () => {
        const { obtenerVuelos } = await import("@/lib/vuelos.server");
        const datos = await obtenerVuelos();
        return new Response(JSON.stringify(datos), {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": `public, max-age=${Math.min(datos.ttl, 300)}`,
          },
        });
      },
    },
  },
});
