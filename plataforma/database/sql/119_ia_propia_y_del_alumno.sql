-- La IA con la cuenta de la propia institución, y la ayuda con IA para el alumno, que empieza apagada.
-- Corre como nexo_owner, dentro de una migración de Laravel.

GRANT CREATE ON SCHEMA app TO nexo_platform;

-- La llave gasta el dinero de la institución: ni el administrador la lee, solo el servidor.
CREATE TABLE ai_own_keys (
    tenant_id UUID PRIMARY KEY REFERENCES tenants (id) ON DELETE CASCADE,
    secret_enc TEXT NOT NULL,                         -- cifrada con la llave de la aplicación, junto con de quién es
    secret_last VARCHAR(4) NOT NULL,                  -- para reconocerla sin mostrarla
    connected_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CALL app._base('ai_own_keys');
CREATE POLICY k_all ON ai_own_keys USING (tenant_id = app.tenant_id() AND app.is_system()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());

ALTER TABLE ai_jobs
    ADD COLUMN own_key BOOLEAN NOT NULL DEFAULT FALSE,                  -- lo paga la cuenta de la institución: no toca sus créditos
    DROP CONSTRAINT ai_jobs_purpose_check,
    ADD CONSTRAINT ai_jobs_purpose_check CHECK (purpose IN ('QUESTIONS','READ','OUTLINE','LESSON','TUTOR'));
ALTER TABLE ai_usage
    DROP CONSTRAINT ai_usage_task_check,
    ADD CONSTRAINT ai_usage_task_check CHECK (task IN ('WRITE','CHECK','READ','TUTOR'));
ALTER TABLE ai_credit_settings
    ADD COLUMN student_on BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN student_limit SMALLINT NOT NULL DEFAULT 20 CHECK (student_limit BETWEEN 1 AND 1000);   -- ayudas al mes por alumno; nunca sin límite

-- Lo que paga una institución con su cuenta no cuenta para lo que gasta la plataforma
CREATE OR REPLACE FUNCTION app.ai_spent_today(p_free BOOLEAN) RETURNS NUMERIC LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(sum(u.cost_usd), 0) FROM ai_usage u JOIN ai_jobs j ON j.tenant_id = u.tenant_id AND j.id = u.job_id
   WHERE u.created_at >= date_trunc('day', now() AT TIME ZONE 'America/Lima') AT TIME ZONE 'America/Lima' AND NOT j.own_key AND (NOT p_free OR j.is_free) $$;

-- Igual que antes, con dos diferencias: con cuenta propia no se tocan los lotes ni el tope del día, y un alumno puede pedir una ayuda
CREATE OR REPLACE FUNCTION app.ai_reserve(p_key UUID, p_purpose TEXT, p_items JSONB, p_description TEXT, p_course UUID DEFAULT NULL, OUT id UUID, OUT is_new BOOLEAN)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
DECLARE tn UUID := app.tenant_id(); u UUID := app.user_id(); tar JSONB; need INT; lim INT; used BIGINT; have INT; q INT; l RECORD; free BOOLEAN; c ai_credit_config; job UUID; own BOOLEAN; helps BOOLEAN; since TIMESTAMPTZ;
BEGIN
  IF tn IS NULL OR u IS NULL OR app.role() NOT IN ('TEACHER','COORDINATOR','STUDENT') OR (app.role() = 'STUDENT') <> (p_purpose = 'TUTOR') THEN
    RAISE EXCEPTION 'Solo el personal crea con IA' USING ERRCODE = 'insufficient_privilege'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ai_credits' || tn::text, 0));       -- dos pedidos a la vez no gastan el mismo saldo
  SELECT j.id INTO job FROM ai_jobs j WHERE j.tenant_id = tn AND j.user_id = u AND j.request_key = p_key;
  IF job IS NOT NULL THEN ai_reserve.id := job; ai_reserve.is_new := FALSE; RETURN; END IF;
  SELECT jsonb_object_agg(t.code, t.credits) INTO tar FROM ai_credit_tariffs t;
  need := app.ai_cost(p_items, tar);
  IF need <= 0 THEN RAISE EXCEPTION 'Pedido de IA vacío' USING ERRCODE = 'check_violation'; END IF;
  own := EXISTS (SELECT 1 FROM ai_own_keys k WHERE k.tenant_id = tn);
  SELECT coalesce(bool_or(s.is_trial OR s.price = 0), TRUE) INTO free FROM tenant_subscriptions s WHERE s.tenant_id = tn;
  free := free AND NOT own;
  IF NOT own THEN
    SELECT * INTO c FROM ai_credit_config;
    IF app.ai_spent_today(FALSE) >= c.daily_usd OR (free AND app.ai_spent_today(TRUE) >= c.daily_free_usd) THEN
      RAISE EXCEPTION 'AI_PAUSED' USING ERRCODE = 'NX503'; END IF;
    PERFORM app.ai_grant();
  END IF;
  since := date_trunc('month', now() AT TIME ZONE 'America/Lima') AT TIME ZONE 'America/Lima';
  IF p_purpose = 'TUTOR' THEN
    SELECT s.student_on, s.student_limit INTO helps, lim FROM ai_credit_settings s WHERE s.tenant_id = tn;
    IF NOT coalesce(helps, FALSE) OR EXISTS (SELECT 1 FROM tenant_settings t WHERE t.tenant_id = tn AND t.level IN ('KINDER','PRIMARY')) THEN
      RAISE EXCEPTION 'AI_STUDENTS_OFF' USING ERRCODE = 'NX503'; END IF;
    -- Una que falló no cuenta; una que se está escribiendo, sí
    SELECT count(*) INTO used FROM ai_jobs j WHERE j.tenant_id = tn AND j.user_id = u AND j.purpose = 'TUTOR' AND coalesce(j.charged, j.reserved) > 0 AND j.created_at >= since;
    IF used >= lim THEN RAISE EXCEPTION 'AI_STUDENT_LIMIT' USING ERRCODE = 'NX429', DETAIL = json_build_object('used', used, 'limit', lim)::text; END IF;
  ELSE
    SELECT s.teacher_limit INTO lim FROM ai_credit_settings s WHERE s.tenant_id = tn;
    IF app.role() = 'TEACHER' AND coalesce(lim, 0) > 0 THEN
      SELECT coalesce(sum(coalesce(j.charged, j.reserved)), 0) INTO used FROM ai_jobs j WHERE j.tenant_id = tn AND j.user_id = u AND j.created_at >= since;
      IF used + need > lim THEN RAISE EXCEPTION 'AI_TEACHER_LIMIT' USING ERRCODE = 'NX403', DETAIL = json_build_object('need', need, 'used', used, 'limit', lim)::text; END IF;
    END IF;
  END IF;
  IF NOT own THEN
    -- Sin app.ai_balance(): a un alumno no le dice nada
    SELECT coalesce(sum(o.remaining), 0)::int INTO have FROM ai_credit_lots o WHERE o.tenant_id = tn AND o.expires_at > now();
    IF have < need THEN RAISE EXCEPTION 'AI_CREDITS_REQUIRED' USING ERRCODE = 'NX412', DETAIL = json_build_object('need', need, 'have', have)::text; END IF;
  END IF;
  INSERT INTO ai_jobs (tenant_id, user_id, course_id, request_key, purpose, description, items_json, tariff_json, is_free, own_key, reserved)
    VALUES (tn, u, p_course, p_key, p_purpose, left(p_description, 140), p_items, tar, free, own, need) RETURNING ai_jobs.id INTO job;
  IF NOT own THEN
    FOR l IN SELECT o.id, o.remaining FROM ai_credit_lots o WHERE o.tenant_id = tn AND o.remaining > 0 AND o.expires_at > now() ORDER BY o.expires_at, o.created_at, o.id FOR UPDATE LOOP
      q := least(need, l.remaining);
      UPDATE ai_credit_lots o SET remaining = o.remaining - q WHERE o.id = l.id;
      INSERT INTO ai_credit_entries (tenant_id, lot_id, job_id, delta) VALUES (tn, l.id, job, -q);
      need := need - q;
      EXIT WHEN need = 0;
    END LOOP;
  END IF;
  ai_reserve.id := job; ai_reserve.is_new := TRUE;
END $$;

REVOKE CREATE ON SCHEMA app FROM nexo_platform;
