-- FlightPoints V2: AON, Inglés y catálogo de logros V2.
-- Aplicar antes de desplegar el código. No modifica transacciones históricas ni
-- el ranking por ejercicio (sigue leyendo sólo puntajes de examen).
--
-- 1) Nuevas reglas (editables en Admin → Gamificación). `fp` es el monto; los
--    demás campos (`min_pct`, `level`) son umbrales que el panel no edita.
INSERT INTO public.fp_rules(key,label,categoria,value,orden) VALUES
 ('ingles_practica_n1','Inglés · Practice nivel 1','Inglés · Práctica','{"fp":2,"level":1}',100),
 ('ingles_practica_bonus_n1','Inglés · Bonus Practice nivel 1 (85% o más)','Inglés · Práctica','{"fp":2,"level":1,"min_pct":85}',101),
 ('ingles_practica_n2','Inglés · Practice nivel 2','Inglés · Práctica','{"fp":4,"level":2}',102),
 ('ingles_practica_bonus_n2','Inglés · Bonus Practice nivel 2 (85% o más)','Inglés · Práctica','{"fp":3,"level":2,"min_pct":85}',103),
 ('ingles_practica_n3','Inglés · Practice nivel 3','Inglés · Práctica','{"fp":6,"level":3}',104),
 ('ingles_practica_bonus_n3','Inglés · Bonus Practice nivel 3 (85% o más)','Inglés · Práctica','{"fp":4,"level":3,"min_pct":85}',105),
 ('ingles_practica_n4','Inglés · Practice nivel 4','Inglés · Práctica','{"fp":9,"level":4}',106),
 ('ingles_practica_bonus_n4','Inglés · Bonus Practice nivel 4 (85% o más)','Inglés · Práctica','{"fp":6,"level":4,"min_pct":85}',107),
 ('ingles_practica_n5','Inglés · Practice nivel 5','Inglés · Práctica','{"fp":12,"level":5}',108),
 ('ingles_practica_bonus_n5','Inglés · Bonus Practice nivel 5 (85% o más)','Inglés · Práctica','{"fp":8,"level":5,"min_pct":85}',109),
 ('ingles_examen_completado','Inglés · Exam individual completado (<80%)','Inglés · Examen','{"fp":12,"min_pct":0}',110),
 ('ingles_examen_80','Inglés · Exam individual 80–89%','Inglés · Examen','{"fp":18,"min_pct":80}',111),
 ('ingles_examen_90','Inglés · Exam individual 90–99%','Inglés · Examen','{"fp":25,"min_pct":90}',112),
 ('ingles_examen_100','Inglés · Exam individual 100%','Inglés · Examen','{"fp":35,"min_pct":100}',113),
 ('ingles_mock_completado','Inglés · Full Mock Test completado (<80%)','Inglés · Examen','{"fp":30,"min_pct":0}',114),
 ('ingles_mock_80','Inglés · Full Mock Test 80–89%','Inglés · Examen','{"fp":45,"min_pct":80}',115),
 ('ingles_mock_90','Inglés · Full Mock Test 90–99%','Inglés · Examen','{"fp":60,"min_pct":90}',116),
 ('ingles_mock_100','Inglés · Full Mock Test 100%','Inglés · Examen','{"fp":80,"min_pct":100}',117),
 ('aon_practica_a_n1','AON · Práctica grupo A (fácil) nivel 1','AON · Práctica','{"fp":3,"level":1}',118),
 ('aon_practica_a_n2','AON · Práctica grupo A (fácil) nivel 2','AON · Práctica','{"fp":4,"level":2}',119),
 ('aon_practica_a_n3','AON · Práctica grupo A (fácil) nivel 3','AON · Práctica','{"fp":6,"level":3}',120),
 ('aon_practica_a_n4','AON · Práctica grupo A (fácil) nivel 4','AON · Práctica','{"fp":8,"level":4}',121),
 ('aon_practica_a_n5','AON · Práctica grupo A (fácil) nivel 5','AON · Práctica','{"fp":10,"level":5}',122),
 ('aon_practica_a_bonus','AON · Bonus práctica grupo A (fácil) (80% o más)','AON · Práctica','{"fp":5,"min_pct":80}',123),
 ('aon_practica_b_n1','AON · Práctica grupo B (intermedio) nivel 1','AON · Práctica','{"fp":4,"level":1}',124),
 ('aon_practica_b_n2','AON · Práctica grupo B (intermedio) nivel 2','AON · Práctica','{"fp":6,"level":2}',125),
 ('aon_practica_b_n3','AON · Práctica grupo B (intermedio) nivel 3','AON · Práctica','{"fp":8,"level":3}',126),
 ('aon_practica_b_n4','AON · Práctica grupo B (intermedio) nivel 4','AON · Práctica','{"fp":10,"level":4}',127),
 ('aon_practica_b_n5','AON · Práctica grupo B (intermedio) nivel 5','AON · Práctica','{"fp":12,"level":5}',128),
 ('aon_practica_b_bonus','AON · Bonus práctica grupo B (intermedio) (80% o más)','AON · Práctica','{"fp":6,"min_pct":80}',129),
 ('aon_practica_c_n1','AON · Práctica grupo C (difícil) nivel 1','AON · Práctica','{"fp":5,"level":1}',130),
 ('aon_practica_c_n2','AON · Práctica grupo C (difícil) nivel 2','AON · Práctica','{"fp":7,"level":2}',131),
 ('aon_practica_c_n3','AON · Práctica grupo C (difícil) nivel 3','AON · Práctica','{"fp":10,"level":3}',132),
 ('aon_practica_c_n4','AON · Práctica grupo C (difícil) nivel 4','AON · Práctica','{"fp":13,"level":4}',133),
 ('aon_practica_c_n5','AON · Práctica grupo C (difícil) nivel 5','AON · Práctica','{"fp":16,"level":5}',134),
 ('aon_practica_c_bonus','AON · Bonus práctica grupo C (difícil) (80% o más)','AON · Práctica','{"fp":8,"min_pct":80}',135),
 ('aon_practica_d_n1','AON · Práctica grupo D (top) nivel 1','AON · Práctica','{"fp":6,"level":1}',136),
 ('aon_practica_d_n2','AON · Práctica grupo D (top) nivel 2','AON · Práctica','{"fp":9,"level":2}',137),
 ('aon_practica_d_n3','AON · Práctica grupo D (top) nivel 3','AON · Práctica','{"fp":12,"level":3}',138),
 ('aon_practica_d_n4','AON · Práctica grupo D (top) nivel 4','AON · Práctica','{"fp":16,"level":4}',139),
 ('aon_practica_d_n5','AON · Práctica grupo D (top) nivel 5','AON · Práctica','{"fp":20,"level":5}',140),
 ('aon_practica_d_bonus','AON · Bonus práctica grupo D (top) (80% o más)','AON · Práctica','{"fp":10,"min_pct":80}',141),
 ('aon_examen_a_completado','AON · Examen grupo A (fácil) completado (<80%)','AON · Examen','{"fp":12,"min_pct":0}',142),
 ('aon_examen_a_80','AON · Examen grupo A (fácil) 80–89%','AON · Examen','{"fp":18,"min_pct":80}',143),
 ('aon_examen_a_90','AON · Examen grupo A (fácil) 90–99%','AON · Examen','{"fp":25,"min_pct":90}',144),
 ('aon_examen_a_100','AON · Examen grupo A (fácil) 100%','AON · Examen','{"fp":35,"min_pct":100}',145),
 ('aon_examen_b_completado','AON · Examen grupo B (intermedio) completado (<80%)','AON · Examen','{"fp":15,"min_pct":0}',146),
 ('aon_examen_b_80','AON · Examen grupo B (intermedio) 80–89%','AON · Examen','{"fp":22,"min_pct":80}',147),
 ('aon_examen_b_90','AON · Examen grupo B (intermedio) 90–99%','AON · Examen','{"fp":30,"min_pct":90}',148),
 ('aon_examen_b_100','AON · Examen grupo B (intermedio) 100%','AON · Examen','{"fp":42,"min_pct":100}',149),
 ('aon_examen_c_completado','AON · Examen grupo C (difícil) completado (<80%)','AON · Examen','{"fp":18,"min_pct":0}',150),
 ('aon_examen_c_80','AON · Examen grupo C (difícil) 80–89%','AON · Examen','{"fp":26,"min_pct":80}',151),
 ('aon_examen_c_90','AON · Examen grupo C (difícil) 90–99%','AON · Examen','{"fp":38,"min_pct":90}',152),
 ('aon_examen_c_100','AON · Examen grupo C (difícil) 100%','AON · Examen','{"fp":50,"min_pct":100}',153),
 ('aon_examen_d_completado','AON · Examen grupo D (top) completado (<80%)','AON · Examen','{"fp":20,"min_pct":0}',154),
 ('aon_examen_d_80','AON · Examen grupo D (top) 80–89%','AON · Examen','{"fp":30,"min_pct":80}',155),
 ('aon_examen_d_90','AON · Examen grupo D (top) 90–99%','AON · Examen','{"fp":45,"min_pct":90}',156),
 ('aon_examen_d_100','AON · Examen grupo D (top) 100%','AON · Examen','{"fp":60,"min_pct":100}',157)
ON CONFLICT (key) DO NOTHING;

-- 2) Logros: monto por recompensa. 1–85 → `logro` (+25), 86–98 → `logro_elite`
--    (+50), 99 → `logro_alas_doradas` (+75), 100 → `logro_supremo` (+100).
--    Los logros ya pagados conservan su importe (cada transacción guarda su snapshot).
INSERT INTO public.fp_rules_history(key, old_value, new_value)
SELECT key, value, jsonb_set(value, '{fp}', to_jsonb(25))
FROM public.fp_rules WHERE key = 'logro' AND COALESCE((value->>'fp')::integer, -1) <> 25;
UPDATE public.fp_rules
SET value = jsonb_set(value, '{fp}', to_jsonb(25)),
    label = 'Logro desbloqueado (1–85)',
    updated_at = now()
WHERE key = 'logro';
INSERT INTO public.fp_rules(key,label,categoria,value,orden) VALUES
 ('logro','Logro desbloqueado (1–85)','Logros','{"fp":25}',90),
 ('logro_elite','Logro Elite de Evaluación de Línea Aérea (86–98)','Logros','{"fp":50}',91),
 ('logro_alas_doradas','Logro «Listo para Línea (Alas Doradas)» (99)','Logros','{"fp":75}',92),
 ('logro_supremo','Logro supremo «No es suerte, es preparación» (100)','Logros','{"fp":100}',93)
ON CONFLICT (key) DO NOTHING;

-- 3) Asignación retroactiva automática. La siguiente corrida de la
--    sincronización de FlightPoints (cron horario o «Recalcular» en Admin)
--    recorre a todos los alumnos una sola vez: deriva FP de las sesiones AON e
--    Inglés ya guardadas y paga los logros Elite ya cumplidos. Cada evento usa
--    una llave única por usuario (`aon:<sesión>`, `ingles:<sesión>`,
--    `logro:<id>`), así que repetirla no duplica puntos.
CREATE TABLE IF NOT EXISTS public.fp_backfill_requests (
 key text PRIMARY KEY,
 requested_at timestamptz NOT NULL DEFAULT now(),
 completed_at timestamptz
);
ALTER TABLE public.fp_backfill_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fp_backfill_requests FROM anon, authenticated;
GRANT ALL ON public.fp_backfill_requests TO service_role;
INSERT INTO public.fp_backfill_requests(key) VALUES ('aon_ingles_logros_v2')
ON CONFLICT (key) DO NOTHING;
