-- El seguimiento de cada institución que ya es cliente: quién la atiende, qué se habló, qué falta hacer y con quién.
-- Es del equipo de NexoSkill: nexo_app no lo lee y la institución no lo ve. Corre como nexo_owner, dentro de una migración de Laravel.

CREATE TABLE platform_clients (
    client_id UUID PRIMARY KEY REFERENCES tenants (id) ON DELETE CASCADE,
    owner_id UUID NULL REFERENCES platform_admins (id) ON DELETE SET NULL,
    tags TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 10)
);
CREATE TABLE platform_clients_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    kind VARCHAR(8) NOT NULL CHECK (kind IN ('NOTE','CALL','WHATSAPP','EMAIL','MEETING','SYSTEM')),
    body VARCHAR(4000) NOT NULL CHECK (btrim(body) <> ''),
    author VARCHAR(160) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON platform_clients_notes (client_id, created_at DESC);
CREATE TABLE platform_clients_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    title VARCHAR(160) NOT NULL CHECK (btrim(title) <> ''),
    due_on DATE NOT NULL,
    due_time TIME NULL,
    done_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON platform_clients_tasks (client_id, due_on) WHERE done_at IS NULL;
CREATE TABLE platform_clients_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
    job VARCHAR(80) NULL,
    email VARCHAR(254) NULL,
    phone VARCHAR(20) NULL,
    CHECK (email IS NOT NULL OR phone IS NOT NULL)
);
CREATE INDEX ON platform_clients_contacts (client_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_clients, platform_clients_notes, platform_clients_tasks, platform_clients_contacts TO nexo_platform;
