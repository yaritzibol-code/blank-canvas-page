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
| Conteo en movimiento | 6 rondas | 2.5 min · 10 rondas |
| Coincidencia de figuras | 50 s continuos | 3 min continuos |
| Dirección con flechas | 8 reactivos | 4 min · 18 reactivos |
| Instrumentos y posición | 6 reactivos | 3 min · 10 reactivos |
| Multitarea | 90 s continuos | 5 min continuos |
| Túnel 3D | 75 s continuos | 3 min continuos |
| Memoria y simetría | 2 rondas | 8 min · 6 rondas |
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
