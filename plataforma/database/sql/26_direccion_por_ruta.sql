-- Una institución también abre en <dominio>/colegio: «assets» queda reservado, ahí están los archivos de la interfaz
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE tenants ADD CONSTRAINT tenants_slug_not_a_folder CHECK (slug <> 'assets');
