import { createFileRoute } from "@tanstack/react-router";
import { ConvocatoriaLanding, type Precios } from "@/components/convocatoria-lp/ConvocatoriaLanding";
import type { AdContent } from "@/lib/seo/convocatorias-ads";
import type { LpContent } from "@/lib/seo/convocatorias-lp";

/**
 * /lp/embraer-190 — landing corta para anuncios (Meta Ads). No se indexa: el canonical
 * apunta a la versión para buscadores. Contenido en
 * `@/lib/seo/convocatorias-ads`, cargado con import dinámico.
 */
const BASE = "https://flightpath.mx";

export const Route = createFileRoute("/lp/embraer-190")({
  loader: async () => {
    const [{ AD_EMBRAER190 }, { LP_EMBRAER190, cargarPrecios }] = await Promise.all([
      import("@/lib/seo/convocatorias-ads"),
      import("@/lib/seo/convocatorias-lp"),
    ]);
    const precios = await cargarPrecios();
    return { ad: AD_EMBRAER190(precios), c: LP_EMBRAER190(precios), precios };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [{ title: "FlightPath" }] };
    const { ad: c } = loaderData;
    const image = `${BASE}/og/${c.canonical}.jpg`;
    return {
      meta: [
        { title: c.title },
        { name: "description", content: c.description },
        { name: "robots", content: "noindex, follow" },
        { property: "og:title", content: c.title },
        { property: "og:description", content: c.description },
        { property: "og:url", content: `${BASE}/${c.slug}` },
        { property: "og:image", content: image },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:image", content: image },
      ],
      links: [{ rel: "canonical", href: `${BASE}/${c.canonical}` }],
    };
  },
  component: Embraer190AdPage,
});

function Embraer190AdPage() {
  const { ad, c, precios } = Route.useLoaderData() as { ad: AdContent; c: LpContent; precios: Precios };
  return <ConvocatoriaLanding c={c} precios={precios} ad={ad} />;
}
