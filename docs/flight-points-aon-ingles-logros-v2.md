# Flight Points: AON, Inglés y Logros V2

## Estado

Código y migración preparados para revisión. La migración `supabase/migrations/20261208120000_fp_aon_ingles_logros_v2.sql` no se ha aplicado; la aplica el canal de despliegue. Aplicarla **antes** de desplegar el código.

## Regla del ranking

El ranking por ejercicio (`exercise-ranking.ts`, `getExerciseLeaderboard`) no cambió: sigue mostrando solo el mejor puntaje de examen. Las nuevas reglas solo suman al saldo general de FP. Las transacciones se registran con `program = GENERAL`, igual que RTARI y Compass, para no alterar el Top CIAAC ni el Top Línea Aérea. Sí aparecen en el Top General, que suma todos los FP.

## Reglas nuevas en `fp_rules`

Todas se editan en Admin → Gamificación, que solo cambia `fp`. Los umbrales (`min_pct`, `level`) viven en el mismo `value` y se conservan al guardar.

| Clave                                                         | Qué paga                                              |
| ------------------------------------------------------------- | ----------------------------------------------------- |
| `ingles_practica_n1…n5`                                       | Base de Practice por nivel: 2/4/6/9/12                |
| `ingles_practica_bonus_n1…n5`                                 | Bonus con ≥ 85 % por nivel: 2/3/4/6/8                 |
| `ingles_examen_{completado,80,90,100}`                        | Exam individual: 12/18/25/35                          |
| `ingles_mock_{completado,80,90,100}`                          | Full Mock Test: 30/45/60/80                           |
| `aon_practica_{a,b,c,d}_n1…n5`                                | Base de práctica por grupo y nivel                    |
| `aon_practica_{a,b,c,d}_bonus`                                | Bonus con ≥ 80 %: 5/6/8/10                            |
| `aon_examen_{a,b,c,d}_{completado,80,90,100}`                 | Examen AON por grupo                                  |
| `logro`, `logro_elite`, `logro_alas_doradas`, `logro_supremo` | Logros 1–85 (+25), 86–98 (+50), 99 (+75) y 100 (+100) |

Se toma el tramo de examen más alto alcanzado y activo. Si se apaga una regla de tramo, se usa el tramo inferior.

Los grupos AON se definen en `AON_FP_GROUP` (`src/lib/fp/modules-rewards.ts`): A Coincidencia de figuras y Túnel 3D; B Cálculos y Sudoku; C Conteo, Flechas, Instrumentos y Multitarea; D Memoria y simetría. `razonamiento` queda provisionalmente en B mientras producto no lo clasifique.

## Cómo se otorgan

Las sesiones AON (`aon_sessions`) e Inglés (`english_sessions`) ya se sincronizan a `user_state`. Son las mismas filas que lee el ranking. El motor existente (`derivarEventos`) las convierte en eventos con llaves únicas por usuario:

- `aon:<sesión>` y `aonbonus:<sesión>`;
- `ingles:<sesión>` e `inglesbonus:<sesión>`;
- `logro:<id>`.

El índice único `(user_id, event_key)` hace que cada sesión pague una sola vez, aunque el motor se ejecute muchas veces. Al terminar una sesión, el navegador sube su historial y pide la revisión (`premiarSesionModulo`). El aviso de FP muestra solo lo que confirma el servidor. El navegador nunca envía montos.

### Validación de la sesión

- La sesión debe tener puntaje entre 0 y 100, duración positiva, fecha válida y no futura, y conteos coherentes: aciertos, errores y omitidos deben sumar el total.
- **Práctica concluida:** base y bonus solo se pagan si la sesión terminó.
  - Inglés: requiere 10 preguntas del nivel, todas respondidas y sin omitidas.
  - AON por reactivos: el total debe ser al menos los reactivos o rondas planeados en la configuración.
  - AON continuo: la duración debe cubrir el tiempo de la sesión.
  - Una sesión abandonada no se guarda en el historial.
- **Examen o Mock:** debe tener participación (al menos una respuesta) y una duración que no supere el reloj del examen más dos minutos.
- **Anti-farming:**
  - Inglés: menos de 2 s por respuesta.
  - AON: menos de 0.5 s por respuesta.
  - Más de 40 sesiones premiadas por módulo en un día de México.
  - En esos casos la transacción se registra en 0 como `rechazada` y se genera una alerta en Admin.

### Lo que se valida en servidor y lo que no

El servidor revalida estructura, coherencia, completitud y plausibilidad de tiempos. El puntaje y los conteos se calculan en el navegador y se confía en ellos, igual que en los cuestionarios y en el ranking actual. A diferencia de RTARI/Compass, aquí no hay una ejecución registrada en servidor antes de iniciar la sesión. Esto permite pagar el historial retroactivamente, como pide la especificación. Como contrapartida, un cliente manipulado podría fabricar sesiones plausibles; los límites diarios y las alertas acotan ese riesgo. Si se necesita mayor garantía, se puede migrar a ejecuciones registradas en servidor, como Compass, para sesiones nuevas.

## Logros V2

- El catálogo tiene exactamente 100 logros (`src/lib/logros/catalog.ts`). El número oficial es su posición, y los ids existentes se conservaron.
- Se retiraron 15 ids duplicados (`LOGROS_RETIRADOS`). Sus filas quedan en el historial del alumno; no se muestran ni pagan FP nuevos. Los FP ya pagados por ellos **no** se revierten.
- El Top «Más logros» cuenta solo los logros del catálogo vigente.
- Los logros Elite (86–99) se calculan con el historial de AON e Inglés (`src/lib/logros/airline.ts`). El servidor recalcula la condición con las filas sincronizadas antes de pagar. El monto sale de la regla de su recompensa.
- Los logros 99 y 100 permanecen ocultos hasta desbloquearse.

## Asignación retroactiva

1. La migración crea `fp_backfill_requests` con la clave `aon_ingles_logros_v2`.
2. La siguiente corrida de la sincronización recorre a toda la plataforma una vez. Puede ser el cron horario `fp-sync` o «Recalcular desde actividad real» en Admin.
3. Paga las sesiones históricas AON e Inglés elegibles y los logros Elite ya cumplidos, aunque el alumno no vuelva a entrar. Después marca la solicitud como completada.
4. Repetir el recálculo no duplica puntos.
5. Los logros 1–85 y 100 se evalúan en el navegador con todo el historial del alumno. Los recién cumplidos, incluido «Comandante en formación», se desbloquean automáticamente en su siguiente sesión y el servidor paga sus FP en esa sincronización. La fecha de desbloqueo es la de esa evaluación.

## Verificación

- `node tests/fp-modules-rewards.cjs`: comprueba que las tablas sembradas coincidan con el documento, la práctica concluida, los tramos, la idempotencia, los 100 logros, la numeración, las recompensas, los retirados sin FP y los Elite verificados y retroactivos.
- `node tests/fp-practice-server.cjs` y `node tests/exercise-ranking.cjs` siguen pasando.
- `npx tsc --noEmit -p .` pasa sin errores.
