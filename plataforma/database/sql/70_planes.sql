-- Planes, límites, suscripción y pagos de cada institución. Corre como nexo_owner, dentro de una migración de Laravel.
-- Un límite se cambia en la administración, sin programar. Lo que alguien ya contrató no cambia sin aviso.
-- Una institución sin suscripción es anterior a los planes: no se le corta nada.

CREATE TABLE plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(20) UNIQUE NOT NULL CHECK (code ~ '^[A-Z][A-Z0-9_]+$'),
    name VARCHAR(60) NOT NULL CHECK (btrim(name) <> ''),
    audience VARCHAR(11) NOT NULL CHECK (audience IN ('INSTITUTION','TEACHER')),
    price_month NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (price_month >= 0),
    price_year NUMERIC(9,2) NULL CHECK (price_year >= 0),
    trial_days SMALLINT NULL CHECK (trial_days BETWEEN 1 AND 365),   -- NULL: no es una prueba
    is_public BOOLEAN NOT NULL DEFAULT FALSE,                        -- sale en la página de precios
    is_active BOOLEAN NOT NULL DEFAULT TRUE,                         -- se puede elegir para un cliente
    position SMALLINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Lo que se puede limitar. NULL es «sin límite»; 0 es «no lo tiene».
CREATE TABLE plan_limits (
    plan_id UUID NOT NULL REFERENCES plans (id) ON DELETE CASCADE,
    key VARCHAR(20) NOT NULL CHECK (key IN ('STUDENTS','TEACHERS','COURSES','QUESTIONS','STORAGE_MB','AI_CREDITS','EXAM_AT_ONCE',
        'CERTIFICATES','SALES','OWN_BRAND','OWN_DOMAIN','MOCKS','FAMILIES','SCORM','MATH','MOODLE','EXPORT')),
    value INTEGER NULL CHECK (value >= 0),
    PRIMARY KEY (plan_id, key)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON plans, plan_limits TO nexo_platform;

CREATE TABLE tenant_subscriptions (
    tenant_id UUID PRIMARY KEY REFERENCES tenants (id) ON DELETE CASCADE,
    plan_id UUID NOT NULL REFERENCES plans (id),
    plan_name VARCHAR(60) NOT NULL,                                   -- como se llamaba al contratar: la institución no lee `plans`
    is_trial BOOLEAN NOT NULL,
    price NUMERIC(9,2) NOT NULL DEFAULT 0 CHECK (price >= 0),         -- el que aceptó, aunque el plan cambie después
    period VARCHAR(5) NOT NULL DEFAULT 'MONTH' CHECK (period IN ('MONTH','CYCLE','YEAR')),
    started_on DATE NOT NULL,
    ends_on DATE NULL,                                                -- el último día pagado; NULL: no vence
    limits_json JSONB NOT NULL CHECK (jsonb_typeof(limits_json) = 'object'),   -- foto de los límites al contratar
    next_limits_json JSONB NULL CHECK (jsonb_typeof(next_limits_json) = 'object'),
    next_limits_on DATE NULL,
    next_limits_note VARCHAR(600) NULL,
    CHECK (is_trial = FALSE OR ends_on IS NOT NULL),
    CHECK ((next_limits_json IS NULL) = (next_limits_on IS NULL) AND (next_limits_json IS NULL) = (next_limits_note IS NULL))
);
CALL app._base('tenant_subscriptions');
CREATE POLICY s_sel ON tenant_subscriptions FOR SELECT USING (tenant_id = app.tenant_id() AND (app.role() = 'COORDINATOR' OR app.is_system()));
REVOKE INSERT, UPDATE, DELETE ON tenant_subscriptions FROM nexo_app;

-- Un regalo o una excepción: «200 alumnos hasta marzo». Manda sobre el plan mientras dura.
CREATE TABLE tenant_limit_overrides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    key VARCHAR(20) NOT NULL,
    value INTEGER NULL CHECK (value >= 0),
    until DATE NULL,
    reason VARCHAR(200) NOT NULL CHECK (btrim(reason) <> ''),
    created_by UUID NOT NULL REFERENCES platform_admins (id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, key)
);
CALL app._base('tenant_limit_overrides');
CREATE POLICY o_sel ON tenant_limit_overrides FOR SELECT USING (tenant_id = app.tenant_id() AND (app.role() = 'COORDINATOR' OR app.is_system()));
REVOKE INSERT, UPDATE, DELETE ON tenant_limit_overrides FROM nexo_app;

-- Lo que cada institución le pagó a NexoSkill. Nada se borra: un error se anula.
CREATE TABLE tenant_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    plan_name VARCHAR(60) NOT NULL,
    kind VARCHAR(7) NOT NULL CHECK (kind IN ('RENEW','UPGRADE')),
    amount NUMERIC(9,2) NOT NULL CHECK (amount > 0),
    method VARCHAR(8) NOT NULL CHECK (method IN ('YAPE','TRANSFER','DEPOSIT')),
    reference VARCHAR(60) NOT NULL CHECK (btrim(reference) <> ''),
    paid_on DATE NOT NULL,
    covers_from DATE NOT NULL,
    covers_to DATE NOT NULL,
    before_json JSONB NOT NULL,                                      -- la suscripción antes del pago, para poder anularlo
    created_by UUID NOT NULL REFERENCES platform_admins (id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    voided_at TIMESTAMPTZ NULL,
    void_reason VARCHAR(200) NULL,
    CHECK (covers_to >= covers_from),
    CHECK ((voided_at IS NULL) = (void_reason IS NULL))
);
CALL app._base('tenant_payments');
CREATE POLICY p_sel ON tenant_payments FOR SELECT USING (tenant_id = app.tenant_id() AND (app.role() = 'COORDINATOR' OR app.is_system()));
REVOKE INSERT, UPDATE, DELETE ON tenant_payments FROM nexo_app;
CREATE INDEX ON tenant_payments (tenant_id, created_at DESC);
-- La misma operación no se registra dos veces
CREATE UNIQUE INDEX one_payment_per_reference ON tenant_payments (method, lower(btrim(reference))) WHERE voided_at IS NULL;

INSERT INTO platform_role_permissions (role_id, permission) SELECT id, 'billing' FROM platform_roles WHERE name = 'Cobros';

-- ----- LÍMITES -----
CREATE FUNCTION app.plan_today(p_tenant UUID) RETURNS DATE LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT (now() AT TIME ZONE coalesce((SELECT timezone FROM tenant_settings WHERE tenant_id = p_tenant), 'America/Lima'))::date $$;

-- La ÚNICA fuente de un límite. Orden: excepción vigente, límites anunciados que ya rigen, foto del contrato.
-- NULL es sin límite. Lo que el contrato no nombra vale 0: una función nueva no se regala por olvido.
CREATE FUNCTION app.plan_cap(p_tenant UUID, p_key TEXT) RETURNS INTEGER LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE s tenant_subscriptions; o tenant_limit_overrides; j JSONB; today DATE := app.plan_today(p_tenant);
BEGIN
  SELECT * INTO s FROM tenant_subscriptions WHERE tenant_id = p_tenant;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO o FROM tenant_limit_overrides WHERE tenant_id = p_tenant AND key = p_key AND (until IS NULL OR until >= today);
  IF FOUND THEN RETURN o.value; END IF;
  j := CASE WHEN s.next_limits_on <= today THEN s.next_limits_json ELSE s.limits_json END;
  IF NOT j ? p_key THEN RETURN 0; END IF;
  RETURN (j ->> p_key)::integer;
END $$;

-- Cuánto se usa. NULL: no se cuenta, se tiene o no se tiene.
CREATE FUNCTION app.plan_used(p_tenant UUID, p_key TEXT) RETURNS BIGINT LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  RETURN CASE p_key
    WHEN 'STUDENTS' THEN (SELECT count(DISTINCT u.id) FROM users u JOIN user_roles x ON x.tenant_id = u.tenant_id AND x.user_id = u.id JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id
                           WHERE u.tenant_id = p_tenant AND r.base_role = 'STUDENT' AND u.status IN ('ACTIVE','INVITED'))
    WHEN 'TEACHERS' THEN (SELECT count(DISTINCT u.id) FROM users u JOIN user_roles x ON x.tenant_id = u.tenant_id AND x.user_id = u.id JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id
                           WHERE u.tenant_id = p_tenant AND r.base_role = 'TEACHER' AND u.status IN ('ACTIVE','INVITED'))
    WHEN 'COURSES' THEN (SELECT count(*) FROM courses WHERE tenant_id = p_tenant AND status <> 'ARCHIVED')
    WHEN 'QUESTIONS' THEN (SELECT count(*) FROM questions WHERE tenant_id = p_tenant AND status <> 'ARCHIVED')
    WHEN 'STORAGE_MB' THEN (SELECT ceil(coalesce(sum(size_bytes), 0) / 1048576.0)::bigint FROM files WHERE tenant_id = p_tenant)
  END;
END $$;

CREATE FUNCTION app.limit_of(p_key TEXT) RETURNS INTEGER LANGUAGE sql STABLE AS $$ SELECT app.plan_cap(app.tenant_id(), p_key) $$;

-- ¿Caben p_add más? Con el candado, dos altas a la vez no pasan las dos por el último lugar.
CREATE FUNCTION app.fits(p_key TEXT, p_add INTEGER DEFAULT 1) RETURNS BOOLEAN LANGUAGE plpgsql VOLATILE AS $$
DECLARE cap INTEGER := app.limit_of(p_key);
BEGIN
  IF cap IS NULL THEN RETURN TRUE; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(app.tenant_id()::text || p_key, 0));
  RETURN app.plan_used(app.tenant_id(), p_key) + p_add <= cap;
END $$;

-- La red: después de agregar, lo que se pasa se deshace. Así ningún camino, tampoco uno nuevo, se salta el límite.
CREATE FUNCTION app.plan_keep(p_tenant UUID, p_key TEXT) RETURNS VOID LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE cap INTEGER := app.plan_cap(p_tenant, p_key); used BIGINT;
BEGIN
  IF cap IS NULL THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text || p_key, 0));
  used := app.plan_used(p_tenant, p_key);
  IF used > cap THEN
    RAISE EXCEPTION 'PLAN_LIMIT' USING ERRCODE = 'NX402', DETAIL = json_build_object('key', p_key, 'used', used, 'limit', cap)::text;
  END IF;
END $$;

CREATE FUNCTION app.plan_keep_rows() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE t UUID;
BEGIN
  FOR t IN SELECT DISTINCT tenant_id FROM added LOOP PERFORM app.plan_keep(t, TG_ARGV[0]); END LOOP;
  RETURN NULL;
END $$;
CREATE FUNCTION app.plan_keep_people() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p RECORD;
BEGIN
  FOR p IN SELECT DISTINCT a.tenant_id, r.base_role FROM added a JOIN roles r ON r.tenant_id = a.tenant_id AND r.id = a.role_id WHERE r.base_role IN ('STUDENT','TEACHER') LOOP
    PERFORM app.plan_keep(p.tenant_id, p.base_role || 'S');
  END LOOP;
  RETURN NULL;
END $$;
CREATE FUNCTION app.plan_keep_back() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE k TEXT;
BEGIN
  IF TG_TABLE_NAME <> 'users' THEN PERFORM app.plan_keep(NEW.tenant_id, TG_ARGV[0]); RETURN NULL; END IF;
  FOR k IN SELECT DISTINCT r.base_role FROM user_roles x JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id WHERE x.tenant_id = NEW.tenant_id AND x.user_id = NEW.id AND r.base_role IN ('STUDENT','TEACHER') LOOP
    PERFORM app.plan_keep(NEW.tenant_id, k || 'S');
  END LOOP;
  RETURN NULL;
END $$;
-- El espacio solo frena al personal: a nadie se le rechaza una entrega ni una respuesta porque su institución llenó su plan
CREATE FUNCTION app.plan_keep_files() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE t UUID;
BEGIN
  FOR t IN SELECT DISTINCT a.tenant_id FROM added a JOIN user_roles x ON x.tenant_id = a.tenant_id AND x.user_id = a.uploaded_by JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id WHERE r.base_role IN ('TEACHER','COORDINATOR') LOOP
    PERFORM app.plan_keep(t, 'STORAGE_MB');
  END LOOP;
  RETURN NULL;
END $$;
CREATE TRIGGER plan_keep AFTER INSERT ON user_roles REFERENCING NEW TABLE AS added FOR EACH STATEMENT EXECUTE FUNCTION app.plan_keep_people();
CREATE TRIGGER plan_keep AFTER INSERT ON courses REFERENCING NEW TABLE AS added FOR EACH STATEMENT EXECUTE FUNCTION app.plan_keep_rows('COURSES');
CREATE TRIGGER plan_keep AFTER INSERT ON questions REFERENCING NEW TABLE AS added FOR EACH STATEMENT EXECUTE FUNCTION app.plan_keep_rows('QUESTIONS');
CREATE TRIGGER plan_keep AFTER INSERT ON files REFERENCING NEW TABLE AS added FOR EACH STATEMENT EXECUTE FUNCTION app.plan_keep_files();
CREATE TRIGGER plan_keep_back AFTER UPDATE OF status ON users FOR EACH ROW WHEN (OLD.status = 'SUSPENDED' AND NEW.status IN ('ACTIVE','INVITED')) EXECUTE FUNCTION app.plan_keep_back();
CREATE TRIGGER plan_keep_back AFTER UPDATE OF status ON courses FOR EACH ROW WHEN (OLD.status = 'ARCHIVED' AND NEW.status <> 'ARCHIVED') EXECUTE FUNCTION app.plan_keep_back('COURSES');
CREATE TRIGGER plan_keep_back AFTER UPDATE OF status ON questions FOR EACH ROW WHEN (OLD.status = 'ARCHIVED' AND NEW.status <> 'ARCHIVED') EXECUTE FUNCTION app.plan_keep_back('QUESTIONS');

-- ----- ESTADO: sale de las fechas; ningún proceso tiene que correr para que cambie -----
-- Prueba o Activa → Atrasada 15 días → Solo lectura 30 días → Cerrada. Una prueba no se atrasa: pasa a solo lectura.
CREATE FUNCTION app.plan_state(p_tenant UUID) RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE
    WHEN s.ends_on IS NULL OR t.today <= s.ends_on THEN CASE WHEN s.is_trial THEN 'TRIAL' ELSE 'ACTIVE' END
    WHEN NOT s.is_trial AND t.today <= s.ends_on + 15 THEN 'LATE'
    WHEN t.today <= s.ends_on + CASE WHEN s.is_trial THEN 30 ELSE 45 END THEN 'READ_ONLY'
    ELSE 'ENDED' END
  FROM tenant_subscriptions s, LATERAL (SELECT app.plan_today(p_tenant) AS today) t WHERE s.tenant_id = p_tenant $$;

DROP FUNCTION app.resolve_institution(text);
CREATE FUNCTION app.resolve_institution(p_slug text)
RETURNS TABLE (tenant_id uuid, status varchar, plan_state text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT t.id, t.status, app.plan_state(t.id) FROM tenants t WHERE t.slug = lower(p_slug) $$;

-- Pasan a nexo_platform: es quien puede leer entre instituciones.
GRANT CREATE ON SCHEMA app TO nexo_platform;
DO $$ DECLARE f regprocedure; BEGIN
  FOREACH f IN ARRAY ARRAY['app.resolve_institution(text)','app.plan_today(uuid)','app.plan_cap(uuid,text)','app.plan_used(uuid,text)','app.plan_keep(uuid,text)','app.plan_state(uuid)',
      'app.plan_keep_rows()','app.plan_keep_people()','app.plan_keep_back()','app.plan_keep_files()']::regprocedure[] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO nexo_app', f);
    EXECUTE format('ALTER FUNCTION %s OWNER TO nexo_platform', f);
  END LOOP;
END $$;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;

-- ----- VALORES DE PARTIDA: los precios son de referencia; ninguno se publica hasta que la dirección lo decida -----
INSERT INTO plans (code, name, audience, price_month, trial_days, position) VALUES
 ('DOCENTE','Cuenta del docente','TEACHER',0,NULL,1), ('PRUEBA','Prueba de 30 días','INSTITUTION',0,30,2),
 ('INICIAL','Inicial','INSTITUTION',290,NULL,3), ('PROFESIONAL','Profesional','INSTITUTION',590,NULL,4),
 ('BUSINESS','Business','INSTITUTION',1190,NULL,5), ('ENTERPRISE','Enterprise','INSTITUTION',2400,NULL,6);
INSERT INTO plan_limits (plan_id, key, value)
SELECT p.id, k.key, k.value FROM plans p JOIN (VALUES
 -- alumnos, docentes, cursos, preguntas, MB, créditos, examen a la vez
 ('DOCENTE', ARRAY[100,1,5,2000,1024,50,50, 0,0,0,0,1,0,1,1,0,1]),
 ('PRUEBA', ARRAY[50,10,NULL,NULL,2048,20,25, 1,1,1,0,1,1,1,1,1,1]),
 ('INICIAL', ARRAY[150,NULL,NULL,NULL,10240,20,50, 1,1,1,0,0,0,1,1,0,1]),
 ('PROFESIONAL', ARRAY[400,NULL,NULL,NULL,30720,50,100, 1,1,1,0,1,1,1,1,0,1]),
 ('BUSINESS', ARRAY[1000,NULL,NULL,NULL,102400,200,200, 1,1,1,1,1,1,1,1,1,1]),
 ('ENTERPRISE', ARRAY[NULL,NULL,NULL,NULL,512000,1000,500, 1,1,1,1,1,1,1,1,1,1])
) v(code, amounts) ON v.code = p.code
CROSS JOIN LATERAL unnest(ARRAY['STUDENTS','TEACHERS','COURSES','QUESTIONS','STORAGE_MB','AI_CREDITS','EXAM_AT_ONCE',
  'CERTIFICATES','SALES','OWN_BRAND','OWN_DOMAIN','MOCKS','FAMILIES','SCORM','MATH','MOODLE','EXPORT'], v.amounts) AS k(key, value);

-- Los planes que se ofrecen, para la página pública y para quien quiere cambiar. Solo los publicados.
CREATE FUNCTION app.offered_plans(p_audience TEXT) RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price_month', p.price_month, 'price_year', p.price_year, 'trial_days', p.trial_days,
      'limits', (SELECT jsonb_object_agg(l.key, l.value) FROM plan_limits l WHERE l.plan_id = p.id)) ORDER BY p.position, p.name), '[]'::jsonb)
  FROM plans p WHERE p.is_public AND p.is_active AND p.audience = p_audience $$;
GRANT CREATE ON SCHEMA app TO nexo_platform;
REVOKE ALL ON FUNCTION app.offered_plans(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.offered_plans(TEXT) TO nexo_app;
ALTER FUNCTION app.offered_plans(TEXT) OWNER TO nexo_platform;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
