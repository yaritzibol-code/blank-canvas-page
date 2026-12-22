export const EXAMEN_COLECCION = "rtari_examen";
export const EXAMEN_TOTAL = 20;
export const EXAMEN_REPRODUCCIONES = 2;
export const EXAMEN_RESERVA_SEG = 15 * 60;

export type SeccionExamen = 1 | 2 | 3;

export interface SeccionExamenDef {
  n: SeccionExamen;
  nombre: string;
  en: string;
  items: number;
  descripcion: string;
}

export const EXAMEN_SECCIONES: SeccionExamenDef[] = [
  {
    n: 1,
    nombre: "Comprensión auditiva",
    en: "Listening",
    items: 8,
    descripcion:
      "Ocho mensajes de radio, rutinarios y no rutinarios. Los explicas con tus palabras.",
  },
  {
    n: 2,
    nombre: "Imágenes y opinión",
    en: "Pictures",
    items: 6,
    descripcion: "Dos imágenes con tres preguntas cada una: describir, deducir y opinar.",
  },
  {
    n: 3,
    nombre: "Situaciones operacionales",
    en: "Situations",
    items: 6,
    descripcion:
      "Dos situaciones: reportas, respondes a algo inesperado y resuelves un malentendido.",
  },
];

export interface PreguntaAudio {
  texto: string;
  audio: string;
}

export type IntroExamen = Record<"s1" | "s2" | "s3", PreguntaAudio>;

export interface ItemPublico {
  id: string;
  n: number;
  seccion: SeccionExamen;
  bloque: string;
  parte: number;
  partes: number;
  radio?: { audio: string; real: boolean; reproducciones: number };
  pregunta: { texto: string; audio: string | null };
  imagen?: string;
  indicativo?: string;
  tarjeta?: string[];
  datos?: string[];
  prepSeg: number;
  respSeg: number;
}

export interface ExamenPublico {
  version: number;
  intro: IntroExamen;
  items: ItemPublico[];
}

export function bloqueDe(itemId: string): string {
  return itemId.startsWith("atc:") ? itemId : itemId.split(":")[0]!;
}
