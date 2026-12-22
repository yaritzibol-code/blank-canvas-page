const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const esbuild = createRequire(require.resolve("vite/package.json"))("esbuild");

const raiz = path.resolve(__dirname, "..");
const p = (texto) => ({ texto, audio: "/rtari/x.mp3" });
const filas = [
  {
    id: "config",
    tipo: "config",
    version: 1,
    intro: { s1: p("1"), s2: p("2"), s3: p("3") },
    rutina: p("Explain."),
  },
  ...Array.from({ length: 9 }, (_, i) => ({
    id: `aud-${i}`,
    tipo: "audio",
    audio: "/rtari/a.mp3",
    pregunta: p("What?"),
    guion: "SECRETO",
    busca: ["SECRETO"],
  })),
  ...Array.from({ length: 5 }, (_, i) => ({
    id: `img-${i}`,
    tipo: "imagen",
    imagen: "/rtari/i.webp",
    escena: "SECRETO",
    preguntas: [0, 1, 2].map((k) => ({ ...p(`Q${k}`), busca: ["SECRETO"] })),
  })),
  ...Array.from({ length: 5 }, (_, i) => ({
    id: `sit-${i}`,
    tipo: "situacion",
    imagen: "/rtari/s.webp",
    indicativo: "ABC123",
    tarjeta: ["Card"],
    turnos: [0, 1, 2].map((k) => ({
      instruccion: `T${k}`,
      audio: k ? "/rtari/t.mp3" : null,
      guion: k ? "SECRETO" : null,
      datos: [],
      busca: ["SECRETO"],
    })),
  })),
];

(async () => {
  const built = await esbuild.build({
    entryPoints: [path.join(raiz, "src/modules/rtari/examen.ts")],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    alias: { "@": path.join(raiz, "src") },
  });
  const mod = { exports: {} };
  new Function("module", "exports", "require", built.outputFiles[0].text)(
    mod,
    mod.exports,
    require,
  );
  const m = mod.exports;

  assert.equal(m.leerBanco(filas.slice(1)), null, "sin configuración no hay banco");
  assert.equal(m.leerBanco(filas.filter((f) => f.tipo !== "situacion")), null);
  const banco = m.leerBanco(filas);
  assert.ok(banco);

  for (let k = 0; k < 200; k++) {
    const ids = m.componerExamen(banco);
    const items = m.armarExamen(ids, banco);
    assert.ok(items, "todo examen compuesto se puede armar");
    assert.equal(items.length, 20);
    assert.deepEqual(
      m.EXAMEN_SECCIONES.map((s) => items.filter((x) => x.publico.seccion === s.n).length),
      m.EXAMEN_SECCIONES.map((s) => s.items),
    );
    assert.ok(
      !JSON.stringify(items.map((x) => x.publico)).includes("SECRETO"),
      "no se filtran claves",
    );
    assert.ok(m.segundosMaximos(items.map((x) => x.publico)) <= m.EXAMEN_RESERVA_SEG);
    for (const { publico } of items)
      if (publico.id.startsWith("atc:"))
        assert.ok(
          fs.existsSync(path.join(raiz, "public", publico.radio.audio)),
          publico.radio.audio,
        );
  }

  const uno = m.componerExamen(banco);
  const dos = m.componerExamen(banco, uno.map(m.bloqueDe));
  const vistos = new Set(uno.map(m.bloqueDe));
  assert.equal(
    dos.some((id) => vistos.has(m.bloqueDe(id))),
    false,
    "el siguiente examen no repite",
  );

  assert.equal(m.armarExamen(uno.slice(1), banco), null);
  assert.equal(m.armarExamen([...uno.slice(0, 19), uno[0]], banco), null);
  assert.equal(m.armarExamen([...uno].reverse(), banco), null, "el orden de secciones se valida");
  assert.equal(m.armarExamen([...uno.slice(0, 19), "../x"], banco), null);

  const sync = fs.readFileSync(path.join(raiz, "src/lib/store/sync.ts"), "utf8");
  assert.ok(
    sync.includes(`.neq("collection", "${m.EXAMEN_COLECCION}")`),
    "el banco no baja al navegador",
  );
  console.log("rtari-examen: ok");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
