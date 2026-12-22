/**
 * Escala de competencia lingüística de la OACI (Doc 9835 / Anexo 1).
 *
 * La entrevista se califica en seis áreas, cada una del nivel 1 al 6. El nivel
 * que habilita para operar es el **4 (operacional)**, y la calificación final
 * es la más baja de las seis áreas: subir el promedio no sirve de nada si una
 * sola área se queda en 3.
 *
 * Aquí vive la referencia compartida por el prompt de evaluación (servidor) y
 * por la UI del debrief, para que ambos hablen de lo mismo.
 */

export type IcaoSkill =
  "pronunciacion" | "estructura" | "vocabulario" | "fluidez" | "comprension" | "interaccion";

export interface IcaoSkillDef {
  id: IcaoSkill;
  nombre: string;
  /** Nombre en inglés, como aparece en la escala original. */
  en: string;
  /** Qué mide, en una línea. */
  descripcion: string;
  icon: string;
}

export const ICAO_SKILLS: IcaoSkillDef[] = [
  {
    id: "pronunciacion",
    nombre: "Pronunciación",
    en: "Pronunciation",
    descripcion: "Acento, ritmo y entonación: cuánto esfuerzo cuesta entenderte.",
    icon: "audio",
  },
  {
    id: "estructura",
    nombre: "Estructura",
    en: "Structure",
    descripcion: "Gramática: tiempos verbales, orden de la oración, concordancia.",
    icon: "grid",
  },
  {
    id: "vocabulario",
    nombre: "Vocabulario",
    en: "Vocabulary",
    descripcion: "Precisión del léxico y capacidad de parafrasear cuando falta la palabra.",
    icon: "book",
  },
  {
    id: "fluidez",
    nombre: "Fluidez",
    en: "Fluency",
    descripcion: "Ritmo del discurso, pausas, muletillas y titubeos.",
    icon: "bolt",
  },
  {
    id: "comprension",
    nombre: "Comprensión",
    en: "Comprehension",
    descripcion: "Qué tanto entiendes la pregunta a la primera, sin repetición.",
    icon: "headset",
  },
  {
    id: "interaccion",
    nombre: "Interacción",
    en: "Interactions",
    descripcion: "Respuestas inmediatas y apropiadas; pedir aclaración cuando toca.",
    icon: "chat",
  },
];

export interface IcaoLevelDef {
  nivel: number;
  nombre: string;
  en: string;
  /** Resumen operativo del nivel. */
  resumen: string;
  color: string;
}

export const ICAO_LEVELS: IcaoLevelDef[] = [
  {
    nivel: 1,
    nombre: "Pre-elemental",
    en: "Pre-elementary",
    resumen: "Por debajo del nivel elemental: la comunicación no es posible.",
    color: "#8E1B1B",
  },
  {
    nivel: 2,
    nombre: "Elemental",
    en: "Elementary",
    resumen: "Palabras aisladas y frases memorizadas; no sostiene una conversación.",
    color: "#A83A2A",
  },
  {
    nivel: 3,
    nombre: "Pre-operacional",
    en: "Pre-operational",
    resumen: "Se comunica en temas conocidos, pero falla en cuanto se complica.",
    color: "#C4762A",
  },
  {
    nivel: 4,
    nombre: "Operacional",
    en: "Operational",
    resumen: "Nivel mínimo requerido: se entiende bien y resuelve imprevistos.",
    color: "#2F7D4F",
  },
  {
    nivel: 5,
    nombre: "Extendido",
    en: "Extended",
    resumen: "Habla con soltura y precisión, incluso en temas poco familiares.",
    color: "#1F6F8B",
  },
  {
    nivel: 6,
    nombre: "Experto",
    en: "Expert",
    resumen: "Precisión y naturalidad constantes, como un hablante muy competente.",
    color: "#22375C",
  },
];

/** Nivel mínimo que se exige para operar. */
export const ICAO_NIVEL_OPERACIONAL = 4;

export function icaoLevel(nivel: number): IcaoLevelDef {
  const n = Math.min(6, Math.max(1, Math.round(nivel)));
  return ICAO_LEVELS[n - 1]!;
}

export function icaoSkill(id: string): IcaoSkillDef | undefined {
  return ICAO_SKILLS.find((s) => s.id === id);
}

/**
 * Calificación global: la OACI toma la MÁS BAJA de las seis áreas, no el
 * promedio. Devuelve `null` si no hay ninguna área evaluada.
 */
export function icaoOverall(scores: Partial<Record<IcaoSkill, number>>): number | null {
  const vals = ICAO_SKILLS.map((s) => scores[s.id]).filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v),
  );
  if (vals.length === 0) return null;
  return Math.min(...vals);
}

export const ICAO_DESCRIPTORES: Record<IcaoSkill, Record<2 | 3 | 4 | 5 | 6, string>> = {
  pronunciacion: {
    2: "El acento y la entonación influyen mucho y casi siempre estorban para entenderle.",
    3: "El acento, el ritmo y la entonación estorban con frecuencia para entenderle.",
    4: "Se nota la lengua materna, pero sólo a veces estorba para entenderle.",
    5: "Se nota la lengua materna, pero casi nunca estorba para entenderle.",
    6: "Aunque se note el origen, prácticamente nunca estorba para entenderle.",
  },
  estructura: {
    2: "Controla apenas unas cuantas estructuras simples y memorizadas.",
    3: "No siempre controla las estructuras básicas de situaciones predecibles; los errores cambian el significado con frecuencia.",
    4: "Usa las estructuras básicas con creatividad y casi siempre las controla; hay errores, sobre todo ante lo inesperado, pero rara vez cambian el significado.",
    5: "Controla de forma constante las estructuras básicas; intenta las complejas con errores que a veces cambian el significado.",
    6: "Controla de forma constante tanto las estructuras básicas como las complejas.",
  },
  vocabulario: {
    2: "Sólo palabras aisladas y frases memorizadas.",
    3: "Suele alcanzarle para temas comunes o de trabajo, pero el repertorio es limitado, escoge mal las palabras y muchas veces no logra parafrasear.",
    4: "Le alcanza casi siempre para comunicarse en temas comunes, concretos y de trabajo; cuando le falta una palabra suele parafrasear con éxito.",
    5: "Le alcanza para comunicarse con eficacia en temas comunes, concretos y de trabajo; parafrasea siempre bien y a veces usa modismos.",
    6: "Le alcanza para una gran variedad de temas, conocidos o no; usa modismos y matices.",
  },
  fluidez: {
    2: "Enunciados muy cortos, aislados o memorizados, con pausas y muletillas que distraen.",
    3: "Produce tramos de habla, pero con pausas mal puestas; los titubeos o la lentitud pueden impedir la comunicación y las muletillas a veces distraen.",
    4: "Produce tramos de habla a un ritmo adecuado; puede perder fluidez al pasar de lo ensayado a lo espontáneo sin que eso impida comunicarse; usa algunos conectores y las muletillas no distraen.",
    5: "Habla largo con relativa facilidad de temas conocidos y usa conectores adecuados.",
    6: "Habla largo, natural y sin esfuerzo; varía el ritmo a propósito.",
  },
  comprension: {
    2: "Sólo entiende frases aisladas y memorizadas, dichas despacio y con cuidado.",
    3: "Suele entender temas comunes o de trabajo con acentos inteligibles, pero puede fallar ante una complicación o algo inesperado.",
    4: "Entiende con bastante exactitud temas comunes, concretos y de trabajo con acentos inteligibles; ante una complicación puede tardar más o necesitar pedir aclaración.",
    5: "Entiende con exactitud temas comunes, concretos y de trabajo, y casi siempre también las complicaciones; maneja distintos acentos y registros.",
    6: "Entiende con exactitud en casi cualquier contexto, incluidas las sutilezas.",
  },
  interaccion: {
    2: "Responde lento y muchas veces de forma inadecuada; sólo intercambios rutinarios simples.",
    3: "A veces responde de inmediato y de forma adecuada e informativa; sostiene el intercambio en temas conocidos y predecibles, pero no resuelve lo inesperado.",
    4: "Casi siempre responde de inmediato y de forma adecuada e informativa; inicia y sostiene el intercambio aun con algo inesperado y resuelve malentendidos comprobando, confirmando o pidiendo aclaración.",
    5: "Responde de inmediato, de forma adecuada e informativa, y maneja bien la relación entre quien habla y quien escucha.",
    6: "Interactúa con facilidad en casi cualquier situación, atento a las señales del otro.",
  },
};

export function icaoGlobal(scores: Partial<Record<IcaoSkill, number | null>>): number | null {
  const vals = ICAO_SKILLS.map((s) => scores[s.id]);
  if (vals.some((v) => typeof v !== "number" || !Number.isFinite(v))) return null;
  return Math.min(...(vals as number[]));
}
