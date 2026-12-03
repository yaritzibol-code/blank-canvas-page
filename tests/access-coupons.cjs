/**
 * Cupones de acceso (14FLYFREE: 14 días de Pro sin tarjeta, una vez por cuenta) y
 * la regla compartida de acceso de pago (los accesos de prueba vencen).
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
        export * from "@/lib/access";
        export * from "@/lib/coupons";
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
  const NOW = Date.parse("2026-12-01T12:00:00Z");
  const DAY = 86_400_000;

  /* ───────── Regla de acceso de pago ───────── */
  assert.equal(m.hasPaidAccess(null), false);
  assert.equal(m.hasPaidAccess({ plan: "basica" }), false);
  assert.equal(m.hasPaidAccess({ plan: "paga" }), true, "sin estado cuenta como activo");
  assert.equal(m.hasPaidAccess({ plan: "paga", accessStatus: "vencido" }), false);
  assert.equal(m.hasPaidAccess({ plan: "paga", accessStatus: "cancelado" }), false);
  // Prueba vigente / vencida (justo en el límite ya no cuenta).
  const end = new Date(NOW + DAY).toISOString();
  assert.equal(
    m.hasPaidAccess({ plan: "paga", accessStatus: "prueba", accessEnd: end }, NOW),
    true,
  );
  assert.equal(
    m.hasPaidAccess({ plan: "paga", accessStatus: "prueba", accessEnd: end }, NOW + DAY),
    false,
  );
  assert.equal(
    m.hasPaidAccess({ plan: "paga", accessStatus: "prueba", accessEnd: null }, NOW),
    true,
  );
  // Stripe ("activo") y admin ("extendido") conservan su comportamiento.
  const past = new Date(NOW - DAY).toISOString();
  assert.equal(
    m.hasPaidAccess({ plan: "paga", accessStatus: "activo", accessEnd: past }, NOW),
    true,
  );
  assert.equal(
    m.hasPaidAccess({ plan: "paga", accessStatus: "extendido", accessEnd: past }, NOW),
    true,
  );

  // Prueba vencida: lo que deben preguntar las pantallas que muestran el plan.
  assert.equal(
    m.isExpiredTrial({ plan: "paga", accessStatus: "prueba", accessEnd: past }, NOW),
    true,
  );
  assert.equal(
    m.isExpiredTrial({ plan: "paga", accessStatus: "prueba", accessEnd: end }, NOW),
    false,
    "prueba vigente",
  );
  assert.equal(
    m.isExpiredTrial({ plan: "paga", accessStatus: "prueba", accessEnd: null }, NOW),
    false,
    "prueba sin fecha de fin sigue vigente",
  );
  assert.equal(
    m.isExpiredTrial({ plan: "paga", accessStatus: "activo", accessEnd: past }, NOW),
    false,
    "Stripe no es prueba",
  );
  assert.equal(m.isExpiredTrial({ plan: "basica" }, NOW), false);
  assert.equal(m.isExpiredTrial(null, NOW), false);

  /* ───────── Cupones ───────── */
  assert.equal(m.accessCouponFor(" 14flyfree ").code, "14FLYFREE");
  assert.equal(m.accessCouponFor("14FLYFREE").days, 14);
  assert.equal(m.accessCouponFor("YARIS"), null, "el código anterior ya no se acepta");
  assert.equal(m.accessCouponFor("14FLYFREE2"), null);
  assert.equal(m.accessCouponFor(""), null);

  const nuevo = { plan: "basica", accessStatus: "activo" };
  const opts = { hasActiveSubscription: false, now: NOW };
  assert.equal(m.couponRejection("14flyfree", nuevo, opts), null, "cuenta nueva puede canjear");
  assert.equal(m.couponRejection("OTRO", nuevo, opts), "desconocido");
  assert.equal(
    m.couponRejection("14FLYFREE", nuevo, { ...opts, hasActiveSubscription: true }),
    "ya_es_pro",
  );
  assert.equal(
    m.couponRejection("14FLYFREE", { plan: "paga", accessStatus: "activo" }, opts),
    "ya_es_pro",
  );
  assert.equal(
    m.couponRejection("14FLYFREE", { ...nuevo, inscripcionPagada: true }, opts),
    "ya_pago",
    "quien ya pagó Pro antes no usa la prueba",
  );

  // Canje: Pro de prueba por 14 días y la marca de uso.
  const canjeado = m.applyAccessCoupon(
    { ...nuevo, nombre: "Ana" },
    m.accessCouponFor("14FLYFREE"),
    NOW,
  );
  assert.equal(canjeado.plan, "paga");
  assert.equal(canjeado.accessStatus, "prueba");
  assert.equal(canjeado.planNombre, "Acceso de prueba");
  assert.equal(canjeado.nombre, "Ana", "conserva el resto del perfil");
  assert.equal(Date.parse(canjeado.accessEnd) - Date.parse(canjeado.accessStart), 14 * DAY);
  assert.ok(canjeado.cupones["14FLYFREE"], "deja la marca de uso");
  assert.equal(m.hasPaidAccess(canjeado, NOW + 13 * DAY), true, "día 14: sigue en Pro");
  assert.equal(m.hasPaidAccess(canjeado, NOW + 14 * DAY), false, "al cumplir 14 días vence");

  // Una vez por cuenta: ni durante la prueba ni después de que venza.
  assert.equal(m.couponRejection("14FLYFREE", canjeado, opts), "ya_usado");
  assert.equal(
    m.couponRejection("14FLYFREE", canjeado, { ...opts, now: NOW + 30 * DAY }),
    "ya_usado",
  );

  // Si la marca `cupones` desaparece del perfil (el dueño puede reescribir
  // `profiles.data`), la prueba vencida —campos que sólo cambia el servidor—
  // sigue cerrando el paso.
  const { cupones: _borrados, ...sinMarca } = canjeado;
  assert.equal(
    m.couponRejection("14FLYFREE", sinMarca, { ...opts, now: NOW + 30 * DAY }),
    "ya_probo",
  );
  assert.equal(
    m.couponRejection("14FLYFREE", sinMarca, opts),
    "ya_es_pro",
    "durante la prueba sigue siendo Pro",
  );
  assert.match(m.COUPON_REJECTION_MESSAGE.ya_probo, /prueba/);
  // Una cuenta que volvió a Básica por Stripe (accessStatus "expirado") sí puede.
  assert.equal(
    m.couponRejection("14FLYFREE", { plan: "basica", accessStatus: "expirado" }, opts),
    null,
  );

  // Quien canjeó el código anterior (YARIS) no repite la promoción.
  assert.equal(
    m.couponRejection("14FLYFREE", { ...nuevo, cupones: { YARIS: { dias: 14 } } }, opts),
    "ya_usado",
  );

  /* ───────── Nadie reimplementa la regla sin el vencimiento ───────── */
  // Las funciones con IA (Yaris, Ponme a Prueba) copiaban la lista de estados
  // y daban Pro a pruebas vencidas. Toda decisión de plan pasa por hasPaidAccess.
  const fs = require("node:fs");
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) return walk(full);
      return /\.(ts|tsx)$/.test(e.name) ? [full] : [];
    });
  const copiaDeLaRegla =
    /\[\s*["']activo["']\s*,\s*["']extendido["']\s*,\s*["']prueba["']\s*\]\s*\.includes/;
  const infractores = walk(path.join(root, "src"))
    .filter((f) => !f.endsWith(path.join("lib", "access.ts")))
    .filter((f) => copiaDeLaRegla.test(fs.readFileSync(f, "utf8")))
    .map((f) => path.relative(root, f));
  assert.deepEqual(infractores, [], "usa hasPaidAccess en vez de copiar la lista de estados");

  console.log("access-coupons: regla de acceso y cupón 14FLYFREE verificados");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
