-- La nota que el docente pone por participar en un foro. Que un foro lleve nota se guarda con sus ajustes.
CREATE TABLE forum_grades (
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    student_id UUID NOT NULL,
    percent NUMERIC(5,2) NOT NULL CHECK (percent BETWEEN 0 AND 100),
    feedback VARCHAR(4000) NULL,
    graded_by UUID NOT NULL,
    graded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, activity_id, student_id),
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, graded_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON forum_grades (tenant_id, course_id);
CREATE INDEX ON forum_grades (tenant_id, student_id);
CREATE INDEX ON forum_grades (tenant_id, graded_by);
CALL app._base('forum_grades');
CREATE POLICY g_sel ON forum_grades FOR SELECT USING (tenant_id = app.tenant_id() AND (student_id = app.user_id() OR app.is_staff()));
CREATE POLICY g_staff ON forum_grades USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());
