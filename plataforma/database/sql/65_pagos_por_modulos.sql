-- Vender un curso por módulos: un pago para empezar y luego cuotas, y cada pago abre lo suyo.
-- Corre como nexo_owner, dentro de una migración de Laravel. Lo que ya se vende sigue igual: WHOLE.

ALTER TABLE course_offers
    ADD COLUMN mode VARCHAR(7) NOT NULL DEFAULT 'WHOLE' CHECK (mode IN ('WHOLE','MODULES')),
    ADD COLUMN initial_price NUMERIC(8,2) NULL CHECK (initial_price > 0),
    ADD COLUMN first_part VARCHAR(10) NOT NULL DEFAULT 'SAME_DAY' CHECK (first_part IN ('SAME_DAY','NEXT_MONTH','DATE')),
    ADD COLUMN first_part_on DATE NULL,
    ADD COLUMN due_day SMALLINT NULL CHECK (due_day BETWEEN 1 AND 31),          -- null: el mismo día de cada mes en que compró
    ADD COLUMN full_discount SMALLINT NOT NULL DEFAULT 0 CHECK (full_discount BETWEEN 0 AND 90),
    ADD COLUMN sells_to VARCHAR(9) NOT NULL DEFAULT 'ALL' CHECK (sells_to IN ('ALL','PEOPLE','COMPANIES')),
    ADD COLUMN in_order BOOLEAN NOT NULL DEFAULT FALSE,                         -- para abrir un módulo, además del pago, hay que terminar el anterior
    ADD COLUMN opens_unpaid BOOLEAN NOT NULL DEFAULT FALSE,                     -- si se atrasa, se le avisa y el módulo se abre igual en su fecha
    ADD COLUMN paid_certificate BOOLEAN NOT NULL DEFAULT FALSE,                 -- el certificado espera a que complete los pagos
    ADD COLUMN initial_opens_first BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN modules_auto BOOLEAN NOT NULL DEFAULT TRUE,                      -- un módulo por cuota, en orden; false: lo eligió la institución
    ADD CONSTRAINT course_offers_modules CHECK (mode = 'WHOLE' OR initial_price IS NOT NULL),
    ADD CONSTRAINT course_offers_first_day CHECK (first_part <> 'DATE' OR first_part_on IS NOT NULL);

-- Las cuotas. El pago inicial es la parte 0 y va en la oferta
CREATE TABLE course_offer_parts (
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    part SMALLINT NOT NULL CHECK (part BETWEEN 1 AND 11),
    amount NUMERIC(8,2) NOT NULL CHECK (amount > 0),
    PRIMARY KEY (tenant_id, course_id, part),
    FOREIGN KEY (tenant_id, course_id) REFERENCES course_offers (tenant_id, course_id) ON DELETE CASCADE
);
-- Qué pago abre cada módulo, si la institución lo eligió. section_id sin referencia: un módulo quitado del borrador
-- sigue publicado hasta que se vuelve a publicar
CREATE TABLE course_offer_modules (
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    section_id UUID NOT NULL,
    part SMALLINT NOT NULL CHECK (part BETWEEN 0 AND 11),
    PRIMARY KEY (tenant_id, course_id, section_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES course_offers (tenant_id, course_id) ON DELETE CASCADE
);

-- Lo vendido se copia: cambiar la oferta no toca lo que alguien ya compró
ALTER TABLE sales_orders
    ADD COLUMN kind VARCHAR(7) NOT NULL DEFAULT 'NORMAL' CHECK (kind IN ('NORMAL','INITIAL','MODULE')),
    ADD COLUMN in_order BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN opens_unpaid BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN paid_certificate BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN paid_with UUID NULL,                                             -- se pagó junto con esa orden, en una sola operación
    ADD COLUMN reminded_on DATE NULL,                                           -- el último día en que la institución le recordó
    ADD CONSTRAINT sales_orders_kind_plan CHECK (kind = 'NORMAL' OR plan_id IS NOT NULL),
    ADD CONSTRAINT sales_orders_initial CHECK ((kind = 'INITIAL') = (kind <> 'NORMAL' AND part = 1)),
    ADD CONSTRAINT sales_orders_not_with_itself CHECK (paid_with <> id),
    ADD FOREIGN KEY (tenant_id, paid_with) REFERENCES sales_orders (tenant_id, id);
CREATE INDEX ON sales_orders (tenant_id, paid_with) WHERE paid_with IS NOT NULL;
GRANT UPDATE (due_on, paid_with, reminded_on) ON sales_orders TO nexo_app;                   -- una cuota se reprograma

CREATE TABLE sales_order_modules (
    tenant_id UUID NOT NULL,
    order_id UUID NOT NULL,
    section_id UUID NOT NULL,
    title VARCHAR(160) NOT NULL,                                                -- como se llamaba al venderlo
    PRIMARY KEY (tenant_id, order_id, section_id),
    FOREIGN KEY (tenant_id, order_id) REFERENCES sales_orders (tenant_id, id) ON DELETE CASCADE
);

-- Cuántas cuotas seguidas paga un cobro en línea
ALTER TABLE online_payments ADD COLUMN parts SMALLINT NOT NULL DEFAULT 1 CHECK (parts BETWEEN 1 AND 12);

-- Cuando paga la empresa: un solo cobro por todo el grupo, con el detalle de personas
ALTER TABLE sales_company_deals
    ADD COLUMN by_modules BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN in_order BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN opens_unpaid BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN paid_certificate BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE sales_company_seats ADD COLUMN left_on DATE NULL;                   -- dejó la empresa: conserva lo abierto y ya no se cobra

CREATE TABLE sales_company_charges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    deal_id UUID NOT NULL,
    part SMALLINT NOT NULL CHECK (part BETWEEN 1 AND 12),
    parts SMALLINT NOT NULL CHECK (parts BETWEEN 1 AND 12),                       -- lo que vence el mismo día va en un solo cobro
    each_price NUMERIC(8,2) NOT NULL CHECK (each_price > 0),                    -- por persona
    due_on DATE NOT NULL,
    status VARCHAR(9) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','CANCELLED')),
    method VARCHAR(8) NULL CHECK (method IN ('YAPE','PLIN','TRANSFER','DEPOSIT','CASH','CARD')),
    reference VARCHAR(40) NULL,
    paid_at TIMESTAMPTZ NULL,
    reason VARCHAR(300) NULL,
    reminded_on DATE NULL,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, deal_id, part),
    CHECK (part <= parts),
    CHECK ((paid_at IS NULL) = (method IS NULL)),
    CHECK (status <> 'PENDING' OR paid_at IS NULL),
    CHECK (status <> 'PAID' OR paid_at IS NOT NULL),
    FOREIGN KEY (tenant_id, deal_id) REFERENCES sales_company_deals (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sales_company_charges (tenant_id, status, due_on);
CREATE TABLE sales_company_charge_people (
    tenant_id UUID NOT NULL,
    charge_id UUID NOT NULL,
    student_id UUID NOT NULL,
    amount NUMERIC(9,2) NOT NULL CHECK (amount >= 0),                           -- 0: entró después y no paga lo anterior
    PRIMARY KEY (tenant_id, charge_id, student_id),
    FOREIGN KEY (tenant_id, charge_id) REFERENCES sales_company_charges (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sales_company_charge_people (tenant_id, student_id);
CREATE TABLE sales_company_charge_modules (
    tenant_id UUID NOT NULL,
    charge_id UUID NOT NULL,
    section_id UUID NOT NULL,
    title VARCHAR(160) NOT NULL,
    PRIMARY KEY (tenant_id, charge_id, section_id),
    FOREIGN KEY (tenant_id, charge_id) REFERENCES sales_company_charges (tenant_id, id) ON DELETE CASCADE
);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['course_offer_parts','course_offer_modules','sales_order_modules','sales_company_charges','sales_company_charge_people','sales_company_charge_modules'] LOOP
    EXECUTE format('CALL app._base(%L)', t);
    -- Quien estudia lo ve a través del servidor; un docente no ve montos
    EXECUTE format('CREATE POLICY m_all ON %I USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR'')) WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR''))', t);
    EXECUTE format('DROP POLICY platform_all ON %I', t);
    EXECUTE format('CREATE POLICY platform_all ON %I TO nexo_platform USING (false) WITH CHECK (false)', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %I FROM nexo_platform', t);
  END LOOP;
END $$;
-- Lo vendido no se borra ni cambia de monto
-- Quien compró ve qué abre cada pago suyo, como ya ve las líneas de su orden
CREATE POLICY i_sel ON sales_order_modules FOR SELECT USING (tenant_id = app.tenant_id() AND EXISTS (SELECT 1 FROM sales_orders o WHERE o.id = order_id));
REVOKE UPDATE, DELETE ON sales_order_modules, sales_company_charge_modules, sales_company_charges FROM nexo_app;
GRANT UPDATE (status, method, reference, paid_at, due_on, reason, reminded_on) ON sales_company_charges TO nexo_app;

-- Lo que cada empresa pagó o debe: un contrato entero, o cada cobro si es por módulos
CREATE VIEW sales_company_dues WITH (security_invoker = true) AS
SELECT d.tenant_id, d.company_id, d.id AS deal_id, NULL::uuid AS charge_id, d.title, 1::smallint AS part, 1::smallint AS parts, d.total,
       CASE d.status WHEN 'OPEN' THEN 'PENDING' WHEN 'ANNULLED' THEN 'CANCELLED' ELSE 'PAID' END AS status, d.due_on, d.paid_at, d.method, NULL::date AS reminded_on
FROM sales_company_deals d WHERE NOT d.by_modules
UNION ALL
SELECT c.tenant_id, d.company_id, d.id, c.id, d.title, c.part, c.parts, coalesce((SELECT sum(p.amount) FROM sales_company_charge_people p WHERE p.tenant_id = c.tenant_id AND p.charge_id = c.id), 0),
       CASE WHEN d.status = 'ANNULLED' THEN 'CANCELLED' ELSE c.status END, c.due_on, c.paid_at, c.method, c.reminded_on
FROM sales_company_charges c JOIN sales_company_deals d ON d.tenant_id = c.tenant_id AND d.id = c.deal_id;
GRANT SELECT ON sales_company_dues TO nexo_app;
