/**
 * Promoción "sin costo de inscripción" y la escalera de después
 * ($2,000 / popup $1,000 / relámpago $500 por 10 min). Todo con `now` simulado:
 * no toca Stripe ni Supabase.
 */
const assert = require("node:assert/strict");
const path = require("node:path");
const { createRequire } = require("node:module");
const root = path.resolve(__dirname, "..");
const esbuild = process.env.FP_TEST_ESBUILD
  ? require(process.env.FP_TEST_ESBUILD)
  : createRequire(require.resolve("vite/package.json"))("esbuild");

(async () => {
  const bundled = await esbuild.build({
    stdin: {
      contents: `
        export * from "@/lib/pricing";
        export * from "@/lib/enrollment-waiver";
        export { countdownParts } from "@/lib/use-enrollment-waiver";
      `,
      resolveDir: root,
      loader: "ts",
    },
    tsconfig: path.join(root, "tsconfig.json"),
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    external: ["react"],
  });
  const mod = { exports: {} };
  new Function("module", "exports", "require", bundled.outputFiles[0].text)(
    mod,
    mod.exports,
    createRequire(path.join(root, "package.json")),
  );
  const m = mod.exports;

  /* ───────── Fin de la promoción, en UTC ───────── */
  // 12 de diciembre de 2026, 23:59:59 en CDMX (UTC−6, sin horario de verano).
  assert.equal(m.ENROLLMENT_WAIVER_UNTIL, "2026-12-13T05:59:59Z");
  const END = Date.parse("2026-12-12T23:59:59-06:00");
  assert.equal(END, Date.parse("2026-12-13T05:59:59.000Z"));
  assert.equal(m.enrollmentWaiverEndMs(), END);
  assert.equal(m.ENROLLMENT_FEE_WAIVED, true);

  const hoy = Date.parse("2026-12-01T18:00:00Z");
  const antes = END - 1;
  const despues = END + 1;
  const mediaNocheCdmx = Date.parse("2026-12-13T06:00:00Z"); // 13 dic 00:00 CDMX

  // Antes o justo en el fin: vigente. Un milisegundo después: terminó.
  assert.equal(m.isEnrollmentWaived(hoy), true);
  assert.equal(m.isEnrollmentWaived(antes), true);
  assert.equal(m.isEnrollmentWaived(END), true);
  assert.equal(m.isEnrollmentWaived(despues), false);
  assert.equal(m.isEnrollmentWaived(mediaNocheCdmx), false);
  // 23:59 del 12 en CDMX todavía es promoción aunque en UTC ya sea día 13.
  assert.equal(m.isEnrollmentWaived(Date.parse("2026-12-13T05:59:00Z")), true);

  // Regla pura: interruptor, sin fecha y fecha ilegible.
  assert.equal(m.enrollmentWaiverActive(false, null, hoy), false);
  assert.equal(m.enrollmentWaiverActive(false, "2099-01-01T00:00:00Z", hoy), false);
  assert.equal(m.enrollmentWaiverActive(true, null, Date.parse("2099-01-01T00:00:00Z")), true);
  assert.equal(m.enrollmentWaiverActive(true, "no-es-fecha", hoy), false);
  assert.equal(m.enrollmentWaiverActive(true, "2026-12-13T05:59:59Z", END), true);
  assert.equal(m.enrollmentWaiverActive(true, "2026-12-13T05:59:59Z", END + 1), false);

  /* ───────── Línea de inscripción en el checkout ───────── */
  const lineaDeInscripcion = (now, alreadyPaid = false, isProRecurring = true) =>
    m.shouldChargeEnrollment({ waived: m.isEnrollmentWaived(now), alreadyPaid, isProRecurring });

  // Durante la promoción: nunca hay línea de inscripción.
  assert.equal(lineaDeInscripcion(hoy), false);
  assert.equal(lineaDeInscripcion(END), false);
  // Después: sí, salvo que ya la haya pagado (o la tenga cubierta) o no sea Pro.
  assert.equal(lineaDeInscripcion(despues), true);
  assert.equal(lineaDeInscripcion(despues, true), false);
  assert.equal(lineaDeInscripcion(despues, false, false), false);
  assert.equal(
    m.shouldChargeEnrollment({ waived: true, alreadyPaid: false, isProRecurring: true }),
    false,
  );
  assert.equal(
    m.shouldChargeEnrollment({ waived: false, alreadyPaid: false, isProRecurring: true }),
    true,
  );

  // Metadata que el checkout escribe cuando condona la inscripción.
  assert.deepEqual(m.enrollmentWaiverMetadata(true), { enrollmentWaived: "1" });
  assert.deepEqual(m.enrollmentWaiverMetadata(false), {});

  /* ───────── Popups y relámpago ───────── */
  assert.equal(m.enrollmentOffersEnabled(hoy), false);
  assert.equal(m.enrollmentOffersEnabled(END), false);
  assert.equal(m.enrollmentOffersEnabled(despues), true);

  /* ───────── Objetivos de la inscripción ───────── */
  for (const offer of ["none", "popup", "flash"]) {
    assert.equal(m.enrollmentTarget({ now: hoy, offer }), 0, `promo ${offer}`);
    assert.equal(m.enrollmentTarget({ now: END, offer }), 0, `fin ${offer}`);
  }
  assert.equal(m.ENROLLMENT_FEE_AFTER_PROMO, 2000);
  assert.equal(m.ENROLLMENT_FEE_POPUP, 1000);
  assert.equal(m.ENROLLMENT_FEE_FLASH, 1000);
  assert.equal(m.PRO_SETUP_LIST_PRICE, 5000);
  assert.equal(m.enrollmentTarget({ now: despues }), 2000);
  assert.equal(m.enrollmentTarget({ now: despues, offer: "none" }), 2000);
  assert.equal(m.enrollmentTarget({ now: despues, offer: "popup" }), 1000);
  assert.equal(m.enrollmentTarget({ now: despues, offer: "flash" }), 1000);

  // Pago abandonado: 3 horas, validada contra la ventana guardada.
  assert.equal(m.ENROLLMENT_FLASH_MINUTES, 180);
  assert.equal(m.FLASH_WINDOW_MS, 3 * 60 * 60_000);
  const abre = despues + 5_000;
  const ventana = { startedAt: abre, expiresAt: abre + m.FLASH_WINDOW_MS };
  assert.equal(m.flashWindowLive(ventana, abre + m.FLASH_WINDOW_MS - 1), true);
  assert.equal(m.flashWindowLive(ventana, abre + m.FLASH_WINDOW_MS), false);
  assert.equal(m.flashWindowLive({ ...ventana, done: true }, abre + 1), false);
  assert.equal(m.flashWindowLive(undefined, abre), false);

  /* ───────── Cupón: amount_off = precio de Stripe − objetivo ───────── */
  const unit3000 = 300_000; // centavos
  assert.equal(
    m.enrollmentCouponAmountOff(unit3000, m.enrollmentTarget({ now: despues })),
    100_000,
  );
  assert.equal(
    m.enrollmentCouponAmountOff(unit3000, m.enrollmentTarget({ now: despues, offer: "popup" })),
    200_000,
  );
  assert.equal(
    m.enrollmentCouponAmountOff(unit3000, m.enrollmentTarget({ now: despues, offer: "flash" })),
    200_000,
  );
  // Precio de Stripe igual o menor que el objetivo: sin cupón.
  assert.equal(m.enrollmentCouponAmountOff(200_000, 2000), null);
  assert.equal(m.enrollmentCouponAmountOff(150_000, 2000), null);
  assert.equal(m.enrollmentCouponAmountOff(100_000, 1000), null);
  assert.equal(m.enrollmentCouponAmountOff(50_000, 500), null);
  assert.equal(m.enrollmentCouponAmountOff(80_000, 1000), null);

  // Lo que se muestra: $0 en la promoción y el menor entre Stripe y el objetivo después.
  const setup3000 = { amount: 3000, currency: "MXN", interval: null };
  assert.equal(m.displaySetup(setup3000, { now: hoy }).amount, 0);
  assert.equal(m.displaySetup(setup3000, { now: despues }).amount, 2000);
  assert.equal(m.displaySetup(setup3000, { now: despues, offer: "popup" }).amount, 1000);
  assert.equal(m.displaySetup({ ...setup3000, amount: 1800 }, { now: despues }).amount, 1800);

  /* ───────── Qué cupón lleva la sesión (nunca se acumulan) ───────── */
  const base = {
    hasEnrollmentLine: true,
    promoCode: false,
    flashRequested: false,
    flashLive: false,
    popupRequested: false,
    popupLive: false,
  };
  assert.equal(m.pickEnrollmentOffer(base), "none");
  assert.equal(m.pickEnrollmentOffer({ ...base, popupRequested: true, popupLive: true }), "popup");
  assert.equal(m.pickEnrollmentOffer({ ...base, popupRequested: true, popupLive: false }), "none");
  assert.equal(m.pickEnrollmentOffer({ ...base, flashRequested: true, flashLive: false }), "none");
  // La relámpago gana sobre el popup.
  assert.equal(
    m.pickEnrollmentOffer({
      ...base,
      flashRequested: true,
      flashLive: true,
      popupRequested: true,
      popupLive: true,
    }),
    "flash",
  );
  // Sin línea de inscripción (promoción o ya pagada) o con código propio: sin cupón automático.
  assert.equal(
    m.pickEnrollmentOffer({
      ...base,
      hasEnrollmentLine: false,
      flashRequested: true,
      flashLive: true,
    }),
    null,
  );
  assert.equal(
    m.pickEnrollmentOffer({ ...base, promoCode: true, flashRequested: true, flashLive: true }),
    null,
  );

  /* ───────── Webhook: marca de inscripción desde la metadata ───────── */
  const sesion = (meta, payment_status = "paid") => ({ payment_status, metadata: meta });
  // Suscrito durante la promoción: se marca, aunque el webhook llegue después del fin
  // (la regla no mira la hora, sólo la metadata que escribió el checkout).
  assert.deepEqual(m.enrollmentFlagFromCheckout(sesion({ userId: "u1", enrollmentWaived: "1" })), {
    mark: true,
    waived: true,
  });
  // Checkout normal de Pro (pagó o ya tenía la inscripción): se marca como siempre.
  assert.deepEqual(m.enrollmentFlagFromCheckout(sesion({ userId: "u1" })), {
    mark: true,
    waived: false,
  });
  assert.deepEqual(
    m.enrollmentFlagFromCheckout(
      sesion({ userId: "u1", enrollmentWaived: "1" }, "no_payment_required"),
    ),
    { mark: true, waived: true },
  );
  // Sin liquidar o sin usuario: no se marca.
  assert.equal(
    m.enrollmentFlagFromCheckout(sesion({ userId: "u1", enrollmentWaived: "1" }, "unpaid")).mark,
    false,
  );
  assert.equal(m.enrollmentFlagFromCheckout(sesion({ enrollmentWaived: "1" })).mark, false);
  assert.equal(m.enrollmentFlagFromCheckout({}).mark, false);
  // Sólo "1" cuenta como condonada.
  assert.equal(
    m.enrollmentFlagFromCheckout(sesion({ userId: "u1", enrollmentWaived: "true" })).waived,
    false,
  );

  /* ───────── Textos ───────── */
  const mensual = { amount: 500, currency: "MXN", interval: "month" };
  assert.equal(m.formatProTotal(setup3000, mensual, hoy), "$500 MXN/mes, sin costo de inscripción");
  assert.equal(
    m.formatProTotal(setup3000, mensual, despues),
    "$2,000 MXN de inscripción + $500 MXN/mes",
  );
  assert.equal(
    m.proMensualConInscripcion(mensual, setup3000, hoy),
    "$500 MXN/mes, sin costo de inscripción (antes $3,000 MXN)",
  );
  assert.equal(
    m.proMensualConInscripcion(mensual, setup3000, despues),
    "$500 MXN/mes + $2,000 MXN de inscripción única",
  );
  assert.equal(m.enrollmentFaq(setup3000, false).q, "¿Por qué hay un pago de inscripción?");
  assert.match(m.enrollmentFaq(setup3000, true).a, /la inscripción a FlightPath cuesta \$0/);
  assert.equal(m.ENROLLMENT_PROMO.details.title, "FlightPath Pro sin costo de inscripción");

  /* ───────── Cuenta regresiva ───────── */
  assert.deepEqual(m.countdownParts(END - hoy), {
    ms: END - hoy,
    dias: 11,
    horas: 11,
    minutos: 59,
    segundos: 59,
  });
  assert.deepEqual(m.countdownParts(-5), { ms: 0, dias: 0, horas: 0, minutos: 0, segundos: 0 });

  console.log("enrollment-waiver: ok");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
