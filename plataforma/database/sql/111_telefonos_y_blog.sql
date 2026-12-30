-- El país en cada teléfono, documentos de otros países, las campañas también en los interesados de NexoSkill y las categorías del blog.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- TELÉFONOS -----
-- Igual que en los interesados: completo, solo dígitos y con su país. Vacío: no se sabe de qué país es
ALTER TABLE users NO FORCE ROW LEVEL SECURITY;
ALTER TABLE sales_leads_contacts NO FORCE ROW LEVEL SECURITY;
ALTER TABLE users ADD COLUMN phone_full VARCHAR(15) NULL CHECK (phone_full ~ '^[1-9][0-9]{7,14}$');
ALTER TABLE sales_leads_contacts ADD COLUMN phone_full VARCHAR(15) NULL CHECK (phone_full ~ '^[1-9][0-9]{7,14}$');
ALTER TABLE sales_companies ADD COLUMN phone_full VARCHAR(15) NULL CHECK (phone_full ~ '^[1-9][0-9]{7,14}$');
ALTER TABLE sales_companies_contacts ADD COLUMN phone_full VARCHAR(15) NULL CHECK (phone_full ~ '^[1-9][0-9]{7,14}$');
-- Solo los que ya traían su «+». A los demás no se les inventa un país; los de empresas se guardaban sin él
UPDATE users SET phone_full = regexp_replace(phone, '\D', '', 'g') WHERE phone LIKE '+%' AND regexp_replace(phone, '\D', '', 'g') ~ '^[1-9][0-9]{7,14}$';
UPDATE sales_leads_contacts SET phone_full = regexp_replace(phone, '\D', '', 'g') WHERE phone LIKE '+%' AND regexp_replace(phone, '\D', '', 'g') ~ '^[1-9][0-9]{7,14}$';
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE sales_leads_contacts FORCE ROW LEVEL SECURITY;

-- ----- EL DOCUMENTO DE UN INTERESADO -----
-- Fuera del Perú lleva letras o es más largo. Cuántos números lleva en el Perú lo comprueba el servidor
ALTER TABLE sales_leads DROP CONSTRAINT IF EXISTS sales_leads_ruc_check, ALTER COLUMN ruc TYPE VARCHAR(20),
    ADD CONSTRAINT sales_leads_ruc_check CHECK (ruc ~ '^[0-9A-Z.-]{4,20}$');

-- ----- LOS INTERESADOS EN NEXOSKILL, CON LO MISMO QUE LOS DE UNA INSTITUCIÓN -----
ALTER TABLE platform_leads
    ADD COLUMN first_name VARCHAR(120) NULL,          -- `name` sigue siendo el nombre completo
    ADD COLUMN last_name VARCHAR(120) NULL,
    ADD COLUMN utm_source VARCHAR(150) NULL,
    ADD COLUMN utm_medium VARCHAR(150) NULL,
    ADD COLUMN utm_campaign VARCHAR(150) NULL,
    ADD COLUMN utm_content VARCHAR(150) NULL,
    ADD COLUMN utm_term VARCHAR(150) NULL,
    ADD COLUMN phone_full VARCHAR(15) NULL CHECK (phone_full ~ '^[1-9][0-9]{7,14}$'),
    -- El plan que le interesa. `plan` guarda cómo se llama, o lo que se escribió si no es uno de los que hay
    ADD COLUMN plan_id UUID NULL REFERENCES plans (id) ON DELETE SET NULL;
UPDATE platform_leads SET first_name = split_part(btrim(name), ' ', 1), last_name = NULLIF(btrim(substr(btrim(name), length(split_part(btrim(name), ' ', 1)) + 1)), '');
UPDATE platform_leads SET phone_full = regexp_replace(phone, '\D', '', 'g') WHERE phone LIKE '+%' AND regexp_replace(phone, '\D', '', 'g') ~ '^[1-9][0-9]{7,14}$';
UPDATE platform_leads l SET plan_id = p.id, plan = p.name
  FROM (SELECT lower(btrim(name)) AS plain, (array_agg(id))[1] AS id, (array_agg(name))[1] AS name FROM plans GROUP BY 1 HAVING count(*) = 1) p WHERE p.plain = lower(btrim(l.plan));
CREATE INDEX ON platform_leads (lower(utm_campaign)) WHERE utm_campaign IS NOT NULL;
CREATE INDEX ON platform_leads (plan_id) WHERE plan_id IS NOT NULL;
ALTER TABLE platform_leads_contacts
    ADD COLUMN part VARCHAR(8) NULL CHECK (part IN ('DECIDES','HANDLES')),
    ADD COLUMN phone_full VARCHAR(15) NULL CHECK (phone_full ~ '^[1-9][0-9]{7,14}$');
UPDATE platform_leads_contacts SET phone_full = regexp_replace(phone, '\D', '', 'g') WHERE phone LIKE '+%' AND regexp_replace(phone, '\D', '', 'g') ~ '^[1-9][0-9]{7,14}$';
CREATE TABLE platform_leads_sends (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL CHECK (btrim(name) <> ''),
    channel VARCHAR(8) NOT NULL CHECK (channel IN ('EMAIL','WHATSAPP')),
    body VARCHAR(4000) NULL,
    filters_json JSONB NOT NULL,
    author VARCHAR(160) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON platform_leads_sends (created_at DESC);
CREATE TABLE platform_leads_sent (
    send_id UUID NOT NULL REFERENCES platform_leads_sends (id) ON DELETE CASCADE,
    lead_id UUID NOT NULL REFERENCES platform_leads (id) ON DELETE CASCADE,
    to_text VARCHAR(254) NOT NULL,
    result VARCHAR(10) NULL CHECK (result IN ('DELIVERED','ANSWERED','FAILED')),
    left_at TIMESTAMPTZ NULL,
    PRIMARY KEY (send_id, lead_id)
);
CREATE INDEX ON platform_leads_sent (lead_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_leads_sends, platform_leads_sent TO nexo_platform;

-- ----- EL BLOG DE NEXOSKILL -----
CREATE TABLE platform_post_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(40) NOT NULL CHECK (btrim(name) <> '')
);
-- «Guías» y «guías» son la misma
CREATE UNIQUE INDEX one_post_category_per_name ON platform_post_categories (lower(name));
INSERT INTO platform_post_categories (name) SELECT min(btrim(category)) FROM platform_posts GROUP BY lower(btrim(category));
ALTER TABLE platform_posts ADD COLUMN category_id UUID NULL REFERENCES platform_post_categories (id);
UPDATE platform_posts p SET category_id = c.id FROM platform_post_categories c WHERE lower(c.name) = lower(btrim(p.category));
ALTER TABLE platform_posts ALTER COLUMN category_id SET NOT NULL, DROP COLUMN category;
CREATE INDEX ON platform_posts (category_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_post_categories TO nexo_platform;
