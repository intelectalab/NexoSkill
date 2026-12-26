-- La tarea completa: guías del docente, prórrogas y entrega en grupo. Corre como nexo_owner, dentro de una migración.
-- La rúbrica por niveles va en tasks.criteria_json, que ya existe, y lo calificado queda en task_submissions.criteria_met_json.

-- Las guías que adjunta el docente. Al alumno se las entrega el servidor, si la tarea ya está abierta para él.
CREATE TABLE task_files (
    tenant_id UUID NOT NULL,
    task_id UUID NOT NULL,
    file_id UUID NOT NULL,
    position SMALLINT NOT NULL DEFAULT 1 CHECK (position BETWEEN 1 AND 10),
    PRIMARY KEY (tenant_id, task_id, file_id),
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, file_id) REFERENCES files (tenant_id, id)
);
CALL app.rls_staff('task_files');

-- En grupo: entrega uno y vale para todos
ALTER TABLE tasks ADD COLUMN by_team BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE task_teams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    task_id UUID NOT NULL,
    name VARCHAR(60) NOT NULL CHECK (btrim(name) <> ''),
    position SMALLINT NOT NULL DEFAULT 1,
    UNIQUE (tenant_id, id, task_id),
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON task_teams (tenant_id, task_id);
CALL app.rls_staff('task_teams');
CREATE TABLE task_team_members (
    tenant_id UUID NOT NULL,
    task_id UUID NOT NULL,
    team_id UUID NOT NULL,
    student_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, task_id, student_id),     -- una persona, un solo grupo por tarea
    FOREIGN KEY (tenant_id, team_id, task_id) REFERENCES task_teams (tenant_id, id, task_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON task_team_members (tenant_id, team_id);
CREATE INDEX ON task_team_members (tenant_id, student_id);
CALL app.rls_staff('task_team_members');

-- Más plazo para una persona. La entrega, el calendario y los avisos usan esta fecha.
CREATE TABLE task_extensions (
    tenant_id UUID NOT NULL,
    task_id UUID NOT NULL,
    student_id UUID NOT NULL,
    due_at TIMESTAMPTZ NOT NULL,
    reason VARCHAR(300) NULL,                         -- puede ser de salud: sus compañeros no lo ven
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, task_id, student_id),
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON task_extensions (tenant_id, student_id);
CALL app._base('task_extensions');
CREATE POLICY e_sel ON task_extensions FOR SELECT USING (tenant_id = app.tenant_id() AND (student_id = app.user_id() OR app.is_staff()));
CREATE POLICY e_staff ON task_extensions USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

-- Los últimos comentarios de un docente, para volver a usarlos
CREATE INDEX ON task_submissions (tenant_id, graded_by, graded_at DESC) WHERE feedback IS NOT NULL;
