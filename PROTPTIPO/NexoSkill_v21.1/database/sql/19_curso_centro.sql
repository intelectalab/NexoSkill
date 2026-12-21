-- ============================================================================
-- 19 · EL CURSO COMO CENTRO (docs/23)
-- Dentro del curso: evaluaciones, notas, participantes y grupos, banco propio, certificado, insignias.
-- Fuera del curso: solo lo general. Este archivo agrega; no cambia datos existentes.
-- ============================================================================
SET ROLE nexo_owner;

-- Una sola forma de ver el contenido: lista por secciones con índice. Ya no hay vista de ruta.
ALTER TABLE courses DROP COLUMN layout;

-- ---------------------------------------------------------------------------
-- BANCO DEL CURSO. course_id vacío = banco general, que cualquier curso puede usar.
-- ---------------------------------------------------------------------------
ALTER TABLE question_banks
    ADD COLUMN course_id UUID NULL,
    ADD FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id),
    ADD CHECK (course_id IS NULL OR access_model <> 'ONE_TIME');          -- el banco de un curso no se vende suelto
CREATE UNIQUE INDEX one_bank_per_course ON question_banks (tenant_id, course_id) WHERE course_id IS NOT NULL;
-- Se suma a las reglas que ya tiene la tabla: quien no está en el curso no ve su banco
CREATE POLICY course_only ON question_banks AS RESTRICTIVE FOR SELECT TO nexo_app USING (course_id IS NULL OR app.in_course(course_id));

-- Preguntas del banco general que este curso eligió. No se copian: si se corrigen, se corrigen en todos.
CREATE TABLE course_bank_questions (
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    question_id UUID NOT NULL,
    added_by UUID NULL,
    added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, course_id, question_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, question_id) REFERENCES questions (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, added_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON course_bank_questions (tenant_id, question_id);
CALL app.rls_staff('course_bank_questions');

-- De qué curso es una pregunta. Vacío = general.
CREATE FUNCTION app.question_course(q uuid) RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT b.course_id FROM questions x JOIN skills s ON s.tenant_id = x.tenant_id AND s.id = x.skill_id
    JOIN question_banks b ON b.tenant_id = s.tenant_id AND b.id = s.bank_id
   WHERE x.tenant_id = app.tenant_id() AND x.id = q $$;

-- Una pregunta propia de un curso no entra en una evaluación de otro curso ni de fuera
CREATE FUNCTION app.same_course_question() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE qc uuid := app.question_course(NEW.question_id); ac uuid;
BEGIN
  IF qc IS NULL THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'course_bank_questions' THEN
    RAISE EXCEPTION 'Esa pregunta es propia de un curso: pásala primero al banco general' USING ERRCODE = 'restrict_violation';
  END IF;
  SELECT a.course_id INTO ac FROM assessments e JOIN course_activities a ON a.tenant_id = e.tenant_id AND a.id = e.course_activity_id
   WHERE e.tenant_id = NEW.tenant_id AND e.id = NEW.assessment_id;
  IF ac IS DISTINCT FROM qc THEN
    RAISE EXCEPTION 'La pregunta pertenece a otro curso' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER same_course BEFORE INSERT OR UPDATE ON assessment_items      FOR EACH ROW EXECUTE FUNCTION app.same_course_question();
CREATE TRIGGER only_general BEFORE INSERT OR UPDATE ON course_bank_questions FOR EACH ROW EXECUTE FUNCTION app.same_course_question();

-- ---------------------------------------------------------------------------
-- GRUPOS DENTRO DEL CURSO. `groups` sigue siendo la sección o el grado de la institución.
-- ---------------------------------------------------------------------------
CREATE TABLE course_teams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    name VARCHAR(80) NOT NULL CHECK (btrim(name) <> ''),
    UNIQUE (tenant_id, id, course_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX team_name_once ON course_teams (tenant_id, course_id, lower(name));
CALL app._base('course_teams');
CREATE POLICY g_sel ON course_teams FOR SELECT USING (tenant_id = app.tenant_id() AND app.in_course(course_id));
CREATE POLICY g_all ON course_teams USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

CREATE TABLE course_team_members (
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    team_id UUID NOT NULL,
    user_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, course_id, user_id),                          -- una persona, un grupo por curso
    FOREIGN KEY (tenant_id, team_id, course_id) REFERENCES course_teams (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON course_team_members (tenant_id, team_id);
CALL app._base('course_team_members');
CREATE POLICY g_sel ON course_team_members FOR SELECT USING (tenant_id = app.tenant_id() AND app.in_course(course_id));
CREATE POLICY g_all ON course_team_members USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

-- ---------------------------------------------------------------------------
-- EL CERTIFICADO SE VE EN EL CONTENIDO. La emisión no cambia: sigue en `certificates`.
-- ---------------------------------------------------------------------------
ALTER TABLE course_activities DROP CONSTRAINT course_activities_type_check;
ALTER TABLE course_activities ADD CONSTRAINT course_activities_type_check
    CHECK (type IN ('QUIZ','TASK','SURVEY','SCORM','FORUM','INTERACTIVE','PRACTICE','LIVE','VIDEO','CERTIFICATE'));
CREATE UNIQUE INDEX one_certificate_per_course ON course_activities (tenant_id, course_id) WHERE type = 'CERTIFICATE';

-- Si el certificado contara como obligatorio, nadie terminaría el curso
CREATE FUNCTION app.certificate_is_optional() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.is_required AND EXISTS (SELECT 1 FROM course_activities a WHERE a.tenant_id = NEW.tenant_id AND a.id = NEW.activity_id AND a.type = 'CERTIFICATE') THEN
    RAISE EXCEPTION 'El certificado no puede ser obligatorio' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER certificate_optional BEFORE INSERT OR UPDATE ON course_item_rules FOR EACH ROW EXECUTE FUNCTION app.certificate_is_optional();

-- Insignias de un curso. Vacío = vale para todo el campus.
ALTER TABLE badges
    ADD COLUMN course_id UUID NULL,
    ADD FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE;

-- ---------------------------------------------------------------------------
-- ACADEMIA: cada skill que se vende se estudia como un curso
-- ---------------------------------------------------------------------------
ALTER TABLE skill_products
    ADD COLUMN course_id UUID NULL,
    ADD FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id);
CREATE UNIQUE INDEX one_course_per_skill ON skill_products (tenant_id, course_id) WHERE course_id IS NOT NULL;

RESET ROLE;
