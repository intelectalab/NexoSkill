-- Quién ve cada elemento del curso: todos, o solo algunas secciones.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- NULL: todos los del curso. Si se borra una sección que estaba aquí, el elemento no pasa a verlo todo el mundo.
ALTER TABLE course_item_rules
    ADD COLUMN only_groups UUID[] NULL CHECK (cardinality(only_groups) BETWEEN 1 AND 50),
    ADD CONSTRAINT item_for_some_is_optional CHECK (only_groups IS NULL OR NOT is_required);
