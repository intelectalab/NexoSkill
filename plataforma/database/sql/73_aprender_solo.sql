-- Aprender solo: módulos que se abren al aprobar el anterior, prueba de nivel, repasos espaciados y tabla de posiciones.

-- Sin valor, el módulo se abre como siempre. PREVIOUS: hay que aprobar el anterior.
-- EARNED: quien todavía no lo paga lo abre aprobando el anterior.
ALTER TABLE course_sections
    ADD COLUMN opens_with VARCHAR(8) NULL CHECK (opens_with IN ('PREVIOUS','EARNED')),
    ADD COLUMN pass_percent SMALLINT NOT NULL DEFAULT 60 CHECK (pass_percent BETWEEN 0 AND 100);

-- Un módulo aprobado no se pierde, aunque después cambie el mínimo o lleve algo más
CREATE TABLE section_passes (
    tenant_id UUID NOT NULL,
    section_id UUID NOT NULL,
    user_id UUID NOT NULL,
    passed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, section_id, user_id),
    FOREIGN KEY (tenant_id, section_id) REFERENCES course_sections (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON section_passes (tenant_id, user_id);
CALL app.rls_result('section_passes');

-- La prueba de nivel propone por dónde empezar. No es una nota.
CREATE TABLE placement_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    category VARCHAR(60) NOT NULL,
    submission_id UUID NOT NULL,
    difficulty VARCHAR(8) NULL CHECK (difficulty IN ('BASIC','MIDDLE','ADVANCED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ NULL,
    CHECK ((difficulty IS NULL) = (finished_at IS NULL)),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, submission_id) REFERENCES submissions (tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX one_open_placement ON placement_results (tenant_id, user_id, category) WHERE finished_at IS NULL;
CREATE INDEX ON placement_results (tenant_id, submission_id);
CALL app.rls_result('placement_results');

-- Lo fallado vuelve al día siguiente, a los 3 y a los 7 días, aunque ya haya salido del cuaderno
ALTER TABLE error_notebook_entries
    ADD COLUMN review_on DATE NULL,
    ADD COLUMN review_step SMALLINT NOT NULL DEFAULT 0 CHECK (review_step BETWEEN 0 AND 2);
CREATE INDEX error_reviews ON error_notebook_entries (tenant_id, user_id, review_on) WHERE review_on IS NOT NULL;

-- Corregir un error también es aprender
ALTER TABLE reward_points DROP CONSTRAINT reward_points_source_check;
ALTER TABLE reward_points ADD CONSTRAINT reward_points_source_check CHECK (source IN ('LEVEL','CHALLENGE','ERROR'));

ALTER TABLE courses ADD COLUMN has_ranking BOOLEAN NOT NULL DEFAULT FALSE;
