-- Practicar un tema sin estar en un curso: la institución elige qué categorías del banco general quedan abiertas.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Apagada al principio: el banco general puede tener las preguntas de un examen. Cada categoría lleva la suya.
ALTER TABLE skills ADD COLUMN practice_open BOOLEAN NOT NULL DEFAULT FALSE;

-- Se suma a las reglas que ya tiene la tabla: quien no es del personal lee las abiertas y las de sus cursos
CREATE POLICY open_only ON skills AS RESTRICTIVE FOR SELECT TO nexo_app USING (
    app.is_staff() OR practice_open
    OR EXISTS (SELECT 1 FROM question_banks b WHERE b.tenant_id = skills.tenant_id AND b.id = skills.bank_id AND b.course_id IS NOT NULL));

-- La prueba de nivel también se rinde sobre un tema suelto: de una categoría de cursos o de un tema, nunca de los dos
ALTER TABLE placement_results
    ALTER COLUMN category DROP NOT NULL,
    ADD COLUMN skill_id UUID NULL,
    ADD COLUMN level SMALLINT NULL CHECK (level BETWEEN 1 AND 5),   -- por cuál empezar en ese tema
    ADD CHECK (num_nonnulls(category, skill_id) = 1),
    ADD FOREIGN KEY (tenant_id, skill_id) REFERENCES skills (tenant_id, id) ON DELETE CASCADE;
CREATE UNIQUE INDEX one_open_topic_placement ON placement_results (tenant_id, user_id, skill_id) WHERE finished_at IS NULL AND skill_id IS NOT NULL;
CREATE INDEX ON placement_results (tenant_id, skill_id) WHERE skill_id IS NOT NULL;
