-- Rutas: cursos en orden que propone la institución, y la que sigue cada alumno. Seguir una no inscribe ni bloquea nada.
-- Corre como nexo_owner, dentro de una migración de Laravel.

CREATE TABLE learning_paths (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    name VARCHAR(60) NOT NULL CHECK (btrim(name) <> ''),
    audience VARCHAR(160) NULL,                  -- para quién es
    is_visible BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX learning_paths_name ON learning_paths (tenant_id, lower(name));
CALL app.rls_tenant('learning_paths');

CREATE TABLE learning_path_courses (
    tenant_id UUID NOT NULL,
    path_id UUID NOT NULL,
    course_id UUID NOT NULL,
    position SMALLINT NOT NULL CHECK (position > 0),
    PRIMARY KEY (tenant_id, path_id, course_id),
    UNIQUE (tenant_id, path_id, position),
    FOREIGN KEY (tenant_id, path_id) REFERENCES learning_paths (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON learning_path_courses (tenant_id, course_id);
CALL app.rls_tenant('learning_path_courses');

-- Una por persona. Solo ella la ve; la institución sabe cuántos siguen cada una, no quiénes
CREATE TABLE learner_path_choices (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    path_id UUID NOT NULL,
    chosen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, path_id) REFERENCES learning_paths (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON learner_path_choices (tenant_id, path_id);
CALL app.rls_self('learner_path_choices');
