-- La actividad económica del empleador, que pide el registro de capacitación (R.M. 050-2013-TR).
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE tenant_settings
    ADD COLUMN economic_activity VARCHAR(150) NULL;   -- NULL = todavía no la escribieron: sale en blanco
