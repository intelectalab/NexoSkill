-- ============================================================================
-- 18 · PLANTILLAS POR TIPO DE INSTITUCIÓN (docs/22)
-- NexoSkill le cobra a la institución. Lo que ve aquí un alumno se lo ofrece, matricula o asigna SU institución.
-- ============================================================================
SET ROLE nexo_owner;

ALTER TABLE tenant_profiles
    ADD COLUMN template VARCHAR(10) NULL CHECK (template IN ('KINDER','SCHOOL','ACADEMY','TRAINING','UNIVERSITY','COMPANY')),
    ADD COLUMN access_modes TEXT[] NOT NULL DEFAULT '{ENROLL}'
        CHECK (cardinality(access_modes) > 0 AND access_modes <@ ARRAY['ENROLL','SELL','ASSIGN']),
    ADD CHECK (template IS DISTINCT FROM 'KINDER' OR NOT 'SELL' = ANY (access_modes));   -- a un niño nunca se le vende
GRANT UPDATE (template, access_modes) ON tenant_profiles TO nexo_app;

-- Ingreso, inicio, menú y palabras. Se lee antes de iniciar sesión: no guardes aquí nada privado.
CREATE TABLE tenant_portals (
    tenant_id UUID PRIMARY KEY REFERENCES tenants (id) ON DELETE CASCADE,
    welcome VARCHAR(60) NOT NULL,
    login_json JSONB NOT NULL DEFAULT '{}',          -- {"self_register","google","moodle","pictures"}
    home_json JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(home_json) = 'array'),
    hidden_menu_json JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(hidden_menu_json) = 'array'),
    words_json JSONB NOT NULL DEFAULT '{}',          -- {"learner","learners","unit","units"}
    free_level SMALLINT NOT NULL DEFAULT 1 CHECK (free_level BETWEEN 0 AND 2),   -- academia: hasta dónde se prueba gratis
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CALL app._base('tenant_portals');
CREATE POLICY tp_sel ON tenant_portals FOR SELECT USING (tenant_id = app.tenant_id());
CREATE POLICY tp_all ON tenant_portals USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'))
    WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));

-- ---------------------------------------------------------------------------
-- ACADEMIA: skills y planes. Un «skill» que se vende es un banco con nombre y precio propios.
-- OJO: la tabla `skills` del motor son los TEMAS de un banco. No las confundas.
-- ---------------------------------------------------------------------------
CREATE TABLE skill_products (
    tenant_id UUID NOT NULL,
    bank_id UUID NOT NULL,
    name VARCHAR(80) NOT NULL CHECK (btrim(name) <> ''),
    description VARCHAR(300) NOT NULL DEFAULT '',
    single_price NUMERIC(10,2) NULL CHECK (single_price > 0),   -- NULL = solo dentro de un plan
    access_months SMALLINT NOT NULL DEFAULT 6 CHECK (access_months BETWEEN 1 AND 36),
    is_visible BOOLEAN NOT NULL DEFAULT TRUE,
    position SMALLINT NOT NULL DEFAULT 0,
    PRIMARY KEY (tenant_id, bank_id),
    FOREIGN KEY (tenant_id, bank_id) REFERENCES question_banks (tenant_id, id) ON DELETE CASCADE
);
CALL app._base('skill_products');
CREATE POLICY k_sel ON skill_products FOR SELECT USING (tenant_id = app.tenant_id() AND (is_visible OR app.is_staff()));
CREATE POLICY k_all ON skill_products USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'))
    WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));

ALTER TABLE learner_plans
    ADD COLUMN included_skills SMALLINT NULL CHECK (included_skills >= 0),   -- NULL = todos · 0 = solo el nivel gratis
    ADD COLUMN includes_mock_exams BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE subscription_skills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    subscription_id UUID NOT NULL,
    user_id UUID NOT NULL,
    bank_id UUID NOT NULL,
    chosen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    replaced_at TIMESTAMPTZ NULL,                    -- el avance no se borra al cambiar
    FOREIGN KEY (tenant_id, subscription_id) REFERENCES student_subscriptions (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, bank_id) REFERENCES skill_products (tenant_id, bank_id)
);
CREATE UNIQUE INDEX ON subscription_skills (tenant_id, subscription_id, bank_id) WHERE replaced_at IS NULL;
CALL app.rls_result('subscription_skills');          -- lo escribe el servidor, nunca el alumno

-- El cupo y el cambio mensual los garantiza la base, aunque lleguen dos peticiones a la vez
CREATE FUNCTION app.subscription_skill_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cap smallint; ini timestamptz; fin timestamptz; n int;
BEGIN
  SELECT p.included_skills, s.current_period_start, s.current_period_end INTO cap, ini, fin
    FROM student_subscriptions s JOIN learner_plans p ON p.tenant_id = s.tenant_id AND p.id = s.learner_plan_id
   WHERE s.tenant_id = NEW.tenant_id AND s.id = NEW.subscription_id AND s.user_id = NEW.user_id FOR UPDATE OF s;
  IF NOT FOUND THEN RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'check_violation'; END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT count(*) INTO n FROM subscription_skills WHERE tenant_id = NEW.tenant_id AND subscription_id = NEW.subscription_id AND replaced_at IS NULL;
    IF cap IS NOT NULL AND n >= cap THEN RAISE EXCEPTION 'PLAN_SKILLS_LIMIT' USING ERRCODE = 'check_violation'; END IF;
  ELSIF OLD.replaced_at IS NULL AND NEW.replaced_at IS NOT NULL THEN
    SELECT count(*) INTO n FROM subscription_skills WHERE tenant_id = NEW.tenant_id AND subscription_id = NEW.subscription_id AND replaced_at >= ini AND replaced_at < fin;
    IF n >= 1 THEN RAISE EXCEPTION 'SKILL_CHANGE_USED' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard BEFORE INSERT OR UPDATE ON subscription_skills FOR EACH ROW EXECUTE FUNCTION app.subscription_skill_guard();

-- Nivel que una persona puede practicar en un banco. Única fuente para el inicio, la práctica y la API.
CREATE FUNCTION app.skill_level(u uuid, b uuid) RETURNS smallint LANGUAGE sql STABLE AS $$
  SELECT GREATEST(
    COALESCE((SELECT free_level FROM tenant_portals WHERE tenant_id = app.tenant_id()), 0),
    COALESCE((SELECT p.max_complexity_level FROM student_subscriptions s JOIN learner_plans p ON p.tenant_id = s.tenant_id AND p.id = s.learner_plan_id
       WHERE s.tenant_id = app.tenant_id() AND s.user_id = u AND s.status IN ('ACTIVE','PAST_DUE') AND now() < s.current_period_end + interval '3 days'
         AND (p.included_skills IS NULL OR EXISTS (SELECT 1 FROM subscription_skills k WHERE k.tenant_id = s.tenant_id AND k.subscription_id = s.id AND k.bank_id = b AND k.replaced_at IS NULL))), 0),
    COALESCE((SELECT max(g.max_complexity_level) FROM access_grants g WHERE g.tenant_id = app.tenant_id() AND g.user_id = u AND g.bank_id = b AND now() BETWEEN g.starts_at AND g.ends_at), 0)
  )::smallint $$;

-- ---------------------------------------------------------------------------
-- JARDÍN Y COLEGIO: aulas, ingreso con dibujos, agenda, asistencia, avances, comunicados y mensajes
-- ---------------------------------------------------------------------------
CREATE TABLE classrooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    name VARCHAR(60) NOT NULL CHECK (btrim(name) <> ''),
    grade_label VARCHAR(40) NOT NULL,                -- '3 años', '5.° primaria'
    school_year SMALLINT NOT NULL CHECK (school_year BETWEEN 2020 AND 2100),
    teacher_user_id UUID NULL,
    campus_id UUID NULL,
    picture_code VARCHAR(24) NULL,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, school_year, name),
    FOREIGN KEY (tenant_id, teacher_user_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, campus_id) REFERENCES campuses (tenant_id, id)
);
CALL app.rls_tenant('classrooms');
CREATE TABLE classroom_members (
    tenant_id UUID NOT NULL,
    classroom_id UUID NOT NULL,
    user_id UUID NOT NULL,
    left_at DATE NULL,
    PRIMARY KEY (tenant_id, classroom_id, user_id),
    FOREIGN KEY (tenant_id, classroom_id) REFERENCES classrooms (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON classroom_members (tenant_id, user_id);
CALL app._base('classroom_members');
CREATE POLICY m_sel ON classroom_members FOR SELECT USING (tenant_id = app.tenant_id() AND app.can_see_user(user_id));
CREATE POLICY m_all ON classroom_members USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'))
    WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));
CREATE FUNCTION app.sees_classroom(c uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT app.is_staff() OR EXISTS (SELECT 1 FROM classroom_members m WHERE m.tenant_id = app.tenant_id() AND m.classroom_id = c AND m.left_at IS NULL AND app.can_see_user(m.user_id)) $$;

-- Animalito y dos dibujos. Son 30 combinaciones: NO es una contraseña. Solo vale en un equipo autorizado y con el QR del día.
CREATE TABLE kid_login_cards (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    picture_code VARCHAR(24) NOT NULL,
    secret_hash VARCHAR(255) NOT NULL,
    failed_attempts SMALLINT NOT NULL DEFAULT 0,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES kid_profiles (tenant_id, user_id) ON DELETE CASCADE
);
CALL app.rls_system('kid_login_cards');

CREATE TABLE classroom_attendance (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    local_date DATE NOT NULL,
    classroom_id UUID NOT NULL,
    status VARCHAR(7) NOT NULL CHECK (status IN ('PRESENT','LATE','ABSENT','EXCUSED')),
    reason VARCHAR(200) NULL,
    recorded_by UUID NOT NULL,
    PRIMARY KEY (tenant_id, user_id, local_date),
    CHECK (status <> 'EXCUSED' OR reason IS NOT NULL),
    FOREIGN KEY (tenant_id, classroom_id, user_id) REFERENCES classroom_members (tenant_id, classroom_id, user_id),
    FOREIGN KEY (tenant_id, recorded_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON classroom_attendance (tenant_id, classroom_id, local_date);
-- Comida, descanso y ánimo. La familia lo ve cuando la maestra lo envía; el niño, no.
CREATE TABLE kid_daily_logs (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    local_date DATE NOT NULL,
    meal SMALLINT NOT NULL DEFAULT 2 CHECK (meal BETWEEN 0 AND 2),
    slept BOOLEAN NOT NULL DEFAULT TRUE,
    mood SMALLINT NOT NULL DEFAULT 2 CHECK (mood BETWEEN 0 AND 2),
    note VARCHAR(160) NULL,
    sent_at TIMESTAMPTZ NULL,
    recorded_by UUID NOT NULL,
    PRIMARY KEY (tenant_id, user_id, local_date),
    FOREIGN KEY (tenant_id, user_id) REFERENCES kid_profiles (tenant_id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, recorded_by) REFERENCES users (tenant_id, id)
);
CREATE TABLE development_areas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    name VARCHAR(60) NOT NULL,
    position SMALLINT NOT NULL DEFAULT 0,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, name)
);
CALL app.rls_tenant('development_areas');
CREATE TABLE development_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    area_id UUID NOT NULL,
    level VARCHAR(8) NOT NULL CHECK (level IN ('STARTING','PROGRESS','ACHIEVED')),   -- nunca un número
    comment VARCHAR(600) NULL,
    recorded_by UUID NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),  -- vale el último; los anteriores muestran la evolución
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, area_id) REFERENCES development_areas (tenant_id, id),
    FOREIGN KEY (tenant_id, recorded_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON development_records (tenant_id, user_id, area_id, recorded_at DESC);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['classroom_attendance','kid_daily_logs','development_records'] LOOP
    EXECUTE format('CALL app._base(%L)', t);
    EXECUTE format('CREATE POLICY d_sel ON %I FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR (app.role() = ''PARENT'' AND app.can_see_user(user_id)%s)))', t,
      CASE t WHEN 'kid_daily_logs' THEN ' AND sent_at IS NOT NULL' ELSE '' END);
    EXECUTE format('CREATE POLICY d_all ON %I USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff())', t);
  END LOOP; END $$;
REVOKE UPDATE, DELETE ON development_records FROM nexo_app;

-- Juegos que la maestra deja para el aula
CREATE TABLE kid_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    classroom_id UUID NOT NULL,
    activity_code VARCHAR(40) NOT NULL,              -- la misma clave de kid_progress
    due_date DATE NOT NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, classroom_id, activity_code, due_date),
    FOREIGN KEY (tenant_id, classroom_id) REFERENCES classrooms (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CALL app._base('kid_assignments');
CREATE POLICY a_sel ON kid_assignments FOR SELECT USING (tenant_id = app.tenant_id() AND app.sees_classroom(classroom_id));
CREATE POLICY a_all ON kid_assignments USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

-- Comunicados: los anuncios de la institución ganan aula, confirmación y un texto que el niño escucha
ALTER TABLE announcements
    ADD COLUMN classroom_id UUID NULL,
    ADD COLUMN needs_ack BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN kid_text VARCHAR(80) NULL,
    ADD FOREIGN KEY (tenant_id, classroom_id) REFERENCES classrooms (tenant_id, id) ON DELETE CASCADE;
DROP POLICY a_sel ON announcements;
CREATE POLICY a_sel ON announcements FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR (
    publish_at <= now() AND (expires_at IS NULL OR expires_at > now())
    AND audience IN ('ALL', CASE app.role() WHEN 'STUDENT' THEN 'STUDENTS' WHEN 'PARENT' THEN 'PARENTS' END)
    AND (classroom_id IS NULL OR app.sees_classroom(classroom_id)))));
-- La maestra publica solo para un aula suya
CREATE POLICY a_tea ON announcements FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.role() = 'TEACHER' AND author_id = app.user_id()
    AND EXISTS (SELECT 1 FROM classrooms c WHERE c.tenant_id = app.tenant_id() AND c.id = classroom_id AND c.teacher_user_id = app.user_id()));
CREATE TABLE announcement_acks (
    tenant_id UUID NOT NULL,
    announcement_id UUID NOT NULL,
    user_id UUID NOT NULL,
    acked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, announcement_id, user_id),
    FOREIGN KEY (tenant_id, announcement_id) REFERENCES announcements (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CALL app._base('announcement_acks');
CREATE POLICY k_sel ON announcement_acks FOR SELECT USING (tenant_id = app.tenant_id() AND (user_id = app.user_id() OR app.is_staff()));
CREATE POLICY k_ins ON announcement_acks FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND user_id = app.user_id()
    AND EXISTS (SELECT 1 FROM announcements a WHERE a.tenant_id = app.tenant_id() AND a.id = announcement_id AND a.needs_ack));

-- Conversación familia y docente, por alumno. El alumno no la ve.
CREATE TABLE family_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    student_id UUID NOT NULL,
    author_id UUID NOT NULL,
    body VARCHAR(500) NOT NULL CHECK (btrim(body) <> ''),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, student_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON family_messages (tenant_id, student_id, created_at DESC);
CALL app._base('family_messages');
CREATE POLICY f_sel ON family_messages FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR (app.role() = 'PARENT' AND app.can_see_user(student_id))));
CREATE POLICY f_ins ON family_messages FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND author_id = app.user_id()
    AND (app.is_staff() OR (app.role() = 'PARENT' AND app.can_see_user(student_id))));
REVOKE UPDATE, DELETE ON family_messages FROM nexo_app;

-- EMPRESA: la asignación es org_area_requirements (17). Se agrega fecha fija y si es obligatoria.
ALTER TABLE org_area_requirements
    ADD COLUMN due_date DATE NULL,                   -- NULL = due_days desde que entra al área
    ADD COLUMN is_required BOOLEAN NOT NULL DEFAULT TRUE;

RESET ROLE;
