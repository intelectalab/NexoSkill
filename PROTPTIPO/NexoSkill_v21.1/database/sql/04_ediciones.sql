-- ============================================================================
-- 04 · SEDES Y EDICIONES (grupos con fecha y cupo)
-- `courses`, `course_sections`, `course_teachers` y `enrollments` vienen de Capacita360.
-- Ojo: allí `course_sections` son las unidades de contenido; una edición es un grupo de alumnos.
-- ============================================================================
SET ROLE nexo_owner;

CREATE TABLE campuses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    code VARCHAR(30) NOT NULL,
    name VARCHAR(120) NOT NULL,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, code)
);
CALL app.rls_tenant('campuses');

CREATE TABLE course_editions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    campus_id UUID NULL,
    name VARCHAR(80) NOT NULL,                   -- 'Sección A', 'Ciclo verano'
    grade_label VARCHAR(40) NULL,                -- '4to Secundaria'
    period VARCHAR(20) NOT NULL,                 -- '2027-I'
    starts_on DATE NULL,
    ends_on DATE NULL,
    capacity INTEGER NULL CHECK (capacity > 0),  -- NULL = sin cupo
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, course_id, name, period),
    CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id),
    FOREIGN KEY (tenant_id, campus_id) REFERENCES campuses (tenant_id, id)
);
CALL app.rls_tenant('course_editions');

ALTER TABLE enrollments ADD COLUMN edition_id UUID NULL,
    ADD FOREIGN KEY (tenant_id, edition_id) REFERENCES course_editions (tenant_id, id);
CREATE INDEX ON enrollments (tenant_id, edition_id) WHERE status = 'ACTIVE';

RESET ROLE;
