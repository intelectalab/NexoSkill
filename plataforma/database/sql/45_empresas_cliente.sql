-- Empresas que pagan los cursos de sus trabajadores. Corre como nexo_owner, dentro de una migración de Laravel.

CREATE TABLE sales_companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    name VARCHAR(160) NOT NULL CHECK (btrim(name) <> ''),
    tax_id VARCHAR(11) NULL CHECK (tax_id ~ '^[0-9]{11}$'),       -- RUC
    contact VARCHAR(120) NULL,
    email VARCHAR(254) NULL,
    phone VARCHAR(20) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX sales_companies_one_name ON sales_companies (tenant_id, lower(name));
CREATE UNIQUE INDEX sales_companies_one_tax_id ON sales_companies (tenant_id, tax_id) WHERE tax_id IS NOT NULL;

-- Lo que una empresa contrató: un curso o un paquete, por un solo monto.
-- OPEN: falta que pague; sus trabajadores ya están dentro · PAID · ANNULLED
CREATE TABLE sales_company_deals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    company_id UUID NOT NULL,
    title VARCHAR(160) NOT NULL,                                  -- como se llamaba al contratarlo
    total NUMERIC(10,2) NOT NULL CHECK (total > 0),
    status VARCHAR(8) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','PAID','ANNULLED')),
    due_on DATE NULL,
    method VARCHAR(8) NULL CHECK (method IN ('YAPE','PLIN','TRANSFER','DEPOSIT','CASH','CARD')),
    reference VARCHAR(40) NULL,
    reason VARCHAR(300) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    paid_at TIMESTAMPTZ NULL,
    closed_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    CHECK ((paid_at IS NULL) = (method IS NULL)),
    CHECK (status <> 'OPEN' OR paid_at IS NULL),
    CHECK (status <> 'PAID' OR paid_at IS NOT NULL),
    CHECK ((status = 'ANNULLED') = (closed_at IS NOT NULL)),
    FOREIGN KEY (tenant_id, company_id) REFERENCES sales_companies (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sales_company_deals (tenant_id, company_id, created_at DESC);

CREATE TABLE sales_company_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    deal_id UUID NOT NULL,
    course_id UUID NULL,
    title VARCHAR(160) NOT NULL,
    FOREIGN KEY (tenant_id, deal_id) REFERENCES sales_company_deals (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE SET NULL (course_id)
);
CREATE INDEX ON sales_company_items (tenant_id, deal_id);

CREATE TABLE sales_company_seats (
    tenant_id UUID NOT NULL,
    deal_id UUID NOT NULL,
    course_id UUID NOT NULL,
    student_id UUID NOT NULL,
    enrolled BOOLEAN NOT NULL DEFAULT FALSE,                      -- entró por aquí: al anular o quitarlo, sale
    PRIMARY KEY (tenant_id, deal_id, course_id, student_id),
    FOREIGN KEY (tenant_id, deal_id) REFERENCES sales_company_deals (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sales_company_seats (tenant_id, student_id, course_id);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['sales_companies','sales_company_deals','sales_company_items','sales_company_seats'] LOOP
    EXECUTE format('CALL app._base(%L)', t);
    EXECUTE format('CREATE POLICY c_all ON %I USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR'')) WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR''))', t);
    -- Son clientes de la institución: el equipo de NexoSkill no los ve
    EXECUTE format('DROP POLICY platform_all ON %I', t);
    EXECUTE format('CREATE POLICY platform_all ON %I TO nexo_platform USING (false) WITH CHECK (false)', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %I FROM nexo_platform', t);
  END LOOP;
END $$;

-- Lo contratado no se borra ni cambia de monto: se anula
REVOKE UPDATE, DELETE ON sales_company_deals, sales_company_items FROM nexo_app;
GRANT UPDATE (status, method, reference, reason, paid_at, closed_at) ON sales_company_deals TO nexo_app;
