# Boeing 737 NG/MAX · Diciembre 2026

Línea aérea → Cuestionarios → Boeing 737 NG/MAX. Esta colección es de práctica,
no una clave oficial de ASPA. El banco privado y su clave nunca deben entrar al PR.
El SVG de la pregunta 27 es una ilustración original, no el asset omitido de ASPA.

El contrato de carga es `public.content` con `collection = 'questions'`, ID
estable también en `data.id`, `data.fuente = 'FP_B737_DIC_2026'` y
`data.status = 'borrador'`. Conserva `text`, `options` (2–4, sin
reordenar), `correctIndex`, `explanation`, `cite`, `materia`,
`source = 'import'`, fechas y `b737Evidence` (campos evidence, assetsBeforeAnswer,
assetsAfterAnswer, revisionEditorial). Mantener un solo lote; si ya hay IDs o
colisiones, cotejar el contenido antes de repetir y nunca usar el importador CSV/E190.

El portal lee el conteo de publicadas de esa fuente. El botón y el acceso directo
sólo habilitan la práctica cuando hay 460. Las demás guías y simuladores
no reciben esta edición. No cambiar estados hasta verificar el banco en una vista
previa compatible y probar las dos rutas existentes con caché fría y caliente.
En un ambiente de prueba comprobar: usuario Básica con máximo 10; Pro con una
sesión de 50; opción D y figura antes de responder; explicación y fuente después;
recargar a media sesión sin perder respuestas; y controles negativos con CIAAC,
LAOF, E190 y los dos simuladores. No borrar ni sobrescribir progreso histórico.
