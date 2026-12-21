-- ============================================================================
-- 10 · INTELIGENCIA ARTIFICIAL: TUTOR, FOTO, CONSUMO
-- ============================================================================
SET ROLE nexo_owner;

CREATE TABLE ai_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    submission_item_id UUID NULL,                -- tutor sobre una pregunta
    skill_id UUID NULL,                          -- tutor sobre un tema
    material_id UUID NULL,                       -- tutor sobre apuntes propios
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, id, user_id),
    CHECK (num_nonnulls(submission_item_id, skill_id, material_id) = 1),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, submission_item_id) REFERENCES submission_items (tenant_id, id),
    FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id),
    FOREIGN KEY (tenant_id, material_id) REFERENCES student_source_materials (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON ai_conversations (tenant_id, user_id);
CALL app.rls_self('ai_conversations');

CREATE TABLE ai_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    conversation_id UUID NOT NULL,
    user_id UUID NOT NULL,
    author VARCHAR(5) NOT NULL CHECK (author IN ('USER','TUTOR')),
    content_text TEXT NOT NULL,
    sources_json JSONB NOT NULL DEFAULT '[]',    -- [{"type":"skill","id":"..."}]
    outcome VARCHAR(16) NOT NULL DEFAULT 'ANSWERED' CHECK (outcome IN ('ANSWERED','OUT_OF_SCOPE','BLOCKED','ERROR')),
    reported_at TIMESTAMPTZ NULL,                -- el alumno marcó la respuesta como incorrecta
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, conversation_id, user_id) REFERENCES ai_conversations (tenant_id, id, user_id) ON DELETE CASCADE
);
CREATE INDEX ON ai_messages (tenant_id, conversation_id, created_at);
CALL app.rls_self('ai_messages');

-- Reserva y cierre de consumo: evita pasar la cuota con peticiones simultáneas
CREATE TABLE ai_usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    feature VARCHAR(16) NOT NULL CHECK (feature IN ('TUTOR','PHOTO_REVIEW','SOURCE_PAGES','AUTHORING','GRADING_HINT')),
    period_month CHAR(7) NOT NULL,               -- '2027-03'
    units INTEGER NOT NULL DEFAULT 1 CHECK (units > 0),
    status VARCHAR(9) NOT NULL DEFAULT 'RESERVED' CHECK (status IN ('RESERVED','CONSUMED','RELEASED')),
    model VARCHAR(80) NULL,
    input_tokens INTEGER NULL,
    output_tokens INTEGER NULL,
    cost_usd NUMERIC(10,6) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON ai_usage (tenant_id, period_month, feature, user_id) WHERE status <> 'RELEASED';
CALL app.rls_result('ai_usage');             -- el alumno no puede escribir su propio consumo

CREATE TABLE photo_procedure_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    submission_item_id UUID NOT NULL,
    image_storage_key VARCHAR(255) NULL,         -- NULL al purgarse (30 días)
    status VARCHAR(10) NOT NULL DEFAULT 'PROCESSING' CHECK (status IN ('PROCESSING','DONE','UNREADABLE','FAILED')),
    transcription_json JSONB NULL,               -- líneas leídas; el alumno puede corregirlas
    first_error_line SMALLINT NULL,
    feedback_text TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    purge_image_after TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '30 days',
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, submission_item_id) REFERENCES submission_items (tenant_id, id)
);
CREATE INDEX ON photo_procedure_reviews (tenant_id, user_id);
CALL app.rls_self('photo_procedure_reviews');

-- Creación de preguntas con IA. La IA propone; el motor comprueba; una persona aprueba.
CREATE TABLE ai_question_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    skill_id UUID NOT NULL,
    complexity_level SMALLINT NOT NULL CHECK (complexity_level BETWEEN 1 AND 5),
    kinds VARCHAR(24)[] NOT NULL CHECK (cardinality(kinds) > 0),
    requested_count SMALLINT NOT NULL CHECK (requested_count BETWEEN 1 AND 50),
    source_file_id UUID NULL,                   -- separata o temario; contenido, no instrucciones
    provider VARCHAR(30) NOT NULL,
    model VARCHAR(80) NOT NULL,
    prompt_version VARCHAR(20) NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED','RUNNING','DONE','FAILED')),
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id),
    FOREIGN KEY (tenant_id, source_file_id) REFERENCES files (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CALL app.rls_staff('ai_question_jobs');

CREATE TABLE ai_question_drafts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    job_id UUID NOT NULL,
    kind VARCHAR(24) NOT NULL REFERENCES question_kinds(code),
    draft_json JSONB NOT NULL,
    checks_json JSONB NOT NULL DEFAULT '[]',     -- [{"code":"SEEDS_200","ok":true}]
    status VARCHAR(10) NOT NULL DEFAULT 'PROPOSED' CHECK (status IN ('PROPOSED','REJECTED','ACCEPTED','DISCARDED')), -- REJECTED: no pasó la comprobación
    question_id UUID NULL,
    decided_by UUID NULL,
    decided_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    CHECK (status <> 'ACCEPTED' OR (question_id IS NOT NULL AND decided_by IS NOT NULL)),
    FOREIGN KEY (tenant_id, job_id) REFERENCES ai_question_jobs (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, question_id) REFERENCES questions (tenant_id, id),
    FOREIGN KEY (tenant_id, decided_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON ai_question_drafts (tenant_id, job_id, status);
CALL app.rls_staff('ai_question_drafts');

RESET ROLE;
