import { ATC_BANK, isRealAtc, type AtcBankEntry } from "@/modules/english/atc-bank";
import { buildAtcItem } from "@/modules/english/atc";
import {
  EXAMEN_REPRODUCCIONES,
  EXAMEN_TOTAL,
  type IntroExamen,
  type ItemPublico,
  type PreguntaAudio,
  type SeccionExamen,
} from "./examen-formato";

export * from "./examen-formato";

export interface FilaConfig {
  id: "config";
  tipo: "config";
  version: number;
  intro: IntroExamen;
  rutina: PreguntaAudio;
}

export interface FilaAudio {
  id: string;
  tipo: "audio";
  audio: string;
  pregunta: PreguntaAudio;
  guion: string;
  busca: string[];
}

export interface FilaImagen {
  id: string;
  tipo: "imagen";
  imagen: string;
  escena: string;
  preguntas: (PreguntaAudio & { busca: string[] })[];
}

export interface FilaSituacion {
  id: string;
  tipo: "situacion";
  imagen: string;
  indicativo: string;
  tarjeta: string[];
  turnos: {
    instruccion: string;
    audio: string | null;
    guion: string | null;
    datos: string[];
    busca: string[];
  }[];
}

export interface BancoExamen {
  config: FilaConfig;
  audios: FilaAudio[];
  imagenes: FilaImagen[];
  situaciones: FilaSituacion[];
}

export interface ItemClave {
  n: number;
  seccion: SeccionExamen;
  tarea: string;
  contexto: string;
  busca: string[];
  oiste?: string;
}

export interface ItemExamen {
  publico: ItemPublico;
  clave: ItemClave;
}

const conAudio = (p: unknown): p is PreguntaAudio =>
  !!p &&
  typeof (p as PreguntaAudio).texto === "string" &&
  typeof (p as PreguntaAudio).audio === "string";

const textos = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

export function leerBanco(filas: unknown[]): BancoExamen | null {
  let config: FilaConfig | null = null;
  const audios: FilaAudio[] = [];
  const imagenes: FilaImagen[] = [];
  const situaciones: FilaSituacion[] = [];
  for (const f of filas) {
    if (!f || typeof f !== "object") continue;
    const x = f as Record<string, unknown>;
    if (typeof x.id !== "string") continue;
    if (x.tipo === "config") {
      const c = x as unknown as FilaConfig;
      if (
        conAudio(c.rutina) &&
        conAudio(c.intro?.s1) &&
        conAudio(c.intro?.s2) &&
        conAudio(c.intro?.s3)
      )
        config = c;
    } else if (x.tipo === "audio") {
      const a = x as unknown as FilaAudio;
      if (typeof a.audio === "string" && conAudio(a.pregunta) && a.guion && textos(a.busca))
        audios.push(a);
    } else if (x.tipo === "imagen") {
      const i = x as unknown as FilaImagen;
      if (
        typeof i.imagen === "string" &&
        Array.isArray(i.preguntas) &&
        i.preguntas.length === 3 &&
        i.preguntas.every((p) => conAudio(p) && textos(p.busca))
      )
        imagenes.push(i);
    } else if (x.tipo === "situacion") {
      const s = x as unknown as FilaSituacion;
      if (
        typeof s.indicativo === "string" &&
        textos(s.tarjeta) &&
        Array.isArray(s.turnos) &&
        s.turnos.length === 3 &&
        s.turnos.every((t) => t.instruccion && textos(t.datos) && textos(t.busca))
      )
        situaciones.push(s);
    }
  }
  if (!config || audios.length < 4 || imagenes.length < 2 || situaciones.length < 2) return null;
  return { config, audios, imagenes, situaciones };
}

function guionAtc(e: AtcBankEntry): string {
  return isRealAtc(e) ? e.transcript : buildAtcItem(e.seed, e.level).transcript;
}

const datosDe = (guion: string) => guion.split(",").length - 1;

let rutinarios: { reales: AtcBankEntry[]; grabados: AtcBankEntry[] } | null = null;
function atcUtiles() {
  if (rutinarios) return rutinarios;
  const utiles = ATC_BANK.filter(
    (e) => e.level >= 2 && e.level <= 4 && datosDe(guionAtc(e)) >= (isRealAtc(e) ? 2 : 3),
  );
  rutinarios = {
    reales: utiles.filter(isRealAtc),
    grabados: utiles.filter((e) => !isRealAtc(e)),
  };
  return rutinarios;
}

function tomar<T>(
  xs: T[],
  n: number,
  id: (x: T) => string,
  evitar: Set<string>,
  azar: () => number,
) {
  const barajar = (ys: T[]) => {
    const z = [...ys];
    for (let i = z.length - 1; i > 0; i--) {
      const j = Math.floor(azar() * (i + 1));
      [z[i], z[j]] = [z[j]!, z[i]!];
    }
    return z;
  };
  const nuevos = barajar(xs.filter((x) => !evitar.has(id(x))));
  const vistos = barajar(xs.filter((x) => evitar.has(id(x))));
  return [...nuevos, ...vistos].slice(0, n);
}

export function componerExamen(
  banco: BancoExamen,
  evitar: string[] = [],
  azar: () => number = Math.random,
): string[] {
  const visto = new Set(evitar);
  const { reales, grabados } = atcUtiles();
  const atcId = (e: AtcBankEntry) => `atc:${e.id}`;
  const rutina = [
    ...tomar(grabados, 2, atcId, visto, azar),
    ...tomar(reales, 2, atcId, visto, azar),
  ].map(atcId);
  const id = (x: { id: string }) => x.id;
  return [
    ...rutina,
    ...tomar(banco.audios, 4, id, visto, azar).map(id),
    ...tomar(banco.imagenes, 2, id, visto, azar).flatMap((x) =>
      [0, 1, 2].map((p) => `${x.id}:${p}`),
    ),
    ...tomar(banco.situaciones, 2, id, visto, azar).flatMap((x) =>
      [0, 1, 2].map((p) => `${x.id}:${p}`),
    ),
  ];
}

function armarItem(id: string, n: number, banco: BancoExamen): ItemExamen | null {
  if (id.startsWith("atc:")) {
    const e = ATC_BANK.find((x) => x.id === id.slice(4));
    if (!e) return null;
    const guion = guionAtc(e);
    const real = isRealAtc(e);
    return {
      publico: {
        id,
        n,
        seccion: 1,
        bloque: id,
        parte: 1,
        partes: 1,
        radio: {
          audio: (real && e.audio) || `/audio/atc/${e.id}.mp3`,
          real,
          reproducciones: EXAMEN_REPRODUCCIONES,
        },
        pregunta: banco.config.rutina,
        prepSeg: 5,
        respSeg: 40,
      },
      clave: {
        n,
        seccion: 1,
        tarea: banco.config.rutina.texto,
        contexto: `Radio message the candidate heard: "${guion}"`,
        oiste: guion,
        busca: [`explains each instruction or piece of information in: ${guion}`],
      },
    };
  }
  const [bloque, parteTxt] = id.split(":");
  const audio = parteTxt === undefined ? banco.audios.find((x) => x.id === id) : undefined;
  if (audio) {
    return {
      publico: {
        id,
        n,
        seccion: 1,
        bloque: id,
        parte: 1,
        partes: 1,
        radio: { audio: audio.audio, real: false, reproducciones: EXAMEN_REPRODUCCIONES },
        pregunta: audio.pregunta,
        prepSeg: 5,
        respSeg: 40,
      },
      clave: {
        n,
        seccion: 1,
        tarea: audio.pregunta.texto,
        contexto: `Radio message the candidate heard: "${audio.guion}"`,
        oiste: audio.guion,
        busca: audio.busca,
      },
    };
  }
  const parte = Number(parteTxt);
  if (!Number.isInteger(parte) || parte < 0 || parte > 2) return null;
  const imagen = banco.imagenes.find((x) => x.id === bloque);
  if (imagen) {
    const p = imagen.preguntas[parte]!;
    return {
      publico: {
        id,
        n,
        seccion: 2,
        bloque: imagen.id,
        parte: parte + 1,
        partes: 3,
        pregunta: { texto: p.texto, audio: p.audio },
        imagen: imagen.imagen,
        prepSeg: parte === 0 ? 10 : 5,
        respSeg: parte === 0 ? 60 : 45,
      },
      clave: {
        n,
        seccion: 2,
        tarea: p.texto,
        contexto: `Picture the candidate is looking at: ${imagen.escena}`,
        busca: p.busca,
      },
    };
  }
  const sit = banco.situaciones.find((x) => x.id === bloque);
  if (sit) {
    const t = sit.turnos[parte]!;
    return {
      publico: {
        id,
        n,
        seccion: 3,
        bloque: sit.id,
        parte: parte + 1,
        partes: 3,
        ...(t.audio
          ? { radio: { audio: t.audio, real: false, reproducciones: EXAMEN_REPRODUCCIONES } }
          : {}),
        pregunta: { texto: t.instruccion, audio: null },
        imagen: sit.imagen,
        indicativo: sit.indicativo,
        tarjeta: sit.tarjeta,
        datos: t.datos,
        prepSeg: parte === 0 ? 20 : 8,
        respSeg: 45,
      },
      clave: {
        n,
        seccion: 3,
        tarea: t.instruccion,
        contexto: [
          `Role play. The candidate is the pilot of ${sit.indicativo}. Card: ${sit.tarjeta.join(" ")}`,
          t.datos.length ? `Extra information on the card: ${t.datos.join(". ")}.` : "",
          t.guion ? `What the candidate just heard: "${t.guion}"` : "The candidate speaks first.",
        ]
          .filter(Boolean)
          .join(" "),
        busca: t.busca,
        ...(t.guion ? { oiste: t.guion } : {}),
      },
    };
  }
  return null;
}

export function armarExamen(ids: string[], banco: BancoExamen): ItemExamen[] | null {
  if (ids.length !== EXAMEN_TOTAL || new Set(ids).size !== EXAMEN_TOTAL) return null;
  const items = ids.map((id, i) => armarItem(id, i + 1, banco));
  if (items.some((x) => x === null)) return null;
  const ok = items as ItemExamen[];
  const seccion = (i: number): SeccionExamen => (i < 8 ? 1 : i < 14 ? 2 : 3);
  if (ok.some((x, i) => x.publico.seccion !== seccion(i))) return null;
  for (let i = 8; i < EXAMEN_TOTAL; i += 3) {
    const trio = ok.slice(i, i + 3);
    if (
      trio.some((x, k) => x.publico.bloque !== trio[0]!.publico.bloque || x.publico.parte !== k + 1)
    )
      return null;
  }
  return ok;
}

export function segundosMaximos(items: ItemPublico[]): number {
  return items.reduce((acc, i) => acc + i.respSeg, 0);
}
