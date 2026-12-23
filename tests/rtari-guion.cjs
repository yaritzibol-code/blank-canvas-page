const assert = require("node:assert/strict");
const path = require("node:path");
const { createRequire } = require("node:module");
const esbuild = createRequire(require.resolve("vite/package.json"))("esbuild");

const cargar = async (archivo) => {
  const r = await esbuild.build({
    entryPoints: [path.resolve(__dirname, archivo)],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    alias: { "@": path.resolve(__dirname, "../src") },
  });
  const m = { exports: {} };
  new Function("module", "exports", "require", r.outputFiles[0].text)(m, m.exports, require);
  return m.exports;
};

const REPREGUNTAS = [
  "Good morning. I will be your examiner today. Are you ready to begin?",
  "Thank you. Could you give me an example?",
  "I see. And why did that happen to you as a pilot?",
  "Interesting. What did you learn from that flight?",
  "Could you explain that in more detail, please?",
];

(async () => {
  const { matchQuestion } = await cargar("../src/components/rtari/guion.ts");
  const { pickQuestions } = await cargar("../src/modules/rtari/questions.ts");

  let saltos = 0;
  let turnos = 0;
  for (let v = 0; v < 400; v++) {
    const plan = pickQuestions([4, 6, 8, 10, 12, 15][v % 6]);
    let actual = -1;
    const oir = (texto) => {
      const i = matchQuestion(texto, plan, actual);
      if (i !== -1) actual = i;
    };
    plan.forEach((q, i) => {
      const antes = actual;
      oir(REPREGUNTAS[(v + i) % REPREGUNTAS.length]);
      turnos++;
      if (actual !== antes) saltos++;
      assert.ok(actual <= Math.max(antes, i), "una repregunta no salta más allá de la siguiente");
      oir(`Thank you. ${q.en}`);
      assert.equal(actual, i, `se reconoce la pregunta ${i + 1}: ${q.en}`);
    });
    oir(plan[0].en);
    assert.equal(actual, plan.length - 1, "el avance no retrocede");
  }
  assert.ok(saltos / turnos < 0.05, `repreguntas que adelantan: ${saltos} de ${turnos}`);

  const plan = [
    { en: "Tell me about your favorite aircraft." },
    { en: "Describe your first flight as a pilot." },
    { en: "Describe your first solo flight." },
    { en: "What can you tell me about your responsibilities as a pilot?" },
  ];
  assert.equal(matchQuestion("Why did you decide to become a pilot?", plan, -1), -1);
  console.log(`rtari-guion ok (${saltos} de ${turnos} repreguntas adelantaron una)`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
