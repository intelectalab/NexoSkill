-- Dos grupos de preguntas que un plan puede traer o no: juegos y exploración (GAMES), y salud y trabajo (HEALTH).
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE plan_limits
    DROP CONSTRAINT plan_limits_key_check,
    ADD CONSTRAINT plan_limits_key_check CHECK (key IN ('STUDENTS','TEACHERS','COURSES','QUESTIONS','STORAGE_MB','AI_CREDITS','EXAM_AT_ONCE',
        'CERTIFICATES','SALES','OWN_BRAND','OWN_DOMAIN','MOCKS','FAMILIES','SCORM','MATH','MOODLE','EXPORT','GAMES','HEALTH'));

-- Hasta hoy todos los planes los traían: siguen igual hasta que el equipo los apague en uno
INSERT INTO plan_limits (plan_id, key, value)
SELECT p.id, k.key, 1 FROM plans p CROSS JOIN (VALUES ('GAMES'), ('HEALTH')) AS k(key)
ON CONFLICT (plan_id, key) DO NOTHING;

-- Igual que antes, con una diferencia: un contrato anterior a estos dos grupos no los nombra, y los tiene.
-- Lo demás que el contrato no nombra sigue valiendo 0.
GRANT CREATE ON SCHEMA app TO nexo_platform;
CREATE OR REPLACE FUNCTION app.plan_cap(p_tenant UUID, p_key TEXT) RETURNS INTEGER LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE s tenant_subscriptions; o tenant_limit_overrides; j JSONB; today DATE := app.plan_today(p_tenant);
BEGIN
  SELECT * INTO s FROM tenant_subscriptions WHERE tenant_id = p_tenant;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO o FROM tenant_limit_overrides WHERE tenant_id = p_tenant AND key = p_key AND (until IS NULL OR until >= today);
  IF FOUND THEN RETURN o.value; END IF;
  j := CASE WHEN s.next_limits_on <= today THEN s.next_limits_json ELSE s.limits_json END;
  IF NOT j ? p_key THEN RETURN CASE WHEN p_key IN ('GAMES','HEALTH') THEN 1 ELSE 0 END; END IF;
  RETURN (j ->> p_key)::integer;
END $$;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
