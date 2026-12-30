-- Vender por categoría, el comprobante de un pago y qué formas de matrícula permite la institución.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- PLANES Y PAQUETES POR CATEGORÍA -----
-- Lo que se vende sigue siendo una lista de cursos: así quien ya la leía no cambia. `category_id` dice que un curso está
-- por su categoría, y los que se publiquen después en ella entran solos
CREATE TABLE sales_scopes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    category_id UUID NOT NULL,
    plan_id UUID NULL,
    bundle_id UUID NULL,
    CHECK (num_nonnulls(plan_id, bundle_id) = 1),
    UNIQUE NULLS NOT DISTINCT (tenant_id, category_id, plan_id, bundle_id),
    -- Sin CASCADE: una categoría que vende algo no se borra en silencio
    FOREIGN KEY (tenant_id, category_id) REFERENCES course_categories (tenant_id, id),
    FOREIGN KEY (tenant_id, plan_id) REFERENCES sales_plans (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, bundle_id) REFERENCES course_bundles (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sales_scopes (tenant_id, plan_id);
CREATE INDEX ON sales_scopes (tenant_id, bundle_id);
CALL app._base('sales_scopes');
CREATE POLICY s_sel ON sales_scopes FOR SELECT USING (tenant_id = app.tenant_id());
CREATE POLICY s_all ON sales_scopes USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'))
    WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'));
ALTER TABLE sales_plan_courses ADD COLUMN category_id UUID NULL, ADD FOREIGN KEY (tenant_id, category_id) REFERENCES course_categories (tenant_id, id);
ALTER TABLE course_bundle_items ADD COLUMN category_id UUID NULL, ADD FOREIGN KEY (tenant_id, category_id) REFERENCES course_categories (tenant_id, id);

-- Al publicar un curso o cambiarlo de categoría: sale de lo que vendía la anterior y entra en lo que vende la nueva
CREATE FUNCTION app.follow_category() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE was TEXT := current_setting('app.user_role', true); v_category UUID;
BEGIN
  -- Quien publica puede ser un docente, que no toca las ventas
  PERFORM set_config('app.user_role', 'SYSTEM', true);
  SELECT id INTO v_category FROM course_categories WHERE tenant_id = NEW.tenant_id AND name = NEW.category;
  DELETE FROM sales_plan_courses WHERE tenant_id = NEW.tenant_id AND course_id = NEW.id AND category_id IS NOT NULL AND category_id IS DISTINCT FROM v_category;
  DELETE FROM course_bundle_items WHERE tenant_id = NEW.tenant_id AND course_id = NEW.id AND category_id IS NOT NULL AND category_id IS DISTINCT FROM v_category;
  IF NEW.status = 'ARCHIVED' THEN
    DELETE FROM sales_plan_courses WHERE tenant_id = NEW.tenant_id AND course_id = NEW.id AND category_id IS NOT NULL;
    DELETE FROM course_bundle_items WHERE tenant_id = NEW.tenant_id AND course_id = NEW.id AND category_id IS NOT NULL;
  END IF;
  IF v_category IS NOT NULL AND NEW.status = 'PUBLISHED' AND NEW.published_version_id IS NOT NULL THEN
    INSERT INTO sales_plan_courses (tenant_id, plan_id, course_id, category_id)
    SELECT tenant_id, plan_id, NEW.id, v_category FROM sales_scopes WHERE tenant_id = NEW.tenant_id AND category_id = v_category AND plan_id IS NOT NULL ON CONFLICT DO NOTHING;
    INSERT INTO course_bundle_items (tenant_id, bundle_id, course_id, category_id)
    SELECT tenant_id, bundle_id, NEW.id, v_category FROM sales_scopes WHERE tenant_id = NEW.tenant_id AND category_id = v_category AND bundle_id IS NOT NULL ON CONFLICT DO NOTHING;
  END IF;
  PERFORM set_config('app.user_role', COALESCE(was, ''), true);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION app.follow_category() FROM PUBLIC;
CREATE TRIGGER follow_category AFTER UPDATE OF category, status, published_version_id ON courses FOR EACH ROW
  WHEN (OLD.category IS DISTINCT FROM NEW.category OR OLD.status IS DISTINCT FROM NEW.status OR (OLD.published_version_id IS NULL AND NEW.published_version_id IS NOT NULL))
  EXECUTE FUNCTION app.follow_category();

-- ----- CUPONES DE VARIOS CURSOS -----
-- Con filas, vale solo para esos cursos. Elegir una categoría pone los que tiene ese día: una promoción no se amplía sola
CREATE TABLE sales_coupon_courses (
    tenant_id UUID NOT NULL,
    coupon_id UUID NOT NULL,
    course_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, coupon_id, course_id),
    FOREIGN KEY (tenant_id, coupon_id) REFERENCES sales_coupons (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sales_coupon_courses (tenant_id, course_id);
CALL app._base('sales_coupon_courses');
CREATE POLICY c_all ON sales_coupon_courses USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'))
    WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'));
-- TRUE: solo los de la lista, aunque se quede vacía porque se borró su curso
ALTER TABLE sales_coupons ADD COLUMN some_courses BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE sales_coupons NO FORCE ROW LEVEL SECURITY;
ALTER TABLE sales_coupon_courses NO FORCE ROW LEVEL SECURITY;
INSERT INTO sales_coupon_courses (tenant_id, coupon_id, course_id) SELECT tenant_id, id, course_id FROM sales_coupons WHERE course_id IS NOT NULL;
UPDATE sales_coupons SET some_courses = TRUE WHERE course_id IS NOT NULL;
ALTER TABLE sales_coupons FORCE ROW LEVEL SECURITY;
ALTER TABLE sales_coupon_courses FORCE ROW LEVEL SECURITY;

-- ----- EL COMPROBANTE -----
ALTER TABLE sales_orders
    ADD COLUMN receipt_file_id UUID NULL,
    ADD FOREIGN KEY (tenant_id, receipt_file_id) REFERENCES files (tenant_id, id);
GRANT UPDATE (receipt_file_id) ON sales_orders TO nexo_app;

-- ----- FORMAS DE MATRÍCULA -----
-- Las que la institución permite en sus cursos, y con cuál nace uno nuevo. Matricular a mano se puede siempre, y vender se apaga en «Funciones»
ALTER TABLE tenant_settings
    ADD COLUMN enroll_ways TEXT[] NOT NULL DEFAULT '{SELF,KEY}' CHECK (enroll_ways <@ '{SELF,KEY}'::text[]),
    ADD COLUMN enroll_self_first BOOLEAN NOT NULL DEFAULT FALSE,
    ADD CHECK (NOT enroll_self_first OR 'SELF' = ANY (enroll_ways));
