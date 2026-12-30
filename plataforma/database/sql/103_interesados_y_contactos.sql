-- Interesados con nombres y apellidos y con el curso que quieren por referencia; empresas con sus contactos.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- INTERESADOS -----
-- `name` sigue siendo el nombre completo: lo escribe el servidor a partir de los dos
ALTER TABLE sales_leads NO FORCE ROW LEVEL SECURITY;
ALTER TABLE courses NO FORCE ROW LEVEL SECURITY;
ALTER TABLE course_bundles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE sales_leads
    ADD COLUMN first_name VARCHAR(120) NULL,
    ADD COLUMN last_name VARCHAR(120) NULL,
    -- Lo que le interesa, si la institución lo ofrece. Sin ninguno de los dos, `interest` es algo que pidió y no hay
    ADD COLUMN course_id UUID NULL,
    ADD COLUMN bundle_id UUID NULL,
    ADD CHECK (num_nonnulls(course_id, bundle_id) <= 1),
    ADD FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE SET NULL (course_id),
    ADD FOREIGN KEY (tenant_id, bundle_id) REFERENCES course_bundles (tenant_id, id) ON DELETE SET NULL (bundle_id);
UPDATE sales_leads SET first_name = split_part(btrim(name), ' ', 1), last_name = NULLIF(btrim(substr(btrim(name), length(split_part(btrim(name), ' ', 1)) + 1)), '');
ALTER TABLE sales_leads ALTER COLUMN first_name SET NOT NULL;
CREATE INDEX ON sales_leads (tenant_id, course_id) WHERE course_id IS NOT NULL;
CREATE INDEX ON sales_leads (tenant_id, bundle_id) WHERE bundle_id IS NOT NULL;
-- Lo que ya estaba escrito y se llama igual que un curso o un paquete, y solo uno, pasa a ser ese
UPDATE sales_leads l SET course_id = c.id, interest = c.title
  FROM (SELECT tenant_id, lower(btrim(title)) AS name, (array_agg(id))[1] AS id, (array_agg(title))[1] AS title FROM courses GROUP BY 1, 2 HAVING count(*) = 1) c
 WHERE c.tenant_id = l.tenant_id AND c.name = lower(btrim(l.interest));
UPDATE sales_leads l SET bundle_id = b.id, interest = b.title
  FROM (SELECT tenant_id, lower(btrim(title)) AS name, (array_agg(id))[1] AS id, (array_agg(title))[1] AS title FROM course_bundles GROUP BY 1, 2 HAVING count(*) = 1) b
 WHERE l.course_id IS NULL AND b.tenant_id = l.tenant_id AND b.name = lower(btrim(l.interest));
ALTER TABLE sales_leads FORCE ROW LEVEL SECURITY;
ALTER TABLE courses FORCE ROW LEVEL SECURITY;
ALTER TABLE course_bundles FORCE ROW LEVEL SECURITY;

-- Al cambiar de nombre un curso o un paquete, sus interesados lo ven con el nuevo
CREATE FUNCTION app.rename_interest() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE was TEXT := current_setting('app.user_role', true);
BEGIN
  -- Quien cambia el nombre puede ser un docente, que no ve a los interesados
  PERFORM set_config('app.user_role', 'SYSTEM', true);
  IF TG_TABLE_NAME = 'courses' THEN
    UPDATE sales_leads SET interest = NEW.title WHERE tenant_id = NEW.tenant_id AND course_id = NEW.id;
  ELSE
    UPDATE sales_leads SET interest = NEW.title WHERE tenant_id = NEW.tenant_id AND bundle_id = NEW.id;
  END IF;
  PERFORM set_config('app.user_role', COALESCE(was, ''), true);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION app.rename_interest() FROM PUBLIC;
CREATE TRIGGER rename_interest AFTER UPDATE OF title ON courses FOR EACH ROW WHEN (OLD.title IS DISTINCT FROM NEW.title) EXECUTE FUNCTION app.rename_interest();
CREATE TRIGGER rename_interest AFTER UPDATE OF title ON course_bundles FOR EACH ROW WHEN (OLD.title IS DISTINCT FROM NEW.title) EXECUTE FUNCTION app.rename_interest();

-- ----- EMPRESAS CLIENTE: LOS MISMOS CONTACTOS QUE UN INTERESADO -----
CREATE TABLE sales_companies_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    company_id UUID NOT NULL,
    name VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
    job VARCHAR(80) NULL,
    email VARCHAR(254) NULL,
    phone VARCHAR(20) NULL,
    position SMALLINT NOT NULL DEFAULT 0,             -- el primero es con quien se coordina
    FOREIGN KEY (tenant_id, company_id) REFERENCES sales_companies (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sales_companies_contacts (tenant_id, company_id, position);
CALL app._base('sales_companies_contacts');
CREATE POLICY l_all ON sales_companies_contacts USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'))
    WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'));
-- Son de la institución: el equipo de NexoSkill no los ve
DROP POLICY platform_all ON sales_companies_contacts;
CREATE POLICY platform_all ON sales_companies_contacts TO nexo_platform USING (false) WITH CHECK (false);
REVOKE INSERT, UPDATE, DELETE ON sales_companies_contacts FROM nexo_platform;
ALTER TABLE sales_companies NO FORCE ROW LEVEL SECURITY;
ALTER TABLE sales_companies_contacts NO FORCE ROW LEVEL SECURITY;
INSERT INTO sales_companies_contacts (tenant_id, company_id, name, email, phone)
SELECT tenant_id, id, btrim(contact), email, phone FROM sales_companies WHERE btrim(contact) <> '';
ALTER TABLE sales_companies FORCE ROW LEVEL SECURITY;
ALTER TABLE sales_companies_contacts FORCE ROW LEVEL SECURITY;
