import type { DebriefTurn, MotivoNoEvaluable } from "./debrief";

const MIN_PALABRAS = 60;
const MIN_RESPUESTAS = 3;
const PALABRAS_RESPUESTA = 6;
const MAX_PALABRAS_POR_SEGUNDO = 6.5;

const RESPUESTAS_CORTAS_VALIDAS = new Set([
  "yes",
  "no",
  "yes sir",
  "no sir",
  "yes maam",
  "correct",
  "affirm",
  "affirmative",
  "negative",
  "say again",
  "say again please",
  "please repeat",
  "can you repeat",
  "can you repeat please",
  "could you repeat",
  "could you repeat please",
  "can you repeat the question",
  "could you repeat the question",
  "could you repeat the question please",
  "repeat the question please",
  "sorry",
  "pardon",
  "excuse me",
]);

const COLGANTES = new Set(
  "a an and as at because but by for from had has have i if in into is it its like my of on or our so some than that the their then there this to um uh umm uhm was we well were what when where which while who with would your".split(
    " ",
  ),
);

export function palabras(texto: string): string[] {
  return (
    texto
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[’']/g, "")
      .match(/[a-z0-9]+/g) ?? []
  );
}

export function esEco(texto: string, sinodal: string): boolean {
  const t = palabras(texto);
  if (t.length === 0 || t.length > 8) return false;
  if (RESPUESTAS_CORTAS_VALIDAS.has(t.join(" "))) return false;
  const s = palabras(sinodal);
  if (s.length < t.length) return false;
  for (let i = 0; i + t.length <= s.length; i++) {
    if (t.every((w, k) => s[i + k] === w)) return true;
  }
  return false;
}

export function textoImposible(texto: string, duracionMs: number): boolean {
  if (!Number.isFinite(duracionMs) || duracionMs <= 0) return false;
  const n = palabras(texto).length;
  return n >= 5 && n / (duracionMs / 1000) > MAX_PALABRAS_POR_SEGUNDO;
}

export function quedoAMedias(texto: string): boolean {
  const limpio = texto.trim();
  if (/(\.\.\.|…|-|—|,)$/.test(limpio)) return true;
  if (/[.!?]$/.test(limpio) && palabras(limpio).length > 2) return false;
  const ultima = palabras(limpio).at(-1);
  return ultima !== undefined && COLGANTES.has(ultima);
}

export interface MuestraRtari {
  apta: boolean;
  motivo?: MotivoNoEvaluable;
  palabras: number;
  respuestas: number;
  ecos: number;
}

export function evaluarMuestra(turns: DebriefTurn[], ecosDescartados = 0): MuestraRtari {
  let ultimoSinodal = "";
  let ecos = 0;
  let total = 0;
  let respuestas = 0;
  let turnosAlumno = 0;
  for (const t of turns) {
    if (t.role === "examiner") {
      ultimoSinodal = t.text;
      continue;
    }
    turnosAlumno++;
    if (esEco(t.text, ultimoSinodal)) {
      ecos++;
      continue;
    }
    const n = palabras(t.text).length;
    total += n;
    if (n >= PALABRAS_RESPUESTA) respuestas++;
  }
  const base = { palabras: total, respuestas, ecos };
  const ecosTotales = ecos + ecosDescartados;
  if (ecosTotales >= 5 && ecosTotales > respuestas && ecos / Math.max(1, turnosAlumno) >= 0.25)
    return { ...base, apta: false, motivo: "tecnico" };
  if (ecosDescartados >= 8 && ecosDescartados > respuestas * 2)
    return { ...base, apta: false, motivo: "tecnico" };
  if (total < MIN_PALABRAS || respuestas < MIN_RESPUESTAS)
    return { ...base, apta: false, motivo: "muestra" };
  return { ...base, apta: true };
}

export const MENSAJE_NO_EVALUABLE: Record<MotivoNoEvaluable, string> = {
  muestra:
    "Hablaste muy poco para darte un nivel. Contesta al menos tres preguntas con dos o tres oraciones cada una y vuelve a intentarlo.",
  tecnico:
    "El micrófono estuvo captando la voz del sinodal o ruido, así que calificarte sería injusto. Usa audífonos y vuelve a intentarlo.",
};

export const MENSAJE_EXAMEN_NO_EVALUABLE: Record<MotivoNoEvaluable, string> = {
  muestra:
    "Contestaste muy pocos ítems en voz alta para darte un nivel. Hacen falta al menos ocho respuestas con voz, y mientras más completas mejor.",
  tecnico:
    "Se perdieron varias de tus grabaciones, así que calificarte sería injusto. Revisa tu conexión y vuelve a intentarlo.",
};
