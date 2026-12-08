const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const repo = path.resolve(__dirname, "..");
const ts = require(path.join(repo, "node_modules/typescript"));
const cache = {};
function load(file) {
  if (cache[file]) return cache[file].exports;
  const mod = { exports: {} };
  cache[file] = mod;
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  }).outputText;
  const localRequire = (name) => {
    if (!name.startsWith("@/") && !name.startsWith(".")) return require(name);
    const base = name.startsWith("@/")
      ? path.join(repo, "src", name.slice(2))
      : path.resolve(path.dirname(file), name);
    return load(
      [base, base + ".ts", base + ".tsx"].find((f) => fs.existsSync(f) && fs.statSync(f).isFile()),
    );
  };
  vm.runInThisContext("(function(require,module,exports){" + js + "\n})", { filename: file })(
    localRequire,
    mod,
    mod.exports,
  );
  return mod.exports;
}
const knowledge = load(path.join(repo, "src/lib/yaris-knowledge.ts"));
const actions = load(path.join(repo, "src/lib/yaris-actions.ts"));

// Base de conocimiento: cubre ejercicios, inglés, compass, FP, planes y logros.
const all = knowledge.knowledgeSections();
assert.ok(all.length > 40, `pocas secciones: ${all.length}`);
for (const id of ["aon-memoria", "aon-razonamiento", "flight-points", "planes", "logros", "rtari", "ingles-general"]) {
  assert.ok(all.some((s) => s.id === id), `falta sección ${id}`);
}
const top = (q) => knowledge.searchKnowledge(q, 3).map((s) => s.id);
assert.ok(top("¿cómo funciona memoria y simetría?").includes("aon-memoria"), top("¿cómo funciona memoria y simetría?").join());
assert.ok(top("¿cuántos FP me dan por un logro?").some((id) => id === "logros" || id === "flight-points"));
assert.ok(top("¿cuánto cuesta el plan pro?").includes("planes"));
assert.ok(top("qué teclas uso en el túnel").includes("aon-tunel"));
assert.ok(top("cómo es el RTARI").includes("rtari") || top("cómo es el RTARI").includes("seccion-rtari"));
assert.deepEqual(top("receta de pozole"), [], "no debe encontrar nada fuera de tema");

// Acciones: solo las de la lista, con ! para ejecutar sola.
let r = actions.extractActions("Te abro la práctica. [[aon:memoria:practica!]]");
assert.equal(r.actions.length, 1);
assert.equal(r.actions[0].kind, "aon");
assert.equal(r.actions[0].exercise, "memoria");
assert.equal(r.actions[0].mode, "practice");
assert.equal(r.actions[0].auto, true);
assert.equal(r.html, "Te abro la práctica.");
r = actions.extractActions("x [[aon:hackeo:practica]] [[ir:/admin]] [[borrar:todo]] [[tono:grosera]]");
assert.equal(r.actions.length, 0, "acciones inventadas deben ignorarse");
assert.ok(!r.html.includes("[["));
r = actions.extractActions("Mira [[guia:rtari]] y [[tono:amiga]]");
assert.deepEqual(r.actions.map((a) => a.kind), ["guia", "tono"]);
assert.equal(r.actions[1].auto, false, "los ajustes nunca se aplican solos");
r = actions.extractActions("[[ir:/dashboard/aon]]");
assert.equal(r.actions[0].kind, "ir");

// Atajos locales.
const m1 = actions.matchAonRequest("ábreme la práctica de memoria");
assert.equal(m1.exercise, "memoria");
assert.equal(m1.mode, "practice");
assert.equal(actions.matchAonRequest("quiero hacer el examen de cálculos").mode, "exam");
assert.equal(actions.matchAonRequest("¿qué es la memoria de trabajo?"), null);

// Límites en el prompt (servidor).
const server = fs.readFileSync(path.join(repo, "src/lib/yaris-openai.server.ts"), "utf8");
assert.ok(server.includes("YARIS_GUARDRAILS"), "faltan los límites de Yaris");
assert.ok(/system \+= `\\n\\n\$\{YARIS_GUARDRAILS\}`/.test(server), "los límites deben ir al final del prompt");

console.log(`yaris-tools: OK (${all.length} secciones de conocimiento)`);
