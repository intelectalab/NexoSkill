-- Paquetes SCORM 1.2 y 2004. El contenido ajeno se sirve en otro dominio; aquí vive lo que se sabe de cada uno.

ALTER TABLE course_activities DROP CONSTRAINT course_activities_type_check;
ALTER TABLE course_activities ADD CONSTRAINT course_activities_type_check
  CHECK (type IN ('QUIZ','TASK','SURVEY','FORUM','INTERACTIVE','PRACTICE','LIVE','VIDEO','CERTIFICATE','CHOICE','GLOSSARY','WALL','SCORM'));

-- Un paquete subido no cambia. Reemplazarlo crea otro: quien ya empezó termina con el suyo.
-- Copiar un curso crea otra fila con la misma carpeta, así que la carpeta se borra con la última.
CREATE TABLE scorm_packages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    file_id UUID NOT NULL,
    directory UUID NOT NULL,
    status VARCHAR(8) NOT NULL DEFAULT 'CHECKING' CHECK (status IN ('CHECKING','READY','REJECTED')),
    problem VARCHAR(300) NULL,                    -- por qué se rechazó, en palabras del docente
    version VARCHAR(4) NULL CHECK (version IN ('1.2','2004')),
    entry VARCHAR(700) NULL CHECK (entry <> '' AND entry NOT LIKE '/%' AND entry NOT LIKE '%..%'),
    launch_data VARCHAR(4096) NULL,
    title VARCHAR(200) NULL,
    lessons SMALLINT NOT NULL DEFAULT 1 CHECK (lessons > 0),   -- solo se abre la primera
    mastery_percent NUMERIC(5,2) NULL CHECK (mastery_percent BETWEEN 0 AND 100),
    files_count INTEGER NULL CHECK (files_count BETWEEN 1 AND 10000),
    uploaded_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK (status <> 'READY' OR (version IS NOT NULL AND entry IS NOT NULL AND files_count IS NOT NULL)),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, file_id) REFERENCES files (tenant_id, id),
    FOREIGN KEY (tenant_id, uploaded_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON scorm_packages (tenant_id, course_id);
CREATE INDEX ON scorm_packages (tenant_id, file_id);
CREATE INDEX ON scorm_packages (tenant_id, uploaded_by);
CALL app.rls_staff('scorm_packages');

CREATE TABLE scorm_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    package_id UUID NOT NULL,
    student_id UUID NOT NULL,
    number SMALLINT NOT NULL CHECK (number > 0),
    status VARCHAR(10) NOT NULL DEFAULT 'STARTED' CHECK (status IN ('STARTED','INCOMPLETE','COMPLETED','PASSED','FAILED')),
    score_percent NUMERIC(5,2) NULL CHECK (score_percent BETWEEN 0 AND 100),
    seconds INTEGER NOT NULL DEFAULT 0 CHECK (seconds >= 0),   -- el tiempo de las veces anteriores que lo abrió
    cmi_json JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(cmi_json) = 'object' AND octet_length(cmi_json::text) <= 400000),
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ NULL,
    sealed_at TIMESTAMPTZ NULL,                   -- lo volvió a abrir ya terminado: desde ahí solo se mira
    UNIQUE (tenant_id, activity_id, student_id, number),
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, package_id) REFERENCES scorm_packages (tenant_id, id),
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON scorm_attempts (tenant_id, course_id);
CREATE INDEX ON scorm_attempts (tenant_id, package_id);
CREATE INDEX ON scorm_attempts (tenant_id, student_id);
CALL app._base('scorm_attempts');
CREATE POLICY a_sel ON scorm_attempts FOR SELECT USING (tenant_id = app.tenant_id() AND (student_id = app.user_id() OR app.is_staff()));
-- El avance y la nota los escribe el servidor, nunca el alumno directo
CREATE POLICY a_sys ON scorm_attempts USING (tenant_id = app.tenant_id() AND app.is_system()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());

-- Los que se subieron y nadie usa: ni el borrador ni lo publicado los nombra, y nadie los empezó. Solo dice cuáles
CREATE FUNCTION app.scorm_unused(p_limit integer)
RETURNS TABLE (tenant_id uuid, id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT p.tenant_id, p.id FROM scorm_packages p
   WHERE p.created_at < now() - interval '7 days'
     AND NOT EXISTS (SELECT 1 FROM scorm_attempts a WHERE a.tenant_id = p.tenant_id AND a.package_id = p.id)
     AND NOT EXISTS (SELECT 1 FROM course_activities c WHERE c.tenant_id = p.tenant_id AND c.course_id = p.course_id AND c.type = 'SCORM' AND c.settings_json->>'package_id' = p.id::text)
     AND NOT EXISTS (SELECT 1 FROM courses o JOIN course_versions v ON v.tenant_id = o.tenant_id AND v.id = o.published_version_id
                      WHERE o.tenant_id = p.tenant_id AND o.id = p.course_id AND position(p.id::text in v.snapshot::text) > 0)
   ORDER BY p.created_at LIMIT least(p_limit, 500) $$;
GRANT CREATE ON SCHEMA app TO nexo_platform;
REVOKE ALL ON FUNCTION app.scorm_unused(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.scorm_unused(integer) TO nexo_app;
ALTER FUNCTION app.scorm_unused(integer) OWNER TO nexo_platform;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
