import type { LpContent } from "@/lib/seo/convocatorias-lp";

/**
 * Head (meta + canonical + JSON-LD) de las landings de convocatoria y AON.
 * Solo tipos y armado: la data llega del loader (import dinámico), así que
 * este archivo no arrastra copy al chunk de entrada.
 */
const BASE = "https://flightpath.mx";
const ORG = { "@type": "Organization", name: "FlightPath", url: BASE };
/** Primera oración de la respuesta rápida: la meta description (≈160 caracteres). */
const firstSentence = (t: string) => {
  const m = t.match(/^.+?[.!?](?=\s|$)/);
  const s = m ? m[0] : t;
  return s.length > 165 ? `${s.slice(0, 160).replace(/\s+\S*$/, "")}…` : s;
};
const strip = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

export function lpHead(c: LpContent, precios: { MENSUAL: string; ANUAL: string }) {
  const sd = c.seo;
  const canonical = `${BASE}/${sd.slug}`;
  const faqs = c.faq.flatMap(([, qs]) => qs);
  const list =
    c.extra.kind === "ejercicios"
      ? {
          "@type": "ItemList",
          name: "Ejercicios del simulador AON de FlightPath",
          itemListElement: c.extra.items.map(([, name, skill], i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: `${name} — ${skill}`,
          })),
        }
      : c.extra.kind === "temario"
        ? {
            "@type": "ItemList",
            name: "Temario publicado por ASPA para el teórico E190 2027",
            itemListElement: c.extra.items.map(([code, name], i) => ({
              "@type": "ListItem",
              position: i + 1,
              name: `FAA-H-${code} ${name}`,
            })),
          }
        : {
            "@type": "ItemList",
            name: "Etapas publicadas de la convocatoria Boeing 737",
            itemListElement: c.extra.items.map(([d, t], i) => ({
              "@type": "ListItem",
              position: i + 1,
              name: `${t} (${d})`,
            })),
          };
  const num = (s: string) => s.replace(/,/g, "");
  return {
    meta: [
      { title: sd.title },
      { name: "description", content: firstSentence(sd.quick) },
      { name: "keywords", content: sd.keywords },
      { property: "og:title", content: sd.og },
      { property: "og:description", content: sd.quick },
      { property: "og:url", content: canonical },
      { property: "og:type", content: "article" },
      { property: "og:site_name", content: "FlightPath" },
      { property: "og:locale", content: "es_MX" },
      { property: "article:modified_time", content: sd.updated },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: sd.og },
      { name: "twitter:description", content: sd.quick },
    ],
    links: [{ rel: "canonical", href: canonical }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "FAQPage",
              mainEntity: faqs.map(([q, a]) => ({
                "@type": "Question",
                name: q,
                acceptedAnswer: { "@type": "Answer", text: strip(a) },
              })),
            },
            {
              "@type": "Article",
              headline: sd.og,
              description: sd.quick,
              inLanguage: "es-MX",
              datePublished: sd.updated,
              dateModified: sd.updated,
              author: ORG,
              publisher: ORG,
              mainEntityOfPage: canonical,
              citation: sd.sources.map(([name, url]) => ({ "@type": "CreativeWork", name, url })),
            },
            list,
            {
              "@type": "Product",
              name: "FlightPath Pro",
              description: strip(c.subHtml),
              brand: ORG,
              url: canonical,
              offers: [
                {
                  "@type": "Offer",
                  name: "Pro mensual",
                  price: num(precios.MENSUAL),
                  priceCurrency: "MXN",
                  availability: "https://schema.org/InStock",
                  url: `${BASE}/precios`,
                },
                {
                  "@type": "Offer",
                  name: "Pro anual",
                  price: num(precios.ANUAL),
                  priceCurrency: "MXN",
                  availability: "https://schema.org/InStock",
                  url: `${BASE}/precios`,
                },
              ],
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Inicio", item: `${BASE}/` },
                { "@type": "ListItem", position: 2, name: sd.crumb, item: canonical },
              ],
            },
          ],
        }),
      },
    ],
  };
}
