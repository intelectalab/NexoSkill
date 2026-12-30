-- De qué campaña llegó cada interesado, su teléfono con el país, y a quién se le escribió en cada envío.
-- Corre como nexo_owner, dentro de una migración de Laravel. Solo los interesados de cada institución: los de NexoSkill no cambian.

ALTER TABLE sales_leads NO FORCE ROW LEVEL SECURITY;
ALTER TABLE sales_leads
    -- Lo que trae el enlace del anuncio. `source` sigue diciendo por qué canal llegó
    ADD COLUMN utm_source VARCHAR(150) NULL,
    ADD COLUMN utm_medium VARCHAR(150) NULL,
    ADD COLUMN utm_campaign VARCHAR(150) NULL,
    ADD COLUMN utm_content VARCHAR(150) NULL,
    ADD COLUMN utm_term VARCHAR(150) NULL,
    -- Dónde trabaja, aunque esa empresa todavía no sea cliente
    ADD COLUMN company VARCHAR(160) NULL,
    -- El teléfono completo, solo dígitos y con su país. Vacío: no se sabe de qué país es y no se le escribe
    ADD COLUMN phone_full VARCHAR(15) NULL CHECK (phone_full ~ '^[1-9][0-9]{7,14}$');
-- Solo los que ya traían su «+». A los demás no se les inventa un país: un mensaje podría llegarle a otra persona
UPDATE sales_leads SET phone_full = regexp_replace(phone, '\D', '', 'g') WHERE phone LIKE '+%' AND regexp_replace(phone, '\D', '', 'g') ~ '^[1-9][0-9]{7,14}$';
ALTER TABLE sales_leads FORCE ROW LEVEL SECURITY;
CREATE INDEX ON sales_leads (tenant_id, lower(utm_campaign)) WHERE utm_campaign IS NOT NULL;
-- Quien decide y quien solo gestiona: el que pide información para su empresa no siempre es quien compra
ALTER TABLE sales_leads_contacts ADD COLUMN part VARCHAR(8) NULL CHECK (part IN ('DECIDES','HANDLES'));

-- ----- ENVÍOS -----
CREATE TABLE sales_leads_sends (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL CHECK (btrim(name) <> ''),
    channel VARCHAR(8) NOT NULL CHECK (channel IN ('EMAIL','WHATSAPP')),   -- WHATSAPP: se llevó la lista a la herramienta de mensajería
    body VARCHAR(4000) NULL,
    filters_json JSONB NOT NULL,
    author VARCHAR(160) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id)
);
CREATE INDEX ON sales_leads_sends (tenant_id, created_at DESC);
CREATE TABLE sales_leads_sent (
    tenant_id UUID NOT NULL,
    send_id UUID NOT NULL,
    lead_id UUID NOT NULL,
    to_text VARCHAR(254) NOT NULL,                    -- a qué correo o teléfono: es lo que se responde ante un reclamo
    result VARCHAR(10) NULL CHECK (result IN ('DELIVERED','ANSWERED','FAILED')),
    left_at TIMESTAMPTZ NULL,                         -- se dio de baja desde este envío
    PRIMARY KEY (tenant_id, send_id, lead_id),
    FOREIGN KEY (tenant_id, send_id) REFERENCES sales_leads_sends (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, lead_id) REFERENCES sales_leads (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sales_leads_sent (tenant_id, lead_id);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['sales_leads_sends','sales_leads_sent'] LOOP
    EXECUTE format('CALL app._base(%L)', t);
    EXECUTE format('CREATE POLICY l_all ON %I USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR'')) WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR''))', t);
    -- Son de la institución: el equipo de NexoSkill no los ve
    EXECUTE format('DROP POLICY platform_all ON %I', t);
    EXECUTE format('CREATE POLICY platform_all ON %I TO nexo_platform USING (false) WITH CHECK (false)', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %I FROM nexo_platform', t);
  END LOOP;
END $$;
