// Panel admin (fase 3): cada URL vieja redirige a su URL canónica, conservando
// parámetros de ruta, búsqueda y hash; los enlaces internos ya usan las nuevas.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

function load(file) {
  const js = ts.transpileModule(read(file), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = { exports: {} };
  new Function("module", "exports", "require", js)(mod, mod.exports, require);
  return mod.exports;
}

const {
  ADMIN_REDIRECTS,
  adminRedirectTarget,
  adminRedirectHashTarget,
  canonicalAdminUrl,
  movedHashUrl,
} = load("src/components/admin/admin-redirects.ts");

/* ───────── 1. El mapa es el de la auditoría (§8) ───────── */
const EXPECTED = {
  "/admin/accesos": "/admin/estudiantes/vencimientos",
  "/admin/usuarios-activos": "/admin/estudiantes/en-vivo",
  "/admin/perfil": "/admin/estudiantes/perfil",
  "/admin/soporte": "/admin/comunicacion",
  "/admin/notificaciones": "/admin/comunicacion/avisos",
  "/admin/whatsapp": "/admin/comunicacion/whatsapp",
  "/admin/operaciones": "/admin/ingresos",
  "/admin/operaciones/dia/$day": "/admin/ingresos/dia/$day",
  "/admin/operaciones/stripe": "/admin/ingresos/stripe",
  "/admin/operaciones/disputas": "/admin/ingresos/disputas",
  "/admin/operaciones/yaris": "/admin/yaris/prompt",
  "/admin/yaris-chats": "/admin/yaris",
  "/admin/activity-ratio": "/admin/analitica/comportamiento",
  "/admin/auditoria": "/admin/analitica/respuestas",
  "/admin/banco": "/admin/contenido/banco",
  "/admin/contenido": "/admin/contenido/clases",
  "/admin/gamificacion": "/admin/ajustes/flightpoints",
  "/admin/configuracion": "/admin/ajustes",
};
assert.deepEqual(
  Object.fromEntries(ADMIN_REDIRECTS.map((r) => [r.from, r.to])),
  EXPECTED,
  "admin-redirects.ts cubre exactamente las rutas viejas del §8",
);
for (const [from, to] of Object.entries(EXPECTED)) assert.equal(adminRedirectTarget(from), to);
assert.throws(() => adminRedirectTarget("/admin/no-existe"));

/* ───────── 2. Cada ruta vieja es un stub que redirige; cada destino existe ───────── */
const routeFiles = [];
(function walk(dir) {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) walk(rel);
    else if (/\.tsx?$/.test(e.name)) routeFiles.push(rel);
  }
})("src/routes/admin");

const rawIds = new Map(); // id tal cual ("/admin/ingresos/" = índice) → archivo
for (const f of routeFiles) {
  const m = /createFileRoute\("([^"]+)"\)/.exec(read(f));
  if (m) rawIds.set(m[1], f);
}
// La pantalla de una URL: su índice ("/x/") si existe; si no, la ruta "/x".
const routeIds = {
  get: (id) => rawIds.get(`${id}/`) ?? rawIds.get(id),
  has: (id) => rawIds.has(`${id}/`) || rawIds.has(id),
};

for (const [from, to] of Object.entries(EXPECTED)) {
  const stub = routeIds.get(from);
  assert.ok(stub, `existe la ruta vieja ${from}`);
  const src = read(stub);
  assert.ok(
    src.includes(`beforeLoad: redirectOldAdminRoute("${from}")`),
    `${stub} redirige con redirectOldAdminRoute("${from}")`,
  );
  assert.ok(!/component\s*:/.test(src), `${stub} ya no pinta una pantalla`);
  const target = routeIds.get(to);
  assert.ok(target, `existe la ruta nueva ${to}`);
  assert.ok(
    !read(target).includes("redirectOldAdminRoute"),
    `${to} es una pantalla, no otra redirección`,
  );
}

// El helper de redirección conserva params, búsqueda completa y hash.
const helper = read("src/components/admin/admin-redirect-route.ts");
for (const needle of [
  "params: params",
  "search: location.search",
  "adminRedirectHashTarget(from, location.hash)",
  "hash: dest.hash",
  "throw redirect(",
]) {
  assert.ok(helper.includes(needle), `admin-redirect-route.ts usa ${needle}`);
}

/* ───────── 3. URLs concretas (enlaces guardados) ───────── */
assert.equal(
  canonicalAdminUrl("/admin/perfil?id=u1&tab=expediente&sec=rtari#x"),
  "/admin/estudiantes/perfil?id=u1&tab=expediente&sec=rtari#x",
);
assert.equal(
  canonicalAdminUrl("/admin/operaciones/dia/2026-12-07?env=live"),
  "/admin/ingresos/dia/2026-12-07?env=live",
);
assert.equal(canonicalAdminUrl("/admin/operaciones/"), "/admin/ingresos");
assert.equal(
  canonicalAdminUrl("/admin/accesos?win=semana"),
  "/admin/estudiantes/vencimientos?win=semana",
);
assert.equal(
  canonicalAdminUrl("/admin/gamificacion?tab=alertas"),
  "/admin/ajustes/flightpoints?tab=alertas",
);
assert.equal(canonicalAdminUrl("/admin/yaris-chats?q=hola"), "/admin/yaris?q=hola");

/* Anclas de /admin/configuracion que se mudaron a otra pantalla. */
const MOVED_HASHES = {
  "cfg-recordatorios": ["/admin/comunicacion/whatsapp", "wa-sugeridos"],
  "cfg-ia": ["/admin/yaris/consumo", "cfg-ia"],
  "cfg-soporte": ["/admin/comunicacion", "cfg-soporte"],
};
for (const [oldHash, [to, hash]] of Object.entries(MOVED_HASHES)) {
  assert.deepEqual(
    { ...adminRedirectHashTarget("/admin/configuracion", `#${oldHash}`) },
    { to, hash },
    `#${oldHash} lleva a ${to}#${hash}`,
  );
  assert.equal(canonicalAdminUrl(`/admin/configuracion#${oldHash}`), `${to}#${hash}`);
  // El ancla nueva existe en el código de esa pantalla (o en sus campos compartidos).
  const screen = read(routeIds.get(to));
  const fields = read("src/components/admin/config-fields.tsx");
  assert.ok(
    screen.includes(`id="${hash}"`) ||
      (fields.includes(`id="${hash}"`) && screen.includes("config-fields")),
    `${to} tiene el ancla #${hash}`,
  );
}
// El ancla no llega al servidor: Ajustes corrige en el navegador las que se mudaron.
for (const [oldHash, [to, hash]] of Object.entries(MOVED_HASHES))
  assert.equal(movedHashUrl("/admin/ajustes", `#${oldHash}`), `${to}#${hash}`);
assert.equal(movedHashUrl("/admin/ajustes", "#cfg-identidad"), null);
assert.equal(movedHashUrl("/admin/ajustes", ""), null);
assert.ok(
  read("src/routes/admin/ajustes/index.tsx").includes(
    'movedHashUrl("/admin/ajustes", window.location.hash)',
  ),
  "Ajustes corrige las anclas viejas en el cliente",
);
// Las anclas que siguen en Ajustes se conservan.
assert.equal(
  canonicalAdminUrl("/admin/configuracion#cfg-identidad"),
  "/admin/ajustes#cfg-identidad",
);
assert.deepEqual(
  { ...adminRedirectHashTarget("/admin/configuracion", "") },
  { to: "/admin/ajustes", hash: undefined },
);
assert.deepEqual(
  { ...adminRedirectHashTarget("/admin/gamificacion", "x") },
  { to: "/admin/ajustes/flightpoints", hash: "x" },
);
assert.equal(canonicalAdminUrl("/admin/estudiantes?seg=pro"), null, "lo nuevo no se toca");

/* ───────── 4. Menú, pestañas y enlaces internos usan las URLs nuevas ───────── */
const modules = read("src/components/admin/admin-modules.ts");
const modulePaths = [...modules.matchAll(/path: "([^"]+)"/g)].map((m) => m[1]);
for (const p of modulePaths) {
  assert.ok(!(p in EXPECTED), `admin-modules.ts no apunta a la ruta vieja ${p}`);
  if (p !== "/admin/revision-learning-paths")
    assert.ok(routeIds.has(p) || p === "/admin", `la pestaña ${p} es una ruta`);
}

const stubs = new Set(Object.keys(EXPECTED).map((f) => routeIds.get(f)));
const offenders = [];
(function walk(dir) {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) walk(rel);
    else if (/\.(tsx?|css)$/.test(e.name)) {
      if (rel.endsWith("routeTree.gen.ts") || rel.endsWith("admin-redirects.ts") || stubs.has(rel))
        continue;
      // Los ids de ruta (layouts como "/admin/contenido") no son enlaces.
      const src = read(rel).replace(/createFileRoute\("[^"]+"\)/g, "");
      for (const from of Object.keys(EXPECTED)) {
        // Ruta exacta entre comillas (con o sin búsqueda/hash).
        const re = new RegExp(`["'\`]${from.replace(/[$]/g, "\\$")}/?(?=["'\`?#])`);
        if (re.test(src)) offenders.push(`${rel} → ${from}`);
      }
    }
  }
})("src");
assert.deepEqual(offenders, [], "ningún enlace interno usa una URL vieja");

console.log(
  `admin-routes: OK (${ADMIN_REDIRECTS.length} redirecciones, ${modulePaths.length} rutas de menú)`,
);
