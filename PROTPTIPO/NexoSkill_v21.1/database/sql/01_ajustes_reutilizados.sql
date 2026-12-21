-- ============================================================================
-- 01 · AJUSTES SOBRE LAS TABLAS REUTILIZADAS DE CAPACITA360
-- ============================================================================
SET ROLE nexo_owner;

-- El motor de preguntas de este proyecto reemplaza al del módulo Academic.
-- Tareas, encuestas y SCORM de ese módulo se conservan.
DROP TABLE quiz_attempt_grants, quiz_answers, quiz_attempts, quiz_questions, quizzes, questions, question_banks CASCADE;

-- Destino de las claves compuestas: impiden enlazar filas de dos instituciones.
ALTER TABLE users             ADD UNIQUE (tenant_id, id);
ALTER TABLE courses           ADD UNIQUE (tenant_id, id);
ALTER TABLE files             ADD UNIQUE (tenant_id, id);
ALTER TABLE course_activities ADD UNIQUE (tenant_id, id);
ALTER TABLE orders            ADD UNIQUE (tenant_id, id);
ALTER TABLE order_items       ADD UNIQUE (tenant_id, id);

-- El correo deja de ser obligatorio: un niño o un escolar entra con código.
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;

RESET ROLE;
