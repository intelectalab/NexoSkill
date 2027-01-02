-- La asistencia, junta para los reportes, y como una columna más del libro de notas.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- NULL = no cuenta, que es como nace y como quedan todos los cursos de antes.
-- {"weight": 10, "group": uuid|null, "present": 100, "late": 50, "absent": 0}: la justificada no lleva valor, sale de la cuenta
ALTER TABLE courses ADD COLUMN attendance_grading JSONB NULL CHECK (attendance_grading IS NULL OR jsonb_typeof(attendance_grading) = 'object');

-- Las marcas de las sesiones que ya terminaron: las pasadas a mano sin hora, y las programadas cuya hora de cierre pasó.
-- Un solo lugar dice cuáles cuentan, para que los reportes y la nota den lo mismo. Lee con los permisos de quien consulta.
CREATE VIEW attendance_record WITH (security_invoker = true) AS
  SELECT m.tenant_id, m.course_id, m.sheet_id, m.student_id, m.status, s.held_on, s.title, s.created_at, e.id IS NOT NULL AS enrolled
    FROM attendance_marks m
    JOIN attendance_sheets s ON s.tenant_id = m.tenant_id AND s.id = m.sheet_id AND s.course_id = m.course_id
    LEFT JOIN enrollments e ON e.tenant_id = m.tenant_id AND e.course_id = m.course_id AND e.student_id = m.student_id AND e.status = 'ACTIVE'
   WHERE s.closes_at IS NULL OR s.closes_at <= now();
GRANT SELECT ON attendance_record TO nexo_app;
