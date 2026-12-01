/**
 * Fuente única de verdad de precios de FlightPath.
 *
 * El importe que realmente se cobra vive en Stripe: `createCheckoutSession`
 * resuelve el precio por `lookup_key`, nunca por un número escrito en el
 * código. Este módulo existe para que TODA la UI (landing, FAQ, planes,
 * configuración del panel admin) muestre el mismo valor y para dar un
 * respaldo cuando Stripe no está disponible o la página se prerrenderiza.
 *
 * Regla: ningún componente debe escribir un precio a mano. Si necesitas
 * mostrar uno, impórtalo de aquí o léelo con `getPublicPricing()`.
 */

/** Lookup key del precio mensual de Pro en Stripe (el único comprable hoy). */
export const PRO_MONTHLY_LOOKUP_KEY = "flightpath_pro_monthly";

export interface PlanPrice {
  /** Importe en la unidad mayor de la moneda (pesos, no centavos). */
  amount: number;
  currency: string;
  /** "month" | "year" para precios recurrentes; null si es pago único. */
  interval: "month" | "year" | null;
}

/**
 * Respaldo del precio mensual de Pro.
 *
 * Debe coincidir con el `lookup_key` de arriba en Stripe. Se usa cuando la
 * consulta a Stripe no está disponible (SSR de la landing, entorno sin
 * credenciales, fallo de red). `getPublicPricing()` siempre gana sobre esto.
 */
export const PRO_MONTHLY_FALLBACK: PlanPrice = {
  amount: 500,
  currency: "MXN",
  interval: "month",
};

/** Formatea un precio para mostrarlo: `$500 MXN`. */
export function formatPrice(price: PlanPrice): string {
  return `$${price.amount.toLocaleString("es-MX")} ${price.currency.toUpperCase()}`;
}

/** Formatea con periodicidad: `$500 MXN/mes`. */
export function formatPriceWithInterval(price: PlanPrice): string {
  const suffix = price.interval === "month" ? "/mes" : price.interval === "year" ? "/año" : "";
  return `${formatPrice(price)}${suffix}`;
}

/** Lookup key del pago único de inscripción en Stripe. */
export const PRO_SETUP_LOOKUP_KEY = "flightpath_pro_setup";

/** Lookup key de la suscripción anual de Pro. */
export const PRO_ANNUAL_LOOKUP_KEY = "flightpath_pro_annual";

/**
 * Respaldo de la inscripción: pago único que se cobra junto con la primera
 * mensualidad (o con la anualidad). Debe coincidir con el `lookup_key` de
 * arriba en Stripe. Hoy está en promoción por la convocatoria.
 */
export const PRO_SETUP_FALLBACK: PlanPrice = {
  amount: 3000,
  currency: "MXN",
  interval: null,
};

/**
 * Precio de lista de la inscripción (sin promoción). Solo se usa para mostrar
 * el ahorro: el cobro real siempre sale del `lookup_key` de Stripe.
 */
export const PRO_SETUP_LIST_PRICE = 5000;

/** Respaldo de la anualidad de Pro: doce meses por el precio de diez. */
export const PRO_ANNUAL_FALLBACK: PlanPrice = {
  amount: 5000,
  currency: "MXN",
  interval: "year",
};

/** Meses que se ahorran al pagar el año completo en vez de mes a mes. */
export function mesesAhorrados(monthly: PlanPrice, annual: PlanPrice): number {
  if (!monthly.amount) return 0;
  return Math.max(0, Math.round((monthly.amount * 12 - annual.amount) / monthly.amount));
}

/** Todo lo que se desbloquea con Pro (mismo listado que la card de precios). */
export const BENEFICIOS_PRO = [
  "Banco completo: CIAAC, ATP, Jeppesen y Handbook",
  "Cuestionarios y simuladores ilimitados",
  "Yaris con IA: te explica y te acompaña",
  "Análisis de desempeño por materia con Pathy",
  "Biblioteca y manuales completos",
  "Recordatorios de estudio por WhatsApp",
  "Módulos nuevos conforme se liberan",
];

/* ──────────────── Promoción: sin costo de inscripción ──────────────── */

/**
 * Interruptor de la promoción "FlightPath sin costo de inscripción" (Black
 * Friday · Cyber Monday · nueva convocatoria de Aeroméxico).
 *
 * Con `true`, el checkout de Pro (mensual y anual) NO agrega la línea de
 * inscripción: el alumno sólo paga su suscripción. Lo aplica el servidor en
 * `createCheckoutSession`, así que el navegador no puede activarlo ni
 * desactivarlo. Mientras está activo también se ocultan las ofertas que sólo
 * descontaban la inscripción (relámpago de $1,500 y popup del 20%) y toda la
 * UI muestra "Sin costo de inscripción" con el precio regular tachado.
 *
 * Quien se suscribe durante la promoción queda marcado con
 * `inscripcionPagada: true` (el webhook lo decide con la metadata
 * `enrollmentWaived` de la sesión), así que tampoco se le cobra la inscripción
 * si cancela y vuelve después de que termine.
 *
 * Para terminar la promoción pon `false`: la inscripción vuelve a cobrarse y a
 * mostrarse exactamente como antes. No hay que tocar nada en Stripe.
 */
export const ENROLLMENT_FEE_WAIVED: boolean = true;

/**
 * Fin automático opcional de la promoción, en ISO 8601 con zona horaria
 * (p. ej. `"2026-12-08T23:59:59-06:00"` = fin del 8 de diciembre en CDMX).
 * `null` = sin fecha: dura hasta que `ENROLLMENT_FEE_WAIVED` pase a `false`.
 * Una fecha que no se pueda leer apaga la promoción (se cobra la inscripción),
 * para que un error de dedo nunca regale la inscripción sin querer.
 */
export const ENROLLMENT_WAIVER_UNTIL: string | null = null;

/** Regla pura de la promoción (separada para poder probar la fecha de fin). */
export function enrollmentWaiverActive(
  waived: boolean,
  until: string | null,
  now: number = Date.now(),
): boolean {
  if (!waived) return false;
  if (until === null) return true;
  const end = Date.parse(until);
  if (Number.isNaN(end)) return false;
  return now < end;
}

/** ¿Está vigente ahora la promoción sin costo de inscripción? */
export function isEnrollmentWaived(now: number = Date.now()): boolean {
  return enrollmentWaiverActive(ENROLLMENT_FEE_WAIVED, ENROLLMENT_WAIVER_UNTIL, now);
}

/**
 * Textos de la promoción. Todas las pantallas (banner, modal, precios, FAQ)
 * leen de aquí para decir exactamente lo mismo. La afirmación es la del dueño:
 * no agregues cifras ni porcentajes que no estén aquí.
 */
export const ENROLLMENT_PROMO = {
  eyebrow: "Oferta especial",
  motivos: ["Black Friday", "Cyber Monday", "Nueva convocatoria Aeroméxico"],
  /** Titular del banner. */
  title: "FlightPath sin costo de inscripción",
  /** Etiqueta corta junto a los precios. */
  badge: "Sin costo de inscripción",
  cta: "Ver detalles",
  details: {
    eyebrow: "Black Friday · Cyber Monday · Nueva convocatoria Aeroméxico",
    title: "¡Gracias, generación Aeroméxico!",
    body: [
      "Queremos agradecerles y festejar: la mayoría de nuestros alumnos fueron seleccionados para entrar a Aeroméxico.",
      "Como celebración, y aprovechando Black Friday, Cyber Monday y la nueva convocatoria de Aeroméxico, estamos dando FlightPath sin costo de inscripción: solo pagas tu mensualidad.",
    ],
    cta: "Quiero entrar",
    /** Aviso de no afiliación (COMPLIANCE.md §1): toda mención de la marca lo lleva. */
    aviso: "FlightPath es una plataforma independiente y no está afiliada a Aeroméxico.",
  },
} as const;

/**
 * Texto completo del cobro de Pro: inscripción + mensualidad. Con la promoción
 * vigente dice que no hay inscripción y deja sólo la mensualidad.
 */
export function formatProTotal(
  setup: PlanPrice,
  monthly: PlanPrice,
  waived: boolean = isEnrollmentWaived(),
): string {
  if (waived) return `${formatPriceWithInterval(monthly)}, sin costo de inscripción`;
  return `${formatPrice(setup)} de inscripción + ${formatPriceWithInterval(monthly)}`;
}

/**
 * Pregunta frecuente sobre la inscripción (precios y landing). Sin la
 * promoción devuelve exactamente el texto de siempre.
 */
export function enrollmentFaq(
  setup: PlanPrice = PRO_SETUP_FALLBACK,
  waived: boolean = isEnrollmentWaived(),
): { q: string; a: string } {
  if (!waived) {
    return {
      q: "¿Por qué hay un pago de inscripción?",
      a: "La inscripción es un pago único que cubre la activación de tu cuenta y el acceso al material del curso. Después eliges cómo continuar: mensualidad o anualidad.",
    };
  }
  return {
    q: "¿Hay que pagar inscripción?",
    a: `Por ahora no. Por Black Friday, Cyber Monday y la nueva convocatoria de Aeroméxico, FlightPath está sin costo de inscripción (regularmente ${formatPrice(setup)}): solo pagas tu mensualidad o tu anualidad.`,
  };
}

/**
 * Inscripción que de verdad se cobra hoy: la de Stripe o $0 con la promoción.
 * Úsalo para totales (p. ej. el valor que se reporta a Meta al abrir el pago).
 */
export function setupChargeAmount(setup: PlanPrice, waived: boolean = isEnrollmentWaived()): number {
  return waived ? 0 : setup.amount;
}

/* ───────────────────────── Catálogo de planes ───────────────────────── */

export type PlanId = "basica" | "pro_mensual" | "pro_anual" | "prueba";

export interface PlanDef {
  id: PlanId;
  /** Nombre canónico: se guarda en `user.planNombre` y se muestra en la app. */
  nombre: string;
  /** Nivel de acceso: "basica" es gratuita, "paga" desbloquea todo. */
  tier: "basica" | "paga";
  /** Días de acceso desde hoy al asignarlo; null = sin vencimiento. */
  dias: number | null;
  descripcion: string;
}

/**
 * Los planes que la administradora puede asignar a mano desde el panel.
 *
 * Es la fuente única: el selector del panel, el resumen del estudiante y el
 * historial de accesos leen de aquí para que un cambio de nombre no deje
 * cuentas con etiquetas huérfanas.
 */
export const PLANES: PlanDef[] = [
  {
    id: "basica",
    nombre: "Básica (gratis)",
    tier: "basica",
    dias: null,
    descripcion: "Gratuita y sin vencimiento. Acceso limitado a cuestionarios y biblioteca.",
  },
  {
    id: "pro_mensual",
    nombre: "Pro Mensual",
    tier: "paga",
    dias: 30,
    descripcion: "Acceso completo por 30 días desde hoy.",
  },
  {
    id: "pro_anual",
    nombre: "Pro Anual",
    tier: "paga",
    dias: 365,
    descripcion: "Acceso completo por 365 días desde hoy.",
  },
  {
    id: "prueba",
    nombre: "Acceso de prueba",
    tier: "paga",
    dias: 14,
    descripcion: "Acceso completo por 14 días para evaluar la plataforma.",
  },
];

export const planById = (id: PlanId): PlanDef => PLANES.find((p) => p.id === id) ?? PLANES[0];

/**
 * Deduce el plan actual de una cuenta a partir de lo guardado.
 *
 * Tolera los nombres antiguos ("Plan Anual — $10,000 MXN", "Suscripción
 * básica") de cuentas creadas antes de este catálogo.
 */
export function planIdDe(u: { plan: string; planNombre: string; accessEnd: string | null }): PlanId {
  const exact = PLANES.find((p) => p.nombre === u.planNombre);
  if (exact) return exact.id;
  if (u.plan === "basica") return "basica";
  if (/prueba/i.test(u.planNombre)) return "prueba";
  if (/mensual/i.test(u.planNombre)) return "pro_mensual";
  return "pro_anual";
}
