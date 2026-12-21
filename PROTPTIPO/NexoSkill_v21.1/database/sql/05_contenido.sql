-- ============================================================================
-- 05 · CURRÍCULO, PREGUNTAS VERSIONADAS, MEDIOS, IMPORTADOR, LECCIONES
-- ============================================================================
SET ROLE nexo_owner;

-- El catálogo B2C son los bancos del tenant público. Una institución (o el equipo NexoSkill)
-- publica en él mediante COPIA aprobada (bank_publications); nunca con lectura cruzada.
CREATE TABLE question_banks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    title VARCHAR(180) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    segment VARCHAR(20) NOT NULL CHECK (segment IN ('INFANTIL','COLEGIO','PRE','UNIVERSIDAD','MEDICINA','EMPRESA','GENERAL')),
    min_level SMALLINT NOT NULL DEFAULT 1 CHECK (min_level BETWEEN 1 AND 5),
    max_level SMALLINT NOT NULL DEFAULT 5 CHECK (max_level BETWEEN 1 AND 5),
    access_model VARCHAR(12) NOT NULL DEFAULT 'PLAN' CHECK (access_model IN ('FREE','PLAN','ONE_TIME')),
    one_time_price_pen NUMERIC(10,2) NULL,
    one_time_access_months SMALLINT NOT NULL DEFAULT 6,
    status VARCHAR(10) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK (min_level <= max_level),
    CHECK (access_model <> 'ONE_TIME' OR one_time_price_pen > 0)
);
CALL app.rls_tenant('question_banks');

CREATE TABLE bank_publications (                 -- solo plataforma
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_bank_id UUID NOT NULL REFERENCES question_banks(id),
    target_tenant_id UUID NOT NULL REFERENCES tenants(id),
    target_bank_id UUID NULL REFERENCES question_banks(id),
    license_note TEXT NOT NULL,                  -- quién autoriza y en qué condiciones
    status VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','COPYING','DONE','REJECTED')),
    approved_by UUID NULL REFERENCES platform_admins(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON bank_publications TO nexo_platform;

CREATE TABLE skills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    bank_id UUID NOT NULL,
    unit_title VARCHAR(150) NOT NULL,
    title VARCHAR(150) NOT NULL,
    concept_html TEXT NOT NULL,                  -- ficha teórica aprobada (fuente del Tutor IA)
    complexity_level SMALLINT NOT NULL CHECK (complexity_level BETWEEN 1 AND 5),
    order_index INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ARCHIVED')),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, bank_id) REFERENCES question_banks (tenant_id, id)
);
CREATE INDEX ON skills (tenant_id, bank_id, order_index);
CALL app.rls_tenant('skills');

-- Grafo real: un tema puede tener varios prerrequisitos. Los ciclos se rechazan en el servicio.
CREATE TABLE skill_prerequisites (
    tenant_id UUID NOT NULL,
    skill_id UUID NOT NULL,
    prerequisite_skill_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, skill_id, prerequisite_skill_id),
    CHECK (skill_id <> prerequisite_skill_id),
    FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, prerequisite_skill_id) REFERENCES skills (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON skill_prerequisites (tenant_id, prerequisite_skill_id);
CALL app.rls_tenant('skill_prerequisites');

-- Exámenes objetivo: fórmula de puntaje, pesos por tema y cortes históricos con su fuente
CREATE TABLE exam_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    code VARCHAR(40) NOT NULL,                   -- 'ADM_ING','ADM_GENERAL','ENAM'
    name VARCHAR(160) NOT NULL,
    scoring_rules JSONB NOT NULL,                -- {"max":..., "areas":[{"code","questions","correct","wrong","blank"}]}
    rules_source_url TEXT NOT NULL,              -- prospecto oficial de donde sale la fórmula
    rules_valid_for VARCHAR(20) NOT NULL,        -- '2027-I'
    duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, code, rules_valid_for)
);
CALL app.rls_tenant('exam_profiles');

CREATE TABLE exam_skill_weights (
    tenant_id UUID NOT NULL,
    exam_profile_id UUID NOT NULL,
    skill_id UUID NOT NULL,
    area_code VARCHAR(40) NOT NULL,
    weight_pct NUMERIC(5,2) NOT NULL CHECK (weight_pct BETWEEN 0 AND 100),
    PRIMARY KEY (tenant_id, exam_profile_id, skill_id),
    FOREIGN KEY (tenant_id, exam_profile_id) REFERENCES exam_profiles (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON exam_skill_weights (tenant_id, skill_id);
CALL app.rls_tenant('exam_skill_weights');

CREATE TABLE exam_cutoffs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    exam_profile_id UUID NOT NULL,
    career VARCHAR(120) NOT NULL,
    period VARCHAR(20) NOT NULL,
    min_admitted_score NUMERIC(9,3) NOT NULL,
    source_url TEXT NOT NULL,
    UNIQUE (tenant_id, exam_profile_id, career, period),
    FOREIGN KEY (tenant_id, exam_profile_id) REFERENCES exam_profiles (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_tenant('exam_cutoffs');

-- Texto alternativo y licencia de un archivo. El archivo vive en `files` (módulo Files).
CREATE TABLE file_annotations (
    tenant_id UUID NOT NULL,
    file_id UUID NOT NULL,
    alt_text VARCHAR(300) NOT NULL DEFAULT '',
    license_note VARCHAR(300) NULL,
    PRIMARY KEY (tenant_id, file_id),
    FOREIGN KEY (tenant_id, file_id) REFERENCES files (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_tenant('file_annotations');

CREATE TABLE questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    skill_id UUID NOT NULL,
    complexity_level SMALLINT NOT NULL CHECK (complexity_level BETWEEN 1 AND 5),
    current_version_id UUID NULL,
    origin VARCHAR(8) NOT NULL DEFAULT 'MANUAL' CHECK (origin IN ('MANUAL','IMPORT','AI','COPY')),
    status VARCHAR(10) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','IN_REVIEW','PUBLISHED','ARCHIVED')),
    reviewed_by UUID NULL,  -- obligatorio para publicar en segmento MEDICINA
    reviewed_at TIMESTAMPTZ NULL,
    created_by UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id),
    CHECK (status <> 'PUBLISHED' OR current_version_id IS NOT NULL),
    CONSTRAINT ai_needs_review CHECK (origin <> 'AI' OR status <> 'PUBLISHED' OR reviewed_by IS NOT NULL),
    FOREIGN KEY (tenant_id, reviewed_by) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON questions (tenant_id, skill_id, status, complexity_level);
CALL app._base('questions');
CREATE POLICY q_sel ON questions FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR status = 'PUBLISHED'));
CREATE POLICY q_all ON questions USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

-- Lo que SÍ puede viajar al navegador
CREATE TABLE question_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    question_id UUID NOT NULL,
    version_number INTEGER NOT NULL CHECK (version_number > 0),
    kind VARCHAR(24) NOT NULL REFERENCES question_kinds(code),
    prompt_json JSONB NOT NULL,
    max_points NUMERIC(6,2) NOT NULL DEFAULT 1 CHECK (max_points > 0),
    is_frozen BOOLEAN NOT NULL DEFAULT FALSE,    -- TRUE al publicar: ya no se edita
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id), UNIQUE (question_id, version_number),
    FOREIGN KEY (tenant_id, question_id) REFERENCES questions (tenant_id, id)
);
CALL app.rls_tenant('question_versions');

-- Lo que NUNCA viaja antes de tiempo. Tabla aparte y política STAFF: un alumno
-- no puede leerla ni con un error de programación. La lee el calificador como SYSTEM.
CREATE TABLE question_version_secrets (
    tenant_id UUID NOT NULL,
    question_version_id UUID NOT NULL,
    answer_key_json JSONB NOT NULL,
    distractor_feedback_json JSONB NULL,
    reveal_layers_json JSONB NULL,               -- capas que delatan la respuesta
    hints_json JSONB NOT NULL DEFAULT '[]',
    explanation_html TEXT NOT NULL,
    PRIMARY KEY (tenant_id, question_version_id),
    FOREIGN KEY (tenant_id, question_version_id) REFERENCES question_versions (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_staff('question_version_secrets');

ALTER TABLE questions ADD CONSTRAINT questions_current_version_fk
    FOREIGN KEY (tenant_id, current_version_id) REFERENCES question_versions (tenant_id, id) DEFERRABLE INITIALLY DEFERRED;

-- Versiones publicadas inmutables, también frente a un UPDATE manual
CREATE FUNCTION app.block_frozen_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'question_versions' THEN
    IF OLD.is_frozen THEN RAISE EXCEPTION 'VERSION_FROZEN: la versión % está publicada; crea una nueva', OLD.id USING ERRCODE='restrict_violation'; END IF;
  ELSIF EXISTS (SELECT 1 FROM public.question_versions v WHERE v.tenant_id = OLD.tenant_id AND v.id = OLD.question_version_id AND v.is_frozen) THEN
    RAISE EXCEPTION 'VERSION_FROZEN: la clave de la versión % está publicada', OLD.question_version_id USING ERRCODE='restrict_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER frozen_qv  BEFORE UPDATE OR DELETE ON question_versions FOR EACH ROW EXECUTE FUNCTION app.block_frozen_version();
CREATE TRIGGER frozen_qvs BEFORE UPDATE OR DELETE ON question_version_secrets FOR EACH ROW EXECUTE FUNCTION app.block_frozen_version();

CREATE TABLE flashcards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    skill_id UUID NOT NULL,
    front_html TEXT NOT NULL,
    back_html TEXT NOT NULL,
    file_id UUID NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id),
    FOREIGN KEY (tenant_id, file_id) REFERENCES files (tenant_id, id)
);
CREATE INDEX ON flashcards (tenant_id, skill_id);
CALL app.rls_tenant('flashcards');

-- VIDEO INTERACTIVO (docs/20): el video vive en otro sitio; aquí, sus reglas y sus pausas
CREATE TABLE video_lessons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_activity_id UUID NULL,                -- dentro de un curso: actividad de tipo VIDEO
    skill_id UUID NULL,                          -- o como repaso de un tema
    title VARCHAR(180) NOT NULL,
    provider VARCHAR(10) NOT NULL CHECK (provider IN ('YOUTUBE','VIMEO','BUNNY','FILE_URL')),
    source_ref VARCHAR(500) NOT NULL,            -- id del video, o dirección del archivo en FILE_URL
    library_ref VARCHAR(40) NULL,                -- Bunny: biblioteca
    privacy_hash VARCHAR(40) NULL,               -- Vimeo: videos «no listados»
    duration_sec INTEGER NULL CHECK (duration_sec > 0),   -- la informa el reproductor la primera vez que lo abre un docente
    block_skip BOOLEAN NOT NULL DEFAULT TRUE,
    min_percent NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (min_percent BETWEEN 0 AND 100),
    is_graded BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, course_activity_id),
    CHECK ((provider = 'BUNNY') = (library_ref IS NOT NULL)),
    CHECK (privacy_hash IS NULL OR provider = 'VIMEO'),
    CHECK (provider <> 'FILE_URL' OR source_ref ~ '^https://[^[:space:]]+$'),
    CHECK (provider <> 'YOUTUBE' OR source_ref ~ '^[A-Za-z0-9_-]{11}$'),
    CHECK (provider <> 'VIMEO' OR source_ref ~ '^[0-9]{6,15}$'),
    CHECK (NOT is_graded OR course_activity_id IS NOT NULL),
    FOREIGN KEY (tenant_id, course_activity_id) REFERENCES course_activities (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id)
);
CALL app.rls_tenant('video_lessons');

CREATE TABLE video_checkpoints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    video_lesson_id UUID NOT NULL,
    timestamp_sec NUMERIC(8,1) NOT NULL CHECK (timestamp_sec >= 0),
    kind VARCHAR(8) NOT NULL DEFAULT 'QUESTION' CHECK (kind IN ('QUESTION','NOTE','LINK','BRANCH')),
    question_version_id UUID NULL,               -- cualquiera de los contratos; la clave sigue en question_version_secrets
    content_json JSONB NOT NULL DEFAULT '{}',    -- NOTE {"text"} · LINK {"text","label","url"} · BRANCH {"text","options":[{"label","to_sec"}]}
    is_required BOOLEAN NOT NULL DEFAULT TRUE,
    rewind_to_sec NUMERIC(8,1) NULL CHECK (rewind_to_sec >= 0),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, video_lesson_id, timestamp_sec),
    CHECK ((kind = 'QUESTION') = (question_version_id IS NOT NULL)),
    CHECK (rewind_to_sec IS NULL OR (kind = 'QUESTION' AND rewind_to_sec < timestamp_sec)),
    CHECK (kind <> 'BRANCH' OR COALESCE(jsonb_array_length(content_json->'options') BETWEEN 2 AND 6, FALSE)),
    CHECK (kind <> 'LINK' OR COALESCE(content_json->>'url' ~ '^https://[^[:space:]]+$', FALSE)),
    FOREIGN KEY (tenant_id, video_lesson_id) REFERENCES video_lessons (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, question_version_id) REFERENCES question_versions (tenant_id, id)
);
CALL app.rls_tenant('video_checkpoints');

CREATE TABLE import_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    bank_id UUID NOT NULL,
    format VARCHAR(12) NOT NULL CHECK (format IN ('DOCX','XLSX','CSV','MOODLE_XML')),
    file_id UUID NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED','PARSING','REVIEW','PUBLISHED','FAILED','DISCARDED')),
    total_items INTEGER NOT NULL DEFAULT 0,
    error_items INTEGER NOT NULL DEFAULT 0,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, bank_id) REFERENCES question_banks (tenant_id, id),
    FOREIGN KEY (tenant_id, file_id) REFERENCES files (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CALL app.rls_staff('import_jobs');

CREATE TABLE import_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    import_job_id UUID NOT NULL,
    row_number INTEGER NOT NULL,
    parsed_json JSONB NULL,
    issues_json JSONB NOT NULL DEFAULT '[]',     -- [{"code":"NO_ANSWER","message":"..."}]
    status VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','OK','REVIEW','ERROR','SKIPPED','IMPORTED')),
    question_id UUID NULL,
    UNIQUE (tenant_id, import_job_id, row_number),
    FOREIGN KEY (tenant_id, import_job_id) REFERENCES import_jobs (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, question_id) REFERENCES questions (tenant_id, id)
);
CALL app.rls_staff('import_items');

CREATE TABLE question_psychometrics (
    tenant_id UUID NOT NULL,
    question_version_id UUID NOT NULL,
    sample_size INTEGER NOT NULL,
    difficulty_index NUMERIC(4,3) NULL CHECK (difficulty_index BETWEEN 0 AND 1),
    discrimination_index NUMERIC(4,3) NULL CHECK (discrimination_index BETWEEN -1 AND 1),
    quality_flag VARCHAR(20) NOT NULL DEFAULT 'INSUFFICIENT' CHECK (quality_flag IN ('INSUFFICIENT','OK','TOO_EASY','TOO_HARD','REVIEW_KEY')),
    computed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, question_version_id),
    FOREIGN KEY (tenant_id, question_version_id) REFERENCES question_versions (tenant_id, id)
);
CALL app.rls_staff('question_psychometrics');

RESET ROLE;
