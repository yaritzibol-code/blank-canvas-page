/**
 * Sesión mixta de Aeroméxico: reparte la cantidad elegida entre la guía nueva
 * (Enero 2027) y la anterior (Noviembre 2026). Sin imports para poder probarse
 * directo con `node --test`; los códigos coinciden con `E190_ENERO_2027` y
 * `LA_OFICIAL_FUENTE`.
 */
export const MIX_ENERO = "FP_E190_2027";
export const MIX_NOVIEMBRE = "LAOF";
/** Solo las dos ediciones E190 se pueden mezclar; el Boeing 737 va aparte. */
const MIX_ALLOWED: readonly string[] = [MIX_ENERO, MIX_NOVIEMBRE];

export interface MixPart {
  fuente: string;
  qty: number;
}

/** `"FP_E190_2027:30,LAOF:20"` → partes válidas (códigos permitidos, qty > 0). */
export function parseMix(raw?: string): MixPart[] {
  if (!raw) return [];
  const out: MixPart[] = [];
  for (const chunk of raw.split(",")) {
    const [fuente = "", n = ""] = chunk.trim().split(":");
    const qty = Number(n);
    if (!MIX_ALLOWED.includes(fuente) || !Number.isInteger(qty) || qty < 1) continue;
    if (out.some((p) => p.fuente === fuente)) continue;
    out.push({ fuente, qty });
  }
  return out;
}

export function formatMix(parts: readonly MixPart[]): string {
  return parts
    .filter((p) => p.qty > 0)
    .map((p) => `${p.fuente}:${p.qty}`)
    .join(",");
}

/**
 * Reparte `total` entre las dos guías respetando lo que hay en cada una.
 * `eneroDeseadas` es lo que pidió la alumna para la guía nueva (sin definir =
 * mitad y mitad); se ajusta al rango posible y el resto va a la anterior.
 */
export function splitMix(
  total: number,
  eneroDisponibles: number,
  noviembreDisponibles: number,
  eneroDeseadas?: number,
): { total: number; enero: number; noviembre: number; min: number; max: number } {
  const tope = Math.max(0, Math.min(Math.floor(total) || 0, eneroDisponibles + noviembreDisponibles));
  const min = Math.max(0, tope - noviembreDisponibles);
  const max = Math.min(tope, eneroDisponibles);
  const deseadas = eneroDeseadas ?? Math.round(tope / 2);
  const enero = Math.min(Math.max(Math.floor(deseadas), min), max);
  return { total: tope, enero, noviembre: tope - enero, min, max };
}

/** Toma al azar la cuota de cada guía (o lo que haya) y mezcla el resultado. */
export function pickMix<T extends { fuente?: string }>(
  pool: readonly T[],
  parts: readonly MixPart[],
  shuffle: (items: T[]) => T[],
): T[] {
  const picked = parts.flatMap((part) =>
    shuffle(pool.filter((q) => q.fuente === part.fuente)).slice(0, part.qty),
  );
  return shuffle(picked);
}
