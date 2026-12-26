-- El equipo de NexoSkill con sus roles, y los tickets de soporte: áreas, plazos, notas internas, historial y calificación.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- EQUIPO DE NEXOSKILL: se guardan permisos, no nombres; un rol nuevo se crea sin programar -----
CREATE TABLE platform_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(60) NOT NULL UNIQUE CHECK (btrim(name) <> ''),
    is_owner BOOLEAN NOT NULL DEFAULT FALSE,          -- puede todo; no se cambia ni se borra
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ON platform_roles (is_owner) WHERE is_owner;
CREATE TABLE platform_role_permissions (
    role_id UUID NOT NULL REFERENCES platform_roles (id) ON DELETE CASCADE,
    permission VARCHAR(40) NOT NULL,
    PRIMARY KEY (role_id, permission)
);
CREATE TABLE platform_admin_roles (
    admin_id UUID NOT NULL REFERENCES platform_admins (id) ON DELETE CASCADE,
    role_id UUID NOT NULL REFERENCES platform_roles (id),
    PRIMARY KEY (admin_id, role_id)
);
-- Con este enlace la persona elige su contraseña. Se guarda la huella, nunca el enlace
CREATE TABLE platform_invites (
    admin_id UUID PRIMARY KEY REFERENCES platform_admins (id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_roles, platform_role_permissions, platform_admin_roles, platform_invites TO nexo_platform;

INSERT INTO platform_roles (name, is_owner) VALUES ('Dueño', TRUE), ('Soporte', FALSE), ('Ventas', FALSE), ('Cobros', FALSE), ('Contenido', FALSE);
INSERT INTO platform_role_permissions (role_id, permission)
    SELECT r.id, p.permission FROM platform_roles r JOIN (VALUES
        ('Soporte', 'support'), ('Soporte', 'institutions.view'), ('Ventas', 'leads'), ('Cobros', 'support'), ('Cobros', 'institutions.view'), ('Contenido', 'site')
    ) AS p (role, permission) ON p.role = r.name;
-- Las cuentas que ya existen quedan como Dueño
INSERT INTO platform_admin_roles (admin_id, role_id) SELECT a.id, r.id FROM platform_admins a CROSS JOIN platform_roles r WHERE r.is_owner;

CREATE FUNCTION app.keep_an_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    -- Uno a la vez: dos dueños no pueden quitarse entre sí al mismo tiempo
    PERFORM pg_advisory_xact_lock(hashtext('platform_owner'));
    IF NOT EXISTS (SELECT 1 FROM platform_admins a JOIN platform_admin_roles x ON x.admin_id = a.id JOIN platform_roles r ON r.id = x.role_id WHERE r.is_owner AND a.status = 'ACTIVE') THEN
        RAISE EXCEPTION 'NexoSkill no puede quedarse sin un dueño' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NULL;
END $$;
CREATE TRIGGER keep_an_owner AFTER DELETE OR UPDATE ON platform_admin_roles FOR EACH STATEMENT EXECUTE FUNCTION app.keep_an_owner();
CREATE TRIGGER keep_an_owner AFTER UPDATE OF status ON platform_admins FOR EACH STATEMENT EXECUTE FUNCTION app.keep_an_owner();

-- ----- ÁREAS: quién atiende, en cuánto tiempo y en qué horas. Las de cada institución y las de NexoSkill -----
CREATE TABLE support_areas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    name VARCHAR(40) NOT NULL CHECK (btrim(name) <> ''),
    position SMALLINT NOT NULL DEFAULT 0,
    topics TEXT[] NOT NULL DEFAULT '{}',              -- los temas que le llegan
    urgent_hours SMALLINT NOT NULL DEFAULT 1 CHECK (urgent_hours BETWEEN 1 AND 500),
    high_hours SMALLINT NOT NULL DEFAULT 4 CHECK (high_hours BETWEEN 1 AND 500),
    medium_hours SMALLINT NOT NULL DEFAULT 10 CHECK (medium_hours BETWEEN 1 AND 500),
    low_hours SMALLINT NOT NULL DEFAULT 30 CHECK (low_hours BETWEEN 1 AND 500),
    days SMALLINT[] NOT NULL DEFAULT '{1,2,3,4,5}' CHECK (cardinality(days) BETWEEN 1 AND 7),
    opens TIME NOT NULL DEFAULT '08:00',
    closes TIME NOT NULL DEFAULT '18:00',
    share VARCHAR(6) NOT NULL DEFAULT 'MANUAL' CHECK (share IN ('MANUAL','LEAST')),   -- LEAST: al que tiene menos abiertos
    CHECK (closes > opens),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, name)
);
CREATE TABLE platform_support_areas (LIKE support_areas INCLUDING DEFAULTS INCLUDING CONSTRAINTS);
ALTER TABLE platform_support_areas DROP COLUMN tenant_id, ADD PRIMARY KEY (id), ADD UNIQUE (name);
INSERT INTO platform_support_areas (name, position, topics) VALUES
    ('Técnica', 1, '{COURSES,ACCOUNT,OTHER}'), ('Pagos', 2, '{PAYMENTS}'), ('Capacitación', 3, '{GRADES,CERTIFICATES}'), ('Ventas', 4, '{}');

CREATE TABLE support_area_people (
    tenant_id UUID NOT NULL,
    area_id UUID NOT NULL,
    person_id UUID NOT NULL,
    leads BOOLEAN NOT NULL DEFAULT FALSE,
    away_until DATE NULL,                             -- de vacaciones no recibe
    PRIMARY KEY (tenant_id, area_id, person_id),
    FOREIGN KEY (tenant_id, area_id) REFERENCES support_areas (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, person_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX ON support_area_people (tenant_id, area_id) WHERE leads;
CREATE TABLE platform_support_area_people (
    area_id UUID NOT NULL REFERENCES platform_support_areas (id) ON DELETE CASCADE,
    person_id UUID NOT NULL REFERENCES platform_admins (id) ON DELETE CASCADE,
    leads BOOLEAN NOT NULL DEFAULT FALSE,
    away_until DATE NULL,
    PRIMARY KEY (area_id, person_id)
);
CREATE UNIQUE INDEX ON platform_support_area_people (area_id) WHERE leads;

-- Respuestas guardadas
CREATE TABLE support_replies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    title VARCHAR(80) NOT NULL CHECK (btrim(title) <> ''),
    body VARCHAR(5000) NOT NULL CHECK (btrim(body) <> ''),
    UNIQUE (tenant_id, title)
);
CREATE TABLE platform_support_replies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(80) NOT NULL UNIQUE CHECK (btrim(title) <> ''),
    body VARCHAR(5000) NOT NULL CHECK (btrim(body) <> '')
);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['support_areas','support_area_people','support_replies'] LOOP
    CALL app._base(t::regclass);
    EXECUTE format('CREATE POLICY s_all ON %s USING (tenant_id = app.tenant_id() AND app.role() IN (''COORDINATOR'',''SYSTEM'')) WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN (''COORDINATOR'',''SYSTEM''))', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_support_areas, platform_support_area_people, platform_support_replies TO nexo_platform;
GRANT SELECT (id, name, position, topics, urgent_hours, high_hours, medium_hours, low_hours, days, opens, closes) ON platform_support_areas TO nexo_app;   -- quien pregunta elige el área

-- ----- TICKETS -----
CREATE SEQUENCE platform_ticket_number;
GRANT USAGE ON SEQUENCE platform_ticket_number TO nexo_app, nexo_platform;
ALTER TABLE support_tickets
    DROP CONSTRAINT support_tickets_priority_check, DROP CONSTRAINT support_tickets_status_check,
    ALTER COLUMN status TYPE VARCHAR(11),
    ADD COLUMN number INTEGER NULL,                   -- TK-0412: uno para NexoSkill y otro para cada institución
    ADD COLUMN impact VARCHAR(8) NULL CHECK (impact IN ('BLOCKED','PARTIAL','QUESTION')),
    ADD COLUMN area_id UUID NULL,
    ADD COLUMN platform_area_id UUID NULL REFERENCES platform_support_areas (id),
    ADD COLUMN assignee_id UUID NULL,
    ADD COLUMN platform_assignee_id UUID NULL REFERENCES platform_admins (id),
    ADD COLUMN due_at TIMESTAMPTZ NULL,               -- nulo: el reloj está detenido o ya se resolvió
    ADD COLUMN warn_at TIMESTAMPTZ NULL,
    ADD COLUMN minutes_left INTEGER NULL,             -- de horas hábiles, con el reloj detenido
    ADD COLUMN told SMALLINT NOT NULL DEFAULT 0,      -- 1: se avisó que vence; 2: a quien dirige el área; 3: a la dirección
    ADD COLUMN first_answer_at TIMESTAMPTZ NULL,
    ADD COLUMN solved_at TIMESTAMPTZ NULL,
    ADD COLUMN late BOOLEAN NOT NULL DEFAULT FALSE,   -- se venció alguna vez
    ADD COLUMN rating SMALLINT NULL CHECK (rating BETWEEN 1 AND 5),
    ADD COLUMN rating_note VARCHAR(500) NULL,
    ADD COLUMN course_id UUID NULL,
    ADD COLUMN course_title VARCHAR(200) NULL,        -- NexoSkill no lee los cursos: solo el nombre que se le contó
    ADD COLUMN merged_into UUID NULL,
    ADD COLUMN raised_from UUID NULL,                 -- lo elevó la institución desde uno suyo
    ADD COLUMN tags TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 10),
    ADD COLUMN browser VARCHAR(60) NULL,
    ADD COLUMN page VARCHAR(200) NULL,
    ADD FOREIGN KEY (tenant_id, area_id) REFERENCES support_areas (tenant_id, id),
    ADD FOREIGN KEY (tenant_id, assignee_id) REFERENCES users (tenant_id, id),
    ADD FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE SET NULL (course_id),
    ADD FOREIGN KEY (tenant_id, merged_into) REFERENCES support_tickets (tenant_id, id),
    ADD FOREIGN KEY (tenant_id, raised_from) REFERENCES support_tickets (tenant_id, id);
ALTER SEQUENCE platform_ticket_number OWNED BY support_tickets.number;   -- se va con la tabla
CREATE POLICY owner_once ON support_tickets TO nexo_owner USING (true) WITH CHECK (true);
CREATE POLICY owner_once ON support_messages TO nexo_owner USING (true);
UPDATE support_tickets t SET number = n.n,
    status = CASE t.status WHEN 'ANSWERED' THEN 'WAITING' ELSE t.status END,
    solved_at = CASE WHEN t.status = 'CLOSED' THEN t.last_at END,
    first_answer_at = (SELECT min(m.created_at) FROM support_messages m WHERE m.ticket_id = t.id AND m.author_id IS DISTINCT FROM t.author_id),
    platform_area_id = CASE WHEN t.scope = 'PLATFORM' THEN (SELECT a.id FROM platform_support_areas a WHERE t.topic = ANY (a.topics)) END
    FROM (SELECT id, row_number() OVER (PARTITION BY CASE WHEN scope = 'PLATFORM' THEN NULL ELSE tenant_id END ORDER BY created_at, id) AS n FROM support_tickets) n WHERE n.id = t.id;
SELECT setval('platform_ticket_number', greatest(coalesce((SELECT max(number) FROM support_tickets WHERE scope = 'PLATFORM'), 0), 1), EXISTS (SELECT 1 FROM support_tickets WHERE scope = 'PLATFORM'));
DROP POLICY owner_once ON support_tickets;
DROP POLICY owner_once ON support_messages;
ALTER TABLE support_tickets
    ALTER COLUMN number SET NOT NULL,
    ADD CONSTRAINT support_tickets_priority_check CHECK (priority IN ('URGENT','HIGH','MEDIUM','LOW')),
    ADD CONSTRAINT support_tickets_status_check CHECK (status IN ('OPEN','IN_PROGRESS','WAITING','SOLVED','CLOSED')),
    ADD CONSTRAINT support_tickets_side_check CHECK (CASE scope WHEN 'PLATFORM' THEN area_id IS NULL AND assignee_id IS NULL ELSE platform_area_id IS NULL AND platform_assignee_id IS NULL END);
CREATE UNIQUE INDEX ON support_tickets (tenant_id, number) WHERE scope = 'INSTITUTION';
CREATE UNIQUE INDEX ON support_tickets (number) WHERE scope = 'PLATFORM';
CREATE INDEX ON support_tickets (due_at) WHERE due_at IS NOT NULL;
CREATE INDEX ON support_tickets (merged_into) WHERE merged_into IS NOT NULL;
GRANT UPDATE (area_id, platform_area_id, assignee_id, platform_assignee_id, due_at, warn_at, minutes_left, told, first_answer_at, solved_at, late, rating, rating_note, course_id, course_title, merged_into, tags)
    ON support_tickets TO nexo_app, nexo_platform;

-- La nota interna no la lee quien preguntó, ni por la API ni con una consulta mal escrita
ALTER TABLE support_messages ADD COLUMN internal BOOLEAN NOT NULL DEFAULT FALSE;
DROP POLICY m_sel ON support_messages;
CREATE POLICY m_sel ON support_messages FOR SELECT USING (tenant_id = app.tenant_id() AND EXISTS (SELECT 1 FROM support_tickets t WHERE t.id = ticket_id
    AND (NOT internal OR (t.scope = 'INSTITUTION' AND app.role() IN ('COORDINATOR','SYSTEM') AND t.author_id IS DISTINCT FROM app.user_id()))));
DROP POLICY m_ins ON support_messages;
CREATE POLICY m_ins ON support_messages FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND author_id = app.user_id() AND platform_admin_id IS NULL AND EXISTS (SELECT 1 FROM support_tickets t WHERE t.id = ticket_id
    AND (NOT internal OR (t.scope = 'INSTITUTION' AND app.role() IN ('COORDINATOR','SYSTEM')))));

-- Qué cambió y quién lo hizo. Solo lo ve quien atiende
CREATE TABLE support_ticket_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    ticket_id UUID NOT NULL,
    author_id UUID NULL,                              -- las dos vacías: lo hizo el sistema
    platform_admin_id UUID NULL REFERENCES platform_admins (id),
    what VARCHAR(10) NOT NULL CHECK (what IN ('CREATED','AREA','PRIORITY','STATUS','PERSON','COURSE','TAGS','MERGED','RAISED','REOPENED','RATED')),
    before VARCHAR(200) NULL,
    after VARCHAR(200) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (tenant_id, ticket_id) REFERENCES support_tickets (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON support_ticket_events (tenant_id, ticket_id, created_at);
CALL app._base('support_ticket_events');
CREATE POLICY e_sel ON support_ticket_events FOR SELECT USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM')
    AND EXISTS (SELECT 1 FROM support_tickets t WHERE t.id = ticket_id AND t.scope = 'INSTITUTION'));
CREATE POLICY e_ins ON support_ticket_events FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND platform_admin_id IS NULL AND EXISTS (SELECT 1 FROM support_tickets t WHERE t.id = ticket_id));
REVOKE UPDATE, DELETE ON support_ticket_events FROM nexo_app, nexo_platform;
DROP POLICY platform_all ON support_ticket_events;
CREATE POLICY platform_all ON support_ticket_events TO nexo_platform USING (EXISTS (SELECT 1 FROM support_tickets t WHERE t.id = ticket_id)) WITH CHECK (EXISTS (SELECT 1 FROM support_tickets t WHERE t.id = ticket_id));
