-- Subcategorías de un solo nivel («Ciencias › Química») y unir dos categorías en una.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- UNA CATEGORÍA DENTRO DE OTRA -----
-- Las que ya existen quedan como están: ninguna dentro de otra
ALTER TABLE course_categories
    ADD COLUMN parent_id UUID NULL,
    ADD CONSTRAINT course_categories_not_itself CHECK (parent_id <> id),
    -- Sin CASCADE: la que tiene otras dentro no se elimina en silencio
    ADD CONSTRAINT course_categories_parent_fkey FOREIGN KEY (tenant_id, parent_id) REFERENCES course_categories (tenant_id, id);
CREATE INDEX ON course_categories (tenant_id, parent_id) WHERE parent_id IS NOT NULL;

CREATE FUNCTION app.one_level_of_categories() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_parent UUID;
BEGIN
  -- Con la madre reservada: dos personas a la vez no arman un tercer nivel
  SELECT parent_id INTO v_parent FROM public.course_categories WHERE tenant_id = NEW.tenant_id AND id = NEW.parent_id FOR UPDATE;
  IF v_parent IS NOT NULL OR EXISTS (SELECT 1 FROM public.course_categories WHERE tenant_id = NEW.tenant_id AND parent_id = NEW.id) THEN
    RAISE EXCEPTION 'CATEGORY_TOO_DEEP' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER one_level BEFORE INSERT OR UPDATE OF parent_id ON course_categories FOR EACH ROW WHEN (NEW.parent_id IS NOT NULL) EXECUTE FUNCTION app.one_level_of_categories();

-- ----- LO QUE SE VENDE POR CATEGORÍA: elegir la madre incluye los cursos de las de adentro -----
-- Pone el curso en los planes y paquetes de su categoría y de la que la contiene, y lo saca de los que ya no le tocan.
-- Lo elegido curso por curso no se toca
CREATE FUNCTION app.sell_by_category(p_course UUID) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE was TEXT := current_setting('app.user_role', true); c RECORD; v_in UUID[];
BEGIN
  -- Quien publica puede ser un docente, que no toca las ventas
  PERFORM set_config('app.user_role', 'SYSTEM', true);
  SELECT tenant_id, category, status, published_version_id INTO c FROM courses WHERE tenant_id = app.tenant_id() AND id = p_course;
  IF FOUND THEN
    IF c.status <> 'ARCHIVED' THEN
      SELECT array_remove(ARRAY[id, parent_id], NULL) INTO v_in FROM course_categories WHERE tenant_id = c.tenant_id AND name = c.category;
    END IF;
    v_in := COALESCE(v_in, '{}');
    DELETE FROM sales_plan_courses WHERE tenant_id = c.tenant_id AND course_id = p_course AND category_id IS NOT NULL AND category_id <> ALL (v_in);
    DELETE FROM course_bundle_items WHERE tenant_id = c.tenant_id AND course_id = p_course AND category_id IS NOT NULL AND category_id <> ALL (v_in);
    IF c.status = 'PUBLISHED' AND c.published_version_id IS NOT NULL THEN
      INSERT INTO sales_plan_courses (tenant_id, plan_id, course_id, category_id)
      SELECT tenant_id, plan_id, p_course, category_id FROM sales_scopes WHERE tenant_id = c.tenant_id AND category_id = ANY (v_in) AND plan_id IS NOT NULL ON CONFLICT DO NOTHING;
      INSERT INTO course_bundle_items (tenant_id, bundle_id, course_id, category_id)
      SELECT tenant_id, bundle_id, p_course, category_id FROM sales_scopes WHERE tenant_id = c.tenant_id AND category_id = ANY (v_in) AND bundle_id IS NOT NULL ON CONFLICT DO NOTHING;
    END IF;
  END IF;
  PERFORM set_config('app.user_role', COALESCE(was, ''), true);
END $$;
REVOKE ALL ON FUNCTION app.sell_by_category(UUID) FROM PUBLIC;

-- Al publicar un curso o cambiarlo de categoría: el mismo disparador de antes
CREATE OR REPLACE FUNCTION app.follow_category() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.sell_by_category(NEW.id);
  RETURN NULL;
END $$;

-- Al poner una categoría dentro de otra, o sacarla: sus cursos siguen a la que la contiene
CREATE FUNCTION app.follow_parent_category() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.sell_by_category(id) FROM courses WHERE tenant_id = NEW.tenant_id AND category = NEW.name;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION app.follow_parent_category() FROM PUBLIC;
CREATE TRIGGER follow_parent AFTER UPDATE OF parent_id ON course_categories FOR EACH ROW WHEN (OLD.parent_id IS DISTINCT FROM NEW.parent_id) EXECUTE FUNCTION app.follow_parent_category();

-- ----- LO QUE SE DIRIGE A UNA CATEGORÍA: también a quien lleva un curso de las de adentro -----
CREATE OR REPLACE FUNCTION app.in_category(k uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT app.is_staff() OR EXISTS (SELECT 1 FROM public.course_categories g
      JOIN public.courses c ON c.tenant_id = g.tenant_id AND c.category = g.name
      JOIN public.enrollments e ON e.tenant_id = c.tenant_id AND e.course_id = c.id AND e.status = 'ACTIVE'
     WHERE g.tenant_id = app.tenant_id() AND (g.id = k OR g.parent_id = k) AND (e.student_id = app.user_id() OR (app.role() = 'PARENT' AND app.can_see_user(e.student_id)))) $$;

-- ----- QUÉ APUNTA A UNA CATEGORÍA: para decirlo antes de unirla o de moverla -----
CREATE FUNCTION app.category_uses(k uuid) RETURNS json LANGUAGE sql STABLE AS $$
  SELECT json_build_object(
    'plans', (SELECT count(*) FROM public.sales_scopes s WHERE s.tenant_id = app.tenant_id() AND s.category_id = k AND s.plan_id IS NOT NULL),
    'bundles', (SELECT count(*) FROM public.sales_scopes s WHERE s.tenant_id = app.tenant_id() AND s.category_id = k AND s.bundle_id IS NOT NULL),
    'announcements', (SELECT count(*) FROM public.announcements a WHERE a.tenant_id = app.tenant_id() AND a.category_id = k),
    'popups', (SELECT count(*) FROM public.popups p WHERE p.tenant_id = app.tenant_id() AND p.category_id = k),
    'words', (SELECT count(*) FROM public.ai_word_lists w WHERE w.tenant_id = app.tenant_id() AND w.category_id = k),
    'interests', (SELECT count(*) FROM public.own_choice_categories o WHERE o.tenant_id = app.tenant_id() AND o.category_id = k),
    'tests', (SELECT count(*) FROM public.placement_results r JOIN public.course_categories g ON g.tenant_id = r.tenant_id AND g.name = r.category
               WHERE r.tenant_id = app.tenant_id() AND g.id = k)) $$;

-- ----- UNIR: todo lo de una pasa a la otra y la primera desaparece -----
-- Una tabla nueva que apunte a course_categories se agrega aquí: si no, unir falla con su clave foránea y no se pierde nada
CREATE FUNCTION app.merge_categories(p_from UUID, p_to UUID) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE was TEXT := current_setting('app.user_role', true); t UUID := app.tenant_id(); a RECORD; b RECORD; v_words JSONB;
BEGIN
  IF app.role() IS DISTINCT FROM 'COORDINATOR' THEN
    RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM 1 FROM course_categories WHERE tenant_id = t AND id IN (p_from, p_to) ORDER BY id FOR UPDATE;
  SELECT id, name, parent_id INTO a FROM course_categories WHERE tenant_id = t AND id = p_from;
  SELECT id, name, parent_id INTO b FROM course_categories WHERE tenant_id = t AND id = p_to;
  IF a.id IS NULL OR b.id IS NULL OR a.id = b.id THEN
    RAISE EXCEPTION 'CATEGORY_GONE' USING ERRCODE = 'no_data_found';
  END IF;
  IF b.parent_id IS NOT NULL AND EXISTS (SELECT 1 FROM course_categories WHERE tenant_id = t AND parent_id = a.id) THEN
    RAISE EXCEPTION 'CATEGORY_TOO_DEEP' USING ERRCODE = 'check_violation';
  END IF;

  -- Las palabras que la IA no toca las escribe solo la administración: van antes de cambiar de rol
  SELECT jsonb_agg(DISTINCT w) INTO v_words FROM ai_word_lists l, jsonb_array_elements(l.words_json) AS w WHERE l.tenant_id = t AND l.category_id IN (a.id, b.id);
  IF jsonb_array_length(v_words) > 300 THEN
    RAISE EXCEPTION 'TOO_MANY_WORDS' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM ai_word_lists WHERE tenant_id = t AND category_id = b.id) THEN
    UPDATE ai_word_lists SET words_json = v_words WHERE tenant_id = t AND category_id = b.id;
    DELETE FROM ai_word_lists WHERE tenant_id = t AND category_id = a.id;
  ELSE
    UPDATE ai_word_lists SET category_id = b.id WHERE tenant_id = t AND category_id = a.id;
  END IF;

  PERFORM set_config('app.user_role', 'SYSTEM', true);
  -- Lo que se vendía por la categoría que la contenía sigue en venta, curso por curso, aunque la nueva no esté en ella
  IF a.parent_id IS NOT NULL AND a.parent_id <> b.id AND a.parent_id IS DISTINCT FROM b.parent_id THEN
    UPDATE sales_plan_courses SET category_id = NULL WHERE tenant_id = t AND category_id = a.parent_id AND course_id IN (SELECT id FROM courses WHERE tenant_id = t AND category = a.name);
    UPDATE course_bundle_items SET category_id = NULL WHERE tenant_id = t AND category_id = a.parent_id AND course_id IN (SELECT id FROM courses WHERE tenant_id = t AND category = a.name);
  END IF;
  UPDATE sales_plan_courses SET category_id = b.id WHERE tenant_id = t AND category_id = a.id;
  UPDATE course_bundle_items SET category_id = b.id WHERE tenant_id = t AND category_id = a.id;
  INSERT INTO sales_scopes (tenant_id, category_id, plan_id, bundle_id) SELECT tenant_id, b.id, plan_id, bundle_id FROM sales_scopes WHERE tenant_id = t AND category_id = a.id ON CONFLICT DO NOTHING;
  DELETE FROM sales_scopes WHERE tenant_id = t AND category_id = a.id;

  UPDATE announcements SET category_id = b.id WHERE tenant_id = t AND category_id = a.id;
  UPDATE popups SET category_id = b.id WHERE tenant_id = t AND category_id = a.id;
  INSERT INTO own_choice_categories (tenant_id, field_id, choice, category_id) SELECT tenant_id, field_id, choice, b.id FROM own_choice_categories WHERE tenant_id = t AND category_id = a.id ON CONFLICT DO NOTHING;
  DELETE FROM own_choice_categories WHERE tenant_id = t AND category_id = a.id;
  -- Dos pruebas de nivel sin terminar de la misma persona: sigue la de la categoría que queda
  DELETE FROM placement_results p WHERE p.tenant_id = t AND p.category = a.name AND p.finished_at IS NULL
      AND EXISTS (SELECT 1 FROM placement_results q WHERE q.tenant_id = t AND q.user_id = p.user_id AND q.category = b.name AND q.finished_at IS NULL);
  UPDATE placement_results SET category = b.name WHERE tenant_id = t AND category = a.name;

  UPDATE course_categories SET parent_id = b.id WHERE tenant_id = t AND parent_id = a.id;
  UPDATE courses SET category = b.name WHERE tenant_id = t AND category = a.name;
  -- Los que ya estaban en la que queda entran en los planes y paquetes que trajo la otra
  PERFORM app.sell_by_category(c.id) FROM courses c JOIN course_categories k ON k.tenant_id = c.tenant_id AND k.name = c.category WHERE c.tenant_id = t AND (k.id = b.id OR k.parent_id = b.id);
  DELETE FROM course_categories WHERE tenant_id = t AND id = a.id;
  PERFORM set_config('app.user_role', COALESCE(was, ''), true);
END $$;
REVOKE ALL ON FUNCTION app.merge_categories(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.merge_categories(UUID, UUID) TO nexo_app;
