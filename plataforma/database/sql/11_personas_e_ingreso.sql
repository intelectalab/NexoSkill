-- Personas e ingreso: roles de fábrica, autorización de menores y bandeja de salida.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- ROLES: tres por institución, y uno por persona -----
CREATE UNIQUE INDEX one_role_per_person ON user_roles (tenant_id, user_id);

CREATE FUNCTION app.create_default_roles() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO roles (tenant_id, name, base_role, is_system)
  VALUES (NEW.id, 'Alumno', 'STUDENT', true), (NEW.id, 'Docente', 'TEACHER', true), (NEW.id, 'Administrador', 'COORDINATOR', true);
  RETURN NEW;
END $$;
CREATE TRIGGER tenants_default_roles AFTER INSERT ON tenants FOR EACH ROW EXECUTE FUNCTION app.create_default_roles();

-- Las instituciones que ya existían
SELECT set_config('app.bypass_rls', 'on', true);
INSERT INTO roles (tenant_id, name, base_role, is_system)
SELECT t.id, r.name, r.base_role, true FROM tenants t
 CROSS JOIN (VALUES ('Alumno','STUDENT'), ('Docente','TEACHER'), ('Administrador','COORDINATOR')) r(name, base_role)
ON CONFLICT DO NOTHING;
SELECT set_config('app.bypass_rls', '', true);

-- ----- AUTORIZACIÓN DE MENORES: la firma el apoderado en papel y la registra el administrador -----
ALTER TABLE consents
    ADD COLUMN guardian_name VARCHAR(120) NULL,
    ADD COLUMN guardian_relationship VARCHAR(20) NULL CHECK (guardian_relationship IN ('MADRE','PADRE','TUTOR')),
    ADD COLUMN guardian_document VARCHAR(20) NULL,
    ADD CONSTRAINT minor_needs_guardian CHECK (purpose <> 'MINOR_PROCESSING' OR num_nulls(guardian_name, guardian_relationship, guardian_document) = 0);
COMMENT ON COLUMN consents.granted_by_user_id IS 'Quién lo registró. En MINOR_PROCESSING, el administrador; el apoderado va en guardian_*';
CREATE UNIQUE INDEX one_current_minor_consent ON consents (tenant_id, subject_user_id) WHERE purpose = 'MINOR_PROCESSING' AND revoked_at IS NULL;

-- Un alumno no se autoriza a sí mismo
CREATE POLICY minor_by_admin ON consents AS RESTRICTIVE FOR INSERT TO nexo_app
  WITH CHECK (purpose <> 'MINOR_PROCESSING' OR app.role() IN ('COORDINATOR','SYSTEM'));

-- Una autorización retirada no revive: se registra otra
CREATE FUNCTION app.consent_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'La autorización ya fue retirada' USING ERRCODE = 'restrict_violation'; END IF;
  IF OLD.purpose = 'MINOR_PROCESSING' AND app.role() NOT IN ('COORDINATOR','SYSTEM') THEN
    RAISE EXCEPTION 'La retira la institución' USING ERRCODE = 'insufficient_privilege'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard BEFORE UPDATE ON consents FOR EACH ROW EXECUTE FUNCTION app.consent_guard();

-- La edad decide si hace falta autorización, y el código es con lo que se ingresa: no los cambia ni el alumno ni el docente
CREATE FUNCTION app.learner_profile_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.birth_date, NEW.student_code) IS DISTINCT FROM (OLD.birth_date, OLD.student_code) AND app.role() NOT IN ('COORDINATOR','SYSTEM') THEN
    RAISE EXCEPTION 'Lo cambia el administrador' USING ERRCODE = 'insufficient_privilege'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard BEFORE UPDATE ON learner_profiles FOR EACH ROW EXECUTE FUNCTION app.learner_profile_guard();
ALTER TABLE learner_profiles ADD CHECK (student_code ~ '^[A-Z0-9][A-Z0-9._-]{2,39}$');   -- sin arroba: así no se confunde con un correo

-- ¿Le falta la autorización de su apoderado? Un alumno sin fecha de nacimiento cuenta como menor.
-- Llámala como COORDINATOR o SYSTEM: los demás no ven los roles.
CREATE FUNCTION app.needs_authorization(u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM user_roles x JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id
                  WHERE x.tenant_id = app.tenant_id() AND x.user_id = u AND r.base_role = 'STUDENT')
     AND NOT EXISTS (SELECT 1 FROM learner_profiles p WHERE p.tenant_id = app.tenant_id() AND p.user_id = u
                      AND p.birth_date <= (now() AT TIME ZONE 'America/Lima')::date - interval '14 years')
     AND NOT EXISTS (SELECT 1 FROM consents c WHERE c.tenant_id = app.tenant_id() AND c.subject_user_id = u
                      AND c.purpose = 'MINOR_PROCESSING' AND c.revoked_at IS NULL) $$;

-- ----- BANDEJA DE SALIDA: qué falta enviar, de cualquier institución. Solo dice cuáles; el contenido se lee dentro de cada una -----
CREATE FUNCTION app.outbox_due(p_limit integer)
RETURNS TABLE (tenant_id uuid, id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT o.tenant_id, o.id FROM outbox_events o
   WHERE o.dispatched_at IS NULL AND o.available_at <= now() AND o.attempts < 8 ORDER BY o.available_at LIMIT least(p_limit, 200) $$;

GRANT CREATE ON SCHEMA app TO nexo_platform;
REVOKE ALL ON FUNCTION app.outbox_due(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.outbox_due(integer) TO nexo_app;
ALTER FUNCTION app.outbox_due(integer) OWNER TO nexo_platform;
ALTER FUNCTION app.create_default_roles() OWNER TO nexo_platform;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
