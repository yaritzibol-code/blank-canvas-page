import type { BankQuestion } from "./store/types";
import { E190_ENERO_2027, E190_ENERO_2027_TOTAL } from "./store/aeromexico-meta";
import figures from "../components/banco/e190-figures.json";
import { z } from "zod";

const manual = z.enum(["AFH4", "AFH5", "AFH16", "AWH", "IPH", "RMH"]);
const slug = z.enum([
  "aerodinamica",
  "aeronaves-motores",
  "meteorologia",
  "navegacion",
  "factores-humanos",
]);
const text = (max: number) => z.string().trim().min(1).max(max);
const packSchema = z.object({
  questionCount: z.literal(E190_ENERO_2027_TOTAL),
  questions: z
    .array(
      z.object({
        id: z.string().regex(/^fp-e190-2027-p(0[1-9]|[1-7][0-9]|8[0-4])-q(0[1-9]|[1-9][0-9])$/),
        fuente: z.literal(E190_ENERO_2027),
        materia: slug,
        text: text(2000),
        options: z.array(text(900)).length(3),
        correctIndex: z.number().int().min(0).max(2),
        correctAnswer: text(900),
        explanation: text(3000),
        cite: text(850),
        evidence: z.object({
          manual,
          file: text(200),
          pdfPage: z.number().int().positive(),
          excerpt: text(350),
        }),
        assetsBeforeAnswer: z.array(z.never()).length(0),
        assetsAfterAnswer: z.array(z.string().regex(/^assets\/faa-[a-z0-9-]+\.png$/)).max(3),
      }),
    )
    .length(E190_ENERO_2027_TOTAL),
});

export type EneroQuestion = Omit<BankQuestion, "createdAt" | "updatedAt">;

export function parseE190Pack(raw: string): EneroQuestion[] {
  const { questions } = packSchema.parse(JSON.parse(raw));
  const seen = new Set<string>();
  const pages = new Set<string>();
  let links = 0;
  const rows = questions.map((q): EneroQuestion => {
    if (
      seen.has(q.id) ||
      new Set(q.options).size !== q.options.length ||
      q.options[q.correctIndex] !== q.correctAnswer
    ) {
      throw new Error(`Comprueba el ID y la clave de ${q.id}.`);
    }
    seen.add(q.id);
    pages.add(q.id.split("-")[3]!);
    const keys = q.assetsAfterAnswer.map((path) => path.slice(7, -4));
    if (
      keys.some((key) => !Object.prototype.hasOwnProperty.call(figures, key)) ||
      new Set(keys).size !== keys.length
    ) {
      throw new Error(`Comprueba las figuras de ${q.id}.`);
    }
    links += keys.length;
    return {
      id: q.id,
      materia: q.materia,
      fuente: q.fuente,
      text: q.text,
      options: q.options,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      cite: q.cite,
      eneroEvidence: {
        manual: q.evidence.file,
        pdfPage: q.evidence.pdfPage,
        excerpt: q.evidence.excerpt,
        figures: keys,
      },
      status: "publicada",
      source: "import",
    };
  });
  if (pages.size !== 84 || links !== 42) {
    throw new Error("El paquete debe cubrir 84 páginas y conservar sus 42 vínculos a figuras.");
  }
  return rows;
}

/** No tocar IDs históricos ni sobrescribir ninguna corrección editorial en un reintento. */
export function classifyE190Import(
  incoming: readonly EneroQuestion[],
  existing: readonly { id: string; data: BankQuestion }[],
): "new" | "already-loaded" {
  if (existing.length === 0) return "new";
  const expected = new Set(incoming.map((q) => q.id));
  if (
    existing.length !== expected.size ||
    !existing.every(
      ({ id, data }) => expected.has(id) && data.id === id && data.fuente === E190_ENERO_2027,
    )
  ) {
    throw new Error("Hay una carga parcial o IDs incompatibles. No se modificó el banco.");
  }
  return "already-loaded";
}
