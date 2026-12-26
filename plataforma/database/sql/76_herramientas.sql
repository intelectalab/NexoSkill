-- Herramientas externas (LTI 1.3): aquí NexoSkill hace de Moodle. La institución registra la herramienta,
-- el docente la pone en su curso y la nota que ella manda entra al libro.

ALTER TABLE course_activities DROP CONSTRAINT course_activities_type_check;
ALTER TABLE course_activities ADD CONSTRAINT course_activities_type_check
  CHECK (type IN ('QUIZ','TASK','SURVEY','FORUM','INTERACTIVE','PRACTICE','LIVE','VIDEO','CERTIFICATE','CHOICE','GLOSSARY','WALL','SCORM','EXTERNAL'));

CREATE TABLE lti_tools (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),   -- es también el «client_id» que se le da
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    name VARCHAR(160) NOT NULL CHECK (btrim(name) <> ''),
    login_url VARCHAR(1000) NOT NULL,
    launch_url VARCHAR(1000) NOT NULL,
    keys_url VARCHAR(1000) NULL,                     -- nulo: no puede mandar notas
    sends_names BOOLEAN NOT NULL DEFAULT false,
    status VARCHAR(8) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISABLED')),
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON lti_tools (tenant_id, created_by);
CALL app.rls_staff('lti_tools');

-- Con qué número conoce cada herramienta a cada persona: dos herramientas no pueden cruzar lo que saben
CREATE TABLE lti_tool_people (
    tenant_id UUID NOT NULL,
    tool_id UUID NOT NULL,
    user_id UUID NOT NULL,
    subject UUID NOT NULL DEFAULT gen_random_uuid(),
    PRIMARY KEY (tenant_id, tool_id, user_id),
    UNIQUE (tenant_id, tool_id, subject),
    FOREIGN KEY (tenant_id, tool_id) REFERENCES lti_tools (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON lti_tool_people (tenant_id, user_id);
CALL app.rls_system('lti_tool_people');

-- Se crea al abrirla: la herramienta solo puede calificar a quien entró
CREATE TABLE lti_tool_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    student_id UUID NOT NULL,
    tool_id UUID NOT NULL,
    state VARCHAR(8) NOT NULL DEFAULT 'OPEN' CHECK (state IN ('OPEN','REVIEW','DONE')),
    percent NUMERIC(5,2) NULL CHECK (percent BETWEEN 0 AND 100),
    scored_at TIMESTAMPTZ NULL,                      -- la hora que dijo la herramienta: una más vieja no la pisa
    opened_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, activity_id, student_id),
    CHECK (state <> 'DONE' OR percent IS NOT NULL),
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, tool_id) REFERENCES lti_tools (tenant_id, id),
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON lti_tool_results (tenant_id, course_id);
CREATE INDEX ON lti_tool_results (tenant_id, tool_id);
CREATE INDEX ON lti_tool_results (tenant_id, student_id);
CALL app._base('lti_tool_results');
CREATE POLICY a_sel ON lti_tool_results FOR SELECT USING (tenant_id = app.tenant_id() AND (student_id = app.user_id() OR app.is_staff()));
-- La nota la escribe el servidor con lo que firmó la herramienta, nunca el alumno
CREATE POLICY a_sys ON lti_tool_results USING (tenant_id = app.tenant_id() AND app.is_system()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());
