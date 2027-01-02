-- La asistencia se programa con hora, la marca el alumno o su carné, y la familia se entera.
-- Una lista sin programar sigue igual que siempre: mode = 'TEACHER' y sin horas.
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE attendance_sheets
    ADD COLUMN opens_at TIMESTAMPTZ NULL,
    ADD COLUMN closes_at TIMESTAMPTZ NULL,
    ADD COLUMN late_after TIMESTAMPTZ NULL,               -- pasada esta hora, la marca entra como tarde
    ADD COLUMN mode VARCHAR(7) NOT NULL DEFAULT 'TEACHER' CHECK (mode IN ('TEACHER','CARNET','OPEN','ROOM','LIVE')),
    ADD COLUMN closed_at TIMESTAMPTZ NULL,                -- el servidor ya puso la falta a quien no marcó
    ADD CHECK (closes_at > opens_at),
    ADD CHECK ((opens_at IS NULL) = (closes_at IS NULL)),
    ADD CHECK (late_after IS NULL OR (opens_at IS NOT NULL AND late_after BETWEEN opens_at AND closes_at)),
    ADD CHECK (mode = 'TEACHER' OR opens_at IS NOT NULL),
    -- La clase en vivo que la alimenta es la actividad que la hoja ya guardaba
    ADD CHECK (mode <> 'LIVE' OR activity_id IS NOT NULL);
CREATE INDEX ON attendance_sheets (tenant_id, closes_at) WHERE closes_at IS NOT NULL AND closed_at IS NULL;

-- Quién la puso y cuándo llegó al servidor. Las de antes las puso el docente, sin hora.
ALTER TABLE attendance_marks
    ADD COLUMN via VARCHAR(7) NOT NULL DEFAULT 'TEACHER' CHECK (via IN ('TEACHER','CARNET','OPEN','ROOM','LIVE','AUTO')),
    ADD COLUMN marked_at TIMESTAMPTZ NULL;

-- De aquí sale el código que se proyecta. El alumno puede leer la hoja, así que no puede vivir en ella.
CREATE TABLE attendance_seeds (
    tenant_id UUID NOT NULL,
    sheet_id UUID NOT NULL,
    course_id UUID NOT NULL,
    seed_enc TEXT NOT NULL,
    PRIMARY KEY (tenant_id, sheet_id),
    FOREIGN KEY (tenant_id, sheet_id, course_id) REFERENCES attendance_sheets (tenant_id, id, course_id) ON DELETE CASCADE
);
CALL app.rls_staff('attendance_seeds');

-- El carné. El QR lleva «code», nunca el documento ni el identificador del alumno: uno perdido se anula sin tocar nada más.
CREATE TABLE student_cards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    student_id UUID NOT NULL,
    code VARCHAR(12) NOT NULL CHECK (code ~ '^[A-Z0-9]{8,12}$'),
    status VARCHAR(8) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REVOKED')),
    issued_by UUID NOT NULL,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ends_at TIMESTAMPTZ NULL,                             -- el anterior sigue sirviendo mientras llega el nuevo
    revoked_at TIMESTAMPTZ NULL,
    last_used_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, code),
    CHECK ((status = 'REVOKED') = (revoked_at IS NOT NULL)),
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, issued_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON student_cards (tenant_id, student_id) WHERE status = 'ACTIVE';
CALL app.rls_staff('student_cards');

-- Avisar a la familia al llegar y al faltar. Nacen apagados: nadie empieza a recibir avisos que no pidió.
ALTER TABLE tenant_settings
    ADD COLUMN tell_arrival BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN tell_absence BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE guardian_links ADD COLUMN attendance_news BOOLEAN NOT NULL DEFAULT TRUE;  -- cada familiar lo apaga por hijo
