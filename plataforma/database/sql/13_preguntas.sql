-- Banco de preguntas y actividades dentro de un curso.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- TEXTO SIMPLE, NUNCA HTML: igual que en los cursos -----
ALTER TABLE skills RENAME COLUMN concept_html TO concept_text;
ALTER TABLE skills
    ALTER COLUMN concept_text SET DEFAULT '',
    ALTER COLUMN complexity_level SET DEFAULT 1,  -- el nivel que cuenta es el de cada pregunta
    ADD COLUMN created_by UUID NULL,
    ADD CHECK (btrim(title) <> ''), ADD CHECK (btrim(unit_title) <> ''), ADD CHECK (length(concept_text) <= 10000),
    ADD UNIQUE (tenant_id, bank_id, unit_title, title),
    ADD FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id);
ALTER TABLE question_version_secrets RENAME COLUMN explanation_html TO explanation_text;

-- Un banco general por institución y uno por curso (este ya estaba). Se crean solos cuando hacen falta.
CREATE UNIQUE INDEX one_general_bank ON question_banks (tenant_id) WHERE course_id IS NULL;

-- ----- UN ALUMNO NO LEE EL BANCO -----
-- Ni siquiera los enunciados: ahí están las preguntas de un examen que todavía no rinde.
-- Las que le tocan se las entrega el servidor.
DROP POLICY q_sel ON questions;
DROP POLICY t_sel ON question_versions;
CREATE POLICY t_sel ON question_versions FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_staff());

-- ----- LOS 9 TIPOS QUE YA TIENEN FORMULARIO -----
UPDATE question_kinds SET has_builder = TRUE
 WHERE code IN ('single','tf','multi','match','order','drag_words','essay','numeric','short_text');

-- ----- ACTIVIDAD: preguntas del banco dentro de una sección del curso -----
ALTER TABLE course_resources DROP CONSTRAINT course_resources_type_check,
    ADD CONSTRAINT course_resources_type_check CHECK (type IN ('DOCUMENT','TEXT','LINK','LABEL','FOLDER','AUDIO','BOOK','ACTIVITY'));

CREATE TABLE resource_questions (
    tenant_id UUID NOT NULL,
    resource_id UUID NOT NULL,
    question_id UUID NOT NULL,
    position SMALLINT NOT NULL,
    PRIMARY KEY (tenant_id, resource_id, question_id),
    FOREIGN KEY (tenant_id, resource_id) REFERENCES course_resources (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, question_id) REFERENCES questions (tenant_id, id)
);
CREATE INDEX ON resource_questions (tenant_id, question_id);
CALL app.rls_staff('resource_questions');

-- Una pregunta propia de un curso no entra en la actividad de otro
CREATE FUNCTION app.same_course_activity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE qc uuid := app.question_course(NEW.question_id);
BEGIN
  IF qc IS NOT NULL AND NOT EXISTS (SELECT 1 FROM course_resources r WHERE r.tenant_id = NEW.tenant_id AND r.id = NEW.resource_id AND r.course_id = qc) THEN
    RAISE EXCEPTION 'La pregunta pertenece a otro curso' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER same_course BEFORE INSERT OR UPDATE ON resource_questions FOR EACH ROW EXECUTE FUNCTION app.same_course_activity();

-- El intento sabe a qué elemento del curso responde. Sin clave foránea al elemento: el docente puede quitarlo
-- del borrador y el intento se conserva, igual que el avance.
ALTER TABLE submissions
    ADD COLUMN course_id UUID NULL,
    ADD COLUMN course_item_id UUID NULL,
    ADD CHECK ((course_id IS NULL) = (course_item_id IS NULL)),
    ADD FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id);
CREATE UNIQUE INDEX one_item_attempt ON submissions (tenant_id, user_id, course_item_id, attempt_number) WHERE course_item_id IS NOT NULL;
CREATE INDEX ON submissions (tenant_id, course_id, course_item_id) WHERE course_item_id IS NOT NULL;

-- Una respuesta abierta no es correcta ni incorrecta hasta que la califica el docente
ALTER TABLE submission_answers ALTER COLUMN is_correct DROP NOT NULL, ALTER COLUMN points_obtained DROP NOT NULL,
    ADD CHECK ((is_correct IS NULL) = (points_obtained IS NULL));
