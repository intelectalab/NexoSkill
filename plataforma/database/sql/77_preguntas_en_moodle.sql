-- Preguntas de NexoSkill dentro del cuestionario de Moodle, con el plugin qtype_nexo.
-- Moodle no manda nombre, correo ni código: cada pregunta de cada intento llega con una referencia al azar.

CREATE TABLE qtype_sites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    origin VARCHAR(255) NOT NULL CHECK (origin ~ '^https?://[^/]+$'),   -- el único sitio que puede mostrarlas en un marco
    key_id CHAR(16) NOT NULL UNIQUE,
    secret_enc TEXT NOT NULL,                                           -- se muestra una sola vez
    moodle_version VARCHAR(40) NULL,
    plugin_version VARCHAR(40) NULL,
    status VARCHAR(8) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISABLED')),
    last_used_at TIMESTAMPTZ NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, origin),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON qtype_sites (tenant_id, created_by);
CALL app.rls_system('qtype_sites');

-- La versión y los números que le tocaron a un intento: pedirla otra vez, o recalificar, da siempre lo mismo
CREATE TABLE qtype_instances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    site_id UUID NOT NULL,
    attempt_ref CHAR(40) NOT NULL CHECK (attempt_ref ~ '^[0-9a-f]{40}$'),
    question_version_id UUID NOT NULL,
    seed BIGINT NOT NULL,
    response_json JSONB NULL,
    score_fraction NUMERIC(6,5) NULL CHECK (score_fraction BETWEEN 0 AND 1),
    graded_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, site_id, attempt_ref),
    CHECK ((graded_at IS NULL) = (score_fraction IS NULL)),
    FOREIGN KEY (tenant_id, site_id) REFERENCES qtype_sites (tenant_id, id),
    FOREIGN KEY (tenant_id, question_version_id) REFERENCES question_versions (tenant_id, id)
);
CREATE INDEX ON qtype_instances (tenant_id, question_version_id);
CALL app.rls_system('qtype_instances');
