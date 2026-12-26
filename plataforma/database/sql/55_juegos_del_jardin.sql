-- Los juegos listos del jardín: qué ganó cada niño y qué le dejó su maestra.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Un juego es una parada de un mundo, para una edad. Se guarda lo mejor que hizo: aquí no hay notas.
CREATE TABLE kid_game_results (
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    user_id UUID NOT NULL,
    age_group SMALLINT NOT NULL CHECK (age_group BETWEEN 0 AND 2),   -- 0: de 3 a 5 años; 1: de 6 a 8; 2: de 9 a 11
    world VARCHAR(10) NOT NULL CHECK (world IN ('num','let','for','ani','pen')),
    stop SMALLINT NOT NULL CHECK (stop BETWEEN 1 AND 5),
    stars SMALLINT NOT NULL CHECK (stars BETWEEN 1 AND 3),
    sticker VARCHAR(20) NULL,                                        -- la figurita que ganó la primera vez
    plays INT NOT NULL DEFAULT 1,
    slips INT NOT NULL DEFAULT 0,                                    -- los intentos de más, para saber dónde acompañarlo
    first_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id, age_group, world, stop),
    UNIQUE (tenant_id, user_id, sticker),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_student('kid_game_results');

-- «Juegos de hoy»: lo que la maestra deja a su aula, hasta un día
CREATE TABLE kid_game_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    group_id UUID NOT NULL,
    world VARCHAR(10) NOT NULL CHECK (world IN ('num','let','for','ani','pen')),
    stop SMALLINT NOT NULL CHECK (stop BETWEEN 1 AND 5),
    due_on DATE NOT NULL,
    created_by UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, group_id, world, stop, due_on),
    FOREIGN KEY (tenant_id, group_id) REFERENCES groups (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CALL app.rls_tenant('kid_game_tasks');
