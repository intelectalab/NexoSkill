-- Practicar y Simulacros viven dentro de cada curso. Un simulacro siempre es de un curso.
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE courses DROP CONSTRAINT courses_mode_check;
ALTER TABLE courses
    ADD CONSTRAINT courses_mode_check CHECK (mode IN ('GUIDED','SELF','MOCKS')),   -- MOCKS: solo simulacros, sin clases
    ADD COLUMN has_practice BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN has_mocks BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN everyone BOOLEAN NOT NULL DEFAULT FALSE;      -- entran todos los alumnos, también los que lleguen después

-- ----- LO YA CREADO: los simulacros que eran para todos pasan a un curso «Simulacros» de la institución -----
-- Los ven los mismos alumnos. Los intentos y los puntajes no se tocan.
SET LOCAL ROLE nexo_platform;
DO $$
DECLARE
    t RECORD;
    v_course UUID;
    v_version UUID;
BEGIN
    FOR t IN SELECT tenant_id, (array_agg(created_by ORDER BY created_at, id))[1] AS author FROM mock_exams WHERE course_id IS NULL GROUP BY tenant_id LOOP
        v_course := gen_random_uuid();
        v_version := gen_random_uuid();
        INSERT INTO courses (id, tenant_id, title, mode, has_practice, everyone, created_by)
            VALUES (v_course, t.tenant_id, 'Simulacros', 'MOCKS', FALSE, TRUE, t.author);
        INSERT INTO course_versions (id, tenant_id, course_id, number, published_by, snapshot)
            VALUES (v_version, t.tenant_id, v_course, 1, t.author, jsonb_build_object(
                'course', jsonb_build_object('title', 'Simulacros', 'summary', NULL, 'sequential', FALSE, 'level', NULL, 'mode', 'MOCKS'),
                'sections', '[]'::jsonb, 'grading', '{}'::jsonb));
        UPDATE courses SET published_version_id = v_version, status = 'PUBLISHED', draft_changed_at = now() - interval '1 microsecond' WHERE id = v_course;
        -- Lo dictan los docentes que ya los armaban
        INSERT INTO course_teachers (tenant_id, course_id, user_id)
            SELECT DISTINCT m.tenant_id, v_course, m.created_by FROM mock_exams m
              JOIN user_roles x ON x.tenant_id = m.tenant_id AND x.user_id = m.created_by
              JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id AND r.base_role = 'TEACHER'
             WHERE m.tenant_id = t.tenant_id AND m.course_id IS NULL;
        INSERT INTO enrollments (tenant_id, course_id, student_id)
            SELECT x.tenant_id, v_course, x.user_id FROM user_roles x JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id
             WHERE x.tenant_id = t.tenant_id AND r.base_role = 'STUDENT';
        UPDATE mock_exams SET course_id = v_course WHERE tenant_id = t.tenant_id AND course_id IS NULL;
    END LOOP;
END $$;
RESET ROLE;

ALTER TABLE mock_exams ALTER COLUMN course_id SET NOT NULL;

-- Quien recibe el rol de alumno entra a los cursos que son de todos
CREATE FUNCTION app.join_everyone_courses() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
    v_before TEXT := current_setting('app.bypass_rls', true);
BEGIN
    PERFORM set_config('app.bypass_rls', 'on', true);
    INSERT INTO enrollments (tenant_id, course_id, student_id)
        SELECT c.tenant_id, c.id, NEW.user_id FROM courses c
         WHERE c.tenant_id = NEW.tenant_id AND c.everyone
           AND EXISTS (SELECT 1 FROM roles r WHERE r.tenant_id = NEW.tenant_id AND r.id = NEW.role_id AND r.base_role = 'STUDENT')
        ON CONFLICT DO NOTHING;
    PERFORM set_config('app.bypass_rls', coalesce(v_before, ''), true);
    RETURN NULL;
END $$;
CREATE TRIGGER join_everyone_courses AFTER INSERT ON user_roles FOR EACH ROW EXECUTE FUNCTION app.join_everyone_courses();
