-- ============================================================================
-- 16 · WEB PÚBLICA, BLOG, PROSPECTOS Y PRUEBA GRATIS (docs/19)
-- Páginas, medios, prospectos, empresas, contactos, oportunidades y reclamos YA EXISTEN (Cms, Crm, Claims).
-- El sitio de NexoSkill es una institución más: la de la empresa que lo vende.
-- ============================================================================
SET ROLE nexo_owner;

ALTER TABLE leads ADD UNIQUE (tenant_id, id);
ALTER TABLE leads
    ADD COLUMN institution_type VARCHAR(10) NULL CHECK (institution_type IN ('SCHOOL','ACADEMY','UNIVERSITY','COMPANY','KIDS','OTHER')),
    ADD COLUMN learners_count INTEGER NULL CHECK (learners_count > 0),
    ADD COLUMN plan_id UUID NULL REFERENCES plans (id),
    ADD COLUMN consent_at TIMESTAMPTZ NULL,       -- cuándo aceptó que usen sus datos, y qué texto aceptó
    ADD COLUMN consent_version VARCHAR(20) NULL,
    ADD COLUMN utm_json JSONB NULL;

-- Publicado = público. Borradores y programados, solo el personal.
CREATE TABLE blog_posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    slug VARCHAR(80) NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    title VARCHAR(160) NOT NULL,
    excerpt VARCHAR(300) NOT NULL DEFAULT '',
    body_md TEXT NOT NULL DEFAULT '',            -- subtítulos, listas, negrita y enlaces. Nunca HTML
    category VARCHAR(60) NULL,
    cover_file_id UUID NULL,
    video_url TEXT NULL CHECK (video_url ~ '^https://[^[:space:]]+$'),
    seo_title VARCHAR(80) NULL,
    seo_description VARCHAR(200) NULL,
    status VARCHAR(9) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED')),
    published_at TIMESTAMPTZ NULL,               -- en el futuro = programado
    author_id UUID NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, slug), UNIQUE (tenant_id, id),
    CHECK (status = 'DRAFT' OR (published_at IS NOT NULL AND excerpt <> '' AND body_md <> '')),
    FOREIGN KEY (tenant_id, cover_file_id) REFERENCES files (tenant_id, id),
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON blog_posts (tenant_id, status, published_at DESC);

-- Al cambiar la dirección de un artículo, la antigua redirige (301)
CREATE TABLE blog_redirects (
    tenant_id UUID NOT NULL,
    old_slug VARCHAR(80) NOT NULL,
    post_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, old_slug),
    FOREIGN KEY (tenant_id, post_id) REFERENCES blog_posts (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_tenant('blog_redirects');

CREATE TABLE site_settings (
    tenant_id UUID PRIMARY KEY REFERENCES tenants (id),
    headline VARCHAR(120) NOT NULL,
    subheadline VARCHAR(300) NULL,
    buttons_json JSONB NOT NULL DEFAULT '{}',
    sections_json JSONB NOT NULL DEFAULT '{}',   -- {"videos":true,"plans":true,…}
    videos_json JSONB NOT NULL DEFAULT '[]',     -- [{"title","url"}], solo YouTube o Vimeo
    whatsapp VARCHAR(16) NULL CHECK (whatsapp ~ '^[0-9]{8,15}$'),
    sales_email VARCHAR(160) NULL,
    annual_free_months SMALLINT NOT NULL DEFAULT 0 CHECK (annual_free_months BETWEEN 0 AND 6),
    seo_title VARCHAR(80) NULL,
    seo_description VARCHAR(200) NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE testimonials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    quote VARCHAR(500) NOT NULL,
    person_name VARCHAR(120) NOT NULL,
    person_role VARCHAR(160) NULL,
    consent_at TIMESTAMPTZ NOT NULL,             -- sin permiso de la persona no se guarda
    consent_file_id UUID NULL,
    is_visible BOOLEAN NOT NULL DEFAULT FALSE,
    position SMALLINT NOT NULL DEFAULT 0,
    FOREIGN KEY (tenant_id, consent_file_id) REFERENCES files (tenant_id, id)
);

DO $$ DECLARE t text; pub text; BEGIN
  FOREACH t IN ARRAY ARRAY['blog_posts','site_settings','testimonials'] LOOP
    pub := CASE t WHEN 'blog_posts' THEN 'status = ''PUBLISHED'' AND published_at <= now()' WHEN 'testimonials' THEN 'is_visible' ELSE 'TRUE' END;
    EXECUTE format('CALL app._base(%L)', t);
    EXECUTE format('CREATE POLICY w_sel ON %I FOR SELECT USING (tenant_id = app.tenant_id() AND ((%s) OR app.role() IN (''COORDINATOR'',''SYSTEM'')))', t, pub);
    EXECUTE format('CREATE POLICY w_all ON %I USING (tenant_id = app.tenant_id() AND app.role() IN (''COORDINATOR'',''SYSTEM'')) WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN (''COORDINATOR'',''SYSTEM''))', t);
  END LOOP; END $$;

-- Notas, tareas y cambios de etapa de un prospecto. Al convertirse, sigue en opportunity_activities.
CREATE TABLE lead_activities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    lead_id UUID NOT NULL,
    kind VARCHAR(7) NOT NULL CHECK (kind IN ('NOTE','TASK','STAGE','MESSAGE')),
    note VARCHAR(2000) NOT NULL,
    due_at TIMESTAMPTZ NULL,
    done_at TIMESTAMPTZ NULL,
    created_by UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((kind = 'TASK') = (due_at IS NOT NULL)),
    FOREIGN KEY (tenant_id, lead_id) REFERENCES leads (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON lead_activities (tenant_id, due_at) WHERE kind = 'TASK' AND done_at IS NULL;

-- «Probar gratis»: la institución se crea recién cuando confirma su correo
CREATE TABLE trial_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,                     -- la institución de ventas, no la nueva
    lead_id UUID NOT NULL,
    institution_name VARCHAR(160) NOT NULL,
    brand_json JSONB NOT NULL DEFAULT '{}',
    plan_id UUID NULL REFERENCES plans (id),
    email_token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    confirmed_at TIMESTAMPTZ NULL,
    provisioned_tenant_id UUID NULL UNIQUE,      -- impide crear dos instituciones con el mismo enlace
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, lead_id) REFERENCES leads (tenant_id, id) ON DELETE CASCADE
);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['lead_activities','trial_requests'] LOOP
    EXECUTE format('CALL app._base(%L)', t);
    EXECUTE format('CREATE POLICY s_all ON %I USING (tenant_id = app.tenant_id() AND app.role() IN (''COORDINATOR'',''SYSTEM'')) WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN (''COORDINATOR'',''SYSTEM''))', t);
  END LOOP; END $$;

RESET ROLE;
