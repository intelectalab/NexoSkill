-- Prospectos, web de cursos de cada institución y blog de NexoSkill. Corre como nexo_owner, dentro de una migración de Laravel.

-- La página que cualquiera abre para ver los cursos y sus precios. La enciende la institución
ALTER TABLE tenant_settings ADD COLUMN web_open BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE sales_settings
    ADD COLUMN web_intro VARCHAR(600) NULL,
    ADD COLUMN web_whatsapp VARCHAR(15) NULL CHECK (web_whatsapp ~ '^[0-9]{8,15}$');

-- Personas interesadas en los cursos de una institución
CREATE TABLE sales_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
    email VARCHAR(254) NULL,
    phone VARCHAR(20) NULL,
    interest VARCHAR(160) NULL,                       -- el curso o el paquete, por su nombre
    size INTEGER NULL CHECK (size > 0),
    message VARCHAR(1000) NULL,
    source VARCHAR(6) NOT NULL CHECK (source IN ('WEB','MANUAL')),
    stage VARCHAR(8) NOT NULL DEFAULT 'NEW' CHECK (stage IN ('NEW','TALKING','PROPOSAL','WON','LOST')),
    next_step VARCHAR(160) NULL,
    next_on DATE NULL,
    consented_at TIMESTAMPTZ NULL,                    -- cuándo aceptó que le escriban
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK (email IS NOT NULL OR phone IS NOT NULL),
    CHECK ((next_step IS NULL) = (next_on IS NULL))
);
CREATE INDEX ON sales_leads (tenant_id, stage, created_at DESC);
CREATE TABLE sales_leads_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    lead_id UUID NOT NULL,
    author VARCHAR(160) NOT NULL,
    body VARCHAR(1000) NOT NULL CHECK (btrim(body) <> ''),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (tenant_id, lead_id) REFERENCES sales_leads (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sales_leads_notes (tenant_id, lead_id, created_at);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['sales_leads','sales_leads_notes'] LOOP
    EXECUTE format('CALL app._base(%L)', t);
    EXECUTE format('CREATE POLICY l_all ON %I USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR'')) WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR''))', t);
    -- Son de la institución: el equipo de NexoSkill no los ve
    EXECUTE format('DROP POLICY platform_all ON %I', t);
    EXECUTE format('CREATE POLICY platform_all ON %I TO nexo_platform USING (false) WITH CHECK (false)', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %I FROM nexo_platform', t);
  END LOOP;
END $$;

-- Instituciones interesadas en NexoSkill. nexo_app no las lee
CREATE TABLE platform_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
    email VARCHAR(254) NULL,
    phone VARCHAR(20) NULL,
    interest VARCHAR(160) NULL,                       -- la institución
    size INTEGER NULL CHECK (size > 0),               -- cuántos alumnos
    message VARCHAR(1000) NULL,
    source VARCHAR(6) NOT NULL CHECK (source IN ('WEB','MANUAL')),
    stage VARCHAR(8) NOT NULL DEFAULT 'NEW' CHECK (stage IN ('NEW','TALKING','PROPOSAL','WON','LOST')),
    next_step VARCHAR(160) NULL,
    next_on DATE NULL,
    consented_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (email IS NOT NULL OR phone IS NOT NULL),
    CHECK ((next_step IS NULL) = (next_on IS NULL))
);
CREATE TABLE platform_leads_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES platform_leads (id) ON DELETE CASCADE,
    author VARCHAR(160) NOT NULL,
    body VARCHAR(1000) NOT NULL CHECK (btrim(body) <> ''),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ON platform_leads_notes (lead_id, created_at);

-- El blog de NexoSkill
CREATE TABLE platform_posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug VARCHAR(80) NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    title VARCHAR(90) NOT NULL CHECK (btrim(title) <> ''),
    summary VARCHAR(200) NOT NULL CHECK (btrim(summary) <> ''),
    category VARCHAR(40) NOT NULL CHECK (btrim(category) <> ''),
    body VARCHAR(20000) NOT NULL CHECK (btrim(body) <> ''),
    image_path VARCHAR(255) NULL,
    published_at TIMESTAMPTZ NULL,                    -- null: borrador; en el futuro: programado
    updated_by UUID NULL REFERENCES platform_admins (id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON platform_posts (published_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_leads, platform_leads_notes, platform_posts TO nexo_platform;
