CREATE TABLE public.mp_ratings (
 user_id uuid PRIMARY KEY,
 mmr integer NOT NULL DEFAULT 0 CHECK (mmr >= 0),
 rp integer NOT NULL DEFAULT 0 CHECK (rp >= 0),
 peak_rp integer NOT NULL DEFAULT 0,
 games integer NOT NULL DEFAULT 0,
 wins integer NOT NULL DEFAULT 0,
 losses integer NOT NULL DEFAULT 0,
 draws integer NOT NULL DEFAULT 0,
 streak integer NOT NULL DEFAULT 0,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX mp_ratings_rank ON public.mp_ratings(rp DESC, mmr DESC, updated_at);

CREATE TABLE public.mp_matches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 queue text NOT NULL,
 kind text NOT NULL CHECK (kind IN ('quiz','score')),
 ranked boolean NOT NULL DEFAULT true,
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('lobby','active','finished','cancelled')),
 code text,
 config jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 starts_at timestamptz,
 deadline timestamptz,
 finished_at timestamptz,
 result jsonb
);
CREATE UNIQUE INDEX mp_matches_code ON public.mp_matches(code) WHERE status = 'lobby';
CREATE INDEX mp_matches_status ON public.mp_matches(status, created_at DESC);

CREATE TABLE public.mp_players (
 match_id uuid NOT NULL REFERENCES public.mp_matches(id) ON DELETE CASCADE,
 slot smallint NOT NULL CHECK (slot IN (1,2)),
 user_id uuid,
 ident jsonb NOT NULL DEFAULT '{}'::jsonb,
 state jsonb NOT NULL DEFAULT '{}'::jsonb,
 brain jsonb,
 rev integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (match_id, slot)
);
CREATE INDEX mp_players_user ON public.mp_players(user_id, created_at DESC) WHERE user_id IS NOT NULL;

CREATE TABLE public.mp_content (
 match_id uuid PRIMARY KEY REFERENCES public.mp_matches(id) ON DELETE CASCADE,
 questions jsonb NOT NULL DEFAULT '[]'::jsonb,
 keys jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE public.mp_events (
 id bigserial PRIMARY KEY,
 match_id uuid NOT NULL REFERENCES public.mp_matches(id) ON DELETE CASCADE,
 from_slot smallint NOT NULL,
 to_slot smallint NOT NULL,
 power text NOT NULL,
 outcome text NOT NULL DEFAULT 'pending' CHECK (outcome IN ('pending','hit','blocked')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX mp_events_match ON public.mp_events(match_id, id);

CREATE TABLE public.mp_queue (
 user_id uuid PRIMARY KEY,
 queue text NOT NULL,
 mmr integer NOT NULL DEFAULT 0,
 enqueued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 bot_at timestamptz NOT NULL,
 seen_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX mp_queue_scan ON public.mp_queue(queue, seen_at);

ALTER TABLE public.mp_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mp_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mp_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mp_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mp_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mp_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mp_ratings, public.mp_matches, public.mp_players, public.mp_content, public.mp_events, public.mp_queue FROM anon, authenticated;
GRANT ALL ON public.mp_ratings, public.mp_matches, public.mp_players, public.mp_content, public.mp_events, public.mp_queue TO service_role;
REVOKE ALL ON SEQUENCE public.mp_events_id_seq FROM anon, authenticated;
GRANT ALL ON SEQUENCE public.mp_events_id_seq TO service_role;

CREATE FUNCTION public.mp_pick_questions(p_bank text, p_limit integer, p_fuentes text[] DEFAULT NULL, p_dist jsonb DEFAULT NULL)
RETURNS SETOF jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
 WITH pool AS (
  SELECT c.data,
   COALESCE(c.data->>'materia','') AS materia,
   row_number() OVER (PARTITION BY COALESCE(c.data->>'materia','') ORDER BY random()) AS rn,
   random() AS r
  FROM content c
  WHERE c.collection = 'questions'
   AND c.data->>'status' = 'publicada'
   AND COALESCE(c.data->>'tipo','') <> 'abierta'
   AND jsonb_typeof(c.data->'options') = 'array'
   AND jsonb_array_length(c.data->'options') BETWEEN 2 AND 6
   AND (c.data->>'correctIndex') ~ '^[0-9]+$'
   AND (jsonb_typeof(c.data->'imagenes') IS DISTINCT FROM 'array' OR jsonb_array_length(c.data->'imagenes') = 0)
   AND (
    (p_bank = 'ciaac' AND COALESCE(c.data->>'fuente','') = '')
    OR (p_bank = 'linea' AND COALESCE(c.data->>'fuente','') <> '' AND (p_fuentes IS NULL OR c.data->>'fuente' = ANY(p_fuentes)))
   )
 )
 SELECT jsonb_build_object('id', data->>'id', 'text', data->>'text', 'options', data->'options', 'correctIndex', (data->>'correctIndex')::integer)
 FROM pool
 WHERE p_dist IS NULL OR rn <= COALESCE((p_dist->>materia)::integer, 0)
 ORDER BY r
 LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 30), 400));
$$;

CREATE FUNCTION public.mp_matchmake(p_user uuid, p_queue text, p_mmr integer, p_bot_ms integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_now timestamptz := clock_timestamp(); v_me mp_queue; v_opp mp_queue; v_match uuid; v_wait numeric; v_has boolean;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('mp:q:' || p_queue, 0));
 UPDATE mp_matches SET status = 'cancelled', finished_at = v_now
  WHERE status = 'active' AND deadline IS NOT NULL AND deadline < v_now - interval '3 minutes'
   AND id IN (SELECT match_id FROM mp_players WHERE user_id = p_user);
 SELECT m.id INTO v_match FROM mp_players p JOIN mp_matches m ON m.id = p.match_id
  WHERE p.user_id = p_user AND m.status = 'active' ORDER BY m.created_at DESC LIMIT 1;
 IF v_match IS NOT NULL THEN
  DELETE FROM mp_queue WHERE user_id = p_user;
  RETURN jsonb_build_object('state', 'matched', 'match', v_match);
 END IF;
 DELETE FROM mp_queue WHERE seen_at < v_now - interval '45 seconds';
 SELECT * INTO v_me FROM mp_queue WHERE user_id = p_user FOR UPDATE;
 v_has := FOUND;
 IF v_has AND v_me.queue <> p_queue THEN
  DELETE FROM mp_queue WHERE user_id = p_user;
  v_has := false;
 END IF;
 IF NOT v_has THEN
  INSERT INTO mp_queue(user_id, queue, mmr, enqueued_at, bot_at, seen_at)
  VALUES (p_user, p_queue, GREATEST(0, p_mmr), v_now,
   v_now + interval '60 seconds' + make_interval(secs => LEAST(120000, GREATEST(0, p_bot_ms)) / 1000.0), v_now)
  RETURNING * INTO v_me;
 ELSE
  UPDATE mp_queue SET seen_at = v_now, mmr = GREATEST(0, p_mmr) WHERE user_id = p_user RETURNING * INTO v_me;
 END IF;
 v_wait := extract(epoch FROM v_now - v_me.enqueued_at);
 SELECT * INTO v_opp FROM mp_queue q
  WHERE q.queue = p_queue AND q.user_id <> p_user AND q.seen_at > v_now - interval '6 seconds'
   AND abs(q.mmr - v_me.mmr) <= 150 + 30 * GREATEST(v_wait, extract(epoch FROM v_now - q.enqueued_at))
  ORDER BY abs(q.mmr - v_me.mmr), q.enqueued_at LIMIT 1;
 IF FOUND THEN
  RETURN jsonb_build_object('state', 'pair', 'opponent', v_opp.user_id, 'opp_mmr', v_opp.mmr, 'waited', v_wait);
 END IF;
 RETURN jsonb_build_object('state', 'wait', 'bot', v_now >= v_me.bot_at, 'waited', v_wait);
END $$;

CREATE FUNCTION public.mp_open_match(
 p_queue text, p_kind text, p_u1 uuid, p_u2 uuid, p_start_ms bigint, p_cap_ms integer,
 p_config jsonb, p_questions jsonb, p_keys jsonb,
 p_i1 jsonb, p_i2 jsonb, p_s1 jsonb, p_s2 jsonb, p_brain jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_now timestamptz := clock_timestamp(); v_id uuid; v_start timestamptz;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('mp:q:' || p_queue, 0));
 IF NOT EXISTS (SELECT 1 FROM mp_queue WHERE user_id = p_u1 AND queue = p_queue) THEN RETURN NULL; END IF;
 IF p_u2 IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM mp_queue WHERE user_id = p_u2 AND queue = p_queue AND seen_at > v_now - interval '8 seconds'
 ) THEN RETURN NULL; END IF;
 IF EXISTS (
  SELECT 1 FROM mp_players p JOIN mp_matches m ON m.id = p.match_id
  WHERE m.status = 'active' AND (p.user_id = p_u1 OR (p_u2 IS NOT NULL AND p.user_id = p_u2))
 ) THEN RETURN NULL; END IF;
 v_start := to_timestamp(p_start_ms / 1000.0);
 INSERT INTO mp_matches(queue, kind, ranked, status, config, starts_at, deadline)
 VALUES (p_queue, p_kind, true, 'active', COALESCE(p_config, '{}'::jsonb), v_start,
  v_start + make_interval(secs => GREATEST(60000, p_cap_ms) / 1000.0))
 RETURNING id INTO v_id;
 INSERT INTO mp_players(match_id, slot, user_id, ident, state) VALUES (v_id, 1, p_u1, COALESCE(p_i1, '{}'::jsonb), COALESCE(p_s1, '{}'::jsonb));
 INSERT INTO mp_players(match_id, slot, user_id, ident, state, brain) VALUES (v_id, 2, p_u2, COALESCE(p_i2, '{}'::jsonb), COALESCE(p_s2, '{}'::jsonb), p_brain);
 INSERT INTO mp_content(match_id, questions, keys) VALUES (v_id, COALESCE(p_questions, '[]'::jsonb), COALESCE(p_keys, '[]'::jsonb));
 DELETE FROM mp_queue WHERE user_id = p_u1 OR (p_u2 IS NOT NULL AND user_id = p_u2);
 RETURN jsonb_build_object('match', v_id);
END $$;

CREATE FUNCTION public.mp_open_lobby(p_user uuid, p_queue text, p_kind text, p_code text, p_ident jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_now timestamptz := clock_timestamp();
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('mp:u:' || p_user::text, 0));
 IF EXISTS (
  SELECT 1 FROM mp_players p JOIN mp_matches m ON m.id = p.match_id WHERE m.status = 'active' AND p.user_id = p_user
 ) THEN RETURN NULL; END IF;
 UPDATE mp_matches SET status = 'cancelled', finished_at = v_now
  WHERE status = 'lobby' AND (created_at < v_now - interval '30 minutes'
   OR id IN (SELECT match_id FROM mp_players WHERE user_id = p_user AND slot = 1));
 DELETE FROM mp_queue WHERE user_id = p_user;
 INSERT INTO mp_matches(queue, kind, ranked, status, code) VALUES (p_queue, p_kind, false, 'lobby', p_code) RETURNING id INTO v_id;
 INSERT INTO mp_players(match_id, slot, user_id, ident) VALUES (v_id, 1, p_user, COALESCE(p_ident, '{}'::jsonb));
 RETURN v_id;
END $$;

CREATE FUNCTION public.mp_join_lobby(
 p_match uuid, p_user uuid, p_start_ms bigint, p_cap_ms integer,
 p_config jsonb, p_questions jsonb, p_keys jsonb, p_i2 jsonb, p_s1 jsonb, p_s2 jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_now timestamptz := clock_timestamp(); v_m mp_matches; v_host uuid; v_start timestamptz;
BEGIN
 SELECT * INTO v_m FROM mp_matches WHERE id = p_match FOR UPDATE;
 IF NOT FOUND OR v_m.status <> 'lobby' THEN RETURN NULL; END IF;
 SELECT user_id INTO v_host FROM mp_players WHERE match_id = p_match AND slot = 1;
 IF v_host IS NULL OR v_host = p_user THEN RETURN NULL; END IF;
 IF EXISTS (
  SELECT 1 FROM mp_players p JOIN mp_matches m ON m.id = p.match_id
  WHERE m.status = 'active' AND p.user_id IN (p_user, v_host)
 ) THEN RETURN NULL; END IF;
 v_start := to_timestamp(p_start_ms / 1000.0);
 UPDATE mp_matches SET status = 'active', config = COALESCE(p_config, '{}'::jsonb), starts_at = v_start,
  deadline = v_start + make_interval(secs => GREATEST(60000, p_cap_ms) / 1000.0), code = NULL
  WHERE id = p_match;
 UPDATE mp_players SET state = COALESCE(p_s1, '{}'::jsonb), rev = rev + 1 WHERE match_id = p_match AND slot = 1;
 INSERT INTO mp_players(match_id, slot, user_id, ident, state) VALUES (p_match, 2, p_user, COALESCE(p_i2, '{}'::jsonb), COALESCE(p_s2, '{}'::jsonb));
 INSERT INTO mp_content(match_id, questions, keys) VALUES (p_match, COALESCE(p_questions, '[]'::jsonb), COALESCE(p_keys, '[]'::jsonb));
 DELETE FROM mp_queue WHERE user_id IN (p_user, v_host);
 RETURN jsonb_build_object('match', p_match);
END $$;

CREATE FUNCTION public.mp_finish(p_match uuid, p_result jsonb, p_ratings jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_status text; v_now timestamptz := clock_timestamp(); r jsonb; v_user uuid; v_dm integer; v_dr integer; v_w integer; v_l integer; v_d integer;
BEGIN
 SELECT status INTO v_status FROM mp_matches WHERE id = p_match FOR UPDATE;
 IF v_status IS DISTINCT FROM 'active' THEN RETURN false; END IF;
 UPDATE mp_matches SET status = 'finished', finished_at = v_now, result = p_result WHERE id = p_match;
 FOR r IN SELECT * FROM jsonb_array_elements(COALESCE(p_ratings, '[]'::jsonb)) LOOP
  v_user := (r->>'user')::uuid;
  v_dm := COALESCE((r->>'d_mmr')::integer, 0);
  v_dr := COALESCE((r->>'d_rp')::integer, 0);
  v_w := CASE WHEN r->>'outcome' = 'win' THEN 1 ELSE 0 END;
  v_l := CASE WHEN r->>'outcome' = 'loss' THEN 1 ELSE 0 END;
  v_d := CASE WHEN r->>'outcome' = 'draw' THEN 1 ELSE 0 END;
  INSERT INTO mp_ratings(user_id, mmr, rp, peak_rp, games, wins, losses, draws, streak, updated_at)
  VALUES (v_user, GREATEST(0, v_dm), GREATEST(0, v_dr), GREATEST(0, v_dr), 1, v_w, v_l, v_d, v_w - v_l, v_now)
  ON CONFLICT (user_id) DO UPDATE SET
   mmr = GREATEST(0, mp_ratings.mmr + v_dm),
   rp = GREATEST(0, mp_ratings.rp + v_dr),
   peak_rp = GREATEST(mp_ratings.peak_rp, mp_ratings.rp + v_dr),
   games = mp_ratings.games + 1,
   wins = mp_ratings.wins + v_w,
   losses = mp_ratings.losses + v_l,
   draws = mp_ratings.draws + v_d,
   streak = CASE WHEN v_w = 1 THEN GREATEST(mp_ratings.streak, 0) + 1 WHEN v_l = 1 THEN LEAST(mp_ratings.streak, 0) - 1 ELSE 0 END,
   updated_at = v_now;
 END LOOP;
 DELETE FROM mp_content WHERE match_id = p_match;
 DELETE FROM mp_events WHERE match_id = p_match;
 RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.mp_pick_questions(text, integer, text[], jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mp_matchmake(uuid, text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mp_open_match(text, text, uuid, uuid, bigint, integer, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mp_open_lobby(uuid, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mp_join_lobby(uuid, uuid, bigint, integer, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mp_finish(uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mp_pick_questions(text, integer, text[], jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mp_matchmake(uuid, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.mp_open_match(text, text, uuid, uuid, bigint, integer, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mp_open_lobby(uuid, text, text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mp_join_lobby(uuid, uuid, bigint, integer, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mp_finish(uuid, jsonb, jsonb) TO service_role;
