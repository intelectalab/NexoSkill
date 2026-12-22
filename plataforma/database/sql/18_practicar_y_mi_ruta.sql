-- Practicar y Mi ruta: cinco niveles por tema, errores por repasar y días de práctica.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- LO QUE NO SE PRACTICA -----
-- El docente reserva una pregunta para evaluar. Una que ya está en un cuestionario tampoco aparece, sin marcarla.
ALTER TABLE questions ADD COLUMN exam_only BOOLEAN NOT NULL DEFAULT FALSE;

-- ----- MI RUTA -----
-- Los temas de sus cursos entran solos; aquí van los que el alumno agrega del banco general.
-- El estado de un tema no se guarda dos veces: sale siempre de skill_mastery.
DROP FUNCTION app.depth_requests();
ALTER TABLE student_path_items
    DROP COLUMN path_id, DROP COLUMN depth_status, DROP COLUMN need_depth_source, DROP COLUMN marked_for_depth_at,
    DROP COLUMN student_note, DROP COLUMN priority_order, DROP COLUMN id;
ALTER TABLE student_path_items RENAME COLUMN updated_at TO added_at;
ALTER TABLE student_path_items
    ADD PRIMARY KEY (tenant_id, user_id, skill_id),
    DROP CONSTRAINT student_path_items_tenant_id_skill_id_fkey,
    ADD FOREIGN KEY (tenant_id, user_id) REFERENCES learner_profiles (tenant_id, user_id),
    ADD FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id) ON DELETE CASCADE;
CREATE INDEX ON student_path_items (tenant_id, skill_id);
DROP TABLE student_learning_paths;
DELETE FROM app.managed_tables WHERE name = 'student_learning_paths';

-- ----- DOMINIO POR NIVEL -----
-- Un nivel se domina con dos aciertos seguidos a la primera. Un error lo deja por repasar.
ALTER TABLE skill_mastery
    DROP COLUMN mastery_pct, DROP COLUMN correct_days,
    DROP CONSTRAINT skill_mastery_pkey,
    DROP CONSTRAINT skill_mastery_tenant_id_skill_id_fkey,
    ADD COLUMN level SMALLINT NOT NULL CHECK (level BETWEEN 1 AND 5),
    ADD COLUMN state VARCHAR(8) NOT NULL DEFAULT 'STARTED' CHECK (state IN ('STARTED','REVIEW','MASTERED')),
    ADD COLUMN clean_streak SMALLINT NOT NULL DEFAULT 0 CHECK (clean_streak >= 0),
    ADD PRIMARY KEY (tenant_id, user_id, skill_id, level),
    ADD FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id) ON DELETE CASCADE;

-- ----- DÍAS DE PRÁCTICA -----
-- La racha se cuenta desde aquí: guardarla aparte daría dos respuestas distintas.
ALTER TABLE learner_profiles DROP COLUMN streak_days;
ALTER TABLE daily_activity DROP COLUMN minutes_active, DROP COLUMN goal_met;

-- ----- LA PRÁCTICA ES UN INTENTO MÁS -----
ALTER TABLE submissions
    ADD COLUMN level SMALLINT NULL CHECK (level BETWEEN 1 AND 5),
    ADD CHECK (mode <> 'PRACTICE' OR level IS NOT NULL),
    DROP CONSTRAINT submissions_tenant_id_skill_id_fkey,
    -- Si se borra el tema, el intento queda
    ADD FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id) ON DELETE SET NULL (skill_id);
-- Quien vuelve sigue la práctica que dejó, también con dos pestañas a la vez
CREATE UNIQUE INDEX one_open_practice ON submissions (tenant_id, user_id, skill_id, level) WHERE mode = 'PRACTICE' AND status = 'IN_PROGRESS';
CREATE UNIQUE INDEX one_open_drill ON submissions (tenant_id, user_id) WHERE mode = 'ERROR_DRILL' AND status = 'IN_PROGRESS';
CREATE INDEX ON submission_items (tenant_id, user_id, question_version_id);
