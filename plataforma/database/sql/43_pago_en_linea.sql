-- Pago en línea: cada institución conecta su propia cuenta de la pasarela y el dinero va directo a ella.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- La llave privada mueve dinero: ni el administrador la lee, solo el servidor.
CREATE TABLE online_gateways (
    tenant_id UUID PRIMARY KEY REFERENCES tenants (id) ON DELETE CASCADE,
    public_key VARCHAR(100) NOT NULL,
    secret_enc TEXT NOT NULL,                         -- cifrada con la llave de la aplicación
    secret_last VARCHAR(4) NOT NULL,                  -- para reconocerla sin mostrarla
    is_live BOOLEAN NOT NULL,                         -- con llaves de prueba nadie paga una orden
    connected_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CALL app._base('online_gateways');
CREATE POLICY g_all ON online_gateways USING (tenant_id = app.tenant_id() AND app.is_system()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());

-- Se escribe antes de cobrar, para que ningún cobro quede sin rastro si se corta la conexión.
-- SENT: se pidió y todavía no se sabe · CHALLENGE: el banco pidió comprobar quién paga, sin cobrar · PAID · FAILED: no se cobró
CREATE TABLE online_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    order_id UUID NOT NULL,
    amount NUMERIC(8,2) NOT NULL CHECK (amount > 0),
    public_key VARCHAR(100) NOT NULL,                 -- con qué cuenta se cobró
    source_id VARCHAR(60) NOT NULL,                   -- lo que dio el formulario; sirve una vez y vence en minutos
    email VARCHAR(50) NOT NULL,
    status VARCHAR(9) NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT','CHALLENGE','PAID','FAILED')),
    charge_id VARCHAR(40) NULL,
    detail VARCHAR(300) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    settled_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    CHECK ((status = 'PAID') = (charge_id IS NOT NULL)),
    CHECK ((status = 'SENT') = (settled_at IS NULL)),
    FOREIGN KEY (tenant_id, order_id) REFERENCES sales_orders (tenant_id, id) ON DELETE CASCADE
);
-- Una orden no se cobra dos veces, ni a la vez desde dos pestañas
CREATE UNIQUE INDEX online_payments_once ON online_payments (tenant_id, order_id) WHERE status IN ('SENT','PAID');
CREATE UNIQUE INDEX online_payments_charge ON online_payments (tenant_id, charge_id) WHERE charge_id IS NOT NULL;
CREATE INDEX online_payments_waiting ON online_payments (tenant_id, created_at) WHERE status = 'SENT';
CALL app._base('online_payments');
CREATE POLICY p_sel ON online_payments FOR SELECT USING (tenant_id = app.tenant_id() AND EXISTS (SELECT 1 FROM sales_orders o WHERE o.id = order_id));
CREATE POLICY p_all ON online_payments USING (tenant_id = app.tenant_id() AND app.is_system()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());
REVOKE UPDATE, DELETE ON online_payments FROM nexo_app;
GRANT UPDATE (status, charge_id, detail, settled_at) ON online_payments TO nexo_app;

-- Un pago en línea no lo confirma nadie: lo dice la pasarela
ALTER TABLE sales_orders DROP CONSTRAINT sales_orders_method_check;
ALTER TABLE sales_orders ADD CONSTRAINT sales_orders_method_check CHECK (method IN ('YAPE','PLIN','TRANSFER','DEPOSIT','CASH','CARD','ONLINE'));
DO $$ DECLARE c text; BEGIN
  SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid = 'sales_orders'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%confirmed_by IS NOT NULL%';
  EXECUTE format('ALTER TABLE sales_orders DROP CONSTRAINT %I', c);
END $$;
ALTER TABLE sales_orders ADD CONSTRAINT sales_orders_paid_check CHECK (
    (status IN ('PAID','REFUNDED')) = (paid_at IS NOT NULL) AND (paid_at IS NOT NULL AND method <> 'ONLINE') = (confirmed_by IS NOT NULL));

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['online_gateways','online_payments'] LOOP
    EXECUTE format('DROP POLICY platform_all ON %I', t);
    EXECUTE format('CREATE POLICY platform_all ON %I TO nexo_platform USING (false) WITH CHECK (false)', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %I FROM nexo_platform', t);
  END LOOP;
END $$;
