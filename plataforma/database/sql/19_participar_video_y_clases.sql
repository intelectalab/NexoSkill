-- Participar en un curso: foro, muro, elección, encuesta y glosario; video con preguntas y clase en vivo.
-- El borrador de cada uno vive en course_activities.settings_json, que solo lee el personal. Al publicar, el alumno
-- recibe la foto del curso, y activity_sharing y choice_options quedan como dice esa foto: con ellas decide la base.
-- La clase en vivo es la excepción: su hora y su enlace cambian al momento y nunca entran en la foto.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- LAS OPCIONES Y LAS REGLAS, SOLO PARA QUIEN CORRESPONDE -----
DROP POLICY t_sel ON choice_options;
CREATE POLICY t_sel ON choice_options FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_staff());
-- El disparador que pone algo «por revisar» la lee con el permiso del alumno: tiene que verla quien está en el curso
DROP POLICY t_sel ON activity_sharing;
CREATE POLICY t_sel ON activity_sharing FOR SELECT USING (tenant_id = app.tenant_id() AND app.in_course(course_id));

-- ----- VIDEO: las preguntas son un intento más (submissions), con el mismo motor que una actividad -----
DROP TABLE video_checkpoint_answers, video_checkpoints, video_progress, video_lessons;
DELETE FROM app.managed_tables WHERE name IN ('video_checkpoint_answers','video_checkpoints','video_progress','video_lessons');
CREATE TABLE video_progress (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    course_id UUID NOT NULL,
    last_second INTEGER NOT NULL DEFAULT 0 CHECK (last_second >= 0),   -- por dónde sigue al volver
    max_second INTEGER NOT NULL DEFAULT 0 CHECK (max_second >= 0),     -- no pasa de una pregunta obligatoria sin responder
    ended_at TIMESTAMPTZ NULL,                   -- llegó al final. Lo informa el navegador: es una ayuda, no una prueba
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id, activity_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE
);
CREATE INDEX ON video_progress (tenant_id, activity_id);
CALL app.rls_result('video_progress');

-- ----- ENCUESTA -----
-- Quién ya respondió va aparte de qué respondió: en una anónima no hay forma de unirlos, ni por la hora.
CREATE TABLE survey_participants (
    tenant_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    course_id UUID NOT NULL,
    user_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, activity_id, user_id),   -- una vez por persona
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_result('survey_participants');

CREATE TABLE survey_responses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),   -- al azar: el orden de llegada tampoco dice quién fue
    tenant_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    course_id UUID NOT NULL,
    user_id UUID NULL,                               -- vacío = anónima
    answers_json JSONB NOT NULL,                     -- {pregunta: opción | [opciones] | número | texto}
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON survey_responses (tenant_id, activity_id);
CALL app._base('survey_responses');
CREATE POLICY r_sel ON survey_responses FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_staff());
CREATE POLICY r_ins ON survey_responses FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());
REVOKE UPDATE, DELETE ON survey_responses FROM nexo_app;

-- ----- CLASE EN VIVO: es de un elemento del curso, no de una edición -----
DROP POLICY lc_sel ON class_sessions;
ALTER TABLE class_sessions
    DROP COLUMN edition_id, DROP COLUMN host_user_id, DROP COLUMN title,
    ADD COLUMN course_id UUID NOT NULL,
    ADD COLUMN activity_id UUID NOT NULL,
    ADD UNIQUE (tenant_id, activity_id),
    ADD FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE;
CREATE INDEX ON class_sessions (tenant_id, course_id, starts_at);
CREATE POLICY lc_sel ON class_sessions FOR SELECT USING (tenant_id = app.tenant_id() AND app.in_course(course_id));

CREATE INDEX ON glossary_entries (tenant_id, activity_id) WHERE status = 'PENDING';
CREATE INDEX ON wall_posts (tenant_id, activity_id) WHERE status = 'PENDING';
