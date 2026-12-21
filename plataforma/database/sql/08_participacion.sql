-- Recursos, muro, elección, glosario, clases en vivo, avisos y calendario
-- Corre como nexo_owner, dentro de una migración de Laravel.

CREATE TABLE resource_files (                                  -- archivos de una carpeta
    tenant_id UUID NOT NULL,
    resource_id UUID NOT NULL,
    file_id UUID NOT NULL,
    position SMALLINT NOT NULL DEFAULT 0,
    PRIMARY KEY (tenant_id, resource_id, file_id),
    FOREIGN KEY (tenant_id, resource_id) REFERENCES course_resources (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, file_id) REFERENCES files (tenant_id, id)
);
CALL app.rls_tenant('resource_files');

CREATE TABLE book_pages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    resource_id UUID NOT NULL,
    position SMALLINT NOT NULL CHECK (position BETWEEN 1 AND 40),
    title VARCHAR(160) NOT NULL CHECK (length(btrim(title)) > 0),
    body_html TEXT NOT NULL,                                   -- saneado al guardar
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, resource_id, position) DEFERRABLE INITIALLY DEFERRED,   -- reordenar sin choques
    FOREIGN KEY (tenant_id, resource_id) REFERENCES course_resources (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_tenant('book_pages');

CREATE TABLE book_reading (                                    -- hasta qué página llegó cada persona
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    resource_id UUID NOT NULL,
    last_page SMALLINT NOT NULL CHECK (last_page BETWEEN 1 AND 40),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id, resource_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, resource_id) REFERENCES course_resources (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_student('book_reading');

CREATE TABLE activity_sharing (                                -- sin fila: los alumnos participan y nada espera revisión
    tenant_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    course_id UUID NOT NULL,
    learners_can_add BOOLEAN NOT NULL DEFAULT TRUE,            -- glosario
    learners_can_attach BOOLEAN NOT NULL DEFAULT TRUE,         -- foro
    needs_review BOOLEAN NOT NULL DEFAULT FALSE,               -- muro y glosario. En cursos con menores nace encendido
    results VARCHAR(6) NOT NULL DEFAULT 'AFTER' CHECK (results IN ('AFTER','NEVER')),   -- elección
    PRIMARY KEY (tenant_id, activity_id),
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE
);
CALL app.rls_tenant('activity_sharing');

CREATE TABLE choice_options (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    course_id UUID NOT NULL,
    position SMALLINT NOT NULL,
    label VARCHAR(160) NOT NULL CHECK (length(btrim(label)) > 0),
    capacity SMALLINT NULL CHECK (capacity > 0),               -- vacío = sin límite
    UNIQUE (tenant_id, id, activity_id),
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE
);
CALL app.rls_tenant('choice_options');

CREATE TABLE choice_votes (                                    -- un voto por persona; cambiarlo reemplaza al anterior
    tenant_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    user_id UUID NOT NULL,
    option_id UUID NOT NULL,
    voted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, activity_id, user_id),
    FOREIGN KEY (tenant_id, option_id, activity_id) REFERENCES choice_options (tenant_id, id, activity_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON choice_votes (tenant_id, option_id);
CALL app.rls_result('choice_votes');                           -- cada alumno ve solo el suyo; escribe únicamente app.choice_vote

-- Votar. Bloquea la opción para que el cupo no se pase aunque lleguen a la vez.
CREATE FUNCTION app.choice_vote(p_option uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE o choice_options; n integer;
BEGIN
  SELECT * INTO o FROM choice_options WHERE tenant_id = app.tenant_id() AND id = p_option FOR UPDATE;
  IF NOT FOUND OR app.user_id() IS NULL OR NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.tenant_id = o.tenant_id AND e.course_id = o.course_id
       AND e.student_id = app.user_id() AND e.status = 'ACTIVE') THEN RAISE EXCEPTION 'No puedes votar aquí' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT count(*) INTO n FROM choice_votes v WHERE v.tenant_id = o.tenant_id AND v.option_id = o.id AND v.user_id <> app.user_id();
  IF o.capacity IS NOT NULL AND n >= o.capacity THEN RAISE EXCEPTION 'Esa opción ya está completa' USING ERRCODE = 'restrict_violation'; END IF;
  INSERT INTO choice_votes (tenant_id, activity_id, user_id, option_id) VALUES (o.tenant_id, o.activity_id, app.user_id(), o.id)
  ON CONFLICT (tenant_id, activity_id, user_id) DO UPDATE SET option_id = excluded.option_id, voted_at = now();
END $$;

-- Cuántos votos tiene cada opción. El alumno los ve solo después de votar y si el docente lo permite; nunca ve nombres.
CREATE FUNCTION app.choice_results(p_activity uuid) RETURNS TABLE (option_id uuid, votes bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT o.id, (SELECT count(*) FROM choice_votes v WHERE v.tenant_id = o.tenant_id AND v.option_id = o.id)
    FROM choice_options o LEFT JOIN activity_sharing s ON s.tenant_id = o.tenant_id AND s.activity_id = o.activity_id
   WHERE o.tenant_id = app.tenant_id() AND o.activity_id = p_activity
     AND (app.is_staff() OR coalesce(s.results, 'AFTER') = 'AFTER'
          AND EXISTS (SELECT 1 FROM choice_votes m WHERE m.tenant_id = o.tenant_id AND m.activity_id = p_activity AND m.user_id = app.user_id())) $$;

CREATE TABLE glossary_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    author_id UUID NOT NULL,
    term VARCHAR(60) NOT NULL CHECK (length(btrim(term)) > 0),
    meaning TEXT NOT NULL CHECK (length(btrim(meaning)) BETWEEN 1 AND 500),
    status VARCHAR(9) NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('PENDING','PUBLISHED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id)
);
CREATE UNIQUE INDEX glossary_term ON glossary_entries (tenant_id, activity_id, lower(btrim(term)));

CREATE TABLE wall_posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    author_id UUID NOT NULL,
    body TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 3000),    -- puede ir vacío si trae archivos
    status VARCHAR(9) NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('PENDING','PUBLISHED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id, course_id),
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON wall_posts (tenant_id, activity_id, created_at DESC);

CREATE TABLE wall_likes (
    tenant_id UUID NOT NULL,
    post_id UUID NOT NULL,
    course_id UUID NOT NULL,
    author_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, post_id, author_id),
    FOREIGN KEY (tenant_id, post_id, course_id) REFERENCES wall_posts (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id)
);

-- Archivos de un tema del foro o de una publicación del muro
CREATE TABLE post_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    topic_id UUID NULL,
    wall_post_id UUID NULL,
    file_id UUID NOT NULL,
    author_id UUID NOT NULL,
    position SMALLINT NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 9),      -- hasta 10
    CHECK (num_nonnulls(topic_id, wall_post_id) = 1),
    UNIQUE (tenant_id, file_id),                               -- un archivo, una publicación
    UNIQUE (tenant_id, topic_id, position), UNIQUE (tenant_id, wall_post_id, position),
    FOREIGN KEY (tenant_id, topic_id, course_id) REFERENCES forum_topics (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, wall_post_id, course_id) REFERENCES wall_posts (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, file_id) REFERENCES files (tenant_id, id),
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id)
);

-- Lo leen los inscritos y el personal. Lo pendiente lo ven su autor y el personal. Cada quien escribe con su nombre.
DO $$ DECLARE t text; v text; BEGIN
  FOREACH t IN ARRAY ARRAY['glossary_entries','wall_posts','wall_likes','post_files'] LOOP
    v := CASE t WHEN 'glossary_entries' THEN ' AND (status = ''PUBLISHED'' OR author_id = app.user_id() OR app.is_staff())'
                WHEN 'wall_posts' THEN ' AND (status = ''PUBLISHED'' OR author_id = app.user_id() OR app.is_staff())'
                -- el archivo se ve si se ve su publicación: las políticas de esas tablas se aplican dentro del EXISTS
                WHEN 'post_files' THEN ' AND (EXISTS (SELECT 1 FROM wall_posts w WHERE w.tenant_id = post_files.tenant_id AND w.id = wall_post_id) OR EXISTS (SELECT 1 FROM forum_topics f WHERE f.tenant_id = post_files.tenant_id AND f.id = topic_id))'
                ELSE '' END;
    EXECUTE format('CALL app._base(%L)', t);
    EXECUTE format('CREATE POLICY s_sel ON %I FOR SELECT USING (tenant_id = app.tenant_id() AND app.in_course(course_id)%s)', t, v);
    EXECUTE format('CREATE POLICY s_ins ON %I FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.in_course(course_id) AND author_id = app.user_id())', t);
    EXECUTE format('CREATE POLICY s_upd ON %I FOR UPDATE USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff())', t);
    EXECUTE format('CREATE POLICY s_del ON %I FOR DELETE USING (tenant_id = app.tenant_id() AND app.in_course(course_id) AND (author_id = app.user_id() OR app.is_staff()))', t);
  END LOOP; END $$;

-- Lo que decide el docente se cumple en la base: quién agrega, quién adjunta y qué espera revisión
CREATE FUNCTION app.sharing_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s activity_sharing; a uuid; w uuid;
BEGIN
  IF app.is_staff() THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'post_files' THEN
    IF NEW.topic_id IS NOT NULL THEN SELECT activity_id, author_id INTO a, w FROM forum_topics WHERE tenant_id = NEW.tenant_id AND id = NEW.topic_id;
    ELSE SELECT activity_id, author_id INTO a, w FROM wall_posts WHERE tenant_id = NEW.tenant_id AND id = NEW.wall_post_id; END IF;
    IF w IS DISTINCT FROM app.user_id() OR NOT EXISTS (SELECT 1 FROM files f WHERE f.tenant_id = NEW.tenant_id AND f.id = NEW.file_id AND f.uploaded_by = app.user_id())
    THEN RAISE EXCEPTION 'Solo puedes adjuntar tus archivos a tu publicación' USING ERRCODE = 'insufficient_privilege'; END IF;
  ELSE a := NEW.activity_id; END IF;
  SELECT * INTO s FROM activity_sharing WHERE tenant_id = NEW.tenant_id AND activity_id = a;
  IF TG_TABLE_NAME = 'post_files' THEN
    IF NEW.topic_id IS NOT NULL AND NOT coalesce(s.learners_can_attach, true) THEN RAISE EXCEPTION 'Este foro no acepta archivos' USING ERRCODE = 'insufficient_privilege'; END IF;
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'glossary_entries' AND NOT coalesce(s.learners_can_add, true) THEN RAISE EXCEPTION 'Solo el docente agrega palabras' USING ERRCODE = 'insufficient_privilege'; END IF;
  NEW.status := CASE WHEN coalesce(s.needs_review, false) THEN 'PENDING' ELSE 'PUBLISHED' END;
  RETURN NEW;
END $$;
CREATE TRIGGER sharing BEFORE INSERT ON glossary_entries FOR EACH ROW EXECUTE FUNCTION app.sharing_guard();
CREATE TRIGGER sharing BEFORE INSERT ON wall_posts       FOR EACH ROW EXECUTE FUNCTION app.sharing_guard();
CREATE TRIGGER sharing BEFORE INSERT ON post_files       FOR EACH ROW EXECUTE FUNCTION app.sharing_guard();

-- Lo que el grupo marcó por profundizar, para el panel del docente. Las notas las lee con su nombre en la ficha del alumno
CREATE FUNCTION app.depth_requests() RETURNS TABLE (skill_id uuid, people bigint) LANGUAGE sql STABLE AS $$
  SELECT i.skill_id, count(DISTINCT i.user_id) FROM student_path_items i
   WHERE i.tenant_id = app.tenant_id() AND app.is_staff() AND i.depth_status = 'NEED_DEPTH' GROUP BY 1 $$;

-- La videollamada ocurre fuera (Zoom, Meet, Teams). Aquí: agenda, aviso, asistencia y grabación.
CREATE TABLE class_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    edition_id UUID NOT NULL,
    host_user_id UUID NOT NULL,
    title VARCHAR(180) NOT NULL,
    starts_at TIMESTAMPTZ NOT NULL,
    duration_minutes SMALLINT NOT NULL CHECK (duration_minutes BETWEEN 5 AND 600),
    provider VARCHAR(10) NOT NULL CHECK (provider IN ('ZOOM','MEET','TEAMS','OTHER')),
    join_url TEXT NOT NULL CHECK (join_url ~ '^https://[^[:space:]]+$'),
    recording_url TEXT NULL CHECK (recording_url ~ '^https://[^[:space:]]+$'),
    status VARCHAR(10) NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED','CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, edition_id) REFERENCES course_editions (tenant_id, id),
    FOREIGN KEY (tenant_id, host_user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON class_sessions (tenant_id, edition_id, starts_at);

-- Solo la ven el personal y los matriculados: el enlace de la sala no se expone a todo el tenant.
CALL app._base('class_sessions');
CREATE POLICY lc_sel ON class_sessions FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR EXISTS (
    SELECT 1 FROM enrollments e WHERE e.tenant_id = class_sessions.tenant_id AND e.edition_id = class_sessions.edition_id
       AND e.student_id = app.user_id() AND e.status = 'ACTIVE')));
CREATE POLICY lc_all ON class_sessions USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

-- La asistencia oficial es `live_class_attendances` (módulo Schedules). Esto la alimenta.
-- Registra que abrió la sala desde aquí. No prueba cuánto tiempo permaneció.
CREATE TABLE class_session_joins (
    tenant_id UUID NOT NULL,
    class_session_id UUID NOT NULL,
    user_id UUID NOT NULL,
    first_joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    source VARCHAR(8) NOT NULL DEFAULT 'LINK' CHECK (source IN ('LINK','PROVIDER','TEACHER')),
    minutes_present SMALLINT NULL,               -- solo si el proveedor lo informa
    PRIMARY KEY (tenant_id, class_session_id, user_id),
    FOREIGN KEY (tenant_id, class_session_id) REFERENCES class_sessions (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CALL app.rls_result('class_session_joins');

-- Cómo quiere enterarse cada persona. Sin fila = valores por defecto del servidor.
CREATE TABLE notification_preferences (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    channel VARCHAR(10) NOT NULL CHECK (channel IN ('IN_APP','EMAIL')),
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    quiet_hours BOOLEAN NOT NULL DEFAULT TRUE,   -- nada entre 20:00 y 08:00, hora de la institución
    PRIMARY KEY (tenant_id, user_id, channel),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CALL app.rls_self('notification_preferences');

CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    channel VARCHAR(10) NOT NULL CHECK (channel IN ('IN_APP','EMAIL')),
    template_code VARCHAR(60) NOT NULL,
    severity VARCHAR(8) NOT NULL DEFAULT 'INFO' CHECK (severity IN ('INFO','SUCCESS','WARNING','URGENT')),
    action_path VARCHAR(255) NULL CHECK (action_path LIKE '/%' AND action_path NOT LIKE '//%'), -- ruta interna; nunca un enlace externo
    payload JSONB NOT NULL DEFAULT '{}',
    dedupe_key VARCHAR(120) NOT NULL,            -- 'digest:2027-W12:<alumno>'
    status VARCHAR(10) NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED','SENT','DELIVERED','READ','FAILED','SKIPPED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, user_id, channel, dedupe_key),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON notifications (tenant_id, user_id, created_at DESC);
CALL app.rls_result('notifications');

-- Avisos para toda la institución. Los de un curso siguen en course_announcements.
CREATE TABLE announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    audience VARCHAR(8) NOT NULL DEFAULT 'ALL' CHECK (audience IN ('ALL','STUDENTS','TEACHERS','PARENTS')),
    title VARCHAR(160) NOT NULL CHECK (btrim(title) <> ''),
    body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
    publish_at TIMESTAMPTZ NOT NULL DEFAULT now(),      -- en el futuro = programado
    expires_at TIMESTAMPTZ NULL,
    author_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK (expires_at IS NULL OR expires_at > publish_at),
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON announcements (tenant_id, publish_at DESC);
CALL app._base('announcements');
CREATE POLICY a_sel ON announcements FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR (
    publish_at <= now() AND (expires_at IS NULL OR expires_at > now())
    AND audience IN ('ALL', CASE app.role() WHEN 'STUDENT' THEN 'STUDENTS' WHEN 'PARENT' THEN 'PARENTS' END))));
CREATE POLICY a_all ON announcements USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'))
    WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));

-- Solo eventos escritos a mano. Exámenes, tareas, clases, cuotas y feriados se leen de su propia tabla: nunca se copian aquí.
CREATE TABLE calendar_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    audience VARCHAR(8) NOT NULL DEFAULT 'ALL' CHECK (audience IN ('ALL','STAFF','COURSE','PERSONAL')),
    course_id UUID NULL,
    title VARCHAR(160) NOT NULL CHECK (btrim(title) <> ''),
    starts_at TIMESTAMPTZ NOT NULL,
    duration_minutes SMALLINT NOT NULL DEFAULT 60 CHECK (duration_minutes BETWEEN 5 AND 1440),
    url TEXT NULL CHECK (url ~ '^https://[^[:space:]]+$'),
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((audience = 'COURSE') = (course_id IS NOT NULL)),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON calendar_events (tenant_id, starts_at);
CALL app._base('calendar_events');
CREATE POLICY e_sel ON calendar_events FOR SELECT USING (tenant_id = app.tenant_id() AND (created_by = app.user_id()
    OR audience = 'ALL' OR (audience = 'STAFF' AND app.is_staff()) OR (audience = 'COURSE' AND app.in_course(course_id))));
CREATE POLICY e_ins ON calendar_events FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND created_by = app.user_id()
    AND (audience = 'PERSONAL' OR app.is_staff()));
CREATE POLICY e_upd ON calendar_events FOR UPDATE USING (tenant_id = app.tenant_id() AND (created_by = app.user_id() OR (app.role() = 'COORDINATOR' AND audience <> 'PERSONAL')))
    WITH CHECK (tenant_id = app.tenant_id() AND (audience = 'PERSONAL' OR app.is_staff()));
CREATE POLICY e_del ON calendar_events FOR DELETE USING (tenant_id = app.tenant_id() AND (created_by = app.user_id() OR (app.role() = 'COORDINATOR' AND audience <> 'PERSONAL')));
