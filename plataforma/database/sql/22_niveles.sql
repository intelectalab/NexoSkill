-- Niveles: kinder, colegio e instituto o universidad. Cambian el aspecto que ve el alumno, no sus permisos.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Las instituciones que ya existen siguen viéndose igual: su aspecto es el de SCHOOL
ALTER TABLE tenant_settings
    ADD COLUMN level VARCHAR(7) NOT NULL DEFAULT 'SCHOOL' CHECK (level IN ('KINDER','SCHOOL','HIGHER'));

ALTER TABLE courses
    ADD COLUMN level VARCHAR(7) NULL CHECK (level IN ('KINDER','SCHOOL','HIGHER'));   -- NULL = el de la institución
