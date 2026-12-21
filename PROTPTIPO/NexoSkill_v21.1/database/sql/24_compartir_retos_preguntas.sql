-- ============================================================================
-- 24 · COMPARTIR EN EL CURSO, RECURSOS Y ACTIVIDADES NUEVAS, Y RETOS (docs/27)
-- Si ya aplicaste la v20, ejecuta únicamente este archivo.
-- ============================================================================
SET ROLE nexo_owner;

-- ---------------------------------------------------------------------------
-- RECURSOS NUEVOS: LABEL (texto a la vista), FOLDER, AUDIO y BOOK. Viven en course_resources, como los demás
-- ---------------------------------------------------------------------------
ALTER TABLE course_resources ADD CONSTRAINT course_resources_type_check
  CHECK (type IN ('VIDEO','DOCUMENT','TEXT','LINK','SCORM','LABEL','FOLDER','AUDIO','BOOK')) NOT VALID;   -- NOT VALID: no toca filas antiguas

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

-- ---------------------------------------------------------------------------
-- ACTIVIDADES NUEVAS: CHOICE (elección), GLOSSARY y WALL (muro)
-- ---------------------------------------------------------------------------
ALTER TABLE course_activities DROP CONSTRAINT course_activities_type_check, ADD CONSTRAINT course_activities_type_check
  CHECK (type IN ('QUIZ','TASK','SURVEY','SCORM','FORUM','INTERACTIVE','PRACTICE','LIVE','VIDEO','CERTIFICATE','KID_GAME','CHOICE','GLOSSARY','WALL'));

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

-- ---------------------------------------------------------------------------
-- RETOS: metas cortas con premio. Los puntos muestran avance; no se compran ni se canjean
-- ---------------------------------------------------------------------------
ALTER TABLE reward_ledger DROP CONSTRAINT reward_ledger_source_type_check, ADD CONSTRAINT reward_ledger_source_type_check
  CHECK (source_type IN ('DAILY_PRACTICE','ASSESSMENT_PRIZE','BADGE','DUEL','LIVE_ARENA','LEAGUE','SPEND','ADJUSTMENT','CHALLENGE'));

CREATE TABLE challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    title VARCHAR(50) NOT NULL CHECK (length(btrim(title)) > 0),
    description VARCHAR(120) NOT NULL DEFAULT '',
    complexity_level SMALLINT NOT NULL CHECK (complexity_level BETWEEN 1 AND 5),
    question_count SMALLINT NOT NULL CHECK (question_count BETWEEN 3 AND 20),
    goal_percent SMALLINT NOT NULL CHECK (goal_percent BETWEEN 10 AND 100),
    minutes SMALLINT NULL CHECK (minutes BETWEEN 1 AND 60),     -- vacío = sin límite
    points SMALLINT NOT NULL CHECK (points BETWEEN 0 AND 500),
    badge_id UUID NOT NULL,
    status VARCHAR(9) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
    created_by UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, badge_id) REFERENCES badges (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CALL app.rls_tenant('challenges');

CREATE TABLE challenge_skills (
    tenant_id UUID NOT NULL,
    challenge_id UUID NOT NULL,
    skill_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, challenge_id, skill_id),
    FOREIGN KEY (tenant_id, challenge_id) REFERENCES challenges (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id)
);
CALL app.rls_tenant('challenge_skills');

CREATE TABLE challenge_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    challenge_id UUID NOT NULL,
    user_id UUID NOT NULL,
    submission_id UUID NULL,                                   -- las preguntas y respuestas viven en submissions
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ NULL,
    percent NUMERIC(5,2) NULL CHECK (percent BETWEEN 0 AND 100),
    UNIQUE (tenant_id, id),
    CHECK ((finished_at IS NULL) = (percent IS NULL)),
    FOREIGN KEY (tenant_id, challenge_id) REFERENCES challenges (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, submission_id) REFERENCES submissions (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id)
);
CREATE INDEX ON challenge_attempts (tenant_id, user_id, challenge_id);
CALL app.rls_result('challenge_attempts');

-- Cerrar un intento y entregar el premio es un solo acto. La primera vez que llega a la meta, gana; repetir no suma.
CREATE FUNCTION app.challenge_finish(p_attempt uuid, p_percent numeric) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE a challenge_attempts; c challenges; n integer := 0;
BEGIN
  SELECT * INTO a FROM challenge_attempts WHERE tenant_id = app.tenant_id() AND id = p_attempt FOR UPDATE;
  IF NOT FOUND OR NOT app.is_system() THEN RAISE EXCEPTION 'No se puede cerrar ese intento' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT * INTO c FROM challenges WHERE tenant_id = a.tenant_id AND id = a.challenge_id;
  IF a.finished_at IS NOT NULL THEN RETURN false; END IF;
  -- pasado el tiempo, más 15 segundos de tolerancia de red, el intento cierra sin premio
  IF c.minutes IS NOT NULL AND now() > a.started_at + make_interval(mins => c.minutes, secs => 15) THEN p_percent := 0; END IF;
  UPDATE challenge_attempts SET finished_at = now(), percent = p_percent WHERE id = a.id;
  IF p_percent < c.goal_percent THEN RETURN false; END IF;
  INSERT INTO user_badges (tenant_id, user_id, badge_id) VALUES (a.tenant_id, a.user_id, c.badge_id) ON CONFLICT DO NOTHING;
  IF c.points > 0 THEN
    INSERT INTO reward_ledger (tenant_id, user_id, currency, amount, source_type, source_key)
      VALUES (a.tenant_id, a.user_id, 'XP', c.points, 'CHALLENGE', c.id::text) ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
  ELSE SELECT (count(*) = 1)::int INTO n FROM challenge_attempts x WHERE x.tenant_id = a.tenant_id AND x.challenge_id = c.id AND x.user_id = a.user_id AND x.percent >= c.goal_percent;
  END IF;
  RETURN n > 0;
END $$;

-- Lo que el grupo marcó por profundizar, para el panel del docente. Las notas las lee con su nombre en la ficha del alumno
CREATE FUNCTION app.depth_requests() RETURNS TABLE (skill_id uuid, people bigint) LANGUAGE sql STABLE AS $$
  SELECT i.skill_id, count(DISTINCT i.user_id) FROM student_path_items i
   WHERE i.tenant_id = app.tenant_id() AND app.is_staff() AND i.depth_status = 'NEED_DEPTH' GROUP BY 1 $$;

RESET ROLE; SET ROLE nexo_platform;
UPDATE question_kinds SET has_builder = TRUE WHERE code IN ('single','tf','multi','match','order','drag_words','essay','numeric','short_text','parametric_num');
RESET ROLE;
GRANT CREATE ON SCHEMA app TO nexo_platform;
DO $$ DECLARE f regprocedure; BEGIN
  FOREACH f IN ARRAY ARRAY['app.choice_vote(uuid)','app.choice_results(uuid)']::regprocedure[] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO nexo_app', f);
    EXECUTE format('ALTER FUNCTION %s OWNER TO nexo_platform', f);
  END LOOP; END $$;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
