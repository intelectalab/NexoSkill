-- Dos juegos más: la ruleta de palabras y el rompecabezas. Van con los demás juegos (GAMES) y no ponen nota.
-- Las pistas con imagen, audio o video no cambian ninguna tabla: van dentro del contenido de cada pregunta.
-- Corre como nexo_owner, dentro de una migración de Laravel.

INSERT INTO question_kinds (code, name, grading, allowed_in_exam, has_builder) VALUES
 ('word_wheel','Ruleta de palabras','SERVER',FALSE,TRUE),
 ('puzzle','Rompecabezas','SERVER',FALSE,TRUE);
