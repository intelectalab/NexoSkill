-- ============================================================================
-- 01 · TABLAS BASE DE NEXOSKILL
-- Instituciones, personas, archivos, cursos, matrículas, tareas, pedidos y prospectos.
-- NexoSkill se construye desde cero: ninguna tabla viene de otro producto (docs/11).
-- Las políticas que dependen del apoderado se crean en 03_perfiles.sql, cuando existe guardian_links.
-- Hasta entonces esas tablas tienen RLS sin permiso para la aplicación: nadie las lee.
-- ============================================================================
SET ROLE nexo_owner;

-- Tablas de institución: además de app._base, el dueño puede cargar datos en una migración.
-- La política es SOLO para nexo_owner: nexo_app no puede saltarse el aislamiento con esta variable.
CREATE PROCEDURE app._core(t regclass) LANGUAGE plpgsql AS $$
BEGIN
  CALL app._base(t);
  EXECUTE format('CREATE POLICY owner_setup ON %s TO nexo_owner USING (current_setting(''app.bypass_rls'', true) = ''on'') WITH CHECK (current_setting(''app.bypass_rls'', true) = ''on'')', t);
END $$;
-- Lo lee cualquier miembro de la institución; lo escribe el personal.
CREATE PROCEDURE app._core_member(t regclass) LANGUAGE plpgsql AS $$
BEGIN
  CALL app._core(t);
  EXECUTE format('CREATE POLICY t_sel ON %s FOR SELECT USING (tenant_id = app.tenant_id())', t);
  EXECUTE format('CREATE POLICY t_ins ON %s FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff())', t);
  EXECUTE format('CREATE POLICY t_upd ON %s FOR UPDATE USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff())', t);
  EXECUTE format('CREATE POLICY t_del ON %s FOR DELETE USING (tenant_id = app.tenant_id() AND app.is_staff())', t);
END $$;

-- ---------------------------------------------------------------------------
-- PLATAFORMA: sin tenant_id. La aplicación del aula solo lee planes y monedas
-- ---------------------------------------------------------------------------
CREATE TABLE currencies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code CHAR(3) NOT NULL UNIQUE,
    name VARCHAR(40) NOT NULL,
    symbol VARCHAR(5) NOT NULL
);
INSERT INTO currencies (code, name, symbol) VALUES ('PEN','Sol','S/');

CREATE TABLE plans (                             -- lo que NexoSkill vende a una institución
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(60) NOT NULL UNIQUE,
    price NUMERIC(12,2) NOT NULL CHECK (price >= 0),
    currency CHAR(3) NOT NULL DEFAULT 'PEN' REFERENCES currencies (code),
    billing_months SMALLINT NOT NULL DEFAULT 1 CHECK (billing_months BETWEEN 1 AND 24),
    max_students INTEGER NULL CHECK (max_students > 0),      -- NULL = sin límite
    status VARCHAR(8) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ARCHIVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON currencies, plans TO nexo_app, nexo_platform;
GRANT INSERT, UPDATE ON currencies TO nexo_platform;

CREATE TABLE platform_admins (                   -- equipo de NexoSkill; nexo_app no la lee
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email CITEXT NOT NULL UNIQUE,
    full_name VARCHAR(120) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    two_factor_secret_enc TEXT NULL,             -- cifrado por la aplicación; obligatorio para entrar
    status VARCHAR(9) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED')),
    last_login_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON platform_admins TO nexo_platform;

-- ---------------------------------------------------------------------------
-- INSTITUCIONES
-- ---------------------------------------------------------------------------
CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    slug VARCHAR(63) NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$'),
    status VARCHAR(9) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACTIVE','SUSPENDED','CLOSED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
CREATE POLICY platform_all ON tenants TO nexo_platform USING (true) WITH CHECK (true);
CREATE POLICY owner_setup ON tenants TO nexo_owner USING (current_setting('app.bypass_rls', true) = 'on') WITH CHECK (current_setting('app.bypass_rls', true) = 'on');
CREATE POLICY own_tenant ON tenants FOR SELECT TO nexo_app USING (id = app.tenant_id());
GRANT SELECT ON tenants TO nexo_app, nexo_platform;

CREATE TABLE tenant_settings (                   -- marca y textos; lo que da el plan está en 02
    tenant_id UUID PRIMARY KEY REFERENCES tenants (id) ON DELETE CASCADE,
    logo_file_id UUID NULL,
    colors_json JSONB NOT NULL DEFAULT '{}',
    contact_email CITEXT NULL,
    contact_phone VARCHAR(20) NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CALL app._core('tenant_settings');
CREATE POLICY s_sel ON tenant_settings FOR SELECT USING (tenant_id = app.tenant_id());
CREATE POLICY s_ins ON tenant_settings FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));
CREATE POLICY s_upd ON tenant_settings FOR UPDATE USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));

CREATE TABLE tenant_subscriptions (              -- un plan vigente por institución
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL UNIQUE REFERENCES tenants (id),
    plan_id UUID NOT NULL REFERENCES plans (id),
    status VARCHAR(9) NOT NULL DEFAULT 'TRIAL' CHECK (status IN ('TRIAL','ACTIVE','PAST_DUE','CANCELLED')),
    period_starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    period_ends_at TIMESTAMPTZ NULL,
    CHECK (period_ends_at IS NULL OR period_ends_at > period_starts_at)
);
CALL app._core('tenant_subscriptions');
CREATE POLICY b_sel ON tenant_subscriptions FOR SELECT USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));
REVOKE INSERT, UPDATE, DELETE ON tenant_subscriptions FROM nexo_app;          -- la activa la plataforma con un cargo confirmado

CREATE TABLE plan_orders (                       -- lo que la institución le paga a NexoSkill
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    plan_id UUID NOT NULL REFERENCES plans (id),
    months SMALLINT NOT NULL CHECK (months BETWEEN 1 AND 24),
    currency CHAR(3) NOT NULL DEFAULT 'PEN' REFERENCES currencies (code),
    total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
    status VARCHAR(9) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','CANCELLED','REFUNDED')),
    provider_charge_id VARCHAR(120) NULL UNIQUE,
    paid_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (status NOT IN ('PAID','REFUNDED') OR paid_at IS NOT NULL)
);
CREATE INDEX ON plan_orders (tenant_id, created_at DESC);
CALL app._core('plan_orders');
CREATE POLICY b_sel ON plan_orders FOR SELECT USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));
REVOKE INSERT, UPDATE, DELETE ON plan_orders FROM nexo_app;

-- ---------------------------------------------------------------------------
-- PERSONAS, ROLES Y PERMISOS
-- ---------------------------------------------------------------------------
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    email CITEXT NULL,                           -- un niño o un escolar entra con código (learner_profiles.student_code)
    first_name VARCHAR(80) NOT NULL,
    last_name VARCHAR(80) NOT NULL,
    document_type VARCHAR(8) NULL CHECK (document_type IN ('DNI','CE','PASSPORT')),
    document_number VARCHAR(20) NULL,
    phone VARCHAR(20) NULL,
    status VARCHAR(9) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('INVITED','ACTIVE','SUSPENDED','ERASED')),
    email_verified_at TIMESTAMPTZ NULL,
    last_login_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, email),
    UNIQUE (tenant_id, document_type, document_number),
    CHECK ((document_type IS NULL) = (document_number IS NULL))
);
CALL app._core('users');                         -- lectura y escritura: en 03

-- Aparte de `users`, para que ni un docente ni un listado puedan leer un hash.
CREATE TABLE user_credentials (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    password_hash VARCHAR(255) NULL,             -- NULL = entra solo desde Moodle o con código
    two_factor_secret_enc TEXT NULL,
    two_factor_confirmed_at TIMESTAMPTZ NULL,
    password_changed_at TIMESTAMPTZ NULL,
    PRIMARY KEY (tenant_id, user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_system('user_credentials');

-- Un solo uso y vencimiento corto. Se guarda el hash, nunca el código enviado.
CREATE TABLE auth_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    purpose VARCHAR(14) NOT NULL CHECK (purpose IN ('INVITATION','PASSWORD_RESET','VERIFY_EMAIL')),
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (expires_at > created_at),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON auth_tokens (tenant_id, user_id, purpose) WHERE used_at IS NULL;
CALL app.rls_system('auth_tokens');

CREATE TABLE permissions (                       -- catálogo global; lo carga la aplicación desde PermissionCatalog
    code VARCHAR(60) PRIMARY KEY,
    name VARCHAR(120) NOT NULL
);
GRANT SELECT ON permissions TO nexo_app;
GRANT SELECT, INSERT, UPDATE ON permissions TO nexo_platform;

CREATE TABLE roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    name VARCHAR(60) NOT NULL,
    base_role VARCHAR(11) NOT NULL CHECK (base_role IN ('STUDENT','TEACHER','COORDINATOR','PARENT')),  -- el que recibe setActor()
    is_system BOOLEAN NOT NULL DEFAULT FALSE,    -- los de fábrica no se borran
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, name)
);
CREATE TABLE role_permissions (
    tenant_id UUID NOT NULL,
    role_id UUID NOT NULL,
    permission_code VARCHAR(60) NOT NULL REFERENCES permissions (code),
    PRIMARY KEY (tenant_id, role_id, permission_code),
    FOREIGN KEY (tenant_id, role_id) REFERENCES roles (tenant_id, id) ON DELETE CASCADE
);
CREATE TABLE user_roles (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    role_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, user_id, role_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, role_id) REFERENCES roles (tenant_id, id)
);
CREATE INDEX ON user_roles (tenant_id, role_id);
-- Un docente no se da permisos: los roles los cambia solo coordinación.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['roles','role_permissions','user_roles'] LOOP
    CALL app._core(t::regclass);
    EXECUTE format('CREATE POLICY r_all ON %s USING (tenant_id = app.tenant_id() AND app.role() IN (''COORDINATOR'',''SYSTEM'')) WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN (''COORDINATOR'',''SYSTEM''))', t);
  END LOOP;
END $$;
CREATE POLICY r_own ON user_roles FOR SELECT USING (tenant_id = app.tenant_id() AND user_id = app.user_id());

CREATE TABLE audit_events (                      -- solo se agrega: nadie la edita ni la borra
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    actor_user_id UUID NULL,                     -- NULL = el sistema
    action VARCHAR(80) NOT NULL,
    subject_type VARCHAR(60) NULL,
    subject_id UUID NULL,
    changes_json JSONB NOT NULL DEFAULT '{}',    -- nunca claves, hashes ni respuestas correctas
    ip_address INET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, actor_user_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON audit_events (tenant_id, created_at DESC);
CREATE INDEX ON audit_events (tenant_id, subject_type, subject_id);
CALL app._core('audit_events');
CREATE POLICY a_sel ON audit_events FOR SELECT USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));
CREATE POLICY a_ins ON audit_events FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR actor_user_id = app.user_id()));
REVOKE UPDATE, DELETE ON audit_events FROM nexo_app, nexo_platform;

-- ---------------------------------------------------------------------------
-- ARCHIVOS. El alumno recibe un enlace firmado; la fila solo la ve quien lo subió y el personal
-- ---------------------------------------------------------------------------
CREATE TABLE files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    purpose VARCHAR(40) NOT NULL,                -- 'exam_work', 'course_resource', 'logo'
    visibility VARCHAR(7) NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','public')),
    disk VARCHAR(20) NOT NULL,
    path VARCHAR(400) NOT NULL,
    original_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(120) NOT NULL,
    size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
    checksum CHAR(64) NOT NULL,                  -- SHA-256
    scan_status VARCHAR(8) NOT NULL DEFAULT 'PENDING' CHECK (scan_status IN ('PENDING','CLEAN','INFECTED')),   -- solo CLEAN se entrega
    uploaded_by UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, uploaded_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON files (tenant_id, uploaded_by);
CALL app._core('files');
CREATE POLICY f_sel ON files FOR SELECT USING (tenant_id = app.tenant_id() AND (visibility = 'public' OR uploaded_by = app.user_id() OR app.is_staff()));
CREATE POLICY f_ins ON files FOR INSERT WITH CHECK (tenant_id = app.tenant_id()
    AND (app.is_system() OR (uploaded_by = app.user_id() AND scan_status = 'PENDING' AND (visibility = 'private' OR app.is_staff()))));
CREATE POLICY f_upd ON files FOR UPDATE USING (tenant_id = app.tenant_id() AND app.is_system());   -- el resultado del antivirus
CREATE POLICY f_del ON files FOR DELETE USING (tenant_id = app.tenant_id() AND app.is_staff());
ALTER TABLE tenant_settings ADD FOREIGN KEY (tenant_id, logo_file_id) REFERENCES files (tenant_id, id);

-- ---------------------------------------------------------------------------
-- ESCALAS DE NOTAS. Las notas se GUARDAN en porcentaje o fracción; la escala solo las muestra (docs/17)
-- ---------------------------------------------------------------------------
CREATE TABLE grade_scales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    name VARCHAR(60) NOT NULL,
    kind VARCHAR(7) NOT NULL DEFAULT 'POINTS' CHECK (kind IN ('POINTS','LETTERS')),
    max_score SMALLINT NULL CHECK (max_score BETWEEN 1 AND 1000),   -- en letras no hay nota máxima
    decimals SMALLINT NOT NULL DEFAULT 1 CHECK (decimals BETWEEN 0 AND 2),
    bands_json JSONB NULL,                       -- [{"label":"AD","from":90},…,{"label":"C","from":0}], de mayor a menor
    pass_percent NUMERIC(5,2) NOT NULL DEFAULT 52.5 CHECK (pass_percent BETWEEN 0 AND 100),
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    archived_at TIMESTAMPTZ NULL,                -- una escala usada no se borra ni se edita: se archiva y se crea otra
    UNIQUE (tenant_id, id),
    CHECK ((kind = 'POINTS') = (max_score IS NOT NULL)),
    CHECK ((kind = 'LETTERS') = (bands_json IS NOT NULL)),
    CHECK (bands_json IS NULL OR (jsonb_typeof(bands_json) = 'array' AND jsonb_array_length(bands_json) BETWEEN 2 AND 8))
);
CREATE UNIQUE INDEX ON grade_scales (tenant_id, name) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX ON grade_scales (tenant_id) WHERE is_default AND archived_at IS NULL;
CALL app._core_member('grade_scales');

-- ---------------------------------------------------------------------------
-- CURSOS Y SU CONTENIDO
-- ---------------------------------------------------------------------------
CREATE TABLE courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    title VARCHAR(160) NOT NULL,
    summary VARCHAR(400) NULL,
    description_json JSONB NULL,                 -- TipTap validado con lista cerrada; nunca HTML
    cover_file_id UUID NULL,
    price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (price >= 0),       -- en la moneda de la institución
    status VARCHAR(9) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
    sequential BOOLEAN NOT NULL DEFAULT FALSE,   -- cada elemento se abre al terminar el anterior
    passing_percent NUMERIC(5,2) NULL CHECK (passing_percent BETWEEN 0 AND 100),   -- NULL = no exige promedio
    created_by UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, cover_file_id) REFERENCES files (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CALL app._core_member('courses');

CREATE TABLE course_teachers (
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    user_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, course_id, user_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON course_teachers (tenant_id, user_id);
CALL app._core_member('course_teachers');

CREATE TABLE course_sections (                   -- unidades de contenido; un grupo de alumnos es una edición (04)
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    title VARCHAR(160) NOT NULL,
    position SMALLINT NOT NULL DEFAULT 0,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, id, course_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON course_sections (tenant_id, course_id, position);
CALL app._core_member('course_sections');

CREATE TABLE course_resources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    section_id UUID NOT NULL,
    type VARCHAR(12) NOT NULL,                   -- la lista cerrada está en 24
    title VARCHAR(160) NOT NULL,
    content_json JSONB NULL,
    url VARCHAR(500) NULL CHECK (url IS NULL OR url LIKE 'https://%'),
    file_id UUID NULL,
    position SMALLINT NOT NULL DEFAULT 0,
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, section_id, course_id) REFERENCES course_sections (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, file_id) REFERENCES files (tenant_id, id)
);
CREATE INDEX ON course_resources (tenant_id, course_id, section_id, position);
CALL app._core_member('course_resources');

CREATE TABLE course_activities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    section_id UUID NOT NULL,
    type VARCHAR(12) NOT NULL,                   -- la lista cerrada está en 15 y 24
    title VARCHAR(160) NOT NULL,
    weight NUMERIC(7,2) NOT NULL DEFAULT 0,      -- peso en la nota del curso (docs/18 §5)
    position SMALLINT NOT NULL DEFAULT 0,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, id, course_id),
    FOREIGN KEY (tenant_id, section_id, course_id) REFERENCES course_sections (tenant_id, id, course_id) ON DELETE CASCADE
);
CREATE INDEX ON course_activities (tenant_id, course_id, section_id, position);
CALL app._core_member('course_activities');

CREATE TABLE groups (                            -- cohortes de personas, independientes del curso
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    name VARCHAR(80) NOT NULL,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, name)
);
CALL app._core_member('groups');
CREATE TABLE group_members (
    tenant_id UUID NOT NULL,
    group_id UUID NOT NULL,
    user_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, group_id, user_id),
    FOREIGN KEY (tenant_id, group_id) REFERENCES groups (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON group_members (tenant_id, user_id);
CALL app._core('group_members');                 -- lectura y escritura: en 03

CREATE TABLE enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    student_id UUID NOT NULL,
    status VARCHAR(9) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING','ACTIVE','PAUSED','CANCELLED')),
    enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ends_at TIMESTAMPTZ NULL,                    -- hasta cuándo tiene acceso; NULL = sin vencimiento
    completed_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, course_id, student_id),
    UNIQUE (tenant_id, id, course_id, student_id),       -- destino de task_submissions
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id),
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON enrollments (tenant_id, student_id, status);
CALL app._core('enrollments');                   -- lectura y escritura: en 03

-- ---------------------------------------------------------------------------
-- TAREAS. Escala, plazo y descuento por atraso se agregan en 06, junto con las políticas de la entrega
-- ---------------------------------------------------------------------------
CREATE TABLE tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    instructions_json JSONB NULL,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, activity_id),
    FOREIGN KEY (tenant_id, activity_id) REFERENCES course_activities (tenant_id, id) ON DELETE CASCADE
);
CALL app._core_member('tasks');

CREATE TABLE task_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    enrollment_id UUID NOT NULL,
    student_id UUID NOT NULL,
    course_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    status VARCHAR(9) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','SUBMITTED','RETURNED','GRADED')),
    comment TEXT NULL,
    submitted_at TIMESTAMPTZ NULL,
    grade_percent NUMERIC(5,2) NULL CHECK (grade_percent BETWEEN 0 AND 100),   -- SIN descuento por atraso
    feedback TEXT NULL,
    graded_by UUID NULL,
    graded_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, activity_id, student_id),
    CHECK (status <> 'SUBMITTED' OR submitted_at IS NOT NULL),
    CHECK (status <> 'RETURNED' OR btrim(coalesce(feedback, '')) <> ''),       -- devolver exige un comentario
    CHECK (status <> 'GRADED' OR (grade_percent IS NOT NULL AND graded_at IS NOT NULL)),
    FOREIGN KEY (tenant_id, enrollment_id, course_id, student_id) REFERENCES enrollments (tenant_id, id, course_id, student_id),
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id),
    FOREIGN KEY (tenant_id, graded_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON task_submissions (tenant_id, student_id);
CALL app._core('task_submissions');

-- ---------------------------------------------------------------------------
-- PEDIDOS: lo que el alumno le compra a su institución. Los montos los escribe solo el servidor
-- Pagos, cuotas, cupones y comprobantes: P50 y P51
-- ---------------------------------------------------------------------------
CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    number BIGINT NOT NULL,
    customer_id UUID NOT NULL,
    currency_id UUID NOT NULL REFERENCES currencies (id),
    subtotal_amount NUMERIC(12,2) NOT NULL CHECK (subtotal_amount >= 0),
    discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
    status VARCHAR(9) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','CANCELLED','REFUNDED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, number),
    CHECK (total_amount = subtotal_amount - discount_amount),
    FOREIGN KEY (tenant_id, customer_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON orders (tenant_id, customer_id);
CALL app._core('orders');                        -- lectura y escritura: en 03

CREATE TABLE order_items (                       -- qué se vende: 09 y 21 agregan plan, banco, tema y simulacro
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    order_id UUID NOT NULL,
    course_id UUID NULL,
    title VARCHAR(200) NOT NULL,                 -- como se llamaba al venderlo
    unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
    quantity SMALLINT NOT NULL DEFAULT 1 CHECK (quantity > 0),
    total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount = unit_price * quantity),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, order_id) REFERENCES orders (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id)
);
CREATE INDEX ON order_items (tenant_id, order_id);
CALL app._core('order_items');
CREATE POLICY i_sel ON order_items FOR SELECT USING (tenant_id = app.tenant_id()
    AND EXISTS (SELECT 1 FROM orders o WHERE o.tenant_id = order_items.tenant_id AND o.id = order_items.order_id));   -- quien ve el pedido
CREATE POLICY i_sys ON order_items USING (tenant_id = app.tenant_id() AND app.is_system()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());

-- ---------------------------------------------------------------------------
-- PROSPECTOS. Los docentes no los ven (docs/19)
-- ---------------------------------------------------------------------------
CREATE TABLE leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    first_name VARCHAR(80) NOT NULL,
    last_name VARCHAR(80) NULL,
    email CITEXT NULL,
    phone VARCHAR(20) NULL,
    message TEXT NULL,
    source VARCHAR(20) NOT NULL,                 -- 'WEB', 'WHATSAPP', 'REFERRAL'
    status VARCHAR(12) NOT NULL DEFAULT 'NEW',   -- las etapas del embudo, docs/19 §5
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id)
);
CREATE INDEX ON leads (tenant_id, status, created_at DESC);
CALL app._core('leads');
CREATE POLICY l_all ON leads USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM')) WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));

RESET ROLE;
