-- ============================================================================
-- 11 · MOODLE (LTI Y COMPLEMENTO), SCORM, WHATSAPP, NOTIFICACIONES
-- `certificates` viene de Capacita360.
-- ============================================================================
SET ROLE nexo_owner;

-- Llaves de firma de NexoSkill como herramienta. La privada va cifrada (KMS o APP_KEY).
CREATE TABLE lti_tool_keys (
    kid VARCHAR(64) PRIMARY KEY,
    public_jwk JSONB NOT NULL,
    private_key_encrypted TEXT NOT NULL,
    active_from TIMESTAMPTZ NOT NULL DEFAULT now(),
    retired_at TIMESTAMPTZ NULL
);
GRANT ALL ON lti_tool_keys TO nexo_platform;

CREATE TABLE lti_platforms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    name VARCHAR(160) NOT NULL,
    issuer VARCHAR(255) NOT NULL,
    client_id VARCHAR(120) NOT NULL,
    auth_login_url TEXT NOT NULL,
    auth_token_url TEXT NOT NULL,
    jwks_url TEXT NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISABLED')),
    last_verified_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id), UNIQUE (issuer, client_id)      -- una plataforma pertenece a un solo tenant
);
CALL app.rls_staff('lti_platforms');

-- Registro dinámico: el administrador pega un enlace en Moodle y las dos partes se intercambian los datos.
CREATE TABLE lti_registrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    token_hash CHAR(64) UNIQUE NOT NULL,         -- SHA-256; un solo uso
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ NULL,
    platform_id UUID NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, platform_id) REFERENCES lti_platforms (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CALL app.rls_staff('lti_registrations');

CREATE TABLE lti_deployments (
    tenant_id UUID NOT NULL,
    platform_id UUID NOT NULL,
    deployment_id VARCHAR(120) NOT NULL,
    PRIMARY KEY (tenant_id, platform_id, deployment_id),
    FOREIGN KEY (tenant_id, platform_id) REFERENCES lti_platforms (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_staff('lti_deployments');

CREATE TABLE lti_user_links (
    tenant_id UUID NOT NULL,
    platform_id UUID NOT NULL,
    subject VARCHAR(255) NOT NULL,               -- claim "sub"; nunca se enlaza solo por correo
    user_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, platform_id, subject),
    FOREIGN KEY (tenant_id, platform_id) REFERENCES lti_platforms (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON lti_user_links (tenant_id, user_id);
CALL app.rls_system('lti_user_links');

CREATE TABLE lti_contexts (                      -- curso de Moodle ↔ sección de NexoSkill
    tenant_id UUID NOT NULL,
    platform_id UUID NOT NULL,
    context_id VARCHAR(255) NOT NULL,
    edition_id UUID NOT NULL,
    memberships_url TEXT NULL,                   -- NRPS
    last_roster_sync_at TIMESTAMPTZ NULL,
    PRIMARY KEY (tenant_id, platform_id, context_id),
    FOREIGN KEY (tenant_id, platform_id) REFERENCES lti_platforms (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, edition_id) REFERENCES course_editions (tenant_id, id)
);
CALL app.rls_staff('lti_contexts');

CREATE TABLE lti_resource_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    platform_id UUID NOT NULL,
    resource_link_id VARCHAR(255) NOT NULL,
    assessment_id UUID NOT NULL,
    lineitem_url TEXT NULL,                      -- AGS
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, platform_id, resource_link_id),
    FOREIGN KEY (tenant_id, platform_id) REFERENCES lti_platforms (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, assessment_id) REFERENCES assessments (tenant_id, id)
);
CALL app.rls_staff('lti_resource_links');

CREATE TABLE lti_grade_syncs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    resource_link_row_id UUID NOT NULL,
    submission_id UUID NOT NULL,
    score_given NUMERIC(6,2) NOT NULL,
    score_maximum NUMERIC(6,2) NOT NULL,
    status VARCHAR(8) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SENT','FAILED')),
    http_status SMALLINT NULL,
    attempts SMALLINT NOT NULL DEFAULT 0,
    last_error TEXT NULL,
    sent_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, resource_link_row_id, submission_id),
    FOREIGN KEY (tenant_id, resource_link_row_id) REFERENCES lti_resource_links (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, submission_id) REFERENCES submissions (tenant_id, id)
);
CALL app.rls_staff('lti_grade_syncs');

-- ---- Complemento qtype_nexo: preguntas dentro del cuestionario de Moodle
CREATE TABLE qtype_sites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    site_url TEXT NOT NULL CHECK (site_url ~ '^https://'),
    key_id VARCHAR(32) UNIQUE NOT NULL,          -- viaja en cada petición firmada
    secret_encrypted TEXT NOT NULL,              -- HMAC; se muestra una sola vez
    moodle_version VARCHAR(20) NULL,
    plugin_version VARCHAR(20) NULL,
    status VARCHAR(8) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REVOKED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, site_url)
);
CALL app.rls_system('qtype_sites');

-- Una pregunta entregada a un intento de Moodle. Sin nombre ni correo: solo una referencia opaca.
CREATE TABLE qtype_instances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    site_id UUID NOT NULL,
    attempt_ref VARCHAR(80) NOT NULL,
    question_version_id UUID NOT NULL,
    seed BIGINT NOT NULL,
    variables_json JSONB NULL,
    response_json JSONB NULL,
    response_hash CHAR(64) NULL,
    score_fraction NUMERIC(6,5) NULL CHECK (score_fraction BETWEEN 0 AND 1),
    graded_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, site_id, attempt_ref),    -- repetir la petición devuelve la misma pregunta
    CHECK ((graded_at IS NULL) = (score_fraction IS NULL)),
    FOREIGN KEY (tenant_id, site_id) REFERENCES qtype_sites (tenant_id, id),
    FOREIGN KEY (tenant_id, question_version_id) REFERENCES question_versions (tenant_id, id)
);
CALL app.rls_system('qtype_instances');

CREATE TABLE scorm_exports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    assessment_id UUID NOT NULL,
    standard VARCHAR(10) NOT NULL CHECK (standard IN ('SCORM_12','SCORM_2004','XAPI')),
    status VARCHAR(10) NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED','READY','FAILED')),
    storage_key VARCHAR(255) NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, assessment_id) REFERENCES assessments (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CALL app.rls_staff('scorm_exports');

CREATE TABLE whatsapp_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    phone_e164 VARCHAR(16) NOT NULL CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
    recipient_type VARCHAR(8) NOT NULL CHECK (recipient_type IN ('STUDENT','PARENT')),
    consent_id UUID NOT NULL,
    phone_verified_at TIMESTAMPTZ NULL,
    weekly_digest_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    streak_alerts_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    opted_out_at TIMESTAMPTZ NULL,               -- responder BAJA
    UNIQUE (tenant_id, user_id, phone_e164),
    FOREIGN KEY (tenant_id, consent_id) REFERENCES consents (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CALL app.rls_self('whatsapp_subscriptions');

-- Cómo quiere enterarse cada persona. Sin fila = valores por defecto del servidor.
CREATE TABLE notification_preferences (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    channel VARCHAR(10) NOT NULL CHECK (channel IN ('IN_APP','EMAIL','WHATSAPP')),
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    quiet_hours BOOLEAN NOT NULL DEFAULT TRUE,   -- nada entre 20:00 y 08:00, hora de la institución
    PRIMARY KEY (tenant_id, user_id, channel),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CALL app.rls_self('notification_preferences');

CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    channel VARCHAR(10) NOT NULL CHECK (channel IN ('IN_APP','EMAIL','WHATSAPP')),
    template_code VARCHAR(60) NOT NULL,
    severity VARCHAR(8) NOT NULL DEFAULT 'INFO' CHECK (severity IN ('INFO','SUCCESS','WARNING','URGENT')),
    action_path VARCHAR(255) NULL CHECK (action_path LIKE '/%' AND action_path NOT LIKE '//%'), -- ruta interna; nunca un enlace externo
    payload JSONB NOT NULL DEFAULT '{}',
    dedupe_key VARCHAR(120) NOT NULL,            -- 'digest:2027-W12:<alumno>'
    status VARCHAR(10) NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED','SENT','DELIVERED','READ','FAILED','SKIPPED')),
    provider_message_id VARCHAR(120) NULL,
    cost_pen NUMERIC(8,4) NULL,                  -- descuenta de la bolsa de WhatsApp
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, user_id, channel, dedupe_key),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON notifications (tenant_id, user_id, created_at DESC);
CREATE INDEX ON notifications (tenant_id, channel, created_at) WHERE channel = 'WHATSAPP';
CALL app.rls_result('notifications');

RESET ROLE;
