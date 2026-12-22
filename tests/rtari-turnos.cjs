// RTARI turnos manuales: un ruido encima del sinodal no lo corta ni lo hace
// repetir; hablar en serio encima sí lo corta; una respuesta vacía o de
// muletillas no dispara al sinodal; una respuesta real sí, una sola vez; si la
// transcripción no llega, contesta igual tras la espera.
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
  const { RtariRealtimeSession, esRuidoTranscrito } = mod.exports;

  // ── Filtro de ruido ──
  for (const t of ["", "  ", "Uh...", "Thank you.", "you", "Hmm", "¡Oh!", "I"]) {
    assert.equal(esRuidoTranscrito(t), true, `debería ser ruido: "${t}"`);
  }
  for (const t of ["No.", "Yes", "OK", "I fly the A320 for Volaris.", "Roger, cleared to land."]) {
    assert.equal(esRuidoTranscrito(t), false, `debería ser respuesta: "${t}"`);
  }

  // ── Sesión con canal falso ──
  function nueva() {
    const turns = [];
    const s = new RtariRealtimeSession({ onTurn: (t) => turns.push(t) });
    const sent = [];
    s.dc = { readyState: "open", send: (x) => sent.push(JSON.parse(x)), close() {} };
    s.estado = "en_curso";
    s.startedAt = Date.now();
    s.turnosManuales = true;
    const ev = (e) => s.onEvent(JSON.stringify(e));
    const tipos = () => sent.map((x) => x.type);
    return { s, ev, sent, tipos, turns };
  }

  // 1) Tos de 300 ms mientras el sinodal habla: no se corta, no repite.
  {
    const { s, ev, tipos } = nueva();
    ev({ type: "response.created" });
    ev({ type: "output_audio_buffer.started" });
    ev({ type: "input_audio_buffer.speech_started", item_id: "tos" });
    await sleep(300);
    ev({ type: "input_audio_buffer.speech_stopped", item_id: "tos" });
    ev({ type: "input_audio_buffer.committed", item_id: "tos" });
    ev({ type: "conversation.item.input_audio_transcription.completed", item_id: "tos", transcript: "Thank you." });
    assert.ok(!tipos().includes("response.cancel"), "un ruido no corta al sinodal");
    assert.ok(!tipos().includes("output_audio_buffer.clear"));
    assert.ok(tipos().includes("conversation.item.delete"), "el ruido se borra de la conversación");
    ev({ type: "response.done", response: {} });
    await sleep(50);
    assert.ok(!tipos().includes("response.create"), "y el sinodal no vuelve a hablar por el ruido");
    s.stop();
  }

  // 2) El alumno habla en serio encima del sinodal: se corta tras ~1.5 s.
  {
    const { s, ev, tipos, turns } = nueva();
    ev({ type: "response.created" });
    ev({ type: "output_audio_buffer.started" });
    ev({ type: "input_audio_buffer.speech_started", item_id: "a" });
    await sleep(1700);
    assert.ok(tipos().includes("response.cancel"), "voz sostenida corta al sinodal");
    assert.ok(tipos().includes("output_audio_buffer.clear"), "y calla lo que ya sonaba");
    ev({ type: "response.done", response: {} });
    ev({ type: "output_audio_buffer.cleared" });
    ev({ type: "input_audio_buffer.speech_stopped", item_id: "a" });
    ev({ type: "input_audio_buffer.committed", item_id: "a" });
    ev({
      type: "conversation.item.input_audio_transcription.completed",
      item_id: "a",
      transcript: "Sorry, could you say that again?",
    });
    assert.equal(tipos().filter((t) => t === "response.create").length, 1, "contesta a la interrupción");
    assert.equal(turns.at(-1)?.text, "Sorry, could you say that again?");
    s.stop();
  }

  // 3) Respuesta normal (sinodal callado): una sola respuesta, y entra a la transcripción.
  {
    const { s, ev, tipos, turns } = nueva();
    ev({ type: "input_audio_buffer.speech_started", item_id: "r" });
    ev({ type: "input_audio_buffer.speech_stopped", item_id: "r" });
    ev({ type: "input_audio_buffer.committed", item_id: "r" });
    assert.ok(!tipos().includes("response.create"), "espera el texto antes de contestar");
    ev({
      type: "conversation.item.input_audio_transcription.completed",
      item_id: "r",
      transcript: "I have been flying for five years.",
    });
    assert.equal(tipos().filter((t) => t === "response.create").length, 1);
    assert.equal(turns.length, 1);
    s.stop();
  }

  // 4) Sólo muletilla con el sinodal callado: sigue esperando, sin turno.
  {
    const { s, ev, tipos, turns } = nueva();
    ev({ type: "input_audio_buffer.speech_started", item_id: "m" });
    ev({ type: "input_audio_buffer.speech_stopped", item_id: "m" });
    ev({ type: "input_audio_buffer.committed", item_id: "m" });
    ev({ type: "conversation.item.input_audio_transcription.completed", item_id: "m", transcript: "Umm..." });
    assert.ok(!tipos().includes("response.create"), "una muletilla no es respuesta");
    assert.equal(turns.length, 0, "ni aparece en la transcripción");
    s.stop();
  }

  // 4b) Eco: lo que el micrófono capta del sinodal no es respuesta del alumno.
  {
    const { s, ev, tipos, turns } = nueva();
    const sinodal = (texto) => {
      ev({ type: "response.created" });
      ev({ type: "output_audio_buffer.started" });
      ev({ type: "response.output_audio_transcript.done", item_id: `q${Math.random()}`, transcript: texto });
      ev({ type: "response.done", response: {} });
    };
    const alumno = (id, texto, ms = 2000) => {
      ev({ type: "input_audio_buffer.speech_started", item_id: id, audio_start_ms: 0 });
      ev({ type: "input_audio_buffer.speech_stopped", item_id: id, audio_end_ms: ms });
      ev({ type: "input_audio_buffer.committed", item_id: id });
      ev({
        type: "conversation.item.input_audio_transcription.completed",
        item_id: id,
        transcript: texto,
      });
    };
    sinodal("Do you prefer short haul or long haul?");
    ev({ type: "output_audio_buffer.stopped" });
    alumno("eco", "or long haul");
    const antes = tipos().filter((t) => t === "response.create").length;
    assert.equal(s.ecosDescartados(), 1, "el eco se descarta");
    await sleep(900);
    alumno("corta", "Long haul.");
    assert.equal(s.ecosDescartados(), 1, "una respuesta corta con palabras de la pregunta sí cuenta");
    assert.equal(tipos().filter((t) => t === "response.create").length, antes + 1);
    assert.equal(turns.filter((t) => t.role === "candidate").length, 1);
    ev({ type: "response.created" });
    ev({ type: "response.done", response: {} });
    alumno("ruido", "this is a very long sentence that nobody can say", 400);
    assert.equal(s.ecosDescartados(), 2, "el texto imposible se descarta");
    s.stop();
  }

  // 4c) Frase a medias: se le da aire y, si no sigue, contesta.
  {
    const { s, ev, tipos } = nueva();
    ev({ type: "input_audio_buffer.speech_started", item_id: "p" });
    ev({ type: "input_audio_buffer.speech_stopped", item_id: "p" });
    ev({ type: "input_audio_buffer.committed", item_id: "p" });
    ev({
      type: "conversation.item.input_audio_transcription.completed",
      item_id: "p",
      transcript: "I decided to divert because",
    });
    await sleep(500);
    assert.ok(!tipos().includes("response.create"), "no lo interrumpe a media frase");
    await sleep(4300);
    assert.equal(tipos().filter((t) => t === "response.create").length, 1, "pero no se queda mudo");
    s.stop();
  }

  // 5) La transcripción no llega: contesta tras la espera, y no dos veces.
  {
    const { s, ev, tipos } = nueva();
    ev({ type: "input_audio_buffer.speech_started", item_id: "x" });
    ev({ type: "input_audio_buffer.speech_stopped", item_id: "x" });
    ev({ type: "input_audio_buffer.committed", item_id: "x" });
    await sleep(6300);
    assert.equal(tipos().filter((t) => t === "response.create").length, 1, "contesta sin texto");
    ev({ type: "response.created" });
    ev({ type: "response.done", response: {} });
    ev({
      type: "conversation.item.input_audio_transcription.completed",
      item_id: "x",
      transcript: "Late text arrives here.",
    });
    assert.equal(tipos().filter((t) => t === "response.create").length, 1, "el texto tardío no duplica");
    s.stop();
  }

  // 6) Sin turnos manuales (configuración de respaldo): el navegador no pide respuestas.
  {
    const { s, ev, tipos } = nueva();
    s.turnosManuales = false;
    ev({ type: "input_audio_buffer.speech_started", item_id: "z" });
    ev({ type: "input_audio_buffer.speech_stopped", item_id: "z" });
    ev({ type: "input_audio_buffer.committed", item_id: "z" });
    ev({ type: "conversation.item.input_audio_transcription.completed", item_id: "z", transcript: "Hello there." });
    assert.ok(!tipos().includes("response.create"), "en respaldo contesta el servidor, no el navegador");
    s.stop();
  }

  console.log("rtari-turnos: OK (ruido ignorado, interrupción real, muletillas, espera, respaldo)");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
