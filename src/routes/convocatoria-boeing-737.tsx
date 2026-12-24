import { createFileRoute } from "@tanstack/react-router";
import { ConvocatoriaLanding } from "@/components/convocatoria-lp/ConvocatoriaLanding";
import { lpHead } from "@/components/convocatoria-lp/lp-head";
import type { LpContent } from "@/lib/seo/convocatorias-lp";

/**
 * /convocatoria-boeing-737 — landing de conversión (Meta Ads) y página AEO/GEO.
 * Contenido en `@/lib/seo/convocatorias-lp`, cargado con import dinámico en
 * el loader para no inflar el chunk de entrada (SEO.md, regla 7).
 */
export const Route = createFileRoute("/convocatoria-boeing-737")({
  loader: async () => {
    const { LP_BOEING737, cargarPrecios } = await import("@/lib/seo/convocatorias-lp");
    const precios = await cargarPrecios();
    return { c: LP_BOEING737(precios), precios };
  },
  head: ({ loaderData }) =>
    loaderData ? lpHead(loaderData.c, loaderData.precios) : { meta: [{ title: "FlightPath" }] },
  component: Boeing737Page,
});

function Boeing737Page() {
  const { c, precios } = Route.useLoaderData() as {
    c: LpContent;
    precios: Parameters<typeof ConvocatoriaLanding>[0]["precios"];
  };
  return <ConvocatoriaLanding c={c} precios={precios} />;
}
