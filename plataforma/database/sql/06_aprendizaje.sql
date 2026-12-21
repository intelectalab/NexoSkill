-- Mi ruta, dominio de temas, errores por repasar y actividad diaria
-- Corre como nexo_owner, dentro de una migración de Laravel.

CREATE TABLE student_learning_paths (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    title VARCHAR(160) NOT NULL,
    target_complexity SMALLINT NOT NULL DEFAULT 3 CHECK (target_complexity BETWEEN 1 AND 5),
    target_date DATE NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ARCHIVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, id, user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON student_learning_paths (tenant_id, user_id);
CALL app.rls_student('student_learning_paths');

CREATE TABLE student_path_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    path_id UUID NOT NULL,
    user_id UUID NOT NULL,
    skill_id UUID NOT NULL,
    depth_status VARCHAR(10) NOT NULL DEFAULT 'QUEUED' CHECK (depth_status IN ('QUEUED','EXPLORING','NEED_DEPTH','PROFICIENT','MASTERED')),
    need_depth_source VARCHAR(8) NULL CHECK (need_depth_source IN ('STUDENT','SYSTEM')),
    marked_for_depth_at TIMESTAMPTZ NULL,
    student_note TEXT NULL,
    priority_order INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, path_id, skill_id),
    FOREIGN KEY (tenant_id, path_id, user_id) REFERENCES student_learning_paths (tenant_id, id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id)
);
CREATE INDEX ON student_path_items (tenant_id, user_id, depth_status);
CALL app.rls_student('student_path_items');

CREATE TABLE skill_mastery (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    skill_id UUID NOT NULL,
    mastery_pct NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (mastery_pct BETWEEN 0 AND 100),
    answers_count INTEGER NOT NULL DEFAULT 0,
    correct_days SMALLINT NOT NULL DEFAULT 0,    -- días distintos con acierto: exige retención real
    last_answered_at TIMESTAMPTZ NULL,
    PRIMARY KEY (tenant_id, user_id, skill_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id)
);
CREATE INDEX ON skill_mastery (tenant_id, skill_id);
CALL app.rls_result('skill_mastery');

CREATE TABLE video_progress (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    video_lesson_id UUID NOT NULL,
    max_second INTEGER NOT NULL DEFAULT 0 CHECK (max_second >= 0),  -- no avanza más allá de un checkpoint sin responder
    completed_at TIMESTAMPTZ NULL,
    PRIMARY KEY (tenant_id, user_id, video_lesson_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, video_lesson_id) REFERENCES video_lessons (tenant_id, id)
);
CALL app.rls_result('video_progress');

-- Cuenta el primer intento. Los siguientes sirven para aprender, no para la nota.
CREATE TABLE video_checkpoint_answers (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    checkpoint_id UUID NOT NULL,
    response_json JSONB NOT NULL,                -- la última respuesta
    first_is_correct BOOLEAN NULL,               -- NULL en una decisión
    attempts SMALLINT NOT NULL DEFAULT 1 CHECK (attempts > 0),
    skipped BOOLEAN NOT NULL DEFAULT FALSE,      -- un camino del alumno la dejó atrás: no cuenta en contra
    answered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id, checkpoint_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, checkpoint_id) REFERENCES video_checkpoints (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_result('video_checkpoint_answers');

CREATE TABLE error_notebook_entries (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    question_id UUID NOT NULL,
    last_wrong_item_id UUID NOT NULL,
    times_wrong INTEGER NOT NULL DEFAULT 1,
    correct_streak SMALLINT NOT NULL DEFAULT 0,  -- 2 aciertos seguidos resuelven el error
    resolved_at TIMESTAMPTZ NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id, question_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, question_id) REFERENCES questions (tenant_id, id),
    FOREIGN KEY (tenant_id, last_wrong_item_id) REFERENCES submission_items (tenant_id, id)
);
CREATE INDEX error_pending ON error_notebook_entries (tenant_id, user_id) WHERE resolved_at IS NULL;
CALL app.rls_result('error_notebook_entries');

-- Un registro por día local: meta diaria y racha
CREATE TABLE daily_activity (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    activity_date DATE NOT NULL,                 -- fecha en la zona horaria del usuario
    questions_answered INTEGER NOT NULL DEFAULT 0,
    correct_answers INTEGER NOT NULL DEFAULT 0,
    minutes_active INTEGER NOT NULL DEFAULT 0,
    goal_met BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (tenant_id, user_id, activity_date),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CALL app.rls_result('daily_activity');
