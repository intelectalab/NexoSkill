-- Consultas a la institución y a NexoSkill, y el Libro de Reclamaciones de cada una.
-- Corre como nexo_owner, dentro de una migración de Laravel.

INSERT INTO permissions (code, name) VALUES ('support.manage', 'Atender consultas y reclamaciones')
ON CONFLICT (code) DO UPDATE SET name = excluded.name;

-- La ruta del libro de NexoSkill en el sitio principal
ALTER TABLE tenants ADD CONSTRAINT tenants_slug_not_the_book CHECK (slug <> 'libro-de-reclamaciones');

-- ----- CONSULTAS: INSTITUTION las atiende la administración; PLATFORM las hace la administración y las atiende NexoSkill -----
CREATE TABLE support_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    scope VARCHAR(11) NOT NULL CHECK (scope IN ('INSTITUTION','PLATFORM')),
    author_id UUID NOT NULL,
    subject VARCHAR(120) NOT NULL CHECK (btrim(subject) <> ''),
    topic VARCHAR(12) NOT NULL CHECK (topic IN ('COURSES','GRADES','CERTIFICATES','ACCOUNT','PAYMENTS','OTHER')),
    priority VARCHAR(6) NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('HIGH','MEDIUM','LOW')),
    status VARCHAR(8) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ANSWERED','CLOSED')),
    author_unread BOOLEAN NOT NULL DEFAULT FALSE,     -- hay una respuesta que quien preguntó no abrió
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON support_tickets (tenant_id, scope, status, last_at DESC);
CREATE INDEX ON support_tickets (tenant_id, author_id, last_at DESC);
CREATE INDEX ON support_tickets (status, last_at DESC) WHERE scope = 'PLATFORM';
CALL app._base('support_tickets');
CREATE POLICY s_all ON support_tickets
    USING (tenant_id = app.tenant_id() AND (app.is_system() OR author_id = app.user_id() OR app.role() = 'COORDINATOR'))
    WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR author_id = app.user_id() OR app.role() = 'COORDINATOR'));
REVOKE UPDATE, DELETE ON support_tickets FROM nexo_app, nexo_platform;
GRANT UPDATE (priority, status, author_unread, last_at) ON support_tickets TO nexo_app, nexo_platform;
-- Lo que un alumno o una familia le cuenta a su institución no lo lee el equipo de NexoSkill
DROP POLICY platform_all ON support_tickets;
CREATE POLICY platform_all ON support_tickets TO nexo_platform USING (scope = 'PLATFORM') WITH CHECK (scope = 'PLATFORM');

CREATE TABLE support_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    ticket_id UUID NOT NULL,
    author_id UUID NULL,
    platform_admin_id UUID NULL REFERENCES platform_admins (id),
    body VARCHAR(2000) NOT NULL CHECK (btrim(body) <> ''),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CHECK ((author_id IS NULL) <> (platform_admin_id IS NULL)),
    FOREIGN KEY (tenant_id, ticket_id) REFERENCES support_tickets (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON support_messages (tenant_id, ticket_id, created_at);
CALL app._base('support_messages');
CREATE POLICY m_sel ON support_messages FOR SELECT USING (tenant_id = app.tenant_id() AND EXISTS (SELECT 1 FROM support_tickets t WHERE t.id = ticket_id));
CREATE POLICY m_ins ON support_messages FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND author_id = app.user_id() AND platform_admin_id IS NULL AND EXISTS (SELECT 1 FROM support_tickets t WHERE t.id = ticket_id));
REVOKE UPDATE, DELETE ON support_messages FROM nexo_app, nexo_platform;   -- lo dicho queda
DROP POLICY platform_all ON support_messages;
CREATE POLICY platform_all ON support_messages TO nexo_platform USING (EXISTS (SELECT 1 FROM support_tickets t WHERE t.id = ticket_id)) WITH CHECK (EXISTS (SELECT 1 FROM support_tickets t WHERE t.id = ticket_id));

-- ----- LIBRO DE RECLAMACIONES: la hoja no se cambia ni se borra; solo se le agrega la respuesta, una vez -----
CREATE FUNCTION app.lock_complaint_answer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.answered_at IS NOT NULL THEN RAISE EXCEPTION 'La respuesta de una reclamación no se cambia'; END IF;
  RETURN NEW;
END $$;

CREATE TABLE complaints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    code VARCHAR(16) NOT NULL,                        -- LR-2027-0001: correlativo de cada año
    kind VARCHAR(9) NOT NULL CHECK (kind IN ('CLAIM','GRIEVANCE')),   -- reclamo y queja
    name VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
    document VARCHAR(20) NOT NULL CHECK (btrim(document) <> ''),
    email VARCHAR(254) NOT NULL,
    phone VARCHAR(20) NULL,
    address VARCHAR(200) NOT NULL CHECK (btrim(address) <> ''),
    guardian VARCHAR(120) NULL,                       -- si quien reclama es menor de edad
    service VARCHAR(160) NOT NULL CHECK (btrim(service) <> ''),
    amount NUMERIC(10,2) NULL CHECK (amount >= 0),
    detail VARCHAR(3000) NOT NULL CHECK (btrim(detail) <> ''),
    request VARCHAR(1000) NOT NULL CHECK (btrim(request) <> ''),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    due_on DATE NOT NULL,
    answer VARCHAR(3000) NULL,
    answered_at TIMESTAMPTZ NULL,
    answered_by UUID NULL,
    UNIQUE (tenant_id, code),
    CHECK ((answer IS NULL) = (answered_at IS NULL)),
    FOREIGN KEY (tenant_id, answered_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON complaints (tenant_id, created_at DESC);
CALL app._base('complaints');
CREATE POLICY c_all ON complaints
    USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'))
    WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'));
DROP POLICY platform_all ON complaints;               -- es entre la institución y quien reclama
CREATE POLICY platform_all ON complaints TO nexo_platform USING (false) WITH CHECK (false);
REVOKE UPDATE, DELETE ON complaints FROM nexo_app;
REVOKE INSERT, UPDATE, DELETE ON complaints FROM nexo_platform;
GRANT UPDATE (answer, answered_at, answered_by) ON complaints TO nexo_app;
CREATE TRIGGER complaints_answer BEFORE UPDATE ON complaints FOR EACH ROW EXECUTE FUNCTION app.lock_complaint_answer();

-- El libro de NexoSkill, para quien contrató la plataforma. nexo_app no lo lee
CREATE TABLE platform_complaints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(16) NOT NULL UNIQUE,
    kind VARCHAR(9) NOT NULL CHECK (kind IN ('CLAIM','GRIEVANCE')),
    name VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
    document VARCHAR(20) NOT NULL CHECK (btrim(document) <> ''),
    email VARCHAR(254) NOT NULL,
    phone VARCHAR(20) NULL,
    address VARCHAR(200) NOT NULL CHECK (btrim(address) <> ''),
    guardian VARCHAR(120) NULL,
    service VARCHAR(160) NOT NULL CHECK (btrim(service) <> ''),
    amount NUMERIC(10,2) NULL CHECK (amount >= 0),
    detail VARCHAR(3000) NOT NULL CHECK (btrim(detail) <> ''),
    request VARCHAR(1000) NOT NULL CHECK (btrim(request) <> ''),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    due_on DATE NOT NULL,
    answer VARCHAR(3000) NULL,
    answered_at TIMESTAMPTZ NULL,
    answered_by UUID NULL REFERENCES platform_admins (id),
    CHECK ((answer IS NULL) = (answered_at IS NULL))
);
CREATE INDEX ON platform_complaints (created_at DESC);
GRANT SELECT, INSERT ON platform_complaints TO nexo_platform;
GRANT UPDATE (answer, answered_at, answered_by) ON platform_complaints TO nexo_platform;
CREATE TRIGGER platform_complaints_answer BEFORE UPDATE ON platform_complaints FOR EACH ROW EXECUTE FUNCTION app.lock_complaint_answer();
