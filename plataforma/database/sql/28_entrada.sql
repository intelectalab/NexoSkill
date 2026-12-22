-- La entrada de cada institución: el mensaje y la foto que ve quien va a ingresar.
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE tenant_settings
    ADD COLUMN login_title VARCHAR(90) NULL,     -- NULL = el mensaje de su nivel
    ADD COLUMN login_text VARCHAR(300) NULL,
    ADD COLUMN login_photo_id UUID NULL,
    ADD FOREIGN KEY (tenant_id, login_photo_id) REFERENCES files (tenant_id, id);
