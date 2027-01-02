-- El plan cuenta a los alumnos que entraron en el mes, no a los matriculados, y solo el espacio de lo que sube la institución.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Quién entró como alumno en cada mes. No dice cuándo ni qué miró. De aquí sale el reporte que se revisa antes de facturar:
-- por eso una cuenta suspendida después sigue contando en los meses en que entró.
CREATE TABLE student_months (
    tenant_id UUID NOT NULL,
    month DATE NOT NULL CHECK (extract(day FROM month) = 1),      -- en la zona horaria de la institución
    user_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, month, user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON student_months (tenant_id, user_id);

-- El mes que corre empieza con quienes ya entraron. De quien además enseña no se sabe si entró a estudiar: cuenta cuando vuelva
SELECT set_config('app.bypass_rls', 'on', true);
INSERT INTO student_months (tenant_id, month, user_id)
SELECT u.tenant_id, date_trunc('month', now() AT TIME ZONE z.zone)::date, u.id
  FROM users u CROSS JOIN LATERAL (SELECT coalesce((SELECT s.timezone FROM tenant_settings s WHERE s.tenant_id = u.tenant_id), 'America/Lima') AS zone) z
 WHERE u.last_seen_at >= date_trunc('month', now() AT TIME ZONE z.zone) AT TIME ZONE z.zone
   AND EXISTS (SELECT 1 FROM user_roles x JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id WHERE x.tenant_id = u.tenant_id AND x.user_id = u.id AND r.base_role = 'STUDENT')
   AND NOT EXISTS (SELECT 1 FROM user_roles x JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id WHERE x.tenant_id = u.tenant_id AND x.user_id = u.id AND r.base_role <> 'STUDENT');
SELECT set_config('app.bypass_rls', '', true);
CALL app.rls_system('student_months');

-- Lo que el equipo fija para todos los planes. Una sola fila.
CREATE TABLE plan_config (
    only_one BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (only_one),
    student_margin SMALLINT NOT NULL DEFAULT 20 CHECK (student_margin BETWEEN 0 AND 200)   -- cuánto por encima del plan, en %. Es holgura interna: no se le ofrece a nadie
);
INSERT INTO plan_config DEFAULT VALUES;
GRANT SELECT, UPDATE ON plan_config TO nexo_platform;

GRANT CREATE ON SCHEMA app TO nexo_platform;

-- Los que cuentan en un mes. Un invitado cuenta mientras su enlace está abierto, igual que antes; en un mes pasado, si seguía abierto al terminar.
CREATE FUNCTION app.month_students(p_tenant UUID, p_month DATE) RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT m.user_id FROM student_months m
   WHERE m.tenant_id = p_tenant AND m.month = p_month
     AND NOT EXISTS (SELECT 1 FROM guests g JOIN guest_links l ON l.tenant_id = g.tenant_id AND l.id = g.link_id
                      WHERE g.tenant_id = m.tenant_id AND g.user_id = m.user_id
                        AND l.closes_at <= least(now(), (p_month + interval '1 month') AT TIME ZONE coalesce((SELECT timezone FROM tenant_settings WHERE tenant_id = p_tenant), 'America/Lima')))
$$;

-- Hasta dónde se deja pasar de alumnos antes de dejar de crear cuentas. NULL: sin límite.
CREATE FUNCTION app.student_ceiling(p_tenant UUID) RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT ceil(app.plan_cap(p_tenant, 'STUDENTS')::numeric * (100 + student_margin) / 100)::integer FROM plan_config $$;

-- Igual que la de 90, con dos diferencias: los alumnos son los que entraron este mes, y lo que entregan los alumnos se mide aparte.
-- STUDENT_FILES_MB no es un límite: se muestra y no cuenta en el plan.
CREATE OR REPLACE FUNCTION app.plan_used(p_tenant UUID, p_key TEXT) RETURNS BIGINT LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF p_key IN ('STORAGE_MB', 'STUDENT_FILES_MB') THEN
    -- El alumno, o su familia, entrega tareas, grabaciones, constancias de pago e imágenes de lo que escribe. Lo mismo, subido por el personal, es de la institución
    RETURN (SELECT ceil(coalesce(sum(f.size_bytes), 0) / 1048576.0)::bigint FROM files f
             WHERE f.tenant_id = p_tenant
               AND (p_key = 'STUDENT_FILES_MB') = (f.purpose IN ('task_work','exam_work','answer_recording','payment_receipt','text')
                   AND f.uploaded_by IS NOT NULL
                   AND (f.uploaded_by IN (SELECT x.user_id FROM user_roles x JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id WHERE x.tenant_id = p_tenant AND r.base_role IN ('TEACHER','COORDINATOR'))) IS FALSE));
  END IF;
  RETURN CASE p_key
    WHEN 'STUDENTS' THEN (SELECT count(*) FROM app.month_students(p_tenant, date_trunc('month', app.plan_today(p_tenant))::date))
    WHEN 'TEACHERS' THEN (SELECT count(DISTINCT u.id) FROM users u JOIN user_roles x ON x.tenant_id = u.tenant_id AND x.user_id = u.id JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id
                           WHERE u.tenant_id = p_tenant AND r.base_role = 'TEACHER' AND u.status IN ('ACTIVE','INVITED'))
    WHEN 'COURSES' THEN (SELECT count(*) FROM courses WHERE tenant_id = p_tenant AND status <> 'ARCHIVED')
    WHEN 'QUESTIONS' THEN (SELECT count(*) FROM questions WHERE tenant_id = p_tenant AND status <> 'ARCHIVED')
    WHEN 'EXAM_AT_ONCE' THEN app.exam_peak(p_tenant)
  END;
END $$;

-- La red de la base. Los alumnos no se suman al crearse sino al entrar: se deja de crear cuando los que ya entraron llegaron al margen.
CREATE OR REPLACE FUNCTION app.plan_keep(p_tenant UUID, p_key TEXT) RETURNS VOID LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE cap INTEGER := app.plan_cap(p_tenant, p_key); used BIGINT;
BEGIN
  IF cap IS NULL THEN RETURN; END IF;
  IF p_key <> 'STUDENTS' THEN PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text || p_key, 0)); END IF;
  used := app.plan_used(p_tenant, p_key);
  IF (p_key = 'STUDENTS' AND used >= app.student_ceiling(p_tenant)) OR (p_key <> 'STUDENTS' AND used > cap) THEN
    RAISE EXCEPTION 'PLAN_LIMIT' USING ERRCODE = 'NX402', DETAIL = json_build_object('key', p_key, 'used', used, 'limit', cap)::text;
  END IF;
END $$;

-- A un alumno que ya entró alguna vez no se le detiene nada, tampoco un cambio de rol
CREATE OR REPLACE FUNCTION app.plan_keep_people() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p RECORD;
BEGIN
  FOR p IN SELECT DISTINCT a.tenant_id, r.base_role FROM added a JOIN roles r ON r.tenant_id = a.tenant_id AND r.id = a.role_id JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.user_id
            WHERE r.base_role = 'TEACHER' OR (r.base_role = 'STUDENT' AND u.last_seen_at IS NULL) LOOP
    PERFORM app.plan_keep(p.tenant_id, p.base_role || 'S');
  END LOOP;
  RETURN NULL;
END $$;

-- Reactivar a un alumno no es crear una cuenta: solo los docentes vuelven a ocupar su lugar
CREATE OR REPLACE FUNCTION app.plan_keep_back() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_TABLE_NAME <> 'users' THEN PERFORM app.plan_keep(NEW.tenant_id, TG_ARGV[0]); RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM user_roles x JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id WHERE x.tenant_id = NEW.tenant_id AND x.user_id = NEW.id AND r.base_role = 'TEACHER') THEN
    PERFORM app.plan_keep(NEW.tenant_id, 'TEACHERS');
  END IF;
  RETURN NULL;
END $$;

DO $$ DECLARE f regprocedure; BEGIN
  FOREACH f IN ARRAY ARRAY['app.month_students(uuid,date)','app.student_ceiling(uuid)']::regprocedure[] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO nexo_app', f);
    EXECUTE format('ALTER FUNCTION %s OWNER TO nexo_platform', f);
  END LOOP;
END $$;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;

-- De alumnos no importa cuántos se agregan, sino si todavía se puede: la lista de precios cobra a quien entra, no a quien se matricula
CREATE OR REPLACE FUNCTION app.fits(p_key TEXT, p_add INTEGER DEFAULT 1) RETURNS BOOLEAN LANGUAGE plpgsql VOLATILE AS $$
DECLARE cap INTEGER := app.limit_of(p_key);
BEGIN
  IF cap IS NULL THEN RETURN TRUE; END IF;
  IF p_key = 'STUDENTS' THEN RETURN app.plan_used(app.tenant_id(), p_key) < app.student_ceiling(app.tenant_id()); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(app.tenant_id()::text || p_key, 0));
  RETURN app.plan_used(app.tenant_id(), p_key) + p_add <= cap;
END $$;
