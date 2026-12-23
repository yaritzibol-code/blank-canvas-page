const STOP = new Set([
  "the",
  "a",
  "an",
  "of",
  "to",
  "in",
  "on",
  "for",
  "and",
  "or",
  "is",
  "are",
  "was",
  "were",
  "do",
  "did",
  "does",
  "you",
  "your",
  "me",
  "my",
  "i",
  "it",
  "that",
  "this",
  "what",
  "how",
  "tell",
  "about",
  "have",
  "has",
  "would",
  "can",
  "be",
  "as",
  "at",
  "with",
  "when",
  "where",
]);

function keywords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z\s']/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

export function matchQuestion(texto: string, questions: { en: string }[], desde = -1): number {
  const dichas = new Set(keywords(texto));
  let mejor = -1;
  let mejorPeso = 0;
  for (let i = Math.max(0, desde); i < questions.length; i++) {
    const claves = [...new Set(keywords(questions[i]!.en))];
    const hits = claves.filter((k) => dichas.has(k)).length;
    if (!hits || hits < Math.min(2, claves.length)) continue;
    const score = hits / claves.length;
    if (score < (i <= desde + 1 ? 0.5 : 0.8)) continue;
    if (score * hits > mejorPeso) {
      mejorPeso = score * hits;
      mejor = i;
    }
  }
  return mejor;
}
