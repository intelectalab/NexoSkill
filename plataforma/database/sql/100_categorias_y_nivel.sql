-- Categorías dentro de categorías, el nivel que ya no es obligatorio, y poder deshacer una importación.
-- En el código una categoría es un «skill»: el nombre de la tabla no cambia.
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE skills NO FORCE ROW LEVEL SECURITY;

-- ----- EL ÁRBOL -----
ALTER TABLE skills
    ADD COLUMN parent_id UUID NULL,
    ADD CHECK (parent_id <> id),
    ADD FOREIGN KEY (tenant_id, parent_id) REFERENCES skills (tenant_id, id);
ALTER TABLE skills DROP CONSTRAINT skills_tenant_id_bank_id_unit_title_title_key;

-- Al borrar un curso se anteponía su nombre aunque la unidad ya se llamara igual: «Física: Física»
UPDATE skills k SET unit_title = (regexp_match(k.unit_title, '^(.+): \1$'))[1]
 WHERE k.unit_title ~ '^(.+): \1$'
   AND NOT EXISTS (SELECT 1 FROM skills o WHERE o.tenant_id = k.tenant_id AND o.bank_id = k.bank_id AND o.title = k.title AND o.unit_title = (regexp_match(k.unit_title, '^(.+): \1$'))[1]);

-- Cada materia o unidad pasa a ser una categoría madre. unit_title queda como el nombre de la primera de su rama:
-- así las pantallas que muestran «unidad · tema» siguen igual.
INSERT INTO skills (tenant_id, bank_id, unit_title, title, order_index)
SELECT tenant_id, bank_id, unit_title, unit_title, min(order_index) FROM skills s
 WHERE NOT EXISTS (SELECT 1 FROM skills r WHERE r.tenant_id = s.tenant_id AND r.bank_id = s.bank_id AND r.unit_title = s.unit_title AND r.title = s.unit_title)
 GROUP BY tenant_id, bank_id, unit_title;
UPDATE skills s SET parent_id = r.id FROM skills r
 WHERE r.tenant_id = s.tenant_id AND r.bank_id = s.bank_id AND r.unit_title = s.unit_title AND r.title = r.unit_title AND s.id <> r.id;
CREATE UNIQUE INDEX skills_one_name ON skills (tenant_id, bank_id, parent_id, title) NULLS NOT DISTINCT;
CREATE INDEX ON skills (tenant_id, parent_id);

-- ----- EL NIVEL, SOLO PARA QUIEN LO USA -----
-- Sin nivel no sale en «Practicar por niveles» ni en los retos; en un examen, sí.
ALTER TABLE questions ALTER COLUMN complexity_level DROP NOT NULL;

-- ----- QUÉ TRAJO CADA IMPORTACIÓN -----
CREATE TABLE question_imports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    bank_id UUID NOT NULL,
    user_id UUID NULL,
    name VARCHAR(200) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, bank_id) REFERENCES question_banks (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE SET NULL (user_id)
);
CREATE INDEX ON question_imports (tenant_id, bank_id, created_at);
CALL app.rls_staff('question_imports');
ALTER TABLE questions ADD COLUMN import_id UUID NULL, ADD FOREIGN KEY (tenant_id, import_id) REFERENCES question_imports (tenant_id, id) ON DELETE SET NULL (import_id);
ALTER TABLE skills ADD COLUMN import_id UUID NULL, ADD FOREIGN KEY (tenant_id, import_id) REFERENCES question_imports (tenant_id, id) ON DELETE SET NULL (import_id);
CREATE INDEX ON questions (tenant_id, import_id) WHERE import_id IS NOT NULL;
CREATE INDEX ON skills (tenant_id, import_id) WHERE import_id IS NOT NULL;
ALTER TABLE skills FORCE ROW LEVEL SECURITY;

-- Una versión publicada no se cambia ni se borra, salvo al deshacer la importación que la trajo.
CREATE OR REPLACE FUNCTION app.block_frozen_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.undoing_import', true) = 'on' THEN RETURN OLD; END IF;
  IF TG_TABLE_NAME = 'question_versions' THEN
    IF OLD.is_frozen THEN RAISE EXCEPTION 'VERSION_FROZEN: la versión % está publicada; crea una nueva', OLD.id USING ERRCODE='restrict_violation'; END IF;
  ELSIF EXISTS (SELECT 1 FROM public.question_versions v WHERE v.tenant_id = OLD.tenant_id AND v.id = OLD.question_version_id AND v.is_frozen) THEN
    RAISE EXCEPTION 'VERSION_FROZEN: la clave de la versión % está publicada', OLD.question_version_id USING ERRCODE='restrict_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

-- Se lleva las preguntas y las categorías que trajo. La que ya se usó se queda, y con ella su categoría.
CREATE FUNCTION app.undo_import(p_import uuid, OUT gone int, OUT kept int) LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
    v_before TEXT := current_setting('app.bypass_rls', true);
    v_tenant uuid := app.tenant_id();
    q RECORD;
    v_moved int;
BEGIN
    gone := 0; kept := 0;
    IF v_tenant IS NULL OR NOT app.is_staff() THEN RAISE EXCEPTION 'No puedes deshacer una importación' USING ERRCODE = 'insufficient_privilege'; END IF;
    PERFORM set_config('app.bypass_rls', 'on', true);
    PERFORM set_config('app.undoing_import', 'on', true);
    PERFORM 1 FROM question_imports WHERE tenant_id = v_tenant AND id = p_import FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'IMPORT_MISSING'; END IF;
    FOR q IN SELECT id FROM questions WHERE tenant_id = v_tenant AND import_id = p_import LOOP
        IF EXISTS (SELECT 1 FROM mock_area_questions WHERE tenant_id = v_tenant AND question_id = q.id)
           OR EXISTS (SELECT 1 FROM course_activities WHERE tenant_id = v_tenant AND type = 'VIDEO' AND settings_json->'pauses' @> jsonb_build_array(jsonb_build_object('question_id', q.id)))
           OR EXISTS (SELECT 1 FROM courses c JOIN course_versions v ON v.tenant_id = c.tenant_id AND v.id = c.published_version_id
                       WHERE c.tenant_id = v_tenant AND strpos(v.snapshot::text, q.id::text) > 0) THEN
            kept := kept + 1;
            CONTINUE;
        END IF;
        BEGIN
            UPDATE questions SET status = 'DRAFT', current_version_id = NULL WHERE tenant_id = v_tenant AND id = q.id;
            DELETE FROM question_versions WHERE tenant_id = v_tenant AND question_id = q.id;
            DELETE FROM questions WHERE tenant_id = v_tenant AND id = q.id;
            gone := gone + 1;
        EXCEPTION WHEN foreign_key_violation THEN
            kept := kept + 1;
        END;
    END LOOP;
    -- De las hojas hacia arriba, solo las que quedaron vacías
    LOOP
        DELETE FROM skills s WHERE s.tenant_id = v_tenant AND s.import_id = p_import
           AND NOT EXISTS (SELECT 1 FROM questions x WHERE x.tenant_id = v_tenant AND x.skill_id = s.id)
           AND NOT EXISTS (SELECT 1 FROM skills c WHERE c.tenant_id = v_tenant AND c.parent_id = s.id);
        GET DIAGNOSTICS v_moved = ROW_COUNT;
        EXIT WHEN v_moved = 0;
    END LOOP;
    DELETE FROM question_imports WHERE tenant_id = v_tenant AND id = p_import;
    PERFORM set_config('app.undoing_import', '', true);
    PERFORM set_config('app.bypass_rls', coalesce(v_before, ''), true);
END $$;
REVOKE ALL ON FUNCTION app.undo_import(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.undo_import(uuid) TO nexo_app;

-- Igual que antes, con las categorías en árbol y sin repetir el nombre del curso.
CREATE OR REPLACE FUNCTION app.delete_course(p_course uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
    v_before TEXT := current_setting('app.bypass_rls', true);
    v_tenant uuid := app.tenant_id();
    v_title TEXT;
    v_bank uuid;
    v_general uuid;
    v_root uuid;
    v_works uuid[];
    v_answers uuid[];
BEGIN
    IF v_tenant IS NULL OR NOT app.is_staff() THEN RAISE EXCEPTION 'No puedes eliminar cursos' USING ERRCODE = 'insufficient_privilege'; END IF;
    PERFORM set_config('app.bypass_rls', 'on', true);
    SELECT title INTO v_title FROM courses WHERE tenant_id = v_tenant AND id = p_course FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'COURSE_MISSING'; END IF;
    IF EXISTS (SELECT 1 FROM certificates WHERE tenant_id = v_tenant AND course_id = p_course) THEN RAISE EXCEPTION 'COURSE_CERTIFIED'; END IF;
    IF EXISTS (SELECT 1 FROM sales_order_items WHERE tenant_id = v_tenant AND course_id = p_course)
       OR EXISTS (SELECT 1 FROM sales_company_items WHERE tenant_id = v_tenant AND course_id = p_course)
       OR EXISTS (SELECT 1 FROM sales_subscription_courses WHERE tenant_id = v_tenant AND course_id = p_course) THEN RAISE EXCEPTION 'COURSE_SOLD'; END IF;

    SELECT array_agg(id) INTO v_works FROM assessments WHERE tenant_id = v_tenant AND course_activity_id IN (SELECT id FROM course_activities WHERE tenant_id = v_tenant AND course_id = p_course);
    SELECT array_agg(id) INTO v_answers FROM submissions WHERE tenant_id = v_tenant AND (course_id = p_course OR assessment_id = ANY (v_works)
        OR mock_exam_id IN (SELECT id FROM mock_exams WHERE tenant_id = v_tenant AND course_id = p_course));
    -- Lo que falló aquí sale de su cuaderno de errores: ya no hay respuesta que volver a mirar
    DELETE FROM error_notebook_entries e USING submission_items i WHERE e.tenant_id = v_tenant AND i.tenant_id = v_tenant AND i.id = e.last_wrong_item_id AND i.submission_id = ANY (v_answers);
    DELETE FROM grade_overrides WHERE tenant_id = v_tenant AND submission_id = ANY (v_answers);
    DELETE FROM submissions WHERE tenant_id = v_tenant AND id = ANY (v_answers);
    DELETE FROM gradebook_overrides WHERE tenant_id = v_tenant AND course_id = p_course;
    DELETE FROM task_submissions WHERE tenant_id = v_tenant AND course_id = p_course;
    DELETE FROM assessment_assignments WHERE tenant_id = v_tenant AND assessment_id = ANY (v_works);
    DELETE FROM assessments WHERE tenant_id = v_tenant AND id = ANY (v_works);
    DELETE FROM attendance_sheets WHERE tenant_id = v_tenant AND course_id = p_course;
    DELETE FROM enrollments WHERE tenant_id = v_tenant AND course_id = p_course;
    DELETE FROM course_editions WHERE tenant_id = v_tenant AND course_id = p_course;

    SELECT id INTO v_bank FROM question_banks WHERE tenant_id = v_tenant AND course_id = p_course;
    IF FOUND THEN
        INSERT INTO question_banks (tenant_id, course_id, title, status) VALUES (v_tenant, NULL, 'Banco general', 'PUBLISHED') ON CONFLICT DO NOTHING;
        SELECT id INTO v_general FROM question_banks WHERE tenant_id = v_tenant AND course_id IS NULL;
        IF EXISTS (SELECT 1 FROM skills WHERE tenant_id = v_tenant AND bank_id = v_bank) THEN
            -- Quedan juntas bajo el nombre del curso. Si ya tenían una categoría con ese nombre, es esa: no se repite.
            SELECT id INTO v_root FROM skills WHERE tenant_id = v_tenant AND bank_id = v_bank AND parent_id IS NULL AND title = left(v_title, 150);
            IF v_root IS NULL THEN
                INSERT INTO skills (tenant_id, bank_id, unit_title, title) VALUES (v_tenant, v_bank, left(v_title, 150), left(v_title, 150)) RETURNING id INTO v_root;
            END IF;
            UPDATE skills k SET parent_id = v_root, title = CASE WHEN EXISTS (SELECT 1 FROM skills o WHERE o.tenant_id = v_tenant AND o.parent_id = v_root AND o.title = k.title)
                THEN left(k.title, 140) || ' ' || left(k.id::text, 6) ELSE k.title END
             WHERE k.tenant_id = v_tenant AND k.bank_id = v_bank AND k.parent_id IS NULL AND k.id <> v_root;
            UPDATE skills k SET title = left(k.title, 140) || ' ' || left(k.id::text, 6)
             WHERE k.id = v_root AND EXISTS (SELECT 1 FROM skills o WHERE o.tenant_id = v_tenant AND o.bank_id = v_general AND o.parent_id IS NULL AND o.title = k.title);
            UPDATE skills SET bank_id = v_general, unit_title = (SELECT title FROM skills WHERE id = v_root) WHERE tenant_id = v_tenant AND bank_id = v_bank;
        END IF;
        UPDATE assessments SET bank_id = v_general WHERE tenant_id = v_tenant AND bank_id = v_bank;
        DELETE FROM question_banks WHERE tenant_id = v_tenant AND id = v_bank;
    END IF;
    UPDATE courses SET published_version_id = NULL, status = 'DRAFT' WHERE tenant_id = v_tenant AND id = p_course;
    DELETE FROM courses WHERE tenant_id = v_tenant AND id = p_course;
    PERFORM set_config('app.bypass_rls', coalesce(v_before, ''), true);
END $$;
