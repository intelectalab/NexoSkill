-- Cuánto puede pesar cada archivo, qué sitios se pueden incrustar en un texto y las imágenes de los correos.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- CUÁNTO PESA CADA ARCHIVO -----
-- En MB y por tipo: {"video": 20}. Lo que falta sigue como viene de fábrica, y el servidor nunca acepta más que su propio tope
ALTER TABLE tenant_settings ADD COLUMN file_limits_json JSONB NULL CHECK (jsonb_typeof(file_limits_json) = 'object');

-- ----- SITIOS QUE SE PUEDEN INCRUSTAR -----
-- Los elige el equipo de NexoSkill entre los que la página deja mostrar. La institución solo los usa
ALTER TABLE tenant_settings ADD COLUMN embed_sites TEXT[] NOT NULL DEFAULT '{GENIALLY,MAPS,DRIVE,PADLET,H5P,WOOCLAP}'
    CHECK (embed_sites <@ '{GENIALLY,MAPS,DRIVE,PADLET,H5P,WOOCLAP}'::text[]);
