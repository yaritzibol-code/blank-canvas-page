/**
 * Emociones de Yaris.
 *
 * El modelo empieza cada respuesta con su emoción entre corchetes, por ejemplo
 * `[explica]`. El cliente quita esa marca del texto y la usa para reproducir el
 * video de Yaris con esa expresión. Las marcas `[[guia:id]]` (doble corchete)
 * no se tocan aquí.
 */

export const YARIS_EMOTIONS = [
  "neutra",
  "sonrie",
  "guina",
  "piensa",
  "explica",
  "determinada",
] as const;
export type YarisEmotion = (typeof YARIS_EMOTIONS)[number];

/** Variantes que el modelo podría escribir (acentos, sinónimos). */
const ALIASES: Record<string, YarisEmotion> = {
  neutra: "neutra",
  neutral: "neutra",
  sonrie: "sonrie",
  sonrisa: "sonrie",
  feliz: "sonrie",
  alegre: "sonrie",
  guina: "guina",
  guino: "guina",
  complice: "guina",
  piensa: "piensa",
  pensando: "piensa",
  pensativa: "piensa",
  explica: "explica",
  explicando: "explica",
  determinada: "determinada",
  animo: "determinada",
  motivada: "determinada",
  firme: "determinada",
};

/** Convierte lo que venga entre corchetes en una emoción conocida, o null. */
export function normalizeEmotion(raw: string | null | undefined): YarisEmotion | null {
  if (!raw) return null;
  const key = raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]/g, "");
  return ALIASES[key] ?? null;
}

// Una marca de emoción es `[palabra]` sin otro corchete pegado (para no tocar `[[guia:x]]`).
const TAG_RE = /(^|[^[])\[\s*([A-Za-zÁÉÍÓÚáéíóúÑñ]{3,14})\s*\](?!\])/g;

/** Quita todas las marcas de emoción del texto y devuelve la primera encontrada. */
export function extractEmotion(text: string): { emotion: YarisEmotion | null; text: string } {
  let emotion: YarisEmotion | null = null;
  const clean = text.replace(TAG_RE, (whole, pre: string, word: string) => {
    const e = normalizeEmotion(word);
    if (!e) return whole;
    emotion ??= e;
    return pre;
  });
  return { emotion, text: emotion ? clean.replace(/^\s+/, "") : text };
}

/**
 * Filtro para streaming: retiene el inicio del texto hasta saber si es una
 * marca de emoción; si lo es, avisa con `onEmotion` y no la muestra.
 */
export function createEmotionStreamFilter(onEmotion: (e: YarisEmotion) => void) {
  let resolved = false;
  let head = "";
  return {
    push(chunk: string): string {
      if (resolved) return chunk;
      head += chunk;
      const m = /^\s*\[([^\]\n]{0,24})\]\s*/.exec(head);
      if (m) {
        resolved = true;
        const e = normalizeEmotion(m[1]);
        if (!e) return head;
        onEmotion(e);
        return head.slice(m[0].length);
      }
      // Todavía puede ser el principio de una marca: esperar más texto.
      if (/^\s*(\[[^\]\n]{0,24})?$/.test(head)) return "";
      resolved = true;
      return head;
    },
    flush(): string {
      if (resolved) return "";
      resolved = true;
      return head;
    },
  };
}

/** Instrucción para el system prompt (servidor). */
export const YARIS_EMOTION_PROMPT =
  "EMOCIÓN (obligatorio): empieza SIEMPRE tu respuesta con tu emoción entre corchetes, sola y en la primera línea, " +
  "y después el texto normal. Usa exactamente una de estas: " +
  "[sonrie] saludar, felicitar o una respuesta alegre; " +
  "[guina] confirmar un acierto o dar un tip cómplice; " +
  "[explica] explicar un concepto, dar pasos o instrucciones; " +
  "[piensa] cuando la duda es ambigua, analizas opciones o haces preguntas guía; " +
  "[determinada] animar tras un error, motivar a seguir o antes de un examen; " +
  "[neutra] respuestas breves o informativas sin emoción particular. " +
  "No escribas ninguna otra marca entre corchetes simples ni expliques la emoción.";

/**
 * Video con alfa "apilado" (512x1024): arriba el color premultiplicado,
 * abajo la máscara. `YarisFace` lo compone en WebGL, así funciona igual en
 * iPhone (Safari no reproduce WebM con transparencia).
 */
export function yarisVideo(e: YarisEmotion): string {
  return `/yaris/${e}-alpha.mp4`;
}
export function yarisPoster(e: YarisEmotion): string {
  return `/yaris/${e}.webp`;
}
export function yarisFace(e: YarisEmotion): string {
  return `/yaris/${e}-cara.webp`;
}
