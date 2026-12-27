-- Glosario con una imagen y una categoría por palabra.
-- Corre como nexo_owner, dentro de una migración de Laravel.

ALTER TABLE glossary_entries
    ADD COLUMN category VARCHAR(60) NULL CHECK (length(btrim(category)) > 0),   -- una de las que puso el docente
    ADD UNIQUE (tenant_id, id, course_id);

ALTER TABLE post_files
    ADD COLUMN glossary_entry_id UUID NULL,
    ADD FOREIGN KEY (tenant_id, glossary_entry_id, course_id) REFERENCES glossary_entries (tenant_id, id, course_id) ON DELETE CASCADE,
    ADD UNIQUE (tenant_id, glossary_entry_id, position),
    DROP CONSTRAINT post_files_check,
    ADD CONSTRAINT post_files_owner_check CHECK (num_nonnulls(topic_id, wall_post_id, glossary_entry_id) = 1),
    ADD CONSTRAINT glossary_one_image CHECK (glossary_entry_id IS NULL OR position = 0);

DROP POLICY s_sel ON post_files;
-- El archivo se ve si se ve su publicación: las políticas de esas tablas se aplican dentro del EXISTS
CREATE POLICY s_sel ON post_files FOR SELECT USING (tenant_id = app.tenant_id() AND app.in_course(course_id) AND (
    EXISTS (SELECT 1 FROM wall_posts w WHERE w.tenant_id = post_files.tenant_id AND w.id = wall_post_id)
    OR EXISTS (SELECT 1 FROM forum_topics f WHERE f.tenant_id = post_files.tenant_id AND f.id = topic_id)
    OR EXISTS (SELECT 1 FROM glossary_entries g WHERE g.tenant_id = post_files.tenant_id AND g.id = glossary_entry_id)));

CREATE OR REPLACE FUNCTION app.sharing_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s activity_sharing; a uuid; w uuid;
BEGIN
  IF app.is_staff() THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'post_files' THEN
    IF NEW.topic_id IS NOT NULL THEN SELECT activity_id, author_id INTO a, w FROM forum_topics WHERE tenant_id = NEW.tenant_id AND id = NEW.topic_id;
    ELSIF NEW.glossary_entry_id IS NOT NULL THEN SELECT activity_id, author_id INTO a, w FROM glossary_entries WHERE tenant_id = NEW.tenant_id AND id = NEW.glossary_entry_id;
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
