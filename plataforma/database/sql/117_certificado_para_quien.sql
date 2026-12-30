-- A quién se le da cada certificado de un curso y cuándo: a todos al terminar, como siempre, o solo a los alumnos,
-- a los docentes o a una sección, en una fecha o a mano.
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE certificate_settings
    ADD COLUMN audience VARCHAR(8) NOT NULL DEFAULT 'ALL' CHECK (audience IN ('ALL','STUDENTS','STAFF','GROUP')),
    ADD COLUMN group_id UUID NULL,                    -- con GROUP. NULL: esa sección ya no existe, y no le toca a nadie
    ADD COLUMN delivery VARCHAR(6) NOT NULL DEFAULT 'FINISH' CHECK (delivery IN ('FINISH','DATE','HAND')),
    ADD COLUMN give_on DATE NULL,
    ADD COLUMN dated_at TIMESTAMPTZ NULL,             -- cuándo se entregó por su fecha: quien llega después no lo recibe solo
    ADD CHECK (group_id IS NULL OR audience = 'GROUP'),
    ADD CHECK ((give_on IS NOT NULL) = (delivery = 'DATE')),
    ADD CHECK (audience <> 'STAFF' OR delivery <> 'FINISH'),   -- un docente nunca termina el curso
    ADD FOREIGN KEY (tenant_id, group_id) REFERENCES groups (tenant_id, id) ON DELETE SET NULL (group_id);
CREATE INDEX ON certificate_settings (tenant_id, give_on) WHERE delivery = 'DATE' AND dated_at IS NULL;
