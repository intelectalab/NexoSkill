-- Los avisos antes de que algo cierre. Corre como nexo_owner, dentro de una migración.
-- «notifications» ya tiene lo demás: gravedad, enlace, datos y una clave para no repetir.

-- Sin fila rigen los valores de partida del código. course_id NULL: toda la institución.
CREATE TABLE reminder_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    course_id UUID NULL,
    kind VARCHAR(12) NOT NULL CHECK (kind IN ('DUE','PATH','TEACHER','WEEK')),   -- lo que cierra, volver a un curso a su ritmo, los cierres para el docente y su lunes
    hours_before SMALLINT[] NOT NULL DEFAULT '{72,24}' CHECK (cardinality(hours_before) BETWEEN 1 AND 4 AND 0 < ALL (hours_before) AND 720 >= ALL (hours_before)),
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE NULLS NOT DISTINCT (tenant_id, course_id, kind),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_staff('reminder_rules');

-- Qué avisos ya cubrió cada quien: se mira cada 15 minutos
CREATE INDEX notifications_covers ON notifications (tenant_id, created_at) WHERE payload ? 'covers';
