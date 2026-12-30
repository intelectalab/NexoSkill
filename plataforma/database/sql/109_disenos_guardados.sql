-- Lo que una institución guarda para volver a usarlo: su página, una sección o su estilo. Y los estilos del equipo para todas.
-- Corre como nexo_owner, dentro de una migración de Laravel.

CREATE TABLE web_designs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    kind VARCHAR(7) NOT NULL CHECK (kind IN ('PAGE','SECTION','STYLE')),
    name VARCHAR(60) NOT NULL CHECK (btrim(name) <> ''),
    body_json JSONB NOT NULL CHECK (jsonb_typeof(body_json) = 'object'),
    author VARCHAR(160) NULL,                         -- su nombre de entonces
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id)
);
-- Guardar otra vez con el mismo nombre reemplaza al anterior
CREATE UNIQUE INDEX web_designs_name ON web_designs (tenant_id, kind, lower(name));
CALL app._base('web_designs');
CREATE POLICY w_all ON web_designs USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'))
    WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'));

-- El equipo decide cuáles de sus estilos ven todas las instituciones
ALTER TABLE platform_styles ADD COLUMN shared BOOLEAN NOT NULL DEFAULT FALSE;
CREATE FUNCTION app.shared_styles() RETURNS TABLE (id UUID, name VARCHAR, brand_color CHAR(7), style VARCHAR, look_json JSONB)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT id, name, brand_color, style, look_json FROM platform_styles WHERE shared ORDER BY lower(name) LIMIT 60 $$;
REVOKE ALL ON FUNCTION app.shared_styles() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.shared_styles() TO nexo_app;
