-- Correcciones de la revisión de seguridad
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Nadie la usaba, y leía alumnos de cualquier institución
DROP FUNCTION app.find_student_by_code(uuid, text);

-- ----- ARCHIVOS subidos para una tarea, un foro o un muro que nadie entregó ni publicó, de cualquier institución. Solo dice cuáles -----
CREATE FUNCTION app.files_unused(p_limit integer)
RETURNS TABLE (tenant_id uuid, id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT f.tenant_id, f.id FROM files f
   WHERE f.purpose = 'task_work' AND f.created_at < now() - interval '2 days'
     AND NOT EXISTS (SELECT 1 FROM task_submission_files t WHERE t.tenant_id = f.tenant_id AND t.file_id = f.id)
     AND NOT EXISTS (SELECT 1 FROM post_files p WHERE p.tenant_id = f.tenant_id AND p.file_id = f.id)
   ORDER BY f.created_at LIMIT least(p_limit, 1000) $$;

-- Quien lleva más tiempo esperando va primero: una tanda llena de intentos con problemas no retrasa a otra institución
CREATE OR REPLACE FUNCTION app.quizzes_due(p_limit integer)
RETURNS TABLE (tenant_id uuid, id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  (SELECT s.tenant_id, s.id FROM submissions s
    WHERE s.mode = 'QUIZ' AND s.status = 'IN_PROGRESS' AND s.expires_at < now() - interval '5 seconds' ORDER BY s.expires_at LIMIT least(p_limit, 500))
  UNION ALL
  -- Al azar: si varios fallan siempre, no tapan a los demás
  (SELECT s.tenant_id, s.id FROM submissions s
    WHERE s.mode = 'QUIZ' AND s.status = 'IN_REVIEW'
      AND EXISTS (SELECT 1 FROM submission_items i WHERE i.tenant_id = s.tenant_id AND i.submission_id = s.id AND i.points_obtained IS NULL
                     AND NOT EXISTS (SELECT 1 FROM manual_reviews r WHERE r.tenant_id = i.tenant_id AND r.submission_item_id = i.id))
    ORDER BY random() LIMIT least(p_limit, 500)) $$;

-- Una encuesta anónima se muestra de 3 en 3: si no, quien mira antes y después de que responda Ana sabe qué respondió
ALTER TABLE survey_responses ADD COLUMN batch INTEGER NOT NULL DEFAULT 0;

GRANT CREATE ON SCHEMA app TO nexo_platform;
REVOKE ALL ON FUNCTION app.files_unused(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.files_unused(integer) TO nexo_app;
ALTER FUNCTION app.files_unused(integer) OWNER TO nexo_platform;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
