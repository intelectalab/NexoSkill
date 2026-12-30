-- Crear un curso, editarlo y publicarlo son tres permisos. Corre como nexo_owner, dentro de una migración de Laravel.

UPDATE permissions SET name = 'Editar los cursos' WHERE code = 'courses.edit';
INSERT INTO permissions (code, name) VALUES
  ('courses.create', 'Crear cursos'),
  ('courses.publish', 'Publicar cursos')
ON CONFLICT (code) DO UPDATE SET name = excluded.name;

-- A nadie le cambia nada: quien podía las tres cosas las sigue pudiendo
ALTER TABLE role_permissions NO FORCE ROW LEVEL SECURITY;
INSERT INTO role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.role_id, p.code FROM role_permissions r CROSS JOIN (VALUES ('courses.create'), ('courses.publish')) p(code)
 WHERE r.permission_code = 'courses.edit'
ON CONFLICT DO NOTHING;
ALTER TABLE role_permissions FORCE ROW LEVEL SECURITY;
