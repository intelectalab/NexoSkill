-- El tiempo que juega cada niño por día y el máximo que puso su familia.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Lo cuenta el servidor con los avisos de la pantalla abierta: entre dos avisos seguidos pasó ese tiempo.
CREATE TABLE kid_play_days (
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    user_id UUID NOT NULL,
    played_on DATE NOT NULL,                                         -- el día de la institución
    seconds INT NOT NULL DEFAULT 0 CHECK (seconds BETWEEN 0 AND 86400),
    last_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id, played_on),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_student('kid_play_days');

-- Sin fila: 20 minutos. Solo escribe el servidor, después de comprobar que es su familia.
CREATE TABLE kid_limits (
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    user_id UUID NOT NULL,
    minutes SMALLINT NOT NULL CHECK (minutes IN (10, 20, 30, 45)),
    set_by UUID NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, set_by) REFERENCES users (tenant_id, id)
);
CALL app.rls_result('kid_limits');
