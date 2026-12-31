-- El chat con IA, para quien estudia y para quien enseña, y los límites de lo que la IA lee y contesta a un alumno.
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE ai_jobs
    DROP CONSTRAINT ai_jobs_purpose_check,
    ADD CONSTRAINT ai_jobs_purpose_check CHECK (purpose IN ('QUESTIONS','READ','OUTLINE','LESSON','TUTOR','CHAT'));   -- CHAT: el de quien enseña. El del alumno es una ayuda más

-- ----- LO HABLADO: de cada quien, cifrado y por pocas horas. Ni la administración lo lee -----
CREATE TABLE ai_chat_turns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    course_id UUID NOT NULL,
    for_staff BOOLEAN NOT NULL,                       -- la misma persona puede enseñar en un curso y estudiar en otro
    job_id UUID NOT NULL,
    state VARCHAR(8) NOT NULL DEFAULT 'WAITING' CHECK (state IN ('WAITING','DONE','FAILED','BLOCKED')),
    asked_enc TEXT NOT NULL,
    answer_enc TEXT NULL,
    questions_json JSONB NULL,                        -- las preguntas que propone preparar: tema, nivel y cuántas
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, job_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, job_id) REFERENCES ai_jobs (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON ai_chat_turns (tenant_id, user_id, course_id, created_at);
CREATE INDEX ON ai_chat_turns (tenant_id, course_id);
CREATE INDEX ON ai_chat_turns (tenant_id, created_at);
CALL app.rls_self('ai_chat_turns');

-- ----- PALABRAS Y TEMAS que no se tocan: en todos los cursos, en uno o en los de una categoría -----
CREATE TABLE ai_word_lists (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    course_id UUID NULL,
    category_id UUID NULL,
    words_json JSONB NOT NULL CHECK (jsonb_typeof(words_json) = 'array' AND jsonb_array_length(words_json) BETWEEN 1 AND 300),
    UNIQUE NULLS NOT DISTINCT (tenant_id, course_id, category_id),
    CHECK (num_nonnulls(course_id, category_id) <= 1),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, category_id) REFERENCES course_categories (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON ai_word_lists (tenant_id, category_id) WHERE category_id IS NOT NULL;
CALL app._base('ai_word_lists');
CREATE POLICY w_sel ON ai_word_lists FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_staff());
CREATE POLICY w_wri ON ai_word_lists USING (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR') WITH CHECK (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR');

-- ----- LO DEMÁS QUE DECIDE LA INSTITUCIÓN. Sin fila: chat apagado y los valores de siempre -----
CREATE TABLE ai_guard_settings (
    tenant_id UUID PRIMARY KEY REFERENCES tenants (id) ON DELETE CASCADE,
    chat_on BOOLEAN NOT NULL DEFAULT FALSE,           -- además de la ayuda con IA para alumnos, que se enciende aparte
    student_rules VARCHAR(1000) NOT NULL DEFAULT '',
    risk_json JSONB NULL CHECK (jsonb_typeof(risk_json) = 'array' AND jsonb_array_length(risk_json) BETWEEN 1 AND 300),   -- nulo: las frases iniciales
    support_message VARCHAR(1000) NULL,               -- nulo: el mensaje inicial
    alert_to UUID[] NOT NULL DEFAULT '{}'             -- vacío: a la administración
);
CALL app._base('ai_guard_settings');
CREATE POLICY g_sel ON ai_guard_settings FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_staff());
CREATE POLICY g_wri ON ai_guard_settings USING (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR') WITH CHECK (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR');

-- ----- AVISOS DE RIESGO: quién, dónde, cuándo y a quién se avisó. Lo que escribió no se guarda -----
CREATE TABLE ai_risk_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    course_id UUID NULL,
    told UUID[] NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE SET NULL (course_id)
);
CREATE INDEX ON ai_risk_alerts (tenant_id, created_at DESC);
CREATE INDEX ON ai_risk_alerts (tenant_id, user_id);
CREATE INDEX ON ai_risk_alerts (tenant_id, course_id);
CALL app._base('ai_risk_alerts');
-- Un registro no se corrige ni se borra desde la institución
REVOKE UPDATE, DELETE ON ai_risk_alerts FROM nexo_app;
CREATE POLICY a_sel ON ai_risk_alerts FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR' OR (app.is_staff() AND app.user_id() = ANY (told))));
CREATE POLICY a_ins ON ai_risk_alerts FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());
