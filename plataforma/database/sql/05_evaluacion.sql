-- Cuestionarios, intentos, revisión manual y entregas de tareas
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- `grade_scales`, la escala con la que el docente pone la nota, está en 02_base.sql.

CREATE TABLE assessments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    bank_id UUID NOT NULL,
    course_activity_id UUID NULL,                -- lugar que ocupa dentro de un curso, si lo tiene
    title VARCHAR(180) NOT NULL,
    mode VARCHAR(12) NOT NULL CHECK (mode IN ('PRACTICE','QUIZ','DIAGNOSTIC','EXAM')),
    complexity_level SMALLINT NOT NULL CHECK (complexity_level BETWEEN 1 AND 5),
    duration_minutes INTEGER NULL CHECK (duration_minutes > 0),
    -- Tiempo, intentos y comportamiento: docs/09
    on_time_expired VARCHAR(8) NOT NULL DEFAULT 'SUBMIT' CHECK (on_time_expired IN ('SUBMIT','GRACE','DISCARD')),
    grace_minutes SMALLINT NULL CHECK (grace_minutes BETWEEN 1 AND 1440),
    max_attempts SMALLINT NULL DEFAULT 1 CHECK (max_attempts > 0),       -- NULL = ilimitados
    grading_policy VARCHAR(8) NOT NULL DEFAULT 'BEST' CHECK (grading_policy IN ('BEST','AVERAGE','LAST','FIRST')),
    delay_after_first_min INTEGER NOT NULL DEFAULT 0 CHECK (delay_after_first_min >= 0),
    delay_after_later_min INTEGER NOT NULL DEFAULT 0 CHECK (delay_after_later_min >= 0),
    build_on_last BOOLEAN NOT NULL DEFAULT FALSE,
    questions_per_page SMALLINT NOT NULL DEFAULT 1 CHECK (questions_per_page >= 0),  -- 0 = todas
    navigation VARCHAR(10) NOT NULL DEFAULT 'FREE' CHECK (navigation IN ('FREE','SEQUENTIAL')),
    shuffle_questions BOOLEAN NOT NULL DEFAULT TRUE,
    shuffle_options BOOLEAN NOT NULL DEFAULT TRUE,
    behaviour VARCHAR(11) NOT NULL DEFAULT 'DEFERRED' CHECK (behaviour IN ('DEFERRED','IMMEDIATE','INTERACTIVE','CERTAINTY')),
    wrong_penalty_pct NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (wrong_penalty_pct BETWEEN 0 AND 100),
    -- Qué ve el alumno y cuándo: {"after_finish":["grade"],"while_open":[...],"after_close":["grade","response","correctness","explanation","answer"]}
    review_json JSONB NOT NULL DEFAULT '{"after_finish":["grade"],"while_open":["grade"],"after_close":["grade","response","correctness","explanation","answer"]}',
    feedback_bands_json JSONB NOT NULL DEFAULT '[]',     -- [{"from":52.5,"text":"Aprobaste."}], en porcentaje
    grade_scale_id UUID NULL,                  -- NULL = la escala por defecto de la institución
    partial_credit BOOLEAN NOT NULL DEFAULT TRUE, -- FALSE: cada inciso vale todo o nada
    selection_json JSONB NULL,                   -- muestreo: [{"skill_id","level","count"}]. NULL = lista fija
    status VARCHAR(10) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
    created_by UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK (on_time_expired <> 'GRACE' OR grace_minutes IS NOT NULL),
    CHECK (behaviour <> 'CERTAINTY' OR wrong_penalty_pct = 0),           -- la certeza ya penaliza
    FOREIGN KEY (tenant_id, grade_scale_id) REFERENCES grade_scales (tenant_id, id),
    FOREIGN KEY (tenant_id, course_activity_id) REFERENCES course_activities (tenant_id, id),
    FOREIGN KEY (tenant_id, bank_id) REFERENCES question_banks (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON assessments (tenant_id, bank_id, status);
CALL app.rls_tenant('assessments');

-- Lista fija de preguntas: solo personal (un alumno no debe ver el examen antes de rendirlo)
CREATE TABLE assessment_items (
    tenant_id UUID NOT NULL,
    assessment_id UUID NOT NULL,
    position SMALLINT NOT NULL,
    question_id UUID NOT NULL,
    points NUMERIC(6,2) NOT NULL DEFAULT 1 CHECK (points > 0),
    area_code VARCHAR(40) NULL,
    PRIMARY KEY (tenant_id, assessment_id, position),
    UNIQUE (tenant_id, assessment_id, question_id),
    FOREIGN KEY (tenant_id, assessment_id) REFERENCES assessments (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, question_id) REFERENCES questions (tenant_id, id)
);
CALL app.rls_staff('assessment_items');

CREATE TABLE assessment_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    assessment_id UUID NOT NULL,
    edition_id UUID NOT NULL,
    opens_at TIMESTAMPTZ NULL,                   -- NULL = siempre abierto
    closes_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, assessment_id, edition_id),
    CHECK (closes_at > opens_at),
    FOREIGN KEY (tenant_id, assessment_id) REFERENCES assessments (tenant_id, id),
    FOREIGN KEY (tenant_id, edition_id) REFERENCES course_editions (tenant_id, id)
);
CREATE INDEX ON assessment_assignments (tenant_id, opens_at, closes_at);
CALL app.rls_tenant('assessment_assignments');

-- Toda sesión de preguntas (práctica, examen, repaso) es una submission
CREATE TABLE submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    mode VARCHAR(16) NOT NULL CHECK (mode IN ('LESSON','PRACTICE','QUIZ','DIAGNOSTIC','EXAM','ERROR_DRILL')),
    assessment_id UUID NULL,
    assignment_id UUID NULL,
    skill_id UUID NULL,
    attempt_number SMALLINT NOT NULL DEFAULT 1 CHECK (attempt_number > 0),
    status VARCHAR(12) NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS','GRACE','IN_REVIEW','FINISHED','EXPIRED','VOIDED')), -- IN_REVIEW: falta calificar respuestas abiertas
    end_reason VARCHAR(12) NULL CHECK (end_reason IN ('SUBMITTED','TIME','TEACHER','DISCARDED')),
    points_obtained NUMERIC(9,3) NULL,
    points_max NUMERIC(9,3) NULL,
    grade_percent NUMERIC(5,2) NULL CHECK (grade_percent BETWEEN 0 AND 100),   -- la escala solo la muestra
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NULL,                 -- lo fija el servidor; el reloj del navegador no cuenta
    finished_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, id, user_id),
    CHECK (status NOT IN ('FINISHED','IN_REVIEW') OR finished_at IS NOT NULL),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, assessment_id) REFERENCES assessments (tenant_id, id),
    FOREIGN KEY (tenant_id, assignment_id) REFERENCES assessment_assignments (tenant_id, id),
    FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id)
);
CREATE UNIQUE INDEX one_attempt ON submissions (tenant_id, user_id, assessment_id, attempt_number) WHERE assessment_id IS NOT NULL;
CREATE INDEX ON submissions (tenant_id, user_id, started_at DESC);
CREATE INDEX ON submissions (tenant_id, assessment_id, status);
CREATE INDEX submissions_expiring ON submissions (expires_at) WHERE status IN ('IN_PROGRESS','GRACE');
CALL app.rls_result('submissions');

-- Preguntas ENTREGADAS al alumno: se fijan al iniciar, con versión, orden y semilla.
CREATE TABLE submission_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    submission_id UUID NOT NULL,
    user_id UUID NOT NULL,
    position SMALLINT NOT NULL,
    question_version_id UUID NOT NULL,
    seed BIGINT NULL,                            -- variantes paramétricas y orden de alternativas
    variables_json JSONB NULL,                   -- valores visibles {"a":3,"b":5}; nunca el resultado
    max_points NUMERIC(6,2) NOT NULL,
    area_code VARCHAR(40) NULL,
    points_obtained NUMERIC(6,2) NULL,
    is_correct BOOLEAN NULL,                     -- resultado definitivo del ítem
    score_fraction NUMERIC(6,5) NULL CHECK (score_fraction BETWEEN -2 AND 1), -- negativa por descuento o certeza
    certainty SMALLINT NULL CHECK (certainty BETWEEN 1 AND 3),
    is_flagged BOOLEAN NOT NULL DEFAULT FALSE,   -- marcada para revisar
    draft_json JSONB NULL,                       -- último guardado automático; no se califica hasta entregar
    hints_used SMALLINT NOT NULL DEFAULT 0,
    answered_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, submission_id, position),
    FOREIGN KEY (tenant_id, submission_id, user_id) REFERENCES submissions (tenant_id, id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, question_version_id) REFERENCES question_versions (tenant_id, id)
);
CREATE INDEX ON submission_items (tenant_id, question_version_id) WHERE answered_at IS NOT NULL;
CALL app.rls_result('submission_items');

-- Cada intento de respuesta (historial completo, no se sobrescribe)
CREATE TABLE submission_answers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    submission_item_id UUID NOT NULL,
    user_id UUID NOT NULL,
    attempt_number SMALLINT NOT NULL CHECK (attempt_number > 0),
    response_json JSONB NOT NULL,
    is_correct BOOLEAN NOT NULL,
    points_obtained NUMERIC(6,2) NOT NULL,
    idempotency_key UUID NOT NULL,
    request_hash CHAR(64) NOT NULL,              -- misma clave con otro cuerpo → 409
    response_body JSONB NOT NULL,                -- se devuelve tal cual si se repite la clave
    answered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, submission_item_id, idempotency_key),
    UNIQUE (tenant_id, submission_item_id, attempt_number),
    FOREIGN KEY (tenant_id, submission_item_id) REFERENCES submission_items (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON submission_answers (tenant_id, user_id, answered_at DESC);
CALL app.rls_result('submission_answers');

-- Exámenes auxiliares pedidos, capas activadas, pistas: necesario para el caso clínico
CREATE TABLE submission_item_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id UUID NOT NULL,
    submission_item_id UUID NOT NULL,
    user_id UUID NOT NULL,
    event_type VARCHAR(16) NOT NULL CHECK (event_type IN ('STAGE_ENTERED','TEST_ORDERED','LAYER_SHOWN','HINT_SHOWN')),
    detail_json JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, submission_item_id) REFERENCES submission_items (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON submission_item_events (tenant_id, submission_item_id);
CALL app.rls_result('submission_item_events');

-- Respuestas abiertas y desarrollos. El alumno solo ve la revisión cuando el docente la publica.
CREATE TABLE manual_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    submission_item_id UUID NOT NULL,
    user_id UUID NOT NULL,
    criteria_json JSONB NOT NULL,                -- [{"id":"c1","text":"…","points":2,"met":true}]
    points_awarded NUMERIC(6,2) NULL CHECK (points_awarded >= 0),
    comment_text TEXT NULL,
    reviewed_by UUID NULL,
    released_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, submission_item_id),
    CHECK (released_at IS NULL OR (reviewed_by IS NOT NULL AND points_awarded IS NOT NULL)), -- la nota la pone una persona
    FOREIGN KEY (tenant_id, submission_item_id) REFERENCES submission_items (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, reviewed_by) REFERENCES users (tenant_id, id)
);
CALL app._base('manual_reviews');
CREATE POLICY mr_sel ON manual_reviews FOR SELECT USING (tenant_id = app.tenant_id() AND released_at IS NOT NULL AND app.can_see_user(user_id));
CREATE POLICY mr_all ON manual_reviews USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

-- Cambio manual de nota por un docente: deja rastro; no reescribe las respuestas
CREATE TABLE grade_overrides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    submission_id UUID NOT NULL,
    previous_percent NUMERIC(5,2) NULL,
    new_percent NUMERIC(5,2) NOT NULL CHECK (new_percent BETWEEN 0 AND 100),
    reason TEXT NOT NULL CHECK (btrim(reason) <> ''),
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, submission_id) REFERENCES submissions (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON grade_overrides (tenant_id, submission_id);
CALL app.rls_staff('grade_overrides');

-- ----- TAREA (tabla creada en 02): escala, varios archivos, plazo con hora y descuento por atraso -----
ALTER TABLE tasks
    ADD COLUMN grade_scale_id UUID NULL,
    ADD COLUMN opens_at TIMESTAMPTZ NULL,
    ADD COLUMN due_at TIMESTAMPTZ NULL,          -- NULL = sin plazo
    ADD COLUMN late_penalty_pct_per_day NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (late_penalty_pct_per_day BETWEEN 0 AND 100),
    ADD COLUMN max_files SMALLINT NOT NULL DEFAULT 5 CHECK (max_files BETWEEN 1 AND 20),
    ADD COLUMN max_file_mb SMALLINT NOT NULL DEFAULT 10 CHECK (max_file_mb BETWEEN 1 AND 50),
    ADD COLUMN allowed_types TEXT[] NOT NULL DEFAULT '{PDF,IMAGE}' CHECK (allowed_types <@ '{PDF,IMAGE,WORD,EXCEL,ZIP}'::text[]),
    ADD COLUMN criteria_json JSONB NOT NULL DEFAULT '[]',
    ADD CHECK (due_at IS NULL OR opens_at IS NULL OR due_at > opens_at),
    ADD FOREIGN KEY (tenant_id, grade_scale_id) REFERENCES grade_scales (tenant_id, id);

ALTER TABLE task_submissions                     -- grade_percent es la nota SIN descuento
    ADD COLUMN grade_label VARCHAR(8) NULL,      -- la letra que eligió el docente
    ADD COLUMN late_days SMALLINT NOT NULL DEFAULT 0 CHECK (late_days >= 0),
    ADD COLUMN final_percent NUMERIC(5,2) NULL CHECK (final_percent BETWEEN 0 AND 100),  -- con el descuento por atraso
    ADD COLUMN criteria_met_json JSONB NULL;

-- El alumno entrega; la nota la pone el personal. Una entrega calificada ya no la cambia el alumno.
CREATE POLICY ts_sel ON task_submissions FOR SELECT USING (tenant_id = app.tenant_id() AND app.can_see_user(student_id));
CREATE POLICY ts_staff ON task_submissions USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());
CREATE POLICY ts_ins ON task_submissions FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND student_id = app.user_id()
    AND status IN ('DRAFT','SUBMITTED') AND num_nonnulls(grade_percent, final_percent, grade_label, graded_by, graded_at) = 0);
CREATE POLICY ts_upd ON task_submissions FOR UPDATE USING (tenant_id = app.tenant_id() AND student_id = app.user_id() AND status <> 'GRADED')
    WITH CHECK (tenant_id = app.tenant_id() AND student_id = app.user_id()
    AND status IN ('DRAFT','SUBMITTED') AND num_nonnulls(grade_percent, final_percent, grade_label, graded_by, graded_at) = 0);

-- Varios archivos por entrega.
CREATE TABLE task_submission_files (
    tenant_id UUID NOT NULL,
    task_submission_id UUID NOT NULL,
    file_id UUID NOT NULL,
    user_id UUID NOT NULL,
    position SMALLINT NOT NULL DEFAULT 1 CHECK (position BETWEEN 1 AND 20),
    PRIMARY KEY (tenant_id, task_submission_id, file_id),
    FOREIGN KEY (tenant_id, task_submission_id) REFERENCES task_submissions (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, file_id) REFERENCES files (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON task_submission_files (tenant_id, user_id);
CALL app.rls_result('task_submission_files');
