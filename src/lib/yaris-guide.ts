/**
 * Yaris como guía de la plataforma.
 *
 * Tres piezas, sin dependencias de UI:
 *
 *  1. `GUIDES`: el mapa de FlightPath. Cada entrada sabe qué es una sección,
 *     cómo se usa (explicado sin tecnicismos), cómo la nombra la gente
 *     (incluidas faltas de ortografía: "ratari", "aon", "simulacro") y qué
 *     pasos hay que mostrar con el reflector para llegar a ella.
 *  2. `matchGuide()`: entiende preguntas como "¿cómo veo el Ratari?" sin
 *     gastar IA. Funciona igual para cuentas gratis y Pro: orientarse dentro
 *     de la plataforma nunca debería estar detrás de un candado.
 *  3. Un bus mínimo (`startGuide` / `useActiveGuide`) que el reflector global
 *     (`YarisSpotlight`) escucha para llevar la pantalla al lugar correcto.
 *
 * La IA también puede pedir un recorrido: si su respuesta incluye la marca
 * `[[guia:<id>]]`, el chat la quita del texto y ofrece el botón "Llévame".
 */
import { useSyncExternalStore } from "react";

export type GuideStep = {
  /** Ruta a la que hay que ir antes de iluminar. */
  path: string;
  /** En el Director: destino del globo que se debe seleccionar (código IATA). */
  destination?: string;
  /** Selectores CSS en orden de preferencia; se ilumina el primero visible. */
  target: string[];
  title: string;
  text: string;
  /** Texto del botón para avanzar; por defecto "Siguiente" o "¡Entendido!". */
  cta?: string;
};

export type Guide = {
  id: string;
  /** Nombre corto para chips y botones ("RTARI · Inglés"). */
  label: string;
  /** Grupo en el que vive dentro de la plataforma. */
  area: string;
  /** Respuesta corta y clara: qué es y cómo se usa. HTML simple. */
  answer: string;
  /** Cómo lo llama la gente. Se comparan sin acentos ni mayúsculas. */
  keywords: string[];
  steps: GuideStep[];
};

/* ── Selectores reutilizables ───────────────────────────────────────── */
const hubLink = (path: string) => [
  `[data-tour="submodules"] a[href="${path}"]`,
  `[data-tour="destination-card"]`,
];
const tabLink = (path: string) => [`.fd-tabs a[href="${path}"]`, ".fd-module-code"];
const MAIN = [
  "[data-primary-action]",
  "#flightdeck-main .fd-workspace-content",
  "#flightdeck-main",
];

/** Guía de un submódulo del Director: globo → tarjeta → dentro del módulo. */
function moduleGuide(g: {
  id: string;
  label: string;
  area: string;
  destination: string;
  city: string;
  path: string;
  answer: string;
  keywords: string[];
  hubText: string;
  insideText: string;
}): Guide {
  return {
    id: g.id,
    label: g.label,
    area: g.area,
    answer: g.answer,
    keywords: g.keywords,
    steps: [
      {
        path: "/dashboard",
        destination: g.destination,
        target: hubLink(g.path),
        title: `${g.label} vive en ${g.area}`,
        text: g.hubText || `En el globo elige ${g.area} (${g.city}) y toca ${g.label}.`,
      },
      {
        path: g.path,
        target: MAIN,
        title: "¡Ya estás dentro!",
        text: g.insideText,
        cta: "¡Entendido!",
      },
    ],
  };
}

export const GUIDES: Guide[] = [
  /* ── Aprendizaje · LAX ── */
  moduleGuide({
    id: "rutas",
    label: "Learning Paths",
    area: "Aprendizaje",
    destination: "LAX",
    city: "Los Ángeles",
    path: "/dashboard/rutas",
    answer:
      "Los <b>Learning Paths</b> son tu temario explicado paso a paso: eliges una materia, entras a una lección y avanzas etapa por etapa. Cada lección que terminas suma <b>20 FP</b>.",
    keywords: [
      "learning path",
      "learning paths",
      "ruta",
      "rutas",
      "temario",
      "lecciones",
      "leccion",
      "curso",
      "aprender",
      "teoria",
      "materias",
      "materia",
    ],
    hubText: "Las rutas de estudio están en Aprendizaje. Este es el botón: tócalo y entras.",
    insideText: "Elige una materia y empieza por la primera lección. Tu avance se guarda solo.",
  }),
  moduleGuide({
    id: "flashcards",
    label: "Flashcards",
    area: "Aprendizaje",
    destination: "LAX",
    city: "Los Ángeles",
    path: "/dashboard/flashcards",
    answer:
      "Las <b>Flashcards</b> son tarjetas de repaso: ves el concepto, intentas recordarlo y volteas la tarjeta. Ideales para 10 minutos antes de dormir.",
    keywords: [
      "flashcard",
      "flashcards",
      "tarjetas",
      "tarjeta",
      "repaso",
      "memorizar",
      "memoria de vuelo",
    ],
    hubText: "Las Flashcards están en Aprendizaje. Aquí las abres.",
    insideText: "Escoge un mazo, lee la tarjeta y voltéala. Así fijas los conceptos clave.",
  }),
  moduleGuide({
    id: "clases",
    label: "Clases grabadas",
    area: "Aprendizaje",
    destination: "LAX",
    city: "Los Ángeles",
    path: "/dashboard/clases",
    answer:
      "En <b>Clases grabadas</b> tienes las explicaciones en video. Pausa, regresa y velas las veces que quieras.",
    keywords: [
      "clase",
      "clases",
      "video",
      "videos",
      "grabada",
      "grabadas",
      "grabacion",
      "explicacion en video",
    ],
    hubText: "Las clases en video están en Aprendizaje. Este es el acceso.",
    insideText: "Elige la clase que necesitas y dale play. Puedes volver cuando quieras.",
  }),
  moduleGuide({
    id: "estudiemos",
    label: "Estudiemos Juntos",
    area: "Aprendizaje",
    destination: "LAX",
    city: "Los Ángeles",
    path: "/dashboard/estudiemos",
    answer:
      "<b>Estudiemos Juntos</b> arma una sesión de estudio guiada: le dices cuánto tiempo tienes y Pathy te organiza bloques de estudio y descansos.",
    keywords: [
      "estudiemos",
      "estudiemos juntos",
      "sesion de estudio",
      "sesion guiada",
      "pomodoro",
      "plan de estudio",
      "organizar",
    ],
    hubText: "Las sesiones guiadas están en Aprendizaje. Toca aquí.",
    insideText: "Dile cuánto tiempo tienes y qué quieres estudiar. Pathy arma tu sesión.",
  }),
  /* ── Cuestionarios · MEX ── */
  moduleGuide({
    id: "banco",
    label: "Banco CIAAC",
    area: "Cuestionarios",
    destination: "MEX",
    city: "Ciudad de México",
    path: "/dashboard/banco",
    answer:
      "El <b>banco CIAAC</b> tiene las preguntas del examen con su explicación. Puedes practicar por materia o hacer el <b>simulacro completo</b> como el examen real. Si te equivocas, te explico por qué.",
    keywords: [
      "ciaac",
      "banco",
      "preguntas",
      "cuestionario",
      "cuestionarios",
      "simulador",
      "simulacro",
      "examen",
      "practicar",
      "310",
      "reactivos",
      "examen real",
    ],
    hubText: "Todo lo del examen CIAAC está en Cuestionarios. Este es el botón.",
    insideText:
      "Elige una materia para practicar o lanza el simulacro completo. Al terminar ves tus resultados.",
  }),
  moduleGuide({
    id: "linea-aerea",
    label: "Línea Aérea",
    area: "Cuestionarios",
    destination: "MEX",
    city: "Ciudad de México",
    path: "/dashboard/linea-aerea",
    answer:
      "<b>Línea Aérea</b> es la práctica para el examen de aerolínea: las 5 fuentes que te piden, con sus preguntas y la guía oficial.",
    keywords: [
      "linea aerea",
      "aerolinea",
      "aeromexico",
      "volaris",
      "viva",
      "examen de aerolinea",
      "convocatoria",
    ],
    hubText: "La práctica de aerolínea está en Cuestionarios. Aquí entras.",
    insideText: "Elige una de las fuentes y empieza a practicar.",
  }),
  moduleGuide({
    id: "prueba",
    label: "Ponme a Prueba",
    area: "Cuestionarios",
    destination: "MEX",
    city: "Ciudad de México",
    path: "/dashboard/prueba",
    answer:
      "<b>Ponme a Prueba</b> es un reto corto contra el reloj para medir qué tan bien dominas un tema. Perfecto cuando tienes 5 minutos.",
    keywords: [
      "ponme a prueba",
      "prueba",
      "reto",
      "contra el reloj",
      "rapido",
      "quiz",
      "examen corto",
    ],
    hubText: "El reto rápido está en Cuestionarios. Este es.",
    insideText: "Escoge el tema y empieza el reto. El reloj corre desde la primera pregunta.",
  }),
  /* ── Aptitudes · BOG ── */
  moduleGuide({
    id: "rtari",
    label: "RTARI · Inglés",
    area: "Aptitudes",
    destination: "BOG",
    city: "Bogotá",
    path: "/dashboard/rtari",
    answer:
      "El <b>RTARI</b> es el examen de inglés aeronáutico. Aquí lo practicas <b>hablando de verdad</b>: un examen de 20 ítems o una entrevista con un sinodal por voz. Al final recibes tu nivel OACI estimado y en qué mejorar. También hay ejercicios de comprensión, gramática y vocabulario.",
    keywords: [
      "rtari",
      "ratari",
      "r tari",
      "retari",
      "rtary",
      "ingles",
      "english",
      "entrevista",
      "voz",
      "sinodal",
      "oaci",
      "icao",
      "speaking",
      "hablar",
    ],
    hubText: "El RTARI está en Aptitudes (Bogotá), en el botón INGLÉS. Tócalo y entras.",
    insideText:
      "Aquí inicias tu examen de práctica, tu entrevista por voz o los ejercicios de inglés. Usa audífonos y busca un lugar sin ruido.",
  }),
  moduleGuide({
    id: "compass",
    label: "COMPASS",
    area: "Aptitudes",
    destination: "BOG",
    city: "Bogotá",
    path: "/dashboard/compass",
    answer:
      "<b>COMPASS</b> entrena las aptitudes de piloto que evalúan en selección: coordinación, memoria, orientación, cálculo, lógica y multitarea. Son 7 juegos; cada uno suma <b>10 FP</b> al día.",
    keywords: [
      "compass",
      "aptitudes",
      "coordinacion",
      "orientacion",
      "slalom",
      "multitarea",
      "psicometrico",
      "psicometricos",
      "juegos",
    ],
    hubText: "COMPASS está en Aptitudes (Bogotá). Este es su botón.",
    insideText: "Elige un módulo de aptitud y lee sus instrucciones antes de arrancar.",
  }),
  moduleGuide({
    id: "aon",
    label: "AON",
    area: "Aptitudes",
    destination: "BOG",
    city: "Bogotá",
    path: "/dashboard/aon",
    answer:
      "<b>AON</b> son las pruebas cognitivas con el formato real de la selección de aerolínea: memoria, cálculos, figuras, flechas, instrumentos, conteo, sudoku y más. Cada ejercicio trae su tutorial.",
    keywords: [
      "aon",
      "a o n",
      "cognitivas",
      "cognitiva",
      "prueba cognitiva",
      "seleccion",
      "instrumentos",
      "sudoku",
      "flechas",
      "figuras",
      "tunel",
      "raven",
      "matrices",
      "agilidad mental",
    ],
    hubText: "AON está en Aptitudes (Bogotá). Aquí lo abres.",
    insideText: "Elige un ejercicio. Cada uno te enseña cómo se juega antes de empezar.",
  }),
  /* ── Biblioteca · MIA ── */
  moduleGuide({
    id: "biblioteca",
    label: "Biblioteca",
    area: "Biblioteca",
    destination: "MIA",
    city: "Miami",
    path: "/dashboard/biblioteca",
    answer:
      "La <b>Biblioteca</b> tiene los manuales y documentos oficiales para consultar. Puedes leerlos aquí mismo y preguntarme sobre la página que estás leyendo.",
    keywords: [
      "biblioteca",
      "manual",
      "manuales",
      "pdf",
      "libro",
      "libros",
      "documentos",
      "leer",
      "material",
      "jeppesen",
      "rac",
      "anexo",
    ],
    hubText: "Los manuales están en Biblioteca (Miami). Este es el acceso.",
    insideText: "Busca el manual que necesitas y ábrelo. Si algo no se entiende, pregúntame.",
  }),
  /* ── Comunidad · GRU ── */
  moduleGuide({
    id: "comunidad",
    label: "Ranking",
    area: "Comunidad",
    destination: "GRU",
    city: "São Paulo",
    path: "/dashboard/comunidad",
    answer:
      "En <b>Comunidad</b> ves el <b>ranking</b> de pilotos. Subes estudiando: cada lección, entrevista o juego te da Flight Points (FP).",
    keywords: [
      "ranking",
      "comunidad",
      "tabla",
      "posicion",
      "lugar",
      "competir",
      "leaderboard",
      "otros pilotos",
    ],
    hubText: "El ranking está en Comunidad (São Paulo). Aquí entras.",
    insideText: "Aquí ves tu lugar y el de los demás. Cada sesión de estudio te sube.",
  }),
  /* ── Barra superior y cuenta ── */
  {
    id: "fp",
    label: "Flight Points (FP)",
    area: "Barra superior",
    answer:
      "Los <b>Flight Points (FP)</b> son tus puntos por estudiar: <b>20 FP</b> por lección, <b>50 FP</b> por entrevista RTARI y <b>10 FP</b> por juego de COMPASS. Los ves siempre arriba a la derecha.",
    keywords: [
      "fp",
      "flight points",
      "puntos",
      "mis puntos",
      "cuantos puntos",
      "recompensas",
      "ganar puntos",
    ],
    steps: [
      {
        // En el Director del teléfono el contador está oculto; en Comunidad
        // (donde se ve el ranking) aparece en la barra en todos los tamaños.
        path: "/dashboard/comunidad",
        target: [".fd-points", '[data-tour="hud"]'],
        title: "Tus Flight Points",
        text: "Este contador de arriba muestra tus FP. Aquí en Comunidad ves el ranking: cada lección, entrevista o juego te sube.",
        cta: "¡Entendido!",
      },
    ],
  },
  {
    id: "preparacion",
    label: "Mi preparación",
    area: "Barra superior",
    answer:
      "Tu <b>Preparación</b> es un número de 0 a 100 que estima qué tan listo vas para el examen. La meta es pasar el corte de <b>80</b>. Sube con práctica real.",
    keywords: [
      "preparacion",
      "readiness",
      "que tan listo",
      "que tan lista",
      "corte",
      "calificacion",
      "progreso",
      "nivel",
    ],
    steps: [
      {
        path: "/dashboard",
        target: [".fd-level"],
        title: "Tu nivel de preparación",
        text: "Este número dice qué tan listo vas. Tócalo y ves tu análisis completo.",
        cta: "¡Entendido!",
      },
    ],
  },
  {
    id: "analisis",
    label: "Análisis",
    area: "Tu cuenta",
    answer:
      "En <b>Análisis</b> ves tu progreso real: materias fuertes, materias débiles y cómo vas en cada simulacro.",
    keywords: [
      "analisis",
      "estadisticas",
      "rendimiento",
      "resultados",
      "graficas",
      "fortalezas",
      "debilidades",
      "como voy",
    ],
    steps: [
      {
        path: "/dashboard",
        target: [".fd-avatar"],
        title: "Tu menú de cuenta",
        text: "Todo lo tuyo vive en este círculo con tus iniciales.",
      },
      {
        path: "/dashboard/analisis",
        target: MAIN,
        title: "Este es tu Análisis",
        text: "Aquí ves tus fortalezas y lo que te falta reforzar.",
        cta: "¡Entendido!",
      },
    ],
  },
  {
    id: "bitacora",
    label: "Mi Bitácora",
    area: "Tu cuenta",
    answer:
      "Tu <b>Bitácora</b> es tu diario de vuelo: registra cada sesión, cómo te sentiste y qué quieres mejorar.",
    keywords: ["bitacora", "diario", "registro", "notas", "apuntes"],
    steps: [
      {
        path: "/dashboard",
        target: [".fd-avatar"],
        title: "Tu menú de cuenta",
        text: "La Bitácora está dentro de este menú.",
      },
      {
        path: "/dashboard/bitacora",
        target: MAIN,
        title: "Tu Bitácora",
        text: "Aquí registras cada sesión de estudio.",
        cta: "¡Entendido!",
      },
    ],
  },
  {
    id: "perfil",
    label: "Mi perfil",
    area: "Tu cuenta",
    answer: "En <b>Mi perfil</b> cambias tu nombre, tu avatar, tu escuela y ves tus logros.",
    keywords: [
      "perfil",
      "mi perfil",
      "avatar",
      "foto",
      "nombre",
      "logros",
      "insignias",
      "medallas",
    ],
    steps: [
      {
        path: "/dashboard",
        target: [".fd-avatar"],
        title: "Tu menú de cuenta",
        text: "Tu perfil está en este círculo con tus iniciales.",
      },
      {
        path: "/dashboard/perfil",
        target: MAIN,
        title: "Tu perfil",
        text: "Aquí editas tus datos y ves tus logros.",
        cta: "¡Entendido!",
      },
    ],
  },
  {
    id: "facturacion",
    label: "Facturación y plan",
    area: "Tu cuenta",
    answer:
      "En <b>Facturación</b> ves tu plan actual, tus pagos y puedes cambiar o cancelar tu suscripción. Para mejorar a Pro ve a <b>Planes</b>.",
    keywords: [
      "factura",
      "facturacion",
      "pago",
      "pagos",
      "cobro",
      "tarjeta de credito",
      "cancelar",
      "suscripcion",
      "mi plan",
      "recibo",
    ],
    steps: [
      {
        path: "/dashboard",
        target: [".fd-avatar"],
        title: "Tu menú de cuenta",
        text: "Facturación está dentro de este menú.",
      },
      {
        path: "/dashboard/facturacion",
        target: MAIN,
        title: "Tu facturación",
        text: "Aquí ves tu plan y tus pagos.",
        cta: "¡Entendido!",
      },
    ],
  },
  {
    id: "planes",
    label: "Planes · Pro",
    area: "Configuración",
    answer:
      "En <b>Planes</b> comparas Básica y <b>Pro</b>. Con Pro tienes IA sin límite conmigo, entrevistas RTARI y todo el contenido.",
    keywords: [
      "planes",
      "plan",
      "pro",
      "premium",
      "precio",
      "precios",
      "cuanto cuesta",
      "mejorar plan",
      "upgrade",
      "comprar",
    ],
    steps: [
      {
        path: "/dashboard/planes",
        target: MAIN,
        title: "Los planes",
        text: "Aquí comparas y eliges tu plan.",
        cta: "¡Entendido!",
      },
    ],
  },
  {
    id: "configuracion",
    label: "Configuración",
    area: "Configuración",
    answer:
      "En <b>Configuración</b> ajustas cómo te hablo (formal, normal o amiga), el largo de mis respuestas, sonidos, notificaciones y más.",
    keywords: [
      "configuracion",
      "ajustes",
      "settings",
      "tono",
      "notificaciones",
      "sonido",
      "modo",
      "preferencias",
      "cambiar contrasena",
      "contrasena",
    ],
    steps: [
      {
        path: "/dashboard",
        target: [
          '.fd-hub-nav a[href="/dashboard/configuracion"]',
          '.fd-mobile-tabs a[href="/dashboard/configuracion"]',
          ".fd-avatar",
        ],
        title: "Configuración",
        text: "Desde aquí entras a ajustar tu cabina.",
      },
      {
        path: "/dashboard/configuracion",
        target: MAIN,
        title: "Ajusta tu cabina",
        text: "Aquí cambias mi tono, notificaciones y preferencias.",
        cta: "¡Entendido!",
      },
    ],
  },
  {
    id: "recordatorios",
    label: "Recordatorios",
    area: "Barra superior",
    answer:
      "Los <b>Recordatorios</b> te avisan cuándo te toca estudiar. Los ves en la campanita de arriba y los programas en la sección Recordatorios.",
    keywords: [
      "recordatorio",
      "recordatorios",
      "alarma",
      "aviso",
      "avisos",
      "campana",
      "campanita",
      "notificacion",
      "horario",
    ],
    steps: [
      {
        path: "/dashboard",
        target: ['button[aria-label="Recordatorios y notificaciones"]'],
        title: "La campanita",
        text: "Aquí aparecen tus próximos recordatorios.",
      },
      {
        path: "/dashboard/recordatorios",
        target: MAIN,
        title: "Programa tus vuelos",
        text: "Crea un recordatorio con el día y la hora que quieras estudiar.",
        cta: "¡Entendido!",
      },
    ],
  },
  {
    id: "director",
    label: "El Director (inicio)",
    area: "Inicio",
    answer:
      "El <b>Director</b> es tu pantalla de inicio: un globo con 6 destinos (Aprendizaje, Cuestionarios, Aptitudes, Biblioteca, Comunidad y Multijugador). Eliges un destino, ves sus secciones y entras. Para regresar desde cualquier lado, toca <b>HUB</b> arriba a la izquierda o la tecla <b>ESC</b>.",
    keywords: [
      "inicio",
      "director",
      "globo",
      "home",
      "menu principal",
      "regresar",
      "volver",
      "pantalla principal",
      "hub",
      "destinos",
    ],
    steps: [
      {
        path: "/dashboard",
        target: [".fd-destinations"],
        title: "Tus 6 destinos",
        text: "Cada boleto es un módulo. Toca uno y el globo vuela hacia allá.",
      },
      {
        path: "/dashboard",
        target: ['[data-tour="destination-card"]'],
        title: "La tarjeta del destino",
        text: "Aquí ves qué hay dentro del destino. Toca una sección para entrar.",
        cta: "¡Entendido!",
      },
    ],
  },
  {
    id: "yaris",
    label: "Hablar con Yaris",
    area: "Siempre visible",
    answer:
      "¡Soy yo! Me encuentras siempre en la <b>burbuja de abajo a la derecha</b>. Pregúntame dudas de la plataforma, de cualquier tema del examen, o pídeme que te lleve a una sección.",
    keywords: ["yaris", "ayuda", "chat", "asistente", "tutora", "soporte", "hablar contigo"],
    steps: [
      {
        path: "/dashboard",
        target: ["[data-yaris-bubble]"],
        title: "Aquí estoy siempre",
        text: "Toca esta burbuja cuando quieras. Estoy en todas las pantallas.",
        cta: "¡Entendido!",
      },
    ],
  },
];

export const GUIDE_BY_ID = new Map(GUIDES.map((g) => [g.id, g]));

/* ── Respuestas de soporte que no llevan a una pantalla ─────────────── */
export type HelpTopic = { id: string; keywords: string[]; answer: string; guide?: string };

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: "problema",
    keywords: [
      "error",
      "falla",
      "no funciona",
      "no me funciona",
      "no me carga",
      "no me sirve",
      "no abre",
      "no se abre",
      "no me deja",
      "no carga",
      "bug",
      "problema",
      "se trabo",
      "se congela",
      "no sirve",
      "pantalla blanca",
      "reportar",
    ],
    answer:
      "¡Uy, perdón! Prueba esto: <b>1)</b> recarga la página, <b>2)</b> revisa tu internet, <b>3)</b> si sigue, cuéntame aquí qué pantalla era y qué pasó. Si es un ejercicio, usa el botón <b>Reportar problema</b> dentro de la pregunta y el equipo lo revisa.",
  },
  {
    id: "contrasena",
    keywords: [
      "olvide mi contrasena",
      "no puedo entrar",
      "recuperar contrasena",
      "restablecer",
      "login",
      "iniciar sesion",
    ],
    answer:
      "Si olvidaste tu contraseña, cierra sesión y en la pantalla de entrada toca <b>¿Olvidaste tu contraseña?</b>. Te llega un correo para crear una nueva.",
  },
  {
    id: "como-empiezo",
    keywords: [
      "por donde empiezo",
      "como empiezo",
      "que hago primero",
      "no se que hacer",
      "estoy perdido",
      "estoy perdida",
      "recomiendas",
      "primer paso",
    ],
    answer:
      "Mi receta para empezar: <b>1)</b> haz un <b>simulacro CIAAC</b> para saber dónde estás, <b>2)</b> estudia en <b>Learning Paths</b> las materias donde fallaste, <b>3)</b> repite el simulacro cada semana. Si te ayuda, te llevo al banco CIAAC ahora.",
    guide: "banco",
  },
  {
    id: "celular",
    keywords: ["celular", "telefono", "movil", "app", "descargar", "instalar", "tablet", "ipad"],
    answer:
      "FlightPath funciona en el navegador de tu celular, tablet o compu, sin instalar nada. Tu avance se sincroniza solo entre dispositivos.",
  },
  {
    id: "ejercicio",
    keywords: [
      "como funciona un ejercicio",
      "como funcionan los ejercicios",
      "como funcionan las preguntas",
      "como se juega",
      "ejercicios",
      "como se hacen los ejercicios",
      "como respondo",
      "como contesto",
      "explicacion de la respuesta",
      "por que me equivoque",
    ],
    answer:
      "En cada pregunta: <b>1)</b> lee y elige tu respuesta, <b>2)</b> te digo al instante si fue correcta, <b>3)</b> abre la explicación. Si quieres una pista <b>antes</b> de contestar, toca el botón de Yaris dentro de la pregunta y te guío sin darte la respuesta.",
  },
];

/* ── Entender la pregunta ─────────────────────────────────────────────── */
export function normalize(s: string) {
  return ` ${s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9ñ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()} `;
}

/** Palabras que indican "llévame / muéstrame dónde está". */
const NAV_HINTS = [
  "donde",
  "como veo",
  "como entro",
  "como llego",
  "como abro",
  "como accedo",
  "como encuentro",
  "llevame",
  "muestrame",
  "ensename",
  "abre",
  "abrir",
  "ir a",
  "quiero ver",
  "no encuentro",
  "no lo encuentro",
  "no la encuentro",
  "ubico",
  "esta el",
  "esta la",
  "busco",
  "guiame",
  "guia",
];

export type GuideMatch =
  { kind: "guide"; guide: Guide; navigate: boolean } | { kind: "topic"; topic: HelpTopic } | null;

function score(text: string, keywords: string[]) {
  let best = 0;
  for (const k of keywords) {
    const key = normalize(k);
    if (text.includes(key)) best = Math.max(best, key.trim().length + 2);
  }
  return best;
}

/**
 * Interpreta una pregunta libre. Devuelve la guía más probable y si la
 * persona pidió que la lleven (para lanzar el reflector sin preguntar).
 */
export function matchGuide(question: string): GuideMatch {
  const text = normalize(question);
  let topic: HelpTopic | null = null;
  let topicScore = 0;
  for (const t of HELP_TOPICS) {
    const s = score(text, t.keywords);
    if (s > topicScore) {
      topic = t;
      topicScore = s;
    }
  }
  let guide: Guide | null = null;
  let guideScore = 0;
  for (const g of GUIDES) {
    const s = score(text, g.keywords);
    if (s > guideScore) {
      guide = g;
      guideScore = s;
    }
  }
  const navigate = NAV_HINTS.some((h) => text.includes(normalize(h)));
  // Una frase de soporte larga ("no puedo entrar") gana a una palabra suelta.
  if (topic && topicScore >= guideScore) return { kind: "topic", topic };
  if (guide) return { kind: "guide", guide, navigate };
  return null;
}

/** Quita `[[guia:id]]` de una respuesta de la IA y devuelve la guía pedida. */
export function extractGuideTag(html: string): { html: string; guide: Guide | null } {
  let guide: Guide | null = null;
  const clean = html.replace(/\[\[\s*gu[ií]a\s*:\s*([a-z-]+)\s*\]\]/gi, (_m, id: string) => {
    guide = guide ?? GUIDE_BY_ID.get(id.toLowerCase()) ?? null;
    return "";
  });
  return { html: clean.trim(), guide };
}

/** Mapa compacto que recibe la IA en modo "ayuda de la plataforma". */
export function platformMapForAI(): string {
  return GUIDES.map(
    (g) => `- ${g.id}: ${g.label} (${g.area}) — ${g.answer.replace(/<[^>]+>/g, "")}`,
  ).join("\n");
}

/* ── Bus del reflector ────────────────────────────────────────────────── */
export type ActiveGuide = { guide: Guide; step: number; key: number };

let active: ActiveGuide | null = null;
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function startGuide(id: string) {
  const guide = GUIDE_BY_ID.get(id);
  if (!guide) return false;
  active = { guide, step: 0, key: ++seq };
  emit();
  return true;
}
export function nextGuideStep() {
  if (!active) return;
  if (active.step >= active.guide.steps.length - 1) active = null;
  else active = { ...active, step: active.step + 1 };
  emit();
}
export function prevGuideStep() {
  if (!active || active.step === 0) return;
  active = { ...active, step: active.step - 1 };
  emit();
}
export function stopGuide() {
  active = null;
  emit();
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function useActiveGuide() {
  return useSyncExternalStore(
    subscribe,
    () => active,
    () => null,
  );
}

/* ── Pedirle al Director que gire el globo ────────────────────────────── */
export const DIRECTOR_SELECT_EVENT = "fp:director-select";
export function selectDirectorDestination(code: string) {
  window.dispatchEvent(new CustomEvent(DIRECTOR_SELECT_EVENT, { detail: code }));
}

/* ── Abrir el chat de Yaris desde cualquier lugar ─────────────────────── */
export const OPEN_YARIS_EVENT = "fp:yaris-open";
export function openYarisHelp(prompt?: string) {
  window.dispatchEvent(new CustomEvent(OPEN_YARIS_EVENT, { detail: prompt ?? null }));
}
