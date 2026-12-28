-- Las categorías de los cursos, con su nombre, su dibujo y su orden. Las administra la institución.
-- Corre como nexo_owner, dentro de una migración de Laravel.

CREATE TABLE course_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    name VARCHAR(60) NOT NULL CHECK (btrim(name) <> ''),
    drawing VARCHAR(40) NULL CHECK (drawing ~ '^[a-z][a-z-]*$'),   -- NULL: el de su primer curso
    position SMALLINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, name)
);
CREATE UNIQUE INDEX one_category_per_name ON course_categories (tenant_id, lower(name));
CALL app.rls_tenant('course_categories');

-- ----- LO YA CREADO: cada nombre que se escribió en un curso pasa a ser una categoría -----
SET LOCAL ROLE nexo_platform;
INSERT INTO course_categories (tenant_id, name, position)
    SELECT tenant_id, name, row_number() OVER (PARTITION BY tenant_id ORDER BY lower(name)) - 1
      FROM (SELECT tenant_id, min(category) AS name
              FROM (SELECT tenant_id, category FROM courses WHERE category IS NOT NULL UNION ALL SELECT tenant_id, category FROM placement_results) AS used
             GROUP BY tenant_id, lower(category)) AS names;
UPDATE courses c SET category = k.name FROM course_categories k WHERE k.tenant_id = c.tenant_id AND lower(k.name) = lower(c.category) AND k.name <> c.category;
UPDATE placement_results p SET category = k.name FROM course_categories k WHERE k.tenant_id = p.tenant_id AND lower(k.name) = lower(p.category) AND k.name <> p.category;
RESET ROLE;

-- Un nombre nuevo escrito en un curso crea su categoría; el mismo con otras mayúsculas usa la que ya hay
CREATE FUNCTION app.known_category() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
    v_name TEXT;
BEGIN
    SELECT name INTO v_name FROM course_categories WHERE tenant_id = NEW.tenant_id AND lower(name) = lower(NEW.category);
    IF v_name IS NULL THEN
        INSERT INTO course_categories (tenant_id, name, position)
            VALUES (NEW.tenant_id, NEW.category, (SELECT coalesce(max(position) + 1, 0) FROM course_categories WHERE tenant_id = NEW.tenant_id))
            ON CONFLICT DO NOTHING;
    ELSE
        NEW.category := v_name;
    END IF;
    RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.known_category() FROM PUBLIC;
GRANT CREATE ON SCHEMA app TO nexo_platform;
ALTER FUNCTION app.known_category() OWNER TO nexo_platform;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
CREATE TRIGGER known_category BEFORE INSERT OR UPDATE OF category ON courses FOR EACH ROW WHEN (NEW.category IS NOT NULL) EXECUTE FUNCTION app.known_category();

-- Cambiarle el nombre lo cambia en sus cursos; eliminarla los deja sin categoría
ALTER TABLE courses ADD FOREIGN KEY (tenant_id, category) REFERENCES course_categories (tenant_id, name) ON UPDATE CASCADE ON DELETE SET NULL (category);
ALTER TABLE placement_results ADD FOREIGN KEY (tenant_id, category) REFERENCES course_categories (tenant_id, name) ON UPDATE CASCADE ON DELETE CASCADE;
