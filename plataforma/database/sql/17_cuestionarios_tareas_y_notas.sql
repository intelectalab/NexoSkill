-- Cuestionarios, tareas y notas del curso.
-- Un cuestionario o una tarea es un elemento más de la sección: vive en course_activities, con su peso en la nota,
-- y su configuración en assessments o tasks con el mismo id.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- EL BORRADOR ES DEL PERSONAL: el alumno lee la configuración de la versión publicada -----
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['assessments','tasks','grade_groups'] LOOP
    EXECUTE format('DROP POLICY t_sel ON %I', t);
    EXECUTE format('CREATE POLICY t_sel ON %I FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_staff())', t);
  END LOOP;
END $$;

-- Un cuestionario quitado del borrador puede seguir publicado: su fila se conserva, sin sección, y los alumnos lo rinden
-- hasta que se publique de nuevo.
ALTER TABLE course_activities ALTER COLUMN section_id DROP NOT NULL;

-- Todo lo que va dentro de una sección, venga de donde venga. Las dos tablas comparten el orden.
CREATE VIEW course_items WITH (security_invoker = true) AS
  SELECT tenant_id, id, course_id, section_id, type, title, position, false AS is_activity FROM course_resources
  UNION ALL
  SELECT tenant_id, id, course_id, section_id, type, title, position, true FROM course_activities WHERE section_id IS NOT NULL;
GRANT SELECT ON course_items TO nexo_app;

-- ----- CUESTIONARIO: sus preguntas pueden venir de varios bancos y tener distinto nivel -----
ALTER TABLE assessments
    ALTER COLUMN bank_id DROP NOT NULL,
    ALTER COLUMN complexity_level DROP NOT NULL,
    -- Cuándo ve las respuestas correctas: al entregar su último intento, cuando cierre, o nunca. La nota la ve siempre
    DROP COLUMN review_json,
    ADD COLUMN show_answers VARCHAR(5) NOT NULL DEFAULT 'END' CHECK (show_answers IN ('END','CLOSE','NEVER'));

-- ----- TAREA: cómo se entrega -----
ALTER TABLE tasks
    ADD COLUMN allow_file BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN allow_text BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN accept_late BOOLEAN NOT NULL DEFAULT TRUE,
    ADD CHECK (allow_file OR allow_text);

-- ----- Una nota cambiada a mano guarda cuál había -----
ALTER TABLE gradebook_overrides ADD COLUMN previous_percent NUMERIC(5,2) NULL CHECK (previous_percent BETWEEN 0 AND 100);

-- ----- ESCALA: toda institución nace con una -----
CREATE FUNCTION app.create_default_scale() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO grade_scales (tenant_id, name, kind, max_score, decimals, pass_percent, is_default) VALUES (NEW.id, 'Sobre 20', 'POINTS', 20, 1, 52.5, true);
  RETURN NEW;
END $$;
CREATE TRIGGER tenants_default_scale AFTER INSERT ON tenants FOR EACH ROW EXECUTE FUNCTION app.create_default_scale();

SELECT set_config('app.bypass_rls', 'on', true);
INSERT INTO grade_scales (tenant_id, name, kind, max_score, decimals, pass_percent, is_default)
SELECT t.id, 'Sobre 20', 'POINTS', 20, 1, 52.5, true FROM tenants t
 WHERE NOT EXISTS (SELECT 1 FROM grade_scales s WHERE s.tenant_id = t.id);

-- ----- INTENTOS que el servidor tiene que cerrar o terminar de corregir, de cualquier institución. Solo dice cuáles -----
CREATE FUNCTION app.quizzes_due(p_limit integer)
RETURNS TABLE (tenant_id uuid, id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  (SELECT s.tenant_id, s.id FROM submissions s
    WHERE s.mode = 'QUIZ' AND s.status = 'IN_PROGRESS' AND s.expires_at < now() - interval '5 seconds' ORDER BY s.expires_at LIMIT least(p_limit, 500))
  UNION ALL
  -- Entregado, pero el servicio de matemática no respondió: falta un puntaje que no espera al docente
  (SELECT DISTINCT s.tenant_id, s.id FROM submissions s JOIN submission_items i ON i.tenant_id = s.tenant_id AND i.submission_id = s.id
    WHERE s.mode = 'QUIZ' AND s.status = 'IN_REVIEW' AND i.points_obtained IS NULL
      AND NOT EXISTS (SELECT 1 FROM manual_reviews r WHERE r.tenant_id = i.tenant_id AND r.submission_item_id = i.id) LIMIT least(p_limit, 500)) $$;
CREATE INDEX submissions_in_review ON submissions (tenant_id, course_id) WHERE status = 'IN_REVIEW';

GRANT CREATE ON SCHEMA app TO nexo_platform;
REVOKE ALL ON FUNCTION app.quizzes_due(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.quizzes_due(integer) TO nexo_app;
ALTER FUNCTION app.quizzes_due(integer) OWNER TO nexo_platform;
ALTER FUNCTION app.create_default_scale() OWNER TO nexo_platform;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
