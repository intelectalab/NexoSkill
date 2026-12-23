-- Familias: el rol de fábrica de los apoderados. El vínculo con el alumno (guardian_links) y lo que deja ver ya existían.
-- Corre como nexo_owner, dentro de una migración de Laravel.

CREATE OR REPLACE FUNCTION app.create_default_roles() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO roles (tenant_id, name, base_role, is_system)
  VALUES (NEW.id, 'Alumno', 'STUDENT', true), (NEW.id, 'Docente', 'TEACHER', true), (NEW.id, 'Administrador', 'COORDINATOR', true), (NEW.id, 'Apoderado', 'PARENT', true);
  RETURN NEW;
END $$;

-- Las instituciones que ya existían
SELECT set_config('app.bypass_rls', 'on', true);
INSERT INTO roles (tenant_id, name, base_role, is_system)
SELECT t.id, 'Apoderado', 'PARENT', true FROM tenants t
ON CONFLICT DO NOTHING;
SELECT set_config('app.bypass_rls', '', true);

ALTER TABLE guardian_links ADD CHECK (relationship IN ('MADRE','PADRE','TUTOR'));
