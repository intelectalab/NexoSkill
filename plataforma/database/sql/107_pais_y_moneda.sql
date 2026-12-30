-- El país y la moneda de cada institución, y cobrar en línea con Mercado Pago.
-- Corre como nexo_owner, dentro de una migración de Laravel. Lo que NexoSkill cobra a sus clientes sigue en soles: aquí no se toca.

-- ----- PAÍS Y MONEDA -----
-- Una por institución: todos sus importes la heredan. Lo que ya existe es de Perú y en soles, y no se convierte nada
ALTER TABLE tenant_settings
    ADD COLUMN country CHAR(2) NOT NULL DEFAULT 'PE' CHECK (country ~ '^[A-Z]{2}$'),
    ADD COLUMN currency CHAR(3) NOT NULL DEFAULT 'PEN'
        CHECK (currency IN ('PEN','USD','ARS','BOB','CLP','COP','CRC','DOP','EUR','GTQ','HNL','MXN','NIO','PYG','UYU','VES'));
-- El número de contribuyente cambia en cada país: el del Perú se sigue comprobando
ALTER TABLE tenant_settings DROP CONSTRAINT tenant_settings_tax_id_check, ALTER COLUMN tax_id TYPE VARCHAR(20),
    ADD CONSTRAINT tenant_settings_tax_id_check CHECK (CASE WHEN country = 'PE' THEN tax_id ~ '^[0-9]{11}$' ELSE tax_id ~ '^[0-9A-Z.-]{5,20}$' END);
ALTER TABLE sales_companies DROP CONSTRAINT sales_companies_tax_id_check, ALTER COLUMN tax_id TYPE VARCHAR(20),
    ADD CONSTRAINT sales_companies_tax_id_check CHECK (tax_id ~ '^[0-9A-Z.-]{5,20}$');

-- ----- IMPORTES MÁS GRANDES -----
-- 850 000 pesos es un curso, no un error: antes cabían 999 999.99
DROP VIEW sales_company_dues;
ALTER TABLE course_offers ALTER COLUMN price TYPE NUMERIC(12,2), ALTER COLUMN initial_price TYPE NUMERIC(12,2);
ALTER TABLE course_offer_parts ALTER COLUMN amount TYPE NUMERIC(12,2);
ALTER TABLE course_bundles ALTER COLUMN price TYPE NUMERIC(12,2);
ALTER TABLE sales_plans ALTER COLUMN price TYPE NUMERIC(12,2);
ALTER TABLE sales_subscriptions ALTER COLUMN price TYPE NUMERIC(12,2);
ALTER TABLE sales_orders ALTER COLUMN total TYPE NUMERIC(12,2), ALTER COLUMN discount TYPE NUMERIC(12,2);
ALTER TABLE sales_order_items ALTER COLUMN price TYPE NUMERIC(12,2);
ALTER TABLE online_payments ALTER COLUMN amount TYPE NUMERIC(12,2);
ALTER TABLE monthly_fees ALTER COLUMN amount TYPE NUMERIC(12,2);
ALTER TABLE monthly_charges ALTER COLUMN amount TYPE NUMERIC(12,2);
ALTER TABLE sales_company_deals ALTER COLUMN total TYPE NUMERIC(14,2);
ALTER TABLE sales_company_charges ALTER COLUMN each_price TYPE NUMERIC(12,2);
ALTER TABLE sales_company_charge_people ALTER COLUMN amount TYPE NUMERIC(12,2);
ALTER TABLE sales_leads ALTER COLUMN amount TYPE NUMERIC(12,2);
ALTER TABLE sales_leads_proposals ALTER COLUMN amount TYPE NUMERIC(12,2);
CREATE VIEW sales_company_dues WITH (security_invoker = true) AS
SELECT d.tenant_id, d.company_id, d.id AS deal_id, NULL::uuid AS charge_id, d.title, 1::smallint AS part, 1::smallint AS parts, d.total,
       CASE d.status WHEN 'OPEN' THEN 'PENDING' WHEN 'ANNULLED' THEN 'CANCELLED' ELSE 'PAID' END AS status, d.due_on, d.paid_at, d.method, NULL::date AS reminded_on
FROM sales_company_deals d WHERE NOT d.by_modules
UNION ALL
SELECT c.tenant_id, d.company_id, d.id, c.id, d.title, c.part, c.parts, coalesce((SELECT sum(p.amount) FROM sales_company_charge_people p WHERE p.tenant_id = c.tenant_id AND p.charge_id = c.id), 0),
       CASE WHEN d.status = 'ANNULLED' THEN 'CANCELLED' ELSE c.status END, c.due_on, c.paid_at, c.method, c.reminded_on
FROM sales_company_charges c JOIN sales_company_deals d ON d.tenant_id = c.tenant_id AND d.id = c.deal_id;
GRANT SELECT ON sales_company_dues TO nexo_app;

-- ----- MERCADO PAGO -----
-- Se paga en la página de Mercado Pago y se vuelve. Cuánto admite por cobro lo dice la cuenta al conectarla, en su moneda
ALTER TABLE online_gateways
    ADD COLUMN provider VARCHAR(12) NOT NULL DEFAULT 'CULQI' CHECK (provider IN ('CULQI','MERCADOPAGO')),
    ADD COLUMN currency CHAR(3) NOT NULL DEFAULT 'PEN',
    ADD COLUMN least NUMERIC(12,2) NOT NULL DEFAULT 3 CHECK (least >= 0),
    ADD COLUMN most NUMERIC(14,2) NOT NULL DEFAULT 9999 CHECK (most >= least);
ALTER TABLE online_payments ADD COLUMN currency CHAR(3) NOT NULL DEFAULT 'PEN';
