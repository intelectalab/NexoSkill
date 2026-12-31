-- Una persona puede ser alumna y también del personal: docente en un curso y alumna en otro.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Hasta aquí este índice dejaba un solo rol por persona. Quien ya tiene uno se queda igual: nadie recibe otro.
DROP INDEX one_role_per_person;
CREATE INDEX user_roles_person ON user_roles (tenant_id, user_id);

-- Lo más que cabe es uno del personal (docente o administrador) y el de alumno. La cuenta de una familia va sola.
CREATE FUNCTION app.role_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
    v_before TEXT := current_setting('app.bypass_rls', true);
    v_new TEXT;
    v_clash BOOLEAN;
BEGIN
    PERFORM set_config('app.bypass_rls', 'on', true);
    -- Dos cambios a la vez sobre la misma persona van uno detrás del otro
    PERFORM 1 FROM users WHERE tenant_id = NEW.tenant_id AND id = NEW.user_id FOR UPDATE;
    SELECT base_role INTO v_new FROM roles WHERE tenant_id = NEW.tenant_id AND id = NEW.role_id;
    SELECT EXISTS (SELECT 1 FROM user_roles x JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id
                    WHERE x.tenant_id = NEW.tenant_id AND x.user_id = NEW.user_id AND x.role_id <> NEW.role_id
                      AND (TG_OP = 'INSERT' OR x.role_id <> OLD.role_id)
                      AND ('PARENT' IN (v_new, r.base_role) OR (v_new = 'STUDENT') = (r.base_role = 'STUDENT')))
      INTO v_clash;
    PERFORM set_config('app.bypass_rls', coalesce(v_before, ''), true);
    IF v_clash THEN
        RAISE EXCEPTION 'Esos roles no van juntos en una misma persona' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER role_guard BEFORE INSERT OR UPDATE OF role_id, user_id ON user_roles FOR EACH ROW EXECUTE FUNCTION app.role_guard();

-- Igual que antes, y además: quien dicta un curso que es de todos no entra a él como alumno
CREATE OR REPLACE FUNCTION app.join_everyone_courses() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
    v_before TEXT := current_setting('app.bypass_rls', true);
BEGIN
    PERFORM set_config('app.bypass_rls', 'on', true);
    INSERT INTO enrollments (tenant_id, course_id, student_id)
        SELECT c.tenant_id, c.id, NEW.user_id FROM courses c
         WHERE c.tenant_id = NEW.tenant_id AND c.everyone
           AND EXISTS (SELECT 1 FROM roles r WHERE r.tenant_id = NEW.tenant_id AND r.id = NEW.role_id AND r.base_role = 'STUDENT')
           AND NOT EXISTS (SELECT 1 FROM course_teachers t WHERE t.tenant_id = c.tenant_id AND t.course_id = c.id AND t.user_id = NEW.user_id)
        ON CONFLICT DO NOTHING;
    PERFORM set_config('app.bypass_rls', coalesce(v_before, ''), true);
    RETURN NULL;
END $$;
