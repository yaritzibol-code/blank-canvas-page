/**
 * Contenido de las landings de producto /modulos/$slug.
 *
 * Son páginas de PRODUCTO ("cómo se ve y qué incluye el módulo"), no de
 * examen: la búsqueda de examen la capturan /ciaac, /examen-rtari,
 * /examen-compass y /linea-aerea — cada módulo enlaza a su
 * guía hermana en `guiaHref`. Reglas de COMPLIANCE.md: cifras propias
 * verificables, menciones nominativas con aviso donde aplique y ninguna
 * promesa de resultado.
 *
 * Las cifras y catálogos (materias, capítulos FCOM, ejercicios) se derivan de
 * las constantes del producto para que la landing nunca se desvíe de la app.
 */
import { MATERIAS_DEF } from "@/lib/store/materias";
import { COMPASS_MODULES } from "@/modules/compass/config";

export interface DetalleItem {
  /** Nombre de la pieza (materia, capítulo, ejercicio, fuente…). */
  t: string;
  /** Descripción corta (opcional). */
  d?: string;
  /** Etiqueta mono a la derecha ("30 EN SIM", "CAP. 01"…). */
  k?: string;
}

export interface ModuloLanding {
  slug: string;
  /** Etiqueta corta (pill del hero y de las cards del home). */
  pill: string;
  /** Nombre del módulo como aparece en la app. */
  nombre: string;
  /** Título del hero (la parte coral va en `tituloCoral`). */
  titulo: string;
  tituloCoral: string;
  descripcion: string;
  keywords: string;
  /** Cifras del módulo para la banda del hero (con count-up si `n` es numérico). */
  stats: { n: string; label: string }[];
  /** Cómo se usa el módulo, en 3 pasos. */
  pasos: { t: string; d: string }[];
  /** Features del módulo (icono del set de la landing). */
  features: { icon: string; t: string; d: string }[];
  /** Sección "qué contiene": el catálogo del módulo pieza por pieza. */
  detalle: {
    eyebrow: string;
    titulo: string;
    tituloCoral: string;
    sub: string;
    items: DetalleItem[];
    /** Nota mono al pie del grid (opcional). */
    nota?: string;
  };
  /** Qué incluye, en chips. */
  incluye: string[];
  faqs: { q: string; a: string }[];
  /** Guía SEO hermana (intent de examen). */
  guiaHref: string;
  guiaLabel: string;
  /** Aviso de compliance específico (además del pie global). */
  aviso?: string;
}

export const MODULOS_LANDING: ModuloLanding[] = [
  {
    slug: "ciaac",
    pill: "Banco + Simulador",
    nombre: "Preparación CIAAC",
    titulo: "El CIAAC se gana",
    tituloCoral: "practicando, no releyendo.",
    descripcion:
      "Banco de más de 2,800 preguntas con explicación y fuente, simulador de 310 preguntas en formato real y análisis por materia: sabes exactamente qué estudiar cada día y si ya estás listo.",
    keywords:
      "modulo ciaac flightpath, banco de preguntas ciaac como funciona, simulador ciaac plataforma, practicar ciaac online",
    stats: [
      { n: "2,800+", label: "reactivos con explicación y fuente" },
      { n: "310", label: "preguntas por simulacro, como el real" },
      { n: "12", label: "materias del temario completas" },
    ],
    pasos: [
      {
        t: "Diagnostica tu línea base",
        d: "Responde un bloque por materia y descubre tu porcentaje real — la materia débil deja de ser una sensación.",
      },
      {
        t: "Practica con explicación",
        d: "Cada reactivo te dice por qué la correcta es correcta. El error de hoy es el acierto del examen.",
      },
      {
        t: "Valida en el simulador",
        d: "310 preguntas, 5 horas y reparto real por materia. Sales con un veredicto, no con una corazonada.",
      },
    ],
    features: [
      {
        icon: "cards",
        t: "Banco con explicación por reactivo",
        d: "Cada pregunta te dice por qué la correcta es correcta y por qué las otras no — el error se convierte en material de estudio.",
      },
      {
        icon: "sim",
        t: "Simulador en formato real",
        d: "310 preguntas, 5 horas y el reparto por materia del examen. Entrenas el reloj y la resistencia, no solo el temario.",
      },
      {
        icon: "chart",
        t: "Análisis por materia y tema",
        d: "Tu porcentaje real contra el estándar de referencia de 80%: la materia débil deja de ser una sensación y se vuelve un número.",
      },
      {
        icon: "spark",
        t: "Yaris, tu tutora IA",
        d: "Conoce la pregunta que tienes enfrente: explica, da nemotecnias y no te da la razón por complacerte.",
      },
    ],
    detalle: {
      eyebrow: "El temario",
      titulo: "Las 12 materias,",
      tituloCoral: "con el reparto real del simulador.",
      sub: "El simulador reparte sus 310 preguntas igual que el examen: estas son las materias y cuántas preguntas aporta cada una.",
      items: MATERIAS_DEF.map((m) => ({ t: m.name, k: `${m.simTotal} EN SIM` })),
      nota: "REPARTO DEL SIMULACRO · 310 PREGUNTAS · 5 HORAS",
    },
    incluye: [
      "2,800+ preguntas con explicación",
      "Simulador de 310 preguntas",
      "12 materias completas",
      "Análisis por materia",
      "Tutora IA",
      "Empieza gratis",
    ],
    faqs: [
      {
        q: "¿Cómo funciona el módulo CIAAC de FlightPath?",
        a: "Eliges materia (o mezclas varias), respondes preguntas con retroalimentación inmediata y explicación por reactivo, y validas con simulacros completos de 310 preguntas en 5 horas. El análisis por materia te dice dónde recuperar puntos antes del examen real.",
      },
      {
        q: "¿Qué incluye la cuenta gratis?",
        a: "Una muestra del banco por materia, un simulador completo al mes y parte de la biblioteca — suficiente para auditar la calidad de las preguntas antes de pagar. Pro abre el banco completo y los simulacros ilimitados.",
      },
      {
        q: "¿El módulo es el examen oficial?",
        a: "No: es preparación independiente con reactivos propios. El examen oficial lo aplica únicamente el CIAAC de la AFAC, y ninguna preparación puede garantizarte el resultado.",
      },
    ],
    guiaHref: "/ciaac",
    guiaLabel: "Leer la guía del examen CIAAC",
  },
  {
    slug: "rtari",
    pill: "Inglés por voz",
    nombre: "RTARI de práctica",
    titulo: "Tu inglés de cabina",
    tituloCoral: "se entrena hablando.",
    descripcion:
      "Haz un examen de práctica de 20 ítems o platica con un sinodal de IA. Contestas hablando en inglés y recibes un debrief por las seis áreas OACI basado en tu audio. A cualquier hora, sin agendar y sin pena.",
    keywords:
      "modulo rtari flightpath, examen rtari de practica, practicar entrevista rtari online, ingles aeronautico por voz, sinodal ia entrevista piloto",
    stats: [
      { n: "6", label: "áreas OACI evaluadas en el debrief" },
      { n: "20", label: "ítems en el examen de práctica" },
      { n: "45", label: "preguntas de entrevista con guía" },
    ],
    pasos: [
      {
        t: "Elige examen o entrevista",
        d: "El examen trae 20 ítems en 3 secciones. La entrevista, de 4 a 15 preguntas con el sinodal y la exigencia que quieras.",
      },
      {
        t: "Habla en inglés",
        d: "En el examen escuchas, piensas unos segundos y se graba tu respuesta. En la entrevista, el sinodal repregunta sobre lo que dijiste.",
      },
      {
        t: "Recibe tu debrief",
        d: "Nivel estimado por área OACI con citas de lo que dijiste, correcciones y todo guardado en tu historial.",
      },
    ],
    features: [
      {
        icon: "audio",
        t: "Examen de 20 ítems",
        d: "Comprensión auditiva con mensajes de radio, imágenes para describir y situaciones operacionales. Sigue la estructura de 3 secciones que publica la AFAC; el contenido de cada una es nuestro.",
      },
      {
        icon: "user",
        t: "Entrevista con sinodal",
        d: "Tres voces y dos exigencias: del ritmo amable para arrancar al que casi no repite y te lanza repreguntas.",
      },
      {
        icon: "chart",
        t: "Debrief por las 6 áreas OACI",
        d: "Pronunciación, estructura, vocabulario, fluidez, comprensión e interacción — con nivel estimado por área y correcciones sobre frases que dijiste.",
      },
      {
        icon: "book",
        t: "Banco de 45 preguntas con guía",
        d: "Tu trayectoria, tu operación y situaciones aeronáuticas, cada pregunta con traducción y tips de qué debe contener una buena respuesta.",
      },
    ],
    detalle: {
      eyebrow: "El debrief",
      titulo: "Las 6 áreas OACI,",
      tituloCoral: "una por una.",
      sub: "El marco de descriptores OACI evalúa la competencia lingüística en seis áreas. Tu debrief estima el nivel de cada una y te dice qué corregir.",
      items: [
        {
          t: "Pronunciación",
          d: "Qué tan interferido está tu acento y si obliga a re-escuchar.",
          k: "ÁREA 1",
        },
        {
          t: "Estructura",
          d: "Gramática y construcciones: tiempos, condicionales, orden.",
          k: "ÁREA 2",
        },
        {
          t: "Vocabulario",
          d: "Rango y precisión, incluida la fraseología aeronáutica.",
          k: "ÁREA 3",
        },
        { t: "Fluidez", d: "Ritmo, pausas y muletillas al hilar ideas largas.", k: "ÁREA 4" },
        {
          t: "Comprensión",
          d: "Qué tanto entiendes a la primera, incluso con repreguntas.",
          k: "ÁREA 5",
        },
        {
          t: "Interacción",
          d: "Cómo respondes, pides aclarar y mantienes la conversación viva.",
          k: "ÁREA 6",
        },
      ],
      nota: "MARCO DE DESCRIPTORES OACI · NIVEL OPERACIONAL = 4+",
    },
    incluye: [
      "Examen de práctica de 20 ítems",
      "Sinodal de voz con IA",
      "45 preguntas en 6 bloques",
      "Debrief por área OACI",
      "Transcripción e historial",
      "60 min/mes con Pro",
    ],
    faqs: [
      {
        q: "¿Cómo es una sesión del módulo RTARI?",
        a: "Eliges examen de práctica (20 ítems, unos 30 minutos) o entrevista con sinodal (hasta 20 minutos). Contestas en voz alta y en inglés, y al terminar recibes tu debrief por las seis áreas OACI con correcciones concretas. Todo queda en tu historial.",
      },
      {
        q: "¿Necesito pagar para probarlo?",
        a: "La cuenta gratis te deja explorar el banco de 45 preguntas con su guía de respuesta. El examen y las entrevistas por voz usan los minutos incluidos en Pro (60 al mes) y sólo descuentan lo que hablas, con paquetes adicionales disponibles.",
      },
      {
        q: "¿El nivel del debrief es una certificación?",
        a: "No: es una referencia de entrenamiento para dirigir tu práctica. El certificado RTARI lo emite únicamente la autoridad — FlightPath no está afiliada a la AFAC.",
      },
    ],
    guiaHref: "/examen-rtari",
    guiaLabel: "Leer la guía del examen RTARI",
    aviso:
      "FlightPath no está afiliada a la AFAC ni aplica el examen RTARI; el nivel del debrief es una métrica de entrenamiento, no una certificación.",
  },
  {
    slug: "compass",
    pill: "Aptitudes",
    nombre: "Pilot Aptitude Trainer",
    titulo: "Las aptitudes de selección",
    tituloCoral: "también se entrenan.",
    descripcion:
      "Seis ejercicios originales de las familias que evalúan las pruebas tipo COMPASS — control biaxial, slalom, memoria, cálculo mental, orientación y multitarea — con 5 niveles, puntuación comparable y radar de progreso.",
    keywords:
      "modulo compass flightpath, entrenador de aptitudes piloto, ejercicios tipo compass online, pilot aptitude trainer español",
    stats: [
      { n: "6", label: "ejercicios de familias reales de aptitud" },
      { n: "5", label: "niveles de dificultad con física" },
      { n: "20", label: "minutos dura el simulacro completo" },
    ],
    pasos: [
      {
        t: "Briefing del ejercicio",
        d: "Controles, física de la tarea y los errores comunes que cuestan puntos — antes de tocar el mando.",
      },
      {
        t: "Vuela la sesión medida",
        d: "Práctica por nivel o examen de módulo: cada corrida queda registrada con seed, nivel y métricas.",
      },
      {
        t: "Lee tu debrief",
        d: "Score 0–100, métricas de la sesión, consejo concreto y tu radar de aptitudes actualizado.",
      },
    ],
    features: [
      {
        icon: "target",
        t: "Física de verdad, no minijuegos",
        d: "Inercia del mando, acoplamiento entre ejes, viento cruzado y chicanes: la dificultad sube como en una prueba real, no solo 'más rápido'.",
      },
      {
        icon: "chart",
        t: "Puntuación honesta y comparable",
        d: "0–100 con reglas deterministas y versionadas: tu tendencia solo compara sesiones medidas igual. Sin inflación que te haga sentir listo sin estarlo.",
      },
      {
        icon: "compass",
        t: "Radar de aptitudes",
        d: "Tus siete aptitudes en un vistazo, con tu módulo débil señalado y consejos concretos según tus métricas de cada sesión.",
      },
      {
        icon: "clock",
        t: "Simulacro compacto",
        d: "Los siete ejercicios encadenados en ~24 minutos, como un día de selección en miniatura. Teclado, mouse o touch — sin joystick.",
      },
    ],
    detalle: {
      eyebrow: "Los ejercicios",
      titulo: "Seis aptitudes,",
      tituloCoral: "siete ejercicios medidos.",
      sub: "Cada ejercicio entrena una familia de aptitud de las baterías de selección, con práctica por nivel y modo examen.",
      items: COMPASS_MODULES.map((m, i) => ({
        t: m.nombre,
        d: m.aptitud,
        k: `EJERCICIO ${String(i + 1).padStart(2, "0")}`,
      })),
      nota: "PRÁCTICA POR NIVEL 1–5 · EXAMEN DE MÓDULO · SIMULACRO ENCADENADO",
    },
    incluye: [
      "6 ejercicios de aptitud",
      "5 niveles de dificultad",
      "Simulacro de ~20 min",
      "Radar y bitácora",
      "Incluido con tu cuenta",
    ],
    faqs: [
      {
        q: "¿Qué ejercicios trae el entrenador de aptitudes?",
        a: "Control compensatorio de dos ejes, slalom con viento cruzado, memoria de parámetros (rumbos, niveles, frecuencias), cálculo mental aeronáutico, orientación espacial con QDM/QDR y multitarea con alertas. Cada uno con práctica libre por nivel y modo examen.",
      },
      {
        q: "¿Sirve para el examen COMPASS de una escuela o aerolínea?",
        a: "Entrena las mismas familias de aptitud que evalúan esas baterías y elimina la sorpresa del formato — la parte que sí depende de ti. Los ejercicios son originales de FlightPath: no replican ninguna prueba y ningún entrenamiento puede garantizar una selección.",
      },
      {
        q: "¿Cuánto cuesta?",
        a: "Hoy está incluido con tu cuenta de FlightPath — y la cuenta se crea gratis, sin tarjeta. Entras, eliges ejercicio y en dos minutos tienes tu primera puntuación.",
      },
    ],
    guiaHref: "/examen-compass",
    guiaLabel: "Leer la guía del examen COMPASS",
    aviso:
      "COMPASS es un producto de EPST, con quien FlightPath no tiene afiliación. Los ejercicios son originales y los puntajes son métricas de entrenamiento, no pronósticos de selección.",
  },
  {
    slug: "linea-aerea",
    pill: "Convocatorias",
    nombre: "Línea Aérea",
    titulo: "El temario de tu convocatoria,",
    tituloCoral: "fuente por fuente.",
    descripcion:
      "Las 5 fuentes del examen teórico de línea aérea — ATP, PHAK, Jeppesen, CPAM y OACI Anexo 10 — convertidas en bancos por capítulos con explicación en español y simulacros cronometrados.",
    keywords:
      "modulo linea aerea flightpath, banco atp espanol, jeppesen preguntas practica, examen teorico convocatoria aerolinea",
    stats: [
      { n: "5", label: "fuentes del temario publicado" },
      { n: "ES", label: "explicación en tu idioma, término en inglés" },
      { n: "24/7", label: "simulacros cuando tú puedas" },
    ],
    pasos: [
      {
        t: "Elige la fuente",
        d: "ATP, PHAK, Jeppesen, CPAM o Anexo 10 — cada una con su banco propio y su guía pública.",
      },
      {
        t: "Estudia por capítulos",
        d: "Reactivos con explicación en español que conservan la terminología del manual — como te lo van a preguntar.",
      },
      {
        t: "Valida con simulacro",
        d: "Cronómetro corriendo y historial por fuente: sabes qué dominas antes de que la convocatoria lo pregunte.",
      },
    ],
    features: [
      {
        icon: "book",
        t: "Las 5 fuentes por capítulos",
        d: "Estudias exactamente el capítulo que toca — Cap. 3 del ATP, mínimos Jeppesen — sin perderte en PDFs de mil páginas.",
      },
      {
        icon: "cards",
        t: "Explicación en español",
        d: "Reactivos propios explicados en tu idioma, conservando la terminología en inglés del material original — como te lo van a preguntar.",
      },
      {
        icon: "clock",
        t: "Simulacros cronometrados",
        d: "Valida con formato de examen y reloj corriendo antes de que la convocatoria te lo pregunte en serio.",
      },
      {
        icon: "chart",
        t: "Avance por fuente y capítulo",
        d: "Sabes qué fuente dominas y cuál te está costando puntos — y el historial te dice exactamente dónde reabrir.",
      },
    ],
    detalle: {
      eyebrow: "Las fuentes",
      titulo: "El temario publicado,",
      tituloCoral: "fuente por fuente.",
      sub: "Las cinco fuentes del examen teórico de convocatoria, cada una convertida en banco por capítulos con su guía pública.",
      items: [
        {
          t: "ATP — Airline Transport Pilot Test Prep",
          d: "La fuente más pesada: aerodinámica, motores, meteorología, navegación y operaciones.",
          k: "FUENTE 01",
        },
        {
          t: "PHAK — Pilot's Handbook",
          d: "El manual de la FAA: aerodinámica, meteorología, medicina y factores humanos.",
          k: "FUENTE 02",
        },
        {
          t: "Jeppesen General Airway Manual",
          d: "Cartas, mínimos y manuales de información aeronáutica — el lenguaje de la navegación.",
          k: "FUENTE 03",
        },
        {
          t: "Legislación — CPAM y marco internacional",
          d: "Constitución, convenios internacionales y el compendio de legislación aeronáutica mexicana, un capítulo por ordenamiento.",
          k: "FUENTE 04",
        },
        {
          t: "OACI Anexo 10 — Telecomunicaciones",
          d: "Volumen II: procedimientos de comunicación palabra por palabra.",
          k: "FUENTE 05",
        },
      ],
      nota: "TEMARIO PUBLICADO DE CONVOCATORIA · UNA GUÍA PÚBLICA POR FUENTE",
    },
    incluye: [
      "ATP · PHAK · Jeppesen · CPAM · Anexo 10",
      "Bancos por capítulos",
      "Explicaciones en español",
      "Simulacros",
      "Guías públicas por fuente",
    ],
    faqs: [
      {
        q: "¿Qué fuentes cubre el módulo de Línea Aérea?",
        a: "Las cinco del temario publicado de convocatoria: ATP (Airline Transport Pilot Test Prep), PHAK (Pilot's Handbook), Jeppesen General Airway Manual, CPAM y OACI Anexo 10 — cada una con su banco por capítulos y su guía pública.",
      },
      {
        q: "¿Las preguntas son las del examen de la aerolínea?",
        a: "No: son reactivos propios de FlightPath escritos sobre el temario publicado. Ninguna plataforma honesta tiene 'las preguntas del examen' — lo que sí puedes entrenar es el temario completo hasta dominarlo.",
      },
      {
        q: "¿Sirve si aún no hay convocatoria abierta?",
        a: "Es el mejor momento: el temario es amplio y quienes esperan a la convocatoria llegan tarde. El módulo te deja avanzar por capítulos a tu ritmo y llegar con el material fresco cuando se abra.",
      },
    ],
    guiaHref: "/linea-aerea",
    guiaLabel: "Ver las guías del temario",
    aviso:
      "FlightPath no está afiliada a ASPA, Aeroméxico ni ninguna aerolínea; los manuales citados pertenecen a sus titulares y se mencionan para describir el temario publicado.",
  },
  {
    slug: "biblioteca",
    pill: "Transversal",
    nombre: "Biblioteca y Análisis",
    titulo: "Todo tu estudio,",
    tituloCoral: "medido y en un lugar.",
    descripcion:
      "Más de 100 manuales de consulta organizados, tu avance por materia contra el 80% de referencia, el radar de aptitudes y dos copilotos IA — Yaris para dudas y Pathy para constancia.",
    keywords:
      "biblioteca aeronautica digital, analisis de estudio piloto, manuales de aviacion consulta, tutor ia aviacion",
    stats: [
      { n: "104", label: "manuales de consulta organizados" },
      { n: "12", label: "materias medidas contra el 80%" },
      { n: "2", label: "copilotos IA: Yaris y Pathy" },
    ],
    pasos: [
      {
        t: "Estudia en cualquier módulo",
        d: "CIAAC, línea aérea, aptitudes o manuales: todo lo que haces alimenta el mismo tablero.",
      },
      {
        t: "Consulta la fuente",
        d: "La biblioteca te da el manual organizado por materia cuando la explicación te sabe a poco.",
      },
      {
        t: "Lee tu análisis",
        d: "Avance por materia, radar de aptitudes y racha: sabes qué toca mañana sin pensarlo.",
      },
    ],
    features: [
      {
        icon: "library",
        t: "100+ manuales organizados",
        d: "El material de consulta del curso en un solo lugar, buscable y ligado a las materias que estás practicando.",
      },
      {
        icon: "chart",
        t: "Análisis que conecta todo",
        d: "Aciertos por materia y tema, tendencia contra tu propia línea base y el radar de tus aptitudes. Estudias con evidencia, no con sensaciones.",
      },
      {
        icon: "spark",
        t: "Yaris responde al instante",
        d: "La tutora IA con el contexto de cada pregunta: por qué es correcta, por qué las otras no y un tip para recordarlo.",
      },
      {
        icon: "heart",
        t: "Pathy sostiene la constancia",
        d: "Rachas, recordatorios y tu misión del día — porque la carrera se gana en las semanas aburridas, no en las inspiradas.",
      },
    ],
    detalle: {
      eyebrow: "El tablero",
      titulo: "Un solo tablero",
      tituloCoral: "para toda tu preparación.",
      sub: "Seis piezas conectadas: lo que practicas en un módulo cambia lo que el análisis te recomienda en los demás.",
      items: [
        {
          t: "Biblioteca por materia",
          d: "104 manuales y documentos de consulta, buscables y ligados a lo que practicas.",
          k: "CONSULTA",
        },
        {
          t: "Avance por materia y tema",
          d: "Tu porcentaje real contra el estándar de referencia de 80%.",
          k: "ANÁLISIS",
        },
        {
          t: "Radar de aptitudes",
          d: "Las siete aptitudes del Pilot Aptitude Trainer en un vistazo.",
          k: "ANÁLISIS",
        },
        {
          t: "Bitácora de estudio",
          d: "Sesiones, rachas y tiempo — tu constancia también se mide.",
          k: "REGISTRO",
        },
        {
          t: "Yaris",
          d: "La tutora académica: explica la pregunta que tienes enfrente.",
          k: "COPILOTO IA",
        },
        {
          t: "Pathy",
          d: "El copiloto de constancia: rachas, recordatorios y tu misión del día.",
          k: "COPILOTO IA",
        },
      ],
      nota: "TODO ALIMENTA EL MISMO TABLERO · ESTUDIAS CON EVIDENCIA",
    },
    incluye: [
      "100+ manuales",
      "Análisis por materia",
      "Radar de aptitudes",
      "Yaris · tutora IA",
      "Pathy · constancia",
    ],
    faqs: [
      {
        q: "¿Qué hay en la biblioteca?",
        a: "Más de 100 manuales y documentos de consulta del curso, organizados por materia. La cuenta gratis incluye una muestra; Pro abre la biblioteca completa.",
      },
      {
        q: "¿Qué mide exactamente el análisis?",
        a: "Tu porcentaje de aciertos por materia y por tema contra el estándar de referencia de 80%, tu constancia (rachas y sesiones) y tus aptitudes del entrenador tipo COMPASS en un radar. Cada módulo alimenta el mismo tablero.",
      },
      {
        q: "¿Yaris y Pathy son lo mismo?",
        a: "No: Yaris es la tutora académica — explica preguntas y resuelve dudas con IA. Pathy es tu copiloto de constancia: rachas, recordatorios y motivación. Uno te enseña; el otro se asegura de que llegues a la sesión.",
      },
    ],
    guiaHref: "/sobre-flightpath",
    guiaLabel: "Conocer FlightPath a fondo",
  },
];

export function moduloBySlug(slug: string): ModuloLanding | undefined {
  return MODULOS_LANDING.find((m) => m.slug === slug);
}
