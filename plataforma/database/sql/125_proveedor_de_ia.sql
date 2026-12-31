-- De qué proveedor es la llave de IA de cada institución: la llave sola no lo dice. Las que ya estaban son de Anthropic.
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE ai_own_keys
    ADD COLUMN provider VARCHAR(20) NOT NULL DEFAULT 'anthropic' CHECK (provider IN ('anthropic','openai','deepseek'));
