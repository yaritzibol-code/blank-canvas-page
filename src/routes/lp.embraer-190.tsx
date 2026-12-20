import { createFileRoute } from "@tanstack/react-router";
import { ConvocatoriaAdLanding } from "@/components/convocatoria-lp/ConvocatoriaAdLanding";
import type { Precios } from "@/components/convocatoria-lp/ConvocatoriaLanding";
import type { AdContent } from "@/lib/seo/convocatorias-ads";

/**
 * /lp/embraer-190 — landing corta para anuncios (Meta Ads). No se indexa: el canonical
 * apunta a la versión para buscadores. Contenido en
 * `@/lib/seo/convocatorias-ads`, cargado con import dinámico.
 */
const BASE = "https://flightpath.mx";

export const Route = createFileRoute("/lp/embraer-190")({
  loader: async () => {
    const [{ AD_EMBRAER190, AD_RISK }, { LP_PRECIOS }] = await Promise.all([
      import("@/lib/seo/convocatorias-ads"),
      import("@/lib/seo/convocatorias-lp"),
    ]);
    return { c: AD_EMBRAER190, risk: AD_RISK, precios: LP_PRECIOS };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [{ title: "FlightPath" }] };
    const { c } = loaderData;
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
  const { c, risk, precios } = Route.useLoaderData() as { c: AdContent; risk: string[]; precios: Precios };
  return <ConvocatoriaAdLanding c={c} precios={precios} risk={risk} />;
}
