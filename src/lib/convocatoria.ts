/**
 * Fuente única de la próxima aplicación registrada del examen CIAAC.
 *
 * La consumen /ciaac (countdown), /convocatoria-ciaac-2026 y la
 * calculadora. Al pasar la fecha, las páginas cambian solas a su estado
 * "aplicación pasada" (ver ciaacYaPaso) — aun así, actualiza estas
 * constantes en cuanto se conozca el siguiente periodo para volver al
 * estado "fecha registrada". Protocolo completo en SEO.md.
 */

export const PROXIMO_CIAAC = "2026-08-17T08:00:00-06:00";
export const PROXIMO_CIAAC_TEXTO = "17 de agosto de 2026";
/** "17 ago" para cajas de fecha compactas. */
export const PROXIMO_CIAAC_CORTO = "17 ago";

/**
 * true cuando la aplicación registrada ya quedó atrás (con 12 h de margen:
 * el propio día del examen la página sigue en modo "es hoy"). Se evalúa por
 * render — con SSR, el servidor decide en cada request, así que el sitio
 * nunca muestra una convocatoria caduca aunque nadie edite el código.
 */
export function ciaacYaPaso(ahora: number = Date.now()): boolean {
  return ahora > new Date(PROXIMO_CIAAC).getTime() + 12 * 3600 * 1000;
}

/* ─── Convocatoria de línea aérea (ASPA · Aeroméxico Connect) ────────── */

/**
 * Estado de la convocatoria de Primer Oficial Embraer 190.
 *
 * Esta bandera es el ÚNICO interruptor: la landing pública
 * (`/convocatoria-aeromexico`) y el módulo del dashboard leen de aquí todo su
 * texto de estado — distintivos, titulares, CTAs, metadatos, preguntas
 * frecuentes y aviso legal. Cambiarla de valor cambia la página entera; no
 * hace falta editar copy suelto en el JSX.
 *
 * Al cerrarse un proceso se pone en `false` y la página pasa sola al discurso
 * de referencia histórica y práctica independiente, sin prometer que
 * las fechas, requisitos o temarios se mantengan en futuros procesos.
 */
export const LA_CONVOCATORIA_ABIERTA = false;

export const ASPA_CONVOCATORIAS_URL = "https://aspatrabajo.org.mx/convocatorias";
export const ASPA_E190_T1_2027_URL =
  "https://aspatrabajo.org.mx/convocatorias/primer-oficial-embraer-190-t1-2027";
export const ASPA_B737_URL =
  "https://aspatrabajo.org.mx/convocatorias/primer-oficial-b737-ng-max-dic-2026";
export const ASPA_B737_FECHA_CIERRE = "14 de diciembre a las 23:59 (hora de CDMX)";

export interface ConvocatoriaCopy {
  /** Etiqueta corta de estado (distintivos y cintillos). */
  estado: string;
  /** Aviso largo, en una línea, para cintillos y avisos de página. */
  aviso: string;
  /** Cierre del cintillo: qué es esta página y qué no. */
  cintilloCierre: string;
  /** Segunda línea del titular del hero. */
  heroAccent: string;
  heroParrafo: string;
  /** Texto de los botones de compra. */
  cta: string;
  /** Frase de la tarjeta flotante del hero. */
  heroTarjeta: string;
  requisitosSub: string;
  temarioSub: string;
  evaluacionesSub: string;
  comprarAccent: string;
  comprarParrafo: string;
  planParrafo: string;
  cierreTitulo: string;
  cierreAccent: string;
  cierreParrafo: string;
  /** Primera frase del aviso de no afiliación. */
  avisoLegalEstado: string;
  metaTitle: string;
  metaDescription: string;
  ogTitle: string;
  ogDescription: string;
  twitterDescription: string;
  cursoDescription: string;
  /** Bajada del hero del módulo del dashboard, tras el aviso de estado. */
  tableroParrafo: string;
  /** Preguntas frecuentes que dependen del estado; van antes de las fijas. */
  faqs: { q: string; a: string }[];
}

const ABIERTA: ConvocatoriaCopy = {
  estado: "Convocatoria activa",
  aviso:
    "La convocatoria de Primer Oficial Embraer 190 está abierta. Las fechas, los requisitos vigentes y el registro los publica ASPA de México en sus canales oficiales.",
  cintilloCierre:
    "Aquí preparas el examen teórico; el proceso lo administra ASPA de México y sus publicaciones son la única fuente válida.",
  heroAccent: "Primer Oficial Embraer 190.",
  heroParrafo:
    "La convocatoria está abierta y el examen teórico es la primera puerta. Practica el temario publicado — ATP, PHAK, Jeppesen General Airway Manual, CPAM y OACI Anexo 10 — con un cuestionario que te dice exactamente dónde estás fallando.",
  cta: "Comprar acceso al cuestionario",
  heroTarjeta: "una sola ruta de práctica.",
  requisitosSub:
    "ASPA de México invita a unirse a su grupo de pilotos como Primer Oficial de la flota Embraer 190 de Aeroméxico Connect. Esto es lo que pide el proceso — confirma la lista vigente en la publicación oficial antes de armar tu expediente.",
  temarioSub:
    "Estas son las cinco fuentes que define la empresa para el examen de Primer Oficial Embraer 190, y las materias de FlightPath con las que practicas cada una.",
  evaluacionesSub:
    "El examen teórico es la primera puerta. Llega con el temario dominado y el resto del proceso se vuela mejor.",
  comprarAccent: "practica hasta dominarlo.",
  comprarParrafo:
    "El cuestionario Embraer 190 — Primer Oficial vive dentro de FlightPath Pro: practicas el temario publicado completo, mides tu avance por materia y repites los temas débiles hasta que el examen teórico deje de ser incógnita.",
  planParrafo:
    "Acceso Pro a toda la plataforma: cuestionario de la convocatoria, banco completo, simulacros y tutor IA. Sin plazos forzosos.",
  cierreTitulo: "El examen teórico",
  cierreAccent: "se gana practicando.",
  cierreParrafo:
    "Llega a la convocatoria con las 5 fuentes del temario dominadas y tu preparación medida materia por materia.",
  avisoLegalEstado:
    "FlightPath no anuncia, gestiona ni garantiza ningún proceso de selección: las fechas, requisitos y resultados los publica exclusivamente ASPA de México.",
  metaTitle: "Convocatoria Aeroméxico · ASPA — Primer Oficial Embraer 190 | FlightPath",
  metaDescription:
    "La convocatoria de Primer Oficial Embraer 190 (ASPA · Aeroméxico Connect) está abierta. Practica el temario del examen teórico — ATP, PHAK, Jeppesen General Airway Manual, CPAM y OACI Anexo 10 — con el cuestionario de FlightPath.",
  ogTitle: "Convocatoria Aeroméxico · ASPA — Primer Oficial Embraer 190",
  ogDescription:
    "Convocatoria abierta. Practica el temario del examen teórico: ATP, PHAK, Jeppesen, CPAM y OACI Anexo 10, con banco propio y simulacros cronometrados.",
  twitterDescription:
    "Prepara el temario de la convocatoria (ATP, PHAK, Jeppesen, CPAM y OACI Anexo 10) con un banco propio de 2,800+ preguntas, simulacros cronometrados y tutor IA.",
  cursoDescription:
    "Cuestionario de práctica del temario publicado: ATP, PHAK, Jeppesen General Airway Manual, CPAM y OACI Anexo 10, con banco propio de 2,800+ preguntas, simulacros cronometrados y tutor IA.",
  tableroParrafo:
    "Este es tu tablero para llegar al examen teórico con el temario dominado: cada cuestionario es un mini simulador en modo aprendiendo, con feedback inmediato y Yaris explicándote cada pregunta.",
  faqs: [
    {
      q: "¿La convocatoria de Aeroméxico Connect sigue abierta?",
      a: "Sí. La convocatoria de Primer Oficial Embraer 190 está abierta. Las fechas de registro, los requisitos vigentes y el detalle del proceso los publica ASPA de México en sus canales oficiales: revísalos ahí antes de inscribirte, porque son la única fuente válida.",
    },
    {
      q: "La convocatoria ya está abierta, ¿por dónde empiezo?",
      a: "Por el examen teórico: es la primera puerta y la única que puedes ganar estudiando desde hoy. Si vas con el tiempo encima, arranca con simulacros cronometrados para ubicar tus materias débiles y ataca esas primero, en vez de leer las cinco fuentes de corrido.",
    },
    {
      q: "¿Qué es la convocatoria de ASPA y Aeroméxico Connect?",
      a: "ASPA de México invita a pilotos a unirse como Primer Oficial de la flota Embraer 190 de Aeroméxico Connect. El proceso incluye un examen teórico sobre el temario oficial, la evaluación AON (Aviation Suite, con prueba de inglés), una evaluación en simulador y una entrevista con panel.",
    },
    {
      q: "¿Qué requisitos pide la convocatoria de ASPA?",
      a: "Edad de 18 a 50 años con 11 meses, nacionalidad mexicana por nacimiento, 250 horas de vuelo certificadas en bitácora (mínimo 180 de vuelo real y hasta 70 de simulador), carta de presentación de ASPA y expediente completo y actualizado en el archivo del sindicato. Verifica la lista vigente en la publicación oficial.",
    },
  ],
};

const CERRADA: ConvocatoriaCopy = {
  estado: "Registro E190 cerrado",
  aviso: "El registro de Primer Oficial Embraer 190 de Aeroméxico Connect cerró el 30 de noviembre de 2026.",
  cintilloCierre: "Este material corresponde al proceso de noviembre. FlightPath es práctica independiente.",
  heroAccent: "Primer Oficial Embraer 190.",
  heroParrafo:
    "Esta página conserva el temario publicado para el E190 en noviembre de 2026. En FlightPath puedes practicar esos contenidos de forma independiente; no son la guía oficial del Boeing 737 ni anticipan requisitos de futuras convocatorias.",
  cta: "Practicar con FlightPath",
  heroTarjeta: "referencia del proceso de noviembre.",
  requisitosSub:
    "Estos fueron los requisitos publicados para el Embraer 190 de Aeroméxico Connect en noviembre de 2026. No aplican al Boeing 737 NG/MAX. Confirma los requisitos de cada proceso con ASPA.",
  temarioSub:
    "Estas son las cinco fuentes publicadas para el examen de Primer Oficial Embraer 190 de noviembre y las materias de FlightPath con las que puedes practicarlas.",
  evaluacionesSub:
    "Consulta las etapas publicadas para el proceso E190 de noviembre. No son una lista de requisitos para otras convocatorias.",
  comprarAccent: "práctica independiente.",
  comprarParrafo:
    "El cuestionario Embraer 190 está en FlightPath Pro. Puedes repasar las materias del temario de noviembre y ver tu avance. Para participar en otra convocatoria, usa la guía oficial del proceso correspondiente.",
  planParrafo:
    "Acceso Pro a toda la plataforma: práctica de línea aérea, banco completo, simulacros y tutor IA. Sin plazos forzosos.",
  cierreTitulo: "Sigue practicando,",
  cierreAccent: "a tu ritmo.",
  cierreParrafo:
    "Usa el banco de FlightPath para repasar. Para fechas, requisitos y guías de nuevos procesos, consulta directamente a ASPA de México.",
  avisoLegalEstado:
    "El registro E190 de noviembre está cerrado. FlightPath no anuncia, gestiona ni garantiza procesos de selección: las fechas, requisitos y resultados los publica ASPA de México.",
  metaTitle: "Convocatoria Aeroméxico E190: registro cerrado | FlightPath",
  metaDescription:
    "El registro de Primer Oficial Embraer 190 de Aeroméxico Connect cerró el 30 de noviembre de 2026. Consulta el temario histórico y practica de forma independiente con FlightPath.",
  ogTitle: "Aeroméxico Connect E190: registro cerrado",
  ogDescription:
    "El registro E190 cerró el 30 de noviembre. Consulta el temario histórico; el Boeing 737 NG/MAX es una convocatoria distinta.",
  twitterDescription:
    "Registro E190 de noviembre cerrado. Consulta el temario histórico y practica de forma independiente en FlightPath.",
  cursoDescription:
    "Cuestionario de práctica independiente basado en el temario publicado para Primer Oficial Embraer 190 en noviembre de 2026. No es material oficial de ASPA ni del Boeing 737 NG/MAX.",
  tableroParrafo:
    "Practica las materias del temario E190 publicado en noviembre. Los cuestionarios no reemplazan la guía oficial de otra convocatoria.",
  faqs: [
    {
      q: "¿La convocatoria de Aeroméxico Connect sigue abierta?",
      a: "No. El registro de Primer Oficial Embraer 190 cerró el 30 de noviembre de 2026. ASPA prevé otro proceso Embraer 190 para el primer trimestre de 2027. Aún no abre el registro ni hay fecha exacta; ese proceso tiene un temario distinto.",
    },
    {
      q: "¿Puedo seguir practicando aunque cerró el registro?",
      a: "Sí. FlightPath mantiene el cuestionario como práctica independiente de los temas publicados para el E190 en noviembre. El contenido de otras convocatorias puede ser distinto; consulta la guía oficial de cada proceso.",
    },
    {
      q: "¿Qué fue la convocatoria de ASPA y Aeroméxico Connect?",
      a: "Fue el proceso de noviembre de 2026 para Primer Oficial de la flota Embraer 190 de Aeroméxico Connect. Incluyó evaluación teórica, AON, simulador y entrevista con panel. El registro ya cerró.",
    },
    {
      q: "¿Qué requisitos pedía la convocatoria de ASPA?",
      a: "Los requisitos de esta página corresponden al proceso E190 de noviembre de 2026. Para cualquier registro nuevo, revisa directamente la publicación oficial de ASPA.",
    },
  ],
};

/** Todo el texto de la landing y del módulo, según el estado vigente. */
export const LA_CONVOCATORIA_COPY: ConvocatoriaCopy = LA_CONVOCATORIA_ABIERTA ? ABIERTA : CERRADA;

/** Atajos usados en varios lugares. */
export const LA_CONVOCATORIA_ESTADO = LA_CONVOCATORIA_COPY.estado;
export const LA_CONVOCATORIA_AVISO = LA_CONVOCATORIA_COPY.aviso;
