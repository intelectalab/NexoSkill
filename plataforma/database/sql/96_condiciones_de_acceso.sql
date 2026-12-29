-- Condiciones para abrir una actividad o un módulo, combinadas con «todas» o con «cualquiera».
-- Corre como nexo_owner, dentro de una migración de Laravel.
-- {"join":"ALL"|"ANY","list":[{"kind":"DONE","item":uuid} | {"kind":"GRADE","item":uuid,"min":70,"max":null} | {"kind":"FROM","at":fecha} | {"kind":"GROUP","group":uuid}]}
ALTER TABLE course_item_rules ADD COLUMN conditions_json JSONB NULL CHECK (conditions_json IS NULL OR jsonb_typeof(conditions_json) = 'object');
ALTER TABLE course_sections ADD COLUMN conditions_json JSONB NULL CHECK (conditions_json IS NULL OR jsonb_typeof(conditions_json) = 'object');
