-- Qué habilita la siguiente cuota de un curso por módulos: su fecha, terminar el módulo anterior, o lo que ocurra primero.
-- Corre como nexo_owner, dentro de una migración de Laravel. Lo que ya se vende y lo ya vendido sigue en la fecha: DATE.

ALTER TABLE course_offers
    ADD COLUMN due_by VARCHAR(5) NOT NULL DEFAULT 'DATE' CHECK (due_by IN ('DATE','DONE','FIRST'));

-- Lo vendido se copia. Con DONE, la cuota no tiene fecha hasta que el alumno termina el módulo anterior
ALTER TABLE sales_orders
    ADD COLUMN due_by VARCHAR(5) NOT NULL DEFAULT 'DATE' CHECK (due_by IN ('DATE','DONE','FIRST')),
    DROP CONSTRAINT sales_orders_parts_have_dates,
    ADD CONSTRAINT sales_orders_parts_have_dates CHECK (
        (parts > 1) = (plan_id IS NOT NULL) AND (parts = 1 OR due_on IS NOT NULL OR (due_by = 'DONE' AND kind = 'MODULE'))
        AND (parts = 1 OR subscription_id IS NULL) AND (due_on IS NULL OR parts > 1 OR subscription_id IS NOT NULL));
CREATE INDEX ON sales_orders (tenant_id, student_id) WHERE due_by = 'DONE' AND due_on IS NULL AND status = 'PENDING';
