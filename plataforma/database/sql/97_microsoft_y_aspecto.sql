-- Entrar con Microsoft 365, y el aspecto de siempre para las instituciones que ya existen.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- El dominio o el identificador de su Microsoft 365: solo entran cuentas de ahí. Sin él, cualquiera podría decir que tiene ese correo
ALTER TABLE tenant_settings
    ADD COLUMN microsoft_login BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN microsoft_tenant VARCHAR(100) NULL CHECK (microsoft_tenant ~ '^([a-z0-9-]+\.)+[a-z]{2,}$' OR microsoft_tenant ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
    ADD CHECK (NOT microsoft_login OR microsoft_tenant IS NOT NULL);

-- Las que ya existen conservan la letra y los bordes con que venía su tipo; las nuevas estrenan los de ahora
ALTER TABLE tenant_settings ADD COLUMN classic_look BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE tenant_settings ALTER COLUMN classic_look SET DEFAULT FALSE;
