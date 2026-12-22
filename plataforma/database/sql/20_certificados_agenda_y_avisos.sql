-- Terminar y acompañar: certificados, asistencia, calendario, anuncios y avisos.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- CERTIFICADOS -----
-- No son un elemento del curso: se dan al terminarlo. Lo que preparaba lo contrario se quita.
DROP TRIGGER certificate_optional ON course_item_rules;
DROP FUNCTION app.certificate_is_optional();
DROP INDEX one_certificate_per_course;
ALTER TABLE courses DROP COLUMN passing_percent;      -- nadie la usó: lo dice certificate_settings.needs_pass

CREATE TABLE certificate_settings (
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    needs_pass BOOLEAN NOT NULL DEFAULT TRUE,         -- además de terminar, aprobar según la escala del curso
    hours SMALLINT NULL CHECK (hours BETWEEN 1 AND 5000),
    valid_months SMALLINT NULL CHECK (valid_months BETWEEN 1 AND 120),   -- NULL = no vence
    signer_name VARCHAR(120) NULL,
    signer_role VARCHAR(120) NULL,
    PRIMARY KEY (tenant_id, course_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_tenant('certificate_settings');

-- Guarda lo que dice el papel el día que se dio: cambiar después el curso o el nombre no lo altera.
CREATE TABLE certificates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    course_id UUID NOT NULL,
    student_id UUID NOT NULL,
    code VARCHAR(14) NOT NULL CHECK (code ~ '^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$'),   -- al azar: no se adivina ni se cuenta
    student_name VARCHAR(200) NOT NULL,
    course_title VARCHAR(160) NOT NULL,
    institution_name VARCHAR(200) NOT NULL,
    grade VARCHAR(20) NULL,                           -- como se muestra: «16 de 20» o «A»
    hours SMALLINT NULL,
    signer_name VARCHAR(120) NULL,
    signer_role VARCHAR(120) NULL,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NULL,
    revoked_at TIMESTAMPTZ NULL,
    revoked_by UUID NULL,
    revoke_reason VARCHAR(300) NULL,
    UNIQUE (tenant_id, code),
    CHECK ((revoked_at IS NULL) = (revoke_reason IS NULL) AND (revoked_at IS NULL) = (revoked_by IS NULL)),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id),
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, revoked_by) REFERENCES users (tenant_id, id)
);
-- Uno solo por curso y alumno, aunque diez peticiones lo pidan a la vez. Uno anulado deja lugar a otro.
CREATE UNIQUE INDEX one_valid_certificate ON certificates (tenant_id, course_id, student_id) WHERE revoked_at IS NULL;
CREATE INDEX ON certificates (tenant_id, student_id);
CALL app.rls_result('certificates', 'student_id');
-- No se borra ni se corrige: se anula
REVOKE UPDATE, DELETE ON certificates FROM nexo_app;
GRANT UPDATE (revoked_at, revoked_by, revoke_reason) ON certificates TO nexo_app;

-- ----- ASISTENCIA: la confirma el docente. Entrar a la sala en vivo solo la sugiere -----
CREATE TABLE attendance_sheets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    held_on DATE NOT NULL,
    title VARCHAR(120) NULL,
    activity_id UUID NULL,                            -- la clase en vivo, si fue una
    taken_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id, course_id),
    UNIQUE (tenant_id, activity_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id),
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id),
    FOREIGN KEY (tenant_id, taken_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON attendance_sheets (tenant_id, course_id, held_on DESC);
CALL app._base('attendance_sheets');
CREATE POLICY s_sel ON attendance_sheets FOR SELECT USING (tenant_id = app.tenant_id() AND app.in_course(course_id));
CREATE POLICY s_all ON attendance_sheets USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

CREATE TABLE attendance_marks (
    tenant_id UUID NOT NULL,
    sheet_id UUID NOT NULL,
    course_id UUID NOT NULL,
    student_id UUID NOT NULL,
    status VARCHAR(7) NOT NULL CHECK (status IN ('PRESENT','LATE','ABSENT','EXCUSED')),
    reason VARCHAR(200) NULL,
    PRIMARY KEY (tenant_id, sheet_id, student_id),
    CHECK (status <> 'EXCUSED' OR btrim(coalesce(reason, '')) <> ''),
    FOREIGN KEY (tenant_id, sheet_id, course_id) REFERENCES attendance_sheets (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON attendance_marks (tenant_id, student_id, course_id);
CALL app._base('attendance_marks');
CREATE POLICY m_sel ON attendance_marks FOR SELECT USING (tenant_id = app.tenant_id() AND app.can_see_user(student_id));
CREATE POLICY m_all ON attendance_marks USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

-- ----- ANUNCIOS: de toda la institución los escribe el administrador; de un curso, también su docente -----
ALTER TABLE announcements
    ADD COLUMN course_id UUID NULL,
    ADD COLUMN by_email BOOLEAN NOT NULL DEFAULT FALSE,
    ADD FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    ADD CHECK (course_id IS NULL OR audience = 'ALL');
CREATE INDEX ON announcements (tenant_id, course_id, publish_at DESC);
DROP POLICY a_sel ON announcements;
DROP POLICY a_all ON announcements;
CREATE POLICY a_sel ON announcements FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR (
    publish_at <= now() AND (expires_at IS NULL OR expires_at > now())
    AND audience IN ('ALL', CASE app.role() WHEN 'STUDENT' THEN 'STUDENTS' WHEN 'PARENT' THEN 'PARENTS' END)
    AND (course_id IS NULL OR app.in_course(course_id)))));
CREATE POLICY a_all ON announcements USING (tenant_id = app.tenant_id() AND (app.role() IN ('COORDINATOR','SYSTEM') OR (app.role() = 'TEACHER' AND course_id IS NOT NULL)))
    WITH CHECK (tenant_id = app.tenant_id() AND (app.role() IN ('COORDINATOR','SYSTEM') OR (app.role() = 'TEACHER' AND course_id IS NOT NULL)));

-- ----- AVISOS: cada quien lee los suyos. Ni un docente ni el administrador leen los de otro -----
DROP POLICY t_sel ON notifications;
CREATE POLICY t_sel ON notifications FOR SELECT USING (tenant_id = app.tenant_id() AND user_id = app.user_id());
CREATE INDEX ON notifications (tenant_id, user_id) WHERE status <> 'READ';

-- Cuándo se vio a cada quien por última vez: la sesión dura días, así que el ingreso no basta
ALTER TABLE users ADD COLUMN last_seen_at TIMESTAMPTZ NULL;
