/**
 * Base de conocimiento de Yaris sobre FlightPath.
 *
 * Se arma con los mismos datos que usa la app (secciones del mapa, ejercicios
 * AON, Inglés, COMPASS, logros…), así que no se desfasa cuando cambia un
 * ejercicio. En el servidor se eligen las secciones más relevantes para la
 * pregunta (búsqueda por palabras clave) y se agregan al prompt de Yaris; el
 * índice completo siempre va, para que sepa qué más existe.
 */
import { GUIDES, HELP_TOPICS, normalize } from "@/lib/yaris-guide";
import { AON_EXERCISES } from "@/modules/aon/config";
import { ENGLISH_EXERCISES, ENGLISH_LEVELS, ENGLISH_MOCK } from "@/modules/english/config";
import { COMPASS_MODULES } from "@/modules/compass/config";
import { LOGROS } from "@/lib/logros/catalog";
import { AON_FP_GROUP } from "@/lib/fp/modules-rewards";

export interface KnowledgeSection {
  id: string;
  title: string;
  keywords: string[];
  text: string;
}

const strip = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
const words = (s: string) =>
  normalize(s)
    .split(" ")
    .filter((w) => w.length > 2);

const GROUP_NAME: Record<string, string> = { a: "A", b: "B", c: "C", d: "D" };

function aonSections(): KnowledgeSection[] {
  return AON_EXERCISES.map((e) => {
    const controls = e.tutorial.controls.map((c) => `${c.keys}: ${c.action}`).join("; ");
    const practice =
      e.practiceItems > 0
        ? `${e.practiceItems} ${e.practiceUnit ?? "reactivos"}`
        : `${Math.round(e.practiceSec / 60)} min continuos`;
    const exam = `${Math.round(e.examSec / 60)} min${e.examItems ? `, ${e.examItems} ${e.practiceUnit ?? "reactivos"}` : ""}`;
    return {
      id: `aon-${e.id}`,
      title: `AON · ${e.name}`,
      keywords: [e.id, e.name, e.skill, "aon", "aptitud", "aerolinea"],
      text:
        `Ejercicio AON "${e.name}" (id ${e.id}, grupo de FP ${GROUP_NAME[AON_FP_GROUP[e.id] ?? "b"]}). ` +
        `Evalúa: ${e.skill}. ${e.description} ` +
        `Objetivo: ${e.tutorial.goal} Controles: ${controls}. ` +
        `Reglas: ${e.tutorial.rules.join(" ")} ` +
        `Práctica: ${practice}, niveles 1 a 5 (${e.levelNotes.map((n, i) => `N${i + 1}: ${n}`).join(" | ")}). ` +
        `Examen: ${exam}, sube del nivel 1 al 5 y termina con un reto final (${e.examFinal}). ` +
        `Consejos: ${e.tips.join(" ")} Hay un tutorial guiado opcional antes de empezar.`,
    };
  });
}

function englishSections(): KnowledgeSection[] {
  const levels = ENGLISH_LEVELS.map((l) => `Level ${l.n} (${l.cefr}): ${l.summary}`).join(" | ");
  const out: KnowledgeSection[] = ENGLISH_EXERCISES.map((e) => ({
    id: `ingles-${e.id}`,
    title: `Inglés · ${e.name}`,
    keywords: [e.id, e.name, e.skill, "ingles", "english"],
    text:
      `Ejercicio de Inglés "${e.name}" (id ${e.id}). Evalúa: ${e.skill}. ${e.description} ` +
      `Instrucción: ${e.instruction} Práctica: ${e.practiceItems} reactivos por nivel. ` +
      `Examen individual: ${Math.round(e.examSec / 60)} min. Niveles: ${e.levelNotes
        .map((n, i) => `L${i + 1}: ${n}`)
        .join(" | ")}.`,
  }));
  out.push({
    id: "ingles-general",
    title: "Inglés · cómo funciona",
    keywords: ["ingles", "english", "mock", "full mock test", "niveles de ingles", "cefr"],
    text:
      `Inglés tiene ${ENGLISH_EXERCISES.length} ejercicios (${ENGLISH_EXERCISES.map((e) => e.name).join(", ")}), ` +
      `práctica de 10 preguntas por nivel, examen por ejercicio y un Full Mock Test de ${Math.round(
        ENGLISH_MOCK.totalSec / 60,
      )} min que combina todos. Niveles: ${levels}. Además está el RTARI: un examen de práctica de 20 ítems y una entrevista de voz en inglés con una IA que hace de entrevistador.`,
  });
  return out;
}

function compassSections(): KnowledgeSection[] {
  return COMPASS_MODULES.map((m) => ({
    id: `compass-${m.id}`,
    title: `COMPASS · ${m.nombre}`,
    keywords: [m.id, m.nombre, m.aptitud, "compass", "psicotecnico"],
    text:
      `Módulo COMPASS "${m.nombre}" (id ${m.id}). Entrena: ${m.aptitud}. ${m.descripcion} ` +
      `Controles en compu: ${m.controlesDesktop} En celular: ${m.controlesMovil} ` +
      `Errores comunes: ${m.erroresComunes.join(" ")}`,
  }));
}

function logrosSection(): KnowledgeSection[] {
  const visibles = LOGROS.filter((l) => !l.secreto);
  const porCat = new Map<string, string[]>();
  for (const l of visibles) {
    const list = porCat.get(l.categoria) ?? [];
    list.push(`${l.nombre} (${l.desc})`);
    porCat.set(l.categoria, list);
  }
  return [
    {
      id: "logros",
      title: "Logros",
      keywords: ["logro", "logros", "insignia", "medalla", "desbloquear", "trofeo"],
      text:
        `Hay ${LOGROS.length} logros (algunos secretos). Se desbloquean solos con tu actividad y se ven en Comunidad → tus logros; puedes destacar hasta 3. ` +
        `Cada logro da +25 FP; los élite +50, y los dos más difíciles +75 y +100. ` +
        Array.from(porCat.entries())
          .map(([cat, list]) => `${cat}: ${list.join("; ")}`)
          .join(" || "),
    },
  ];
}

const FIXED: KnowledgeSection[] = [
  {
    id: "flight-points",
    title: "Flight Points (FP) y ranking",
    keywords: ["fp", "flight points", "puntos", "ranking", "top", "ganar puntos", "callsign"],
    text:
      "Los Flight Points (FP) se ganan estudiando: cuestionarios, simulacros, Learning Paths, flashcards, RTARI, COMPASS, AON, Inglés y logros. " +
      "AON en práctica da FP por nivel según el grupo del ejercicio (A: Figuras y Túnel; B: Cálculos, Sudoku y Razonamiento; C: Conteo, Flechas, Instrumentos y Multitarea; D: Memoria), con bono si sacas 80 % o más; " +
      "solo cuenta si terminas el 100 % de la sesión. El examen AON da más FP según tu calificación (completado, 80-89, 90-99, 100). " +
      "Inglés: práctica por nivel con bono desde 85 %, examen individual y Full Mock Test por tramos de calificación. " +
      "Las cantidades exactas están en Comunidad → Cómo ganar FP. El ranking de Comunidad tiene Top General, Top CIAAC y Top Línea Aérea; los FP de AON e Inglés cuentan en el General. " +
      "No se pagan FP por sesiones abandonadas, demasiado rápidas o repetidas sin sentido.",
  },
  {
    id: "planes",
    title: "Planes: Básica y Pro",
    keywords: [
      "plan",
      "planes",
      "pro",
      "basica",
      "gratis",
      "precio",
      "pagar",
      "suscripcion",
      "cancelar",
      "cobro",
    ],
    text:
      "Básica (gratis): 10 preguntas fijas por materia, cuestionarios de hasta 25 reactivos, 1 simulacro al mes, 10 respuestas de Yaris con IA, y en AON, Inglés y COMPASS solo práctica nivel 1 más tutoriales. " +
      "Pro: todo sin límites (todos los niveles y exámenes, simulacros, Yaris IA ilimitada, Learning Paths, flashcards, clases, biblioteca completa, recordatorios y análisis). " +
      "El precio vigente y las promociones se ven en la página Planes (no los inventes). Facturación, método de pago y cancelación están en tu avatar → Facturación.",
  },
  {
    id: "rtari",
    title: "RTARI · examen y entrevista de inglés por voz",
    keywords: ["rtari", "ratari", "entrevista", "voz", "speaking", "icao", "oaci"],
    text:
      "En RTARI hay dos prácticas. El examen tiene 20 ítems en 3 secciones (comprensión auditiva, imágenes y opinión, situaciones operacionales), sin sinodal en vivo: oyes, piensas unos segundos y se graba tu respuesta. Sigue la estructura que publica la AFAC, pero el contenido de cada sección es de FlightPath. " +
      "La entrevista es una conversación por micrófono con una IA que pregunta sobre aviación y situaciones operativas. " +
      "Al final recibes un debrief con nivel OACI estimado por habilidad (pronunciación, estructura, vocabulario, fluidez, comprensión, interacción) basado en tu audio. Si hablaste muy poco o el audio falló, sale como no evaluable. Las prácticas calificadas con la rúbrica anterior se pueden recalificar desde el historial. " +
      "El examen necesita 15 minutos disponibles y sólo descuenta los que hablas. " +
      "Necesitas micrófono y permitirlo en el navegador; usa audífonos y un lugar callado.",
  },
  {
    id: "cuestionarios",
    title: "Cuestionarios, simulacros y banco CIAAC",
    keywords: ["cuestionario", "simulacro", "banco", "ciaac", "examen", "preguntas", "materia"],
    text:
      "En el banco CIAAC eliges materias y haces cuestionarios o un simulacro con el formato del examen real. Cada pregunta muestra si acertaste y su explicación oficial; con Yaris puedes pedir una pista antes de contestar (sin que te dé la respuesta) o una explicación después. " +
      "Línea Aérea tiene su propio banco por manual (ATP, PHAK, JEPP, LEG, ANX10, LAOF). Tu nivel de Preparación (meta 80) sale de tus resultados.",
  },
];

let cache: KnowledgeSection[] | null = null;

export function knowledgeSections(): KnowledgeSection[] {
  if (cache) return cache;
  const platform: KnowledgeSection[] = GUIDES.map((g) => ({
    id: `seccion-${g.id}`,
    title: `${g.label} (${g.area})`,
    keywords: [g.label, ...g.keywords],
    text: `${strip(g.answer)} Pasos para llegar: ${g.steps.map((s) => `${s.title}: ${strip(s.text)}`).join(" → ")}`,
  }));
  const help: KnowledgeSection[] = HELP_TOPICS.map((t) => ({
    id: `ayuda-${t.id}`,
    title: `Ayuda: ${t.id}`,
    keywords: t.keywords,
    text: strip(t.answer),
  }));
  cache = [
    ...FIXED,
    ...platform,
    ...help,
    ...aonSections(),
    ...englishSections(),
    ...compassSections(),
    ...logrosSection(),
  ];
  return cache;
}

/** Las secciones que mejor responden a `query` (palabras clave + título). */
export function searchKnowledge(query: string, limit = 5): KnowledgeSection[] {
  const q = normalize(query);
  const qWords = new Set(words(query));
  if (qWords.size === 0) return [];
  const scored = knowledgeSections().map((s) => {
    let score = 0;
    for (const k of s.keywords) {
      const nk = normalize(k).trim();
      if (nk.length > 2 && q.includes(` ${nk} `)) score += nk.includes(" ") ? 6 : 4;
    }
    for (const w of words(s.title)) if (qWords.has(w)) score += 2;
    for (const w of new Set(words(s.text))) if (qWords.has(w)) score += 0.25;
    return { s, score };
  });
  return scored
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.s);
}

/** Índice corto de todo lo que Yaris sabe (id: título). */
export function knowledgeIndex(): string {
  return knowledgeSections()
    .map((s) => s.title)
    .join(" · ");
}
