-- La marca completa de cada institución y la bienvenida de su inicio.
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE tenant_settings
    -- Lo que cambió del aspecto de su tipo. NULL = nada. {"frame":"#…","accent":"#…","font":"…","corners":"…","edition":"…"}
    ADD COLUMN look_json JSONB NULL CHECK (look_json IS NULL OR jsonb_typeof(look_json) = 'object'),
    ADD COLUMN home_text VARCHAR(200) NULL,      -- lo que lee el alumno arriba de su inicio
    ADD COLUMN home_photo_id UUID NULL,
    ADD FOREIGN KEY (tenant_id, home_photo_id) REFERENCES files (tenant_id, id);
