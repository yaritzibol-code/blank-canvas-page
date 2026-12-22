const assert = require("node:assert/strict");
const path = require("node:path");
const { createRequire } = require("node:module");
const esbuild = createRequire(require.resolve("vite/package.json"))("esbuild");

const raiz = path.resolve(__dirname, "../src");
const U = "00000000-0000-4000-8000-000000000001";
const S = "00000000-0000-4000-8000-000000000002";

const simulados = {
  "@tanstack/react-start": `export const createServerFn = () => {
    let validar = (x) => x;
    const api = {
      middleware: () => api,
      inputValidator: (f) => ((validar = f), api),
      handler: (f) => ({ data }) => f({ data: validar(data), context: { supabase: globalThis.__usuario } }),
    };
    return api;
  };`,
  "@/integrations/supabase/auth-middleware": "export const requireSupabaseAuth = {};",
  "@/integrations/supabase/client.server": "export const supabaseAdmin = globalThis.__admin;",
  "@/lib/rtari-examen.server": "export const cargarBancoExamen = async () => globalThis.__banco;",
  "@/modules/rtari/examen": "export const armarExamen = (ids) => globalThis.__armar(ids);",
};

(async () => {
  const built = await esbuild.build({
    entryPoints: [path.join(raiz, "lib/admin-dossier.functions.ts")],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    plugins: [
      {
        name: "simulados",
        setup(b) {
          b.onResolve({ filter: /.*/ }, (a) => {
            if (a.path in simulados) return { path: a.path, namespace: "sim" };
            if (a.path.startsWith("@/"))
              return b.resolve("./" + a.path.slice(2), { resolveDir: raiz, kind: a.kind });
          });
          b.onLoad({ filter: /.*/, namespace: "sim" }, (a) => ({ contents: simulados[a.path] }));
        },
      },
    ],
  });
  let esAdmin = false;
  let listado = null;
  const firmados = [];
  globalThis.__usuario = { rpc: async () => ({ data: esAdmin, error: null }) };
  globalThis.__admin = {
    storage: {
      from: (bucket) => {
        assert.equal(bucket, "rtari-audio");
        return {
          list: async (carpeta) => {
            listado = carpeta;
            return {
              data: ["01.webm", "03.mp4", "nota.txt", "../02.webm"].map((name) => ({ name })),
              error: null,
            };
          },
          createSignedUrls: async (rutas) => {
            firmados.push(...rutas);
            return {
              data: rutas.map((p) => ({ path: p, signedUrl: `https://firmado/${p}` })),
              error: null,
            };
          },
        };
      },
    },
  };
  globalThis.__banco = {};
  globalThis.__armar = (ids) =>
    ids.map((_, i) => ({
      publico: { n: i + 1, seccion: 1, imagen: "/i.webp", radio: { audio: "/a.mp3" } },
      clave: { tarea: `Consigna ${i + 1}`, oiste: "guion", busca: ["clave"] },
    }));
  const mod = { exports: {} };
  new Function("module", "exports", "require", built.outputFiles[0].text)(
    mod,
    mod.exports,
    require,
  );
  const pedir = (data) => mod.exports.adminRtariExamen({ data });

  const negado = await pedir({ userId: U, sessionId: S });
  assert.equal(negado.error, "Requiere rol admin.");
  assert.equal(listado, null, "sin rol admin no se toca el audio");

  esAdmin = true;
  const itemIds = Array.from({ length: 20 }, (_, i) => `x${i}`);
  const r = await pedir({ userId: U, sessionId: S, itemIds });
  assert.equal(listado, `${U}/${S}`);
  assert.deepEqual(firmados, [`${U}/${S}/01.webm`, `${U}/${S}/03.mp4`], "sólo archivos de ítems");
  assert.equal(r.items.length, 20);
  assert.equal(r.items[0].consigna, "Consigna 1");
  assert.equal(r.items[0].respuestaUrl, `https://firmado/${U}/${S}/01.webm`);
  assert.equal(r.items[1].respuestaUrl, null, "lo que no subió se marca como perdido");
  assert.equal(r.items[2].respuestaUrl, `https://firmado/${U}/${S}/03.mp4`);

  const huerfano = await pedir({ userId: U, sessionId: S });
  assert.deepEqual(
    huerfano.items.map((x) => x.n),
    [1, 3],
    "sin sesión sincronizada se oyen los archivos que haya",
  );
  assert.throws(() => pedir({ userId: "x", sessionId: S }));
  console.log("rtari-examen-admin: ok");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
