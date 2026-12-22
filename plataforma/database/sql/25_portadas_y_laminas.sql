-- Portada de un curso y láminas que solo se miran, hechas con el editor visual
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- La misma forma que una lámina interactiva, sin nada que responder: fondo, foto y lo que va encima
ALTER TABLE courses ADD COLUMN cover JSONB NULL CHECK (jsonb_typeof(cover) = 'object');

-- Las láminas van en content_json: {"slides": [{background, image, elements, text}]}
ALTER TABLE course_resources DROP CONSTRAINT course_resources_type_check,
    ADD CONSTRAINT course_resources_type_check CHECK (type IN ('DOCUMENT','TEXT','LINK','LABEL','FOLDER','AUDIO','BOOK','ACTIVITY','SLIDES'));
