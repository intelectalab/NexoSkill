-- ============================================================================
-- 99 · GUARDIA: se ejecuta al final de las migraciones y en CI. Falla si hay huecos.
-- ============================================================================
DO $$
DECLARE bad text;
BEGIN
  SELECT string_agg(c.relname, ', ') INTO bad FROM pg_class c
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
   WHERE c.relkind IN ('r','p') AND c.relnamespace = 'public'::regnamespace
     AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity
          OR NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname <> 'platform_all'))
     ;
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Tablas con tenant_id sin RLS completo: %', bad; END IF;

  SELECT string_agg(rolname, ', ') INTO bad FROM pg_roles WHERE rolname LIKE 'nexo\_%' AND (rolsuper OR rolbypassrls);
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Roles que ignoran RLS: %', bad; END IF;

  SELECT string_agg(c.relname, ', ') INTO bad FROM pg_class c
   WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace AND pg_get_userbyid(c.relowner) = 'nexo_app';
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'nexo_app no debe ser dueño de tablas: %', bad; END IF;

  -- En las tablas de este proyecto, toda FK entre dos tablas con tenant_id debe incluir tenant_id (impide cruces entre instituciones)
  SELECT string_agg(con.conrelid::regclass || '.' || con.conname, ', ') INTO bad FROM pg_constraint con
    JOIN pg_attribute sa ON sa.attrelid = con.conrelid  AND sa.attname = 'tenant_id'
    JOIN pg_attribute ta ON ta.attrelid = con.confrelid AND ta.attname = 'tenant_id'
   WHERE con.contype = 'f' AND NOT (sa.attnum = ANY (con.conkey))
     AND con.conrelid::regclass::text IN (SELECT name FROM app.managed_tables);
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'FK sin tenant_id: %', bad; END IF;

  -- Una tabla nueva con tenant_id que no usó las plantillas app.rls_* y no es de Capacita360
  SELECT string_agg(c.relname, ', ') INTO bad FROM pg_class c
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
   WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
     AND c.relname NOT IN (SELECT name FROM app.managed_tables)
     AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname = 'tenant_isolation');
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Tablas sin plantilla de seguridad: %', bad; END IF;
END $$;
