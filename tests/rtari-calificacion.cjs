const assert = require("node:assert/strict");
const path = require("node:path");
const { createRequire } = require("node:module");
const esbuild = createRequire(require.resolve("vite/package.json"))("esbuild");

const AREAS = [
  "pronunciacion",
  "estructura",
  "vocabulario",
  "fluidez",
  "comprension",
  "interaccion",
];

async function cargar() {
  const src = (p) => path.resolve(__dirname, "../src", p);
  const built = await esbuild.build({
    stdin: {
      contents: `
        export * from ${JSON.stringify(src("modules/rtari/calidad.ts"))};
        export * from ${JSON.stringify(src("modules/rtari/consenso.ts"))};
        export * from ${JSON.stringify(src("modules/rtari/debrief.ts"))};
        export * from ${JSON.stringify(src("modules/rtari/icao.ts"))};
        export * from ${JSON.stringify(src("lib/rtari-eval.server.ts"))};
      `,
      resolveDir: __dirname,
    },
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    alias: { "@": src("") },
    external: ["@/integrations/*"],
  });
  const mod = { exports: {} };
  new Function("module", "exports", "require", built.outputFiles[0].text)(
    mod,
    mod.exports,
    require,
  );
  return mod.exports;
}

const frase = "we reported the hydraulic failure and requested vectors back to the airport";
const area = (skill, nivel, cita = frase) => ({
  skill,
  nivel,
  evidencias: [{ item: 1, cita }],
  motivo: "Se entiende bien. Está en nivel 4 claramente.",
  para_subir: "Une tus ideas.",
});
const completa = (niveles, extra = {}) =>
  JSON.stringify({
    items: Array.from({ length: extra.items ?? 1 }, (_, i) => ({
      n: i + 1,
      transcripcion: `Yes, ${frase}.`,
      cumplio: "si",
      logrado: ["reports the failure"],
      falto: [],
    })),
    areas: AREAS.map((a, i) => area(a, niveles[i], extra.cita)),
    resumen: "Vas bien.",
    fortalezas: ["Buen ritmo."],
    correcciones: [
      { dijiste: "requested vectors back", mejor: "requested vectors back to", porque: "x" },
      { dijiste: "I never said this sentence", mejor: "y", porque: "z" },
    ],
    vocabulario: [],
    siguientes: ["Practica."],
  });
const breve = (niveles, cita) =>
  JSON.stringify({ areas: AREAS.map((a, i) => area(a, niveles[i], cita)) });

(async () => {
  const m = await cargar();

  assert.equal(m.esEco("your last flight", "Tell me about your last flight."), true);
  assert.equal(m.esEco("say again please", "say again please"), false);
  assert.equal(m.esEco("I flew to Cancun", "Tell me about your last flight."), false);
  assert.equal(m.textoImposible("this is a very long sentence that nobody can say", 400), true);
  assert.equal(m.textoImposible("we diverted to Merida because of weather", 3000), false);
  assert.equal(m.quedoAMedias("I was flying and"), true);
  assert.equal(m.quedoAMedias("I was flying to Merida."), false);

  const larga = `Yes, ${frase}. After that we landed and the engineers inspected the aircraft for a long time.`;
  const turnos = (n, texto) =>
    Array.from({ length: n }, (_, i) => [
      { role: "examiner", text: `Question ${i}: what happened next in your flight?` },
      { role: "candidate", text: texto },
    ]).flat();
  assert.equal(m.evaluarMuestra(turnos(4, larga)).apta, true);
  assert.equal(m.evaluarMuestra(turnos(4, "Yes sir")).motivo, "muestra");
  assert.equal(m.evaluarMuestra(turnos(6, "what happened next")).motivo, "tecnico");
  assert.equal(m.evaluarMuestra(turnos(6, larga), 4).apta, true);

  const c = m.leerCalificacion(completa([4, 4, 4, 4, 4, 4]));
  assert.equal(
    c.areas.every((a) => a.nivel === 4),
    true,
  );
  assert.ok(!/nivel 4/i.test(c.areas[0].motivo), "el motivo no trae números de nivel");
  assert.equal(c.correcciones.length, 1, "la corrección inventada se descarta");
  const inventada = m.leerCalificacion(
    completa([4, 4, 4, 4, 4, 4], { cita: "I have ten thousand hours on the Concorde" }),
  );
  assert.equal(
    inventada.areas.every((a) => a.nivel === null),
    true,
    "sin cita real no hay nivel",
  );

  assert.equal(m.nivelAcordado([4, 3]), 3);
  assert.equal(m.nivelAcordado([4, 3, 4]), 4);
  assert.equal(m.nivelAcordado([4, null]), null);
  assert.equal(m.nivelAcordado([null, 4, 4]), 4);

  const cinco = Object.fromEntries(AREAS.slice(0, 5).map((a) => [a, 5]));
  assert.equal(
    m.nivelGlobalDe({ version: 2, niveles: cinco }),
    null,
    "faltando un área no hay global",
  );
  assert.equal(m.nivelGlobalDe({ version: 2, niveles: { ...cinco, interaccion: 3 } }), 3);
  assert.equal(m.rubricaAnterior({ niveles: cinco }), true);
  assert.match(m.redactarVeredicto({ ...cinco, interaccion: 3 }), /Interacción/);

  const cola = [];
  const pedidos = [];
  const responder = (r) => cola.push(r);
  global.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    pedidos.push(body);
    const quiere = body.text.format.name === "calificacion_oaci" ? "completa" : "breve";
    const i = cola.findIndex((x) => x.para === quiere);
    assert.notEqual(i, -1, `llamada inesperada: ${quiere}`);
    const [r] = cola.splice(i, 1);
    return {
      ok: (r.status ?? 200) === 200,
      status: r.status ?? 200,
      text: async () => r.texto ?? "",
      json: async () => ({
        status: r.estado ?? "completed",
        incomplete_details: { reason: "max_output_tokens" },
        output: [{ content: [{ type: "output_text", text: r.texto }] }],
        usage: { input_tokens: 1000, output_tokens: 500 },
      }),
    };
  };
  const limpio = () => {
    assert.equal(cola.length, 0, "quedaron respuestas sin usar");
    pedidos.length = 0;
  };

  const audio = {
    bytes: new Uint8Array(2000).buffer,
    mime: "audio/webm;codecs=opus",
    segundos: 20,
  };
  const respuestas = (perdidos = 0, mudos = 0) =>
    Array.from({ length: 20 }, (_, i) => ({
      clave: {
        n: i + 1,
        seccion: i < 8 ? 1 : i < 14 ? 2 : 3,
        tarea: "Explain the message.",
        contexto: "Radio message",
        busca: ["the failure"],
        ...(i < 8 ? { oiste: "TRAFFIC TWO O'CLOCK" } : {}),
      },
      audio: i < perdidos ? null : audio,
      voz: i >= perdidos + mudos,
    }));

  responder({ para: "completa", texto: completa([5, 4, 4, 4, 4, 4], { items: 20 }) });
  responder({ para: "breve", texto: breve([5, 4, 4, 5, 4, 4], `well ${frase}`) });
  let r = await m.evaluarExamen("k", respuestas());
  assert.equal(r.ok, true);
  assert.equal(r.debrief.evaluadores, 2);
  assert.equal(m.nivelGlobalDe(r.debrief), 4);
  assert.equal(r.debrief.confianza, "media");
  assert.equal(r.debrief.items.length, 20);
  assert.equal(r.debrief.items[0].oiste, "TRAFFIC TWO O'CLOCK");
  assert.equal(pedidos[0].model, "gpt-6.3-astra");
  assert.equal(pedidos[0].store, false);
  const audios = pedidos[0].input[0].content.filter((x) => x.type === "input_audio");
  assert.equal(audios.length, 20);
  assert.match(audios[0].audio_url, /^data:audio\/webm;base64,/);
  limpio();

  responder({ para: "completa", texto: completa([4, 4, 4, 4, 4, 3], { items: 20 }) });
  responder({ para: "breve", texto: breve([4, 4, 4, 4, 4, 4]) });
  responder({ para: "breve", texto: breve([4, 4, 4, 4, 4, 4]) });
  r = await m.evaluarExamen("k", respuestas());
  assert.equal(r.debrief.evaluadores, 3, "entre 3 y 4 desempata un tercero");
  assert.equal(r.debrief.niveles.interaccion, 4);
  limpio();

  responder({ para: "completa", texto: '{"items":[', estado: "incomplete" });
  responder({ para: "breve", texto: breve([4, 4, 4, 4, 4, 4]) });
  responder({ para: "completa", texto: completa([4, 4, 4, 4, 4, 4], { items: 20 }) });
  r = await m.evaluarExamen("k", respuestas());
  assert.equal(r.ok, true, "una respuesta cortada se reintenta");
  assert.equal(r.uso.llamadas, 3);
  limpio();

  r = await m.evaluarExamen("k", respuestas(6));
  assert.equal(r.debrief.noEvaluable.motivo, "tecnico");
  r = await m.evaluarExamen("k", respuestas(0, 13));
  assert.equal(r.debrief.noEvaluable.motivo, "muestra");
  assert.equal(pedidos.length, 0, "lo no evaluable no gasta");

  responder({ para: "completa", texto: completa([4, 4, 4, 4, 4, 4], { items: 20 }) });
  responder({ para: "breve", texto: breve([4, 4, 4, 4, 4, 4]) });
  r = await m.evaluarExamen("k", respuestas(2));
  assert.equal(r.debrief.items[0].cumplio, "no_evaluable");
  assert.equal(r.debrief.items[0].transcripcion, "");
  limpio();

  const entrevista = { turns: turnos(4, larga), questions: [], ecos: 0, audio, mezcla: false };
  responder({ para: "completa", status: 400, texto: "bad audio" });
  responder({
    para: "completa",
    texto: completa([null, 4, 4, null, 4, 4]),
  });
  r = await m.evaluarEntrevista("k", entrevista);
  assert.equal(r.debrief.conAudio, false, "sin audio se califica con texto");
  assert.equal(r.debrief.niveles.pronunciacion, undefined);
  assert.equal(m.nivelGlobalDe(r.debrief), null);
  assert.match(r.debrief.veredicto, /No hay nivel global/);
  limpio();

  responder({ para: "completa", status: 404, texto: "model_not_found" });
  responder({ para: "completa", texto: completa([null, 4, 4, null, 4, 4]) });
  r = await m.evaluarEntrevista("k", entrevista);
  assert.equal(r.ok, true, "si la cuenta no tiene el modelo con audio, cae al de texto");
  assert.equal(pedidos[1].model, "gpt-5.6-luna");
  assert.equal(r.uso.modelo, "gpt-5.6-luna");
  limpio();

  r = await m.evaluarEntrevista("k", { ...entrevista, turns: turnos(4, "Yes") });
  assert.equal(r.debrief.noEvaluable.motivo, "muestra");
  assert.equal(pedidos.length, 0);

  responder({ para: "completa", status: 401, texto: "no key" });
  r = await m.evaluarEntrevista("k", entrevista);
  assert.equal(r.ok, false);
  assert.equal(r.status, 401);
  limpio();

  console.log("rtari-calificacion: ok");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
