-- Cursos: el borrador lo ve solo el personal; los alumnos leen la última versión publicada.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- EL BORRADOR ES DEL PERSONAL -----
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['course_sections','course_resources','course_activities','course_item_rules','course_item_prerequisites','resource_files','book_pages'] LOOP
    EXECUTE format('DROP POLICY t_sel ON %I', t);
    EXECUTE format('CREATE POLICY t_sel ON %I FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_staff())', t);
  END LOOP;
END $$;

-- Un libro guarda texto con formato simple, nunca HTML
ALTER TABLE book_pages DROP COLUMN body_html,
    ADD COLUMN body_text TEXT NOT NULL DEFAULT '' CHECK (length(body_text) <= 20000);

ALTER TABLE courses
    ADD COLUMN draft_changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),   -- más nuevo que la versión publicada = hay cambios sin publicar
    ADD CHECK (btrim(title) <> '');

-- ----- VERSIONES PUBLICADAS: una foto del curso. No se editan ni se borran -----
CREATE TABLE course_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    number INTEGER NOT NULL CHECK (number > 0),
    snapshot JSONB NOT NULL,
    published_by UUID NOT NULL,
    published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, id, course_id), UNIQUE (tenant_id, course_id, number),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, published_by) REFERENCES users (tenant_id, id)
);
CALL app._base('course_versions');
CREATE POLICY v_sel ON course_versions FOR SELECT USING (tenant_id = app.tenant_id() AND app.in_course(course_id));
CREATE POLICY v_ins ON course_versions FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff() AND published_by = app.user_id());
REVOKE UPDATE, DELETE ON course_versions FROM nexo_app;

-- Qué archivos trae cada versión: así se sabe qué puede descargar un alumno sin leer la foto entera
CREATE TABLE course_version_files (
    tenant_id UUID NOT NULL,
    version_id UUID NOT NULL,
    course_id UUID NOT NULL,
    item_id UUID NOT NULL,
    file_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, version_id, item_id, file_id),
    FOREIGN KEY (tenant_id, version_id, course_id) REFERENCES course_versions (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, file_id) REFERENCES files (tenant_id, id)
);
CREATE INDEX ON course_version_files (tenant_id, file_id);
CALL app._base('course_version_files');
CREATE POLICY vf_sel ON course_version_files FOR SELECT USING (tenant_id = app.tenant_id() AND app.in_course(course_id));
CREATE POLICY vf_ins ON course_version_files FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());
REVOKE UPDATE, DELETE ON course_version_files FROM nexo_app;

ALTER TABLE courses ADD COLUMN published_version_id UUID NULL,
    ADD FOREIGN KEY (tenant_id, published_version_id, id) REFERENCES course_versions (tenant_id, id, course_id);

-- ----- AVANCE: qué elementos terminó cada alumno. Lo decide el servidor -----
CREATE TABLE enrollment_progress (
    tenant_id UUID NOT NULL,
    enrollment_id UUID NOT NULL,
    course_id UUID NOT NULL,
    user_id UUID NOT NULL,
    item_id UUID NOT NULL,                       -- el mismo en todas las versiones del curso
    completed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, enrollment_id, item_id),
    FOREIGN KEY (tenant_id, enrollment_id, course_id, user_id) REFERENCES enrollments (tenant_id, id, course_id, student_id) ON DELETE CASCADE
);
CREATE INDEX ON enrollment_progress (tenant_id, course_id, user_id);
CALL app.rls_result('enrollment_progress');

-- ----- SECCIONES DE ALUMNOS: un grupo puede estar matriculado en varios cursos -----
ALTER TABLE groups ADD CHECK (btrim(name) <> '');
