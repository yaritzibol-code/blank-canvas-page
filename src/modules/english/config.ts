/**
 * Configuración de la sección EXERCISES del módulo INGLÉS.
 *
 * Valores iniciales propuestos (ajustables tras pruebas internas):
 *  - Practice: 10 preguntas por sesión, nivel elegido, sin presión de tiempo.
 *  - Exam: 5 minutos por ejercicio, progresión fija Level 1 → Level 5 (no
 *    adaptativa), sin retroalimentación ni regreso a preguntas anteriores.
 *  - Full Mock Test: los cinco ejercicios en una sola sesión de 18 minutos.
 */
import type { FPIconName } from "@/components/ui/fp-icon";
import type { EnglishExerciseId, EnglishLevel } from "./types";

export const ENGLISH_LEVELS: { n: EnglishLevel; cefr: string; summary: string }[] = [
  {
    n: 1,
    cefr: "B1",
    summary: "Intermediate English. Frequent vocabulary, common structures and simple texts.",
  },
  { n: 2, cefr: "B1+", summary: "Wider vocabulary, longer sentences and intermediate grammar." },
  {
    n: 3,
    cefr: "B2",
    summary: "Upper-intermediate. More complex texts, varied vocabulary and elaborate structures.",
  },
  {
    n: 4,
    cefr: "B2+",
    summary: "Greater precision, less frequent vocabulary, idioms and complex structures.",
  },
  {
    n: 5,
    cefr: "C1",
    summary: "Advanced. Wide vocabulary, sophisticated expressions and subtle meaning.",
  },
];

export interface EnglishExerciseDef {
  id: EnglishExerciseId;
  name: string;
  skill: string;
  description: string;
  /** Instrucción por defecto de cada reactivo. */
  instruction: string;
  icon: FPIconName;
  practiceItems: number;
  examSec: number;
  /** Reactivos del examen por nivel (Level 1 → 5). */
  examPerLevel: [number, number, number, number, number];
  levelNotes: [string, string, string, string, string];
}

export const ENGLISH_EXERCISES: EnglishExerciseDef[] = [
  {
    id: "atc",
    name: "ATC Listening",
    skill: "Radio comprehension",
    description:
      "Listen to an ATC transmission and pick the written message that matches it exactly: callsigns, levels, headings, runways and frequencies.",
    instruction: "Select the transmission you heard.",
    icon: "headset",
    practiceItems: 10,
    examSec: 5 * 60,
    examPerLevel: [2, 2, 2, 1, 1],
    levelNotes: [
      "Short messages, moderate speed, simple instructions and few data per transmission.",
      "Longer messages combining two instructions and simple changes in numbers or directions.",
      "Several consecutive data, faster speech and more similar distractors.",
      "Long messages, several instructions and options with more than one change.",
      "Fast, complex transmissions with multiple critical data and near-identical options.",
    ],
  },
  {
    id: "completion",
    name: "Sentence Completion",
    skill: "Grammar & structure",
    description:
      "Complete each sentence with the word or expression that fits best, considering meaning, tense, structure and context.",
    instruction: "Choose the option that best completes the sentence.",
    icon: "edit",
    practiceItems: 10,
    examSec: 5 * 60,
    examPerLevel: [2, 2, 2, 2, 2],
    levelNotes: [
      "Basic tenses, frequent prepositions, articles and simple structures.",
      "Present perfect, past continuous, comparatives, modals and common connectors.",
      "Conditionals, passive voice, reported speech and subordinate clauses.",
      "Complex structures, tense combinations, phrasal verbs and less frequent expressions.",
      "Inversions, advanced conditionals, sophisticated connectors and advanced constructions.",
    ],
  },
  {
    id: "definitions",
    name: "Definitions",
    skill: "Vocabulary comprehension",
    description: "Read a definition in English and choose the word that matches it exactly.",
    instruction: "Choose the word that matches the definition.",
    icon: "book",
    practiceItems: 10,
    examSec: 5 * 60,
    examPerLevel: [2, 2, 2, 2, 2],
    levelNotes: [
      "Direct definitions and frequent vocabulary.",
      "Intermediate vocabulary and definitions with a little more context.",
      "Academic and professional words with more elaborate definitions.",
      "Advanced vocabulary and words with close meanings.",
      "C1 vocabulary, shades of meaning and definitions that require precise comprehension.",
    ],
  },
  {
    id: "grouping",
    name: "Word Grouping",
    skill: "Semantic relations",
    description:
      "Identify how words are related — categories, synonyms, antonyms or functions — and pick the one that belongs to the group.",
    instruction: "Which word belongs to the same group?",
    icon: "grid",
    practiceItems: 10,
    examSec: 5 * 60,
    examPerLevel: [2, 2, 2, 2, 2],
    levelNotes: [
      "Obvious categories and frequent vocabulary.",
      "Functional associations and intermediate vocabulary groups.",
      "Synonyms, antonyms and less obvious semantic relations.",
      "Advanced vocabulary and relations that require interpreting context.",
      "Abstract associations, shades of meaning and C1 vocabulary.",
    ],
  },
  {
    id: "spelling",
    name: "Spelling",
    skill: "Written accuracy",
    description:
      "Spot the correctly spelled word among four look-alikes: missing, doubled or swapped letters and tricky endings. American English.",
    instruction: "Choose the correctly spelled word.",
    icon: "pencil",
    practiceItems: 10,
    examSec: 5 * 60,
    examPerLevel: [2, 2, 2, 2, 2],
    levelNotes: [
      "Frequent words and obvious spelling errors.",
      "Medium-length words and less visible errors.",
      "Academic and professional vocabulary.",
      "Long words, complex endings and difficult letter combinations.",
      "Advanced, less frequent vocabulary and very subtle errors.",
    ],
  },
];

export const ENGLISH_EXERCISE_MAP = Object.fromEntries(
  ENGLISH_EXERCISES.map((e) => [e.id, e]),
) as Record<EnglishExerciseId, EnglishExerciseDef>;

/** Full Mock Test: los cinco ejercicios, un reactivo por nivel en cada uno. */
export const ENGLISH_MOCK = {
  totalSec: 18 * 60,
  perExercise: [1, 1, 1, 1, 1] as [number, number, number, number, number],
  order: ["atc", "completion", "definitions", "grouping", "spelling"] as EnglishExerciseId[],
};

/** ATC Listening: reproducciones disponibles por nivel. */
export const ATC_PLAYS: Record<"practice" | "exam", [number, number, number, number, number]> = {
  practice: [3, 3, 3, 2, 2],
  exam: [2, 2, 2, 2, 1],
};

/** ATC Listening: velocidad de habla (rate de la síntesis de voz) por nivel. */
export const ATC_RATE: [number, number, number, number, number] = [0.86, 0.94, 1.0, 1.06, 1.14];
