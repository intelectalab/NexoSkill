-- Lámina interactiva: el docente la arma con dibujos, textos y fotos en el editor visual. Es el tipo 41.
-- Corre como nexo_owner, dentro de una migración de Laravel.

INSERT INTO question_kinds (code, name, grading, allowed_in_exam, has_builder) VALUES
 ('board','Lámina interactiva','SERVER',TRUE,TRUE);
