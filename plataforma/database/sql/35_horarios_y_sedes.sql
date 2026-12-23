-- Horarios y sedes: los locales de la institución y la semana de cada docente. Los alumnos y las familias ven la de sus cursos.

-- ----- SEDES -----
CREATE TABLE campuses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    name VARCHAR(80) NOT NULL CHECK (btrim(name) <> ''),
    address VARCHAR(160) NULL,
    manager_id UUID NULL,
    capacity INTEGER NULL CHECK (capacity BETWEEN 1 AND 100000),
    is_open BOOLEAN NOT NULL DEFAULT TRUE,        -- cerrada: sigue en los horarios que ya la usan, pero no se elige para otros
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, manager_id) REFERENCES users (tenant_id, id) ON DELETE SET NULL (manager_id)
);
CREATE UNIQUE INDEX campuses_name ON campuses (tenant_id, lower(name));
CALL app._base('campuses');
CREATE POLICY s_sel ON campuses FOR SELECT USING (tenant_id = app.tenant_id());
CREATE POLICY s_all ON campuses USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM')) WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));

-- ----- HORARIO: bloques que se repiten cada semana. Las horas son las del reloj de la institución, en minutos desde las 0:00 -----
CREATE TABLE class_blocks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    teacher_id UUID NOT NULL,
    course_id UUID NULL,
    title VARCHAR(80) NULL,                       -- lo que no es un curso: «Reunión de tutores»
    campus_id UUID NULL,
    room VARCHAR(40) NULL,
    weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 1 AND 7),   -- 1 es lunes
    starts SMALLINT NOT NULL CHECK (starts BETWEEN 0 AND 1435),
    ends SMALLINT NOT NULL CHECK (ends <= 1440),
    CHECK (ends > starts),
    CHECK (course_id IS NOT NULL OR btrim(title) <> ''),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, teacher_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    -- Si deja de dictar el curso, sus bloques se van con él
    FOREIGN KEY (tenant_id, course_id, teacher_id) REFERENCES course_teachers (tenant_id, course_id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, campus_id) REFERENCES campuses (tenant_id, id) ON DELETE SET NULL (campus_id)
);
CREATE INDEX ON class_blocks (tenant_id, teacher_id, weekday);
CREATE INDEX ON class_blocks (tenant_id, course_id);
CREATE INDEX ON class_blocks (tenant_id, campus_id, weekday);
CALL app._base('class_blocks');
CREATE POLICY b_sel ON class_blocks FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR (course_id IS NOT NULL AND (app.in_course(course_id) OR app.child_in_course(course_id)))));
CREATE POLICY b_all ON class_blocks USING (tenant_id = app.tenant_id() AND (app.role() IN ('COORDINATOR','SYSTEM') OR (app.role() = 'TEACHER' AND teacher_id = app.user_id())))
    WITH CHECK (tenant_id = app.tenant_id() AND (app.role() IN ('COORDINATOR','SYSTEM') OR (app.role() = 'TEACHER' AND teacher_id = app.user_id())));
