-- Los estilos que el equipo guarda para usarlos en cualquier institución: su color, su menú y lo que cambia del aspecto.
CREATE TABLE platform_styles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(60) NOT NULL CHECK (btrim(name) <> ''),
    brand_color CHAR(7) NOT NULL CHECK (brand_color ~ '^#[0-9a-f]{6}$'),
    style VARCHAR(6) NOT NULL DEFAULT 'COVER' CHECK (style IN ('COVER','CLEAN','FORMAL')),
    look_json JSONB NULL CHECK (look_json IS NULL OR jsonb_typeof(look_json) = 'object'),
    created_by UUID NULL REFERENCES platform_admins (id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX platform_styles_name ON platform_styles (lower(name));
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_styles TO nexo_platform;
