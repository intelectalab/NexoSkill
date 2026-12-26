-- La cuenta personal de un docente, sin su institución. Es una institución de una sola persona: hereda todo el aislamiento.
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE tenants ADD COLUMN kind VARCHAR(11) NOT NULL DEFAULT 'INSTITUTION' CHECK (kind IN ('INSTITUTION','TEACHER'));
-- Una cuenta personal nunca sale en la portada
ALTER TABLE tenants ADD CONSTRAINT tenants_teacher_not_listed CHECK (kind = 'INSTITUTION' OR NOT listed);
-- La página donde se elige la contraseña de una cuenta nueva
ALTER TABLE tenants ADD CONSTRAINT tenants_slug_not_the_signup CHECK (slug <> 'crear-cuenta');

-- Quien acaba de elegir su contraseña en el sitio principal entra a su aula sin escribirla otra vez
ALTER TABLE auth_tokens DROP CONSTRAINT auth_tokens_purpose_check;
ALTER TABLE auth_tokens ADD CONSTRAINT auth_tokens_purpose_check CHECK (purpose IN ('INVITATION','PASSWORD_RESET','VERIFY_EMAIL','ENTRY'));

-- Pedidos de cuenta: se crea recién al confirmar el correo. La aplicación no los ve; los escribe solo la plataforma.
CREATE TABLE signup_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind VARCHAR(11) NOT NULL CHECK (kind IN ('INSTITUTION','TEACHER')),
    email CITEXT NOT NULL,
    data_json JSONB NOT NULL CHECK (jsonb_typeof(data_json) = 'object' AND NOT data_json ? 'password'),
    token_hash CHAR(64) UNIQUE NOT NULL,
    terms_version VARCHAR(20) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    tenant_id UUID NULL UNIQUE REFERENCES tenants (id) ON DELETE SET NULL,   -- el mismo enlace no crea dos
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CALL app._base('signup_requests');
CREATE POLICY none ON signup_requests USING (tenant_id = app.tenant_id() AND FALSE) WITH CHECK (tenant_id = app.tenant_id() AND FALSE);
REVOKE ALL ON signup_requests FROM nexo_app;
CREATE INDEX ON signup_requests (email, created_at DESC);

-- El enlace que el docente reparte. Entran con un apodo: sin correo, documento ni fecha de nacimiento.
CREATE TABLE guest_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    token_hash CHAR(64) UNIQUE NOT NULL,
    token_enc TEXT NOT NULL,                          -- cifrado: su docente lo vuelve a ver para repartirlo
    max_guests SMALLINT NOT NULL CHECK (max_guests BETWEEN 1 AND 500),
    closes_at TIMESTAMPTZ NOT NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    summary_json JSONB NULL CHECK (jsonb_typeof(summary_json) = 'object'),   -- cómo le fue al grupo, sin apodos: lo único que queda
    forgotten_at TIMESTAMPTZ NULL,                    -- cuándo se eliminó a sus invitados
    UNIQUE (tenant_id, id),
    CHECK (closes_at <= created_at + interval '120 days'),
    CHECK (forgotten_at IS NULL OR summary_json IS NOT NULL),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CALL app.rls_staff('guest_links');
CREATE INDEX ON guest_links (tenant_id, course_id, created_at DESC);
CREATE INDEX ON guest_links (closes_at) WHERE forgotten_at IS NULL;

-- Cada invitado es una persona de verdad en la base, para que notas e intentos funcionen igual que siempre.
CREATE TABLE guests (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    link_id UUID NOT NULL,
    nickname VARCHAR(30) NOT NULL CHECK (nickname ~ '^[^@<>]{2,30}$'),
    session_hash CHAR(64) UNIQUE NOT NULL,            -- vuelve a entrar en el mismo equipo
    code_hash CHAR(64) NULL,                          -- el código que le da su docente para entrar en otro
    code_expires_at TIMESTAMPTZ NULL,
    PRIMARY KEY (tenant_id, user_id),
    CHECK ((code_hash IS NULL) = (code_expires_at IS NULL)),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, link_id) REFERENCES guest_links (tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX one_nickname_per_link ON guests (tenant_id, link_id, lower(nickname));
CALL app.rls_staff('guests');

-- Solo en una cuenta personal: una institución registra a sus alumnos con sus datos y sus autorizaciones
CREATE FUNCTION app.guest_link_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM tenants WHERE id = NEW.tenant_id AND kind = 'TEACHER') THEN
    RAISE EXCEPTION 'Los enlaces de invitado son solo de la cuenta del docente' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guest_links_guard BEFORE INSERT ON guest_links FOR EACH ROW EXECUTE FUNCTION app.guest_link_guard();

-- Un invitado no tiene datos que autorizar: solo su apodo
CREATE OR REPLACE FUNCTION app.needs_authorization(u UUID) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM user_roles x JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id
                  WHERE x.tenant_id = app.tenant_id() AND x.user_id = u AND r.base_role = 'STUDENT')
     AND NOT EXISTS (SELECT 1 FROM guests g WHERE g.tenant_id = app.tenant_id() AND g.user_id = u)
     AND NOT EXISTS (SELECT 1 FROM learner_profiles p WHERE p.tenant_id = app.tenant_id() AND p.user_id = u
                      AND p.birth_date <= (now() AT TIME ZONE 'America/Lima')::date - interval '14 years')
     AND NOT EXISTS (SELECT 1 FROM consents c WHERE c.tenant_id = app.tenant_id() AND c.subject_user_id = u
                      AND c.purpose = 'MINOR_PROCESSING' AND c.revoked_at IS NULL) $$;

-- «Presentar a mi institución»: una página con enlace secreto y cifras de grupo, sin nombres ni apodos.
CREATE TABLE teacher_presentations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    course_id UUID NOT NULL,
    token_hash CHAR(64) UNIQUE NOT NULL,
    token_enc TEXT NOT NULL,
    institution VARCHAR(160) NOT NULL CHECK (btrim(institution) <> ''),
    message VARCHAR(600) NULL,
    summary_json JSONB NOT NULL CHECK (jsonb_typeof(summary_json) = 'object'),   -- foto de las cifras: no cambia después
    created_by UUID NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    opened_at TIMESTAMPTZ NULL,
    asked_at TIMESTAMPTZ NULL,                        -- la institución pidió que la contacten
    revoked_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK (expires_at <= created_at + interval '61 days'),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CALL app.rls_staff('teacher_presentations');
CREATE INDEX ON teacher_presentations (tenant_id, created_at DESC);

-- De qué cuenta de docente llegó un interesado: para avisarle, agradecerle y medir
ALTER TABLE platform_leads ADD COLUMN from_tenant_id UUID NULL REFERENCES tenants (id) ON DELETE SET NULL;
ALTER TABLE platform_leads DROP CONSTRAINT platform_leads_origin_check;
ALTER TABLE platform_leads ADD CONSTRAINT platform_leads_origin_check CHECK (origin IN ('DEMO','CONTACT','TRIAL','TEACHER','PRESENT'));

-- Llevar cursos de la cuenta del docente a su institución. Copia; no mueve, y no lleva alumnos ni notas.
-- Une a dos instituciones: solo la plataforma la lee.
CREATE TABLE content_transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    from_tenant UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    to_tenant UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    teacher_id UUID NOT NULL,                         -- quién es en la institución: queda a cargo de los cursos
    status VARCHAR(8) NOT NULL DEFAULT 'ASKED' CHECK (status IN ('ASKED','ACCEPTED','DONE','REJECTED','FAILED')),
    items_json JSONB NOT NULL CHECK (jsonb_typeof(items_json) = 'array'),       -- qué cursos eligió el docente
    report_json JSONB NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    decided_at TIMESTAMPTZ NULL,
    finished_at TIMESTAMPTZ NULL,
    CHECK (from_tenant <> to_tenant),
    FOREIGN KEY (to_tenant, teacher_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX one_transfer_at_a_time ON content_transfers (from_tenant, to_tenant) WHERE status IN ('ASKED','ACCEPTED');
CREATE INDEX ON content_transfers (to_tenant, created_at DESC);
GRANT SELECT, INSERT, UPDATE ON content_transfers TO nexo_platform;

-- Un invitado cuenta en el límite de alumnos mientras su enlace está abierto
CREATE OR REPLACE FUNCTION app.plan_used(p_tenant UUID, p_key TEXT) RETURNS BIGINT LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  RETURN CASE p_key
    WHEN 'STUDENTS' THEN (SELECT count(DISTINCT u.id) FROM users u JOIN user_roles x ON x.tenant_id = u.tenant_id AND x.user_id = u.id JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id
                           WHERE u.tenant_id = p_tenant AND r.base_role = 'STUDENT' AND u.status IN ('ACTIVE','INVITED')
                             AND NOT EXISTS (SELECT 1 FROM guests g JOIN guest_links l ON l.tenant_id = g.tenant_id AND l.id = g.link_id
                                              WHERE g.tenant_id = u.tenant_id AND g.user_id = u.id AND l.closes_at <= now()))
    WHEN 'TEACHERS' THEN (SELECT count(DISTINCT u.id) FROM users u JOIN user_roles x ON x.tenant_id = u.tenant_id AND x.user_id = u.id JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id
                           WHERE u.tenant_id = p_tenant AND r.base_role = 'TEACHER' AND u.status IN ('ACTIVE','INVITED'))
    WHEN 'COURSES' THEN (SELECT count(*) FROM courses WHERE tenant_id = p_tenant AND status <> 'ARCHIVED')
    WHEN 'QUESTIONS' THEN (SELECT count(*) FROM questions WHERE tenant_id = p_tenant AND status <> 'ARCHIVED')
    WHEN 'STORAGE_MB' THEN (SELECT ceil(coalesce(sum(size_bytes), 0) / 1048576.0)::bigint FROM files WHERE tenant_id = p_tenant)
  END;
END $$;

-- La auditoría no se puede cambiar ni borrar. Si alguna vez se elimina a una persona, la línea queda, ya sin decir quién
ALTER TABLE audit_events DROP CONSTRAINT audit_events_tenant_id_actor_user_id_fkey;
ALTER TABLE audit_events ADD CONSTRAINT audit_events_tenant_id_actor_user_id_fkey FOREIGN KEY (tenant_id, actor_user_id) REFERENCES users (tenant_id, id) ON DELETE SET NULL (actor_user_id);

-- Elimina a los invitados de un enlace con todo lo que hicieron. Recorre las claves foráneas que apuntan a una persona,
-- así una tabla nueva no queda fuera; se repite porque unas dependen de otras.
-- Es de nexo_owner: hay tablas donde ni la plataforma puede borrar. Solo alcanza a los invitados de ese enlace.
CREATE FUNCTION app.forget_guests(p_link UUID) RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p_tenant UUID := app.tenant_id(); ids UUID[]; k RECORD; pending BOOLEAN; turn INTEGER := 0;
BEGIN
  -- La llama solo el servidor, y solo sobre la institución en la que está
  IF app.is_system() THEN PERFORM set_config('app.bypass_rls', 'on', true); END IF;
  IF NOT app.is_system() OR NOT EXISTS (SELECT 1 FROM guest_links WHERE tenant_id = p_tenant AND id = p_link AND summary_json IS NOT NULL AND closes_at <= now()) THEN
    RAISE EXCEPTION 'Primero se cierra el enlace y se guarda el resumen del grupo' USING ERRCODE = '23514';
  END IF;
  SELECT coalesce(array_agg(user_id), '{}') INTO ids FROM guests WHERE tenant_id = p_tenant AND link_id = p_link;
  LOOP
    pending := FALSE; turn := turn + 1;
    FOR k IN SELECT c.conrelid::regclass AS t, a.attname AS col, h.attname AS tenant
               FROM pg_constraint c
               JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[2]
               JOIN pg_attribute h ON h.attrelid = c.conrelid AND h.attnum = c.conkey[1]
              WHERE c.contype = 'f' AND c.confrelid IN ('users'::regclass, 'learner_profiles'::regclass) AND c.confdeltype = 'a' AND cardinality(c.conkey) = 2 LOOP
      BEGIN
        EXECUTE format('DELETE FROM %s WHERE %I = $1 AND %I = ANY($2)', k.t, k.tenant, k.col) USING p_tenant, ids;
      EXCEPTION WHEN foreign_key_violation THEN pending := TRUE;
      END;
    END LOOP;
    EXIT WHEN NOT pending OR turn >= 8;
  END LOOP;
  DELETE FROM users WHERE tenant_id = p_tenant AND id = ANY(ids);
  UPDATE guest_links SET forgotten_at = now() WHERE tenant_id = p_tenant AND id = p_link;
  PERFORM set_config('app.bypass_rls', '', true);
  RETURN cardinality(ids);
END $$;

GRANT CREATE ON SCHEMA app TO nexo_platform;
DO $$ DECLARE f regprocedure; BEGIN
  FOREACH f IN ARRAY ARRAY['app.guest_link_guard()','app.forget_guests(uuid)']::regprocedure[] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO nexo_app', f);
  END LOOP;
  ALTER FUNCTION app.guest_link_guard() OWNER TO nexo_platform;
END $$;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
