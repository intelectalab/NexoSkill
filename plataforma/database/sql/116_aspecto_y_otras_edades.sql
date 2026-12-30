-- El aspecto por público: cuándo un curso puede verse como los de otras edades.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- «También damos cursos para otras edades». Apagado, al armar un curso solo se ofrecen los aspectos afines a su tipo
ALTER TABLE tenant_settings ADD COLUMN other_ages BOOLEAN NOT NULL DEFAULT FALSE;
