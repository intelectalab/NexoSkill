-- ============================================================================
-- 03 · PERFIL DE APRENDIZAJE, APODERADOS Y CONSENTIMIENTOS
-- `users`, `roles`, `permissions` y `audit_events` están en 01_base.sql.
-- ============================================================================
SET ROLE nexo_owner;

-- 1 a 1 con `users`. Se crea solo, con un disparador.
CREATE TABLE learner_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    user_id UUID NOT NULL,
    birth_date DATE NULL,                        -- define qué consentimiento se exige
    student_code VARCHAR(40) NULL,               -- login escolar: institución + código
    student_persona VARCHAR(12) NULL CHECK (student_persona IN ('COLEGIO','PRE','UNIVERSIDAD','MEDICINA','LIBRE')),
    display_name VARCHAR(60) NOT NULL,           -- alias público en rankings y duelos
    avatar_key VARCHAR(60) NULL,
    daily_goal SMALLINT NOT NULL DEFAULT 20 CHECK (daily_goal BETWEEN 5 AND 200),
    -- Cachés recalculables desde reward_ledger y daily_activity:
    xp_total INTEGER NOT NULL DEFAULT 0,
    gems_balance INTEGER NOT NULL DEFAULT 0 CHECK (gems_balance >= 0),
    streak_days INTEGER NOT NULL DEFAULT 0,
    streak_freezes SMALLINT NOT NULL DEFAULT 0 CHECK (streak_freezes BETWEEN 0 AND 2),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, user_id),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, student_code),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);

CREATE FUNCTION app.create_learner_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO learner_profiles (tenant_id, user_id, display_name)
  VALUES (NEW.tenant_id, NEW.id, left(split_part(NEW.first_name, ' ', 1), 60)) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER users_learner_profile AFTER INSERT ON users FOR EACH ROW EXECUTE FUNCTION app.create_learner_profile();

CREATE TABLE guardian_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    guardian_user_id UUID NOT NULL,
    student_user_id UUID NOT NULL,
    relationship VARCHAR(20) NOT NULL,           -- 'MADRE','PADRE','TUTOR'
    verified_at TIMESTAMPTZ NULL,                -- sin verificar no da acceso
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, guardian_user_id, student_user_id),
    CHECK (guardian_user_id <> student_user_id),
    FOREIGN KEY (tenant_id, guardian_user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, student_user_id)  REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON guardian_links (tenant_id, student_user_id);
CALL app._base('guardian_links');
CREATE POLICY g_sel ON guardian_links FOR SELECT USING (
    tenant_id = app.tenant_id() AND (app.is_staff() OR app.user_id() IN (guardian_user_id, student_user_id)));
CREATE POLICY g_ins ON guardian_links FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));
CREATE POLICY g_upd ON guardian_links FOR UPDATE USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));
CREATE POLICY g_del ON guardian_links FOR DELETE USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));

-- ¿El usuario actual puede VER los datos académicos de "target"?
-- El recorte docente→sus secciones se aplica además en las Policies de Laravel.
CREATE FUNCTION app.can_see_user(target uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT app.is_staff() OR target = app.user_id()
      OR (app.role() = 'PARENT' AND EXISTS (
            SELECT 1 FROM public.guardian_links g
             WHERE g.tenant_id = app.tenant_id() AND g.guardian_user_id = app.user_id()
               AND g.student_user_id = target AND g.verified_at IS NOT NULL)) $$;

-- El alumno ve su perfil y cambia su alias, avatar y meta; los saldos los escribe el servidor.
CALL app._base('learner_profiles');
CREATE POLICY lp_sel ON learner_profiles FOR SELECT USING (tenant_id = app.tenant_id() AND app.can_see_user(user_id));
CREATE POLICY lp_ins ON learner_profiles FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());
CREATE POLICY lp_upd ON learner_profiles FOR UPDATE USING (tenant_id = app.tenant_id() AND (user_id = app.user_id() OR app.is_staff()));
CREATE POLICY lp_own ON learner_profiles TO nexo_owner USING (true) WITH CHECK (true);      -- el disparador corre como dueño
REVOKE INSERT, UPDATE, DELETE ON learner_profiles FROM nexo_app;
GRANT UPDATE (display_name, avatar_key, daily_goal, birth_date, student_code, student_persona) ON learner_profiles TO nexo_app;

-- E) STUDENT: lo ve el alumno, su personal y su apoderado verificado; lo escribe el alumno o el personal.
CREATE PROCEDURE app.rls_student(t regclass, col text DEFAULT 'user_id') LANGUAGE plpgsql AS $$
DECLARE w text;
BEGIN
  CALL app._base(t);
  w := format('tenant_id = app.tenant_id() AND (%I = app.user_id() OR app.is_staff())', col);
  EXECUTE format('CREATE POLICY t_sel ON %s FOR SELECT USING (tenant_id = app.tenant_id() AND app.can_see_user(%I))', t, col);
  EXECUTE format('CREATE POLICY t_ins ON %s FOR INSERT WITH CHECK (%s)', t, w);
  EXECUTE format('CREATE POLICY t_upd ON %s FOR UPDATE USING (%s) WITH CHECK (%s)', t, w, w);
  EXECUTE format('CREATE POLICY t_del ON %s FOR DELETE USING (%s)', t, w);
END $$;

-- F) RESULT: como STUDENT para leer, pero solo SYSTEM escribe. Para notas, saldos, dominio.
CREATE PROCEDURE app.rls_result(t regclass, col text DEFAULT 'user_id') LANGUAGE plpgsql AS $$
BEGIN
  CALL app._base(t);
  EXECUTE format('CREATE POLICY t_sel ON %s FOR SELECT USING (tenant_id = app.tenant_id() AND app.can_see_user(%I))', t, col);
  EXECUTE format('CREATE POLICY t_sys ON %s USING (tenant_id = app.tenant_id() AND app.is_system()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_system())', t);
END $$;

-- Registro probatorio de consentimientos (no se edita; se revoca con otra marca de tiempo)
CREATE TABLE consents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    subject_user_id UUID NOT NULL,     -- titular de los datos
    granted_by_user_id UUID NOT NULL,  -- titular o apoderado
    purpose VARCHAR(30) NOT NULL CHECK (purpose IN ('TERMS','PRIVACY','MINOR_PROCESSING','AI_PROCESSING','PHOTO_UPLOAD','WHATSAPP','MARKETING','CROSS_BORDER')),
    document_version VARCHAR(20) NOT NULL,
    verification_method VARCHAR(30) NOT NULL,    -- 'SELF','EMAIL_OTP','INSTITUTION_SIGNED'
    ip_address INET NULL,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, subject_user_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, granted_by_user_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON consents (tenant_id, subject_user_id, purpose);
CALL app._base('consents');
CREATE POLICY c_sel ON consents FOR SELECT USING (tenant_id = app.tenant_id() AND app.can_see_user(subject_user_id));
CREATE POLICY c_ins ON consents FOR INSERT WITH CHECK (
    tenant_id = app.tenant_id() AND (app.is_system() OR (granted_by_user_id = app.user_id() AND app.can_see_user(subject_user_id))));
CREATE POLICY c_upd ON consents FOR UPDATE USING (tenant_id = app.tenant_id() AND (granted_by_user_id = app.user_id() OR subject_user_id = app.user_id() OR app.is_system()));
REVOKE UPDATE, DELETE ON consents FROM nexo_app;
GRANT UPDATE (revoked_at) ON consents TO nexo_app;

-- ---------------------------------------------------------------------------
-- POLÍTICAS DE LAS TABLAS BASE que dependen del apoderado (tablas creadas en 01)
-- ---------------------------------------------------------------------------
-- Cada uno se ve a sí mismo, el apoderado a su hijo y el personal a todos. Altas y cambios: solo coordinación.
CREATE POLICY u_sel ON users FOR SELECT USING (tenant_id = app.tenant_id() AND app.can_see_user(id));
CREATE POLICY u_ins ON users FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));
CREATE POLICY u_upd ON users FOR UPDATE USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM')) WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));
REVOKE DELETE ON users FROM nexo_app;            -- la baja anonimiza, no borra

CREATE POLICY m_sel ON group_members FOR SELECT USING (tenant_id = app.tenant_id() AND app.can_see_user(user_id));
CREATE POLICY m_all ON group_members USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

-- El alumno no se matricula solo: la inscripción libre o pagada la registra el servidor.
CREATE POLICY e_sel ON enrollments FOR SELECT USING (tenant_id = app.tenant_id() AND app.can_see_user(student_id));
CREATE POLICY e_all ON enrollments USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

-- El docente no ve pedidos ajenos. Montos y estado: solo el servidor.
CREATE POLICY o_sel ON orders FOR SELECT USING (tenant_id = app.tenant_id()
    AND (customer_id = app.user_id() OR (app.role() <> 'TEACHER' AND app.can_see_user(customer_id))));
CREATE POLICY o_sys ON orders USING (tenant_id = app.tenant_id() AND app.is_system()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());

RESET ROLE;
