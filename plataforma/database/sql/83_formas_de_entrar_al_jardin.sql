-- Jardín: qué formas de entrar tienen los niños, sus dibujos secretos y el equipo de su casa que los recuerda.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Siempre queda al menos una
ALTER TABLE tenant_settings
    ADD COLUMN kid_doors VARCHAR(12)[] NOT NULL DEFAULT '{FACES,CARD,FAMILY}'
        CHECK (cardinality(kid_doors) BETWEEN 1 AND 5 AND kid_doors <@ ARRAY['FACES', 'CARD', 'FAMILY', 'REMEMBERED', 'SECRET']::VARCHAR(12)[]);

-- Dos dibujos en orden. No son una contraseña: son pocos, y solo sirven en un equipo que abrió la maestra
ALTER TABLE group_members
    ADD COLUMN secret_one VARCHAR(40) NULL,
    ADD COLUMN secret_two VARCHAR(40) NULL,
    ADD CHECK ((secret_one IS NULL) = (secret_two IS NULL) AND secret_one <> secret_two);

-- Un equipo de la casa. El enlace se abre una sola vez; borrar la fila lo olvida y cierra lo que tuviera abierto
CREATE TABLE kid_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    student_id UUID NOT NULL,
    invited_by UUID NOT NULL,
    token_hash CHAR(64) NOT NULL,
    opened_at TIMESTAMPTZ NULL,                  -- NULL: nadie abrió el enlace todavía
    last_used_at TIMESTAMPTZ NULL,
    expires_at TIMESTAMPTZ NOT NULL,             -- del enlace; después de abrirlo, del equipo
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, token_hash),
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, invited_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON kid_devices (tenant_id, student_id);
CALL app.rls_system('kid_devices');
