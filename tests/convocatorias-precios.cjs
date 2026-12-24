// node tests/convocatorias-precios.cjs — SSR de las seis rutas, sin llamadas de red.
const assert = require("node:assert/strict");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { file, loader } = require("./helpers/ts-loader.cjs");

const paginas = [
  ["convocatoria-boeing-737", "lp.boeing-737"],
  ["convocatoria-embraer-190-2027", "lp.embraer-190"],
  ["prueba-aon-pilotos", "lp.aon"],
];

let tarifas;
const load = loader({
  "@tanstack/react-router": { createFileRoute: () => (config) => config },
  "@/lib/stripe": { isPaymentsConfigured: () => true, getStripeEnvironment: () => "sandbox" },
  "@/lib/payments.functions": {
    getPublicPricing: async () => tarifas.mensual,
    getPublicAnnualPricing: async () => tarifas.anual,
    getPublicSetupPricing: async () => tarifas.alta,
  },
  "@/components/shared/PlaneField": { PlaneField: () => null },
  "@/components/landing/shared": { Nav: () => null, Footer: () => null },
});
const { preciosConvocatoria } = load(file("src/lib/seo/convocatorias-precios.ts"));
const { ConvocatoriaLanding } = load(
  file("src/components/convocatoria-lp/ConvocatoriaLanding.tsx"),
);
const precio = (amount, interval) => ({ amount, interval, currency: "MXN" });

async function revisar(ruta, canonica, cuotas, alta) {
  const { Route } = load(file("src/routes/" + ruta + ".tsx"));
  const datos = await Route.loader();
  const head = Route.head({ loaderData: datos });
  const html = renderToStaticMarkup(createElement(ConvocatoriaLanding, datos));
  const texto = html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ");
  assert.equal(
    head.links.find((l) => l.rel === "canonical").href,
    "https://flightpath.mx/" + canonica,
  );
  assert.ok(texto.includes(alta), ruta);
  assert.ok(texto.includes(datos.precios.faq), ruta + " FAQ");
  assert.doesNotMatch(html, /\$3,000 MXN/);
  if (ruta !== canonica) {
    assert.equal(head.meta.find((m) => m.name === "robots").content, "noindex, follow");
    assert.equal(head.scripts, undefined);
    return;
  }

  const graph = JSON.parse(head.scripts.find((s) => s.type === "application/ld+json").children)[
    "@graph"
  ];
  const obtener = (tipo) => graph.find((n) => n["@type"] === tipo);
  const product = obtener("Product");
  assert.equal(product["@id"], "https://flightpath.mx/#flightpath-pro");
  assert.deepEqual(
    product.offers.map((o) => o.price),
    cuotas,
  );
  for (const oferta of product.offers) {
    assert.equal(oferta.priceCurrency, "MXN");
    assert.ok(oferta.description.includes(alta));
    assert.ok(oferta.description.includes("$" + oferta.price.toLocaleString("es-MX") + " MXN"));
  }
  assert.ok(texto.includes(datos.precios.resumen));
  const faq = obtener("FAQPage").mainEntity;
  assert.ok(faq.some((q) => q.acceptedAnswer.text === datos.precios.faq));
  const { datePublished, dateModified } = obtener("Article");
  for (const [prop, fecha] of [
    ["published", datePublished],
    ["modified", dateModified],
  ]) {
    assert.match(fecha, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d-06:00$/);
    assert.equal(head.meta.find((m) => m.property === "article:" + prop + "_time").content, fecha);
  }
  assert.ok(Date.parse(datePublished) < Date.parse(dateModified));
  assert.ok(html.includes('dateTime="' + dateModified + '"'));
}

(async () => {
  // Misma instancia de los módulos. Cambiar la tarifa debe cambiar también el copy.
  const reloj = Date.now;
  try {
    Date.now = () => Date.parse("2026-12-23T12:00:00-06:00");
    for (const [datos, cuotas, alta] of [
      [{}, [500, 5000], "$2,000 MXN"],
      [
        { mensual: precio(650, "month"), anual: precio(6800, "year"), alta: precio(1450, null) },
        [650, 6800],
        "$1,450 MXN",
      ],
    ]) {
      tarifas = datos;
      for (const [canonica, anuncio] of paginas) {
        await revisar(canonica, canonica, cuotas, alta);
        await revisar(anuncio, canonica, cuotas, alta);
      }
    }
    Date.now = () => Date.parse("2026-12-12T12:00:00-06:00");
    tarifas = {};
    assert.equal(preciosConvocatoria().inscripcion, null);
    for (const [canonica, anuncio] of paginas) {
      await revisar(canonica, canonica, [500, 5000], "sin costo de inscripción");
      await revisar(anuncio, canonica, [500, 5000], "sin costo de inscripción");
    }
  } finally {
    Date.now = reloj;
  }
  console.log("OK · 6 rutas × 3 tarifas, HTML, metadatos y JSON-LD");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
