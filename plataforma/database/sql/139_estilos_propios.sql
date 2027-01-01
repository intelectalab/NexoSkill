-- Más estilos para las preguntas, y los que arma cada institución con sus colores.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Un estilo es un conjunto de valores: el servidor revisa que cada color se lea antes de guardarlo
CREATE TABLE question_styles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    name VARCHAR(40) NOT NULL CHECK (btrim(name) <> ''),
    base VARCHAR(8) NOT NULL CHECK (base IN ('PLAIN','VIVID','INTENSE','NEON','PASTEL','GRADIENT','CONTRAST')),  -- de cuál partió
    paint_json JSONB NOT NULL,
    created_by UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    removed_at TIMESTAMPTZ NULL,                      -- quitado: lo que lo usaba se ve con su base
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id) ON DELETE SET NULL (created_by)
);
CREATE UNIQUE INDEX question_styles_name ON question_styles (tenant_id, lower(name)) WHERE removed_at IS NULL;
CREATE INDEX ON question_styles (tenant_id, created_by);
-- El alumno lee sus colores: con ellos se dibuja lo que responde
CALL app.rls_tenant('question_styles');

-- Uno de los siete o el id de uno propio. Lo que ya existe no cambia
ALTER TABLE assessments DROP CONSTRAINT assessments_style_check;
ALTER TABLE assessments ALTER COLUMN style TYPE VARCHAR(36);
ALTER TABLE assessments ADD CONSTRAINT assessments_style_check
  CHECK (style IN ('PLAIN','VIVID','INTENSE','NEON','PASTEL','GRADIENT','CONTRAST') OR style ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$');

-- La partida en vivo se veía siempre en «Vivo intenso»
ALTER TABLE live_games ADD COLUMN style VARCHAR(36) NOT NULL DEFAULT 'INTENSE'
  CHECK (style IN ('PLAIN','VIVID','INTENSE','NEON','PASTEL','GRADIENT','CONTRAST') OR style ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$');
