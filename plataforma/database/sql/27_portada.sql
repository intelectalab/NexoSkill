-- La portada de NexoSkill: por ahí se entra, y la maneja el administrador general.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Una sola fila. Sin fila, se ve la portada de fábrica (Platform\Domain\Landing).
CREATE TABLE platform_landing (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    content_json JSONB NULL CHECK (jsonb_typeof(content_json) = 'object'),
    image_path VARCHAR(255) NULL,                -- en el disco de archivos
    updated_by UUID NULL REFERENCES platform_admins (id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON platform_landing TO nexo_platform;   -- nexo_app no la lee

-- Quien no quiera figurar en la portada sigue entrando con su dirección.
ALTER TABLE tenants ADD COLUMN listed BOOLEAN NOT NULL DEFAULT true;
