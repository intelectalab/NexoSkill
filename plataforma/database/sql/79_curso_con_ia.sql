-- Un curso completo con IA: se proponen los temas, una persona los corrige y recién ahí se escribe el contenido.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Lo que se está armando. Es de quien lo pidió hasta que se vuelve un curso
CREATE TABLE ai_course_drafts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    brief_json JSONB NOT NULL,                                          -- para quién, nivel, largo, preguntas por tema y material
    title VARCHAR(140) NOT NULL,
    summary VARCHAR(300) NOT NULL DEFAULT '',
    outline_job_id UUID NULL,                                           -- vacío: es el ejemplo gratis
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, outline_job_id) REFERENCES ai_jobs (tenant_id, id)
);
CREATE UNIQUE INDEX one_course_draft ON ai_course_drafts (tenant_id, user_id);   -- uno a la vez por persona
CALL app._base('ai_course_drafts');
CREATE POLICY d_own ON ai_course_drafts USING (tenant_id = app.tenant_id() AND app.is_staff() AND (user_id = app.user_id() OR app.is_system()))
    WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff() AND (user_id = app.user_id() OR app.is_system()));

CREATE TABLE ai_course_draft_topics (
    tenant_id UUID NOT NULL,
    draft_id UUID NOT NULL,
    position SMALLINT NOT NULL CHECK (position BETWEEN 1 AND 10),
    title VARCHAR(140) NOT NULL,
    aim VARCHAR(200) NOT NULL DEFAULT '',
    job_id UUID NULL,                                                   -- su último pedido: lo escrito está en él
    example_json JSONB NULL,                                            -- lo escrito, en el ejemplo gratis
    PRIMARY KEY (tenant_id, draft_id, position),
    FOREIGN KEY (tenant_id, draft_id) REFERENCES ai_course_drafts (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, job_id) REFERENCES ai_jobs (tenant_id, id)
);
CALL app._base('ai_course_draft_topics');
CREATE POLICY d_own ON ai_course_draft_topics USING (tenant_id = app.tenant_id() AND EXISTS (SELECT 1 FROM ai_course_drafts d WHERE d.tenant_id = ai_course_draft_topics.tenant_id AND d.id = draft_id))
    WITH CHECK (tenant_id = app.tenant_id() AND EXISTS (SELECT 1 FROM ai_course_drafts d WHERE d.tenant_id = ai_course_draft_topics.tenant_id AND d.id = draft_id));

-- Lo que la IA escribió para un curso y nadie leyó todavía. No está en el curso, ni oculto: entra cuando alguien lo aprueba
CREATE TABLE ai_review_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    section_id UUID NOT NULL,
    kind VARCHAR(6) NOT NULL CHECK (kind IN ('LESSON','QUIZ')),
    title VARCHAR(160) NOT NULL,
    content_json JSONB NOT NULL,
    position SMALLINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, section_id, course_id) REFERENCES course_sections (tenant_id, id, course_id) ON DELETE CASCADE
);
CREATE INDEX ON ai_review_items (tenant_id, course_id, position);
CALL app.rls_staff('ai_review_items');
