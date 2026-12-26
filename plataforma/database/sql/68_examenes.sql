-- El examen completo: clave y red, excepciones por persona, bitácora y las reglas fijas de cada intento.
-- Corre como nexo_owner, dentro de una migración. Páginas, descuento, gracia y demás YA eran columnas de «assessments».

-- Con qué reglas empezó: si el docente las cambia, valen para el intento siguiente
ALTER TABLE submissions ADD COLUMN rules_json JSONB NULL;
ALTER TABLE submissions ADD COLUMN page SMALLINT NOT NULL DEFAULT 1 CHECK (page > 0);        -- hasta dónde avanzó, si no puede volver
ALTER TABLE submissions ADD COLUMN grace_until TIMESTAMPTZ NULL CHECK (grace_until >= expires_at);  -- después de su tiempo solo puede entregar
ALTER TABLE submissions DROP CONSTRAINT submissions_end_reason_check;
ALTER TABLE submissions ADD CONSTRAINT submissions_end_reason_check CHECK (end_reason IN ('SUBMITTED','TIME','TEACHER','DISCARDED','EXITS'));

-- La clave va con hash: nadie la vuelve a ver, tampoco el docente
CREATE TABLE assessment_access (
    tenant_id UUID NOT NULL,
    assessment_id UUID NOT NULL,
    code_hash VARCHAR(255) NULL,
    networks CIDR[] NOT NULL DEFAULT '{}' CHECK (cardinality(networks) <= 20),
    max_exits SMALLINT NULL CHECK (max_exits BETWEEN 1 AND 20),   -- NULL: solo se registran
    PRIMARY KEY (tenant_id, assessment_id),
    FOREIGN KEY (tenant_id, assessment_id) REFERENCES assessments (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_system('assessment_access');

-- Más tiempo, otra fecha u otro intento para una persona
CREATE TABLE assessment_exceptions (
    tenant_id UUID NOT NULL,
    assessment_id UUID NOT NULL,
    student_id UUID NOT NULL,
    extra_percent SMALLINT NOT NULL DEFAULT 0 CHECK (extra_percent BETWEEN 0 AND 300),
    extra_attempts SMALLINT NOT NULL DEFAULT 0 CHECK (extra_attempts BETWEEN 0 AND 10),
    closes_at TIMESTAMPTZ NULL,
    reason VARCHAR(300) NULL,                         -- puede ser de salud: sus compañeros no lo ven
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, assessment_id, student_id),
    CHECK (extra_percent > 0 OR extra_attempts > 0 OR closes_at IS NOT NULL),
    FOREIGN KEY (tenant_id, assessment_id) REFERENCES assessments (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON assessment_exceptions (tenant_id, student_id);
CALL app._base('assessment_exceptions');
CREATE POLICY x_sel ON assessment_exceptions FOR SELECT USING (tenant_id = app.tenant_id() AND (student_id = app.user_id() OR app.is_staff()));
CREATE POLICY x_staff ON assessment_exceptions USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

-- Salidas de la ventana y cortes de conexión. Es un indicio, no una falta. Solo se agrega.
CREATE TABLE exam_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id UUID NOT NULL,
    submission_id UUID NOT NULL,
    kind VARCHAR(8) NOT NULL CHECK (kind IN ('LEFT','BACK','OFFLINE','ONLINE','SENT')),
    at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (tenant_id, submission_id) REFERENCES submissions (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON exam_events (tenant_id, submission_id, at);
CALL app._base('exam_events');
CREATE POLICY v_sel ON exam_events FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_staff());
CREATE POLICY v_sys ON exam_events FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_system());
CREATE POLICY v_ins ON exam_events FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());
REVOKE UPDATE, DELETE ON exam_events FROM nexo_app;

-- El servidor entrega lo vencido; con minutos de gracia, cuando también se acaban
GRANT CREATE ON SCHEMA app TO nexo_platform;
CREATE OR REPLACE FUNCTION app.quizzes_due(p_limit integer)
RETURNS TABLE (tenant_id uuid, id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  (SELECT s.tenant_id, s.id FROM submissions s
    WHERE s.mode IN ('QUIZ','MOCK') AND s.status = 'IN_PROGRESS' AND s.expires_at < now() - interval '5 seconds'
      AND coalesce(s.grace_until, s.expires_at) < now() - interval '5 seconds' ORDER BY s.expires_at LIMIT least(p_limit, 500))
  UNION ALL
  -- Al azar: si varios fallan siempre, no tapan a los demás
  (SELECT s.tenant_id, s.id FROM submissions s
    WHERE s.mode IN ('QUIZ','MOCK') AND s.status = 'IN_REVIEW'
      AND EXISTS (SELECT 1 FROM submission_items i WHERE i.tenant_id = s.tenant_id AND i.submission_id = s.id AND i.points_obtained IS NULL
                     AND NOT EXISTS (SELECT 1 FROM manual_reviews r WHERE r.tenant_id = i.tenant_id AND r.submission_item_id = i.id))
    ORDER BY random() LIMIT least(p_limit, 500)) $$;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
