-- «Publicar» ya no existe en los cursos: se muestran o se ocultan. El permiso es el mismo, con otro nombre.
-- Corre como nexo_owner, dentro de una migración de Laravel.
UPDATE permissions SET name = 'Mostrar los cursos a los alumnos' WHERE code = 'courses.publish';
