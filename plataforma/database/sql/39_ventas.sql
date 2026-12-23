-- La institución vende sus cursos: precio de cada uno, órdenes de compra y pagos que ella confirma.
-- Corre como nexo_owner, dentro de una migración de Laravel. Un docente no ve ningún monto.

INSERT INTO permissions (code, name) VALUES ('sales.manage', 'Vender cursos y confirmar pagos')
ON CONFLICT (code) DO UPDATE SET name = excluded.name;

-- Vender se enciende en la plantilla: a las que ya la ajustaron no se les enciende solo.
ALTER TABLE tenant_settings NO FORCE ROW LEVEL SECURITY;
UPDATE tenant_settings SET template_json = jsonb_set(template_json, '{off}', (template_json->'off') || '["sales"]') WHERE template_json ? 'off';
ALTER TABLE tenant_settings FORCE ROW LEVEL SECURITY;

CREATE TABLE sales_settings (
    tenant_id UUID PRIMARY KEY REFERENCES tenants (id) ON DELETE CASCADE,
    instructions VARCHAR(1000) NOT NULL CHECK (btrim(instructions) <> '')    -- a dónde se paga: Yape, Plin, cuenta del banco
);
CALL app._base('sales_settings');
CREATE POLICY s_sel ON sales_settings FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() IN ('STUDENT','COORDINATOR')));
CREATE POLICY s_all ON sales_settings USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'))
    WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'));

CREATE TABLE course_offers (
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    price NUMERIC(8,2) NOT NULL CHECK (price > 0),
    listed BOOLEAN NOT NULL DEFAULT TRUE,             -- está en el catálogo
    PRIMARY KEY (tenant_id, course_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CALL app._base('course_offers');
CREATE POLICY o_sel ON course_offers FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() IN ('STUDENT','COORDINATOR')));
CREATE POLICY o_all ON course_offers USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'))
    WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'));

-- PENDING: falta pagar · REVIEW: avisó que pagó · PAID · CANCELLED: no llegó a pagarse · REFUNDED: se anuló ya pagada
CREATE TABLE sales_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    number INTEGER NOT NULL CHECK (number > 0),
    student_id UUID NOT NULL,
    total NUMERIC(8,2) NOT NULL CHECK (total > 0),
    status VARCHAR(9) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','REVIEW','PAID','CANCELLED','REFUNDED')),
    method VARCHAR(8) NULL CHECK (method IN ('YAPE','PLIN','TRANSFER','DEPOSIT','CASH','CARD')),
    reference VARCHAR(40) NULL,                       -- número de operación
    reason VARCHAR(300) NULL,                         -- por qué no se aceptó el pago o se anuló
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by UUID NOT NULL,                         -- quien compró, o quien registró la venta
    reported_at TIMESTAMPTZ NULL,
    paid_at TIMESTAMPTZ NULL,
    confirmed_by UUID NULL,
    closed_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, number),
    CHECK (status NOT IN ('REVIEW','PAID','REFUNDED') OR method IS NOT NULL),
    CHECK ((status IN ('PAID','REFUNDED')) = (paid_at IS NOT NULL AND confirmed_by IS NOT NULL)),
    CHECK ((status IN ('CANCELLED','REFUNDED')) = (closed_at IS NOT NULL)),
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, confirmed_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON sales_orders (tenant_id, status, created_at DESC);
CREATE INDEX ON sales_orders (tenant_id, student_id, created_at DESC);
CREATE INDEX ON sales_orders (tenant_id, paid_at) WHERE status = 'PAID';
-- La misma operación no paga dos órdenes
CREATE UNIQUE INDEX sales_orders_one_operation ON sales_orders (tenant_id, method, lower(reference)) WHERE status = 'PAID' AND reference IS NOT NULL;
CALL app._base('sales_orders');
CREATE POLICY o_sel ON sales_orders FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_system() OR student_id = app.user_id() OR app.role() = 'COORDINATOR'));
CREATE POLICY o_all ON sales_orders USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'))
    WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'));
REVOKE UPDATE, DELETE ON sales_orders FROM nexo_app;  -- una venta no se borra ni cambia de monto: se anula
GRANT UPDATE (status, method, reference, reason, reported_at, paid_at, confirmed_by, closed_at) ON sales_orders TO nexo_app;

CREATE TABLE sales_order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    order_id UUID NOT NULL,
    course_id UUID NULL,
    title VARCHAR(160) NOT NULL,                      -- como se llamaba al venderlo
    price NUMERIC(8,2) NOT NULL CHECK (price > 0),
    enrolled BOOLEAN NOT NULL DEFAULT FALSE,          -- esta venta lo matriculó: al anularla, sale
    FOREIGN KEY (tenant_id, order_id) REFERENCES sales_orders (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE SET NULL (course_id)
);
CREATE INDEX ON sales_order_items (tenant_id, order_id);
CREATE INDEX ON sales_order_items (tenant_id, course_id);
CALL app._base('sales_order_items');
CREATE POLICY i_sel ON sales_order_items FOR SELECT USING (tenant_id = app.tenant_id() AND EXISTS (SELECT 1 FROM sales_orders o WHERE o.id = order_id));
CREATE POLICY i_all ON sales_order_items USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'))
    WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'));
REVOKE UPDATE, DELETE ON sales_order_items FROM nexo_app;
GRANT UPDATE (enrolled) ON sales_order_items TO nexo_app;

-- Lo que cobra una institución no lo mira el equipo de NexoSkill
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['sales_settings','course_offers','sales_orders','sales_order_items'] LOOP
    EXECUTE format('DROP POLICY platform_all ON %I', t);
    EXECUTE format('CREATE POLICY platform_all ON %I TO nexo_platform USING (false) WITH CHECK (false)', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %I FROM nexo_platform', t);
  END LOOP;
END $$;
