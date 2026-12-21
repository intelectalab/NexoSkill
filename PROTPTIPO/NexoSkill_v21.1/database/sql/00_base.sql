-- ============================================================================
-- 00 · CONTEXTO DE SEGURIDAD Y FUNCIONES DE RLS
-- Se ejecuta DESPUÉS de las migraciones reutilizadas de Capacita360 (ver docs/11).
-- Ejecutar conectado como superusuario o administrador del servidor UNA vez.
--
-- Roles:
--   nexo_owner     dueño de las tablas. Solo lo usan las migraciones.
--   nexo_app       con el que se conecta Laravel. NUNCA superusuario ni BYPASSRLS.
--   nexo_platform  superadmin, webhooks y jobs de plataforma. Acceso entre tenants, auditado.
--
-- Contexto por transacción (lo fija TenantContext con set_config(..., true)):
--   app.tenant_id (la misma de Capacita360) · app.user_id · app.user_role
--   Roles válidos: STUDENT, TEACHER, COORDINATOR, PARENT, SYSTEM
--   SYSTEM solo lo fija código del servidor (calificador, jobs); nunca una petición.
-- ============================================================================
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nexo_owner')    THEN CREATE ROLE nexo_owner    LOGIN NOSUPERUSER NOBYPASSRLS; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nexo_app')      THEN CREATE ROLE nexo_app      LOGIN NOSUPERUSER NOBYPASSRLS; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nexo_platform') THEN CREATE ROLE nexo_platform LOGIN NOSUPERUSER NOBYPASSRLS; END IF;
END $$;
-- Contraseñas: se asignan fuera del repositorio con ALTER ROLE ... PASSWORD.

CREATE EXTENSION IF NOT EXISTS citext;

GRANT nexo_owner TO CURRENT_USER;
GRANT nexo_platform TO nexo_owner;              -- permite asignarle la propiedad de funciones de resolución
GRANT USAGE, CREATE ON SCHEMA public TO nexo_owner;
GRANT USAGE ON SCHEMA public TO nexo_app, nexo_platform;
CREATE SCHEMA IF NOT EXISTS app AUTHORIZATION nexo_owner;
GRANT USAGE ON SCHEMA app TO nexo_app, nexo_platform;
GRANT CREATE ON SCHEMA app TO nexo_platform;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO nexo_app;   -- tablas reutilizadas; las nuevas otorgan lo suyo
GRANT SELECT ON ALL TABLES IN SCHEMA public TO nexo_platform;

SET ROLE nexo_owner;

-- Registro de tablas que crea este proyecto: la guardia les exige reglas más estrictas.
CREATE TABLE app.managed_tables (name TEXT PRIMARY KEY);

-- NULLIF es obligatorio: tras un SET LOCAL la variable queda en '' (no NULL)
-- y ''::uuid lanza error en la siguiente petición que reutiliza la conexión.
CREATE FUNCTION app.tenant_id() RETURNS uuid LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid $$;
CREATE FUNCTION app.user_id() RETURNS uuid LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;
CREATE FUNCTION app.role() RETURNS text LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT COALESCE(NULLIF(current_setting('app.user_role', true), ''), 'NONE') $$;
CREATE FUNCTION app.is_system() RETURNS boolean LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT app.role() = 'SYSTEM' $$;
CREATE FUNCTION app.is_staff() RETURNS boolean LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT app.role() IN ('TEACHER','COORDINATOR','SYSTEM') $$;

-- ---------------------------------------------------------------------------
-- Plantillas de política. TODA tabla con tenant_id llama a UNA de ellas en la
-- misma migración que la crea. 99_guard.sql falla si alguna quedó sin RLS.
-- ---------------------------------------------------------------------------
CREATE PROCEDURE app._base(t regclass) LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO app.managed_tables VALUES (t::text) ON CONFLICT DO NOTHING;
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', t);
  EXECUTE format('CREATE POLICY platform_all ON %s TO nexo_platform USING (true) WITH CHECK (true)', t);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %s TO nexo_app, nexo_platform', t);
END $$;

-- A) TENANT: lo lee cualquier miembro del tenant; lo escribe el personal o SYSTEM.
CREATE PROCEDURE app.rls_tenant(t regclass) LANGUAGE plpgsql AS $$
BEGIN
  CALL app._base(t);
  EXECUTE format('CREATE POLICY t_sel ON %s FOR SELECT USING (tenant_id = app.tenant_id())', t);
  EXECUTE format('CREATE POLICY t_ins ON %s FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff())', t);
  EXECUTE format('CREATE POLICY t_upd ON %s FOR UPDATE USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff())', t);
  EXECUTE format('CREATE POLICY t_del ON %s FOR DELETE USING (tenant_id = app.tenant_id() AND app.is_staff())', t);
END $$;

-- B) STAFF: solo personal docente o SYSTEM. Para claves de respuesta, importaciones, psicometría.
CREATE PROCEDURE app.rls_staff(t regclass) LANGUAGE plpgsql AS $$
BEGIN
  CALL app._base(t);
  EXECUTE format('CREATE POLICY t_staff ON %s USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff())', t);
END $$;

-- C) SYSTEM: solo código del servidor. Para credenciales LTI, outbox, entregas a terceros.
CREATE PROCEDURE app.rls_system(t regclass) LANGUAGE plpgsql AS $$
BEGIN
  CALL app._base(t);
  EXECUTE format('CREATE POLICY t_sys ON %s USING (tenant_id = app.tenant_id() AND app.is_system()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_system())', t);
END $$;

-- D) SELF: solo el propio usuario o SYSTEM. Para chats con IA, apuntes propios, pedidos.
CREATE PROCEDURE app.rls_self(t regclass, col text DEFAULT 'user_id') LANGUAGE plpgsql AS $$
BEGIN
  CALL app._base(t);
  EXECUTE format('CREATE POLICY t_self ON %1$s USING (tenant_id = app.tenant_id() AND (%2$I = app.user_id() OR app.is_system())) WITH CHECK (tenant_id = app.tenant_id() AND (%2$I = app.user_id() OR app.is_system()))', t, col);
END $$;
-- E) app.rls_student(): se crea en 02_identidad.sql porque necesita guardian_links.

RESET ROLE;
