import type { LpContent } from "@/lib/seo/convocatorias-lp";

/**
 * Head (meta + canonical + JSON-LD) de las landings de convocatoria y AON.
 * Solo tipos y armado: la data llega del loader (import dinámico), así que
 * este archivo no arrastra copy al chunk de entrada.
 */
const BASE = "https://flightpath.mx";
const ORG = { "@type": "Organization", "@id": `${BASE}/#organization`, name: "FlightPath", url: BASE };
const strip = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

export function lpHead(
  c: LpContent,
  precios: { MENSUAL: string; ANUAL: string; INSCRIPCION: string },
) {
  const sd = c.seo;
  const canonical = `${BASE}/${sd.slug}`;
  // Imagen propia por página (1200×630) en public/og/.
  const image = `${BASE}/og/${sd.slug}.jpg`;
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
      { name: "description", content: sd.desc },
      { name: "keywords", content: sd.keywords },
      { property: "og:title", content: sd.og },
      { property: "og:description", content: sd.desc },
      { property: "og:image", content: image },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: sd.og },
      { property: "og:url", content: canonical },
      { property: "og:type", content: "article" },
      { property: "og:site_name", content: "FlightPath" },
      { property: "og:locale", content: "es_MX" },
      { property: "article:published_time", content: sd.updated },
      { property: "article:modified_time", content: sd.updated },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: sd.og },
      { name: "twitter:description", content: sd.desc },
      { name: "twitter:image", content: image },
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
              "@id": `${canonical}#article`,
              headline: sd.og,
              description: sd.quick,
              image,
              about: { "@type": "Thing", name: sd.crumb },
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
              // Un solo producto en todo el sitio (mismo @id en las tres landings).
              "@type": "Product",
              "@id": `${BASE}/#flightpath-pro`,
              name: "FlightPath Pro",
              description:
                "Suscripción de FlightPath con acceso completo: bancos de práctica del Boeing 737 y del Embraer 190 2027, simulador de la prueba AON, inglés aeronáutico, banco CIAAC y tutora con IA.",
              image: `${BASE}/og-image.png`,
              brand: { "@type": "Brand", name: "FlightPath" },
              url: `${BASE}/precios`,
              offers: [
                {
                  "@type": "Offer",
                  name: "Pro mensual",
                  price: num(precios.MENSUAL),
                  priceCurrency: "MXN",
                  description: `$${precios.MENSUAL} MXN al mes, más inscripción única de $${precios.INSCRIPCION} MXN con el primer pago.`,
                  availability: "https://schema.org/InStock",
                  url: `${BASE}/precios`,
                },
                {
                  "@type": "Offer",
                  name: "Pro anual",
                  price: num(precios.ANUAL),
                  priceCurrency: "MXN",
                  description: `$${precios.ANUAL} MXN al año, más inscripción única de $${precios.INSCRIPCION} MXN con el primer pago.`,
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
