-- ============================================================================
-- 15 · CAMPUS: condiciones, finalización, foros, inscripción y libro de notas (docs/18)
-- Cursos, secciones, recursos, SCORM, encuestas, matrículas, avance, avisos y certificados YA EXISTEN.
-- ============================================================================
SET ROLE nexo_owner;

ALTER TABLE course_resources  ADD UNIQUE (tenant_id, id);
ALTER TABLE course_activities ADD UNIQUE (tenant_id, id, course_id);
ALTER TABLE groups            ADD UNIQUE (tenant_id, id);

-- Tipos de actividad. QUIZ lo atiende el motor nuevo (assessments.course_activity_id).
ALTER TABLE course_activities ADD CHECK (type IN ('QUIZ','TASK','SURVEY','SCORM','FORUM','INTERACTIVE','PRACTICE','LIVE','VIDEO'));
ALTER TABLE course_activities
    ADD COLUMN settings_json JSONB NOT NULL DEFAULT '{}';   -- PRACTICE: {"skill_id","level"} · INTERACTIVE: {"assessment_id"} · LIVE: {"class_session_id"} · FORUM: {"prompt"}

ALTER TABLE courses
    ADD COLUMN layout VARCHAR(5) NOT NULL DEFAULT 'ROUTE' CHECK (layout IN ('ROUTE','LIST')),
    ADD COLUMN grade_scale_id UUID NULL,
    ADD COLUMN self_enroll BOOLEAN NOT NULL DEFAULT FALSE,
    ADD FOREIGN KEY (tenant_id, grade_scale_id) REFERENCES grade_scales (tenant_id, id);

-- Cómo se calcula la nota del curso (docs/18 §5). El peso de cada evaluación ya existe: course_activities.weight
ALTER TABLE courses
    ADD COLUMN grading_mode VARCHAR(7) NOT NULL DEFAULT 'SINGLE' CHECK (grading_mode IN ('SINGLE','GROUPED')),
    ADD COLUMN pending_as VARCHAR(7) NOT NULL DEFAULT 'EXCLUDE' CHECK (pending_as IN ('EXCLUDE','ZERO')),   -- solo durante el curso; al cerrar, siempre cero
    ADD COLUMN round_final BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN substitute_rule VARCHAR(6) NULL CHECK (substitute_rule IN ('LOWEST','FIXED'));   -- NULL = la de la institución

CREATE TABLE grade_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    name VARCHAR(80) NOT NULL,
    weight NUMERIC(7,2) NOT NULL DEFAULT 0 CHECK (weight BETWEEN 0 AND 1000),
    drop_lowest SMALLINT NOT NULL DEFAULT 0 CHECK (drop_lowest BETWEEN 0 AND 5),
    position SMALLINT NOT NULL DEFAULT 0,
    UNIQUE (tenant_id, id, course_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON grade_groups (tenant_id, course_id);
CALL app.rls_tenant('grade_groups');

ALTER TABLE course_activities
    ADD COLUMN grade_group_id UUID NULL,
    ADD COLUMN is_substitute BOOLEAN NOT NULL DEFAULT FALSE,   -- sustitutorio: reemplaza otra nota si la supera
    ADD COLUMN replaces_activity_id UUID NULL,                 -- a cuál, cuando la regla es FIXED
    ADD CHECK (replaces_activity_id IS NULL OR (is_substitute AND replaces_activity_id <> id)),
    ADD FOREIGN KEY (tenant_id, replaces_activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE SET NULL (replaces_activity_id),
    ADD CHECK (weight BETWEEN 0 AND 1000),
    ADD FOREIGN KEY (tenant_id, grade_group_id, course_id) REFERENCES grade_groups (tenant_id, id, course_id);

-- La regla que vale en un curso. Úsala siempre: así, apagar el permiso del docente surte efecto de inmediato.
CREATE FUNCTION app.substitute_rule(c uuid) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN p.teachers_set_substitute THEN COALESCE(co.substitute_rule, p.substitute_rule) ELSE p.substitute_rule END
    FROM courses co JOIN tenant_profiles p ON p.tenant_id = co.tenant_id WHERE co.id = c AND co.tenant_id = app.tenant_id() $$;

-- La clave de inscripción va aparte: `courses` la puede leer cualquier alumno.
CREATE TABLE course_enroll_keys (
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    key_hash VARCHAR(255) NOT NULL,              -- Argon2id, sobre la clave en mayúsculas y sin espacios
    PRIMARY KEY (tenant_id, course_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_staff('course_enroll_keys');

-- Quien entra al grupo queda inscrito en estos cursos
CREATE TABLE course_groups (
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    group_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, course_id, group_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, group_id) REFERENCES groups (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_tenant('course_groups');

-- Cuándo se abre un elemento del curso y cuándo se da por terminado. Sin fila: visible, opcional y sin condiciones.
CREATE TABLE course_item_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    resource_id UUID NULL,
    activity_id UUID NULL,
    is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
    is_required BOOLEAN NOT NULL DEFAULT TRUE,
    completion_rule VARCHAR(8) NOT NULL DEFAULT 'VIEW' CHECK (completion_rule IN ('VIEW','MANUAL','WATCH','SUBMIT','POST','PASS')),
    min_percent NUMERIC(5,2) NULL CHECK (min_percent BETWEEN 0 AND 100),   -- solo PASS; NULL = la nota de aprobar de su escala
    available_from TIMESTAMPTZ NULL,
    available_until TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, resource_id), UNIQUE (tenant_id, activity_id),
    CHECK (num_nonnulls(resource_id, activity_id) = 1),
    CHECK (min_percent IS NULL OR completion_rule = 'PASS'),
    CHECK (available_until IS NULL OR available_from IS NULL OR available_until > available_from),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, resource_id) REFERENCES course_resources (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE
);
CREATE INDEX ON course_item_rules (tenant_id, course_id);
CALL app.rls_tenant('course_item_rules');

CREATE TABLE course_item_prerequisites (
    tenant_id UUID NOT NULL,
    rule_id UUID NOT NULL,
    required_rule_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, rule_id, required_rule_id),
    CHECK (rule_id <> required_rule_id),
    FOREIGN KEY (tenant_id, rule_id) REFERENCES course_item_rules (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, required_rule_id) REFERENCES course_item_rules (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_tenant('course_item_prerequisites');

-- Un círculo de condiciones dejaría el curso cerrado para siempre
CREATE FUNCTION app.no_prerequisite_cycle() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (WITH RECURSIVE up(id) AS (
        SELECT NEW.required_rule_id
        UNION SELECT p.required_rule_id FROM course_item_prerequisites p JOIN up ON p.rule_id = up.id AND p.tenant_id = NEW.tenant_id)
      SELECT 1 FROM up WHERE id = NEW.rule_id) THEN
    RAISE EXCEPTION 'Las condiciones forman un círculo' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER no_cycle BEFORE INSERT OR UPDATE ON course_item_prerequisites FOR EACH ROW EXECUTE FUNCTION app.no_prerequisite_cycle();

-- ---------------------------------------------------------------------------
-- FOROS: los ven y escriben el personal y los matriculados en ESE curso
-- ---------------------------------------------------------------------------
CREATE FUNCTION app.in_course(c uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT app.is_staff() OR EXISTS (SELECT 1 FROM enrollments e WHERE e.tenant_id = app.tenant_id() AND e.course_id = c
     AND e.student_id = app.user_id() AND e.status = 'ACTIVE') $$;

CREATE TABLE forum_topics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    author_id UUID NOT NULL,
    title VARCHAR(160) NULL,
    body TEXT NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 5000),
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    is_locked BOOLEAN NOT NULL DEFAULT FALSE,
    hidden_at TIMESTAMPTZ NULL,                  -- el docente oculta; no se borra
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    edited_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id, course_id),
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON forum_topics (tenant_id, activity_id, created_at DESC);

CREATE TABLE forum_posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    topic_id UUID NOT NULL,
    author_id UUID NOT NULL,
    body TEXT NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 5000),
    hidden_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    edited_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, topic_id, course_id) REFERENCES forum_topics (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON forum_posts (tenant_id, topic_id, created_at);

CREATE TABLE forum_likes (
    tenant_id UUID NOT NULL,
    topic_id UUID NOT NULL,
    course_id UUID NOT NULL,
    user_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, topic_id, user_id),
    FOREIGN KEY (tenant_id, topic_id, course_id) REFERENCES forum_topics (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id)
);

DO $$ DECLARE t text; c text; BEGIN
  FOREACH t IN ARRAY ARRAY['forum_topics','forum_posts','forum_likes'] LOOP
    c := CASE t WHEN 'forum_likes' THEN 'user_id' ELSE 'author_id' END;
    EXECUTE format('CALL app._base(%L)', t);
    EXECUTE format('CREATE POLICY f_sel ON %I FOR SELECT USING (tenant_id = app.tenant_id() AND app.in_course(course_id)%s)', t,
                   CASE t WHEN 'forum_likes' THEN '' ELSE ' AND (hidden_at IS NULL OR app.is_staff())' END);
    EXECUTE format('CREATE POLICY f_ins ON %1$I FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.in_course(course_id) AND %2$I = app.user_id())', t, c);
    EXECUTE format('CREATE POLICY f_upd ON %1$I FOR UPDATE USING (tenant_id = app.tenant_id() AND app.in_course(course_id) AND (%2$I = app.user_id() OR app.is_staff()))', t, c);
    EXECUTE format('CREATE POLICY f_del ON %1$I FOR DELETE USING (tenant_id = app.tenant_id() AND (%2$I = app.user_id() OR app.is_staff()))', t, c);
  END LOOP; END $$;

-- Lo que un alumno no puede hacer aunque la fila sea suya
CREATE FUNCTION app.forum_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF app.is_staff() THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'forum_topics' THEN
    IF TG_OP = 'INSERT' AND (NEW.is_pinned OR NEW.is_locked OR NEW.hidden_at IS NOT NULL)
       OR TG_OP = 'UPDATE' AND ((NEW.is_pinned, NEW.is_locked, NEW.author_id, NEW.activity_id) IS DISTINCT FROM (OLD.is_pinned, OLD.is_locked, OLD.author_id, OLD.activity_id) OR NEW.hidden_at IS DISTINCT FROM OLD.hidden_at OR OLD.is_locked)
    THEN RAISE EXCEPTION 'Solo el docente puede hacerlo' USING ERRCODE = 'insufficient_privilege'; END IF;
  ELSE
    IF EXISTS (SELECT 1 FROM forum_topics f WHERE f.tenant_id = NEW.tenant_id AND f.id = NEW.topic_id AND f.is_locked)
       OR NEW.hidden_at IS NOT NULL OR TG_OP = 'UPDATE' AND (NEW.author_id, NEW.topic_id) IS DISTINCT FROM (OLD.author_id, OLD.topic_id)
    THEN RAISE EXCEPTION 'El tema está cerrado' USING ERRCODE = 'insufficient_privilege'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard BEFORE INSERT OR UPDATE ON forum_topics FOR EACH ROW EXECUTE FUNCTION app.forum_guard();
CREATE TRIGGER guard BEFORE INSERT OR UPDATE ON forum_posts  FOR EACH ROW EXECUTE FUNCTION app.forum_guard();

-- ---------------------------------------------------------------------------
-- LIBRO DE NOTAS: el peso ya existe (course_activities.weight). Aquí, la nota cambiada a mano.
-- Vale la última fila. No se edita ni se borra: es el historial.
-- ---------------------------------------------------------------------------
CREATE TABLE gradebook_overrides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    student_id UUID NOT NULL,
    percent NUMERIC(5,2) NULL CHECK (percent BETWEEN 0 AND 100),   -- NULL = volver a la nota original
    grade_label VARCHAR(8) NULL,
    reason VARCHAR(300) NOT NULL CHECK (length(btrim(reason)) > 0),
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id),
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON gradebook_overrides (tenant_id, course_id, activity_id, student_id, created_at DESC);
CALL app.rls_staff('gradebook_overrides');
REVOKE UPDATE, DELETE ON gradebook_overrides FROM nexo_app, nexo_platform;

-- SCORM: los paquetes 2004 usan las mismas tablas (scorm_packages.version, scorm_attempts.cmi)

RESET ROLE;
