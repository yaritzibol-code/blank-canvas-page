import { createFileRoute } from "@tanstack/react-router";
import { ConvocatoriaLanding } from "@/components/convocatoria-lp/ConvocatoriaLanding";
import { lpHead } from "@/components/convocatoria-lp/lp-head";
import type { LpContent } from "@/lib/seo/convocatorias-lp";

/**
 * /convocatoria-embraer-190-2027 — landing de conversión (Meta Ads) y página AEO/GEO.
 * Contenido en `@/lib/seo/convocatorias-lp`, cargado con import dinámico en
 * el loader para no inflar el chunk de entrada (SEO.md, regla 7).
 */
export const Route = createFileRoute("/convocatoria-embraer-190-2027")({
  loader: async () => {
    const { LP_EMBRAER190, cargarPrecios } = await import("@/lib/seo/convocatorias-lp");
    const precios = await cargarPrecios();
    return { c: LP_EMBRAER190(precios), precios };
  },
  head: ({ loaderData }) =>
    loaderData ? lpHead(loaderData.c, loaderData.precios) : { meta: [{ title: "FlightPath" }] },
  component: Embraer190Page,
});

function Embraer190Page() {
  const { c, precios } = Route.useLoaderData() as {
    c: LpContent;
    precios: Parameters<typeof ConvocatoriaLanding>[0]["precios"];
  };
  return <ConvocatoriaLanding c={c} precios={precios} />;
}
