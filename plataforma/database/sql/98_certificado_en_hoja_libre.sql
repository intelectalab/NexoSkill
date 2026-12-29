-- El diseño de un certificado, puesto cosa por cosa sobre la hoja: la misma forma que una lámina, más los datos que
-- cambian con cada persona. NULL: el diseño de siempre. El papel guarda el suyo: cambiar la plantilla no toca los ya dados.
-- Corre como nexo_owner, dentro de una migración de Laravel.
ALTER TABLE certificate_templates ADD COLUMN layout_json JSONB NULL CHECK (layout_json IS NULL OR jsonb_typeof(layout_json) = 'object');
ALTER TABLE certificates ADD COLUMN layout_json JSONB NULL CHECK (layout_json IS NULL OR jsonb_typeof(layout_json) = 'object');
