-- Todo lo que se decide al crear un curso: de qué trata, sus fechas, sus cupos y su clave.
-- Corre como nexo_owner, dentro de una migración de Laravel. Los cursos que ya existen siguen igual: sin fechas, sin cupos y sin clave.
ALTER TABLE courses
    ADD COLUMN category VARCHAR(60) NULL CHECK (btrim(category) <> ''),
    ADD COLUMN difficulty VARCHAR(8) NULL CHECK (difficulty IN ('BASIC','MIDDLE','ADVANCED')),
    ADD COLUMN goals VARCHAR(2000) NULL,                  -- lo que aprenderá, una idea por línea
    ADD COLUMN mode VARCHAR(6) NOT NULL DEFAULT 'GUIDED' CHECK (mode IN ('GUIDED','SELF')),
    ADD COLUMN hours SMALLINT NULL CHECK (hours BETWEEN 1 AND 2000),
    -- Los días son del reloj de la institución y se cuentan completos
    ADD COLUMN starts_on DATE NULL,
    ADD COLUMN ends_on DATE NULL,
    ADD COLUMN enroll_from DATE NULL,
    ADD COLUMN enroll_until DATE NULL,
    ADD COLUMN access_days SMALLINT NULL CHECK (access_days BETWEEN 1 AND 3650),   -- cada persona, desde que entra
    ADD COLUMN after_end VARCHAR(6) NOT NULL DEFAULT 'ALWAYS' CHECK (after_end IN ('DAYS','ALWAYS','CLOSED')),
    ADD COLUMN after_days SMALLINT NOT NULL DEFAULT 90 CHECK (after_days BETWEEN 1 AND 3650),
    ADD COLUMN seats INTEGER NULL CHECK (seats BETWEEN 1 AND 100000),
    ADD COLUMN enroll_key VARCHAR(40) NULL CHECK (btrim(enroll_key) <> ''),
    ADD COLUMN publish_at TIMESTAMPTZ NULL,
    ADD COLUMN publish_by UUID NULL,                      -- quien lo programó: se publica a su nombre
    ADD COLUMN publish_problem VARCHAR(500) NULL,         -- por qué no se pudo publicar en su fecha
    ADD CHECK (ends_on >= starts_on),
    ADD CHECK (enroll_until >= enroll_from),
    ADD CHECK (publish_at IS NULL OR publish_by IS NOT NULL),
    ADD FOREIGN KEY (tenant_id, publish_by) REFERENCES users (tenant_id, id);
-- La misma clave en dos cursos no diría a cuál entra
CREATE UNIQUE INDEX one_course_per_key ON courses (tenant_id, lower(enroll_key)) WHERE enroll_key IS NOT NULL;
CREATE INDEX ON courses (tenant_id, publish_at) WHERE publish_at IS NOT NULL;

-- Un módulo que se abre en su fecha
ALTER TABLE course_sections ADD COLUMN opens_at TIMESTAMPTZ NULL;
