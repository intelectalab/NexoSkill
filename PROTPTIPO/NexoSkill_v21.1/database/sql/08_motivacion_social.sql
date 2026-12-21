-- ============================================================================
-- 08 · GEMAS, INSIGNIAS, LIGAS, DUELOS, GRUPOS, AULA EN VIVO, REFERIDOS
-- ============================================================================
SET ROLE nexo_owner;

-- Libro mayor: XP y gemas solo cambian aquí. El UNIQUE impide pagar dos veces el mismo
-- logro (doble clic, reintento del job o repetir un reto para acumular gemas).
CREATE TABLE reward_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    currency VARCHAR(4) NOT NULL CHECK (currency IN ('XP','GEMS')),
    amount INTEGER NOT NULL CHECK (amount <> 0),
    source_type VARCHAR(20) NOT NULL CHECK (source_type IN ('DAILY_PRACTICE','ASSESSMENT_PRIZE','BADGE','DUEL','LIVE_ARENA','LEAGUE','SPEND','ADJUSTMENT')),
    source_key VARCHAR(80) NOT NULL,             -- premio: assessment_id; práctica: submission_id; insignia: badge_id
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, user_id, currency, source_type, source_key),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON reward_ledger (tenant_id, user_id, created_at DESC);
CALL app.rls_result('reward_ledger');
REVOKE UPDATE, DELETE ON reward_ledger FROM nexo_app, nexo_platform;

CREATE TABLE user_badges (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    badge_id UUID NOT NULL,
    unlocked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id, badge_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, badge_id) REFERENCES badges (tenant_id, id)
);
CALL app.rls_result('user_badges');

-- Ligas semanales: solo alias visible, nunca nombre ni correo
CREATE TABLE leagues (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    tier SMALLINT NOT NULL CHECK (tier BETWEEN 1 AND 5),
    week_starts_on DATE NOT NULL,
    closed_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id)
);
CREATE INDEX ON leagues (tenant_id, week_starts_on, tier);
CALL app.rls_tenant('leagues');

CREATE TABLE league_members (
    tenant_id UUID NOT NULL,
    league_id UUID NOT NULL,
    user_id UUID NOT NULL,
    display_name VARCHAR(60) NOT NULL,
    weekly_xp INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (tenant_id, league_id, user_id),
    FOREIGN KEY (tenant_id, league_id) REFERENCES leagues (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON league_members (tenant_id, league_id, weekly_xp DESC);
CALL app.rls_tenant('league_members');

CREATE TABLE student_duels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    invite_code VARCHAR(12) NOT NULL,
    challenger_user_id UUID NOT NULL,
    opponent_user_id UUID NULL,
    skill_id UUID NOT NULL,
    complexity_level SMALLINT NOT NULL CHECK (complexity_level BETWEEN 1 AND 5),
    question_set_json JSONB NOT NULL,            -- 5 pares {version_id, seed}: idénticos para ambos
    challenger_submission_id UUID NULL,
    opponent_submission_id UUID NULL,
    winner_user_id UUID NULL,                    -- NULL con COMPLETED = empate
    status VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACTIVE','COMPLETED','EXPIRED')),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, invite_code),
    CHECK (opponent_user_id IS NULL OR opponent_user_id <> challenger_user_id),
    CHECK (jsonb_array_length(question_set_json) = 5),
    FOREIGN KEY (tenant_id, challenger_user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, opponent_user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id),
    FOREIGN KEY (tenant_id, challenger_submission_id) REFERENCES submissions (tenant_id, id),
    FOREIGN KEY (tenant_id, opponent_submission_id) REFERENCES submissions (tenant_id, id)
);
CREATE INDEX ON student_duels (tenant_id, opponent_user_id, status);
CREATE INDEX ON student_duels (tenant_id, challenger_user_id, status);
CALL app._base('student_duels');
CREATE POLICY d_sel ON student_duels FOR SELECT USING (
    tenant_id = app.tenant_id() AND (app.is_system() OR app.user_id() IN (challenger_user_id, opponent_user_id)));
CREATE POLICY d_sys ON student_duels USING (tenant_id = app.tenant_id() AND app.is_system()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());

CREATE TABLE study_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    owner_user_id UUID NOT NULL,
    name VARCHAR(80) NOT NULL,
    join_code VARCHAR(12) NOT NULL,
    weekly_goal_questions INTEGER NOT NULL DEFAULT 100 CHECK (weekly_goal_questions > 0),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, join_code),
    FOREIGN KEY (tenant_id, owner_user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE TABLE study_group_members (
    tenant_id UUID NOT NULL,
    group_id UUID NOT NULL,
    user_id UUID NOT NULL,
    display_name VARCHAR(60) NOT NULL,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, group_id, user_id),
    FOREIGN KEY (tenant_id, group_id) REFERENCES study_groups (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON study_group_members (tenant_id, user_id);
-- Altas y bajas pasan por el servicio (SYSTEM). Entre miembros solo se ve el alias.
CALL app.rls_tenant('study_group_members');
CALL app._base('study_groups');
CREATE POLICY sg_sel ON study_groups FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_system() OR EXISTS (
    SELECT 1 FROM study_group_members m WHERE m.tenant_id = study_groups.tenant_id AND m.group_id = study_groups.id AND m.user_id = app.user_id())));
CREATE POLICY sg_sys ON study_groups USING (tenant_id = app.tenant_id() AND app.is_system()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());

-- Aula en Vivo: el estado caliente vive en Redis; aquí queda el registro y el resultado
CREATE TABLE live_rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    assessment_id UUID NOT NULL,
    host_user_id UUID NOT NULL,
    edition_id UUID NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'LOBBY' CHECK (status IN ('LOBBY','RUNNING','FINISHED','CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, assessment_id) REFERENCES assessments (tenant_id, id),
    FOREIGN KEY (tenant_id, host_user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, edition_id) REFERENCES course_editions (tenant_id, id)
);
CALL app.rls_tenant('live_rooms');

CREATE TABLE live_participants (
    tenant_id UUID NOT NULL,
    room_id UUID NOT NULL,
    user_id UUID NOT NULL,
    display_name VARCHAR(60) NOT NULL,
    submission_id UUID NULL,
    final_score INTEGER NULL,
    final_rank INTEGER NULL,
    PRIMARY KEY (tenant_id, room_id, user_id),
    FOREIGN KEY (tenant_id, room_id) REFERENCES live_rooms (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, submission_id) REFERENCES submissions (tenant_id, id)
);
CALL app.rls_tenant('live_participants');

CREATE TABLE referral_codes (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    code VARCHAR(12) UNIQUE NOT NULL,
    PRIMARY KEY (tenant_id, user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CALL app.rls_result('referral_codes');

CREATE TABLE referrals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    referrer_user_id UUID NOT NULL,
    referred_user_id UUID NOT NULL,
    diagnostic_submission_id UUID NULL,          -- el diagnóstico completado que lo valida
    qualified_at TIMESTAMPTZ NULL,
    reward_batch INTEGER NULL,                   -- 1 = primeros 3 invitados, 2 = siguientes 3...
    UNIQUE (tenant_id, referred_user_id),
    CHECK (referrer_user_id <> referred_user_id),
    FOREIGN KEY (tenant_id, referrer_user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, referred_user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, diagnostic_submission_id) REFERENCES submissions (tenant_id, id)
);
CREATE INDEX ON referrals (tenant_id, referrer_user_id);
CALL app.rls_result('referrals', 'referrer_user_id');

RESET ROLE;
