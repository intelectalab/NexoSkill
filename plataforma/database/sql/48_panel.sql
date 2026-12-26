-- ===== EL PANEL: a qué horas entran los alumnos y cómo ordena cada quien el suyo =====

-- A qué hora de qué día se vio a un alumno. No dice qué miró. Se borra a los 6 meses.
CREATE TABLE visit_hours (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    visited_on DATE NOT NULL,                    -- en la zona horaria de la institución
    hour SMALLINT NOT NULL CHECK (hour BETWEEN 0 AND 23),
    PRIMARY KEY (tenant_id, user_id, visited_on, hour),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id) ON DELETE CASCADE
);
CREATE INDEX ON visit_hours (visited_on);
CALL app.rls_result('visit_hours');

-- Qué partes ve y en qué orden. Sin fila, el orden de siempre.
CREATE TABLE panel_layouts (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    blocks_json JSONB NOT NULL CHECK (jsonb_typeof(blocks_json) = 'array'),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_self('panel_layouts');
