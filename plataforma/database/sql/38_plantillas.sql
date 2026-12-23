-- La plantilla de cada institución: con qué palabras llama a las personas, qué opciones usa y qué ve el alumno al entrar.
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE tenant_settings
    ADD COLUMN template_json JSONB NULL          -- NULL = la de su tipo. {"words":{…},"off":[…],"home":[…]}: solo lo que cambió
        CHECK (template_json IS NULL OR jsonb_typeof(template_json) = 'object');

-- A las que ya existen no se les esconde nada.
ALTER TABLE tenant_settings NO FORCE ROW LEVEL SECURITY;
UPDATE tenant_settings SET template_json = '{"off":[]}';
ALTER TABLE tenant_settings FORCE ROW LEVEL SECURITY;

-- Al cambiar de tipo se empieza con la plantilla del nuevo, lo cambie su administrador o el equipo de NexoSkill.
CREATE FUNCTION app.reset_template() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.template_json := NULL;
    RETURN NEW;
END $$;
CREATE TRIGGER reset_template BEFORE UPDATE OF level ON tenant_settings
    FOR EACH ROW WHEN (OLD.level IS DISTINCT FROM NEW.level) EXECUTE FUNCTION app.reset_template();
