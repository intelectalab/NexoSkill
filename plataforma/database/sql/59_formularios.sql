-- Lo que faltaba en el formulario de cada actividad: comentarios, muro con columnas, foro con su tipo, elección que no se cambia y encuesta completa.
-- Corre como nexo_owner, dentro de una migración de Laravel. Lo que ya existe sigue igual.

-- La base aceptaba menos letras que la pantalla: un mensaje largo fallaba al publicarlo
ALTER TABLE forum_topics DROP CONSTRAINT forum_topics_body_check, ADD CONSTRAINT forum_topics_body_check CHECK (length(btrim(body)) BETWEEN 1 AND 10000);
ALTER TABLE forum_posts DROP CONSTRAINT forum_posts_body_check, ADD CONSTRAINT forum_posts_body_check CHECK (length(btrim(body)) BETWEEN 1 AND 10000);
ALTER TABLE wall_posts DROP CONSTRAINT wall_posts_body_check, ADD CONSTRAINT wall_posts_body_check CHECK (length(body) <= 5000);
ALTER TABLE glossary_entries ALTER COLUMN term TYPE VARCHAR(120),
    DROP CONSTRAINT glossary_entries_meaning_check, ADD CONSTRAINT glossary_entries_meaning_check CHECK (length(btrim(meaning)) BETWEEN 1 AND 2000);

-- Un libro puede darse por terminado al leer todos sus capítulos, y cualquier elemento puede recibir comentarios
ALTER TABLE course_item_rules
    ADD COLUMN allows_comments BOOLEAN NOT NULL DEFAULT FALSE,
    DROP CONSTRAINT course_item_rules_completion_rule_check,
    ADD CONSTRAINT course_item_rules_completion_rule_check CHECK (completion_rule IN ('VIEW','MANUAL','READ','WATCH','SUBMIT','POST','PASS'));

-- ----- FORO -----
-- En uno de preguntas y respuestas, la respuesta que resolvió la duda
ALTER TABLE forum_posts ADD UNIQUE (tenant_id, id, topic_id);
ALTER TABLE forum_topics ADD COLUMN answer_id UUID NULL,
    ADD FOREIGN KEY (tenant_id, answer_id, id) REFERENCES forum_posts (tenant_id, id, topic_id) ON DELETE SET NULL (answer_id);

-- ----- MURO -----
ALTER TABLE wall_posts ADD COLUMN column_id UUID NULL;   -- una de las columnas que puso el docente

-- ----- ELECCIÓN -----
ALTER TABLE activity_sharing
    ADD COLUMN can_change BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN can_comment BOOLEAN NOT NULL DEFAULT TRUE,   -- comentarios y me gusta de un muro
    DROP CONSTRAINT activity_sharing_results_check,
    ADD CONSTRAINT activity_sharing_results_check CHECK (results IN ('AFTER','CLOSED','NEVER'));

CREATE OR REPLACE FUNCTION app.choice_vote(p_option uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE o choice_options; n integer; mine uuid;
BEGIN
  SELECT * INTO o FROM choice_options WHERE tenant_id = app.tenant_id() AND id = p_option FOR UPDATE;
  IF NOT FOUND OR app.user_id() IS NULL OR NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.tenant_id = o.tenant_id AND e.course_id = o.course_id
       AND e.student_id = app.user_id() AND e.status = 'ACTIVE') THEN RAISE EXCEPTION 'No puedes votar aquí' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT option_id INTO mine FROM choice_votes v WHERE v.tenant_id = o.tenant_id AND v.activity_id = o.activity_id AND v.user_id = app.user_id();
  IF mine IS NOT NULL AND mine <> o.id AND EXISTS (SELECT 1 FROM activity_sharing s WHERE s.tenant_id = o.tenant_id AND s.activity_id = o.activity_id AND NOT s.can_change)
  THEN RAISE EXCEPTION 'El voto no se cambia' USING ERRCODE = 'object_not_in_prerequisite_state'; END IF;
  SELECT count(*) INTO n FROM choice_votes v WHERE v.tenant_id = o.tenant_id AND v.option_id = o.id AND v.user_id <> app.user_id();
  IF o.capacity IS NOT NULL AND n >= o.capacity THEN RAISE EXCEPTION 'Esa opción ya está completa' USING ERRCODE = 'restrict_violation'; END IF;
  INSERT INTO choice_votes (tenant_id, activity_id, user_id, option_id) VALUES (o.tenant_id, o.activity_id, app.user_id(), o.id)
  ON CONFLICT (tenant_id, activity_id, user_id) DO UPDATE SET option_id = excluded.option_id, voted_at = now()
     WHERE choice_votes.option_id = excluded.option_id OR NOT EXISTS (SELECT 1 FROM activity_sharing s WHERE s.tenant_id = o.tenant_id AND s.activity_id = o.activity_id AND NOT s.can_change);
END $$;

-- ----- COMENTARIOS: de un elemento del curso o de una publicación del muro -----
CREATE TABLE item_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    item_id UUID NOT NULL,                       -- un elemento de la versión publicada
    wall_post_id UUID NULL,
    author_id UUID NOT NULL,
    body TEXT NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, wall_post_id, course_id) REFERENCES wall_posts (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON item_comments (tenant_id, item_id, created_at);
CREATE INDEX ON item_comments (tenant_id, wall_post_id) WHERE wall_post_id IS NOT NULL;
CALL app._base('item_comments');
-- El de una publicación se ve si se ve la publicación: su política se aplica dentro del EXISTS
CREATE POLICY s_sel ON item_comments FOR SELECT USING (tenant_id = app.tenant_id() AND app.in_course(course_id)
    AND (wall_post_id IS NULL OR EXISTS (SELECT 1 FROM wall_posts w WHERE w.tenant_id = item_comments.tenant_id AND w.id = wall_post_id)));
CREATE POLICY s_ins ON item_comments FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.in_course(course_id) AND author_id = app.user_id()
    AND (wall_post_id IS NULL OR EXISTS (SELECT 1 FROM wall_posts w WHERE w.tenant_id = item_comments.tenant_id AND w.id = wall_post_id AND w.activity_id = item_id)));
CREATE POLICY s_del ON item_comments FOR DELETE USING (tenant_id = app.tenant_id() AND app.in_course(course_id) AND (author_id = app.user_id() OR app.is_staff()));
REVOKE UPDATE ON item_comments FROM nexo_app;

-- ----- ENCUESTA -----
-- Una con nombre puede dejar que cada quien cambie su respuesta hasta el cierre. Una anónima no: no se sabe cuál es la suya
CREATE UNIQUE INDEX one_named_response ON survey_responses (tenant_id, activity_id, user_id) WHERE user_id IS NOT NULL;
CREATE POLICY r_upd ON survey_responses FOR UPDATE USING (tenant_id = app.tenant_id() AND app.is_system() AND user_id IS NOT NULL)
    WITH CHECK (tenant_id = app.tenant_id() AND app.is_system() AND user_id IS NOT NULL);
GRANT UPDATE (answers_json) ON survey_responses TO nexo_app;

-- Las anónimas se muestran ahora de 5 en 5
SET LOCAL ROLE nexo_platform;
UPDATE survey_responses r SET batch = n.batch FROM (
    SELECT id, (row_number() OVER (PARTITION BY tenant_id, activity_id ORDER BY batch, id) - 1) / 5 AS batch FROM survey_responses) n
 WHERE n.id = r.id AND n.batch <> r.batch;
RESET ROLE;

-- Los archivos que se piden en una pregunta
CREATE TABLE survey_files (
    tenant_id UUID NOT NULL,
    activity_id UUID NOT NULL,
    course_id UUID NOT NULL,
    file_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, file_id),
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, file_id) REFERENCES files (tenant_id, id)
);
CALL app._base('survey_files');
CREATE POLICY r_sel ON survey_files FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_staff());
CREATE POLICY r_ins ON survey_files FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());
REVOKE UPDATE, DELETE ON survey_files FROM nexo_app;

CREATE OR REPLACE FUNCTION app.files_unused(p_limit integer)
RETURNS TABLE (tenant_id uuid, id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT f.tenant_id, f.id FROM files f
   WHERE f.purpose = 'task_work' AND f.created_at < now() - interval '2 days'
     AND NOT EXISTS (SELECT 1 FROM task_submission_files t WHERE t.tenant_id = f.tenant_id AND t.file_id = f.id)
     AND NOT EXISTS (SELECT 1 FROM post_files p WHERE p.tenant_id = f.tenant_id AND p.file_id = f.id)
     AND NOT EXISTS (SELECT 1 FROM survey_files s WHERE s.tenant_id = f.tenant_id AND s.file_id = f.id)
   ORDER BY f.created_at LIMIT least(p_limit, 1000) $$;
