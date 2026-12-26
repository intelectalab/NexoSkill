-- Los datos de la institución, quién puede crear su cuenta, la marca según el plan, la página de venta con fotos,
-- y las áreas de una empresa con sus cursos asignados.
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE tenant_settings
    ADD COLUMN legal_name VARCHAR(150) NULL,
    ADD COLUMN tax_id VARCHAR(11) NULL CHECK (tax_id ~ '^[0-9]{11}$'),           -- RUC
    ADD COLUMN address VARCHAR(200) NULL,
    ADD COLUMN open_signup BOOLEAN NOT NULL DEFAULT FALSE,                       -- cualquiera crea su cuenta de alumno
    ADD COLUMN google_login BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN idle_minutes SMALLINT NULL CHECK (idle_minutes BETWEEN 15 AND 120),  -- NULL = las 2 horas de siempre
    ADD COLUMN own_brand BOOLEAN NOT NULL DEFAULT TRUE,                          -- lo decide el equipo de NexoSkill, según su plan
    ADD COLUMN web_photo_id UUID NULL,                                           -- la imagen de su página de cursos
    ADD FOREIGN KEY (tenant_id, web_photo_id) REFERENCES files (tenant_id, id);

-- La institución no se da a sí misma lo que su plan no trae
CREATE FUNCTION app.keep_own_brand() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'own_brand lo cambia el equipo de NexoSkill' USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER keep_own_brand BEFORE UPDATE ON tenant_settings
    FOR EACH ROW WHEN (OLD.own_brand IS DISTINCT FROM NEW.own_brand AND current_user = 'nexo_app') EXECUTE FUNCTION app.keep_own_brand();

-- Su administrador cambia el nombre de su institución, y nada más de esa fila
GRANT UPDATE (name) ON tenants TO nexo_app;
CREATE POLICY own_name ON tenants FOR UPDATE TO nexo_app
    USING (id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'))
    WITH CHECK (id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));

ALTER TABLE course_offers ADD COLUMN featured BOOLEAN NOT NULL DEFAULT FALSE;    -- de los primeros en la página

-- Llevar otra vez un curso cuya vigencia terminó: lo anterior sigue contando hasta que venza
ALTER TABLE enrollments
    ADD COLUMN restarted_at TIMESTAMPTZ NULL,
    ADD COLUMN previous_done_at TIMESTAMPTZ NULL,
    ADD CHECK ((restarted_at IS NULL) = (previous_done_at IS NULL));

-- ----- ÁREAS Y ASIGNACIONES -----
CREATE TABLE org_areas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    name VARCHAR(60) NOT NULL CHECK (btrim(name) <> ''),
    responsible_user_id UUID NULL,               -- a quién se avisa si falta gente de su área
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, responsible_user_id) REFERENCES users (tenant_id, id)
);
CREATE UNIQUE INDEX org_areas_name ON org_areas (tenant_id, lower(name));
CALL app.rls_staff('org_areas');

CREATE TABLE org_area_members (                  -- cada persona, en un área
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    area_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, area_id) REFERENCES org_areas (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON org_area_members (tenant_id, area_id);
CALL app.rls_staff('org_area_members');

-- Quién está al día no se guarda: sale del avance de cada persona en el curso
CREATE TABLE org_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    area_id UUID NULL,                           -- NULL = a todos
    is_required BOOLEAN NOT NULL DEFAULT TRUE,
    assigned_on DATE NOT NULL,
    due_on DATE NOT NULL,                        -- a quien entra después se le dan los mismos días, contados desde que entró
    renew_months SMALLINT NULL CHECK (renew_months BETWEEN 1 AND 60),            -- NULL = no vence
    reminded_on DATE NULL,
    CHECK (due_on >= assigned_on),
    UNIQUE NULLS NOT DISTINCT (tenant_id, course_id, area_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, area_id) REFERENCES org_areas (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON org_assignments (tenant_id, area_id);
CALL app.rls_staff('org_assignments');

-- La opción es nueva: a quien ya había elegido las suyas no se le enciende sola, salvo a las empresas
ALTER TABLE tenant_settings NO FORCE ROW LEVEL SECURITY;
UPDATE tenant_settings SET template_json = jsonb_set(template_json, '{off}', (template_json->'off') || '["training"]')
 WHERE template_json ? 'off' AND level <> 'COMPANY';
ALTER TABLE tenant_settings FORCE ROW LEVEL SECURITY;
