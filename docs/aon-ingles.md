# AON e INGLÉS — implementación en FlightPath

Implementación del documento «AON / Inglés» dentro de **Aptitudes (BOG)**. Los submódulos quedan:

| Submódulo | Ruta | Notas |
| --- | --- | --- |
| INGLÉS | `/dashboard/rtari` | Antes «RTARI». Dos secciones: **Interview** (la entrevista por voz existente, sin cambios) y **Exercises** (`?seccion=exercises`). Se conserva la ruta porque Stripe regresa a ella tras comprar minutos. |
| COMPASS | `/dashboard/compass` | Sin cambios. |
| AON | `/dashboard/aon` | Nuevo, debajo de COMPASS. Icono propio y progreso independiente en el Director («n/9 ejercicios»). |

## AON

**Pantalla principal.** Columna izquierda (briefing del FlightDeck): «EVALUACIÓN DE INGRESO», AON, descripción, *Tu progreso* con ejercicios completados, preguntas respondidas y racha, acceso a «Ver mi análisis» y Pathy. Columna derecha: catálogo en cuadrícula de tres columnas; cada tarjeta muestra miniatura, icono, nombre, habilidad, descripción, sesiones, nivel sugerido y los botones PRÁCTICA / EXAMEN con su duración. No hay examen global: cada ejercicio se inicia desde su tarjeta. Debajo, historial separado por modalidad y la recomendación de usar computadora.

**Flujo.**

- Práctica → menú previo (nombre, descripción, controles, niveles 1-5 con su descripción por ejercicio, botón TUTORIAL independiente y botón para iniciar). El tutorial nunca se abre solo ni es obligatorio.
- Examen → si el tutorial de ese ejercicio no está completado se exige antes; si ya lo está, se muestra un recordatorio de reglas y START. El reloj arranca al presionar START; no hay pausa ni retroalimentación.
- Tutorial en cuatro etapas: Objetivo → Controles → Demostración guiada (el propio ejercicio en modo `tutorial`, con ejemplos fijos separados del banco real, sin tiempo y sin estadísticas) → Resumen con reglas, duración y START. Se registra por usuario y ejercicio (`aon_tutorials`).
- Reporte: puntuación, precisión, correctas, incorrectas, sin responder, tiempo utilizado y promedio, nivel presentado, métricas propias del ejercicio, desempeño por habilidad/categoría, áreas a reforzar, comparación con intentos anteriores comparables y evolución.

**Dificultad.** Cinco niveles (Basic, Basic Intermediate, Intermediate, Advanced, Expert) seleccionables libremente en Práctica. En Examen la progresión es fija (`src/modules/aon/levels.ts`): niveles 1→5 y una fase final «Reto final» (nivel interno 6) ligeramente superior al nivel 5. No depende de las respuestas.

**Ejercicios** (`src/modules/aon/<id>.ts` genera, `src/components/aon/exercises/<Id>Exercise.tsx` presenta):

| Ejercicio | Práctica | Examen |
| --- | --- | --- |
| Cálculos | 8 reactivos | 16 min · 20 reactivos |
| Conteo en movimiento | 10 rondas | 2.5 min continuos |
| Coincidencia de figuras | 50 s continuos | 3 min continuos |
| Dirección con flechas | 20 pasos | 4 min · 45 pasos |
| Instrumentos y posición | 6 reactivos | 3 min · 10 reactivos |
| Multitarea | 90 s continuos | 5 min continuos |
| Túnel 3D | 75 s continuos | 3 min continuos |
| Memoria y simetría | 2 misiones | 8 min continuos |
| Sudoku de figuras | 6 reactivos | 6 min · 12 reactivos |

Todos los valores (duraciones, reactivos y parámetros por nivel de cada generador) están centralizados para ajustarlos tras las pruebas de balance sin tocar la estructura. Si cambia un formato, subir `AON_ENGINE_VERSION` en `src/modules/aon/config.ts`: las comparaciones sólo usan intentos de la misma versión.

**Historial.** `aon_sessions` guarda cada intento con ejercicio, modalidad, nivel, fecha, resultado, tiempo, métricas y desglose. Práctica y Examen nunca se mezclan en comparaciones ni en el historial. Ambas colecciones se sincronizan con la nube (`user_state`).

**Pendientes de confirmar** (señalados en el documento):

- Sudoku de figuras: se implementó el formato de referencia (responder sólo la celda «?»). El generador valida que la respuesta sea única; la variante «completar toda la cuadrícula» puede agregarse sobre el mismo motor.
- Instrumentos y posición: duración de 3 min tomada del material de referencia; cantidad de reactivos y tiempos por nivel quedan configurables.

## INGLÉS · Exercises

Cinco ejercicios con textos de interfaz en inglés: ATC Listening, Sentence Completion, Definitions, Word Grouping y Spelling. Niveles 1-5 como bandas de diseño referidas al MCER (B1, B1+, B2, B2+, C1), sin presentarse como certificación.

- **Practice:** 10 preguntas del nivel elegido (sin desbloqueos), sin límite estricto de tiempo, corrección inmediata con explicación (y ejemplo de uso en Definitions). Se evita repetir los reactivos de la sesión anterior del mismo nivel.
- **Exam:** 5 min por ejercicio, progresión fija Level 1 → 5, sin retroalimentación ni regreso; los reactivos no alcanzados se registran sin responder. **Full Mock Test:** los cinco ejercicios en 18 min.
- **ATC Listening:** dos pasos (audio con contador de reproducciones y CONTINUE → cuatro opciones sin audio y sin regreso). Las transmisiones se generan proceduralmente (`src/modules/english/atc.ts`) con fraseología OACI: la transcripción escrita es la opción correcta y los distractores cambian datos concretos (viraje, nivel, rumbo, frecuencia, pista, identificador). El audio usa la síntesis de voz del navegador con velocidad por nivel; si el navegador no tiene voz, cae a un modo de lectura breve que también consume reproducciones. En Exam el reloj arranca con la primera reproducción y corre durante el audio; recargar la página no reinicia el tiempo ni las reproducciones.
- **Bancos** (`src/modules/english/banks/`): reactivos originales por nivel, inglés estadounidense en Spelling sin marcar como incorrectas variantes válidas de otra región.
- **Reporte:** puntuación, correctas, incorrectas, sin responder, precisión, tiempo, nivel alcanzado, reproducciones usadas (ATC), desglose por nivel o por ejercicio, historial y evolución. `english_sessions` separa Practice de Exam.

## Verificación

```
node tests/aon-core.cjs
node tests/english-atc.cjs
node tests/english-banks.cjs
node tests/aon-<ejercicio>.cjs   # uno por ejercicio
```

## Capa de juego (audio, efectos y assets)

Producción con Higgsfield + diseño de sonido propio. Todo es estático en `public/`, se carga bajo demanda y tiene respaldo si falta.

### Audio (`src/lib/game-audio.ts`)
- WebAudio con buses de **efectos**, **música** y **voces** bajo un maestro. Preferencias (silencio y volúmenes) por navegador; control de sonido en la barra de cada ejercicio y en los encabezados de los hubs, con botón «Probar sonido».
- **Efectos** (`public/audio/sfx/*.mp3`, 40): los tonos de interfaz (clic, selección, acierto/error, cuenta regresiva, avisos, radio) se sintetizan con precisión; los orgánicos (motores, whoosh, radar, fanfarrias de inicio/fin) vienen de Higgsfield (Mirelo), normalizados y recortados.
- **Música** (`public/audio/music/{hub,practice,exam}.mp3`): tres loops de ElevenLabs Music con fundido de igual potencia para que empalmen sin corte. Se atenúa sola mientras suena una transmisión ATC.
- **ATC Listening**: 150 transmisiones grabadas (30 por nivel) con voces de ElevenLabs; niveles 3-5 incluyen acentos variados. Cada grabación se verificó con reconocimiento de voz (Whisper) contra la transcripción. Se reproducen por una cadena de radio VHF (banda 300-3400 Hz, saturación leve, estática y squelch). `src/modules/english/atc-bank.ts` lista `{id, level, seed}`; `tests/english-atc-bank.cjs` falla si el generador deja de producir exactamente el texto grabado (registro en `tests/fixtures/atc-bank-recorded.json`). Si una grabación no carga, se usa la voz sintética del navegador.

### Efectos visuales (`src/components/aon/fx.tsx`)
Partículas, destellos, vibración, textos flotantes, rachas en Práctica, banners de fase en Examen, conteo 3-2-1 antes de cada ejercicio, pips de los últimos 10 s y reporte animado (puntuación que cuenta, alas de oro/plata/bronce, confeti ≥ 85). **Regla central**: en Examen `feedback()` sólo emite una confirmación neutra; nunca revela si la respuesta fue correcta.

### Assets visuales
- `public/aon/sprites/`: avión cenital y obstáculos renderizados desde modelos 3D (Meshy/Tripo) con Three.js.
- `public/aon/models/`: nave del Túnel 3D y balizas (GLB con meshopt + texturas WebP).
- `public/aon/tex/`: radar, carcasa de instrumento, mapa nocturno repetible, paneles del túnel, núcleo de luz.
- `public/media/`: tres loops cinemáticos (Seedance, mismo cuadro inicial y final) para los encabezados y el reporte; con «reducir movimiento» se muestra sólo el póster.
- `public/aon/wings-*.webp`, `public/ingles/vhf.webp`: insignias y panel de radio.

## Segunda ronda de ajustes

- **Conteo en movimiento:** los puntos y las cinco opciones aparecen juntos desde el primer cuadro y la ventana de respuesta corre de inmediato; al responder o agotarse el tiempo sigue la siguiente ronda sin descanso. Se califica por rapidez: un acierto vale 100 % si es rápido y baja linealmente hasta 40 % al final de la ventana; error u omisión valen 0. El examen es por tiempo (2.5 min de rondas continuas).
- **Dirección con flechas:** un solo recorrido por sesión. El avión se muestra sólo en el paso 0; después cada paso muestra una flecha y se pregunta el nuevo rumbo (memoria de trabajo). El rumbo real siempre avanza con la flecha; en Práctica se revela tras un error, en Examen no. Los niveles controlan qué flechas aparecen, cuánto tiempo se ven y la ventana de respuesta.
- **Memoria y simetría:** misiones de N puntos rojos (5-7 según nivel). Cada vuelta muestra 8-10+ puntos en posiciones libres con uno rojo (2 s) y luego una tarea Sí/No de 7 s: simetría de dos paneles 8×3, rotación 90° horaria contra un panel 3×8, o ecuación gráfica en cuadrículas 3×3 (+ y −). Al final se tocan en orden las posiciones rojas en 14 s (+2 s por rojo extra).
- **ATC Listening:**
  - Desde el nivel 3, voces de IA con acentos no nativos poco comunes (10 acentos, más marcados en niveles 4-5).
  - El banco grabado pasa a 300 transmisiones de IA (60 por nivel) más 41 grabaciones reales de controladores de la FAA (dominio público; sólo la voz del controlador, tráfico rutinario).
  - Desde el nivel 3 algunas transmisiones de IA suenan degradadas (banda más estrecha, estática, chasquidos y cortes breves que nunca silencian una palabra): 35 % / 55 % / 70 % en niveles 3 / 4 / 5. Se aplica al reproducir y es repetible por reactivo; las reales nunca se degradan.
  - LiveATC no se usa: sus términos prohíben el uso comercial sin permiso escrito.
- **Bancos de inglés:** 36 reactivos por nivel en Sentence Completion, Definitions, Word Grouping y Spelling (720 en total). Se quitó la tarjeta de niveles del hub de Exercises.
- **Interview:** correcciones de ciclo de vida (errores al preparar, corte por tiempo, caída de conexión, salida accidental, cierre de pestaña, regreso de Stripe, evaluación, saldo agotado).
- **Learning Paths:** en mantenimiento para todas las cuentas excepto administración (`learningPathsMaintenance` en `src/lib/feature-flags.ts`; `maintenanceGate` con `adminDirect`).
