-- Probar gratis: las primeras secciones de un curso en venta, antes de comprarlo.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Cuántas secciones se abren sin pagar. 0: no hay prueba
ALTER TABLE course_offers ADD COLUMN free_sections SMALLINT NOT NULL DEFAULT 0 CHECK (free_sections BETWEEN 0 AND 3);

-- Quien prueba no es alumno del curso: TRIAL no entra en notas, asistencia, participantes ni certificados, que miran ACTIVE.
-- free_sections queda como estaba al empezar: si la institución cambia la oferta, a quien ya prueba no se le cierra nada
ALTER TABLE enrollments DROP CONSTRAINT enrollments_status_check;
ALTER TABLE enrollments ADD CONSTRAINT enrollments_status_check CHECK (status IN ('PENDING','ACTIVE','PAUSED','CANCELLED','TRIAL')),
    ADD COLUMN free_sections SMALLINT NULL CHECK (free_sections BETWEEN 1 AND 3),
    ADD CHECK (status <> 'TRIAL' OR free_sections IS NOT NULL);
CREATE INDEX ON enrollments (tenant_id, course_id) WHERE status = 'TRIAL';

-- Lee lo publicado, para abrir su parte. No es app.in_course: los foros, la agenda y los avisos del curso siguen cerrados
CREATE FUNCTION app.tries_course(c uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM enrollments e WHERE e.tenant_id = app.tenant_id() AND e.course_id = c
     AND e.student_id = app.user_id() AND e.status = 'TRIAL') $$;
ALTER POLICY v_sel ON course_versions USING (tenant_id = app.tenant_id() AND (app.in_course(course_id) OR app.tries_course(course_id)));
ALTER POLICY vf_sel ON course_version_files USING (tenant_id = app.tenant_id() AND (app.in_course(course_id) OR app.tries_course(course_id)));
