-- Un anuncio también para una categoría de cursos, con un botón que lleva a algún sitio, y que confirme quien lo recibe.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ¿El alumno, o un hijo de la familia, está hoy en algún curso de esa categoría?
CREATE FUNCTION app.in_category(k uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT app.is_staff() OR EXISTS (SELECT 1 FROM public.course_categories g
      JOIN public.courses c ON c.tenant_id = g.tenant_id AND c.category = g.name
      JOIN public.enrollments e ON e.tenant_id = c.tenant_id AND e.course_id = c.id AND e.status = 'ACTIVE'
     WHERE g.tenant_id = app.tenant_id() AND g.id = k AND (e.student_id = app.user_id() OR (app.role() = 'PARENT' AND app.can_see_user(e.student_id)))) $$;

ALTER TABLE announcements
    ADD COLUMN category_id UUID NULL,
    -- Una pantalla de la plataforma o una página segura. Nunca «//otro-sitio», «javascript:» ni nada parecido
    ADD COLUMN goes_to VARCHAR(500) NULL CHECK (goes_to ~ '^(/([^/\\[:space:]][^\\[:space:]]*)?|https://[^\\[:space:]]+)$'),
    ADD COLUMN goes_text VARCHAR(40) NULL CHECK (btrim(goes_text) <> ''),
    -- Sin su categoría quedaría para toda la institución: la que tiene anuncios no se elimina
    ADD CONSTRAINT announcements_category_fkey FOREIGN KEY (tenant_id, category_id) REFERENCES course_categories (tenant_id, id),
    ADD CONSTRAINT announcements_one_target CHECK (course_id IS NULL OR category_id IS NULL),
    ADD CONSTRAINT announcements_category_audience CHECK (category_id IS NULL OR audience <> 'TEACHERS'),
    ADD CONSTRAINT announcements_goes CHECK ((goes_to IS NULL) = (goes_text IS NULL)),
    -- Antes solo confirmaba la familia
    DROP CONSTRAINT announcements_ack_audience;
CREATE INDEX ON announcements (category_id) WHERE category_id IS NOT NULL;

DROP POLICY a_sel ON announcements;
CREATE POLICY a_sel ON announcements FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR (
    publish_at <= now() AND (expires_at IS NULL OR expires_at > now())
    AND (audience IN ('ALL', CASE app.role() WHEN 'STUDENT' THEN 'STUDENTS' WHEN 'PARENT' THEN 'PARENTS' END) OR (app.role() = 'STUDENT' AND spoken IS NOT NULL))
    AND (course_id IS NULL OR app.in_course(course_id) OR app.child_in_course(course_id))
    AND (category_id IS NULL OR app.in_category(category_id)))));

DROP POLICY k_ins ON announcement_acks;
CREATE POLICY k_ins ON announcement_acks FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN ('PARENT','STUDENT','TEACHER') AND user_id = app.user_id());
