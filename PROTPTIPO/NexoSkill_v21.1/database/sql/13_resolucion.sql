-- ============================================================================
-- 13 · FUNCIONES DE RESOLUCIÓN (antes de que exista contexto de tenant)
-- Código escolar, dominio propio, LTI, complemento de Moodle e iCal necesitan buscar sin saber
-- aún la institución. Son SECURITY DEFINER, de nexo_platform, y devuelven lo mínimo.
-- ============================================================================
SET ROLE nexo_owner;

CREATE FUNCTION app.resolve_domain(p_domain text)
RETURNS TABLE (tenant_id uuid, status varchar) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT t.id, t.status FROM tenant_domains d JOIN tenants t ON t.id = d.tenant_id
   WHERE d.domain::text = lower(p_domain) AND d.verified_at IS NOT NULL $$;

CREATE FUNCTION app.find_student_by_code(p_tenant uuid, p_code text)
RETURNS TABLE (user_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT p.user_id FROM learner_profiles p WHERE p.tenant_id = p_tenant AND p.student_code = p_code $$;

CREATE FUNCTION app.resolve_qtype_site(p_key_id text)
RETURNS TABLE (tenant_id uuid, site_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT s.tenant_id, s.id FROM qtype_sites s JOIN tenants t ON t.id = s.tenant_id
   WHERE s.key_id = p_key_id AND s.status = 'ACTIVE' AND t.status = 'ACTIVE' $$;

CREATE FUNCTION app.resolve_lti(p_issuer text, p_client_id text)
RETURNS TABLE (tenant_id uuid, platform_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT p.tenant_id, p.id FROM lti_platforms p JOIN tenants t ON t.id = p.tenant_id
   WHERE p.issuer = p_issuer AND p.client_id = p_client_id AND p.status = 'ACTIVE' AND t.status = 'ACTIVE' $$;

CREATE FUNCTION app.resolve_lti_registration(p_token_hash text)
RETURNS TABLE (tenant_id uuid, registration_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT r.tenant_id, r.id FROM lti_registrations r WHERE r.token_hash = p_token_hash AND r.used_at IS NULL AND r.expires_at > now() $$;

CREATE FUNCTION app.resolve_calendar(p_token_hash text)
RETURNS TABLE (tenant_id uuid, user_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT c.tenant_id, c.user_id FROM calendar_feeds c WHERE c.token_hash = p_token_hash AND c.revoked_at IS NULL $$;

DO $$ DECLARE f regprocedure; BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname='app' AND p.prosecdef AND p.proname <> 'create_learner_profile' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO nexo_app', f);
    EXECUTE format('ALTER FUNCTION %s OWNER TO nexo_platform', f);
  END LOOP;
END $$;

RESET ROLE;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
