import assert from "node:assert/strict";
import { test } from "node:test";
import { formatMix, parseMix, pickMix, splitMix, MIX_ENERO, MIX_NOVIEMBRE } from "../src/lib/store/aeromexico-mix.ts";

const pool = [
  ...Array.from({ length: 504 }, (_, i) => ({ id: `e${i}`, fuente: MIX_ENERO })),
  ...Array.from({ length: 377 }, (_, i) => ({ id: `n${i}`, fuente: MIX_NOVIEMBRE })),
  ...Array.from({ length: 20 }, (_, i) => ({ id: `b${i}`, fuente: "FP_B737_DIC_2026" })),
];
const reverse = (items) => [...items].reverse();
const count = (rows, fuente) => rows.filter((q) => q.fuente === fuente).length;

test("la sesión mixta trae exactamente la cantidad y el reparto elegidos", () => {
  const picked = pickMix(pool, parseMix("FP_E190_2027:30,LAOF:20"), reverse);
  assert.equal(picked.length, 50);
  assert.equal(count(picked, MIX_ENERO), 30);
  assert.equal(count(picked, MIX_NOVIEMBRE), 20);
  assert.equal(new Set(picked.map((q) => q.id)).size, 50);
});

test("el reparto respeta lo disponible en cada guía y siempre suma el total", () => {
  assert.deepEqual(splitMix(50, 504, 377), { total: 50, enero: 25, noviembre: 25, min: 0, max: 50 });
  assert.deepEqual(splitMix(10, 504, 377, 7), { total: 10, enero: 7, noviembre: 3, min: 0, max: 10 });
  // 600 preguntas: la guía anterior solo tiene 377, así que la nueva pone al menos 223.
  assert.deepEqual(splitMix(600, 504, 377, 0), { total: 600, enero: 223, noviembre: 377, min: 223, max: 504 });
  assert.deepEqual(splitMix(5000, 504, 377), { total: 881, enero: 504, noviembre: 377, min: 504, max: 504 });
});

test("solo se mezclan las dos ediciones E190; el Boeing 737 nunca entra", () => {
  assert.deepEqual(parseMix("FP_B737_DIC_2026:10,LAOF:5,ATP:3,LAOF:9,FP_E190_2027:0"), [{ fuente: MIX_NOVIEMBRE, qty: 5 }]);
  assert.deepEqual(parseMix(undefined), []);
  assert.equal(formatMix([{ fuente: MIX_ENERO, qty: 10 }, { fuente: MIX_NOVIEMBRE, qty: 0 }]), "FP_E190_2027:10");
  const picked = pickMix(pool, parseMix("FP_B737_DIC_2026:10,LAOF:5"), reverse);
  assert.equal(picked.length, 5);
  assert.equal(count(picked, "FP_B737_DIC_2026"), 0);
});
