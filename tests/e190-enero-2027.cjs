const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const esbuild = require("esbuild");

const root = path.join(__dirname, "..");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "fp-e190-test-"));
const bundle = path.join(temp, "import.cjs");
esbuild.buildSync({ entryPoints: [path.join(root, "src/lib/e190-import.ts")], bundle: true, platform: "node", outfile: bundle });
const { classifyE190Import, parseE190Pack } = require(bundle);
fs.rmSync(temp, { recursive: true, force: true });

const figures = require("../src/components/banco/e190-figures.json");
const ids = Object.keys(figures);
const pad = (n) => String(n).padStart(2, "0");
function fictitiousPack() {
  return {
    questionCount: 504,
    questions: Array.from({ length: 504 }, (_, i) => ({
      id: `fp-e190-2027-p${pad(Math.floor(i / 6) + 1)}-q${pad(i % 6 + 1)}`,
      fuente: "FP_E190_2027", materia: "aerodinamica", text: `Ejemplo QA ${i}`,
      options: ["A", "B", "C"], correctIndex: 1, correctAnswer: "B",
      explanation: "Explicación ficticia", cite: "Referencia QA p. 1",
      evidence: { manual: "AFH4", file: "Manual de ejemplo", pdfPage: 1, excerpt: "Test only." },
      assetsBeforeAnswer: [], assetsAfterAnswer: i < 42 ? [`assets/${ids[i % ids.length]}.png`] : [],
    })),
  };
}

test("la vista previa mantiene IDs, respuesta, referencia y figura tras la respuesta", () => {
  const rows = parseE190Pack(JSON.stringify(fictitiousPack()));
  assert.equal(rows.length, 504);
  assert.equal(rows[0].id, "fp-e190-2027-p01-q01");
  assert.equal(rows[0].options[rows[0].correctIndex], "B");
  assert.equal(rows[0].cite, "Referencia QA p. 1");
  assert.equal(rows[0].eneroEvidence.excerpt, "Test only.");
  assert.equal(rows.flatMap((q) => q.eneroEvidence.figures).length, 42);
  assert.equal(rows[0].imagenes, undefined);
  for (const id of ids) assert.ok(fs.statSync(path.join(root, "public/flightdeck/e190-enero-2027", id + ".webp")).size > 0);
});

test("la vista previa rechaza respuestas inconsistentes, IDs duplicados y figuras inexistentes", () => {
  let pack = fictitiousPack();
  pack.questions[1].correctAnswer = "A";
  assert.throws(() => parseE190Pack(JSON.stringify(pack)));
  pack = fictitiousPack();
  pack.questions[1].id = pack.questions[0].id;
  assert.throws(() => parseE190Pack(JSON.stringify(pack)));
  pack = fictitiousPack();
  pack.questions[0].assetsAfterAnswer = ["assets/faa-inexistente.png"];
  assert.throws(() => parseE190Pack(JSON.stringify(pack)));
});

test("reimportar no duplica, no cambia correcciones y rechaza una carga parcial", () => {
  const rows = parseE190Pack(JSON.stringify(fictitiousPack()));
  const existing = rows.map((q) => ({ id: q.id, data: structuredClone(q) }));
  existing[0].data.explanation = "Corrección posterior";
  assert.equal(classifyE190Import(rows, []), "new");
  assert.equal(classifyE190Import(rows, existing), "already-loaded");
  assert.equal(existing[0].data.explanation, "Corrección posterior");
  assert.throws(() => classifyE190Import(rows, existing.slice(0, 1)));
  existing[0].data.fuente = "LAOF";
  assert.throws(() => classifyE190Import(rows, existing));
});

if (process.env.FP_E190_PRIVATE_PACK) {
  test("control privado: 504 reactivos reales con sus 42 vínculos", () => {
    const rows = parseE190Pack(fs.readFileSync(process.env.FP_E190_PRIVATE_PACK, "utf8"));
    assert.equal(rows.length, 504);
    assert.equal(rows.flatMap((q) => q.eneroEvidence.figures).length, 42);
  });
}
