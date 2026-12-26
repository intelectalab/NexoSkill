-- El curso por dentro: secciones que se ocultan enteras, práctica por niveles y certificado dentro del contenido.
-- Corre como nexo_owner, dentro de una migración de Laravel.
ALTER TABLE course_sections ADD COLUMN is_hidden BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE course_resources DROP CONSTRAINT course_resources_type_check,
    ADD CONSTRAINT course_resources_type_check CHECK (type IN ('DOCUMENT','TEXT','LINK','LABEL','FOLDER','AUDIO','BOOK','ACTIVITY','SLIDES','PRACTICE','CERTIFICATE'));
-- Un curso muestra su certificado en un solo lugar
CREATE UNIQUE INDEX course_resources_one_certificate ON course_resources (tenant_id, course_id) WHERE type = 'CERTIFICATE';
