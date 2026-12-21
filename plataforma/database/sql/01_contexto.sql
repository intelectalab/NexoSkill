-- Contexto de seguridad: institución, persona y rol de cada petición, y plantillas de políticas
-- Corre como nexo_owner, dentro de una migración de Laravel.

CREATE SCHEMA IF NOT EXISTS app;
GRANT USAGE ON SCHEMA app TO nexo_app, nexo_platform;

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

-- Plantillas de política. TODA tabla con tenant_id llama a UNA de ellas en la
-- misma migración que la crea. 99_guard.sql falla si alguna quedó sin RLS.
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

-- B) STAFF: solo personal docente o SYSTEM. Para claves de respuesta.
CREATE PROCEDURE app.rls_staff(t regclass) LANGUAGE plpgsql AS $$
BEGIN
  CALL app._base(t);
  EXECUTE format('CREATE POLICY t_staff ON %s USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff())', t);
END $$;

-- C) SYSTEM: solo código del servidor. Para contraseñas, códigos y la bandeja de salida.
CREATE PROCEDURE app.rls_system(t regclass) LANGUAGE plpgsql AS $$
BEGIN
  CALL app._base(t);
  EXECUTE format('CREATE POLICY t_sys ON %s USING (tenant_id = app.tenant_id() AND app.is_system()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_system())', t);
END $$;

-- D) SELF: solo el propio usuario o SYSTEM. Para sus preferencias.
CREATE PROCEDURE app.rls_self(t regclass, col text DEFAULT 'user_id') LANGUAGE plpgsql AS $$
BEGIN
  CALL app._base(t);
  EXECUTE format('CREATE POLICY t_self ON %1$s USING (tenant_id = app.tenant_id() AND (%2$I = app.user_id() OR app.is_system())) WITH CHECK (tenant_id = app.tenant_id() AND (%2$I = app.user_id() OR app.is_system()))', t, col);
END $$;
