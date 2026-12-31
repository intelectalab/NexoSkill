-- Con tiempo por pregunta y sin hora de fin, quien se va a la mitad dejaba el intento abierto para siempre: al día siguiente se entrega solo.
-- Corre como nexo_owner, dentro de una migración de Laravel. Lo demás de la función es igual a 68_examenes.
GRANT CREATE ON SCHEMA app TO nexo_platform;
CREATE OR REPLACE FUNCTION app.quizzes_due(p_limit integer)
RETURNS TABLE (tenant_id uuid, id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  (SELECT s.tenant_id, s.id FROM submissions s
    WHERE s.mode IN ('QUIZ','MOCK') AND s.status = 'IN_PROGRESS' AND s.expires_at < now() - interval '5 seconds'
      AND coalesce(s.grace_until, s.expires_at) < now() - interval '5 seconds' ORDER BY s.expires_at LIMIT least(p_limit, 500))
  UNION ALL
  (SELECT s.tenant_id, s.id FROM submissions s
    WHERE s.mode IN ('QUIZ','MOCK') AND s.status = 'IN_PROGRESS' AND s.expires_at IS NULL AND s.rules_json->>'question_seconds' IS NOT NULL
      AND s.page_started_at < now() - interval '1 day' - make_interval(secs => (s.rules_json->>'question_seconds')::int) ORDER BY s.page_started_at LIMIT least(p_limit, 500))
  UNION ALL
  -- Al azar: si varios fallan siempre, no tapan a los demás
  (SELECT s.tenant_id, s.id FROM submissions s
    WHERE s.mode IN ('QUIZ','MOCK') AND s.status = 'IN_REVIEW'
      AND EXISTS (SELECT 1 FROM submission_items i WHERE i.tenant_id = s.tenant_id AND i.submission_id = s.id AND i.points_obtained IS NULL
                     AND NOT EXISTS (SELECT 1 FROM manual_reviews r WHERE r.tenant_id = i.tenant_id AND r.submission_item_id = i.id))
    ORDER BY random() LIMIT least(p_limit, 500)) $$;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
