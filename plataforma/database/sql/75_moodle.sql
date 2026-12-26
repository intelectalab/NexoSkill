-- Moodle (LTI 1.3): el alumno entra desde su curso de Moodle y su nota vuelve sola.
-- No se guarda su nombre, su correo ni su código: solo el número con que esa plataforma lo nombra.

-- La clave con que la institución firma. La usan también las herramientas externas
CREATE TABLE lti_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    public_jwk JSONB NOT NULL,
    private_enc TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON lti_keys (tenant_id, created_at);
CALL app.rls_system('lti_keys');

CREATE TABLE lti_platforms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    name VARCHAR(160) NOT NULL,
    issuer VARCHAR(255) NOT NULL,
    client_id VARCHAR(255) NOT NULL,
    deployment_id VARCHAR(255) NULL,              -- si no vino al registrarse, el del primer ingreso
    auth_url VARCHAR(1000) NOT NULL,
    token_url VARCHAR(1000) NOT NULL,
    jwks_url VARCHAR(1000) NOT NULL,
    status VARCHAR(8) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISABLED')),
    last_used_at TIMESTAMPTZ NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, issuer, client_id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON lti_platforms (tenant_id, created_by);
CALL app.rls_staff('lti_platforms');

-- El enlace que se pega en Moodle: sirve una vez y vence en 24 horas
CREATE TABLE lti_registrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON lti_registrations (tenant_id, created_by);
CALL app.rls_system('lti_registrations');

-- Quién es aquí cada persona de allá. Nunca se enlaza por correo con una cuenta que ya existe
CREATE TABLE lti_people (
    tenant_id UUID NOT NULL,
    platform_id UUID NOT NULL,
    subject VARCHAR(255) NOT NULL,
    user_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, platform_id, subject),
    UNIQUE (tenant_id, user_id),
    FOREIGN KEY (tenant_id, platform_id) REFERENCES lti_platforms (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_system('lti_people');

-- Lo que un docente eligió para su curso de Moodle. El identificador viaja firmado y no se adivina:
-- quien edita la actividad en Moodle no puede apuntarla a otro curso
CREATE TABLE lti_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    platform_id UUID NOT NULL,
    course_id UUID NOT NULL,
    item_id UUID NOT NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, platform_id) REFERENCES lti_platforms (tenant_id, id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON lti_links (tenant_id, platform_id);
CREATE INDEX ON lti_links (tenant_id, course_id);
CREATE INDEX ON lti_links (tenant_id, created_by);
CALL app.rls_staff('lti_links');

-- Adónde va la nota de cada quien, y en qué quedó
CREATE TABLE lti_seats (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    link_id UUID NOT NULL,
    user_id UUID NOT NULL,
    placement VARCHAR(255) NOT NULL,              -- la actividad de Moodle: al copiar un curso allá, el mismo enlace queda en dos
    lineitem_url VARCHAR(1000) NULL,              -- nulo: esa actividad no lleva nota en Moodle
    sent_percent NUMERIC(5,2) NULL,
    sent_state VARCHAR(8) NULL CHECK (sent_state IN ('REVIEW','DONE')),
    sent_at TIMESTAMPTZ NULL,
    tries SMALLINT NOT NULL DEFAULT 0,
    next_try_at TIMESTAMPTZ NULL,                 -- hay algo por enviar
    problem VARCHAR(300) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, link_id, user_id, placement),
    CHECK ((sent_state IS NULL) = (sent_at IS NULL)),
    FOREIGN KEY (tenant_id, link_id) REFERENCES lti_links (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON lti_seats (tenant_id, user_id);
CREATE INDEX ON lti_seats (next_try_at) WHERE next_try_at IS NOT NULL;
CALL app.rls_staff('lti_seats');

-- Las notas que esperan su turno. Solo dice de quién y de qué curso
CREATE FUNCTION app.lti_waiting(p_limit integer)
RETURNS TABLE (tenant_id uuid, course_id uuid, user_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT s.tenant_id, l.course_id, s.user_id FROM lti_seats s JOIN lti_links l ON l.tenant_id = s.tenant_id AND l.id = s.link_id
   WHERE s.next_try_at <= now() GROUP BY 1, 2, 3 ORDER BY min(s.next_try_at) LIMIT least(p_limit, 2000) $$;
GRANT CREATE ON SCHEMA app TO nexo_platform;
REVOKE ALL ON FUNCTION app.lti_waiting(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.lti_waiting(integer) TO nexo_app;
ALTER FUNCTION app.lti_waiting(integer) OWNER TO nexo_platform;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;

-- Quien llega desde Moodle, como un invitado, no deja ningún dato suyo: no hay nada que autorizar
CREATE OR REPLACE FUNCTION app.needs_authorization(u UUID) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM user_roles x JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id
                  WHERE x.tenant_id = app.tenant_id() AND x.user_id = u AND r.base_role = 'STUDENT')
     AND NOT EXISTS (SELECT 1 FROM guests g WHERE g.tenant_id = app.tenant_id() AND g.user_id = u)
     AND NOT EXISTS (SELECT 1 FROM lti_people e WHERE e.tenant_id = app.tenant_id() AND e.user_id = u)
     AND NOT EXISTS (SELECT 1 FROM learner_profiles p WHERE p.tenant_id = app.tenant_id() AND p.user_id = u
                      AND p.birth_date <= (now() AT TIME ZONE 'America/Lima')::date - interval '14 years')
     AND NOT EXISTS (SELECT 1 FROM consents c WHERE c.tenant_id = app.tenant_id() AND c.subject_user_id = u
                      AND c.purpose = 'MINOR_PROCESSING' AND c.revoked_at IS NULL) $$;
