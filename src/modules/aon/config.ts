/**
 * Catálogo de ejercicios AON.
 *
 * Los valores numéricos (duraciones, reactivos y parámetros por nivel en cada
 * generador) son la configuración inicial propuesta para FlightPath. Están
 * centralizados para ajustarlos tras pruebas de balance sin tocar la
 * estructura de los ejercicios. Cambiar formatos exige subir
 * `AON_ENGINE_VERSION`: las comparaciones sólo usan sesiones de la misma versión.
 */
import type { FPIconName } from "@/components/ui/fp-icon";
import type { AonExerciseId, AonMode } from "./types";

export const AON_ENGINE_VERSION = 1;

export interface AonTutorialDef {
  /** Pantalla 1 — qué habilidad evalúa y qué debe conseguir el usuario. */
  objective: string;
  goal: string;
  /** Pantalla 2 — teclas, botones o interacciones. */
  controls: { keys: string; action: string }[];
  /** Pantalla 3 — qué hará en la demostración guiada. */
  demoIntro: string;
  /** Pantalla 4 — reglas principales. */
  rules: string[];
}

export interface AonExerciseDef {
  id: AonExerciseId;
  /** Nombre descriptivo de FlightPath (no oficial). */
  name: string;
  /** Habilidad que desarrolla (línea corta, en mayúsculas en la tarjeta). */
  skill: string;
  description: string;
  icon: FPIconName;
  /** Practice: reactivos/rondas por sesión (0 = continuo) y duración (s, continuo). */
  practiceItems: number;
  practiceSec: number;
  /** Exam: duración total (s) y reactivos/rondas (0 = continuo). */
  examSec: number;
  examItems: number;
  /** Descripción de cada nivel en este ejercicio (5 entradas). */
  levelNotes: [string, string, string, string, string];
  examFinal: string;
  tips: string[];
  tutorial: AonTutorialDef;
}

export const AON_EXERCISES: AonExerciseDef[] = [
  {
    id: "calculos",
    name: "Cálculos",
    skill: "Razonamiento numérico y geometría",
    description:
      "Resuelve áreas, volúmenes, conversiones y porcentajes con precisión y rapidez bajo presión de tiempo. Sin calculadora.",
    icon: "scale",
    practiceItems: 8,
    practiceSec: 0,
    examSec: 16 * 60,
    examItems: 20,
    levelNotes: [
      "Operaciones básicas, porcentajes directos y regla de tres sencilla. Resultados enteros.",
      "Porcentajes inversos, conversiones directas y geometría básica. Dos pasos.",
      "Problemas combinados, áreas, volúmenes y conversiones con decimales.",
      "Varios pasos, porcentajes combinados y conversiones entre distintas unidades.",
      "Problemas complejos que combinan conceptos y exigen elegir la fórmula.",
    ],
    examFinal:
      "Problemas que combinan dos o más conceptos con datos que debes identificar y descartar.",
    tips: [
      "Estima antes de calcular: descarta la opción imposible.",
      "Revisa las unidades del enunciado y de la respuesta.",
      "Los distractores salen de errores típicos: no te quedes con el primer número parecido.",
    ],
    tutorial: {
      objective:
        "Evalúa razonamiento matemático, agilidad numérica y resolución de problemas sin calculadora.",
      goal: "Lee el problema, calcula mentalmente o en papel y elige la única respuesta correcta entre A, B y C.",
      controls: [
        { keys: "Clic", action: "Selecciona una opción y confirma con «Siguiente»." },
        { keys: "A · B · C  o  1 · 2 · 3", action: "Selecciona la opción con el teclado." },
        { keys: "Enter", action: "Confirma la respuesta / avanza." },
      ],
      demoIntro: "Resuelve dos problemas de ejemplo. Después de responder verás el procedimiento.",
      rules: [
        "Tres opciones por pregunta; sólo una es correcta.",
        "No se permite calculadora.",
        "En Examen no verás si acertaste hasta el reporte final.",
      ],
    },
  },
  {
    id: "conteo",
    name: "Conteo en movimiento",
    skill: "Atención visual y conteo dinámico",
    description:
      "Rastrea y cuenta con exactitud los puntos que se mueven y rebotan dentro de un círculo. Selecciona el total antes de que se agote el tiempo.",
    icon: "eye",
    practiceItems: 6,
    practiceSec: 0,
    examSec: 2 * 60 + 30,
    examItems: 10,
    levelNotes: [
      "4 a 6 puntos. Movimiento lento, trayectorias sencillas y tiempo suficiente para contar.",
      "6 a 9 puntos. Movimiento moderado y más cruces entre trayectorias.",
      "10 a 12 puntos. Mayor velocidad, cruces frecuentes y menos tiempo de observación.",
      "13 a 16 puntos. Movimiento rápido y menor margen para contar.",
      "17 a 20 puntos. Alta velocidad, cruces constantes y observación reducida.",
    ],
    examFinal: "Hasta 22 puntos con velocidad y observación más exigentes que el nivel 5.",
    tips: [
      "Agrupa los puntos por zonas antes de que se crucen.",
      "No persigas un solo punto: cuenta por bloques.",
      "Responde antes de que se agote la ventana de respuesta.",
    ],
    tutorial: {
      objective:
        "Evalúa atención sostenida, percepción visual y procesamiento de estímulos en movimiento.",
      goal: "Observa los puntos que rebotan dentro del círculo y determina cuántos hay en total.",
      controls: [
        { keys: "Clic", action: "Elige una de las cinco cápsulas con el total." },
        {
          keys: "1 · 2 · 3 · 4 · 5",
          action: "Selecciona la cápsula correspondiente con el teclado.",
        },
      ],
      demoIntro: "Cuenta dos rondas lentas. Verás el total correcto al responder.",
      rules: [
        "Los puntos nunca dejan de moverse durante la observación.",
        "Al terminar la observación el movimiento se detiene y aparecen las opciones.",
        "Si no respondes a tiempo, la ronda cuenta como omitida.",
      ],
    },
  },
  {
    id: "figuras",
    name: "Coincidencia de figuras",
    skill: "Velocidad de reacción y concentración",
    description:
      "Compara dos figuras que cambian sin parar y confirma en milisegundos únicamente cuando sean idénticas en forma y orientación.",
    icon: "star",
    practiceItems: 0,
    practiceSec: 50,
    examSec: 3 * 60,
    examItems: 0,
    levelNotes: [
      "Figuras básicas con diferencias evidentes. Cambio cada 1.5 s.",
      "Más variedad de figuras y diferencias de orientación. Cambio cada 1.3 s.",
      "Más figuras y orientaciones combinadas. Cambio cada 1.1 s.",
      "Mayor variedad de formas y orientaciones. Cambio cada 0.9 s.",
      "Figuras muy parecidas con diferencias sutiles. Cambio cada 0.8 s.",
    ],
    examFinal: "Diferencias especialmente sutiles y transiciones más rápidas que el nivel 5.",
    tips: [
      "Responde sólo ante una coincidencia exacta: forma y orientación.",
      "No anticipes: una pulsación ante figuras distintas cuenta como error.",
      "Mira el centro entre ambas figuras para captarlas a la vez.",
    ],
    tutorial: {
      objective: "Evalúa discriminación visual, atención selectiva y velocidad de procesamiento.",
      goal: "Presiona IGUAL sólo cuando ambas figuras sean exactamente iguales en forma y orientación.",
      controls: [
        { keys: "Barra espaciadora", action: "Indica que las figuras son iguales." },
        { keys: "Clic en IGUAL", action: "Alternativa con mouse o pantalla táctil." },
        { keys: "(no presionar)", action: "Cuando las figuras sean diferentes." },
      ],
      demoIntro: "Practica unos segundos a ritmo lento. Cada respuesta se marca en verde o rojo.",
      rules: [
        "Una coincidencia sólo es válida si forma y orientación son idénticas.",
        "Las figuras cambian aunque no respondas.",
        "Las coincidencias no detectadas y las pulsaciones ante figuras distintas restan.",
      ],
    },
  },
  {
    id: "flechas",
    name: "Dirección con flechas",
    skill: "Orientación direccional relativa",
    description:
      "Actualiza mentalmente el rumbo del avión paso a paso siguiendo giros consecutivos desde su propia perspectiva.",
    icon: "compass",
    practiceItems: 8,
    practiceSec: 0,
    examSec: 4 * 60,
    examItems: 18,
    levelNotes: [
      "Siempre inicia mirando ARRIBA. Flechas ↑ → ←, 2 a 3 flechas visibles a la vez.",
      "Orientación inicial aleatoria. Flechas ↑ → ←, 3 a 4 flechas visibles.",
      "Se agregan medias vueltas (↓). 4 a 5 flechas visibles.",
      "Las cuatro flechas, 5 a 6, presentadas una a una (≈1 s por flecha).",
      "Las cuatro flechas, 6 a 8, presentación rápida (≈0.75 s) y tiempo de respuesta limitado.",
    ],
    examFinal: "Secuencias de hasta 9 flechas, menos tiempo entre instrucciones y para responder.",
    tips: [
      "Los giros son relativos al avión, no a la pantalla.",
      "Actualiza la orientación en cada flecha: no intentes sumarlas al final.",
      "Un ↓ siempre invierte el sentido; dos ↓ se anulan.",
    ],
    tutorial: {
      objective:
        "Evalúa orientación espacial, rotación mental y memoria de trabajo desde una perspectiva egocéntrica.",
      goal: "Interpreta cada flecha como un giro del avión y di hacia dónde apunta su nariz al final.",
      controls: [
        { keys: "↑ ↓ ← →", action: "Responde la orientación final con las teclas de dirección." },
        { keys: "Clic", action: "O elige ARRIBA, DERECHA, ABAJO o IZQUIERDA en pantalla." },
      ],
      demoIntro:
        "↑ mantiene el rumbo, → gira 90° a la derecha del avión, ← gira 90° a su izquierda y ↓ da media vuelta. Resuelve los ejemplos.",
      rules: [
        "El avión nunca se mueve ni gira en pantalla: imagina cada giro.",
        "Cada giro se aplica sobre la orientación que resultó del paso anterior.",
        "Si el avión mira hacia abajo, su derecha es la izquierda de la pantalla.",
      ],
    },
  },
  {
    id: "instrumentos",
    name: "Instrumentos y posición",
    skill: "Orientación espacial con instrumentos",
    description:
      "Interpreta el GYRO y el RBI para elegir el avión con el rumbo correcto y colocarlo en su posición respecto a la estación NDB.",
    icon: "gauge",
    practiceItems: 6,
    practiceSec: 0,
    examSec: 3 * 60,
    examItems: 10,
    levelNotes: [
      "Rumbos cardinales, marcaciones relativas sencillas y posiciones fáciles.",
      "Rumbos intercardinales y más variedad de posiciones de la estación NDB.",
      "Combinaciones variadas de rumbo y marcación que exigen más rotación mental.",
      "Lecturas más complejas, orientaciones menos intuitivas y menos tiempo.",
      "Combinaciones de mayor complejidad, cambios frecuentes y tiempo reducido.",
    ],
    examFinal: "Rumbos no cardinales y menos tiempo por reactivo que el nivel 5.",
    tips: [
      "GYRO = hacia dónde apunta la nariz. RBI = dónde está la estación respecto a la nariz.",
      "Rumbo + marcación relativa = rumbo hacia la estación. El avión está en el opuesto.",
      "Verifica orientación y zona antes de presionar Siguiente.",
    ],
    tutorial: {
      objective:
        "Evalúa la interpretación de instrumentos básicos de navegación y la orientación espacial.",
      goal: "Elige el avión con el rumbo del GYRO y arrástralo a la zona de la cuadrícula donde está respecto a la NDB.",
      controls: [
        {
          keys: "Arrastrar y soltar",
          action: "Toma un avión y suéltalo en una zona numerada (1-8).",
        },
        { keys: "Clic + clic", action: "Alternativa: toca un avión y después la zona." },
        { keys: "Siguiente", action: "Confirma. Puedes corregir la ubicación antes de confirmar." },
      ],
      demoIntro:
        "Ejemplo: rumbo 090° y aguja del RBI a 090° → la estación está al sur del avión (090+090=180), así que el avión está al NORTE (zona 1).",
      rules: [
        "La cuadrícula siempre tiene el Norte arriba; la casilla central es la NDB.",
        "Las cuatro siluetas tienen orientaciones distintas; sólo una coincide con el GYRO.",
        "Es correcto sólo si coinciden la orientación del avión y su zona.",
      ],
    },
  },
  {
    id: "multitarea",
    name: "Multitarea",
    skill: "Atención dividida en tres paneles",
    description:
      "Esquiva obstáculos mientras validas operaciones mentales y detectas figuras repetidas, todo al mismo tiempo.",
    icon: "bolt",
    practiceItems: 0,
    practiceSec: 90,
    examSec: 5 * 60,
    examItems: 0,
    levelNotes: [
      "Cadenas de 3-4 operaciones, pocos símbolos y vuelo lento con pocos obstáculos.",
      "Cadenas de 4-5 operaciones, más símbolos y obstáculos más frecuentes.",
      "Cadenas de 5 operaciones, repeticiones menos evidentes y más velocidad.",
      "Cadenas de 5-6 con resultados cercanos, símbolos parecidos y poco margen.",
      "Cadenas de 6 con distractores, muchos símbolos y alta velocidad.",
    ],
    examFinal: "Menos tiempo entre eventos, operaciones más complejas y las tres tareas sin pausa.",
    tips: [
      "Reparte la mirada en ciclos: vuelo → operación → símbolos.",
      "No te quedes en una sola tarea: cada panel puntúa por separado.",
      "Responde una operación cuando la tengas; no esperes a la siguiente.",
    ],
    tutorial: {
      objective:
        "Evalúa atención dividida, coordinación, memoria de trabajo y cálculo mental simultáneo.",
      goal: "Mantén las tres tareas activas: verifica la operación, detecta símbolos repetidos y evita los obstáculos.",
      controls: [
        { keys: "← →  o  A D", action: "Mueve la aeronave a los lados." },
        { keys: "J / K", action: "Operación ✓ correcta / ✗ incorrecta." },
        { keys: "Espacio / B", action: "Símbolos: repetida / distintas." },
      ],
      demoIntro: "Prueba los tres paneles a ritmo lento durante unos segundos.",
      rules: [
        "Las tres actividades corren al mismo tiempo; ninguna se detiene.",
        "Cada operación y cada grupo de símbolos expira: si no respondes, cuenta como omisión.",
        "Cada choque con un obstáculo cuenta como colisión.",
      ],
    },
  },
  {
    id: "tunel",
    name: "Túnel 3D",
    skill: "Coordinación mano-ojo en 3D",
    description:
      "Controla tu nave dentro de un túnel en movimiento y atraviesa aberturas y estructuras giratorias sin colisionar.",
    icon: "rocket",
    practiceItems: 0,
    practiceSec: 75,
    examSec: 3 * 60,
    examItems: 0,
    levelNotes: [
      "Aberturas grandes (≈180°) y obstáculos sencillos. Avance lento.",
      "Aberturas algo menores y obstáculos más frecuentes. Más velocidad.",
      "Obstáculos en distintas posiciones y algunas estructuras en rotación.",
      "Aberturas reducidas, obstáculos consecutivos y rotaciones más rápidas.",
      "Aberturas pequeñas (≈90°), estructuras complejas y alta velocidad.",
    ],
    examFinal: "Algo más de velocidad y menos margen de corrección que el nivel 5.",
    tips: [
      "Mira la siguiente abertura, no la nave.",
      "Anticipa las rotaciones: colócate donde estará el hueco.",
      "Movimientos cortos y suaves: corregir de más también choca.",
    ],
    tutorial: {
      objective:
        "Evalúa coordinación visomotora, percepción espacial, anticipación y control de movimientos.",
      goal: "Mueve la nave para pasar por las aberturas de cada compuerta sin tocar las paredes.",
      controls: [
        { keys: "Mouse / dedo", action: "La nave sigue al puntero dentro del túnel." },
        { keys: "Flechas o WASD", action: "Alternativa con teclado." },
      ],
      demoIntro:
        "Atraviesa unas compuertas lentas. Si chocas, la pantalla parpadea y la colisión se registra, pero sigues avanzando.",
      rules: [
        "Mantén la nave alineada con la abertura cuando la compuerta llegue a tu posición.",
        "Algunas estructuras giran: anticipa dónde quedará el hueco.",
        "Las colisiones se registran; el recorrido no se detiene.",
      ],
    },
  },
  {
    id: "memoria",
    name: "Memoria y simetría",
    skill: "Memoria de trabajo bajo interferencia",
    description:
      "Memoriza secuencias de puntos en una cuadrícula mientras resuelves retos visuales de simetría, rotación y lógica.",
    icon: "brain",
    practiceItems: 2,
    practiceSec: 0,
    examSec: 8 * 60,
    examItems: 6,
    levelNotes: [
      "3 puntos, posiciones sencillas y exposición amplia. Simetrías evidentes.",
      "3 a 4 puntos y más variedad. Se incorporan rotaciones sencillas.",
      "4 puntos y patrones variados. Simetría, rotación y razonamiento gráfico.",
      "4 a 5 puntos en posiciones menos intuitivas y distractores similares.",
      "5 o más puntos, secuencias largas y menos tiempo de recuperación.",
    ],
    examFinal: "Más información que memorizar y menos tiempo de exposición y recuperación.",
    tips: [
      "Nombra cada posición (fila-columna) mientras aparece.",
      "Repite la secuencia en tu mente entre reto y reto.",
      "El orden cuenta: recupera los puntos en el mismo orden en que aparecieron.",
    ],
    tutorial: {
      objective:
        "Evalúa memoria visual y secuencial, razonamiento espacial y reconocimiento de patrones.",
      goal: "Memoriza qué celdas se iluminan y en qué orden, responde los retos SÍ/NO y luego recupera la secuencia.",
      controls: [
        { keys: "Clic en celdas", action: "Marca las posiciones en el orden en que aparecieron." },
        { keys: "S / N  o  botones", action: "Responde SÍ o NO en los retos intermedios." },
        { keys: "Confirmar", action: "Envía la secuencia recordada." },
      ],
      demoIntro: "Haz una ronda corta: 3 puntos, un reto de simetría y la recuperación.",
      rules: [
        "Cada ronda: memorización → retos visuales → recuperación.",
        "Se evalúan por separado la ubicación y el orden de los puntos.",
        "Puedes deshacer la última celda antes de confirmar.",
      ],
    },
  },
  {
    id: "sudoku",
    name: "Sudoku de figuras",
    skill: "Razonamiento lógico deductivo",
    description:
      "Deduce qué figura falta en la cuadrícula de 5 × 5: cada fila y cada columna contiene una sola vez cada figura.",
    icon: "grid",
    practiceItems: 6,
    practiceSec: 0,
    examSec: 6 * 60,
    examItems: 12,
    levelNotes: [
      "Pocas celdas vacías y deducciones directas en la fila o columna.",
      "Más espacios vacíos: hay que cruzar fila y columna.",
      "Deducciones encadenadas: resuelve primero una celda auxiliar.",
      "Configuraciones que requieren varios pasos de razonamiento.",
      "Mayor dificultad deductiva y menos tiempo para resolver.",
    ],
    examFinal: "Cuadrículas con más celdas vacías y cadenas de deducción más largas.",
    tips: [
      "Empieza por la fila o columna con más figuras.",
      "Si no sale directo, resuelve primero otra celda vacía que lo desbloquee.",
      "Elimina posibilidades: cada figura aparece una sola vez por fila y columna.",
    ],
    tutorial: {
      objective:
        "Evalúa razonamiento lógico y deductivo, análisis de restricciones y atención al detalle.",
      goal: "Identifica qué figura va en la celda marcada con «?» usando las reglas de filas y columnas.",
      controls: [
        { keys: "Clic en una figura", action: "Elige la figura para la celda «?»." },
        { keys: "1 · 2 · 3 · 4 · 5", action: "Selecciona la figura con el teclado." },
        { keys: "Enter", action: "Confirma / avanza." },
      ],
      demoIntro: "Resuelve dos cuadrículas de ejemplo; la segunda requiere una deducción auxiliar.",
      rules: [
        "Cinco figuras: círculo, triángulo, cuadrado, cruz y estrella.",
        "Cada fila y cada columna contiene cada figura exactamente una vez.",
        "Sólo se pregunta por la celda «?»: es la única con respuesta pedida.",
      ],
    },
  },
];

export const AON_EXERCISE_MAP = Object.fromEntries(AON_EXERCISES.map((e) => [e.id, e])) as Record<
  AonExerciseId,
  AonExerciseDef
>;

/** Duración mostrada en la tarjeta para cada modalidad. */
export function aonDurationLabel(def: AonExerciseDef, mode: AonMode): string {
  if (mode === "exam") return `${Math.round(def.examSec / 60)}′`;
  if (def.practiceItems > 0) return `${def.practiceItems} reactivos`;
  return `${Math.round(def.practiceSec)} s`;
}

/** Parámetros de una corrida según la modalidad. */
export function aonRunShape(
  def: AonExerciseDef,
  mode: AonMode | "tutorial",
): { examSec: number | null; sessionSec: number; items: number } {
  if (mode === "exam") {
    return {
      examSec: def.examSec,
      sessionSec: def.examItems > 0 ? 0 : def.examSec,
      items: def.examItems,
    };
  }
  if (mode === "tutorial") {
    return {
      examSec: null,
      sessionSec: def.practiceItems > 0 ? 0 : 25,
      items: def.practiceItems > 0 ? Math.min(2, def.practiceItems) : 0,
    };
  }
  return { examSec: null, sessionSec: def.practiceSec, items: def.practiceItems };
}
