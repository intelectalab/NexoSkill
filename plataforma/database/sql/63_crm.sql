-- CRM: etapas editables, responsable, tareas, contactos, propuestas, vistas guardadas y tiempo por etapa.
-- Las mismas piezas para NexoSkill (platform_leads) y para cada institución (sales_leads). Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- LAS DE CADA INSTITUCIÓN -----
CREATE TABLE sales_leads_stages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    name VARCHAR(40) NOT NULL CHECK (btrim(name) <> ''),
    position SMALLINT NOT NULL DEFAULT 0,
    kind VARCHAR(5) NOT NULL DEFAULT 'OPEN' CHECK (kind IN ('NEW','OPEN','TRIAL','WON','LOST')),   -- NEW: donde cae quien llega
    chance SMALLINT NOT NULL DEFAULT 50 CHECK (chance BETWEEN 0 AND 100),                          -- para el pronóstico
    UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX ON sales_leads_stages (tenant_id, lower(name));
CREATE UNIQUE INDEX ON sales_leads_stages (tenant_id, kind) WHERE kind <> 'OPEN';
CREATE TABLE sales_leads_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    lead_id UUID NOT NULL,
    kind VARCHAR(8) NOT NULL DEFAULT 'TASK' CHECK (kind IN ('TASK','CALL','WHATSAPP','EMAIL','MEETING','TRIAL')),
    title VARCHAR(160) NOT NULL CHECK (btrim(title) <> ''),
    due_on DATE NOT NULL,
    due_time TIME NULL,
    url VARCHAR(300) NULL CHECK (url ~ '^https://'),
    done_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, lead_id) REFERENCES sales_leads (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sales_leads_tasks (tenant_id, lead_id, due_on) WHERE done_at IS NULL;
CREATE TABLE sales_leads_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    lead_id UUID NOT NULL,
    name VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
    job VARCHAR(80) NULL,
    email VARCHAR(254) NULL,
    phone VARCHAR(20) NULL,
    FOREIGN KEY (tenant_id, lead_id) REFERENCES sales_leads (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sales_leads_contacts (tenant_id, lead_id);
CREATE TABLE sales_leads_proposals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    lead_id UUID NOT NULL,
    title VARCHAR(160) NOT NULL CHECK (btrim(title) <> ''),
    amount NUMERIC(10,2) NULL CHECK (amount >= 0),
    sent_on DATE NOT NULL,
    valid_until DATE NULL,
    status VARCHAR(8) NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT','ACCEPTED','REJECTED')),
    note VARCHAR(4000) NULL,                          -- con el editor: aquí va el archivo
    FOREIGN KEY (tenant_id, lead_id) REFERENCES sales_leads (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sales_leads_proposals (tenant_id, lead_id);
CREATE TABLE sales_leads_views (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    owner_id UUID NOT NULL,
    name VARCHAR(60) NOT NULL CHECK (btrim(name) <> ''),
    shared BOOLEAN NOT NULL DEFAULT FALSE,            -- la ve todo el equipo
    filters_json JSONB NOT NULL,
    FOREIGN KEY (tenant_id, owner_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sales_leads_views (tenant_id, owner_id);
-- Cuánto estuvo en cada etapa
CREATE TABLE sales_leads_moves (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    lead_id UUID NOT NULL,
    stage_id UUID NOT NULL,
    entered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    left_at TIMESTAMPTZ NULL,
    FOREIGN KEY (tenant_id, lead_id) REFERENCES sales_leads (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, stage_id) REFERENCES sales_leads_stages (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sales_leads_moves (tenant_id, lead_id) WHERE left_at IS NULL;

-- ----- LAS DE NEXOSKILL: nexo_app no las lee -----
CREATE TABLE platform_leads_stages (LIKE sales_leads_stages INCLUDING DEFAULTS INCLUDING CONSTRAINTS);
CREATE TABLE platform_leads_tasks (LIKE sales_leads_tasks INCLUDING DEFAULTS INCLUDING CONSTRAINTS);
CREATE TABLE platform_leads_contacts (LIKE sales_leads_contacts INCLUDING DEFAULTS INCLUDING CONSTRAINTS);
CREATE TABLE platform_leads_proposals (LIKE sales_leads_proposals INCLUDING DEFAULTS INCLUDING CONSTRAINTS);
CREATE TABLE platform_leads_views (LIKE sales_leads_views INCLUDING DEFAULTS INCLUDING CONSTRAINTS);
CREATE TABLE platform_leads_moves (LIKE sales_leads_moves INCLUDING DEFAULTS INCLUDING CONSTRAINTS);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['stages','tasks','contacts','proposals','views','moves'] LOOP
    EXECUTE format('ALTER TABLE platform_leads_%s DROP COLUMN tenant_id, ADD PRIMARY KEY (id)', t);
    IF t NOT IN ('stages','views') THEN
      EXECUTE format('ALTER TABLE platform_leads_%s ADD FOREIGN KEY (lead_id) REFERENCES platform_leads (id) ON DELETE CASCADE', t);
      EXECUTE format('CREATE INDEX ON platform_leads_%s (lead_id)', t);
    END IF;
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON platform_leads_%s TO nexo_platform', t);
  END LOOP;
END $$;
CREATE UNIQUE INDEX ON platform_leads_stages (lower(name));
CREATE UNIQUE INDEX ON platform_leads_stages (kind) WHERE kind <> 'OPEN';
ALTER TABLE platform_leads_moves ADD FOREIGN KEY (stage_id) REFERENCES platform_leads_stages (id) ON DELETE CASCADE;
ALTER TABLE platform_leads_views ADD FOREIGN KEY (owner_id) REFERENCES platform_admins (id) ON DELETE CASCADE;
INSERT INTO platform_leads_stages (name, position, kind, chance) VALUES
    ('Nuevo', 1, 'NEW', 10), ('Contactado', 2, 'OPEN', 20), ('Demo', 3, 'OPEN', 40), ('Prueba', 4, 'TRIAL', 60),
    ('Propuesta', 5, 'OPEN', 70), ('Negociación', 6, 'OPEN', 80), ('Ganado', 7, 'WON', 100), ('Perdido', 8, 'LOST', 0);

-- ----- CADA PROSPECTO -----
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['sales_leads','platform_leads'] LOOP
    EXECUTE format('ALTER TABLE %1$I
        DROP CONSTRAINT %1$s_source_check,
        ALTER COLUMN source TYPE VARCHAR(8),
        ADD CONSTRAINT %1$s_source_check CHECK (source IN (''WEB'',''MANUAL'',''WHATSAPP'',''PHONE'',''BLOG'',''REFERRAL'',''TEACHER'',''EVENT'',''IMPORT'')),
        ADD COLUMN stage_id UUID NULL,
        ADD COLUMN stage_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        ADD COLUMN closed_at TIMESTAMPTZ NULL,
        ADD COLUMN lost_reason VARCHAR(200) NULL,
        ADD COLUMN owner_id UUID NULL,
        ADD COLUMN amount NUMERIC(10,2) NULL CHECK (amount >= 0),
        ADD COLUMN close_on DATE NULL,
        ADD COLUMN plan VARCHAR(60) NULL,
        ADD COLUMN ruc VARCHAR(11) NULL CHECK (ruc ~ ''^[0-9]{8,11}$''),
        ADD COLUMN city VARCHAR(80) NULL,
        ADD COLUMN uses_now VARCHAR(80) NULL,
        ADD COLUMN tags TEXT[] NOT NULL DEFAULT ''{}'' CHECK (cardinality(tags) <= 10),
        ADD COLUMN no_contact BOOLEAN NOT NULL DEFAULT FALSE', t);
    EXECUTE format('ALTER TABLE %s_notes
        ADD COLUMN kind VARCHAR(8) NOT NULL DEFAULT ''NOTE'' CHECK (kind IN (''NOTE'',''CALL'',''WHATSAPP'',''EMAIL'',''MEETING'',''SYSTEM'')),
        ADD COLUMN minutes SMALLINT NULL CHECK (minutes BETWEEN 1 AND 600)', t);
  END LOOP;
END $$;
-- El aula que nació de este prospecto
ALTER TABLE platform_leads
    ADD COLUMN client_id UUID NULL REFERENCES tenants (id) ON DELETE SET NULL,
    ADD COLUMN trial_until DATE NULL;

-- Lo que ya había pasa a las tablas nuevas
CREATE POLICY owner_once ON sales_leads TO nexo_owner USING (true) WITH CHECK (true);
CREATE POLICY owner_once ON sales_leads_notes TO nexo_owner USING (true) WITH CHECK (true);
INSERT INTO sales_leads_stages (tenant_id, name, position, kind, chance)
    SELECT t.tenant_id, s.name, s.position, s.kind, s.chance FROM (SELECT DISTINCT tenant_id FROM sales_leads) t
    CROSS JOIN (VALUES ('Nuevo', 1, 'NEW', 10), ('En conversación', 2, 'OPEN', 30), ('Por matricularse', 3, 'OPEN', 70), ('Se matriculó', 4, 'WON', 100), ('No se matriculó', 5, 'LOST', 0)) AS s (name, position, kind, chance);
UPDATE sales_leads l SET stage_id = s.id, stage_at = l.created_at, closed_at = CASE WHEN l.stage IN ('WON','LOST') THEN l.created_at END
    FROM sales_leads_stages s WHERE s.tenant_id = l.tenant_id AND s.name = CASE l.stage WHEN 'NEW' THEN 'Nuevo' WHEN 'TALKING' THEN 'En conversación' WHEN 'PROPOSAL' THEN 'Por matricularse' WHEN 'WON' THEN 'Se matriculó' ELSE 'No se matriculó' END;
UPDATE platform_leads l SET stage_id = s.id, stage_at = l.created_at, closed_at = CASE WHEN l.stage IN ('WON','LOST') THEN l.created_at END
    FROM platform_leads_stages s WHERE s.name = CASE l.stage WHEN 'NEW' THEN 'Nuevo' WHEN 'TALKING' THEN 'Contactado' WHEN 'PROPOSAL' THEN 'Propuesta' WHEN 'WON' THEN 'Ganado' ELSE 'Perdido' END;
INSERT INTO sales_leads_tasks (tenant_id, lead_id, title, due_on) SELECT tenant_id, id, next_step, next_on FROM sales_leads WHERE next_step IS NOT NULL;
INSERT INTO platform_leads_tasks (lead_id, title, due_on) SELECT id, next_step, next_on FROM platform_leads WHERE next_step IS NOT NULL;
INSERT INTO sales_leads_moves (tenant_id, lead_id, stage_id, entered_at) SELECT tenant_id, id, stage_id, created_at FROM sales_leads;
INSERT INTO platform_leads_moves (lead_id, stage_id, entered_at) SELECT id, stage_id, created_at FROM platform_leads;
UPDATE sales_leads_notes SET kind = 'SYSTEM' WHERE body ~ '^Pasó de «.*» a «.*»\.$';
UPDATE platform_leads_notes SET kind = 'SYSTEM' WHERE body ~ '^Pasó de «.*» a «.*»\.$';
DROP POLICY owner_once ON sales_leads;
DROP POLICY owner_once ON sales_leads_notes;

ALTER TABLE sales_leads
    DROP COLUMN stage, DROP COLUMN next_step, DROP COLUMN next_on, ALTER COLUMN stage_id SET NOT NULL,
    ADD FOREIGN KEY (tenant_id, stage_id) REFERENCES sales_leads_stages (tenant_id, id),
    ADD FOREIGN KEY (tenant_id, owner_id) REFERENCES users (tenant_id, id) ON DELETE SET NULL (owner_id);
ALTER TABLE platform_leads
    DROP COLUMN stage, DROP COLUMN next_step, DROP COLUMN next_on, ALTER COLUMN stage_id SET NOT NULL,
    ADD FOREIGN KEY (stage_id) REFERENCES platform_leads_stages (id),
    ADD FOREIGN KEY (owner_id) REFERENCES platform_admins (id) ON DELETE SET NULL;
CREATE INDEX ON sales_leads (tenant_id, stage_id, created_at DESC);
CREATE INDEX ON platform_leads (stage_id, created_at DESC);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['sales_leads_stages','sales_leads_tasks','sales_leads_contacts','sales_leads_proposals','sales_leads_views','sales_leads_moves'] LOOP
    EXECUTE format('CALL app._base(%L)', t);
    -- Son de la institución: el equipo de NexoSkill no los ve
    EXECUTE format('DROP POLICY platform_all ON %I', t);
    EXECUTE format('CREATE POLICY platform_all ON %I TO nexo_platform USING (false) WITH CHECK (false)', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %I FROM nexo_platform', t);
    IF t <> 'sales_leads_views' THEN
      EXECUTE format('CREATE POLICY l_all ON %I USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR'')) WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR''))', t);
    END IF;
  END LOOP;
END $$;
-- Una vista guardada la cambia solo quien la creó; las demás personas la ven si es del equipo
CREATE POLICY v_sel ON sales_leads_views FOR SELECT USING (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR' AND (shared OR owner_id = app.user_id()));
CREATE POLICY v_ins ON sales_leads_views FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR' AND owner_id = app.user_id());
CREATE POLICY v_upd ON sales_leads_views FOR UPDATE USING (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR' AND owner_id = app.user_id()) WITH CHECK (tenant_id = app.tenant_id() AND owner_id = app.user_id());
CREATE POLICY v_del ON sales_leads_views FOR DELETE USING (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR' AND owner_id = app.user_id());
