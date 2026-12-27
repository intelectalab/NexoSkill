-- Un curso gratuito: cualquiera de la institución se inscribe por su cuenta.
-- Corre como nexo_owner, dentro de una migración de Laravel. Mientras el curso esté a la venta, esto no abre nada.

ALTER TABLE courses ADD COLUMN self_enroll BOOLEAN NOT NULL DEFAULT FALSE;
