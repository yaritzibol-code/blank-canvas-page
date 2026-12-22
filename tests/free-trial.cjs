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
        export * from "@/lib/free-trial";
        export { agruparPorUsuario, combinarEnVivo, SENAL_ACTIVA_MS } from "@/lib/presence";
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
    logLevel: "silent",
    plugins: [
      {
        name: "stub-cloud",
        setup(build) {
          build.onResolve({ filter: /store\/cloud$/ }, () => ({
            path: "cloud",
            namespace: "stub",
          }));
          build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
            contents: "export const supa = () => null;",
            loader: "ts",
          }));
        },
      },
    ],
  });
  const mod = { exports: {} };
  new Function("module", "exports", "require", bundled.outputFiles[0].text)(
    mod,
    mod.exports,
    createRequire(path.join(root, "package.json")),
  );
  const m = mod.exports;
  const now = Date.parse("2026-12-22T18:00:00Z");
  const HORA = 3_600_000;
  const no = { isAdmin: false, hasActiveSubscription: false, alreadyGranted: false, now };
  const gratis = { plan: "basica", planNombre: "Básica (gratis)", accessStatus: "activo" };

  assert.equal(m.canStartFreeTrial(gratis, no), true);
  assert.equal(m.canStartFreeTrial({}, no), true);
  assert.equal(m.canStartFreeTrial(gratis, { ...no, isAdmin: true }), false);
  assert.equal(m.canStartFreeTrial(gratis, { ...no, hasActiveSubscription: true }), false);
  assert.equal(m.canStartFreeTrial(gratis, { ...no, alreadyGranted: true }), false);
  assert.equal(m.canStartFreeTrial({ ...gratis, accessStatus: "cancelado" }, no), false);
  assert.equal(m.canStartFreeTrial({ ...gratis, deactivatedAt: "2026-01-01" }, no), false);
  assert.equal(m.canStartFreeTrial({ plan: "paga", accessStatus: "extendido" }, no), false);
  const catorce = {
    plan: "paga",
    planNombre: "Acceso de prueba",
    accessStatus: "prueba",
    accessEnd: "2026-10-01T00:00:00Z",
  };
  assert.equal(m.canStartFreeTrial(catorce, no), true);
  assert.equal(m.canStartFreeTrial({ ...catorce, accessEnd: "2027-01-01T00:00:00Z" }, no), false);

  const activa = m.applyFreeTrial({ ...gratis, nombre: "Ana" }, now);
  assert.equal(activa.nombre, "Ana");
  assert.equal(Date.parse(activa.accessEnd) - now, 72 * HORA);
  assert.equal(m.hasPaidAccess(activa, now + 72 * HORA - 1), true);
  assert.equal(m.hasPaidAccess(activa, now + 72 * HORA), false);
  assert.equal(m.canStartFreeTrial(activa, { ...no, now: now + 100 * HORA }), false);
  assert.equal(m.trialMsLeft(activa, now + 50 * HORA), 22 * HORA);
  assert.equal(m.trialMsLeft(activa, now + 73 * HORA), null);
  assert.equal(m.trialMsLeft(gratis, now), null);

  const cupon = { hasActiveSubscription: false, now };
  assert.equal(m.couponRejection("14FLYFREE", activa, cupon), null);
  assert.equal(m.couponRejection("14FLYFREE", catorce, cupon), "ya_probo");

  const iso = (ms) => new Date(ms).toISOString();
  const pestana = (userId, activo, extra = {}) => ({
    tabId: userId + Math.random(),
    userId,
    nombre: userId,
    email: "",
    role: "student",
    plan: "basica",
    ruta: "/",
    pantalla: "x",
    desde: iso(now - HORA),
    ultimaInteraccion: iso(now),
    activo,
    ...extra,
  });
  const canal = m.agruparPorUsuario(
    [
      pestana("a", true),
      pestana("a", false),
      pestana("b", false),
      pestana("reloj", true, { ultimaInteraccion: iso(now - 9 * HORA) }),
      pestana("admin", true, { role: "admin" }),
    ],
    now,
  );
  const senal = (userId, haceMs) => ({
    userId,
    nombre: userId,
    email: "",
    role: "student",
    plan: "basica",
    ruta: "/",
    pantalla: "x",
    desde: iso(now),
    haceMs,
  });
  const lista = m.combinarEnVivo(
    canal,
    [senal("a", 1000), senal("b", 1000), senal("c", 5000), senal("d", m.SENAL_ACTIVA_MS + 1)],
    now,
  );
  const activos = lista.filter((p) => !p.inactivo && p.role !== "admin").map((p) => p.userId);
  assert.deepEqual(activos.sort(), ["a", "c", "reloj"]);
  assert.equal(lista.filter((p) => p.userId === "a").length, 1);
  assert.equal(
    lista.some((p) => p.userId === "d"),
    false,
  );
  console.log("free-trial: OK");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
