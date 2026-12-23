-- Dos tipos de institución más, los que venden cursos: academia y centro de capacitación.
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE tenant_settings DROP CONSTRAINT tenant_settings_level_check;
ALTER TABLE tenant_settings ADD CONSTRAINT tenant_settings_level_check
    CHECK (level IN ('KINDER','PRIMARY','SCHOOL','HIGHER','ACADEMY','CENTER','COMPANY'));

ALTER TABLE courses DROP CONSTRAINT courses_level_check;
ALTER TABLE courses ADD CONSTRAINT courses_level_check
    CHECK (level IN ('KINDER','PRIMARY','SCHOOL','HIGHER','ACADEMY','CENTER','COMPANY'));
