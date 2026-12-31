-- Cursos patrón: los que sirven de punto de partida para otros. Es solo una marca: se dictan como cualquiera.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Apagada en todos: «Empezar desde» sigue ofreciendo cualquier curso mientras la institución no marque ninguno
ALTER TABLE courses ADD COLUMN is_template BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX template_courses ON courses (tenant_id, title) WHERE is_template;
