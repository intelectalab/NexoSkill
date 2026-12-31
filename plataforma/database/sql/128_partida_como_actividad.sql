-- La partida en vivo también es una actividad del curso, con su módulo, su orden y sus fechas.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- GAME y no LIVE: esa es la clase por videollamada
ALTER TABLE course_activities DROP CONSTRAINT course_activities_type_check;
ALTER TABLE course_activities ADD CONSTRAINT course_activities_type_check
  CHECK (type IN ('QUIZ','TASK','SURVEY','FORUM','INTERACTIVE','PRACTICE','LIVE','VIDEO','CERTIFICATE','CHOICE','GLOSSARY','WALL','SCORM','EXTERNAL','GAME'));

-- Null: una partida suelta, que no deja rastro en el curso
ALTER TABLE live_games ADD COLUMN activity_id UUID NULL,
  ADD FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE SET NULL (activity_id);
CREATE INDEX ON live_games (tenant_id, activity_id) WHERE activity_id IS NOT NULL;
