// RTARI interview lifecycle, offline: fatal vs. in-call errors, automatic
// hang-up at the reserved minutes, mid-call drops that keep the transcript,
// settlement when the tab is closed, and the settle duration bound.
const assert = require("node:assert/strict");
const path = require("node:path");
const { createRequire } = require("node:module");
const esbuild = createRequire(require.resolve("vite/package.json"))("esbuild");
(async () => {
  const built = await esbuild.build({
    entryPoints: [path.resolve("src/lib/rtari-realtime.ts")],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    plugins: [
      {
        name: "offline-auth",
        setup(b) {
          b.onResolve({ filter: /integrations\/supabase\/client|fp\/practice.functions/ }, (a) => ({
            path: a.path,
            namespace: "mock",
          }));
          b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
            contents:
              'export const supabase = {auth:{getSession:async()=>({data:{session:{access_token:"fixture"}}})}}; export const markPracticeSession=async()=>{};',
          }));
        },
      },
    ],
  });
  const mod = { exports: {} };
  new Function("module", "exports", built.outputFiles[0].text)(mod, mod.exports);
  const { RtariRealtimeSession } = mod.exports;

  const pcs = [];
  class Channel extends EventTarget {
    readyState = "connecting";
    sent = [];
    send(s) {
      this.sent.push(JSON.parse(s));
    }
    close() {
      if (this.readyState === "closed") return;
      this.readyState = "closed";
      this.dispatchEvent(new Event("close"));
    }
    open() {
      this.readyState = "open";
      this.dispatchEvent(new Event("open"));
    }
    emit(evt) {
      this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(evt) }));
    }
  }
  class Peer extends EventTarget {
    connectionState = "new";
    dc = new Channel();
    constructor() {
      super();
      pcs.push(this);
    }
    addTrack() {}
    createDataChannel() {
      return this.dc;
    }
    async createOffer() {
      return { sdp: "fixture" };
    }
    async setLocalDescription() {}
    async setRemoteDescription() {}
    close() {
      this.connectionState = "closed";
    }
  }
  global.RTCPeerConnection = Peer;
  global.document = {
    body: { appendChild() {} },
    createElement: () => ({ style: {}, setAttribute() {}, pause() {}, remove() {} }),
  };
  // `pagehide` lives on window; the rest of the module never touches it here.
  global.window = new EventTarget();
  const track = { stop() {}, enabled: true };
  Object.defineProperty(global, "navigator", {
    configurable: true,
    value: {
      mediaDevices: {
        getUserMedia: async () => ({ getTracks: () => [track], getAudioTracks: () => [track] }),
      },
    },
  });

  let sessionStatus = 200;
  let maxMinutos = 20;
  const requests = [];
  global.fetch = async (url, opts) => {
    const json = String(url).startsWith("/api/") && opts?.body ? JSON.parse(opts.body) : null;
    requests.push({ url, body: json, keepalive: !!opts?.keepalive });
    if (url === "/api/rtari/session") {
      if (sessionStatus !== 200) {
        return new Response(JSON.stringify({ error: "openai" }), { status: sessionStatus });
      }
      return new Response(
        JSON.stringify({
          value: "fixture",
          sessionId: "00000000-0000-4000-8000-000000000001",
          model: "fixture-model",
          maxMinutos,
        }),
        { status: 200 },
      );
    }
    return new Response("{}", { status: 200 });
  };
  const options = { questionIds: [], voice: "marin", nivel: "estandar" };
  const flush = async () => {
    for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  };
  async function connected(cb) {
    const s = new RtariRealtimeSession({ onTurn() {}, ...cb });
    const starting = s.start(options);
    await flush();
    pcs.at(-1).dc.open();
    await starting;
    assert.equal(s.getEstado(), "en_curso");
    return s;
  }

  // 1. A rejected preparation is fatal (the screen must leave the interview);
  //    an error event during the call is not.
  sessionStatus = 500;
  let errors = [];
  let s = new RtariRealtimeSession({ onTurn() {}, onError: (e) => errors.push(e) });
  await assert.rejects(s.start(options), (e) => e.code === "openai" && e.fatal === true);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].fatal, true, "preparation failure must be reported as fatal");
  sessionStatus = 200;

  errors = [];
  s = await connected({ onError: (e) => errors.push(e) });
  pcs.at(-1).dc.emit({ type: "error", error: { message: "transient" } });
  assert.equal(errors.length, 1);
  assert.equal(errors[0].code, "openai");
  assert.equal(errors[0].fatal, false, "an in-call event error must not abort the interview");
  assert.equal(s.getEstado(), "en_curso");
  s.stop();

  // 2. Reaching the reserved minutes hangs up on its own, says why, and still
  //    delivers the examiner's last turn.
  maxMinutos = 3;
  const realTimeout = global.setTimeout;
  let cutoff = null;
  global.setTimeout = (fn, ms, ...args) => {
    if (ms === 3 * 60_000) {
      cutoff = fn;
      return realTimeout(() => {}, 0);
    }
    return realTimeout(fn, ms, ...args);
  };
  const turns = [];
  const states = [];
  s = await connected({ onTurn: (t) => turns.push(t), onEstado: (e) => states.push(e) });
  global.setTimeout = realTimeout;
  assert.equal(typeof cutoff, "function", "the cutoff must be armed with the reserved minutes");
  pcs.at(-1).dc.emit({
    type: "response.output_audio_transcript.done",
    item_id: "a",
    transcript: "What is your current position?",
  });
  pcs.at(-1).dc.emit({ type: "input_audio_buffer.committed", item_id: "u1" });
  pcs.at(-1).dc.emit({
    type: "response.output_audio_transcript.done",
    item_id: "b",
    transcript: "Thank you.",
  });
  cutoff();
  assert.equal(s.getEstado(), "terminada");
  assert.equal(s.motivoCierre, "tiempo");
  assert.deepEqual(
    turns.map((t) => t.text),
    ["What is your current position?", "Thank you."],
    "queued turns are delivered before hanging up",
  );
  assert(s.tomarCierre(), "the screen still gets to settle after an automatic hang-up");
  maxMinutos = 20;

  // 3. A drop mid-call is non-fatal, marked as a connection cut, and keeps what
  //    was already said.
  errors = [];
  const dropTurns = [];
  s = await connected({ onError: (e) => errors.push(e), onTurn: (t) => dropTurns.push(t) });
  pcs.at(-1).dc.emit({ type: "input_audio_buffer.committed", item_id: "u9" });
  pcs.at(-1).dc.emit({
    type: "response.output_audio_transcript.done",
    item_id: "c",
    transcript: "Why did you become a pilot?",
  });
  assert.equal(dropTurns.length, 0, "examiner turn waits for the candidate's slot");
  pcs.at(-1).connectionState = "failed";
  pcs.at(-1).dispatchEvent(new Event("connectionstatechange"));
  assert.equal(s.getEstado(), "terminada");
  assert.equal(s.motivoCierre, "conexion");
  assert.equal(errors.length, 1);
  assert.equal(errors[0].code, "red");
  assert.equal(errors[0].fatal, false);
  assert.deepEqual(
    dropTurns.map((t) => t.text),
    ["Why did you become a pilot?"],
  );
  assert(s.tomarCierre(), "a dropped interview can still be settled by the screen");

  // 4. Closing the tab settles with keepalive exactly once and hangs up.
  requests.length = 0;
  s = await connected({});
  window.dispatchEvent(new Event("pagehide"));
  const settles = requests.filter((r) => r.url === "/api/rtari/settle");
  assert.equal(settles.length, 1);
  assert.equal(settles[0].keepalive, true);
  assert.equal(settles[0].body.sessionId, "00000000-0000-4000-8000-000000000001");
  assert.equal(s.getEstado(), "terminada");
  assert.equal(s.tomarCierre(), null, "no second settlement after the tab-close one");
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(requests.filter((r) => r.url === "/api/rtari/settle").length, 1);

  // A session that ended normally no longer listens for pagehide.
  requests.length = 0;
  s = await connected({});
  s.finish();
  s.tomarCierre();
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(requests.filter((r) => r.url === "/api/rtari/settle").length, 0);

  // 5. A wall-clock jump (device asleep mid-call) cannot push the settled
  //    duration past what the server accepts.
  s = await connected({});
  const realNow = Date.now;
  Date.now = () => realNow() + 3 * 60 * 60 * 1000;
  try {
    assert.equal(s.cierre().durationSec, 20 * 60);
  } finally {
    Date.now = realNow;
  }
  s.stop();

  console.log(
    "RTARI lifecycle: fatal vs in-call errors, cutoff hang-up, drop keeps transcript, tab-close settle, duration bound passed",
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
