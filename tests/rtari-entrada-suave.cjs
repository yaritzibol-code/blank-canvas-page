// RTARI entrada suave: cada turno del sinodal arranca en silencio y sube con
// una rampa corta (tapa el chasquido inicial del audio); si el aviso de audio
// no llega, el volumen vuelve solo; nunca se queda mudo.
const assert = require("node:assert/strict");
const path = require("node:path");
const { createRequire } = require("node:module");
const esbuild = createRequire(require.resolve("vite/package.json"))("esbuild");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const built = await esbuild.build({
    entryPoints: [path.resolve(__dirname, "../src/lib/rtari-realtime.ts")],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    plugins: [
      {
        name: "offline",
        setup(b) {
          b.onResolve({ filter: /integrations\/supabase\/client|fp\/practice.functions/ }, (a) => ({
            path: a.path,
            namespace: "mock",
          }));
          b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
            contents: "export const supabase = {}; export const markPracticeSession = async () => {};",
          }));
        },
      },
    ],
  });
  const mod = { exports: {} };
  new Function("module", "exports", built.outputFiles[0].text)(mod, mod.exports);
  const { RtariRealtimeSession } = mod.exports;

  globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(), 16);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

  function nueva() {
    const s = new RtariRealtimeSession({});
    s.dc = { readyState: "open", send() {}, close() {} };
    s.estado = "en_curso";
    s.startedAt = Date.now();
    s.audioEl = { volume: 1, pause() {}, remove() {}, srcObject: null };
    const ev = (e) => s.onEvent(JSON.stringify(e));
    return { s, ev, el: s.audioEl };
  }

  // 1) Turno normal: silencio al crear la respuesta, rampa al empezar el audio.
  {
    const { s, ev, el } = nueva();
    ev({ type: "response.created" });
    assert.equal(el.volume, 0, "arranca en silencio");
    ev({ type: "output_audio_buffer.started" });
    await sleep(20);
    assert.equal(el.volume, 0, "espera un instante antes de subir");
    await sleep(120);
    assert.ok(el.volume > 0 && el.volume < 1, `va subiendo (${el.volume})`);
    await sleep(200);
    assert.equal(el.volume, 1, "termina a volumen completo");
    s.stop();
  }

  // 2) Sin aviso de audio: el volumen vuelve solo.
  {
    const { s, ev, el } = nueva();
    ev({ type: "response.created" });
    await sleep(500);
    assert.equal(el.volume, 0);
    await sleep(400);
    assert.equal(el.volume, 1, "el sinodal nunca se queda mudo");
    s.stop();
  }

  // 3) Respuesta nueva mientras el sinodal sigue sonando: no lo silencia.
  {
    const { s, ev, el } = nueva();
    ev({ type: "response.created" });
    ev({ type: "output_audio_buffer.started" });
    await sleep(300);
    assert.equal(el.volume, 1);
    ev({ type: "response.created" });
    assert.equal(el.volume, 1, "no se corta la voz que ya sonaba");
    s.stop();
  }

  console.log("rtari-entrada-suave: OK (silencio inicial, rampa, respaldo, sin cortes)");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
