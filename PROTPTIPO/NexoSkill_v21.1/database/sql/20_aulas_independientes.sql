-- ============================================================================
-- 20 · TRES LUGARES Y AULAS INDEPENDIENTES (docs/24)
-- nexoskill.com: venta, administración del SaaS y cuenta del cliente. Cada cliente: un aula con su dirección.
-- Además: cobro mensual de la institución a sus alumnos, cursos del jardín y material con IA.
-- ============================================================================
SET ROLE nexo_owner;

-- ---------------------------------------------------------------------------
-- DIRECCIÓN DEL AULA: un subdominio de nexoskill.com y, si quiere, un dominio propio
-- ---------------------------------------------------------------------------
CREATE TABLE reserved_subdomains (name VARCHAR(40) PRIMARY KEY CHECK (name = lower(name)));
INSERT INTO reserved_subdomains VALUES ('www'),('app'),('api'),('admin'),('demo'),('blog'),('mail'),('soporte'),('pagos'),('status'),('aulas'),('nexoskill'),('cuenta'),('cdn'),('static');
GRANT SELECT ON reserved_subdomains TO nexo_app, nexo_platform;

ALTER TABLE tenant_domains
    ADD COLUMN kind VARCHAR(9) NOT NULL DEFAULT 'SUBDOMAIN' CHECK (kind IN ('SUBDOMAIN','CUSTOM')),
    ADD COLUMN ownership_token VARCHAR(64) NULL,          -- va en un registro TXT: prueba que el dominio es suyo
    ADD COLUMN last_checked_at TIMESTAMPTZ NULL,
    ADD COLUMN last_error VARCHAR(200) NULL,
    ADD COLUMN redirect_until TIMESTAMPTZ NULL,           -- dirección anterior: redirige a la nueva hasta esta fecha
    ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ADD CHECK (kind = 'SUBDOMAIN' OR ownership_token IS NOT NULL),
    ADD CHECK (domain::text = lower(domain::text) AND domain::text ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$');
CREATE UNIQUE INDEX one_current_domain_per_kind ON tenant_domains (tenant_id, kind) WHERE redirect_until IS NULL;
CREATE UNIQUE INDEX one_primary_domain ON tenant_domains (tenant_id) WHERE is_primary;

-- Antes, cualquier docente podía agregar un dominio y darlo por comprobado. Ahora lo pide la coordinación y lo comprueba un job.
DROP POLICY t_ins ON tenant_domains; DROP POLICY t_upd ON tenant_domains; DROP POLICY t_del ON tenant_domains;
CREATE POLICY d_ins ON tenant_domains FOR INSERT WITH CHECK (tenant_id = app.tenant_id()
    AND (app.is_system() OR app.role() = 'COORDINATOR' AND kind = 'CUSTOM' AND verified_at IS NULL AND NOT is_primary));
CREATE POLICY d_upd ON tenant_domains FOR UPDATE USING (tenant_id = app.tenant_id() AND app.is_system()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());
CREATE POLICY d_del ON tenant_domains FOR DELETE USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR' AND kind = 'CUSTOM'));

CREATE FUNCTION app.check_domain() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE base constant text := 'nexoskill.com'; d text := NEW.domain::text; s text;
BEGIN
  IF NEW.kind = 'SUBDOMAIN' THEN
    s := split_part(d, '.', 1);
    IF d <> s || '.' || base OR length(s) < 3 THEN RAISE EXCEPTION 'Subdominio no válido' USING ERRCODE = 'check_violation'; END IF;
    IF EXISTS (SELECT 1 FROM reserved_subdomains WHERE name = s) THEN RAISE EXCEPTION 'Ese subdominio está reservado' USING ERRCODE = 'check_violation'; END IF;
  ELSIF d = base OR d LIKE '%.' || base THEN
    RAISE EXCEPTION 'Un dominio propio no puede ser de %', base USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER check_domain BEFORE INSERT OR UPDATE OF domain, kind ON tenant_domains FOR EACH ROW EXECUTE FUNCTION app.check_domain();

-- ---------------------------------------------------------------------------
-- CUENTAS DE CLIENTE: quien contrata. Viven fuera de las aulas; una persona puede tener varias instituciones.
-- ---------------------------------------------------------------------------
CREATE TABLE client_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email CITEXT NOT NULL UNIQUE,
    full_name VARCHAR(150) NOT NULL CHECK (btrim(full_name) <> ''),
    password_hash VARCHAR(255) NULL,                      -- vacío hasta que abre el enlace de acceso
    two_factor_secret TEXT NULL,                          -- cifrado
    status VARCHAR(8) NOT NULL DEFAULT 'INVITED' CHECK (status IN ('INVITED','ACTIVE','BLOCKED')),
    last_login_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (status <> 'ACTIVE' OR password_hash IS NOT NULL)
);
ALTER TABLE client_accounts ENABLE ROW LEVEL SECURITY; ALTER TABLE client_accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY platform_all ON client_accounts TO nexo_platform USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON client_accounts TO nexo_platform;            -- nexo_app, la conexión de las aulas, no la lee

CREATE TABLE client_memberships (
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    account_id UUID NOT NULL REFERENCES client_accounts (id),
    role VARCHAR(7) NOT NULL DEFAULT 'OWNER' CHECK (role IN ('OWNER','BILLING')),
    user_id UUID NULL,                                    -- su usuario coordinador dentro del aula
    PRIMARY KEY (tenant_id, account_id),
    CHECK (role <> 'OWNER' OR user_id IS NOT NULL),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id)
);
CREATE UNIQUE INDEX one_owner ON client_memberships (tenant_id) WHERE role = 'OWNER';
CALL app.rls_system('client_memberships');
REVOKE ALL ON client_memberships FROM nexo_app;

-- Pase de un solo uso para entrar de nexoskill.com al aula: el dueño, o soporte con motivo
CREATE TABLE classroom_passes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    kind VARCHAR(7) NOT NULL CHECK (kind IN ('OWNER','SUPPORT')),
    account_id UUID NULL REFERENCES client_accounts (id),
    admin_id UUID NULL REFERENCES platform_admins (id),
    reason VARCHAR(200) NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,                      -- para usar el enlace
    used_at TIMESTAMPTZ NULL,
    session_ends_at TIMESTAMPTZ NULL,                     -- para salir: soporte, 30 minutos
    CHECK (expires_at <= created_at + interval '2 minutes'),
    CHECK ((kind = 'OWNER') = (account_id IS NOT NULL) AND (kind = 'SUPPORT') = (admin_id IS NOT NULL)),
    CHECK (kind <> 'SUPPORT' OR btrim(coalesce(reason, '')) <> '' AND session_ends_at IS NOT NULL AND session_ends_at <= created_at + interval '30 minutes')
);
CREATE INDEX ON classroom_passes (tenant_id, created_at);
CALL app._base('classroom_passes');
REVOKE ALL ON classroom_passes FROM nexo_app;
GRANT SELECT (id, tenant_id, kind, reason, created_at, used_at, session_ends_at) ON classroom_passes TO nexo_app;
CREATE POLICY p_sel ON classroom_passes FOR SELECT USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));  -- el cliente ve quién entró

-- El aula canjea el pase. Una sola vez, solo en su dominio y solo si no venció.
CREATE FUNCTION app.redeem_pass(p_tenant uuid, p_token_hash text)
RETURNS TABLE (kind varchar, user_id uuid, session_ends_at timestamptz) LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH u AS (UPDATE classroom_passes p SET used_at = now()
              WHERE p.tenant_id = p_tenant AND p.token_hash = p_token_hash AND p.used_at IS NULL AND p.expires_at > now()
                AND EXISTS (SELECT 1 FROM tenants t WHERE t.id = p_tenant AND (t.status = 'ACTIVE' OR p.kind = 'SUPPORT'))
             RETURNING p.kind, p.tenant_id, p.account_id, p.session_ends_at)
  SELECT u.kind, m.user_id, u.session_ends_at FROM u LEFT JOIN client_memberships m ON m.tenant_id = u.tenant_id AND m.account_id = u.account_id $$;
REVOKE ALL ON FUNCTION app.redeem_pass(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.redeem_pass(uuid, text) TO nexo_app;

-- ---------------------------------------------------------------------------
-- MENSUALIDADES: las cobra la institución a sus alumnos. NexoSkill no recibe ese dinero.
-- ---------------------------------------------------------------------------
CREATE TABLE fee_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    name VARCHAR(40) NOT NULL CHECK (btrim(name) <> ''),
    group_id UUID NULL,                                   -- vacío = toda la institución
    amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
    due_day SMALLINT NOT NULL DEFAULT 5 CHECK (due_day BETWEEN 1 AND 28),
    grace_days SMALLINT NOT NULL DEFAULT 5 CHECK (grace_days BETWEEN 0 AND 20),
    pause_access BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, name),
    FOREIGN KEY (tenant_id, group_id) REFERENCES groups (tenant_id, id)
);
CREATE TABLE fee_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    fee_plan_id UUID NOT NULL,
    student_user_id UUID NOT NULL,
    payer_user_id UUID NOT NULL,                          -- el propio alumno, o su apoderado
    amount_override NUMERIC(10,2) NULL CHECK (amount_override >= 0),      -- beca o descuento
    starts_on DATE NOT NULL DEFAULT current_date,
    ends_on DATE NULL,
    extended_until DATE NULL,                             -- prórroga
    autopay BOOLEAN NOT NULL DEFAULT FALSE,
    provider_subscription_id VARCHAR(120) NULL UNIQUE,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, fee_plan_id, student_user_id),
    CHECK (ends_on IS NULL OR ends_on >= starts_on),
    CHECK (NOT autopay OR provider_subscription_id IS NOT NULL),
    FOREIGN KEY (tenant_id, fee_plan_id) REFERENCES fee_plans (tenant_id, id),
    FOREIGN KEY (tenant_id, student_user_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, payer_user_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON fee_subscriptions (tenant_id, student_user_id);
CREATE INDEX ON fee_subscriptions (tenant_id, payer_user_id);
CREATE TABLE fee_charges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    subscription_id UUID NOT NULL,
    period DATE NOT NULL CHECK (extract(day FROM period) = 1),
    amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0),    -- copia: cambiar el monto no toca lo ya emitido
    due_date DATE NOT NULL,
    status VARCHAR(7) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','VOID')),
    method VARCHAR(8) NULL CHECK (method IN ('CARD','YAPE','PLIN','TRANSFER','CASH')),
    provider_charge_id VARCHAR(120) NULL UNIQUE,
    paid_at TIMESTAMPTZ NULL,
    recorded_by UUID NULL,                                -- quién lo registró a mano
    void_reason VARCHAR(200) NULL,
    UNIQUE (tenant_id, subscription_id, period),          -- repetir el job no cobra dos veces
    CHECK ((status = 'PAID') = (paid_at IS NOT NULL AND method IS NOT NULL)),
    CHECK (status <> 'PAID' OR provider_charge_id IS NOT NULL OR recorded_by IS NOT NULL),
    CHECK (status <> 'VOID' OR btrim(coalesce(void_reason, '')) <> ''),
    FOREIGN KEY (tenant_id, subscription_id) REFERENCES fee_subscriptions (tenant_id, id),
    FOREIGN KEY (tenant_id, recorded_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON fee_charges (tenant_id, status, due_date);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['fee_plans','fee_subscriptions','fee_charges'] LOOP
    EXECUTE format('CALL app._base(%L)', t);
    EXECUTE format('CREATE POLICY f_all ON %I USING (tenant_id = app.tenant_id() AND app.role() IN (''COORDINATOR'',''SYSTEM'')) WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN (''COORDINATOR'',''SYSTEM''))', t);
  END LOOP; END $$;
-- Solo quien paga ve el cobro. Un docente no ve quién debe; un niño no ve montos.
CREATE POLICY f_payer ON fee_subscriptions FOR SELECT USING (tenant_id = app.tenant_id() AND payer_user_id = app.user_id());
CREATE POLICY f_payer ON fee_charges FOR SELECT USING (tenant_id = app.tenant_id()
    AND EXISTS (SELECT 1 FROM fee_subscriptions s WHERE s.tenant_id = fee_charges.tenant_id AND s.id = subscription_id AND s.payer_user_id = app.user_id()));
CREATE POLICY f_payer ON fee_plans FOR SELECT USING (tenant_id = app.tenant_id()
    AND EXISTS (SELECT 1 FROM fee_subscriptions s WHERE s.tenant_id = fee_plans.tenant_id AND s.fee_plan_id = fee_plans.id AND s.payer_user_id = app.user_id()));

-- En un jardín o un colegio, el acceso no se corta por deuda
CREATE FUNCTION app.no_pause_for_minors() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.pause_access AND EXISTS (SELECT 1 FROM tenant_profiles p WHERE p.tenant_id = NEW.tenant_id AND p.template IN ('KINDER','SCHOOL')) THEN
    RAISE EXCEPTION 'En jardines y colegios el acceso no se pausa por deuda' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER no_pause_for_minors BEFORE INSERT OR UPDATE ON fee_plans FOR EACH ROW EXECUTE FUNCTION app.no_pause_for_minors();

-- ¿Su acceso está en pausa? Una sola respuesta para toda la aplicación. No dice el monto ni el motivo.
CREATE FUNCTION app.access_paused(u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT 1 FROM fee_charges c
    JOIN fee_subscriptions s ON s.tenant_id = c.tenant_id AND s.id = c.subscription_id
    JOIN fee_plans p ON p.tenant_id = s.tenant_id AND p.id = s.fee_plan_id
    JOIN tenant_profiles tp ON tp.tenant_id = c.tenant_id
   WHERE c.tenant_id = app.tenant_id() AND s.student_user_id = u AND (u = app.user_id() OR app.is_staff())
     AND c.status = 'PENDING' AND p.is_active AND p.pause_access AND coalesce(tp.template, '') NOT IN ('KINDER','SCHOOL')
     AND c.due_date + p.grace_days < (now() AT TIME ZONE tp.timezone)::date
     AND coalesce(s.extended_until, '-infinity'::date) < (now() AT TIME ZONE tp.timezone)::date) $$;
REVOKE ALL ON FUNCTION app.access_paused(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.access_paused(uuid) TO nexo_app;

-- ---------------------------------------------------------------------------
-- JARDÍN: los mismos cursos que las demás aulas, con dibujo y juegos
-- ---------------------------------------------------------------------------
ALTER TABLE courses ADD COLUMN picture_code VARCHAR(24) NULL;                -- dibujo que ve el niño
CREATE TABLE classroom_courses (                                             -- inscribe a los niños del aula, como course_groups
    tenant_id UUID NOT NULL,
    classroom_id UUID NOT NULL,
    course_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, classroom_id, course_id),
    FOREIGN KEY (tenant_id, classroom_id) REFERENCES classrooms (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON classroom_courses (tenant_id, course_id);
CALL app._base('classroom_courses');
CREATE POLICY c_sel ON classroom_courses FOR SELECT USING (tenant_id = app.tenant_id() AND app.sees_classroom(classroom_id));
CREATE POLICY c_all ON classroom_courses USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

ALTER TABLE course_activities DROP CONSTRAINT course_activities_type_check, ADD CONSTRAINT course_activities_type_check
    CHECK (type IN ('QUIZ','TASK','SURVEY','SCORM','FORUM','INTERACTIVE','PRACTICE','LIVE','VIDEO','CERTIFICATE','KID_GAME'));
CREATE TABLE course_kid_games (
    tenant_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    activity_code VARCHAR(40) NOT NULL,                   -- la misma clave de kid_progress y kid_assignments
    PRIMARY KEY (tenant_id, activity_id),
    FOREIGN KEY (tenant_id, activity_id) REFERENCES course_activities (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_tenant('course_kid_games');

-- ---------------------------------------------------------------------------
-- MATERIAL CON IA: lecciones, cuentos, fichas, guías, casos y sesiones. Un borrador no se publica sin una persona.
-- ---------------------------------------------------------------------------
CREATE TABLE ai_material_drafts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    course_id UUID NOT NULL,
    section_id UUID NULL,
    kind VARCHAR(8) NOT NULL CHECK (kind IN ('LESSON','STORY','SHEET','GUIDE','CASE','SESSION')),
    topic VARCHAR(140) NOT NULL CHECK (btrim(topic) <> ''),
    audience VARCHAR(60) NOT NULL,
    length VARCHAR(6) NOT NULL CHECK (length IN ('SHORT','MEDIUM','LONG')),
    used_source BOOLEAN NOT NULL DEFAULT FALSE,           -- si el docente pegó su material; el texto no se guarda
    title VARCHAR(90) NULL,
    body_md TEXT NULL CHECK (length(body_md) <= 20000),   -- Markdown limitado, nunca HTML
    model VARCHAR(80) NULL,
    status VARCHAR(9) NOT NULL DEFAULT 'WRITING' CHECK (status IN ('WRITING','DRAFT','REVIEWED','DISCARDED','FAILED')),
    created_by UUID NOT NULL,
    reviewed_by UUID NULL,
    reviewed_at TIMESTAMPTZ NULL,
    resource_id UUID NULL,                                -- la página que se creó en el curso
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK (status NOT IN ('DRAFT','REVIEWED') OR title IS NOT NULL AND body_md IS NOT NULL),
    CHECK ((status = 'REVIEWED') = (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)),
    CHECK (resource_id IS NULL OR status = 'REVIEWED'),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, reviewed_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON ai_material_drafts (tenant_id, course_id, status);
CALL app.rls_staff('ai_material_drafts');

-- Las dos funciones que cruzan permisos son de nexo_platform, como en 13_resolucion.sql
RESET ROLE;
GRANT CREATE ON SCHEMA app TO nexo_platform;
ALTER FUNCTION app.redeem_pass(uuid, text) OWNER TO nexo_platform;
ALTER FUNCTION app.access_paused(uuid) OWNER TO nexo_platform;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
