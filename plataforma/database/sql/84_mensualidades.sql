-- Mensualidades: el cobro que se repite cada mes mientras alguien estudia. Lo configura cada institución.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- El monto lo escribe la institución: no hay ninguno por defecto
CREATE TABLE monthly_fees (
    tenant_id UUID PRIMARY KEY REFERENCES tenants (id) ON DELETE CASCADE,
    is_on BOOLEAN NOT NULL,
    name VARCHAR(30) NOT NULL,
    amount NUMERIC(8,2) NOT NULL CHECK (amount > 0),
    due_day SMALLINT NOT NULL CHECK (due_day BETWEEN 1 AND 28),
    grace_days SMALLINT NOT NULL CHECK (grace_days BETWEEN 0 AND 20),
    pauses BOOLEAN NOT NULL DEFAULT FALSE,            -- donde estudian menores no se mira: ahí el acceso no se corta
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- El de una persona en un mes. Guarda su nombre y su monto: un cambio posterior no toca lo ya cobrado
CREATE TABLE monthly_charges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    student_id UUID NOT NULL,
    month DATE NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),
    name VARCHAR(30) NOT NULL,
    amount NUMERIC(8,2) NOT NULL CHECK (amount > 0),
    due_on DATE NOT NULL,
    extended_to DATE NULL,                            -- hasta cuándo se le espera, si se le dio más plazo
    status VARCHAR(7) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID')),
    method VARCHAR(8) NULL CHECK (method IN ('YAPE','PLIN','TRANSFER','DEPOSIT','CASH','CARD','ONLINE')),
    reference VARCHAR(40) NULL,
    paid_at TIMESTAMPTZ NULL,
    confirmed_by UUID NULL,                           -- quien lo registró a mano; en línea lo dice la pasarela
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, student_id, month),
    CHECK ((status = 'PAID') = (paid_at IS NOT NULL) AND (status = 'PAID') = (method IS NOT NULL)),
    CHECK ((status = 'PAID' AND method <> 'ONLINE') = (confirmed_by IS NOT NULL)),
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, confirmed_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX monthly_charges_open ON monthly_charges (tenant_id, due_on) WHERE status = 'PENDING';
CREATE INDEX monthly_charges_month ON monthly_charges (tenant_id, month);

-- Solo el servidor: en un colegio el alumno no ve montos, y a la familia se le comprueba antes el vínculo
CALL app.rls_system('monthly_fees');
CALL app.rls_system('monthly_charges');

-- La misma pasarela cobra una orden o un mes
ALTER TABLE online_payments ALTER COLUMN order_id DROP NOT NULL;
ALTER TABLE online_payments ADD COLUMN monthly_id UUID NULL;
ALTER TABLE online_payments ADD CONSTRAINT online_payments_of_one CHECK (num_nonnulls(order_id, monthly_id) = 1);
ALTER TABLE online_payments ADD FOREIGN KEY (tenant_id, monthly_id) REFERENCES monthly_charges (tenant_id, id) ON DELETE CASCADE;
CREATE UNIQUE INDEX online_payments_once_monthly ON online_payments (tenant_id, monthly_id) WHERE status IN ('SENT','PAID');

-- Lo que cobra una institución no lo mira el equipo de NexoSkill
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['monthly_fees','monthly_charges'] LOOP
    EXECUTE format('DROP POLICY platform_all ON %I', t);
    EXECUTE format('CREATE POLICY platform_all ON %I TO nexo_platform USING (false) WITH CHECK (false)', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %I FROM nexo_platform', t);
  END LOOP;
END $$;
