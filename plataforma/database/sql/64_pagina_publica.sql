-- La página que ve cualquiera antes de ingresar: secciones en orden, borrador y versiones. Corre como nexo_owner, dentro de una migración de Laravel.

-- Lo que se está editando. No lo ve nadie de afuera hasta publicarlo
CREATE TABLE web_pages (
    tenant_id UUID PRIMARY KEY REFERENCES tenants (id) ON DELETE CASCADE,
    draft_json JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Lo publicado. La última es la que se ve; las anteriores quedan para volver
CREATE TABLE web_page_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    number INTEGER NOT NULL CHECK (number > 0),
    body_json JSONB NOT NULL,
    author VARCHAR(160) NULL,                         -- su nombre de entonces: la versión queda aunque la persona ya no esté
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, number)
);

-- Lo que ya tenía escrito cada institución pasa a su página nueva
CREATE POLICY owner_once ON sales_settings TO nexo_owner USING (true) WITH CHECK (true);
CREATE POLICY owner_once ON tenant_settings TO nexo_owner USING (true) WITH CHECK (true);
CREATE POLICY owner_once ON files TO nexo_owner USING (true) WITH CHECK (true);
INSERT INTO web_pages (tenant_id, draft_json)
    SELECT t.tenant_id, jsonb_build_object(
        'whatsapp', s.web_whatsapp, 'phone', t.contact_phone, 'email', t.contact_email, 'address', t.address,
        'sections', jsonb_build_array(
            jsonb_build_object('id', 'portada', 'kind', 'HERO', 'on', true, 'title', 'Cursos y precios', 'text', s.web_intro, 'image', t.web_photo_id, 'button', 'Ver cursos', 'to', 'COURSES'),
            jsonb_build_object('id', 'cursos', 'kind', 'COURSES', 'on', true, 'menu', true, 'title', 'Nuestros cursos', 'all', true),
            jsonb_build_object('id', 'contacto', 'kind', 'CONTACT', 'on', true, 'menu', true, 'title', 'Contacto')))
    FROM tenant_settings t LEFT JOIN sales_settings s ON s.tenant_id = t.tenant_id
    WHERE t.web_open OR t.web_photo_id IS NOT NULL OR s.web_intro IS NOT NULL OR s.web_whatsapp IS NOT NULL;
INSERT INTO web_page_versions (tenant_id, number, body_json)
    SELECT p.tenant_id, 1, p.draft_json FROM web_pages p JOIN tenant_settings t ON t.tenant_id = p.tenant_id WHERE t.web_open;
-- Su imagen es ahora una más de las que van dentro de un texto
UPDATE files f SET purpose = 'text' FROM tenant_settings t WHERE t.tenant_id = f.tenant_id AND t.web_photo_id = f.id;
DROP POLICY owner_once ON sales_settings;
DROP POLICY owner_once ON tenant_settings;
DROP POLICY owner_once ON files;
ALTER TABLE sales_settings DROP COLUMN web_intro, DROP COLUMN web_whatsapp;
ALTER TABLE tenant_settings DROP COLUMN web_photo_id;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['web_pages','web_page_versions'] LOOP
    EXECUTE format('CALL app._base(%L)', t);
    -- Quien visita la página la lee con permiso del servidor, y solo lo publicado
    EXECUTE format('CREATE POLICY w_all ON %I USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR'')) WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR''))', t);
  END LOOP;
END $$;
