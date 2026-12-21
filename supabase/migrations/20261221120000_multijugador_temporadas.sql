ALTER TABLE public.mp_ratings
 ADD COLUMN IF NOT EXISTS season text,
 ADD COLUMN IF NOT EXISTS last_day date,
 ADD COLUMN IF NOT EXISTS day_streak integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS bonus_day date;
CREATE INDEX IF NOT EXISTS mp_ratings_season ON public.mp_ratings(season, rp DESC);

CREATE TABLE IF NOT EXISTS public.mp_seasons (
 user_id uuid NOT NULL,
 season text NOT NULL,
 rp integer NOT NULL DEFAULT 0,
 peak_rp integer NOT NULL DEFAULT 0,
 games integer NOT NULL DEFAULT 0,
 wins integer NOT NULL DEFAULT 0,
 closed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (user_id, season)
);
ALTER TABLE public.mp_seasons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mp_seasons FROM anon, authenticated;
GRANT ALL ON public.mp_seasons TO service_role;

CREATE OR REPLACE FUNCTION public.mp_roll_season(p_user uuid, p_season text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v mp_ratings%ROWTYPE; v_rp integer;
BEGIN
 SELECT * INTO v FROM mp_ratings WHERE user_id = p_user FOR UPDATE;
 IF NOT FOUND OR v.season IS NOT DISTINCT FROM p_season THEN RETURN false; END IF;
 IF v.season IS NULL THEN
  UPDATE mp_ratings SET season = p_season WHERE user_id = p_user;
  RETURN false;
 END IF;
 IF v.season > p_season THEN RETURN false; END IF;
 IF v.games > 0 THEN
  INSERT INTO mp_seasons(user_id, season, rp, peak_rp, games, wins)
  VALUES (p_user, v.season, v.rp, GREATEST(v.peak_rp, v.rp), v.games, v.wins)
  ON CONFLICT (user_id, season) DO NOTHING;
 END IF;
 v_rp := round(v.rp * 0.65)::integer;
 UPDATE mp_ratings SET season = p_season, rp = v_rp, peak_rp = v_rp, mmr = round(v.mmr * 0.9)::integer,
  games = 0, wins = 0, losses = 0, draws = 0, streak = 0
  WHERE user_id = p_user;
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.mp_finish(p_match uuid, p_result jsonb, p_ratings jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_status text; v_now timestamptz := clock_timestamp(); r jsonb; v_user uuid; v_dm integer; v_dr integer;
 v_w integer; v_l integer; v_d integer; v_day date; v_bonus integer; v_season text;
BEGIN
 SELECT status INTO v_status FROM mp_matches WHERE id = p_match FOR UPDATE;
 IF v_status IS DISTINCT FROM 'active' THEN RETURN false; END IF;
 UPDATE mp_matches SET status = 'finished', finished_at = v_now, result = p_result WHERE id = p_match;
 FOR r IN SELECT * FROM jsonb_array_elements(COALESCE(p_ratings, '[]'::jsonb)) LOOP
  v_user := (r->>'user')::uuid;
  v_dm := COALESCE((r->>'d_mmr')::integer, 0);
  v_dr := COALESCE((r->>'d_rp')::integer, 0);
  v_bonus := GREATEST(0, COALESCE((r->>'bonus')::integer, 0));
  v_day := COALESCE((r->>'day')::date, (v_now AT TIME ZONE 'America/Mexico_City')::date);
  v_season := COALESCE(r->>'season', to_char(v_day, 'YYYY-MM'));
  v_w := CASE WHEN r->>'outcome' = 'win' THEN 1 ELSE 0 END;
  v_l := CASE WHEN r->>'outcome' = 'loss' THEN 1 ELSE 0 END;
  v_d := CASE WHEN r->>'outcome' = 'draw' THEN 1 ELSE 0 END;
  INSERT INTO mp_ratings(user_id, mmr, rp, peak_rp, games, wins, losses, draws, streak, updated_at, season, last_day, day_streak, bonus_day)
  VALUES (v_user, GREATEST(0, v_dm), GREATEST(0, v_dr + v_bonus), GREATEST(0, v_dr + v_bonus), 1, v_w, v_l, v_d, v_w - v_l, v_now,
   v_season, v_day, 1, CASE WHEN v_bonus > 0 THEN v_day ELSE NULL END)
  ON CONFLICT (user_id) DO UPDATE SET
   mmr = GREATEST(0, mp_ratings.mmr + v_dm),
   rp = GREATEST(0, mp_ratings.rp + v_dr + CASE WHEN mp_ratings.bonus_day IS DISTINCT FROM v_day THEN v_bonus ELSE 0 END),
   peak_rp = GREATEST(mp_ratings.peak_rp, mp_ratings.rp + v_dr + CASE WHEN mp_ratings.bonus_day IS DISTINCT FROM v_day THEN v_bonus ELSE 0 END),
   games = mp_ratings.games + 1,
   wins = mp_ratings.wins + v_w,
   losses = mp_ratings.losses + v_l,
   draws = mp_ratings.draws + v_d,
   streak = CASE WHEN v_w = 1 THEN GREATEST(mp_ratings.streak, 0) + 1 WHEN v_l = 1 THEN LEAST(mp_ratings.streak, 0) - 1 ELSE 0 END,
   season = COALESCE(mp_ratings.season, v_season),
   day_streak = CASE WHEN mp_ratings.last_day = v_day THEN GREATEST(1, mp_ratings.day_streak)
    WHEN mp_ratings.last_day = v_day - 1 THEN mp_ratings.day_streak + 1 ELSE 1 END,
   last_day = v_day,
   bonus_day = CASE WHEN v_bonus > 0 THEN v_day ELSE mp_ratings.bonus_day END,
   updated_at = v_now;
 END LOOP;
 DELETE FROM mp_content WHERE match_id = p_match;
 DELETE FROM mp_events WHERE match_id = p_match;
 RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.mp_roll_season(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mp_finish(uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mp_roll_season(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.mp_finish(uuid, jsonb, jsonb) TO service_role;
