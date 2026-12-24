import {
  getPublicAnnualPricing,
  getPublicPricing,
  getPublicSetupPricing,
} from "@/lib/payments.functions";
import {
  displaySetup,
  formatPrice,
  PRO_ANNUAL_FALLBACK,
  PRO_MONTHLY_FALLBACK,
  PRO_SETUP_FALLBACK,
  PRO_SETUP_LIST_PRICE,
  type PlanPrice,
} from "@/lib/pricing";
import { getStripeEnvironment, isPaymentsConfigured } from "@/lib/stripe";

export type Precios = ReturnType<typeof preciosConvocatoria>;

// El precio de cada Offer corresponde al ciclo recurrente. La inscripción
// solo se cobra una vez y se informa por separado, también en las FAQ.
export function preciosConvocatoria(
  monthly: PlanPrice = PRO_MONTHLY_FALLBACK,
  annual: PlanPrice = PRO_ANNUAL_FALLBACK,
  setup: PlanPrice = PRO_SETUP_FALLBACK,
  now = Date.now(),
) {
  const alta = displaySetup(setup, { now });
  const mes = formatPrice(monthly);
  const anio = formatPrice(annual);
  const inscripcion = alta.amount > 0 ? formatPrice(alta) : null;
  const detalle = inscripcion
    ? `más inscripción única de ${inscripcion} con el primer pago`
    : "sin costo de inscripción";
  const lista =
    inscripcion && alta.amount < PRO_SETUP_LIST_PRICE
      ? ` (precio regular $${PRO_SETUP_LIST_PRICE.toLocaleString("es-MX")})`
      : "";
  const resumen = `${mes} al mes o ${anio} al año, ${detalle}`;
  return {
    mensual: monthly.amount,
    anual: annual.amount,
    inscripcion,
    resumen,
    comparativa: `${mes}/mes${inscripcion ? " + inscripción" : " sin inscripción"}`,
    faq: `FlightPath Pro cuesta ${resumen}${lista}.`,
    ofertaMensual: `${mes} al mes, ${detalle}.`,
    ofertaAnual: `${anio} al año, ${detalle}.`,
  };
}

// Las tres consultas públicas de /precios se hacen en paralelo. La navegación
// no debe quedarse esperando a Stripe si el proveedor tarda en responder.
export async function cargarPrecios() {
  if (!isPaymentsConfigured()) return preciosConvocatoria();
  const data = { environment: getStripeEnvironment() };
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const prices = await Promise.race([
      Promise.all([
        getPublicPricing({ data }),
        getPublicAnnualPricing({ data }),
        getPublicSetupPricing({ data }),
      ]),
      new Promise<null>((resolve) => {
        timeout = setTimeout(() => resolve(null), 1500);
      }),
    ]);
    if (prices) {
      const [monthly, annual, setup] = prices;
      return preciosConvocatoria(monthly ?? undefined, annual ?? undefined, setup ?? undefined);
    }
  } catch {
    // Como en /precios, aplicar también al respaldo la promoción pública vigente.
  } finally {
    clearTimeout(timeout);
  }
  return preciosConvocatoria();
}
