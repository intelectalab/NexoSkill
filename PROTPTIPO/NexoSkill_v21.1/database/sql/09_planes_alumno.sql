-- ============================================================================
-- 09 · PLANES PARA EL ALUMNO, SUSCRIPCIONES Y ACCESOS
-- `orders`, `payments`, `coupons`, cuotas e `invoices` vienen de Capacita360 (Sales, Promotions, Invoicing).
-- ============================================================================
SET ROLE nexo_owner;

-- Planes de autoformación que cada institución vende a sus alumnos.
CREATE TABLE learner_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    code VARCHAR(40) NOT NULL,
    name VARCHAR(120) NOT NULL,
    price_monthly NUMERIC(10,2) NOT NULL CHECK (price_monthly >= 0),   -- incluye IGV
    max_complexity_level SMALLINT NOT NULL CHECK (max_complexity_level BETWEEN 1 AND 5),
    daily_question_limit INTEGER NULL,           -- NULL = sin límite
    max_active_path_topics INTEGER NULL,
    ai_tutor_monthly_quota INTEGER NOT NULL DEFAULT 0,
    photo_review_monthly_quota INTEGER NOT NULL DEFAULT 0,
    source_pages_monthly_quota INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, code)
);
CALL app.rls_tenant('learner_plans');

-- Un pedido de Capacita360 solo podía llevar cursos: ahora también un plan o un banco.
ALTER TABLE order_items ALTER COLUMN course_id DROP NOT NULL,
    ADD COLUMN learner_plan_id UUID NULL, ADD COLUMN bank_id UUID NULL,
    ADD CONSTRAINT order_items_one_product CHECK (num_nonnulls(course_id, learner_plan_id, bank_id) = 1),
    ADD FOREIGN KEY (tenant_id, learner_plan_id) REFERENCES learner_plans (tenant_id, id),
    ADD FOREIGN KEY (tenant_id, bank_id) REFERENCES question_banks (tenant_id, id);

CREATE TABLE student_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    learner_plan_id UUID NOT NULL,
    renewal_mode VARCHAR(9) NOT NULL CHECK (renewal_mode IN ('AUTOMATIC','MANUAL')), -- tarjeta / Yape y efectivo
    provider_subscription_id VARCHAR(120) NULL UNIQUE,
    status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAST_DUE','CANCELLED','EXPIRED')),
    current_period_start TIMESTAMPTZ NOT NULL,
    current_period_end TIMESTAMPTZ NOT NULL,
    cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (tenant_id, id),
    CHECK (current_period_end > current_period_start),
    FOREIGN KEY (tenant_id, learner_plan_id) REFERENCES learner_plans (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE UNIQUE INDEX one_live_subscription ON student_subscriptions (tenant_id, user_id) WHERE status IN ('ACTIVE','PAST_DUE');
CREATE INDEX subscriptions_due ON student_subscriptions (current_period_end) WHERE status IN ('ACTIVE','PAST_DUE');
CALL app.rls_result('student_subscriptions');

-- Acceso temporal a un banco (compra única) o a un nivel (premio por referidos)
CREATE TABLE access_grants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    bank_id UUID NULL,                           -- NULL = nivel general
    max_complexity_level SMALLINT NOT NULL CHECK (max_complexity_level BETWEEN 1 AND 5),
    source_type VARCHAR(10) NOT NULL CHECK (source_type IN ('ORDER','REFERRAL','SUPPORT')),
    source_key VARCHAR(80) NOT NULL,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    UNIQUE (tenant_id, user_id, source_type, source_key),
    CHECK (ends_at > starts_at),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, bank_id) REFERENCES question_banks (tenant_id, id)
);
CREATE INDEX ON access_grants (tenant_id, user_id, ends_at);
CALL app.rls_result('access_grants');

RESET ROLE;
