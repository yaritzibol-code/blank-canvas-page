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

export const AON_ENGINE_VERSION = 3;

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
  /** Unidad de práctica en textos (p. ej. «rondas», «misiones»). Por defecto «reactivos». */
  practiceUnit?: string;
  /** La práctica tiene ventanas de respuesta con tiempo (no es a ritmo libre). */
  practiceTimed?: boolean;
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
    skill: "Conversiones, regla de tres, porcentajes y áreas",
    description:
      "Resuelve conversiones de unidades, reglas de tres, porcentajes y áreas o espacios con precisión y rapidez bajo presión de tiempo. Sin calculadora.",
    icon: "scale",
    practiceItems: 8,
    practiceSec: 0,
    examSec: 16 * 60,
    examItems: 20,
    levelNotes: [
      "Minutos ↔ horas, km ↔ m, regla de tres directa, porcentaje directo y áreas de rectángulos. Resultados enteros.",
      "NM → km y ft → m con el factor dado, regla de tres inversa, porcentajes inversos, círculos y volúmenes de cajas.",
      "Nudos, galones y libras con decimales, escalas de carta, % de capacidad, trapecios y cilindros.",
      "Dos conversiones seguidas, regla de tres compuesta, porcentajes sucesivos y áreas compuestas o en L.",
      "Cadenas de conversión (kt → m/s, lb → L), porcentaje de un porcentaje, volúmenes y tiempos de llenado.",
    ],
    examFinal: "Las cuatro familias con datos irrelevantes que debes identificar y descartar.",
    tips: [
      "Estima antes de calcular: descarta la opción imposible.",
      "Conversiones: decide primero si el número debe crecer o encogerse (multiplicar o dividir).",
      "Regla de tres: pregúntate si es directa (más → más) o inversa (más → menos).",
      "Porcentajes: identifica sobre qué base se calcula; los porcentajes sucesivos no se suman.",
      "Áreas y espacios: no confundas área, perímetro y volumen; revisa radio vs. diámetro.",
    ],
    tutorial: {
      objective:
        "Evalúa razonamiento numérico aplicado: conversión de unidades, regla de tres, porcentajes y áreas o espacios, sin calculadora.",
      goal: "Lee el problema, calcula mentalmente o en papel y elige la única respuesta correcta entre A, B y C.",
      controls: [
        { keys: "Clic", action: "Selecciona una opción y confirma con «Siguiente»." },
        { keys: "A · B · C  o  1 · 2 · 3", action: "Selecciona la opción con el teclado." },
        { keys: "Enter", action: "Confirma la respuesta / avanza." },
      ],
      demoIntro:
        "Resuelve dos problemas de ejemplo (conversión: 90 min a horas; proporción: 3 unidades en 12 min). Después de responder verás el procedimiento.",
      rules: [
        "Cuatro familias: conversión de unidades, regla de tres, porcentajes y áreas / espacios.",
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
      "Cuenta lo más rápido posible los puntos que se mueven y rebotan dentro de un círculo. Las opciones están a la vista desde el inicio y las rondas se encadenan sin pausa.",
    icon: "eye",
    practiceItems: 10,
    practiceUnit: "rondas",
    practiceTimed: true,
    practiceSec: 0,
    // Examen continuo: rondas sin descanso hasta que se acaba el reloj.
    examSec: 2 * 60 + 30,
    examItems: 0,
    levelNotes: [
      "4 a 6 puntos lentos. Ventana de 6 s; crédito completo si aciertas en 2.2 s.",
      "6 a 8 puntos y más cruces. Ventana de 6.5 s; crédito completo hasta 2.8 s.",
      "8 a 11 puntos, más velocidad y cruces frecuentes. Ventana de 7 s (completo hasta 3.4 s).",
      "11 a 14 puntos rápidos. Ventana de 7.5 s (completo hasta 4 s).",
      "14 a 17 puntos a alta velocidad y cruces constantes. Ventana de 8 s (completo hasta 4.6 s).",
    ],
    examFinal:
      "16 a 19 puntos con más velocidad y cambios de dirección que el nivel 5, ventana de 8 s.",
    tips: [
      "Cuenta en cuanto aparece la ronda: el puntaje depende de la rapidez.",
      "Agrupa los puntos por zonas y cuenta por bloques; no persigas un solo punto.",
      "Un error vale cero: responde rápido, pero sólo cuando tengas el total.",
    ],
    tutorial: {
      objective:
        "Evalúa atención sostenida, percepción visual y velocidad de procesamiento de estímulos en movimiento.",
      goal: "Cuenta los puntos que rebotan dentro del círculo y elige el total lo más rápido posible: los aciertos rápidos valen más.",
      controls: [
        { keys: "Clic", action: "Elige una de las cinco cápsulas con el total." },
        {
          keys: "1 · 2 · 3 · 4 · 5",
          action: "Selecciona la cápsula correspondiente con el teclado.",
        },
      ],
      demoIntro:
        "Cuenta tres rondas lentas. Los puntos y las opciones aparecen juntos; al responder se marca tu cápsula y la ronda siguiente empieza enseguida.",
      rules: [
        "Los puntos y las cinco opciones aparecen juntos y el tiempo corre desde el primer instante.",
        "Los puntos nunca se detienen ni se ocultan: cuenta mientras se mueven.",
        "Al responder, o si se agota la ventana (omisión), empieza la ronda siguiente sin pausa.",
        "Un acierto vale más cuanto antes respondas (100 % rápido, 40 % al final); un error vale 0.",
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
      "Un solo viaje continuo: memoriza hacia dónde mira el avión y, sin volver a verlo, súmale mentalmente cada giro que indica una flecha.",
    icon: "compass",
    practiceItems: 20,
    practiceUnit: "pasos",
    practiceTimed: true,
    practiceSec: 0,
    examSec: 4 * 60,
    examItems: 45,
    levelNotes: [
      "Sólo giros ← →. La flecha queda a la vista hasta responder; 7 s por paso.",
      "Se agrega ↑ (mantener rumbo). Flecha a la vista; 6 s por paso.",
      "Se agrega ↓ (media vuelta). La flecha se apaga a los 1.5 s; 5 s por paso.",
      "Las cuatro flechas, visibles 1 s; 4.5 s por paso.",
      "Las cuatro flechas, visibles 0.75 s; 4 s por paso.",
    ],
    examFinal: "Flecha visible sólo 0.55 s y 3.5 s por paso, sobre el mismo viaje sin reinicios.",
    tips: [
      "Los giros son relativos al avión, no a la pantalla.",
      "Actualiza el rumbo con cada flecha y repítelo en tu mente: ya no verás el avión.",
      "Si fallas un paso, el viaje sigue con el rumbo real: en Examen no se revela.",
    ],
    tutorial: {
      objective:
        "Evalúa orientación espacial, rotación mental y memoria de trabajo desde una perspectiva egocéntrica.",
      goal: "Memoriza hacia dónde mira el avión al inicio y, paso a paso, súmale cada flecha para decir su nueva orientación.",
      controls: [
        { keys: "↑ ↓ ← →", action: "Responde la orientación con las teclas de dirección." },
        { keys: "Clic", action: "O elige ARRIBA, DERECHA, ABAJO o IZQUIERDA en pantalla." },
      ],
      demoIntro:
        "Primero verás el avión: di hacia dónde mira. Después sólo aparece una flecha por paso: ↑ mantiene el rumbo, → gira 90° a la derecha del avión, ← 90° a su izquierda y ↓ da media vuelta.",
      rules: [
        "Un solo viaje: el avión sólo se ve al inicio; después imagina cada giro.",
        "Cada flecha se aplica sobre la orientación que resultó del paso anterior.",
        "El rumbo real avanza aunque falles; cada paso se califica contra el rumbo real.",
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
    skill: "Atención dividida en tres tareas",
    description:
      "Aterriza aviones moviendo la pista mientras juzgas operaciones y buscas letras repetidas, todo al mismo tiempo.",
    icon: "bolt",
    practiceItems: 0,
    practiceSec: 120,
    examSec: 5 * 60,
    examItems: 0,
    levelNotes: [
      "Sumas de 3 números, cadenas de 5 letras y aviones lentos en línea recta con pista ancha.",
      "Sumas de 4 números, 6 letras y aviones que derivan un poco arriba o abajo.",
      "Sumas y restas, 7 letras con letras parecidas (O/Q, P/R) y aviones más rápidos.",
      "Operaciones con multiplicación, 8 letras con la repetición separada y aviones que cambian de rumbo.",
      "Expresiones a ambos lados del igual, 9 letras y pista corta con aviones rápidos.",
    ],
    examFinal:
      "Aviones más rápidos y con cambios de rumbo, expresiones a ambos lados y menos tiempo para las letras.",
    tips: [
      "El aterrizaje es lo que más pesa: vuelve a mirar el avión cada pocos segundos.",
      "Coloca la pista antes de que el avión llegue y luego regresa a las operaciones o letras.",
      "Responde en cuanto lo tengas: la rapidez también suma, pero un error resta más que una pausa corta.",
    ],
    tutorial: {
      objective:
        "Evalúa atención dividida, coordinación ojo-mano, cálculo mental y búsqueda visual al mismo tiempo.",
      goal: "Haz aterrizar cada avión en la pista y, a la vez, juzga cada operación y cada cadena de letras como correcta o incorrecta.",
      controls: [
        { keys: "Ratón / dedo  o  ↑ ↓", action: "Mueve la pista (segmento claro) arriba o abajo." },
        { keys: "A / S", action: "Operación: A = correcta · S = incorrecta." },
        { keys: "Z / X", action: "Letras: Z = correcto (hay una repetida) · X = incorrecto." },
      ],
      demoIntro:
        "Prueba las tres tareas a ritmo lento: coloca la pista frente al avión y responde las operaciones y letras.",
      rules: [
        "Aterrizaje: el avión vuela de izquierda a derecha; cuenta como aterrizado si toca la pista al llegar a la franja.",
        "Operación: «Correcto» si los dos lados del igual valen lo mismo (8 + 4 + 7 + 5 = 24 es correcto).",
        "Letras: «Correcto» si alguna letra aparece dos veces (O P M U I Q U → la U se repite); si todas son distintas, «Incorrecto».",
        "Al responder aparece el siguiente reactivo; si se acaba su barra de tiempo, cuenta como omisión.",
        "Puntuación: 40% aterrizajes, 30% operaciones y 30% letras (en estas dos cuentan precisión y rapidez).",
      ],
    },
  },
  {
    id: "tunel",
    name: "Túnel 3D",
    skill: "Coordinación mano-ojo en 3D",
    description:
      "Pilota tu nave por un túnel con el mouse, sin cursor: la cámara te sigue. Cada compuerta superada te acelera y con el teclado puedes acelerar o frenar; si chocas, rebotas y repites la misma compuerta.",
    icon: "rocket",
    practiceItems: 0,
    practiceSec: 75,
    examSec: 3 * 60,
    examItems: 0,
    levelNotes: [
      "Aberturas grandes (≈180°), aros amplios y tres huecos entre los que elegir. 160 → 240 kt.",
      "Aberturas algo menores, compuertas más juntas y más cambio de posición. 190 → 290 kt.",
      "Primeras compuertas giratorias y algunas en secuencia. 220 → 340 kt.",
      "Aberturas reducidas, hélices, más secuencias y giros más rápidos. 250 → 390 kt.",
      "Aberturas pequeñas (≈90°), huecos pequeños, giros rápidos y compuertas muy juntas. 280 → 440 kt.",
    ],
    examFinal:
      "Velocidad base y tope más altos (310 → 480 kt), aberturas mínimas y compuertas casi seguidas.",
    tips: [
      "Mira la siguiente abertura, no la nave: la cámara ya te sigue.",
      "Movimientos cortos y suaves del mouse; usa el minimapa si pierdes la referencia.",
      "Anticipa las rotaciones: a más velocidad, las compuertas giran más rápido.",
      "Un choque cuesta tiempo y velocidad: mejor pasar limpio que arriesgar.",
      "Frena (Espacio o Q) antes de una compuerta difícil y acelera (Shift o E) en los tramos fáciles.",
    ],
    tutorial: {
      objective:
        "Evalúa coordinación visomotora, percepción espacial, anticipación y control de movimientos.",
      goal: "Supera el mayor número de compuertas en el tiempo: pasa por sus aberturas sin tocar las paredes.",
      controls: [
        {
          keys: "Clic en el túnel",
          action: "Toma el control: el cursor desaparece. Esc lo suelta.",
        },
        {
          keys: "Mouse",
          action:
            "Movimiento relativo: la nave se desplaza y la cámara la sigue (la pantalla se mueve contigo).",
        },
        { keys: "Minimapa", action: "Abajo a la izquierda: tu posición en la sección del túnel." },
        { keys: "Dedo / Flechas o WASD", action: "Alternativas: arrastre táctil o teclado." },
        { keys: "Shift  o  E", action: "Mantén para acelerar (hasta el tope del nivel)." },
        { keys: "Espacio  o  Q", action: "Mantén para frenar (hasta 60 % de la velocidad base)." },
      ],
      demoIntro:
        "Haz clic en el túnel para tomar el control (Esc para soltar) y atraviesa unas compuertas lentas: verás cómo te sigue la cámara, cómo sube la velocidad (prueba Shift/E para acelerar y Espacio/Q para frenar) y qué pasa al chocar.",
      rules: [
        "La velocidad sube sola con cada paso limpio y baja al chocar; además puedes acelerar (Shift/E) o frenar (Espacio/Q) manteniendo la tecla.",
        "Si chocas, la nave rebota y repite la MISMA compuerta: no se puede saltar. El tiempo perdido es la penalización.",
        "Algunas compuertas giran, y más deprisa cuanto más rápido vuelas: anticipa el hueco.",
        "Puntúan las compuertas superadas en el tiempo, descontando los choques.",
      ],
    },
  },
  {
    id: "memoria",
    name: "Memoria y simetría",
    skill: "Memoria espacial bajo interferencia",
    description:
      "Sobre un tablero fijo de puntos blancos, aprende en 2 s cuál se enciende en rojo, resuelve una tarea rápida de simetría, rotación o ecuación gráfica y, al final de la misión, toca en orden todos los puntos rojos.",
    icon: "brain",
    // Práctica: 2 misiones al nivel elegido.
    practiceItems: 2,
    practiceUnit: "misiones",
    practiceTimed: true,
    practiceSec: 0,
    // Examen continuo: misiones (≈1 min con 5 rojos) hasta que se acaba el reloj.
    examSec: 8 * 60,
    examItems: 0,
    levelNotes: [
      "5 rojos por misión en un tablero fijo de 10 puntos. Simetría con 2-3 diferencias, 10 s por tarea y explicación de cada respuesta en Práctica.",
      "5 rojos, tablero de 10 puntos. Se suma la rotación de 90° (espejos como trampa); 9 s por tarea y explicación en Práctica.",
      "5 rojos, tablero de 11 puntos. Simetría, rotación y ecuación gráfica (+) con 1-2 diferencias; 7 s por tarea.",
      "6 rojos, tablero de 12 puntos. Ecuaciones con + y −; recuperación de 16 s.",
      "7 rojos, tablero de 14 puntos. Una sola diferencia en las tareas; recuperación de 18 s.",
    ],
    examFinal: "7 rojos en un tablero fijo de 15 puntos y diferencias mínimas.",
    tips: [
      "El tablero no cambia en toda la misión: ancla cada rojo a los puntos blancos vecinos.",
      "Durante la tarea repasa en silencio la ruta de los rojos anteriores.",
      "En la recuperación el orden cuenta: un rojo fuera de turno vale medio punto.",
    ],
    tutorial: {
      objective:
        "Evalúa memoria de trabajo visoespacial y secuencial mientras resuelves tareas que interfieren: simetría, rotación mental y razonamiento gráfico.",
      goal: "El tablero de puntos blancos es siempre el mismo: en cada imagen aprende cuál se enciende en rojo, responde SÍ o NO a la tarea y, al final, toca en orden las posiciones rojas sobre ese mismo tablero.",
      controls: [
        {
          keys: "S / N  o  botones",
          action: "Responde SÍ o NO a la tarea (7 s; 10 s en nivel 1 y 9 s en nivel 2).",
        },
        {
          keys: "Enter · Continuar",
          action: "Práctica de niveles 1-2: pasa al siguiente punto tras leer la explicación.",
        },
        {
          keys: "Toque o clic en puntos",
          action: "Marca los puntos rojos en el orden en que aparecieron.",
        },
        { keys: "Deshacer · Retroceso", action: "Quita tu último toque." },
        { keys: "Confirmar · Enter", action: "Envía la recuperación antes de los 14 s." },
      ],
      demoIntro:
        "Misión corta de 3 puntos rojos con una tarea de cada tipo: simetría (espejo entre los dos paneles 8 × 3), rotación (¿girar el panel derecho 90° en sentido horario da el izquierdo?) y ecuación gráfica (+ junta los segmentos). La imagen dura 4 s en vez de 2, y las tareas y la recuperación no tienen límite.",
      rules: [
        "Misión: N veces «imagen 2 s → tarea 7 s» (N = 5 a 7 rojos según el nivel) y después la recuperación (14 s, +2 s por cada rojo extra). Los puntos blancos no cambian en toda la misión: sólo cambia cuál se enciende en rojo.",
        "Simetría: el panel derecho debe ser el espejo exacto del izquierdo. Rotación: siempre 90° en sentido horario. Ecuación: + junta segmentos; − quita los de B.",
        "Recuperación: rojo en su turno = 1 punto; rojo fuera de turno = ½. Score = 65 % recuperación + 35 % tareas.",
        "Tarea sin respuesta a tiempo cuenta como omitida. En Práctica de niveles 1-2 verás por qué la figura es o no simétrica; en Examen no verás si acertaste.",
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
  {
    id: "razonamiento",
    name: "Razonamiento",
    skill: "Razonamiento inductivo y abstracto",
    description:
      "Matrices de 3 × 3 tipo Raven: descubre la regla que siguen las figuras por filas, columnas o diagonales y elige la que completa la casilla «?». Sin conocimientos previos ni lenguaje.",
    icon: "lightbulb",
    practiceItems: 8,
    practiceSec: 0,
    examSec: 15 * 60,
    examItems: 18,
    levelNotes: [
      "Una regla por fila: cantidad, relleno, tamaño, giro de 90° o un punto que avanza. 4 opciones.",
      "Una regla en filas o columnas; se suman la adición de elementos, el reflejo y las formas en diagonal. 5 opciones.",
      "Dos reglas combinadas, u operaciones lógicas de trazos (adición o cancelación). 5 opciones.",
      "Dos reglas con giros de 45°, saltos más largos y sustracción de trazos. 6 opciones parecidas.",
      "Tres reglas simultáneas en filas, columnas y diagonales. 6 opciones casi idénticas.",
    ],
    examFinal:
      "Hasta cuatro reglas a la vez (forma, cantidad, relleno y posición) con distractores que rompen una sola regla.",
    tips: [
      "Analiza un atributo a la vez: cantidad, forma, tamaño, relleno, giro y posición.",
      "Comprueba la regla en las dos filas completas y también en las columnas.",
      "Antes de elegir, descarta las opciones que rompen alguna regla: los distractores fallan en un solo detalle.",
    ],
    tutorial: {
      objective:
        "Evalúa razonamiento inductivo, reconocimiento de patrones visuales y capacidad de abstracción, sin conocimientos previos ni lenguaje.",
      goal: "Observa las ocho casillas de la matriz, descubre la regla (horizontal, vertical o diagonal) y elige la figura que va en la casilla «?».",
      controls: [
        { keys: "Clic o toque", action: "Elige una opción: la respuesta es inmediata." },
        { keys: "1 – 6  o  A – F", action: "Selecciona la opción con el teclado." },
        { keys: "Enter", action: "En Práctica, avanza después de ver la explicación." },
      ],
      demoIntro:
        "Resuelve dos matrices de ejemplo: la primera tiene una sola regla (cantidad) y la segunda combina giro y relleno. Después de responder verás la regla explicada.",
      rules: [
        "Sólo una opción cumple todas las reglas de la matriz; las demás fallan en algún detalle.",
        "Reglas posibles: cantidad, giro, traslación, reflejo, forma, tamaño, relleno y operaciones lógicas de trazos (adición, sustracción y cancelación).",
        "1 punto por acierto y 0 por error u omisión; se registra tu tiempo en cada matriz.",
        "En Examen avanzas al responder y no verás si acertaste hasta el reporte final.",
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
  if (mode === "exam") {
    // 150 s → «2′ 30″» (redondear a minutos mostraba «3′»).
    const m = Math.floor(def.examSec / 60);
    const sec = Math.round(def.examSec % 60);
    return sec ? `${m}′ ${sec}″` : `${m}′`;
  }
  if (def.practiceItems > 0) return `${def.practiceItems} ${def.practiceUnit ?? "ítems"}`;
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
