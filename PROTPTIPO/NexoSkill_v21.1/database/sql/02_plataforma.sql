-- ============================================================================
-- 02 · PLATAFORMA: DERECHOS DEL PLAN, PERFIL DE INSTITUCIÓN, DOMINIOS, EVENTOS
-- `plans`, `tenants` y `tenant_subscriptions` vienen de Capacita360 (Billing, Tenancy).
-- ============================================================================
SET ROLE nexo_owner;

-- Lo que da derecho cada plan. 1 a 1 con `plans`, que conserva nombre, precio y vigencia.
CREATE TABLE plan_entitlements (
    plan_id UUID PRIMARY KEY REFERENCES plans(id) ON DELETE CASCADE,
    code VARCHAR(40) UNIQUE NOT NULL,
    max_complexity_level SMALLINT NOT NULL CHECK (max_complexity_level BETWEEN 1 AND 5),
    max_concurrent_exam_takers INTEGER NOT NULL CHECK (max_concurrent_exam_takers > 0),
    ai_tutor_monthly_quota INTEGER NOT NULL DEFAULT 0,
    ai_authoring_monthly_quota INTEGER NOT NULL DEFAULT 0,
    photo_review_monthly_quota INTEGER NOT NULL DEFAULT 0,
    whatsapp_monthly_quota INTEGER NOT NULL DEFAULT 0,
    modules JSONB NOT NULL DEFAULT '{}'
);
GRANT SELECT ON plan_entitlements TO nexo_app;
GRANT ALL ON plan_entitlements TO nexo_platform;

-- Datos propios de esta plataforma sobre la institución. Logo y colores siguen en tenant_settings.
CREATE TABLE tenant_profiles (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    segment VARCHAR(12) NOT NULL CHECK (segment IN ('COLEGIO','ACADEMIA','UNIVERSIDAD','MEDICINA','CAPACITACION','EMPRESA','INFANTIL','B2C_PUBLIC')),
    edition VARCHAR(8) NOT NULL DEFAULT 'HIGHER' CHECK (edition IN ('KIDS','SCHOOL','HIGHER','COMPANY')),
    module_overrides JSONB NOT NULL DEFAULT '{}',
    quota_overrides JSONB NOT NULL DEFAULT '{}',
    timezone VARCHAR(50) NOT NULL DEFAULT 'America/Lima',
    substitute_rule VARCHAR(6) NOT NULL DEFAULT 'LOWEST' CHECK (substitute_rule IN ('LOWEST','FIXED')),   -- qué reemplaza el sustitutorio
    teachers_set_substitute BOOLEAN NOT NULL DEFAULT TRUE   -- FALSE = la regla de la institución manda en todos los cursos
);
CALL app._base('tenant_profiles');
CREATE POLICY tp_sel ON tenant_profiles FOR SELECT USING (tenant_id = app.tenant_id());
CREATE POLICY tp_upd ON tenant_profiles FOR UPDATE USING (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR');
REVOKE INSERT, UPDATE, DELETE ON tenant_profiles FROM nexo_app;
GRANT UPDATE (edition, timezone, substitute_rule, teachers_set_substitute) ON tenant_profiles TO nexo_app;      -- nunca cuotas ni módulos

-- Catálogo de tipos de pregunta y categoría de consumo. Mover un tipo o una categoría
-- de plan es cambiar datos, no código. Global: no contiene información de clientes.
CREATE TABLE question_kinds (
    code VARCHAR(24) PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    cost_category VARCHAR(10) NOT NULL CHECK (cost_category IN ('ESSENTIAL','VISUAL','COMPUTE','VOICE')),
    grading VARCHAR(8) NOT NULL DEFAULT 'SERVER' CHECK (grading IN ('SERVER','SYMPY','TEACHER')),
    allowed_in_exam BOOLEAN NOT NULL DEFAULT TRUE,      -- los juegos de repaso no van en exámenes
    has_builder BOOLEAN NOT NULL DEFAULT FALSE,         -- tiene formulario para el docente
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE plan_cost_categories (
    plan_id UUID NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    category VARCHAR(10) NOT NULL CHECK (category IN ('ESSENTIAL','VISUAL','COMPUTE','VOICE','AI')),
    PRIMARY KEY (plan_id, category)
);
GRANT SELECT ON question_kinds, plan_cost_categories TO nexo_app;
GRANT ALL ON question_kinds, plan_cost_categories TO nexo_platform;

CREATE TABLE tenant_domains (
    domain CITEXT PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    verified_at TIMESTAMPTZ NULL
);
CREATE INDEX ON tenant_domains (tenant_id);
CALL app.rls_tenant('tenant_domains');

-- Webhooks entrantes (Culqi, HubSpot, WhatsApp): deduplicación por evento
CREATE TABLE webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider VARCHAR(20) NOT NULL,
    external_event_id VARCHAR(160) NOT NULL,
    payload JSONB NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED','PROCESSED','FAILED','IGNORED')),
    error TEXT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    processed_at TIMESTAMPTZ NULL,
    UNIQUE (provider, external_event_id)
);
GRANT ALL ON webhook_events TO nexo_platform;

-- Outbox: todo efecto externo (LTI, WhatsApp, HubSpot, SUNAT) se registra en la misma
-- transacción del negocio y lo despacha un worker después del commit.
CREATE TABLE outbox_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    topic VARCHAR(60) NOT NULL,                  -- 'lti.grade', 'whatsapp.digest', 'billing.invoice'
    dedupe_key VARCHAR(160) NOT NULL,
    payload JSONB NOT NULL,
    attempts SMALLINT NOT NULL DEFAULT 0,
    available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    dispatched_at TIMESTAMPTZ NULL,
    last_error TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (topic, dedupe_key)
);
CREATE INDEX outbox_pending ON outbox_events (available_at) WHERE dispatched_at IS NULL;
CALL app.rls_system('outbox_events');

RESET ROLE;
