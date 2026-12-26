-- Los diseños de certificado de cada institución y los textos de los correos que salen solos.
-- Corre como nexo_owner, dentro de una migración de Laravel.

CREATE TABLE certificate_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    name VARCHAR(60) NOT NULL CHECK (btrim(name) <> ''),       -- para el personal: no sale en el papel
    title VARCHAR(60) NOT NULL CHECK (btrim(title) <> ''),
    body VARCHAR(200) NOT NULL CHECK (btrim(body) <> ''),      -- entre el nombre de la persona y el del curso
    color VARCHAR(7) NOT NULL CHECK (color ~ '^#[0-9a-f]{6}$'),
    hours SMALLINT NULL CHECK (hours BETWEEN 1 AND 5000),
    signer_name VARCHAR(120) NULL,
    signer_role VARCHAR(120) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX certificate_templates_name ON certificate_templates (tenant_id, lower(name));
CALL app.rls_staff('certificate_templates');

ALTER TABLE certificate_settings
    ADD COLUMN template_id UUID NULL,
    ADD FOREIGN KEY (tenant_id, template_id) REFERENCES certificate_templates (tenant_id, id);
CREATE INDEX ON certificate_settings (tenant_id, template_id);

-- El papel guarda también cómo se veía. NULL: se dio antes de que hubiera plantillas
ALTER TABLE certificates
    ADD COLUMN heading VARCHAR(60) NULL,
    ADD COLUMN body VARCHAR(200) NULL,
    ADD COLUMN color VARCHAR(7) NULL CHECK (color ~ '^#[0-9a-f]{6}$');
CREATE INDEX ON certificates (tenant_id, issued_at DESC);

-- Los cursos que ya dan certificado siguen con el de su institución
ALTER TABLE certificate_settings NO FORCE ROW LEVEL SECURITY;
ALTER TABLE certificate_templates NO FORCE ROW LEVEL SECURITY;
ALTER TABLE tenant_settings NO FORCE ROW LEVEL SECURITY;
INSERT INTO certificate_templates (tenant_id, name, title, body, color)
SELECT s.tenant_id, 'Certificado del curso', 'Certificado', 'por completar satisfactoriamente el curso', lower(s.brand_color)
  FROM tenant_settings s WHERE EXISTS (SELECT 1 FROM certificate_settings c WHERE c.tenant_id = s.tenant_id);
UPDATE certificate_settings c SET template_id = t.id FROM certificate_templates t WHERE t.tenant_id = c.tenant_id AND c.is_enabled;
ALTER TABLE certificate_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE certificate_templates FORCE ROW LEVEL SECURITY;
ALTER TABLE tenant_settings FORCE ROW LEVEL SECURITY;

-- Solo lo que la institución cambió: lo demás sale con el texto de siempre
CREATE TABLE automatic_mails (
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    kind VARCHAR(20) NOT NULL,
    is_on BOOLEAN NOT NULL,
    subject VARCHAR(120) NULL CHECK (btrim(subject) <> ''),
    body VARCHAR(2000) NULL CHECK (btrim(body) <> ''),
    PRIMARY KEY (tenant_id, kind),
    CHECK ((subject IS NULL) = (body IS NULL))
);
CALL app.rls_staff('automatic_mails');
