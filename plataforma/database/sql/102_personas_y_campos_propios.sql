-- Campos propios de personas e interesados, qué datos exige cada institución y los que no se veían.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Qué se pide a cada persona o interesado, además de lo de siempre. Lo define cada institución
CREATE TABLE own_fields (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    about VARCHAR(6) NOT NULL CHECK (about IN ('PERSON','LEAD')),
    name VARCHAR(60) NOT NULL CHECK (btrim(name) <> ''),
    kind VARCHAR(7) NOT NULL DEFAULT 'TEXT' CHECK (kind IN ('TEXT','NUMBER','DATE','CHOICE')),
    choices_json JSONB NULL,                          -- solo CHOICE: las opciones, en su orden
    required BOOLEAN NOT NULL DEFAULT FALSE,
    seen_by_owner BOOLEAN NOT NULL DEFAULT FALSE,     -- lo ve la propia persona en su perfil
    position SMALLINT NOT NULL DEFAULT 0,
    UNIQUE (tenant_id, id),
    CHECK ((kind = 'CHOICE') = (choices_json IS NOT NULL)),
    CHECK (about = 'PERSON' OR NOT seen_by_owner)
);
CREATE UNIQUE INDEX own_fields_one_name ON own_fields (tenant_id, about, lower(name));
CALL app.rls_tenant('own_fields');

CREATE TABLE own_values (
    tenant_id UUID NOT NULL,
    field_id UUID NOT NULL,
    user_id UUID NULL,
    lead_id UUID NULL,
    value VARCHAR(300) NOT NULL CHECK (btrim(value) <> ''),
    CHECK (num_nonnulls(user_id, lead_id) = 1),
    UNIQUE NULLS NOT DISTINCT (tenant_id, field_id, user_id, lead_id),
    FOREIGN KEY (tenant_id, field_id) REFERENCES own_fields (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, lead_id) REFERENCES sales_leads (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON own_values (tenant_id, user_id);
CREATE INDEX ON own_values (tenant_id, lead_id);
CALL app._base('own_values');
-- Los de un interesado son de la administración; cada quien lee los suyos que la institución dejó a la vista
CREATE POLICY v_office ON own_values USING (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'))
    WITH CHECK (tenant_id = app.tenant_id() AND (app.is_system() OR app.role() = 'COORDINATOR'));
CREATE POLICY v_staff ON own_values FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_staff() AND user_id IS NOT NULL);
CREATE POLICY v_self ON own_values FOR SELECT USING (tenant_id = app.tenant_id() AND user_id = app.user_id()
    AND EXISTS (SELECT 1 FROM own_fields f WHERE f.tenant_id = own_values.tenant_id AND f.id = own_values.field_id AND f.seen_by_owner));

-- Si se exige la fecha de nacimiento, y con ella la autorización del apoderado. NULL: según el tipo de institución
ALTER TABLE tenant_settings ADD COLUMN asks_birth_date BOOLEAN NULL;
CREATE FUNCTION app.asks_birth_date() RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT COALESCE(s.asks_birth_date, s.level IS NULL OR s.level NOT IN ('HIGHER','ACADEMY','CENTER','COMPANY')) FROM tenant_settings s WHERE s.tenant_id = app.tenant_id()), TRUE) $$;

-- Igual que antes, y además: donde no se exige la fecha, quien no la tiene es mayor. Con fecha, la edad sigue mandando
CREATE OR REPLACE FUNCTION app.needs_authorization(u UUID) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM user_roles x JOIN roles r ON r.tenant_id = x.tenant_id AND r.id = x.role_id
                  WHERE x.tenant_id = app.tenant_id() AND x.user_id = u AND r.base_role = 'STUDENT')
     AND NOT EXISTS (SELECT 1 FROM guests g WHERE g.tenant_id = app.tenant_id() AND g.user_id = u)
     AND NOT EXISTS (SELECT 1 FROM lti_people e WHERE e.tenant_id = app.tenant_id() AND e.user_id = u)
     AND NOT EXISTS (SELECT 1 FROM learner_profiles p WHERE p.tenant_id = app.tenant_id() AND p.user_id = u
                      AND (p.birth_date <= (now() AT TIME ZONE 'America/Lima')::date - interval '14 years' OR (p.birth_date IS NULL AND NOT app.asks_birth_date())))
     AND NOT EXISTS (SELECT 1 FROM consents c WHERE c.tenant_id = app.tenant_id() AND c.subject_user_id = u
                      AND c.purpose = 'MINOR_PROCESSING' AND c.revoked_at IS NULL) $$;
