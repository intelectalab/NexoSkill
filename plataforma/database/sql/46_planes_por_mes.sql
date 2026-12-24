-- Planes por mes: quien se suscribe elige cuántos cursos incluye su plan. Corre como nexo_owner, dentro de una migración de Laravel.

CREATE TABLE sales_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    title VARCHAR(120) NOT NULL CHECK (btrim(title) <> ''),
    summary VARCHAR(500) NULL,
    price NUMERIC(8,2) NOT NULL CHECK (price > 0),                -- al mes
    included SMALLINT NULL CHECK (included BETWEEN 1 AND 30),     -- cuántos cursos a la vez; null: todos los del plan
    listed BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id)
);
-- Entre qué cursos se elige
CREATE TABLE sales_plan_courses (
    tenant_id UUID NOT NULL,
    plan_id UUID NOT NULL,
    course_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, plan_id, course_id),
    FOREIGN KEY (tenant_id, plan_id) REFERENCES sales_plans (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sales_plan_courses (tenant_id, course_id);

-- PENDING: pidió el plan y falta el primer pago · ACTIVE · ENDED
-- El precio y los cupos quedan como estaban al suscribirse
CREATE TABLE sales_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    student_id UUID NOT NULL,
    plan_id UUID NOT NULL,
    title VARCHAR(120) NOT NULL,
    price NUMERIC(8,2) NOT NULL CHECK (price > 0),
    included SMALLINT NULL CHECK (included BETWEEN 1 AND 30),
    status VARCHAR(7) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACTIVE','ENDED')),
    started_on DATE NULL,
    months SMALLINT NOT NULL DEFAULT 0 CHECK (months >= 0),       -- cuántos pagó
    renews_on DATE NULL,                                          -- el día en que toca pagar otra vez
    cancelling BOOLEAN NOT NULL DEFAULT FALSE,                    -- sigue hasta renews_on y ahí termina
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    CHECK ((status = 'ENDED') = (ended_at IS NOT NULL)),
    CHECK ((months > 0) = (started_on IS NOT NULL AND renews_on IS NOT NULL)),
    CHECK (status <> 'ACTIVE' OR months > 0),
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, plan_id) REFERENCES sales_plans (tenant_id, id)
);
CREATE UNIQUE INDEX sales_subscriptions_one_live ON sales_subscriptions (tenant_id, student_id) WHERE status <> 'ENDED';
CREATE INDEX ON sales_subscriptions (tenant_id, status, renews_on);

CREATE TABLE sales_subscription_courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    subscription_id UUID NOT NULL,
    course_id UUID NOT NULL,
    enrolled BOOLEAN NOT NULL DEFAULT FALSE,                      -- entró por el plan: al cambiarlo o terminar, sale
    chosen_on DATE NOT NULL,
    replaced_on DATE NULL,                                        -- lo cambió por otro; su avance se guarda
    FOREIGN KEY (tenant_id, subscription_id) REFERENCES sales_subscriptions (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX sales_subscription_courses_once ON sales_subscription_courses (tenant_id, subscription_id, course_id) WHERE replaced_on IS NULL;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['sales_plans','sales_plan_courses','sales_subscriptions','sales_subscription_courses'] LOOP
    EXECUTE format('CALL app._base(%L)', t);
    -- Quien estudia los ve y elige a través del servidor
    EXECUTE format('CREATE POLICY p_all ON %I USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR'')) WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR''))', t);
    EXECUTE format('DROP POLICY platform_all ON %I', t);
    EXECUTE format('CREATE POLICY platform_all ON %I TO nexo_platform USING (false) WITH CHECK (false)', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %I FROM nexo_platform', t);
  END LOOP;
END $$;
REVOKE DELETE ON sales_subscriptions, sales_subscription_courses FROM nexo_app;

-- Cada mes es una orden más: se paga, se avisa y se confirma como las otras
ALTER TABLE sales_orders ADD COLUMN subscription_id UUID NULL,
    ADD FOREIGN KEY (tenant_id, subscription_id) REFERENCES sales_subscriptions (tenant_id, id);
DO $$ DECLARE c text; BEGIN
  SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid = 'sales_orders'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%plan_id IS NOT NULL%';
  EXECUTE format('ALTER TABLE sales_orders DROP CONSTRAINT %I', c);
END $$;
ALTER TABLE sales_orders ADD CONSTRAINT sales_orders_parts_have_dates CHECK (
    (parts > 1) = (plan_id IS NOT NULL) AND (parts = 1 OR due_on IS NOT NULL) AND (parts = 1 OR subscription_id IS NULL) AND (due_on IS NULL OR parts > 1 OR subscription_id IS NOT NULL));
-- Nadie debe dos veces el mismo mes
CREATE UNIQUE INDEX sales_orders_one_open_month ON sales_orders (tenant_id, subscription_id) WHERE subscription_id IS NOT NULL AND status IN ('PENDING','REVIEW');
CREATE INDEX ON sales_orders (tenant_id, subscription_id) WHERE subscription_id IS NOT NULL;
