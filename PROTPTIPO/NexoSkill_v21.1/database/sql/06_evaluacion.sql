-- ============================================================================
-- 06 · EVALUACIONES, SESIONES, RESPUESTAS Y NOTAS
-- ============================================================================
SET ROLE nexo_owner;

CREATE TABLE badges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    code VARCHAR(40) NOT NULL,
    title VARCHAR(120) NOT NULL,
    description TEXT NOT NULL,
    icon_key VARCHAR(40) NOT NULL,
    color VARCHAR(7) NOT NULL DEFAULT '#35d3b4' CHECK (color ~ '^#[0-9a-f]{6}$'),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,     -- pausada: nadie más la gana; quien la tiene la conserva
    reward_gems INTEGER NOT NULL DEFAULT 0 CHECK (reward_gems >= 0),
    rule_json JSONB NOT NULL,                    -- {"type":"assessment_grade","min":16}
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, code)
);
CALL app.rls_tenant('badges');

-- Escala con la que el docente pone la nota: base 10, base 20, otra base o letras. La misma para Tareas, evaluaciones
-- y cursos. `grade_scales` YA EXISTE en el módulo Tenancy (solo puntos enteros): aquí se amplía, no se duplica.
-- Las notas se GUARDAN en porcentaje o fracción; la escala solo las muestra (docs/17).
ALTER TABLE grade_scales ADD UNIQUE (tenant_id, id);
ALTER TABLE grade_scales DROP CONSTRAINT grade_scales_tenant_id_max_score_unique, DROP CONSTRAINT grade_scales_tenant_id_name_unique;
ALTER TABLE grade_scales
    ALTER COLUMN max_score DROP NOT NULL,        -- en letras no hay nota máxima
    ADD COLUMN kind VARCHAR(7) NOT NULL DEFAULT 'POINTS' CHECK (kind IN ('POINTS','LETTERS')),
    ADD COLUMN decimals SMALLINT NOT NULL DEFAULT 1 CHECK (decimals BETWEEN 0 AND 2),
    ADD COLUMN bands_json JSONB NULL,            -- [{"label":"AD","from":90},…,{"label":"C","from":0}], de mayor a menor
    ADD COLUMN pass_percent NUMERIC(5,2) NOT NULL DEFAULT 52.5 CHECK (pass_percent BETWEEN 0 AND 100),
    ADD COLUMN is_default BOOLEAN NOT NULL DEFAULT FALSE,   -- si ninguna lo es, manda el ajuste grade_scale de la institución
    ADD COLUMN archived_at TIMESTAMPTZ NULL,     -- una escala usada no se borra ni se edita: se archiva y se crea otra
    ADD CHECK (max_score BETWEEN 1 AND 1000),
    ADD CHECK ((kind = 'POINTS') = (max_score IS NOT NULL)),
    ADD CHECK ((kind = 'LETTERS') = (bands_json IS NOT NULL)),
    ADD CHECK (bands_json IS NULL OR (jsonb_typeof(bands_json) = 'array' AND jsonb_array_length(bands_json) BETWEEN 2 AND 8));
CREATE UNIQUE INDEX ON grade_scales (tenant_id, name) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX ON grade_scales (tenant_id) WHERE is_default AND archived_at IS NULL;

CREATE TABLE assessments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    bank_id UUID NOT NULL,
    course_activity_id UUID NULL,                -- lugar que ocupa dentro de un curso, si lo tiene
    exam_profile_id UUID NULL,                   -- simulacro de admisión / ENAM
    title VARCHAR(180) NOT NULL,
    mode VARCHAR(12) NOT NULL CHECK (mode IN ('PRACTICE','QUIZ','DIAGNOSTIC','EXAM','MOCK_EXAM','REWARD_QUIZ')),
    complexity_level SMALLINT NOT NULL CHECK (complexity_level BETWEEN 1 AND 5),
    duration_minutes INTEGER NULL CHECK (duration_minutes > 0),
    -- Parámetros equivalentes al cuestionario de Moodle. Correspondencia en docs/09.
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
    venue VARCHAR(6) NOT NULL DEFAULT 'ANY' CHECK (venue IN ('ANY','CAMPUS','HOME')),  -- dónde se rinde (docs/09 §1.1)
    require_work_photo BOOLEAN NOT NULL DEFAULT FALSE,   -- foto del desarrollo en papel
    require_fullscreen BOOLEAN NOT NULL DEFAULT FALSE,
    max_window_exits SMALLINT NULL CHECK (max_window_exits > 0),         -- NULL = solo se registra
    grade_destination VARCHAR(8) NOT NULL DEFAULT 'INTERNAL' CHECK (grade_destination IN ('INTERNAL','MOODLE')),
    selection_json JSONB NULL,                   -- muestreo: [{"skill_id","level","count"}]. NULL = lista fija
    min_grade_for_reward NUMERIC(5,2) NULL,
    reward_xp INTEGER NOT NULL DEFAULT 0 CHECK (reward_xp >= 0),
    reward_gems INTEGER NOT NULL DEFAULT 0 CHECK (reward_gems >= 0),
    reward_badge_id UUID NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
    created_by UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK (on_time_expired <> 'GRACE' OR grace_minutes IS NOT NULL),
    CHECK (mode <> 'MOCK_EXAM' OR exam_profile_id IS NOT NULL),
    CHECK (behaviour <> 'CERTAINTY' OR wrong_penalty_pct = 0),           -- la certeza ya penaliza
    FOREIGN KEY (tenant_id, grade_scale_id) REFERENCES grade_scales (tenant_id, id),
    FOREIGN KEY (tenant_id, course_activity_id) REFERENCES course_activities (tenant_id, id),
    FOREIGN KEY (tenant_id, bank_id) REFERENCES question_banks (tenant_id, id),
    FOREIGN KEY (tenant_id, exam_profile_id) REFERENCES exam_profiles (tenant_id, id),
    FOREIGN KEY (tenant_id, reward_badge_id) REFERENCES badges (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON assessments (tenant_id, bank_id, status);
CALL app.rls_tenant('assessments');

-- Control de acceso: tabla aparte para que un alumno no pueda leer la clave ni las redes.
CREATE TABLE assessment_access_rules (
    tenant_id UUID NOT NULL,
    assessment_id UUID NOT NULL,
    access_code_hash VARCHAR(255) NULL,          -- Argon2id; la clave se muestra una vez al docente
    allowed_networks CIDR[] NULL,
    require_seb BOOLEAN NOT NULL DEFAULT FALSE,  -- Safe Exam Browser
    seb_config_keys TEXT[] NULL,
    PRIMARY KEY (tenant_id, assessment_id),
    CHECK (NOT require_seb OR cardinality(seb_config_keys) > 0),
    FOREIGN KEY (tenant_id, assessment_id) REFERENCES assessments (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_staff('assessment_access_rules');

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
    expected_takers INTEGER NOT NULL DEFAULT 0 CHECK (expected_takers >= 0), -- para reservar capacidad
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, assessment_id, edition_id),
    CHECK (closes_at > opens_at),
    FOREIGN KEY (tenant_id, assessment_id) REFERENCES assessments (tenant_id, id),
    FOREIGN KEY (tenant_id, edition_id) REFERENCES course_editions (tenant_id, id)
);
CREATE INDEX ON assessment_assignments (tenant_id, opens_at, closes_at);
CALL app.rls_tenant('assessment_assignments');

-- Excepciones por alumno: más tiempo, otra fecha, más intentos. El alumno ve la suya; solo el personal escribe.
CREATE TABLE assessment_overrides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    assignment_id UUID NOT NULL,
    user_id UUID NOT NULL,
    opens_at TIMESTAMPTZ NULL,
    closes_at TIMESTAMPTZ NULL,
    duration_minutes INTEGER NULL CHECK (duration_minutes > 0),
    max_attempts SMALLINT NULL CHECK (max_attempts > 0),
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, assignment_id, user_id),
    FOREIGN KEY (tenant_id, assignment_id) REFERENCES assessment_assignments (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON assessment_overrides (tenant_id, user_id);
CALL app._base('assessment_overrides');
CREATE POLICY ao_sel ON assessment_overrides FOR SELECT USING (tenant_id = app.tenant_id() AND app.can_see_user(user_id));
CREATE POLICY ao_all ON assessment_overrides USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

-- Toda sesión de preguntas (práctica, examen, duelo, en vivo, repaso) es una submission
CREATE TABLE submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    mode VARCHAR(16) NOT NULL CHECK (mode IN ('SELF_SIMULATION','LESSON','PRACTICE','QUIZ','DIAGNOSTIC','EXAM','MOCK_EXAM','REWARD_QUIZ','ERROR_DRILL','DUEL','LIVE_ARENA')),
    assessment_id UUID NULL,
    assignment_id UUID NULL,
    skill_id UUID NULL,
    channel VARCHAR(12) NOT NULL DEFAULT 'WEB' CHECK (channel IN ('WEB','MOODLE_LTI','LIVE_ARENA','CSV_BATCH')),
    attempt_number SMALLINT NOT NULL DEFAULT 1 CHECK (attempt_number > 0),
    status VARCHAR(12) NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS','GRACE','IN_REVIEW','FINISHED','EXPIRED','VOIDED')), -- IN_REVIEW: falta calificar respuestas abiertas
    end_reason VARCHAR(12) NULL CHECK (end_reason IN ('SUBMITTED','TIME','WINDOW_EXITS','TEACHER','DISCARDED')),
    window_exits SMALLINT NOT NULL DEFAULT 0,
    points_obtained NUMERIC(9,3) NULL,
    points_max NUMERIC(9,3) NULL,
    grade_20 NUMERIC(4,2) NULL CHECK (grade_20 BETWEEN 0 AND 20),
    official_score NUMERIC(9,3) NULL,            -- puntaje con la fórmula del exam_profile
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

-- Foto del desarrollo en papel. Varias hojas por pregunta. El archivo vive en `files` (privado).
-- La sube el servidor tras comprobar que el intento sigue abierto; el alumno ve solo las suyas.
CREATE TABLE submission_work_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    submission_item_id UUID NOT NULL,
    user_id UUID NOT NULL,
    file_id UUID NOT NULL,
    page SMALLINT NOT NULL DEFAULT 1 CHECK (page BETWEEN 1 AND 6),
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, submission_item_id, page),
    UNIQUE (tenant_id, file_id),                 -- una foto no sirve para dos preguntas
    FOREIGN KEY (tenant_id, submission_item_id) REFERENCES submission_items (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, file_id) REFERENCES files (tenant_id, id)
);
CREATE INDEX ON submission_work_files (tenant_id, user_id);
CALL app.rls_result('submission_work_files');

-- Exámenes auxiliares pedidos, capas activadas, pistas: necesario para el caso clínico
CREATE TABLE submission_item_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id UUID NOT NULL,
    submission_item_id UUID NOT NULL,
    user_id UUID NOT NULL,
    event_type VARCHAR(16) NOT NULL CHECK (event_type IN ('STAGE_ENTERED','TEST_ORDERED','LAYER_SHOWN','HINT_SHOWN','TUTOR_ASKED')),
    detail_json JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, submission_item_id) REFERENCES submission_items (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON submission_item_events (tenant_id, submission_item_id);
CALL app.rls_result('submission_item_events');

-- Bitácora del examen: salidas de ventana, cortes, tiempo agregado. Un indicio no es una sanción.
CREATE TABLE exam_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id UUID NOT NULL,
    submission_id UUID NOT NULL,
    user_id UUID NOT NULL,
    event_type VARCHAR(14) NOT NULL CHECK (event_type IN ('STARTED','RESUMED','WINDOW_EXIT','OFFLINE','ONLINE','TIME_ADDED','ANNOUNCEMENT','FORCED_SUBMIT','NETWORK_CHANGE')),
    detail_json JSONB NOT NULL DEFAULT '{}',
    actor_user_id UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, submission_id, user_id) REFERENCES submissions (tenant_id, id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, actor_user_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON exam_events (tenant_id, submission_id, created_at);
CALL app.rls_result('exam_events');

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

-- La sugerencia de la IA va aparte: el alumno nunca la lee.
CREATE TABLE manual_review_hints (
    tenant_id UUID NOT NULL,
    submission_item_id UUID NOT NULL,
    suggestion_json JSONB NOT NULL,
    model VARCHAR(80) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, submission_item_id),
    FOREIGN KEY (tenant_id, submission_item_id) REFERENCES submission_items (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_staff('manual_review_hints');

-- Cambio manual de nota por un docente: deja rastro; no reescribe las respuestas
CREATE TABLE grade_overrides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    submission_id UUID NOT NULL,
    previous_grade_20 NUMERIC(4,2) NULL,
    new_grade_20 NUMERIC(4,2) NOT NULL CHECK (new_grade_20 BETWEEN 0 AND 20),
    reason TEXT NOT NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, submission_id) REFERENCES submissions (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON grade_overrides (tenant_id, submission_id);
CALL app.rls_staff('grade_overrides');

-- ---------------------------------------------------------------------------
-- TAREA (módulo Academic reutilizado): escala, varios archivos, plazo con hora y descuento por atraso
-- ---------------------------------------------------------------------------
ALTER TABLE tasks            ADD UNIQUE (tenant_id, id);
ALTER TABLE task_submissions ADD UNIQUE (tenant_id, id);
ALTER TABLE tasks
    ADD COLUMN grade_scale_id UUID NULL,
    ADD COLUMN assessment_id UUID NULL,          -- Tarea creada por un examen para recibir el desarrollo en papel
    ADD COLUMN opens_at TIMESTAMPTZ NULL,
    ADD COLUMN due_at TIMESTAMPTZ NULL,          -- si existe, manda sobre due_days
    ADD COLUMN late_penalty_pct_per_day NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (late_penalty_pct_per_day BETWEEN 0 AND 100),
    ADD COLUMN max_files SMALLINT NOT NULL DEFAULT 5 CHECK (max_files BETWEEN 1 AND 20),
    ADD COLUMN max_file_mb SMALLINT NOT NULL DEFAULT 10 CHECK (max_file_mb BETWEEN 1 AND 50),
    ADD COLUMN allowed_types TEXT[] NOT NULL DEFAULT '{PDF,IMAGE}' CHECK (allowed_types <@ '{PDF,IMAGE,WORD,EXCEL,ZIP}'::text[]),
    ADD COLUMN criteria_json JSONB NOT NULL DEFAULT '[]',
    ADD COLUMN grade_destination VARCHAR(8) NOT NULL DEFAULT 'INTERNAL' CHECK (grade_destination IN ('INTERNAL','MOODLE')),
    ADD CHECK (due_at IS NULL OR opens_at IS NULL OR due_at > opens_at),
    ADD FOREIGN KEY (tenant_id, grade_scale_id) REFERENCES grade_scales (tenant_id, id),
    ADD FOREIGN KEY (tenant_id, assessment_id) REFERENCES assessments (tenant_id, id);
ALTER TABLE task_submissions                     -- grade_percent ya existe: es la nota SIN descuento
    ADD COLUMN grade_label VARCHAR(8) NULL,      -- la letra que eligió el docente
    ADD COLUMN late_days SMALLINT NOT NULL DEFAULT 0 CHECK (late_days >= 0),
    ADD COLUMN final_percent NUMERIC(5,2) NULL CHECK (final_percent BETWEEN 0 AND 100),  -- con el descuento por atraso
    ADD COLUMN criteria_met_json JSONB NULL;

-- Varios archivos por entrega. `task_submissions.file_id` queda para las entregas antiguas.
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

RESET ROLE;
