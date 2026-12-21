-- ============================================================================
-- 21 · AUTOAPRENDIZAJE, SIMULACROS, CRM DE CLIENTES E INGRESO DE NIÑOS (docs/25)
-- Solo agrega. Si ya aplicaste la v16, ejecuta únicamente este archivo.
-- ============================================================================
SET ROLE nexo_owner;

-- ---------------------------------------------------------------------------
-- CURSOS DE AUTOAPRENDIZAJE: cada sección es un tema («caja») con su propio acceso
-- ---------------------------------------------------------------------------
ALTER TABLE courses
    ADD COLUMN learning_mode VARCHAR(10) NOT NULL DEFAULT 'TAUGHT' CHECK (learning_mode IN ('TAUGHT','SELF_PACED')),
    ADD COLUMN level_band VARCHAR(12) NOT NULL DEFAULT 'BASIC' CHECK (level_band IN ('BASIC','INTERMEDIATE','ADVANCED'));
ALTER TABLE course_sections ADD UNIQUE (tenant_id, id, course_id);
-- FULL: lo inscribieron o compró el curso completo. PARTIAL: empezó gratis o compró temas sueltos.
ALTER TABLE enrollments ADD COLUMN access_scope VARCHAR(7) NOT NULL DEFAULT 'FULL' CHECK (access_scope IN ('FULL','PARTIAL'));

CREATE TABLE course_topics (
    tenant_id UUID NOT NULL,
    section_id UUID NOT NULL,
    course_id UUID NOT NULL,
    description VARCHAR(140) NOT NULL DEFAULT '',
    access VARCHAR(17) NOT NULL DEFAULT 'AFTER_PREVIOUS' CHECK (access IN ('FREE','AFTER_PREVIOUS','PAID','PAID_OR_PREVIOUS','PAID_AND_PREVIOUS')),
    price NUMERIC(10,2) NULL CHECK (price > 0),
    pass_percent NUMERIC(5,2) NOT NULL DEFAULT 60 CHECK (pass_percent BETWEEN 0 AND 100),
    PRIMARY KEY (tenant_id, section_id),
    CHECK ((access LIKE 'PAID%') = (price IS NOT NULL)),
    FOREIGN KEY (tenant_id, section_id, course_id) REFERENCES course_sections (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON course_topics (tenant_id, course_id);
CALL app.rls_tenant('course_topics');

-- Avance y nota de cada persona en cada tema. Lo escribe el sistema al terminar una actividad.
CREATE TABLE topic_results (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    section_id UUID NOT NULL,
    course_id UUID NOT NULL,
    done_count SMALLINT NOT NULL DEFAULT 0 CHECK (done_count >= 0),
    percent NUMERIC(5,2) NULL CHECK (percent BETWEEN 0 AND 100),
    passed_at TIMESTAMPTZ NULL,                           -- una vez aprobado no se pierde
    PRIMARY KEY (tenant_id, user_id, section_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, section_id, course_id) REFERENCES course_sections (tenant_id, id, course_id) ON DELETE CASCADE
);
CALL app.rls_result('topic_results');

-- Una venta puede ser de: curso, plan, skill, tema o simulacro
ALTER TABLE order_items
    ADD COLUMN section_id UUID NULL,
    ADD COLUMN assessment_id UUID NULL,
    ADD FOREIGN KEY (tenant_id, assessment_id) REFERENCES assessments (tenant_id, id),
    DROP CONSTRAINT order_items_one_product,
    ADD CONSTRAINT order_items_one_product CHECK (num_nonnulls(course_id, learner_plan_id, bank_id, section_id, assessment_id) = 1);
ALTER TABLE course_sections ADD UNIQUE (tenant_id, id);
ALTER TABLE order_items ADD FOREIGN KEY (tenant_id, section_id) REFERENCES course_sections (tenant_id, id);

-- Lo que abre un pago confirmado. Anular la venta lo revoca; no se borra.
CREATE TABLE item_grants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    section_id UUID NULL,
    assessment_id UUID NULL,
    order_item_id UUID NULL,                              -- vacío = cortesía de la institución
    granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at TIMESTAMPTZ NULL,
    CHECK (num_nonnulls(section_id, assessment_id) = 1),
    UNIQUE (tenant_id, order_item_id),                    -- confirmar dos veces no da dos accesos
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, section_id) REFERENCES course_sections (tenant_id, id),
    FOREIGN KEY (tenant_id, assessment_id) REFERENCES assessments (tenant_id, id),
    FOREIGN KEY (tenant_id, order_item_id) REFERENCES order_items (tenant_id, id)
);
CREATE INDEX ON item_grants (tenant_id, user_id) WHERE revoked_at IS NULL;
CALL app.rls_result('item_grants');

-- ¿Tiene el curso completo? Inscripción completa, plan vigente que lo incluye, o compra suelta vigente
CREATE FUNCTION app.owns_course(u uuid, c uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT 1 FROM enrollments e WHERE e.tenant_id = app.tenant_id() AND e.course_id = c AND e.student_id = u
                   AND e.status = 'ACTIVE' AND e.access_scope = 'FULL' AND coalesce(e.ends_at, 'infinity') > now())
      OR EXISTS (SELECT 1 FROM skill_products k WHERE k.tenant_id = app.tenant_id() AND k.course_id = c AND (
            EXISTS (SELECT 1 FROM access_grants g WHERE g.tenant_id = k.tenant_id AND g.user_id = u AND g.bank_id = k.bank_id AND now() BETWEEN g.starts_at AND g.ends_at)
         OR EXISTS (SELECT 1 FROM student_subscriptions s JOIN learner_plans p ON p.tenant_id = s.tenant_id AND p.id = s.learner_plan_id
                     WHERE s.tenant_id = k.tenant_id AND s.user_id = u AND s.status IN ('ACTIVE','PAST_DUE') AND now() < s.current_period_end + interval '3 days'
                       AND (p.included_skills IS NULL OR EXISTS (SELECT 1 FROM subscription_skills x WHERE x.tenant_id = s.tenant_id AND x.subscription_id = s.id AND x.bank_id = k.bank_id AND x.replaced_at IS NULL))))) $$;

-- La única respuesta a «¿puede abrir este tema?». La usan la pantalla, la API y los intentos.
CREATE FUNCTION app.topic_open(u uuid, s uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE WHEN NOT (u = app.user_id() OR app.is_staff()) THEN false
              WHEN t.section_id IS NULL THEN x.known ELSE (
    SELECT CASE t.access WHEN 'FREE' THEN true
        WHEN 'AFTER_PREVIOUS' THEN q.prev AND (q.own OR NOT q.sold)
        WHEN 'PAID' THEN q.paid WHEN 'PAID_OR_PREVIOUS' THEN q.paid OR q.prev ELSE q.paid AND q.prev END
      FROM (SELECT o.own, o.own OR EXISTS (SELECT 1 FROM item_grants g WHERE g.tenant_id = t.tenant_id AND g.user_id = u AND g.section_id = s AND g.revoked_at IS NULL) AS paid,
                   (coalesce(c.price, 0) > 0 OR EXISTS (SELECT 1 FROM skill_products k WHERE k.tenant_id = t.tenant_id AND k.course_id = t.course_id)) AS sold,
                   NOT EXISTS (SELECT 1 FROM (SELECT b.id FROM course_sections b JOIN course_topics bt ON bt.tenant_id = b.tenant_id AND bt.section_id = b.id
                                  WHERE b.tenant_id = t.tenant_id AND b.course_id = t.course_id AND b.position < sec.position ORDER BY b.position DESC LIMIT 1) pr
                               WHERE NOT EXISTS (SELECT 1 FROM topic_results r WHERE r.tenant_id = t.tenant_id AND r.user_id = u AND r.section_id = pr.id AND r.passed_at IS NOT NULL)) AS prev
              FROM (SELECT app.owns_course(u, t.course_id) AS own) o, courses c WHERE c.tenant_id = t.tenant_id AND c.id = t.course_id) q) END
    FROM (SELECT EXISTS (SELECT 1 FROM course_sections z WHERE z.tenant_id = app.tenant_id() AND z.id = s) AS known) x
    LEFT JOIN course_topics t ON t.tenant_id = app.tenant_id() AND t.section_id = s
    LEFT JOIN course_sections sec ON sec.tenant_id = t.tenant_id AND sec.id = t.section_id $$;

-- ---------------------------------------------------------------------------
-- RUTAS que propone la institución, la que eligió cada persona y la prueba de nivel
-- ---------------------------------------------------------------------------
CREATE TABLE learning_paths (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    name VARCHAR(50) NOT NULL CHECK (btrim(name) <> ''),
    description VARCHAR(120) NOT NULL DEFAULT '',
    position SMALLINT NOT NULL DEFAULT 0,
    is_visible BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, name)
);
CALL app.rls_tenant('learning_paths');
CREATE TABLE learning_path_courses (
    tenant_id UUID NOT NULL,
    path_id UUID NOT NULL,
    course_id UUID NOT NULL,
    position SMALLINT NOT NULL,
    PRIMARY KEY (tenant_id, path_id, course_id),
    UNIQUE (tenant_id, path_id, position) DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY (tenant_id, path_id) REFERENCES learning_paths (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_tenant('learning_path_courses');
CREATE TABLE learner_path_choices (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    path_id UUID NOT NULL,
    chosen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, path_id) REFERENCES learning_paths (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_self('learner_path_choices');
CREATE TABLE placement_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    area_code VARCHAR(40) NOT NULL,
    correct SMALLINT NOT NULL,
    total SMALLINT NOT NULL CHECK (total > 0),
    level_band VARCHAR(12) NOT NULL CHECK (level_band IN ('BASIC','INTERMEDIATE','ADVANCED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (correct BETWEEN 0 AND total),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON placement_results (tenant_id, user_id, created_at DESC);
CALL app.rls_result('placement_results');

-- ---------------------------------------------------------------------------
-- SIMULACROS: una evaluación MOCK_EXAM con áreas, puntaje y acceso propios
-- ---------------------------------------------------------------------------
-- Los simulacros oficiales usan exam_profiles (reglamento con fuente); los que arma la institución usan mock_exams.
DO $$ DECLARE c text; BEGIN
  SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid = 'assessments'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%MOCK_EXAM%exam_profile_id IS NOT NULL%';
  EXECUTE format('ALTER TABLE assessments DROP CONSTRAINT %I', c); END $$;
ALTER TABLE assessments ALTER COLUMN bank_id DROP NOT NULL,
    ADD CHECK (bank_id IS NOT NULL OR mode = 'MOCK_EXAM');                  -- un simulacro junta preguntas de varios bancos
CREATE TABLE mock_exams (
    tenant_id UUID NOT NULL,
    assessment_id UUID NOT NULL,
    instructions VARCHAR(300) NOT NULL DEFAULT '',
    wrong_points NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (wrong_points >= 0),  -- se resta por error; en blanco nunca resta
    min_score NUMERIC(9,2) NULL CHECK (min_score >= 0),
    access VARCHAR(4) NOT NULL DEFAULT 'ALL' CHECK (access IN ('ALL','PLAN','PAID')),
    price NUMERIC(10,2) NULL CHECK (price > 0),
    solutions VARCHAR(9) NOT NULL DEFAULT 'ON_CLOSE' CHECK (solutions IN ('ON_SUBMIT','ON_CLOSE','NEVER')),
    show_rank BOOLEAN NOT NULL DEFAULT FALSE,
    opens_at TIMESTAMPTZ NULL,
    closes_at TIMESTAMPTZ NULL,
    PRIMARY KEY (tenant_id, assessment_id),
    CHECK ((access = 'PAID') = (price IS NOT NULL)),
    CHECK (num_nonnulls(opens_at, closes_at) IN (0, 2) AND (closes_at IS NULL OR closes_at > opens_at)),
    CHECK (solutions <> 'ON_CLOSE' OR closes_at IS NOT NULL),
    FOREIGN KEY (tenant_id, assessment_id) REFERENCES assessments (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_tenant('mock_exams');
CREATE TABLE mock_exam_areas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    assessment_id UUID NOT NULL,
    position SMALLINT NOT NULL,
    name VARCHAR(40) NOT NULL CHECK (btrim(name) <> ''),
    bank_id UUID NULL,                                    -- al azar desde este banco; vacío = preguntas elegidas (assessment_items)
    level_mix VARCHAR(12) NOT NULL DEFAULT 'MIXED' CHECK (level_mix IN ('BASIC','INTERMEDIATE','ADVANCED','MIXED')),
    question_count SMALLINT NOT NULL CHECK (question_count BETWEEN 1 AND 200),
    points_each NUMERIC(6,2) NOT NULL DEFAULT 1 CHECK (points_each > 0),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, assessment_id, position) DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY (tenant_id, assessment_id) REFERENCES mock_exams (tenant_id, assessment_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, bank_id) REFERENCES question_banks (tenant_id, id)
);
CALL app.rls_tenant('mock_exam_areas');
CREATE TABLE mock_area_results (
    tenant_id UUID NOT NULL,
    submission_id UUID NOT NULL,
    area_id UUID NOT NULL,
    user_id UUID NOT NULL,
    correct SMALLINT NOT NULL, wrong SMALLINT NOT NULL, blank SMALLINT NOT NULL,
    points NUMERIC(9,3) NOT NULL,
    PRIMARY KEY (tenant_id, submission_id, area_id),
    CHECK (least(correct, wrong, blank) >= 0),
    FOREIGN KEY (tenant_id, submission_id, user_id) REFERENCES submissions (tenant_id, id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, area_id) REFERENCES mock_exam_areas (tenant_id, id)
);
CALL app.rls_result('mock_area_results');

-- Se publica completo, y con intentos ya no cambia: se duplica. Así nadie compara notas de dos exámenes distintos.
CREATE FUNCTION app.mock_ready() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.mode = 'MOCK_EXAM' AND NEW.status = 'PUBLISHED' AND NEW.exam_profile_id IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM mock_exam_areas a WHERE a.tenant_id = NEW.tenant_id AND a.assessment_id = NEW.id) THEN
      RAISE EXCEPTION 'Agrega al menos un área con preguntas' USING ERRCODE = 'restrict_violation'; END IF;
    IF EXISTS (SELECT 1 FROM mock_exam_areas a WHERE a.tenant_id = NEW.tenant_id AND a.assessment_id = NEW.id AND a.bank_id IS NULL
                  AND a.question_count <> (SELECT count(*) FROM assessment_items i WHERE i.tenant_id = a.tenant_id AND i.assessment_id = a.assessment_id AND i.area_code = a.id::text)) THEN
      RAISE EXCEPTION 'Hay un área con menos preguntas de las que anuncia' USING ERRCODE = 'restrict_violation'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER mock_ready BEFORE INSERT OR UPDATE OF status, mode ON assessments FOR EACH ROW EXECUTE FUNCTION app.mock_ready();
CREATE FUNCTION app.mock_frozen() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE r record;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  IF EXISTS (SELECT 1 FROM submissions s WHERE s.tenant_id = r.tenant_id AND s.assessment_id = r.assessment_id) THEN
    RAISE EXCEPTION 'Este simulacro ya tiene intentos: duplícalo para cambiar sus áreas' USING ERRCODE = 'restrict_violation'; END IF;
  RETURN r;
END $$;
CREATE TRIGGER mock_frozen BEFORE INSERT OR UPDATE OR DELETE ON mock_exam_areas FOR EACH ROW EXECUTE FUNCTION app.mock_frozen();

-- La única respuesta a «¿puede dar este simulacro ahora?»
CREATE FUNCTION app.mock_open(u uuid, p_assessment uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE WHEN NOT (u = app.user_id() OR app.is_staff()) THEN false ELSE coalesce((
    SELECT a.status = 'PUBLISHED' AND (m.opens_at IS NULL OR now() BETWEEN m.opens_at AND m.closes_at)
       AND (m.access = 'ALL'
         OR (m.access = 'PLAN' AND EXISTS (SELECT 1 FROM student_subscriptions s JOIN learner_plans p ON p.tenant_id = s.tenant_id AND p.id = s.learner_plan_id
               WHERE s.tenant_id = m.tenant_id AND s.user_id = u AND p.includes_mock_exams AND s.status IN ('ACTIVE','PAST_DUE') AND now() < s.current_period_end + interval '3 days'))
         OR (m.access = 'PAID' AND EXISTS (SELECT 1 FROM item_grants g WHERE g.tenant_id = m.tenant_id AND g.user_id = u AND g.assessment_id = m.assessment_id AND g.revoked_at IS NULL)))
      FROM mock_exams m JOIN assessments a ON a.tenant_id = m.tenant_id AND a.id = m.assessment_id
     WHERE m.tenant_id = app.tenant_id() AND m.assessment_id = p_assessment), false) END $$;

-- Nadie empieza un tema cerrado ni un simulacro sin acceso, aunque llame directo a la API
CREATE FUNCTION app.must_be_open() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE s uuid;
BEGIN
  SELECT c.section_id INTO s FROM assessments e JOIN course_activities c ON c.tenant_id = e.tenant_id AND c.id = e.course_activity_id
    JOIN course_topics t ON t.tenant_id = c.tenant_id AND t.section_id = c.section_id WHERE e.tenant_id = NEW.tenant_id AND e.id = NEW.assessment_id;
  IF s IS NOT NULL AND NOT app.topic_open(NEW.user_id, s) THEN
    RAISE EXCEPTION 'Ese tema todavía no se abre' USING ERRCODE = 'restrict_violation'; END IF;
  IF EXISTS (SELECT 1 FROM mock_exams m WHERE m.tenant_id = NEW.tenant_id AND m.assessment_id = NEW.assessment_id) AND NOT app.mock_open(NEW.user_id, NEW.assessment_id) THEN
    RAISE EXCEPTION 'Ese simulacro no está abierto para ti' USING ERRCODE = 'restrict_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER must_be_open BEFORE INSERT ON submissions FOR EACH ROW WHEN (NEW.assessment_id IS NOT NULL) EXECUTE FUNCTION app.must_be_open();

-- Puesto: cada persona recibe el suyo y el total. Nunca la lista de los demás.
CREATE FUNCTION app.mock_rank(p_assessment uuid) RETURNS TABLE (place bigint, takers bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH b AS (SELECT user_id, max(official_score) AS m FROM submissions WHERE tenant_id = app.tenant_id() AND assessment_id = p_assessment AND status = 'FINISHED' AND official_score IS NOT NULL GROUP BY user_id),
       r AS (SELECT user_id, rank() OVER (ORDER BY m DESC) AS pl, count(*) OVER () AS n FROM b)
  SELECT pl, n FROM r WHERE user_id = app.user_id()
     AND EXISTS (SELECT 1 FROM mock_exams x WHERE x.tenant_id = app.tenant_id() AND x.assessment_id = p_assessment AND x.show_rank) $$;

-- ---------------------------------------------------------------------------
-- CRM DE CLIENTES: solo de la plataforma. Un cliente nunca lee lo que se anota de él desde su aula.
-- ---------------------------------------------------------------------------
CREATE TABLE client_records (
    tenant_id UUID PRIMARY KEY REFERENCES tenants (id),
    owner_admin_id UUID NULL REFERENCES platform_admins (id),          -- responsable
    from_lead_id UUID NULL,                                              -- prospecto del que vino, en la institución de ventas
    billing_cycle VARCHAR(7) NOT NULL DEFAULT 'MONTHLY' CHECK (billing_cycle IN ('MONTHLY','ANNUAL')),
    renews_on DATE NULL,
    tags TEXT[] NOT NULL DEFAULT '{}',
    churned_at TIMESTAMPTZ NULL,
    churn_reason VARCHAR(16) NULL CHECK (churn_reason IN ('PRICE','NOT_USED','COMPETITOR','CLOSED','MISSING_FEATURE','OTHER')),
    churn_note VARCHAR(120) NULL,
    CHECK ((churned_at IS NULL) = (churn_reason IS NULL))
);
CREATE TABLE client_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES client_records (tenant_id),
    full_name VARCHAR(150) NOT NULL CHECK (btrim(full_name) <> ''),
    position VARCHAR(80) NULL, email CITEXT NULL, phone VARCHAR(30) NULL,
    CHECK (num_nonnulls(email, phone) > 0)
);
CREATE TABLE client_activities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES client_records (tenant_id),
    kind VARCHAR(8) NOT NULL CHECK (kind IN ('CALL','MEETING','EMAIL','WHATSAPP','NOTE','SYSTEM')),
    body VARCHAR(2000) NOT NULL CHECK (btrim(body) <> ''),
    admin_id UUID NULL REFERENCES platform_admins (id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (kind = 'SYSTEM' OR admin_id IS NOT NULL)
);
CREATE INDEX ON client_activities (tenant_id, created_at DESC);
CREATE TABLE client_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES client_records (tenant_id),
    title VARCHAR(90) NOT NULL CHECK (btrim(title) <> ''),
    due_at TIMESTAMPTZ NOT NULL,
    assigned_to UUID NULL REFERENCES platform_admins (id),
    playbook_step VARCHAR(24) NULL,                                     -- tareas automáticas de los primeros 30 días
    done_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, playbook_step)
);
CREATE INDEX ON client_tasks (due_at) WHERE done_at IS NULL;
CREATE TABLE client_usage_daily (                                        -- cifras, sin nombres de alumnos
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    day DATE NOT NULL,
    learners INTEGER NOT NULL CHECK (learners >= 0),
    active_30d INTEGER NOT NULL CHECK (active_30d BETWEEN 0 AND learners),
    storage_mb BIGINT NOT NULL DEFAULT 0, ai_credits INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (tenant_id, day)
);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['client_records','client_contacts','client_activities','client_tasks','client_usage_daily'] LOOP
    EXECUTE format('CALL app.rls_system(%L)', t);
    EXECUTE format('REVOKE ALL ON %I FROM nexo_app', t);
  END LOOP; END $$;

-- ---------------------------------------------------------------------------
-- INGRESO DE LOS NIÑOS: tablet abierta por la maestra, tarjeta con código, equipo de la casa
-- ---------------------------------------------------------------------------
CREATE TABLE classroom_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    classroom_id UUID NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    opened_by UUID NOT NULL,                              -- la maestra que la abrió
    opened_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,                      -- hora de salida
    closed_at TIMESTAMPTZ NULL,
    CHECK (expires_at > opened_at AND expires_at <= opened_at + interval '12 hours'),
    FOREIGN KEY (tenant_id, classroom_id) REFERENCES classrooms (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, opened_by) REFERENCES users (tenant_id, id)
);
CREATE TABLE kid_badges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    code_hash CHAR(64) NOT NULL UNIQUE,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at TIMESTAMPTZ NULL,
    FOREIGN KEY (tenant_id, user_id) REFERENCES kid_profiles (tenant_id, user_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX one_live_badge ON kid_badges (tenant_id, user_id) WHERE revoked_at IS NULL;
CREATE TABLE kid_home_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    guardian_user_id UUID NOT NULL,
    invite_hash CHAR(64) NOT NULL UNIQUE,
    invite_expires_at TIMESTAMPTZ NOT NULL,
    token_hash CHAR(64) NULL UNIQUE,                      -- al abrir el enlace por primera vez
    linked_at TIMESTAMPTZ NULL,
    revoked_at TIMESTAMPTZ NULL,
    CHECK ((token_hash IS NULL) = (linked_at IS NULL)),
    FOREIGN KEY (tenant_id, user_id) REFERENCES kid_profiles (tenant_id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, guardian_user_id, user_id) REFERENCES guardian_links (tenant_id, guardian_user_id, student_user_id) ON DELETE CASCADE
);
CALL app.rls_system('classroom_devices'); CALL app.rls_system('kid_badges'); CALL app.rls_system('kid_home_devices');

-- Los niños que una tablet abierta puede mostrar: apodo y dibujo. Sin tablet abierta, nada.
CREATE FUNCTION app.device_kids(p_tenant uuid, p_device_hash text) RETURNS TABLE (user_id uuid, nickname varchar, picture_code varchar)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT k.user_id, k.nickname, l.picture_code FROM classroom_devices d
    JOIN classroom_members m ON m.tenant_id = d.tenant_id AND m.classroom_id = d.classroom_id AND m.left_at IS NULL
    JOIN kid_profiles k ON k.tenant_id = m.tenant_id AND k.user_id = m.user_id
    LEFT JOIN kid_login_cards l ON l.tenant_id = k.tenant_id AND l.user_id = k.user_id
   WHERE d.tenant_id = p_tenant AND d.token_hash = p_device_hash AND d.closed_at IS NULL AND d.expires_at > now() $$;
-- La tarjeta sirve solo en una tablet abierta de su propia aula
CREATE FUNCTION app.kid_from_badge(p_tenant uuid, p_device_hash text, p_code_hash text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT b.user_id FROM kid_badges b JOIN app.device_kids(p_tenant, p_device_hash) k ON k.user_id = b.user_id
   WHERE b.tenant_id = p_tenant AND b.code_hash = p_code_hash AND b.revoked_at IS NULL $$;
CREATE FUNCTION app.kid_from_home(p_tenant uuid, p_token_hash text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT user_id FROM kid_home_devices WHERE tenant_id = p_tenant AND token_hash = p_token_hash AND revoked_at IS NULL $$;

RESET ROLE;
GRANT CREATE ON SCHEMA app TO nexo_platform;
DO $$ DECLARE f regprocedure; BEGIN
  FOREACH f IN ARRAY ARRAY['app.owns_course(uuid,uuid)','app.topic_open(uuid,uuid)','app.mock_open(uuid,uuid)','app.mock_rank(uuid)','app.device_kids(uuid,text)','app.kid_from_badge(uuid,text,text)','app.kid_from_home(uuid,text)']::regprocedure[] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO nexo_app', f);
    EXECUTE format('ALTER FUNCTION %s OWNER TO nexo_platform', f);
  END LOOP; END $$;
ALTER FUNCTION app.must_be_open() OWNER TO nexo_platform;
ALTER FUNCTION app.mock_frozen() OWNER TO nexo_platform;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
-- ¿es dueño del curso? se pregunta solo a través de topic_open
REVOKE EXECUTE ON FUNCTION app.owns_course(uuid, uuid) FROM nexo_app;
