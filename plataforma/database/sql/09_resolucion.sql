-- Funciones que corren con más permiso que la aplicación. Devuelven lo mínimo.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- La dirección (colegio.nexoskill.com) llega antes de saber de qué institución es la petición.
CREATE FUNCTION app.resolve_institution(p_slug text)
RETURNS TABLE (tenant_id uuid, status varchar) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT t.id, t.status FROM tenants t WHERE t.slug = lower(p_slug) $$;

CREATE FUNCTION app.find_student_by_code(p_tenant uuid, p_code text)
RETURNS TABLE (user_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT p.user_id FROM learner_profiles p WHERE p.tenant_id = p_tenant AND p.student_code = p_code $$;

-- Pasan a nexo_platform: es quien puede leer entre instituciones. Solo la aplicación las ejecuta.
GRANT CREATE ON SCHEMA app TO nexo_platform;
DO $$ DECLARE f regprocedure; BEGIN
  FOREACH f IN ARRAY ARRAY['app.resolve_institution(text)','app.find_student_by_code(uuid,text)','app.choice_vote(uuid)','app.choice_results(uuid)']::regprocedure[] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO nexo_app', f);
    EXECUTE format('ALTER FUNCTION %s OWNER TO nexo_platform', f);
  END LOOP;
END $$;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
