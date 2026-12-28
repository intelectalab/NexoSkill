-- Archivos de preguntas que se leen en segundo plano: el docente puede irse y vuelve cuando se le avisa.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- El archivo y lo que se leyó de él esperan en el disco; aquí solo queda cómo va
CREATE TABLE question_readings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    bank_id UUID NOT NULL,
    user_id UUID NOT NULL,
    batch_id UUID NOT NULL,                                             -- los que se subieron juntos: se avisa una vez
    batch_size SMALLINT NOT NULL CHECK (batch_size BETWEEN 1 AND 50),
    name VARCHAR(200) NOT NULL,
    extension VARCHAR(4) NOT NULL CHECK (extension IN ('xml','txt','docx','xlsx','csv')),
    status VARCHAR(7) NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING','READ','FAILED')),
    problem VARCHAR(500) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ NULL,
    seen_at TIMESTAMPTZ NULL,                                           -- ya lo vio en su pantalla: no hace falta avisarle
    told_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    CHECK ((status = 'WAITING') = (finished_at IS NULL)),
    CHECK ((status = 'FAILED') = (problem IS NOT NULL)),
    FOREIGN KEY (tenant_id, bank_id) REFERENCES question_banks (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON question_readings (tenant_id, user_id, bank_id);
CREATE INDEX ON question_readings (tenant_id, batch_id);

-- Cada quien ve solo los suyos
CALL app.rls_self('question_readings');
