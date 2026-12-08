/**
 * Acciones que Yaris puede hacer en la plataforma.
 *
 * El modelo las pide con marcas `[[...]]` al final de su respuesta; el cliente
 * las quita del texto y las muestra como botones (o las ejecuta solas si la
 * marca termina en `!`, es decir, si la persona pidió explícitamente que lo
 * hiciera). Solo existen las acciones de esta lista: nada que borre datos,
 * pague o comparta información.
 */
import { GUIDES, GUIDE_BY_ID, normalize, type Guide } from "@/lib/yaris-guide";
import { AON_EXERCISES } from "@/modules/aon/config";
import type { AonExerciseId } from "@/modules/aon/types";

export type AonOpenMode = "practice" | "exam" | "tutorial";

export type YarisAction =
  | { kind: "guia"; guide: Guide; auto: boolean }
  | { kind: "aon"; exercise: AonExerciseId; mode: AonOpenMode; auto: boolean }
  | { kind: "ir"; path: string; label: string; auto: boolean }
  | { kind: "tono"; value: "formal" | "normal" | "amiga"; auto: false }
  | { kind: "largo"; value: "corta" | "normal" | "detallada"; auto: false };

const AON_IDS = new Set<string>(AON_EXERCISES.map((e) => e.id));
const AON_NAME = new Map<string, string>(AON_EXERCISES.map((e) => [e.id, e.name]));

/** Rutas a las que Yaris puede llevar (las del mapa de la plataforma). */
const PATHS = new Map<string, string>();
for (const g of GUIDES) for (const s of g.steps) if (!PATHS.has(s.path)) PATHS.set(s.path, g.label);

const MODE_ALIAS: Record<string, AonOpenMode> = {
  practica: "practice",
  practice: "practice",
  examen: "exam",
  exam: "exam",
  tutorial: "tutorial",
};

const TAG_RE = /\[\[\s*([a-z]+)\s*:\s*([^\]\n]{1,80}?)\s*\]\]/gi;

function parseOne(kind: string, raw: string): YarisAction | null {
  const auto = raw.endsWith("!");
  const arg = (auto ? raw.slice(0, -1) : raw).trim();
  switch (kind.toLowerCase()) {
    case "guia": {
      const guide = GUIDE_BY_ID.get(arg);
      return guide ? { kind: "guia", guide, auto } : null;
    }
    case "aon": {
      const [ex, mode = "practica"] = arg.split(":").map((s) => s.trim().toLowerCase());
      const m = MODE_ALIAS[mode];
      return AON_IDS.has(ex) && m
        ? { kind: "aon", exercise: ex as AonExerciseId, mode: m, auto }
        : null;
    }
    case "ir": {
      const path = arg.startsWith("/") ? arg : `/${arg}`;
      const label = PATHS.get(path);
      return label ? { kind: "ir", path, label, auto } : null;
    }
    case "tono":
      return arg === "formal" || arg === "normal" || arg === "amiga"
        ? { kind: "tono", value: arg, auto: false }
        : null;
    case "largo":
      return arg === "corta" || arg === "normal" || arg === "detallada"
        ? { kind: "largo", value: arg, auto: false }
        : null;
    default:
      return null;
  }
}

/** Quita las marcas del HTML y devuelve las acciones válidas (máx. 3). */
export function extractActions(html: string): { html: string; actions: YarisAction[] } {
  const actions: YarisAction[] = [];
  const clean = html.replace(TAG_RE, (_whole, kind: string, arg: string) => {
    const a = parseOne(kind, arg);
    if (a && actions.length < 3) actions.push(a);
    return "";
  });
  return { html: clean.replace(/(<br\s*\/?>\s*)+(<\/(p|div)>)?\s*$/i, "$2").trim(), actions };
}

export function actionLabel(a: YarisAction): string {
  switch (a.kind) {
    case "guia":
      return `Muéstrame dónde está ${a.guide.label}`;
    case "aon": {
      const name = AON_NAME.get(a.exercise) ?? a.exercise;
      const what =
        a.mode === "exam" ? "el examen" : a.mode === "tutorial" ? "el tutorial" : "la práctica";
      return `Abrir ${what} de ${name}`;
    }
    case "ir":
      return `Ir a ${a.label}`;
    case "tono":
      return `Cambiar mi tono a ${a.value === "amiga" ? "Amiga Yaris" : a.value}`;
    case "largo":
      return `Respuestas ${a.value === "corta" ? "más cortas" : a.value === "detallada" ? "más detalladas" : "normales"}`;
  }
}

/* ── Abrir un ejercicio AON desde cualquier pantalla ─────────────────── */
export const AON_OPEN_EVENT = "fp:aon-open";
const AON_OPEN_KEY = "fp.yaris.aon-open";

export interface AonOpenRequest {
  exercise: AonExerciseId;
  mode: AonOpenMode;
}

export function requestAonOpen(req: AonOpenRequest) {
  try {
    sessionStorage.setItem(AON_OPEN_KEY, JSON.stringify({ ...req, at: Date.now() }));
  } catch {
    /* sin storage: solo el evento */
  }
  window.dispatchEvent(new CustomEvent(AON_OPEN_EVENT));
}

/** La petición pendiente (si es reciente) o null. */
export function peekAonOpen(): AonOpenRequest | null {
  try {
    const raw = sessionStorage.getItem(AON_OPEN_KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as AonOpenRequest & { at: number };
    if (Date.now() - r.at > 30_000 || !AON_IDS.has(r.exercise)) {
      sessionStorage.removeItem(AON_OPEN_KEY);
      return null;
    }
    return { exercise: r.exercise, mode: r.mode };
  } catch {
    return null;
  }
}

export function clearAonOpen() {
  try {
    sessionStorage.removeItem(AON_OPEN_KEY);
  } catch {
    /* nada */
  }
}

/* ── Atajos sin IA: "ábreme la práctica de memoria" ───────────────────── */
const OPEN_VERBS = [
  "abre",
  "abreme",
  "abrir",
  "quiero practicar",
  "quiero hacer",
  "practicar",
  "empezar",
  "empieza",
  "iniciar",
  "inicia",
  "pon",
  "ponme",
  "llevame",
  "quiero el",
  "quiero la",
  "hacer el",
  "hacer la",
];

const AON_ALIASES: Record<string, string[]> = {
  calculos: ["calculos", "calculo", "matematicas", "conversiones", "regla de tres"],
  conteo: ["conteo", "contar"],
  figuras: ["figuras"],
  flechas: ["flechas"],
  instrumentos: ["instrumentos"],
  multitarea: ["multitarea", "multi tarea"],
  tunel: ["tunel", "tunel 3d"],
  memoria: ["memoria", "simetria", "memoria y simetria"],
  sudoku: ["sudoku"],
  razonamiento: ["razonamiento", "raven", "matrices"],
};

/** Detecta pedidos directos de abrir un ejercicio AON. */
export function matchAonRequest(question: string): YarisAction | null {
  const q = normalize(question);
  if (!OPEN_VERBS.some((v) => q.includes(` ${v} `))) return null;
  for (const [id, aliases] of Object.entries(AON_ALIASES)) {
    if (!AON_IDS.has(id)) continue;
    if (!aliases.some((a) => q.includes(` ${a} `))) continue;
    const mode: AonOpenMode = q.includes(" examen ")
      ? "exam"
      : q.includes(" tutorial ")
        ? "tutorial"
        : "practice";
    return { kind: "aon", exercise: id as AonExerciseId, mode, auto: true };
  }
  return null;
}

/** Instrucciones para el modelo (servidor). */
export function yarisActionsPrompt(): string {
  return (
    "ACCIONES EN LA PLATAFORMA: puedes operar FlightPath por la persona escribiendo marcas al FINAL de tu respuesta (la app las convierte en botones; máximo 2):\n" +
    "- [[guia:ID]] lleva a una sección y la señala con el reflector (IDs del mapa).\n" +
    `- [[aon:EJERCICIO:practica|examen|tutorial]] abre directamente un ejercicio AON. EJERCICIO es uno de: ${AON_EXERCISES.map((e) => `${e.id} (${e.name})`).join(", ")}.\n` +
    `- [[ir:RUTA]] abre una pantalla. RUTA es una de: ${Array.from(PATHS.keys()).join(", ")}.\n` +
    "- [[tono:formal|normal|amiga]] y [[largo:corta|normal|detallada]] cambian cómo le hablas (la persona confirma con un botón).\n" +
    "Si la persona pidió explícitamente que lo abras o la lleves («ábreme», «llévame», «quiero practicar X ya»), agrega ! al final para hacerlo de inmediato, por ejemplo [[aon:memoria:practica!]]. " +
    "Si solo preguntó cómo funciona algo, explica y ofrece la marca sin !. No inventes marcas, IDs ni rutas; no existen acciones para pagar, borrar, cancelar ni cambiar datos personales: para eso indica la pantalla."
  );
}
