-- Lo que el plan mide y cuenta: cuántos rinden a la vez, los créditos de bienvenida y de quién es cada foto del sitio.

GRANT CREATE ON SCHEMA app TO nexo_platform;

-- Lo más que llegaron a rendir a la vez este mes, cuestionarios y simulacros. Se calcula con lo que ya se guarda de cada
-- intento: contar al empezar haría esperar a todo un salón por la misma fila. Uno sin tiempo cuenta sus primeras 4 horas.
CREATE INDEX submissions_exams ON submissions (tenant_id, started_at) WHERE mode IN ('QUIZ','MOCK');
CREATE FUNCTION app.exam_peak(p_tenant UUID) RETURNS BIGINT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH sat AS (
    SELECT started_at AS starts, least(coalesce(finished_at, expires_at, 'infinity'), started_at + interval '4 hours') AS ends
      FROM submissions WHERE tenant_id = p_tenant AND mode IN ('QUIZ','MOCK')
       AND started_at >= date_trunc('month', now() AT TIME ZONE 'America/Lima') AT TIME ZONE 'America/Lima'
  ), moves AS (SELECT starts AS at, 1 AS n FROM sat UNION ALL SELECT ends, -1 FROM sat)
  SELECT coalesce(max(inside), 0) FROM (SELECT sum(n) OVER (ORDER BY at, n ROWS UNBOUNDED PRECEDING) AS inside FROM moves) x
$$;
ALTER FUNCTION app.exam_peak(UUID) OWNER TO nexo_platform;
REVOKE ALL ON FUNCTION app.exam_peak(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.exam_peak(UUID) TO nexo_platform;

CREATE OR REPLACE FUNCTION app.plan_used(p_tenant UUID, p_key TEXT) RETURNS BIGINT LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  RETURN CASE p_key
    WHEN 'STUDENTS' THEN (SELECT count(DISTINCT u.id) FROM users u JOIN user_roles x ON x.tenant_id = u.tenant_id AND x.user_id = u.id JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id
                           WHERE u.tenant_id = p_tenant AND r.base_role = 'STUDENT' AND u.status IN ('ACTIVE','INVITED')
                             AND NOT EXISTS (SELECT 1 FROM guests g JOIN guest_links l ON l.tenant_id = g.tenant_id AND l.id = g.link_id
                                              WHERE g.tenant_id = u.tenant_id AND g.user_id = u.id AND l.closes_at <= now()))
    WHEN 'TEACHERS' THEN (SELECT count(DISTINCT u.id) FROM users u JOIN user_roles x ON x.tenant_id = u.tenant_id AND x.user_id = u.id JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id
                           WHERE u.tenant_id = p_tenant AND r.base_role = 'TEACHER' AND u.status IN ('ACTIVE','INVITED'))
    WHEN 'COURSES' THEN (SELECT count(*) FROM courses WHERE tenant_id = p_tenant AND status <> 'ARCHIVED')
    WHEN 'QUESTIONS' THEN (SELECT count(*) FROM questions WHERE tenant_id = p_tenant AND status <> 'ARCHIVED')
    WHEN 'STORAGE_MB' THEN (SELECT ceil(coalesce(sum(size_bytes), 0) / 1048576.0)::bigint FROM files WHERE tenant_id = p_tenant)
    WHEN 'EXAM_AT_ONCE' THEN app.exam_peak(p_tenant)
  END;
END $$;

CREATE OR REPLACE FUNCTION app.ai_grant() RETURNS INTEGER LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE tn UUID := app.tenant_id(); s tenant_subscriptions; free BOOLEAN; n INTEGER; m DATE; late TIMESTAMPTZ; made INTEGER; months SMALLINT;
BEGIN
  IF tn IS NULL OR NOT app.is_staff() THEN RETURN 0; END IF;
  SELECT * INTO s FROM tenant_subscriptions WHERE tenant_id = tn;
  IF NOT FOUND OR app.plan_state(tn) NOT IN ('TRIAL','ACTIVE') OR EXISTS (SELECT 1 FROM tenants WHERE id = tn AND status <> 'ACTIVE') THEN RETURN 0; END IF;
  n := coalesce(app.plan_cap(tn, 'AI_CREDITS'), 0);
  IF n <= 0 THEN RETURN 0; END IF;
  free := s.is_trial OR (s.price = 0 AND EXISTS (SELECT 1 FROM tenants WHERE id = tn AND kind = 'TEACHER'));
  -- Un docente con cuenta gratis los recibe al traer sus preguntas, no por registrarse
  IF free AND NOT s.is_trial AND NOT EXISTS (SELECT 1 FROM questions WHERE tenant_id = tn) THEN RETURN 0; END IF;
  IF free THEN
    INSERT INTO ai_credit_lots (tenant_id, source, credits, remaining, expires_at)
      VALUES (tn, 'WELCOME', n, n, now() + CASE WHEN s.is_trial THEN interval '90 days' ELSE interval '12 months' END) ON CONFLICT DO NOTHING;
  ELSE
    m := date_trunc('month', now() AT TIME ZONE 'America/Lima')::date;
    SELECT plan_valid_months INTO months FROM ai_credit_config;
    late := (m + make_interval(months => months))::timestamp AT TIME ZONE 'America/Lima';
    INSERT INTO ai_credit_lots (tenant_id, source, period_month, credits, remaining, expires_at) VALUES (tn, 'PLAN', m, n, n, late) ON CONFLICT DO NOTHING;
  END IF;
  GET DIAGNOSTICS made = ROW_COUNT;
  RETURN CASE WHEN made > 0 THEN n ELSE 0 END;
END $$;

-- Qué límites tiene concedidos y hasta cuándo, sin el motivo que escribió el equipo: también lo lee un docente en su cuenta
CREATE FUNCTION app.limit_extras() RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_object_agg(key, until), '{}'::jsonb) FROM tenant_limit_overrides
   WHERE tenant_id = app.tenant_id() AND app.is_staff() AND (until IS NULL OR until >= app.plan_today(tenant_id)) $$;
ALTER FUNCTION app.limit_extras() OWNER TO nexo_platform;
REVOKE ALL ON FUNCTION app.limit_extras() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.limit_extras() TO nexo_app;

REVOKE CREATE ON SCHEMA app FROM nexo_platform;

-- De quién es la foto y con qué permiso se usa
ALTER TABLE platform_images
    ADD COLUMN author VARCHAR(120) NOT NULL DEFAULT '',
    ADD COLUMN source_url VARCHAR(300) NOT NULL DEFAULT '' CHECK (source_url = '' OR source_url LIKE 'https://%'),
    ADD COLUMN license VARCHAR(8) NOT NULL DEFAULT '' CHECK (license IN ('','OWN','BOUGHT','AI','PD','CC0','CCBY','CCBYSA'));
