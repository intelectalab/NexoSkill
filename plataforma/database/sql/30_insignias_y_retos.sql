-- Insignias que se entregan solas, retos con premio y los puntos que muestran el avance.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- INSIGNIAS -----
CREATE TABLE badges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    course_id UUID NULL,                         -- NULL = de toda la institución
    name VARCHAR(40) NOT NULL CHECK (btrim(name) <> ''),
    description VARCHAR(160) NOT NULL DEFAULT '',
    drawing VARCHAR(12) NOT NULL,
    color SMALLINT NOT NULL CHECK (color BETWEEN 1 AND 5),
    rule VARCHAR(7) NULL CHECK (rule IN ('FORUM','LEVELS','GRADE','TASKS','COURSES')),   -- NULL = la da un reto
    goal SMALLINT NULL CHECK (goal BETWEEN 1 AND 1000),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    archived_at TIMESTAMPTZ NULL,                -- quitarla conserva las que ya se ganaron
    created_by UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK ((rule IS NULL) = (goal IS NULL)),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON badges (tenant_id, course_id);
CALL app.rls_tenant('badges');

CREATE TABLE user_badges (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    badge_id UUID NOT NULL,
    earned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id, badge_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, badge_id) REFERENCES badges (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON user_badges (tenant_id, badge_id);
CALL app.rls_result('user_badges');

-- ----- PUNTOS: solo suman. La clave impide pagar dos veces lo mismo -----
CREATE TABLE reward_points (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    source VARCHAR(9) NOT NULL CHECK (source IN ('LEVEL','CHALLENGE')),
    source_key VARCHAR(80) NOT NULL,             -- «tema:nivel» o el reto
    points SMALLINT NOT NULL CHECK (points > 0),
    earned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id, source, source_key),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CALL app.rls_result('reward_points');
REVOKE UPDATE, DELETE ON reward_points FROM nexo_app;

-- Lo que ya dominaban antes de que hubiera puntos también cuenta
SET LOCAL ROLE nexo_platform;
INSERT INTO reward_points (tenant_id, user_id, source, source_key, points)
    SELECT tenant_id, user_id, 'LEVEL', skill_id || ':' || level, 10 FROM skill_mastery WHERE state = 'MASTERED';
RESET ROLE;

-- ----- RETOS -----
CREATE TABLE challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    title VARCHAR(50) NOT NULL CHECK (btrim(title) <> ''),
    description VARCHAR(120) NOT NULL DEFAULT '',
    level SMALLINT NOT NULL CHECK (level BETWEEN 1 AND 5),
    question_count SMALLINT NOT NULL CHECK (question_count BETWEEN 3 AND 20),
    goal_percent SMALLINT NOT NULL CHECK (goal_percent BETWEEN 10 AND 100),
    minutes SMALLINT NULL CHECK (minutes BETWEEN 1 AND 60),      -- NULL = sin límite
    points SMALLINT NOT NULL CHECK (points BETWEEN 0 AND 500),
    badge_id UUID NOT NULL,
    status VARCHAR(9) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, badge_id) REFERENCES badges (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CALL app.rls_tenant('challenges');

CREATE TABLE challenge_skills (
    tenant_id UUID NOT NULL,
    challenge_id UUID NOT NULL,
    skill_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, challenge_id, skill_id),
    FOREIGN KEY (tenant_id, challenge_id) REFERENCES challenges (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON challenge_skills (tenant_id, skill_id);
CALL app.rls_tenant('challenge_skills');

-- Un intento de un reto es un intento más: mismas preguntas entregadas, mismo motor
ALTER TABLE submissions DROP CONSTRAINT submissions_mode_check;
ALTER TABLE submissions
    ADD CONSTRAINT submissions_mode_check CHECK (mode IN ('LESSON','PRACTICE','QUIZ','DIAGNOSTIC','EXAM','ERROR_DRILL','CHALLENGE')),
    ADD COLUMN challenge_id UUID NULL,
    ADD CONSTRAINT submissions_challenge_check CHECK ((mode = 'CHALLENGE') = (challenge_id IS NOT NULL)),
    ADD FOREIGN KEY (tenant_id, challenge_id) REFERENCES challenges (tenant_id, id);
CREATE UNIQUE INDEX one_open_challenge ON submissions (tenant_id, user_id, challenge_id) WHERE mode = 'CHALLENGE' AND status = 'IN_PROGRESS';
CREATE INDEX ON submissions (tenant_id, challenge_id) WHERE challenge_id IS NOT NULL;
