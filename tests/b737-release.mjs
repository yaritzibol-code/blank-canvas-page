import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { B737_DIC_2026, b737Available, b737ScopeMatches, b737Illustration, B737_EXAMPLE_PATH, B737_TITLE, isB737Attempt } from "../src/lib/store/b737-meta.ts";

test("only the full published B737 cohort enables entry; E190 cannot count", () => {
  const other = { fuente: "FP_E190_2027", total: 460 };
  assert.equal(b737Available(), false);
  assert.equal(b737Available([other]), false);
  assert.equal(b737Available([{ fuente: B737_DIC_2026, total: 459 }, other]), false);
  assert.equal(b737Available([{ fuente: B737_DIC_2026, total: 461 }]), false);
  assert.equal(b737Available([{ fuente: B737_DIC_2026, total: 460 }, other]), true);
});

test("warm-cache B737 does not enter legacy or simulator pools and resume is source scoped", () => {
  for (const f of [undefined, "LAOF", "FP_E190_2027"]) {
    assert.equal(b737ScopeMatches(f), true);
    assert.equal(b737ScopeMatches(f, B737_DIC_2026), false);
  }
  assert.equal(b737ScopeMatches(B737_DIC_2026), false);
  assert.equal(b737ScopeMatches(B737_DIC_2026, B737_DIC_2026), true);
  const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
  assert.match(read("src/lib/store/domain.ts"), /b737ScopeMatches\(q.fuente, dedicatedSource\)/);
  const quiz = read("src/routes/cuestionario.tsx");
  assert.match(quiz, /getPublishedQuestions\(undefined, search.fuente\)/);
  assert.match(quiz, /search.fuente !== B737_DIC_2026 \|\| q.fuente === B737_DIC_2026/);
  assert.match(quiz, /options: q.options.map/);
});

test("B737 figure renders before answering even without legacy images", () => {
  const evidence = {
    evidence: { authority: "FAA", locator: "Illustration", url: "https://www.faa.gov/" },
    assetsBeforeAnswer: ["assets/b737-027-ejemplo.svg"], assetsAfterAnswer: [],
  };
  assert.equal(b737Illustration(B737_DIC_2026, evidence), B737_EXAMPLE_PATH);
  assert.equal(b737Illustration("LAOF", evidence), undefined);
  assert.equal(b737Illustration(B737_DIC_2026, {...evidence, assetsBeforeAnswer: [], assetsAfterAnswer: evidence.assetsBeforeAnswer}), undefined);
  const quiz = readFileSync(new URL("../src/routes/cuestionario.tsx", import.meta.url), "utf8");
  assert.match(quiz, /\{b737Illustration\(currentQ.fuente, currentQ.b737Evidence\) && \(\s*<figure[^>]*>[\s\S]*?<\/figure>\s*\)\}\s*\{!!currentQ.imagenes/);
  assert.match(quiz, /function B737Gate\(\)[\s\S]*?if \(!b737Available\(counts\)\)[\s\S]*?return <CuestionarioPage/);
});

test("B737 counts and attempt metrics stay outside CIAAC, without changing prior routes", () => {
  const countRows = [
    { fuente: "", materia: "operaciones", total: 25 },
    { fuente: B737_DIC_2026, materia: "operaciones", total: 460 },
  ];
  assert.equal(countRows.filter((row) => b737ScopeMatches(row.fuente)).reduce((n, row) => n + row.total, 0), 25);
  assert.equal(isB737Attempt({ titulo: B737_TITLE }), true);
  assert.equal(isB737Attempt({ answers: [{ fuente: B737_DIC_2026 }] }), true);
  assert.equal(isB737Attempt({ titulo: "Guía oficial Embraer 190", answers: [{ fuente: "LAOF" }] }), false);
  assert.equal(isB737Attempt({ answers: [{}] }), false);
  assert.equal(isB737Attempt({ answers: [] }), false);
  const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
  assert.match(read("src/routes/dashboard/materias/index.tsx"), /counts\.filter\(\(c\) => b737ScopeMatches\(c.fuente\)\)/);
  const analytics = read("src/lib/store/analytics.ts");
  assert.match(analytics, /inPeriod\(a.date, since\) && !isB737Attempt\(a\)/);
  assert.match(analytics, /const titulo = isB737Attempt\(a\) \? B737_TITLE : a.titulo/);
});
