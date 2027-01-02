-- Una sesión programada cuenta cuando el servidor ya la cerró, y no desde su hora: entre una cosa y otra faltan las faltas,
-- y el porcentaje saldría alto. La que pasa el docente no espera: la completa él.
-- La que cerró sin que nadie marcara no tiene marcas, así que no aparece ni cuenta como sesión.
-- Corre como nexo_owner, dentro de una migración de Laravel.
CREATE OR REPLACE VIEW attendance_record WITH (security_invoker = true) AS
  SELECT m.tenant_id, m.course_id, m.sheet_id, m.student_id, m.status, s.held_on, s.title, s.created_at, e.id IS NOT NULL AS enrolled
    FROM attendance_marks m
    JOIN attendance_sheets s ON s.tenant_id = m.tenant_id AND s.id = m.sheet_id AND s.course_id = m.course_id
    LEFT JOIN enrollments e ON e.tenant_id = m.tenant_id AND e.course_id = m.course_id AND e.student_id = m.student_id AND e.status = 'ACTIVE'
   WHERE s.closes_at IS NULL OR (s.closes_at <= now() AND (s.closed_at IS NOT NULL OR s.mode = 'TEACHER'));
