import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { B737_DIC_2026, b737Available, b737ScopeMatches } from "../src/lib/store/b737-meta.ts";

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
  assert.match(quiz, /assetsBeforeAnswer\?\.includes\("assets\/b737-027-ejemplo.svg"\)/);
});
