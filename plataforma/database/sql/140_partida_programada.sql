-- La partida programada: cada alumno la juega solo, cuando puede, entre la fecha en que se abre y la de cierre. No pone nota.
-- Corre como nexo_owner, dentro de una migración de Laravel. La partida en clase sigue en live_games, sin cambios.

-- Una por alumno: jugarla otra vez sería conocer las respuestas
CREATE TABLE game_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    course_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    user_id UUID NOT NULL,
    status VARCHAR(8) NOT NULL DEFAULT 'PLAYING' CHECK (status IN ('PLAYING','FINISHED')),
    total SMALLINT NOT NULL CHECK (total > 0),
    position SMALLINT NOT NULL DEFAULT 1 CHECK (position BETWEEN 1 AND total),
    seconds SMALLINT NOT NULL CHECK (seconds BETWEEN 5 AND 300),
    -- Milisegundos desde 1970, con el reloj del servidor: recargar la página no da más tiempo
    opens_ms BIGINT NOT NULL,
    closes_ms BIGINT NOT NULL,
    points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
    hits SMALLINT NOT NULL DEFAULT 0 CHECK (hits BETWEEN 0 AND total),
    spent_ms INTEGER NOT NULL DEFAULT 0 CHECK (spent_ms >= 0),   -- solo en las que sumaron: desempata el podio
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, activity_id, user_id),
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    CHECK ((status = 'FINISHED') = (finished_at IS NOT NULL))
);
CREATE INDEX ON game_runs (tenant_id, user_id);
CREATE INDEX ON game_runs (tenant_id, activity_id) WHERE status = 'PLAYING';
CALL app.rls_system('game_runs');

-- Sus preguntas, en su propio orden. Lleva si acertó: solo la lee el servidor
CREATE TABLE game_run_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    run_id UUID NOT NULL,
    position SMALLINT NOT NULL CHECK (position > 0),
    question_version_id UUID NOT NULL,
    seed BIGINT NOT NULL,
    response_json JSONB NULL,
    fraction NUMERIC(6,5) NULL CHECK (fraction BETWEEN 0 AND 1),
    points SMALLINT NULL CHECK (points BETWEEN 0 AND 1000),
    answered_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, run_id, position),
    FOREIGN KEY (tenant_id, run_id) REFERENCES game_runs (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, question_version_id) REFERENCES question_versions (tenant_id, id) ON DELETE CASCADE,
    CHECK ((response_json IS NULL) = (fraction IS NULL) AND (fraction IS NULL) = (points IS NULL))
);
CREATE INDEX ON game_run_questions (tenant_id, question_version_id);
CALL app.rls_system('game_run_questions');
