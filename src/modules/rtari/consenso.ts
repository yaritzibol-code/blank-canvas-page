import { palabras } from "./calidad";
import type {
  ConfianzaDebrief,
  DebriefCorreccion,
  DebriefItem,
  DebriefNivelArea,
  DebriefVocabulario,
  RtariDebrief,
} from "./debrief";
import { ICAO_NIVEL_OPERACIONAL, ICAO_SKILLS, icaoGlobal, icaoLevel, type IcaoSkill } from "./icao";

export interface Calificacion {
  areas: DebriefNivelArea[];
  items: DebriefItem[];
  resumen: string;
  fortalezas: string[];
  correcciones: DebriefCorreccion[];
  vocabulario: DebriefVocabulario[];
  siguientes: string[];
}

const IDS = ICAO_SKILLS.map((s) => s.id);
const CUMPLIO = ["si", "parcial", "no", "sin_respuesta", "no_evaluable"] as const;

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const lista = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : [];
const textos = (v: unknown, max: number, largo = 400): string[] =>
  Array.isArray(v)
    ? v
        .map((x) => txt(x, largo))
        .filter(Boolean)
        .slice(0, max)
    : [];

export function citaValida(cita: string, fuentes: string[]): boolean {
  const c = palabras(cita);
  if (c.length === 0) return false;
  return fuentes.some((f) => {
    const p = palabras(f);
    if (p.length < c.length) return false;
    for (let i = 0; i + c.length <= p.length; i++) {
      let ok = 0;
      for (let k = 0; k < c.length; k++) if (p[i + k] === c[k]) ok++;
      if (ok / c.length >= (c.length < 4 ? 1 : 0.8)) return true;
    }
    return false;
  });
}

export function citaCercana(cita: string, fuentes: string[]): boolean {
  const c = palabras(cita);
  if (c.length === 0) return false;
  return fuentes.some((f) => {
    const p = new Set(palabras(f));
    return c.filter((w) => p.has(w)).length / c.length >= 0.6;
  });
}

export function sinMencionDeNivel(texto: string): string {
  return texto
    .split(/(?<=[.!?])\s+/)
    .filter((o) => !/\b(nivel|level)\s*(oaci\s*)?([1-6]|uno|dos|tres|cuatro|cinco|seis)\b/i.test(o))
    .join(" ")
    .trim();
}

function leerJson(raw: string): Record<string, unknown> | null {
  const a = raw.indexOf("{");
  const z = raw.lastIndexOf("}");
  if (a === -1 || z <= a) return null;
  try {
    return JSON.parse(raw.slice(a, z + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function leerAreas(
  v: unknown,
  fuentes: string[],
  valida: (cita: string, fuentes: string[]) => boolean,
): DebriefNivelArea[] {
  return IDS.map((id): DebriefNivelArea => {
    const x = lista(v).find((r) => r.skill === id);
    const n = Number(x?.nivel);
    const evidencias = lista(x?.evidencias)
      .map((e) => ({ item: Math.round(Number(e.item)) || 0, cita: txt(e.cita, 300) }))
      .filter((e) => valida(e.cita, fuentes))
      .slice(0, 4);
    const conNivel =
      x?.nivel !== null && Number.isInteger(n) && n >= 1 && n <= 6 && evidencias.length > 0;
    return {
      skill: id,
      nivel: conNivel ? n : null,
      motivo: sinMencionDeNivel(txt(x?.motivo, 700)),
      evidencias,
      paraSubir: sinMencionDeNivel(txt(x?.para_subir, 400)),
    };
  });
}

export function leerSegunda(raw: string, primera: Calificacion): Calificacion | null {
  const d = leerJson(raw);
  if (!d) return null;
  const areas = leerAreas(
    d.areas,
    primera.items.map((i) => i.transcripcion),
    citaCercana,
  );
  return areas.every((x) => x.nivel === null) ? null : { ...primera, areas };
}

export function leerCalificacion(raw: string, transcripcion: string[] = []): Calificacion | null {
  const d = leerJson(raw);
  if (!d) return null;
  const items: DebriefItem[] = lista(d.items)
    .map((x) => ({
      n: Math.round(Number(x.n)),
      transcripcion: txt(x.transcripcion, 3000),
      cumplio: (CUMPLIO as readonly string[]).includes(String(x.cumplio))
        ? (x.cumplio as DebriefItem["cumplio"])
        : "no_evaluable",
      logrado: textos(x.logrado, 8, 240),
      falto: textos(x.falto, 8, 240),
    }))
    .filter((x) => Number.isFinite(x.n) && x.n > 0);
  const fuentes = [...items.map((i) => i.transcripcion), ...transcripcion];

  const areas = leerAreas(d.areas, fuentes, citaValida);
  if (areas.every((x) => x.nivel === null) && items.length === 0) return null;

  return {
    areas,
    items,
    resumen: sinMencionDeNivel(txt(d.resumen, 900)),
    fortalezas: textos(d.fortalezas, 4).map(sinMencionDeNivel).filter(Boolean),
    correcciones: lista(d.correcciones)
      .map((c) => ({
        dijiste: txt(c.dijiste, 300),
        mejor: txt(c.mejor, 300),
        porque: txt(c.porque, 300),
      }))
      .filter((c) => c.mejor && citaValida(c.dijiste, fuentes))
      .slice(0, 6),
    vocabulario: lista(d.vocabulario)
      .map((v) => ({ en: txt(v.en, 120), es: txt(v.es, 120), uso: txt(v.uso, 300) }))
      .filter((v) => v.en)
      .slice(0, 5),
    siguientes: textos(d.siguientes, 4).map(sinMencionDeNivel).filter(Boolean),
  };
}

const nivelDe = (c: Calificacion, id: IcaoSkill) =>
  c.areas.find((a) => a.skill === id)?.nivel ?? null;

export function necesitaDesempate(a: Calificacion, b: Calificacion): boolean {
  return IDS.some((id) => {
    const x = nivelDe(a, id);
    const y = nivelDe(b, id);
    if ((x === null) !== (y === null)) return true;
    if (x === null || y === null) return false;
    const cruza = x < ICAO_NIVEL_OPERACIONAL !== y < ICAO_NIVEL_OPERACIONAL;
    return cruza || Math.abs(x - y) >= 2;
  });
}

export function nivelAcordado(valores: (number | null)[]): number | null {
  const v = valores.filter((x): x is number => x !== null).sort((a, b) => a - b);
  if (v.length * 2 <= valores.length) return null;
  if (v.length <= 2) return v[0]!;
  return v[Math.floor((v.length - 1) / 2)]!;
}

function enumerar(xs: string[]): string {
  return xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} y ${xs.at(-1)}`;
}

export function redactarVeredicto(niveles: Partial<Record<IcaoSkill, number>>): string {
  const global = icaoGlobal(niveles);
  const nombre = (id: IcaoSkill) => ICAO_SKILLS.find((s) => s.id === id)!.nombre;
  if (global === null) {
    const faltan = IDS.filter((id) => typeof niveles[id] !== "number");
    return `No hay nivel global porque faltó evidencia para calificar ${enumerar(faltan.map(nombre))}. El nivel global de la OACI necesita las seis áreas.`;
  }
  const frenan = IDS.filter((id) => niveles[id] === global);
  const def = icaoLevel(global);
  if (global >= ICAO_NIVEL_OPERACIONAL) {
    return frenan.length === IDS.length
      ? `Nivel ${global}, ${def.nombre.toLowerCase()}. Las seis áreas quedaron parejas.`
      : `Nivel ${global}, ${def.nombre.toLowerCase()}. Lo define ${enumerar(frenan.map(nombre))}, ${frenan.length === 1 ? "tu área más baja" : "tus áreas más bajas"}.`;
  }
  const debajo = IDS.filter((id) => (niveles[id] ?? 0) < ICAO_NIVEL_OPERACIONAL);
  const resto = IDS.length - debajo.length;
  return `Nivel ${global}, ${def.nombre.toLowerCase()}. Te ${debajo.length === 1 ? "falta" : "faltan"} para el 4: ${enumerar(debajo.map(nombre))}.${resto > 0 ? ` ${resto === 1 ? "La otra área sí llega" : `Las otras ${resto} sí llegan`} al nivel operacional.` : ""}`;
}

export function combinar(
  calificaciones: Calificacion[],
  opts: { conAudio: boolean; version: number },
): RtariDebrief {
  const n = calificaciones.length;
  const niveles: Partial<Record<IcaoSkill, number>> = {};
  let maxDif = 0;
  const elegidos = IDS.map((id): DebriefNivelArea => {
    const vals = calificaciones.map((c) => nivelDe(c, id));
    const nivel = nivelAcordado(vals);
    const nums = vals.filter((v): v is number => v !== null);
    if (nums.length > 1) maxDif = Math.max(maxDif, Math.max(...nums) - Math.min(...nums));
    if (nivel !== null) niveles[id] = nivel;
    const fuente =
      calificaciones
        .map((c) => c.areas.find((a) => a.skill === id)!)
        .find((a) => a.nivel === nivel) ?? calificaciones[0]!.areas.find((a) => a.skill === id)!;
    return { ...fuente, nivel };
  });
  const distancia = (c: Calificacion) =>
    IDS.reduce((acc, id) => acc + Math.abs((nivelDe(c, id) ?? 0) - (niveles[id] ?? 0)), 0);
  const base = [...calificaciones].sort((a, b) => distancia(a) - distancia(b))[0]!;
  const confianza: ConfianzaDebrief =
    n === 1 ? "media" : maxDif === 0 ? "alta" : maxDif === 1 ? "media" : "baja";
  const veredicto = [redactarVeredicto(niveles), base.resumen].filter(Boolean).join(" ");
  return {
    version: opts.version,
    conAudio: opts.conAudio,
    evaluadores: n,
    confianza,
    niveles,
    veredicto,
    fortalezas: base.fortalezas,
    areas: elegidos
      .filter((a) => a.nivel !== null && a.nivel < 5 && a.motivo)
      .sort((a, b) => a.nivel! - b.nivel!)
      .map((a) => ({
        skill: a.skill,
        comentario: [a.motivo, a.paraSubir].filter(Boolean).join(" "),
        ...(a.evidencias[0] ? { ejemplo: a.evidencias[0].cita } : {}),
      })),
    detalle: elegidos,
    items: base.items,
    correcciones: base.correcciones,
    vocabulario: base.vocabulario,
    siguientes: base.siguientes,
    muestraCorta: false,
  };
}
