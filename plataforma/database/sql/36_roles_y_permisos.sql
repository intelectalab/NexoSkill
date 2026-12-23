-- Roles de la institución: qué puede hacer cada quien del personal, y la auditoría que se lee en pantalla.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Sin límites, un rol puede todo lo de su tipo, también lo que se agregue después. Con límites, solo lo que dice role_permissions.
ALTER TABLE roles ADD COLUMN restricted BOOLEAN NOT NULL DEFAULT FALSE;
-- El administrador de fábrica nunca se limita: siempre queda quien pueda devolver un permiso
ALTER TABLE roles ADD CHECK (NOT (restricted AND is_system AND base_role = 'COORDINATOR'));
ALTER TABLE roles ADD CHECK (NOT (restricted AND base_role IN ('STUDENT','PARENT')));

-- El mismo catálogo que App\Modules\Identity\Domain\Permission; una prueba comprueba que coincidan
INSERT INTO permissions (code, name) VALUES
  ('courses.edit', 'Crear, editar y publicar cursos'),
  ('courses.enroll', 'Inscribir y retirar alumnos'),
  ('groups.manage', 'Crear secciones y elegir a sus alumnos'),
  ('attendance.take', 'Asistencia, faltas y agenda del aula'),
  ('calendar.edit', 'Calendario y horarios'),
  ('bank.edit', 'Banco de preguntas e imágenes'),
  ('exams.manage', 'Crear y publicar simulacros'),
  ('grades.change', 'Calificar y cambiar notas'),
  ('reports.view', 'Ver avance, riesgo y reportes'),
  ('certificates.manage', 'Certificados'),
  ('rewards.manage', 'Retos e insignias'),
  ('announcements.send', 'Publicar anuncios'),
  ('messages.send', 'Escribir a las familias'),
  ('people.manage', 'Agregar y editar personas'),
  ('roles.manage', 'Roles, permisos y cuentas de administradores'),
  ('institution.manage', 'Apariencia, escala de notas y sedes'),
  ('audit.view', 'Ver la auditoría')
ON CONFLICT (code) DO UPDATE SET name = excluded.name;
