-- Simulacros: exámenes de práctica por áreas, con tiempo, puntaje a favor y en contra, y puesto.
-- Corre como nexo_owner, dentro de una migración de Laravel.

CREATE TABLE mock_exams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    course_id UUID NULL,                         -- NULL = para todos los alumnos
    title VARCHAR(80) NOT NULL CHECK (btrim(title) <> ''),
    instructions VARCHAR(300) NOT NULL DEFAULT '',
    penalty NUMERIC(4,2) NOT NULL DEFAULT 0 CHECK (penalty >= 0),        -- lo que resta cada error; en blanco nunca resta
    pass_score NUMERIC(8,2) NULL CHECK (pass_score > 0),
    minutes SMALLINT NOT NULL CHECK (minutes BETWEEN 1 AND 600),
    attempts SMALLINT NULL CHECK (attempts BETWEEN 1 AND 10),            -- NULL = los que quiera
    opens_at TIMESTAMPTZ NULL,
    closes_at TIMESTAMPTZ NULL,
    answers VARCHAR(5) NOT NULL DEFAULT 'END' CHECK (answers IN ('END','CLOSE','NEVER')),
    show_rank BOOLEAN NOT NULL DEFAULT TRUE,
    status VARCHAR(9) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK (closes_at > opens_at),
    -- Sin cierre no hay «al cerrar»: el primero en terminar pasaría las respuestas
    CHECK (answers <> 'CLOSE' OR closes_at IS NOT NULL),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON mock_exams (tenant_id, course_id);
CALL app.rls_tenant('mock_exams');

CREATE TABLE mock_exam_areas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    mock_exam_id UUID NOT NULL,
    position SMALLINT NOT NULL CHECK (position > 0),
    name VARCHAR(40) NOT NULL CHECK (btrim(name) <> ''),
    level VARCHAR(6) NOT NULL DEFAULT 'ANY' CHECK (level IN ('ANY','BASIC','MIDDLE','HIGH')),
    question_count SMALLINT NOT NULL CHECK (question_count BETWEEN 1 AND 60),
    points NUMERIC(5,2) NOT NULL CHECK (points > 0),                     -- por acierto
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, mock_exam_id, position),
    FOREIGN KEY (tenant_id, mock_exam_id) REFERENCES mock_exams (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_tenant('mock_exam_areas');

-- De qué temas salen al azar
CREATE TABLE mock_area_topics (
    tenant_id UUID NOT NULL,
    area_id UUID NOT NULL,
    skill_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, area_id, skill_id),
    FOREIGN KEY (tenant_id, area_id) REFERENCES mock_exam_areas (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON mock_area_topics (tenant_id, skill_id);
CALL app.rls_tenant('mock_area_topics');

-- O cuáles se eligieron, una por una
CREATE TABLE mock_area_questions (
    tenant_id UUID NOT NULL,
    area_id UUID NOT NULL,
    question_id UUID NOT NULL,
    position SMALLINT NOT NULL,
    PRIMARY KEY (tenant_id, area_id, question_id),
    FOREIGN KEY (tenant_id, area_id) REFERENCES mock_exam_areas (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, question_id) REFERENCES questions (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON mock_area_questions (tenant_id, question_id);
CALL app.rls_tenant('mock_area_questions');

-- El intento guarda su descuento: cambiarlo después no toca lo que alguien ya empezó
ALTER TABLE submissions DROP CONSTRAINT submissions_mode_check;
ALTER TABLE submissions
    ADD CONSTRAINT submissions_mode_check CHECK (mode IN ('LESSON','PRACTICE','QUIZ','DIAGNOSTIC','EXAM','ERROR_DRILL','CHALLENGE','MOCK')),
    ADD COLUMN mock_exam_id UUID NULL,
    ADD COLUMN penalty NUMERIC(4,2) NOT NULL DEFAULT 0 CHECK (penalty >= 0),
    ADD CONSTRAINT submissions_mock_check CHECK ((mode = 'MOCK') = (mock_exam_id IS NOT NULL)),
    ADD FOREIGN KEY (tenant_id, mock_exam_id) REFERENCES mock_exams (tenant_id, id);
CREATE UNIQUE INDEX one_open_mock ON submissions (tenant_id, user_id, mock_exam_id) WHERE mode = 'MOCK' AND status = 'IN_PROGRESS';
CREATE INDEX ON submissions (tenant_id, mock_exam_id) WHERE mock_exam_id IS NOT NULL;

-- Con intentos, las áreas ya no cambian: el resultado de cada quien dejaría de cuadrar
CREATE FUNCTION app.mock_areas_fixed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM submissions s WHERE s.tenant_id = OLD.tenant_id AND s.mock_exam_id = OLD.mock_exam_id) THEN
        RAISE EXCEPTION 'MOCK_HAS_ATTEMPTS';
    END IF;
    RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER mock_areas_fixed BEFORE UPDATE OR DELETE ON mock_exam_areas FOR EACH ROW EXECUTE FUNCTION app.mock_areas_fixed();
GRANT CREATE ON SCHEMA app TO nexo_platform;
ALTER FUNCTION app.mock_areas_fixed() OWNER TO nexo_platform;

-- El servidor también entrega los simulacros a los que se les acabó el tiempo
CREATE OR REPLACE FUNCTION app.quizzes_due(p_limit integer)
RETURNS TABLE (tenant_id uuid, id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  (SELECT s.tenant_id, s.id FROM submissions s
    WHERE s.mode IN ('QUIZ','MOCK') AND s.status = 'IN_PROGRESS' AND s.expires_at < now() - interval '5 seconds' ORDER BY s.expires_at LIMIT least(p_limit, 500))
  UNION ALL
  -- Al azar: si varios fallan siempre, no tapan a los demás
  (SELECT s.tenant_id, s.id FROM submissions s
    WHERE s.mode IN ('QUIZ','MOCK') AND s.status = 'IN_REVIEW'
      AND EXISTS (SELECT 1 FROM submission_items i WHERE i.tenant_id = s.tenant_id AND i.submission_id = s.id AND i.points_obtained IS NULL
                     AND NOT EXISTS (SELECT 1 FROM manual_reviews r WHERE r.tenant_id = i.tenant_id AND r.submission_item_id = i.id))
    ORDER BY random() LIMIT least(p_limit, 500)) $$;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
