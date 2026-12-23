-- Familias y docentes: anuncios que llegan a las familias de un curso y se confirman, mensajes, faltas por justificar
-- y, en kinder, la agenda del día y los avances por área.

-- ----- Quién es familia de un alumno de un curso -----
CREATE FUNCTION app.child_in_course(c uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT app.role() = 'PARENT' AND EXISTS (SELECT 1 FROM public.enrollments e WHERE e.tenant_id = app.tenant_id() AND e.course_id = c
     AND e.status = 'ACTIVE' AND app.can_see_user(e.student_id)) $$;

-- ----- ANUNCIOS: los de un curso eran solo para sus alumnos; ahora pueden ser también, o solo, para sus familias -----
ALTER TABLE announcements DROP CONSTRAINT announcements_check1;
ALTER TABLE announcements NO FORCE ROW LEVEL SECURITY;
UPDATE announcements SET audience = 'STUDENTS' WHERE course_id IS NOT NULL;
ALTER TABLE announcements FORCE ROW LEVEL SECURITY;
ALTER TABLE announcements
    ADD COLUMN needs_ack BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN spoken VARCHAR(80) NULL,               -- lo que se lee en voz alta a los niños de kinder
    ADD CONSTRAINT announcements_course_audience CHECK (course_id IS NULL OR audience <> 'TEACHERS'),
    ADD CONSTRAINT announcements_ack_audience CHECK (NOT needs_ack OR audience IN ('ALL','PARENTS'));
DROP POLICY a_sel ON announcements;
CREATE POLICY a_sel ON announcements FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR (
    publish_at <= now() AND (expires_at IS NULL OR expires_at > now())
    AND (audience IN ('ALL', CASE app.role() WHEN 'STUDENT' THEN 'STUDENTS' WHEN 'PARENT' THEN 'PARENTS' END) OR (app.role() = 'STUDENT' AND spoken IS NOT NULL))
    AND (course_id IS NULL OR app.in_course(course_id) OR app.child_in_course(course_id)))));

CREATE TABLE announcement_acks (
    tenant_id UUID NOT NULL,
    announcement_id UUID NOT NULL,
    user_id UUID NOT NULL,
    acked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, announcement_id, user_id),
    FOREIGN KEY (tenant_id, announcement_id) REFERENCES announcements (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CALL app._base('announcement_acks');
CREATE POLICY k_sel ON announcement_acks FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR user_id = app.user_id()));
CREATE POLICY k_ins ON announcement_acks FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.role() = 'PARENT' AND user_id = app.user_id());
REVOKE UPDATE, DELETE ON announcement_acks FROM nexo_app;

-- ----- MENSAJES: una conversación es de una familia, sobre un alumno, con un docente o con la administración.
-- Solo la leen ellos: ni otro docente, ni la otra persona de la familia, ni el administrador -----
CREATE TABLE family_threads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    student_id UUID NOT NULL,
    guardian_id UUID NOT NULL,
    staff_id UUID NULL,                               -- NULL: la administración, la atiende cualquiera de ellos
    last_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    guardian_unread SMALLINT NOT NULL DEFAULT 0,
    staff_unread SMALLINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE NULLS NOT DISTINCT (tenant_id, student_id, guardian_id, staff_id),
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, guardian_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, staff_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON family_threads (tenant_id, guardian_id, last_at DESC);
CREATE INDEX ON family_threads (tenant_id, staff_id, last_at DESC);
CALL app._base('family_threads');
CREATE POLICY f_all ON family_threads
    USING (tenant_id = app.tenant_id() AND (app.is_system() OR (app.role() = 'PARENT' AND guardian_id = app.user_id())
        OR (app.is_staff() AND staff_id = app.user_id()) OR (app.role() = 'COORDINATOR' AND staff_id IS NULL)))
    WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR (app.role() = 'PARENT' AND guardian_id = app.user_id() AND app.can_see_user(student_id))
        OR (app.role() = 'TEACHER' AND staff_id = app.user_id()) OR (app.role() = 'COORDINATOR' AND staff_id IS NULL)));
REVOKE UPDATE, DELETE ON family_threads FROM nexo_app;
GRANT UPDATE (last_at, guardian_unread, staff_unread) ON family_threads TO nexo_app;

CREATE TABLE family_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    thread_id UUID NOT NULL,
    author_id UUID NOT NULL,
    body VARCHAR(2000) NOT NULL CHECK (btrim(body) <> ''),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (tenant_id, thread_id) REFERENCES family_threads (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON family_messages (tenant_id, thread_id, created_at DESC);
CALL app._base('family_messages');
CREATE POLICY g_sel ON family_messages FOR SELECT USING (tenant_id = app.tenant_id() AND EXISTS (SELECT 1 FROM family_threads t WHERE t.id = thread_id));
CREATE POLICY g_ins ON family_messages FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND author_id = app.user_id() AND EXISTS (SELECT 1 FROM family_threads t WHERE t.id = thread_id));
REVOKE UPDATE, DELETE ON family_messages FROM nexo_app;       -- lo dicho queda

-- ----- FALTAS: la familia manda el motivo y el docente decide -----
CREATE TABLE absence_excuses (
    tenant_id UUID NOT NULL,
    sheet_id UUID NOT NULL,
    student_id UUID NOT NULL,
    course_id UUID NOT NULL,
    guardian_id UUID NOT NULL,
    reason VARCHAR(200) NOT NULL CHECK (btrim(reason) <> ''),
    status VARCHAR(8) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REJECTED')),
    sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    decided_by UUID NULL,
    decided_at TIMESTAMPTZ NULL,
    PRIMARY KEY (tenant_id, sheet_id, student_id),
    CHECK ((status = 'PENDING') = (decided_by IS NULL)),
    FOREIGN KEY (tenant_id, sheet_id, student_id) REFERENCES attendance_marks (tenant_id, sheet_id, student_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, guardian_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, decided_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON absence_excuses (tenant_id, course_id) WHERE status = 'PENDING';
CALL app._base('absence_excuses');
CREATE POLICY x_sel ON absence_excuses FOR SELECT USING (tenant_id = app.tenant_id() AND app.can_see_user(student_id));
CREATE POLICY x_all ON absence_excuses USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());
CREATE POLICY x_ins ON absence_excuses FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.role() = 'PARENT' AND guardian_id = app.user_id() AND status = 'PENDING' AND app.can_see_user(student_id));

-- ----- KINDER: la agenda del día. La familia la ve cuando la docente la envía -----
CREATE TABLE day_sheets (
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    day DATE NOT NULL,
    sent_at TIMESTAMPTZ NULL,
    written_by UUID NOT NULL,
    PRIMARY KEY (tenant_id, course_id, day),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, written_by) REFERENCES users (tenant_id, id)
);
CALL app._base('day_sheets');
CREATE POLICY d_sel ON day_sheets FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR (sent_at IS NOT NULL AND app.child_in_course(course_id))));
CREATE POLICY d_all ON day_sheets USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

CREATE TABLE day_notes (
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    day DATE NOT NULL,
    student_id UUID NOT NULL,
    ate VARCHAR(4) NOT NULL CHECK (ate IN ('ALL','SOME','NONE')),
    rested BOOLEAN NOT NULL,
    mood VARCHAR(5) NOT NULL CHECK (mood IN ('HAPPY','CALM','TIRED')),
    note VARCHAR(300) NULL,
    PRIMARY KEY (tenant_id, course_id, day, student_id),
    FOREIGN KEY (tenant_id, course_id, day) REFERENCES day_sheets (tenant_id, course_id, day) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON day_notes (tenant_id, student_id, day DESC);
CALL app._base('day_notes');
-- La hoja sin enviar no la ve la familia, así que tampoco sus notas
CREATE POLICY o_sel ON day_notes FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR (app.role() = 'PARENT' AND app.can_see_user(student_id)
    AND EXISTS (SELECT 1 FROM day_sheets s WHERE s.tenant_id = day_notes.tenant_id AND s.course_id = day_notes.course_id AND s.day = day_notes.day))));
CREATE POLICY o_all ON day_notes USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

-- ----- KINDER: avances por área. No hay notas: se describe qué logra cada niño -----
CREATE TABLE area_progress (
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    student_id UUID NOT NULL,
    levels JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(levels) = 'object'),
    comment VARCHAR(600) NULL,
    updated_by UUID NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, course_id, student_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, updated_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON area_progress (tenant_id, student_id);
CALL app._base('area_progress');
CREATE POLICY r_sel ON area_progress FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR (app.role() = 'PARENT' AND app.can_see_user(student_id))));
CREATE POLICY r_all ON area_progress USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());
