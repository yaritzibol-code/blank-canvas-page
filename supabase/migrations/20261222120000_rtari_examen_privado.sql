DROP POLICY IF EXISTS content_select_authenticated ON public.content;
CREATE POLICY content_select_authenticated ON public.content
FOR SELECT
USING (
  auth.role() = 'authenticated'
  AND (collection NOT IN ('questions', 'rtari_examen') OR public.is_admin())
);
