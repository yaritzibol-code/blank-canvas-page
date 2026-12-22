import { icaoGlobal, icaoOverall, type IcaoSkill } from "./icao";

export interface DebriefTurn {
  role: "examiner" | "candidate";
  text: string;
}

export interface DebriefCorreccion {
  dijiste: string;
  mejor: string;
  porque: string;
}

export interface DebriefArea {
  skill: IcaoSkill;
  comentario: string;
  ejemplo?: string;
}

export interface DebriefVocabulario {
  en: string;
  es: string;
  uso: string;
}

export interface DebriefEvidencia {
  item: number;
  cita: string;
}

export interface DebriefNivelArea {
  skill: IcaoSkill;
  nivel: number | null;
  motivo: string;
  evidencias: DebriefEvidencia[];
  paraSubir: string;
}

export type CumplioItem = "si" | "parcial" | "no" | "sin_respuesta" | "no_evaluable";

export interface DebriefItem {
  n: number;
  transcripcion: string;
  cumplio: CumplioItem;
  logrado: string[];
  falto: string[];
  consigna?: string;
  oiste?: string;
}

export type MotivoNoEvaluable = "muestra" | "tecnico";

export type ConfianzaDebrief = "alta" | "media" | "baja";

export interface RtariDebrief {
  niveles: Partial<Record<IcaoSkill, number>>;
  veredicto: string;
  fortalezas: string[];
  areas: DebriefArea[];
  correcciones: DebriefCorreccion[];
  vocabulario: DebriefVocabulario[];
  siguientes: string[];
  muestraCorta: boolean;
  version?: number;
  conAudio?: boolean;
  confianza?: ConfianzaDebrief;
  evaluadores?: number;
  detalle?: DebriefNivelArea[];
  items?: DebriefItem[];
  noEvaluable?: { motivo: MotivoNoEvaluable; mensaje: string };
}

export function nivelGlobalDe(debrief: RtariDebrief | null | undefined): number | null {
  if (!debrief || debrief.noEvaluable) return null;
  return (debrief.version ?? 1) >= 2 ? icaoGlobal(debrief.niveles) : icaoOverall(debrief.niveles);
}

export function rubricaAnterior(debrief: RtariDebrief | null | undefined): boolean {
  return !!debrief && (debrief.version ?? 1) < 2;
}
