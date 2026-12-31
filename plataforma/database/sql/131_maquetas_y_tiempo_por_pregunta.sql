-- Cómo se ven las preguntas de un cuestionario y cuánto tiempo hay para cada una.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Los que ya existen se siguen viendo igual: la maqueta la decide el contenido, con el estilo de siempre y sin tiempo por pregunta
ALTER TABLE assessments
    ADD COLUMN layout VARCHAR(5) NOT NULL DEFAULT 'AUTO' CHECK (layout IN ('AUTO','TILES','GRID','LIST')),
    ADD COLUMN style VARCHAR(7) NOT NULL DEFAULT 'PLAIN' CHECK (style IN ('PLAIN','VIVID','INTENSE')),
    ADD COLUMN question_seconds SMALLINT NULL CHECK (question_seconds BETWEEN 5 AND 3600);

-- Desde cuándo está en la página en la que va. El reloj es del servidor: recargar no da más tiempo
ALTER TABLE submissions ADD COLUMN page_started_at TIMESTAMPTZ NULL;
