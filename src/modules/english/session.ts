/**
 * Armado de sesiones de la sección EXERCISES (Practice, Exam y Full Mock Test).
 *
 * - Practice: 10 reactivos del nivel elegido, mezclados por seed y evitando,
 *   cuando el banco lo permite, los reactivos vistos en la sesión anterior.
 * - Exam: progresión predeterminada Level 1 → Level 5 (no adaptativa).
 * - Mock: los cinco ejercicios en secuencia, cada uno de Level 1 a Level 5.
 */
import { deriveSeed, mulberry32, shuffle } from "@/modules/compass/rng";
import { buildAtcItem } from "./atc";
import { ENGLISH_EXERCISE_MAP, ENGLISH_MOCK } from "./config";
import { COMPLETION_BANK } from "./banks/completion";
import { DEFINITIONS_BANK } from "./banks/definitions";
import { GROUPING_BANK } from "./banks/grouping";
import { SPELLING_BANK } from "./banks/spelling";
import type { EnglishBank, EnglishExerciseId, EnglishItem, EnglishLevel } from "./types";

export interface PlanItem {
  exerciseId: EnglishExerciseId;
  itemId: string;
  level: number;
  /** ATC: seed del reactivo procedural. */
  seed?: number;
}

/** Reactivo listo para mostrar, venga del banco o del generador ATC. */
export interface ResolvedItem {
  key: string;
  exerciseId: EnglishExerciseId;
  level: EnglishLevel;
  prompt: string;
  stem: string;
  options: [string, string, string, string];
  answer: number;
  explanation: string;
  example?: string;
  category: string;
  atc?: { speech: string; transcript: string };
}

const BANKS: Record<Exclude<EnglishExerciseId, "atc">, EnglishBank> = {
  completion: COMPLETION_BANK,
  definitions: DEFINITIONS_BANK,
  grouping: GROUPING_BANK,
  spelling: SPELLING_BANK,
};

export function bankFor(id: Exclude<EnglishExerciseId, "atc">): EnglishBank {
  return BANKS[id];
}

function pickFromBank(
  id: Exclude<EnglishExerciseId, "atc">,
  level: number,
  count: number,
  seed: number,
  avoid: ReadonlySet<string>,
): PlanItem[] {
  const pool = BANKS[id].filter((q) => q.level === level);
  const rng = mulberry32(seed);
  const fresh = shuffle(
    rng,
    pool.filter((q) => !avoid.has(q.id)),
  );
  const seen = shuffle(
    rng,
    pool.filter((q) => avoid.has(q.id)),
  );
  return [...fresh, ...seen].slice(0, count).map((q) => ({ exerciseId: id, itemId: q.id, level }));
}

function atcPlan(level: number, count: number, seed: number): PlanItem[] {
  return Array.from({ length: count }, (_, i) => {
    const s = deriveSeed(seed, i + level * 101);
    return { exerciseId: "atc" as const, itemId: `atc-${level}-${s}`, level, seed: s };
  });
}

function itemsFor(
  id: EnglishExerciseId,
  level: number,
  count: number,
  seed: number,
  avoid: ReadonlySet<string>,
) {
  return id === "atc" ? atcPlan(level, count, seed) : pickFromBank(id, level, count, seed, avoid);
}

export function practicePlan(
  id: EnglishExerciseId,
  level: number,
  seed: number,
  avoid: ReadonlySet<string> = new Set(),
): PlanItem[] {
  return itemsFor(id, level, ENGLISH_EXERCISE_MAP[id].practiceItems, seed, avoid);
}

export function examPlan(
  id: EnglishExerciseId,
  seed: number,
  avoid: ReadonlySet<string> = new Set(),
): PlanItem[] {
  return ENGLISH_EXERCISE_MAP[id].examPerLevel.flatMap((count, i) =>
    itemsFor(id, i + 1, count, deriveSeed(seed, i), avoid),
  );
}

export function mockPlan(seed: number, avoid: ReadonlySet<string> = new Set()): PlanItem[] {
  return ENGLISH_MOCK.order.flatMap((id, e) =>
    ENGLISH_MOCK.perExercise.flatMap((count, i) =>
      itemsFor(id, i + 1, count, deriveSeed(seed, e * 10 + i), avoid),
    ),
  );
}

export function resolveItem(p: PlanItem): ResolvedItem | null {
  const def = ENGLISH_EXERCISE_MAP[p.exerciseId];
  if (p.exerciseId === "atc") {
    const it = buildAtcItem(p.seed ?? 1, p.level as EnglishLevel);
    return {
      key: p.itemId,
      exerciseId: "atc",
      level: it.level,
      prompt: def.instruction,
      stem: "",
      options: it.options,
      answer: it.answer,
      explanation: it.explanation,
      category: "ATC phraseology",
      atc: { speech: it.speech, transcript: it.transcript },
    };
  }
  const q: EnglishItem | undefined = BANKS[p.exerciseId].find((x) => x.id === p.itemId);
  if (!q) return null;
  return {
    key: q.id,
    exerciseId: p.exerciseId,
    level: q.level,
    prompt: q.prompt ?? def.instruction,
    stem: q.stem,
    options: q.options,
    answer: q.answer,
    explanation: q.explanation,
    example: q.example,
    category: q.category,
  };
}
