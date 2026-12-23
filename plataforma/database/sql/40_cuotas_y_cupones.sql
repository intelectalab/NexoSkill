-- Cupones, paquetes de cursos y venta en cuotas. Corre como nexo_owner, dentro de una migración de Laravel.

-- Qué pasa con una cuota vencida. NO_CUT: nada · KEEP_DONE: conserva lo que terminó y lo demás espera · CLOSE_COURSE: todo espera
ALTER TABLE sales_settings ALTER COLUMN instructions DROP NOT NULL,
    ADD COLUMN overdue VARCHAR(12) NOT NULL DEFAULT 'NO_CUT' CHECK (overdue IN ('NO_CUT','KEEP_DONE','CLOSE_COURSE'));
ALTER TABLE course_offers ADD COLUMN max_parts SMALLINT NOT NULL DEFAULT 1 CHECK (max_parts BETWEEN 1 AND 12);

CREATE TABLE course_bundles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    title VARCHAR(120) NOT NULL CHECK (btrim(title) <> ''),
    summary VARCHAR(500) NULL,
    price NUMERIC(8,2) NOT NULL CHECK (price > 0),
    max_parts SMALLINT NOT NULL DEFAULT 1 CHECK (max_parts BETWEEN 1 AND 12),
    listed BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id)
);
CREATE TABLE course_bundle_items (
    tenant_id UUID NOT NULL,
    bundle_id UUID NOT NULL,
    course_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, bundle_id, course_id),
    FOREIGN KEY (tenant_id, bundle_id) REFERENCES course_bundles (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON course_bundle_items (tenant_id, course_id);

CREATE TABLE sales_coupons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    code VARCHAR(20) NOT NULL CHECK (code ~ '^[A-Z0-9]{3,20}$'),
    percent_off SMALLINT NOT NULL CHECK (percent_off BETWEEN 1 AND 90),
    course_id UUID NULL,                              -- null: vale para todo
    max_uses INTEGER NOT NULL CHECK (max_uses BETWEEN 1 AND 100000),
    starts_on DATE NOT NULL,
    ends_on DATE NOT NULL,                            -- ese día todavía vale
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, code),
    CHECK (ends_on >= starts_on),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);

-- Una venta en cuotas son varias órdenes del mismo plan: cada cuota se avisa, se confirma y se cuenta como cualquier pago
ALTER TABLE sales_orders
    ADD COLUMN bundle_id UUID NULL,
    ADD COLUMN bundle_title VARCHAR(120) NULL,
    ADD COLUMN coupon_id UUID NULL,
    ADD COLUMN coupon_code VARCHAR(20) NULL,
    ADD COLUMN discount NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
    ADD COLUMN plan_id UUID NULL,
    ADD COLUMN part SMALLINT NOT NULL DEFAULT 1,
    ADD COLUMN parts SMALLINT NOT NULL DEFAULT 1 CHECK (parts BETWEEN 1 AND 12),
    ADD COLUMN due_on DATE NULL,
    ADD CHECK (part BETWEEN 1 AND parts),
    ADD CHECK ((parts > 1) = (plan_id IS NOT NULL) AND (parts > 1) = (due_on IS NOT NULL)),
    ADD FOREIGN KEY (tenant_id, bundle_id) REFERENCES course_bundles (tenant_id, id) ON DELETE SET NULL (bundle_id),
    ADD FOREIGN KEY (tenant_id, coupon_id) REFERENCES sales_coupons (tenant_id, id) ON DELETE SET NULL (coupon_id);
CREATE UNIQUE INDEX sales_orders_plan_part ON sales_orders (tenant_id, plan_id, part) WHERE plan_id IS NOT NULL;
CREATE INDEX ON sales_orders (tenant_id, coupon_id) WHERE coupon_id IS NOT NULL;
CREATE INDEX ON sales_orders (tenant_id, due_on) WHERE status = 'PENDING' AND due_on IS NOT NULL;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['course_bundles','course_bundle_items','sales_coupons'] LOOP
    EXECUTE format('CALL app._base(%L)', t);
    -- Quien compra ve los paquetes; la lista de cupones, solo la institución
    IF t <> 'sales_coupons' THEN
      EXECUTE format('CREATE POLICY b_sel ON %I FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() IN (''STUDENT'',''COORDINATOR'')))', t);
    END IF;
    EXECUTE format('CREATE POLICY b_all ON %I USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR'')) WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = ''COORDINATOR''))', t);
    EXECUTE format('DROP POLICY platform_all ON %I', t);
    EXECUTE format('CREATE POLICY platform_all ON %I TO nexo_platform USING (false) WITH CHECK (false)', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %I FROM nexo_platform', t);
  END LOOP;
END $$;

-- Solo los identificadores, para las tareas que recorren todas las instituciones
CREATE FUNCTION app.active_tenants() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT id FROM tenants WHERE status = 'ACTIVE' ORDER BY id $$;
GRANT CREATE ON SCHEMA app TO nexo_platform;
REVOKE ALL ON FUNCTION app.active_tenants() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.active_tenants() TO nexo_app;
ALTER FUNCTION app.active_tenants() OWNER TO nexo_platform;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
