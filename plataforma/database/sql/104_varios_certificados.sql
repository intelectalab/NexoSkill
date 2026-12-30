-- Un curso entrega varios certificados, cada uno con su plantilla y sus condiciones, y puede tener plantillas propias.
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE certificate_settings NO FORCE ROW LEVEL SECURITY;
ALTER TABLE certificates NO FORCE ROW LEVEL SECURITY;
ALTER TABLE certificate_settings DROP CONSTRAINT certificate_settings_pkey;
ALTER TABLE certificate_settings
    ADD COLUMN id UUID NOT NULL DEFAULT gen_random_uuid(),
    ADD COLUMN name VARCHAR(60) NOT NULL DEFAULT 'Certificado' CHECK (btrim(name) <> ''),   -- para distinguirlos: «Participación», «Aprobación»
    ADD COLUMN position SMALLINT NOT NULL DEFAULT 0,                                          -- el primero es el de siempre
    ADD PRIMARY KEY (tenant_id, id);
CREATE INDEX ON certificate_settings (tenant_id, course_id, position);

-- Cuál de los del curso es. Los ya dados son del único que había
ALTER TABLE certificates
    ADD COLUMN setting_id UUID NULL,
    ADD FOREIGN KEY (tenant_id, setting_id) REFERENCES certificate_settings (tenant_id, id) ON DELETE SET NULL (setting_id);
UPDATE certificates c SET setting_id = s.id FROM certificate_settings s WHERE s.tenant_id = c.tenant_id AND s.course_id = c.course_id;
DROP INDEX one_valid_certificate;
CREATE UNIQUE INDEX one_valid_certificate ON certificates (tenant_id, course_id, student_id, setting_id) NULLS NOT DISTINCT WHERE revoked_at IS NULL;
ALTER TABLE certificate_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE certificates FORCE ROW LEVEL SECURITY;

-- NULL: de la institución, para todos los cursos. Con curso, solo se ofrece en ese
ALTER TABLE certificate_templates
    ADD COLUMN course_id UUID NULL,
    ADD FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE;
DROP INDEX certificate_templates_name;
CREATE UNIQUE INDEX certificate_templates_name ON certificate_templates (tenant_id, course_id, lower(name)) NULLS NOT DISTINCT;

-- Cada certificado puede mostrarse en su lugar del curso
DROP INDEX course_resources_one_certificate;
