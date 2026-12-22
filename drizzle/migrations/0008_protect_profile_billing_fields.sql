CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_keys text[] := ARRAY['plan','planNombre','accessStatus','accessStart','accessEnd','notasInternas','inscripcionPagada','cupones'];
  v_old jsonb := '{}'::jsonb;
  v_kept jsonb;
BEGIN
  IF coalesce(auth.role(), '') IN ('authenticated', 'anon') AND NOT public.is_admin() THEN
    IF TG_OP = 'UPDATE' THEN
      NEW.role := OLD.role;
      v_old := coalesce(OLD.data, '{}'::jsonb);
    ELSE
      NEW.role := 'student';
    END IF;
    SELECT coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
      INTO v_kept
      FROM jsonb_each(v_old) e
     WHERE e.key = ANY (v_keys);
    IF NOT (v_kept ? 'plan') THEN
      v_kept := v_kept || jsonb_build_object(
        'plan', 'basica',
        'planNombre', 'Básica (gratis)',
        'accessStatus', 'activo',
        'accessEnd', NULL
      );
    END IF;
    NEW.data := (coalesce(NEW.data, '{}'::jsonb) - v_keys) || v_kept;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_fields ON public.profiles;
CREATE TRIGGER protect_profile_fields
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_fields();