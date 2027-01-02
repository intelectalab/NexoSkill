-- Un mes cerrado no cambia, de quién es cada archivo se decide al subirlo, y lo que el equipo cambia para todos queda anotado.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Cuántos de los que entraron en un mes se eliminaron después. Solo el número: no dice quiénes eran.
CREATE TABLE student_months_gone (
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    month DATE NOT NULL CHECK (extract(day FROM month) = 1),
    people INTEGER NOT NULL CHECK (people > 0),
    PRIMARY KEY (tenant_id, month)
);
CALL app.rls_system('student_months_gone');

-- Lo que el equipo cambia para todas las instituciones. Solo se agrega: nadie lo edita ni lo borra
CREATE TABLE platform_audit_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_admin_id UUID NOT NULL REFERENCES platform_admins (id),
    action VARCHAR(80) NOT NULL,
    changes_json JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(changes_json) = 'object'),
    ip_address INET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON platform_audit_events (created_at DESC);
GRANT SELECT, INSERT ON platform_audit_events TO nexo_platform;

-- De quién es lo que ocupa: del alumno o su familia, o de la institución
ALTER TABLE files ADD COLUMN by_learner BOOLEAN NOT NULL DEFAULT FALSE;

GRANT CREATE ON SCHEMA app TO nexo_platform;

CREATE FUNCTION app.keep_gone_student() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  -- Si lo que se elimina es la institución entera, no hay nada que guardar
  IF EXISTS (SELECT 1 FROM tenants WHERE id = OLD.tenant_id) THEN
    INSERT INTO student_months_gone AS g (tenant_id, month, people) VALUES (OLD.tenant_id, OLD.month, 1)
      ON CONFLICT (tenant_id, month) DO UPDATE SET people = g.people + 1;
  END IF;
  RETURN NULL;
END $$;

-- En el mes que corre, un invitado cuenta mientras su enlace está abierto. En un mes cerrado cuentan todos los que entraron
CREATE OR REPLACE FUNCTION app.month_students(p_tenant UUID, p_month DATE) RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT m.user_id FROM student_months m
   WHERE m.tenant_id = p_tenant AND m.month = p_month
     AND (p_month < date_trunc('month', app.plan_today(p_tenant))::date
          OR NOT EXISTS (SELECT 1 FROM guests g JOIN guest_links l ON l.tenant_id = g.tenant_id AND l.id = g.link_id
                          WHERE g.tenant_id = m.tenant_id AND g.user_id = m.user_id AND l.closes_at <= now()))
$$;

-- El total de un mes, con quienes ya no están
CREATE FUNCTION app.month_total(p_tenant UUID, p_month DATE) RETURNS BIGINT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT (SELECT count(*) FROM app.month_students(p_tenant, p_month)) + coalesce((SELECT people FROM student_months_gone WHERE tenant_id = p_tenant AND month = p_month), 0) $$;

-- El alumno, o su familia, entrega tareas, grabaciones, constancias de pago e imágenes de lo que escribe. Lo mismo, subido por el personal, es de la institución
CREATE FUNCTION app.file_by_learner(p_tenant UUID, p_purpose TEXT, p_person UUID) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT p_person IS NOT NULL AND p_purpose IN ('task_work','exam_work','answer_recording','payment_receipt','text')
     AND NOT EXISTS (SELECT 1 FROM user_roles x JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id
                      WHERE x.tenant_id = p_tenant AND x.user_id = p_person AND r.base_role IN ('TEACHER','COORDINATOR')) $$;
CREATE FUNCTION app.file_owner() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  -- Siempre se decide aquí: una copia puede traer el valor del archivo de donde salió
  NEW.by_learner := app.file_by_learner(NEW.tenant_id, NEW.purpose, NEW.uploaded_by);
  RETURN NEW;
END $$;

-- Igual que la de 143, con dos diferencias: el mes cuenta a quienes ya no están, y el dueño de cada archivo ya está escrito en él
CREATE OR REPLACE FUNCTION app.plan_used(p_tenant UUID, p_key TEXT) RETURNS BIGINT LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  RETURN CASE
    WHEN p_key = 'STUDENTS' THEN app.month_total(p_tenant, date_trunc('month', app.plan_today(p_tenant))::date)
    WHEN p_key = 'TEACHERS' THEN (SELECT count(DISTINCT u.id) FROM users u JOIN user_roles x ON x.tenant_id = u.tenant_id AND x.user_id = u.id JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id
                                   WHERE u.tenant_id = p_tenant AND r.base_role = 'TEACHER' AND u.status IN ('ACTIVE','INVITED'))
    WHEN p_key = 'COURSES' THEN (SELECT count(*) FROM courses WHERE tenant_id = p_tenant AND status <> 'ARCHIVED')
    WHEN p_key = 'QUESTIONS' THEN (SELECT count(*) FROM questions WHERE tenant_id = p_tenant AND status <> 'ARCHIVED')
    WHEN p_key IN ('STORAGE_MB', 'STUDENT_FILES_MB') THEN (SELECT ceil(coalesce(sum(size_bytes), 0) / 1048576.0)::bigint FROM files WHERE tenant_id = p_tenant AND by_learner = (p_key = 'STUDENT_FILES_MB'))
    WHEN p_key = 'EXAM_AT_ONCE' THEN app.exam_peak(p_tenant)
  END;
END $$;

DO $$ DECLARE f regprocedure; BEGIN
  FOREACH f IN ARRAY ARRAY['app.keep_gone_student()','app.month_total(uuid,date)','app.file_by_learner(uuid,text,uuid)','app.file_owner()']::regprocedure[] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('ALTER FUNCTION %s OWNER TO nexo_platform', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION app.month_total(uuid,date) TO nexo_app;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;

-- Lo que ya estaba, con el rol de hoy. Solo se tocan las filas que cambian: las demás ya dicen que son de la institución
SELECT set_config('app.bypass_rls', 'on', true);
UPDATE files SET by_learner = TRUE
 WHERE purpose IN ('task_work','exam_work','answer_recording','payment_receipt','text') AND app.file_by_learner(tenant_id, purpose, uploaded_by);
SELECT set_config('app.bypass_rls', '', true);

CREATE TRIGGER keep_gone AFTER DELETE ON student_months FOR EACH ROW EXECUTE FUNCTION app.keep_gone_student();
CREATE TRIGGER file_owner BEFORE INSERT ON files FOR EACH ROW EXECUTE FUNCTION app.file_owner();
