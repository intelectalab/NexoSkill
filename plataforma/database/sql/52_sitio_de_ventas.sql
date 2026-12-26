-- El sitio de ventas: sus imágenes se cambian desde la administración, y sus direcciones no las puede tomar una institución.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Sin fila, esa caja muestra la imagen con que se entregó el sitio (Platform\Domain\SiteImage).
CREATE TABLE platform_images (
    box VARCHAR(20) PRIMARY KEY,
    path VARCHAR(255) NOT NULL,                  -- en el disco de archivos
    alt VARCHAR(200) NOT NULL DEFAULT '',        -- vacío: es de adorno
    x SMALLINT NOT NULL DEFAULT 50 CHECK (x BETWEEN 0 AND 100),   -- qué parte se ve cuando no entra entera
    y SMALLINT NOT NULL DEFAULT 50 CHECK (y BETWEEN 0 AND 100),
    updated_by UUID NULL REFERENCES platform_admins (id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_images TO nexo_platform;   -- nexo_app no la lee

ALTER TABLE tenants ADD CONSTRAINT tenants_slug_not_a_page CHECK (slug NOT IN (
    'soluciones', 'como-funciona', 'plataforma', 'videos', 'actividades', 'precios', 'nosotros', 'marca', 'contacto', 'ingresar',
    'recuperar-acceso', 'solicitar-demo', 'terminos', 'privacidad', 'comprobar-certificado', 'prueba', 'docentes'));
