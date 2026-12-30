-- Partidas en vivo: todo el curso responde la misma pregunta a la vez, con el reloj del servidor.
-- Corre como nexo_owner, dentro de una migración de Laravel.

CREATE TABLE live_games (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    course_id UUID NOT NULL,
    host_id UUID NULL,                                -- quien la abrió
    code CHAR(6) NOT NULL CHECK (code ~ '^[0-9]{6}$'),
    title VARCHAR(200) NOT NULL,
    seconds SMALLINT NOT NULL CHECK (seconds BETWEEN 5 AND 300),
    status VARCHAR(8) NOT NULL DEFAULT 'LOBBY' CHECK (status IN ('LOBBY','PLAYING','FINISHED')),
    position SMALLINT NOT NULL DEFAULT 0 CHECK (position >= 0),
    -- Milisegundos desde 1970: la rapidez se mide con ellos. La pregunta vale desde «opens» hasta antes de «closes»
    opens_ms BIGINT NULL,
    closes_ms BIGINT NULL,
    version INTEGER NOT NULL DEFAULT 1,               -- sube con cada cambio: es lo único que viaja por el canal en vivo
    host_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),  -- sin docente un buen rato, la partida termina sola
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, host_id) REFERENCES users (tenant_id, id) ON DELETE SET NULL (host_id),
    CHECK ((status = 'PLAYING') <= (position > 0 AND opens_ms IS NOT NULL AND closes_ms IS NOT NULL)),
    CHECK ((status = 'FINISHED') = (finished_at IS NOT NULL))
);
-- El código se puede volver a usar cuando su partida terminó
CREATE UNIQUE INDEX live_games_code ON live_games (tenant_id, code) WHERE status <> 'FINISHED';
CREATE INDEX ON live_games (tenant_id, course_id) WHERE status <> 'FINISHED';
CREATE INDEX ON live_games (tenant_id, course_id, created_at);
CREATE INDEX ON live_games (tenant_id, host_id);
CALL app.rls_staff('live_games');

CREATE TABLE live_game_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    game_id UUID NOT NULL,
    position SMALLINT NOT NULL CHECK (position > 0),
    question_version_id UUID NOT NULL,
    seed BIGINT NOT NULL,                             -- el mismo orden de opciones para todos
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, id, game_id),
    UNIQUE (tenant_id, game_id, position),
    FOREIGN KEY (tenant_id, game_id) REFERENCES live_games (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, question_version_id) REFERENCES question_versions (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON live_game_questions (tenant_id, question_version_id);
CALL app.rls_staff('live_game_questions');

CREATE TABLE live_game_players (
    tenant_id UUID NOT NULL,
    game_id UUID NOT NULL,
    user_id UUID NOT NULL,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, game_id, user_id),
    FOREIGN KEY (tenant_id, game_id) REFERENCES live_games (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON live_game_players (tenant_id, user_id);
CALL app.rls_system('live_game_players');

-- Lleva si acertó: hasta que la pregunta cierra no la lee nadie, solo el servidor
CREATE TABLE live_game_answers (
    tenant_id UUID NOT NULL,
    game_id UUID NOT NULL,
    question_id UUID NOT NULL,
    user_id UUID NOT NULL,
    response_json JSONB NOT NULL,
    fraction NUMERIC(6,5) NOT NULL CHECK (fraction BETWEEN 0 AND 1),
    spent_ms INTEGER NOT NULL CHECK (spent_ms >= 0),
    points SMALLINT NOT NULL CHECK (points BETWEEN 0 AND 1000),
    answered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, question_id, user_id),    -- una por persona
    FOREIGN KEY (tenant_id, question_id, game_id) REFERENCES live_game_questions (tenant_id, id, game_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, game_id, user_id) REFERENCES live_game_players (tenant_id, game_id, user_id) ON DELETE CASCADE
);
CREATE INDEX ON live_game_answers (tenant_id, game_id, user_id);
CALL app.rls_system('live_game_answers');
