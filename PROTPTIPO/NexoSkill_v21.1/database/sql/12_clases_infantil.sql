-- ============================================================================
-- 12 · CLASES EN VIVO EXTERNAS Y MODO INFANTIL
-- ============================================================================
SET ROLE nexo_owner;

-- La videollamada ocurre fuera (Zoom, Meet, Teams). Aquí: agenda, aviso, asistencia y grabación.
CREATE TABLE class_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    edition_id UUID NOT NULL,
    host_user_id UUID NOT NULL,
    title VARCHAR(180) NOT NULL,
    starts_at TIMESTAMPTZ NOT NULL,
    duration_minutes SMALLINT NOT NULL CHECK (duration_minutes BETWEEN 5 AND 600),
    provider VARCHAR(10) NOT NULL CHECK (provider IN ('ZOOM','MEET','TEAMS','OTHER')),
    join_url TEXT NOT NULL CHECK (join_url ~ '^https://[^[:space:]]+$'),
    recording_url TEXT NULL CHECK (recording_url ~ '^https://[^[:space:]]+$'),
    status VARCHAR(10) NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED','CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, edition_id) REFERENCES course_editions (tenant_id, id),
    FOREIGN KEY (tenant_id, host_user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON class_sessions (tenant_id, edition_id, starts_at);
-- Solo la ven el personal y los matriculados: el enlace de la sala no se expone a todo el tenant.
CALL app._base('class_sessions');
CREATE POLICY lc_sel ON class_sessions FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR EXISTS (
    SELECT 1 FROM enrollments e WHERE e.tenant_id = class_sessions.tenant_id AND e.edition_id = class_sessions.edition_id
       AND e.student_id = app.user_id() AND e.status = 'ACTIVE')));
CREATE POLICY lc_all ON class_sessions USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

-- La asistencia oficial es `live_class_attendances` (módulo Schedules). Esto la alimenta.
-- Registra que abrió la sala desde aquí. No prueba cuánto tiempo permaneció.
CREATE TABLE class_session_joins (
    tenant_id UUID NOT NULL,
    class_session_id UUID NOT NULL,
    user_id UUID NOT NULL,
    first_joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    source VARCHAR(8) NOT NULL DEFAULT 'LINK' CHECK (source IN ('LINK','PROVIDER','TEACHER')),
    minutes_present SMALLINT NULL,               -- solo si el proveedor lo informa
    PRIMARY KEY (tenant_id, class_session_id, user_id),
    FOREIGN KEY (tenant_id, class_session_id) REFERENCES class_sessions (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CALL app.rls_result('class_session_joins');

-- ---- Modo infantil (3 a 11 años). Sin correo, foto ni apellido del niño en estas tablas.
CREATE TABLE kid_profiles (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    nickname VARCHAR(16) NOT NULL,
    age_band VARCHAR(5) NOT NULL CHECK (age_band IN ('3-5','6-8','9-11')),
    daily_limit_minutes SMALLINT NOT NULL DEFAULT 20 CHECK (daily_limit_minutes BETWEEN 5 AND 60),
    sound_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    PRIMARY KEY (tenant_id, user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
-- El niño solo lee. Cambian los ajustes el personal o el apoderado verificado.
CALL app._base('kid_profiles');
CREATE POLICY kp_sel ON kid_profiles FOR SELECT USING (tenant_id = app.tenant_id() AND app.can_see_user(user_id));
CREATE POLICY kp_ins ON kid_profiles FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());
CREATE POLICY kp_upd ON kid_profiles FOR UPDATE
    USING (tenant_id = app.tenant_id() AND (app.is_staff() OR (app.role() = 'PARENT' AND app.can_see_user(user_id))))
    WITH CHECK (tenant_id = app.tenant_id() AND (app.is_staff() OR (app.role() = 'PARENT' AND app.can_see_user(user_id))));
CREATE POLICY kp_del ON kid_profiles FOR DELETE USING (tenant_id = app.tenant_id() AND app.is_staff());

CREATE TABLE kid_progress (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    activity_code VARCHAR(40) NOT NULL,          -- '3-5:num:0'
    best_stars SMALLINT NOT NULL CHECK (best_stars BETWEEN 1 AND 3),
    plays INTEGER NOT NULL DEFAULT 1 CHECK (plays > 0),
    retries INTEGER NOT NULL DEFAULT 0 CHECK (retries >= 0),
    sticker_code VARCHAR(24) NULL,               -- figurita ganada; nunca se compra ni se sortea
    last_played_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id, activity_code),
    UNIQUE (tenant_id, user_id, sticker_code),
    FOREIGN KEY (tenant_id, user_id) REFERENCES kid_profiles (tenant_id, user_id) ON DELETE CASCADE
);
CALL app.rls_result('kid_progress');

CREATE TABLE kid_daily_minutes (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    local_date DATE NOT NULL,                    -- zona horaria de la institución
    minutes SMALLINT NOT NULL DEFAULT 0 CHECK (minutes BETWEEN 0 AND 1440),
    PRIMARY KEY (tenant_id, user_id, local_date),
    FOREIGN KEY (tenant_id, user_id) REFERENCES kid_profiles (tenant_id, user_id) ON DELETE CASCADE
);
CALL app.rls_result('kid_daily_minutes');

RESET ROLE;
