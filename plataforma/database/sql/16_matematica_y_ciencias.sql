-- Matemática y ciencias: los 10 tipos que faltaban. Desde aquí, todo tipo del alcance tiene su formulario.
-- Las variantes no llevan tabla: quedan escritas con la versión, en question_version_secrets, y la semilla
-- de submission_items elige una.
-- Corre como nexo_owner, dentro de una migración de Laravel.

UPDATE question_kinds SET has_builder = TRUE
 WHERE code IN ('symbolic','stepwise','balance','paint_parts','curve_drag','quantity','multi_stage','match_chart','worked_solution','multi_part');
