-- Kinder: ingreso tocando un dibujo, y dibujo y color de cada mundo
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Cada curso es un mundo. NULL: los elige la pantalla, siempre los mismos para ese curso
ALTER TABLE courses
    ADD COLUMN drawing VARCHAR(40) NULL CHECK (drawing ~ '^[a-z][a-z-]*$'),
    ADD COLUMN world SMALLINT NULL CHECK (world BETWEEN 1 AND 5);

-- Con qué dibujo entra cada niño. En una sección no se repite: es lo que lo distingue
ALTER TABLE group_members
    ADD COLUMN drawing VARCHAR(40) NULL CHECK (drawing ~ '^[a-z][a-z-]*$'),
    ADD UNIQUE (tenant_id, group_id, drawing);

-- El ingreso con dibujos de una sección, mientras está abierto. Cerrarlo borra la fila,
-- y con ella dejan de servir los equipos autorizados y las sesiones de los niños.
CREATE TABLE classroom_doors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    group_id UUID NOT NULL,
    opened_by UUID NOT NULL,
    token_hash CHAR(64) NOT NULL,                -- el código autoriza equipos durante unos minutos
    token_expires_at TIMESTAMPTZ NOT NULL,
    closes_at TIMESTAMPTZ NOT NULL,              -- el fin del día en la institución
    devices INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, group_id), UNIQUE (tenant_id, token_hash),
    FOREIGN KEY (tenant_id, group_id) REFERENCES groups (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, opened_by) REFERENCES users (tenant_id, id)
);
CALL app.rls_system('classroom_doors');
