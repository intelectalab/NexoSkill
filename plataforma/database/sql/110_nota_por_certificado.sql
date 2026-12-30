-- Cada certificado de un curso puede pedir su propia nota mínima.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- En porcentaje, como toda nota. NULL: la de aprobar del curso. Solo cuenta con needs_pass
ALTER TABLE certificate_settings
    ADD COLUMN pass_percent NUMERIC(5,2) NULL CHECK (pass_percent BETWEEN 0 AND 100);
