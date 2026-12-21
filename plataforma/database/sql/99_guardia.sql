-- Guardia: corre al final de cada migración y falla si una tabla quedó sin proteger.
DO $$
DECLARE bad text;
BEGIN
  -- 1. Toda tabla con tenant_id pasó por una plantilla, con RLS activo también para su dueño
  SELECT string_agg(c.relname, ', ') INTO bad FROM pg_class c
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
   WHERE c.relkind IN ('r','p') AND c.relnamespace = 'public'::regnamespace
     AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR c.relname NOT IN (SELECT name FROM app.managed_tables)
          OR NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname <> 'platform_all'));
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Tablas sin plantilla de seguridad: %', bad; END IF;

  -- 2. Toda política que alcanza a la aplicación exige la institución de la petición ANTES que cualquier otra condición.
  --    Las restrictivas solo quitan permiso: no hace falta que la repitan.
  SELECT string_agg(p.polrelid::regclass || '.' || p.polname, ', ') INTO bad FROM pg_policy p
    JOIN pg_class c ON c.oid = p.polrelid AND c.relnamespace = 'public'::regnamespace
    CROSS JOIN LATERAL (VALUES (pg_get_expr(p.polqual, p.polrelid)), (pg_get_expr(p.polwithcheck, p.polrelid))) e(x)
   WHERE p.polpermissive AND (p.polroles = '{0}' OR 'nexo_app'::regrole = ANY (p.polroles)) AND e.x IS NOT NULL
     AND c.relname <> 'tenants'
     AND e.x <> '(tenant_id = app.tenant_id())' AND e.x NOT LIKE '((tenant\_id = app.tenant\_id()) AND %';
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Políticas que no exigen la institución: %', bad; END IF;

  -- 3. Una clave foránea entre tablas de institución incluye tenant_id: sin eso se podrían enlazar datos ajenos
  SELECT string_agg(con.conrelid::regclass || '.' || con.conname, ', ') INTO bad FROM pg_constraint con
    JOIN pg_attribute sa ON sa.attrelid = con.conrelid  AND sa.attname = 'tenant_id'
    JOIN pg_attribute ta ON ta.attrelid = con.confrelid AND ta.attname = 'tenant_id'
   WHERE con.contype = 'f' AND NOT (sa.attnum = ANY (con.conkey));
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Claves foráneas sin tenant_id: %', bad; END IF;

  -- 4. Una tabla sin tenant_id que la aplicación pueda leer es global, y tiene que estar en esta lista
  SELECT string_agg(c.relname, ', ') INTO bad FROM pg_class c
   WHERE c.relkind IN ('r','p','v','m') AND c.relnamespace = 'public'::regnamespace AND has_table_privilege('nexo_app', c.oid, 'SELECT')
     AND NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped)
     AND c.relname NOT IN ('tenants','permissions','question_kinds');
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Tablas globales que la aplicación puede leer: %', bad; END IF;

  -- 5. Vistas: leen con los permisos de quien consulta, no con los del dueño
  SELECT string_agg(c.relname, ', ') INTO bad FROM pg_class c
   WHERE c.relkind = 'v' AND c.relnamespace = 'public'::regnamespace AND NOT coalesce(c.reloptions::text LIKE '%security_invoker=true%', false);
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Vistas sin security_invoker: %', bad; END IF;

  -- 6. Funciones con más permiso que quien las llama: fijan search_path y no las ejecuta cualquiera
  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO bad FROM pg_proc p
   WHERE p.pronamespace IN ('app'::regnamespace, 'public'::regnamespace) AND p.prosecdef
     AND p.prorettype <> 'trigger'::regtype
     AND (NOT coalesce(p.proconfig::text LIKE '%search_path%', false) OR has_function_privilege('public', p.oid, 'EXECUTE'));
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Funciones SECURITY DEFINER mal protegidas: %', bad; END IF;

  -- 7. Ningún rol del proyecto se salta RLS, y la aplicación no es dueña de nada
  SELECT string_agg(rolname, ', ') INTO bad FROM pg_roles WHERE rolname LIKE 'nexo\_%' AND (rolsuper OR rolbypassrls);
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Roles que ignoran RLS: %', bad; END IF;
  SELECT string_agg(relname, ', ') INTO bad FROM pg_class WHERE relowner = 'nexo_app'::regrole AND relnamespace = 'public'::regnamespace;
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'nexo_app no debe ser dueño de tablas: %', bad; END IF;
END $$;
