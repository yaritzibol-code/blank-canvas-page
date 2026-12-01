// ATC Listening: degradación de radio ("a veces un poco de estática y no se escucha
// al 100"). Solo grabaciones de IA desde nivel 3, determinista por id, con la
// proporción pedida por nivel, y siempre respondible (cortes breves y espaciados).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const repo = path.resolve(__dirname, "..");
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
  const req = (name) => {
    if (!name.startsWith("@/") && !name.startsWith(".")) return require(name);
    const base = name.startsWith("@/")
      ? path.join(repo, "src", name.slice(2))
      : path.resolve(path.dirname(file), name);
    for (const ext of [".ts", ".tsx", "/index.ts"])
      if (fs.existsSync(base + ext)) return load(base + ext);
    return require(base);
  };
  new Function("require", "module", "exports", js)(req, mod, mod.exports);
  return mod.exports;
}
const B = load(path.join(repo, "src/modules/english/atc-bank.ts"));
const S = load(path.join(repo, "src/modules/english/session.ts"));
const A = load(path.join(repo, "src/lib/game-audio.ts"));

// 1) Calendario por id: determinista, proporciones por nivel, intensidad por banda.
const expected = {
  1: [0, 0, 0],
  2: [0, 0, 0],
  3: [0.35, 0.25, 0.4],
  4: [0.55, 0.45, 0.6],
  5: [0.7, 0.6, 0.8],
};
for (let level = 1; level <= 5; level++) {
  const [share, min, max] = expected[level];
  let hits = 0;
  const N = 4000;
  for (let i = 0; i < N; i++) {
    const id = `atc-${level}-x${i}`;
    const d = B.atcDegrade(id, level);
    assert.equal(B.atcDegrade(id, level), d, "determinista por id");
    assert.equal(B.atcDegrade(id, level, "real"), 0, "las reales nunca se degradan");
    if (d > 0) {
      hits++;
      assert.ok(d >= min && d <= max, `L${level}: intensidad ${d} fuera de [${min}, ${max}]`);
    }
  }
  const got = hits / N;
  assert.ok(
    Math.abs(got - share) < 0.03,
    `L${level}: ${(got * 100).toFixed(1)}% degradadas, se esperaba ~${share * 100}%`,
  );
}
// En el banco real (60 por nivel) las proporciones también se acercan.
for (let level = 1; level <= 5; level++) {
  const pool = B.ATC_BANK.filter((b) => b.level === level);
  const share =
    pool.filter((b) => B.atcDegrade(b.id, b.level, b.kind ?? "ai") > 0).length / pool.length;
  assert.ok(
    Math.abs(share - expected[level][0]) <= 0.12,
    `banco L${level}: ${(share * 100).toFixed(0)}%`,
  );
}

// 2) Sesión: el reactivo resuelto lleva la degradación; L1-2 y voz sintética nunca.
for (let level = 1; level <= 5; level++) {
  for (let seed = 1; seed <= 40; seed++) {
    for (const p of S.practicePlan("atc", level, seed * 31 + level)) {
      const it = S.resolveItem(p);
      const d = it.atc.degrade ?? 0;
      // Las grabaciones reales nunca se degradan; las de IA siguen el calendario.
      const entry = B.ATC_BANK.find((b) => b.id === p.itemId);
      const kind = entry && B.isRealAtc(entry) ? "real" : "ai";
      if (level <= 2 || !p.recorded) assert.equal(d, 0, `${p.itemId} no debe degradarse`);
      else {
        if (kind === "real") assert.equal(d, 0, `${p.itemId}: real sin degradación`);
        assert.equal(d, B.atcDegrade(p.itemId, level, kind), `${p.itemId}: degradación del banco`);
      }
      assert.equal(it.atc.kind, kind);
      assert.equal(S.resolveItem(p).atc.degradeSeed, it.atc.degradeSeed, "semilla estable");
    }
  }
}

// 3) Plan de cortes: determinista, nunca al inicio, espaciados ≥ 2 s, ≤ 250 ms, ≥ -18 dB.
const R = A.RADIO_DROPOUT_RULES;
assert.deepEqual(A.planRadioDegrade(7, 10, 0).dropouts, [], "sin degradación no hay cortes");
let total = 0;
for (let seed = 1; seed <= 3000; seed++) {
  const dur = 3 + (seed % 15);
  const amount = [0.25, 0.4, 0.5, 0.6, 0.7, 0.8, 1][seed % 7];
  const plan = A.planRadioDegrade(seed, dur, amount);
  assert.deepEqual(A.planRadioDegrade(seed, dur, amount), plan, "mismo seed, mismo plan");
  let prev = -Infinity;
  for (const d of plan.dropouts) {
    assert.ok(d.t >= R.leadSec, `corte en ${d.t}s antes de ${R.leadSec}s`);
    assert.ok(d.t + d.dur <= dur, "dentro del audio");
    assert.ok(d.dur >= R.minDurSec - 1e-9 && d.dur <= R.maxDurSec, `duración ${d.dur}`);
    assert.ok(d.gainDb < 0 && d.gainDb >= R.maxDepthDb, `atenuación ${d.gainDb} dB`);
    assert.ok(d.t - prev >= R.minGapSec - 1e-9, `dos cortes en menos de 2 s (${prev} → ${d.t})`);
    prev = d.t;
  }
  assert.ok(plan.dropouts.length <= Math.floor((dur - R.leadSec) / R.minGapSec) + 1);
  assert.ok(
    plan.highpassHz > 320 && plan.lowpassHz < 3300 && plan.staticGain > 1,
    "banda más estrecha y más estática",
  );
  total += plan.dropouts.length;
}
assert.ok(total > 3000, "hay cortes en la mayoría de las transmisiones degradadas");
console.log("english-atc-degrade: calendario, sesión y plan de cortes verificados");
