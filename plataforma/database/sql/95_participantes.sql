-- Participantes: con qué papel está cada quien en un curso, cómo entró y desde cuándo hasta cuándo.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- TEACHER: todo. ASSISTANT: califica y acompaña, sin cambiar el curso ni a su gente. TUTOR: solo mira
ALTER TABLE course_teachers ADD COLUMN role VARCHAR(9) NOT NULL DEFAULT 'TEACHER' CHECK (role IN ('TEACHER','ASSISTANT','TUTOR'));

-- ENDED: pasó su última fecha. PENDING: todavía no llega la primera. Lo que hizo se conserva en los dos casos
ALTER TABLE enrollments DROP CONSTRAINT enrollments_status_check;
ALTER TABLE enrollments
    ADD CONSTRAINT enrollments_status_check CHECK (status IN ('PENDING','ACTIVE','PAUSED','CANCELLED','TRIAL','ENDED')),
    ADD COLUMN method VARCHAR(8) NULL,          -- NULL: de antes de que se anotara
    ADD COLUMN starts_on DATE NULL,
    ADD COLUMN ends_on DATE NULL,               -- ese día todavía entra
    ADD CHECK (starts_on IS NULL OR ends_on IS NULL OR ends_on >= starts_on);
CREATE INDEX ON enrollments (tenant_id, course_id) WHERE starts_on IS NOT NULL OR ends_on IS NOT NULL;
