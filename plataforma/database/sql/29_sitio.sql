-- Cada institución arma su sitio: para quién es, su diseño y si ya terminó de elegir.
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE tenant_settings DROP CONSTRAINT tenant_settings_level_check;
ALTER TABLE tenant_settings
    ADD CONSTRAINT tenant_settings_level_check CHECK (level IN ('KINDER','PRIMARY','SCHOOL','HIGHER','COMPANY')),
    ADD COLUMN style VARCHAR(6) NOT NULL DEFAULT 'COVER' CHECK (style IN ('COVER','CLEAN','FORMAL')),
    ADD COLUMN setup_at TIMESTAMPTZ NULL;        -- NULL = su administrador todavía no pasó por «Crea tu sitio»

ALTER TABLE courses DROP CONSTRAINT courses_level_check;
ALTER TABLE courses ADD CONSTRAINT courses_level_check CHECK (level IN ('KINDER','PRIMARY','SCHOOL','HIGHER','COMPANY'));
