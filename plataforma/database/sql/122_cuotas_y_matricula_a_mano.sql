-- Cuotas que no son mensuales, matrícula a mano que no se salta el pago y permiso para adelantar cuotas.
-- Corre como nexo_owner, dentro de una migración de Laravel. Lo que ya se vende sigue igual: cada mes, y pagar antes abre antes.

ALTER TABLE course_offers
    ADD COLUMN every SMALLINT NOT NULL DEFAULT 1 CHECK (every BETWEEN 1 AND 31),
    ADD COLUMN every_unit VARCHAR(5) NOT NULL DEFAULT 'MONTH' CHECK (every_unit IN ('DAY','WEEK','MONTH')),
    ADD COLUMN may_advance BOOLEAN NOT NULL DEFAULT TRUE,                        -- pagar antes abre antes; false: el módulo espera a su fecha
    ADD CONSTRAINT course_offers_fixed_day CHECK (due_day IS NULL OR every_unit = 'MONTH');

-- El módulo de muestra: entra cualquiera que esté en el curso, pagado o no
ALTER TABLE course_offer_modules
    ADD COLUMN is_free BOOLEAN NOT NULL DEFAULT FALSE,
    ADD CONSTRAINT course_offer_modules_free CHECK (NOT is_free OR part = 0);

-- by_hand: la institución lo matriculó y debe estas cuotas; sin pagar, sus módulos esperan desde el primer día.
-- Quien ya estaba matriculado no tiene ninguna orden y conserva el acceso que tenía.
ALTER TABLE sales_orders
    ADD COLUMN by_hand BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN may_advance BOOLEAN NOT NULL DEFAULT TRUE;
GRANT UPDATE (by_hand) ON sales_orders TO nexo_app;
ALTER TABLE sales_company_deals ADD COLUMN may_advance BOOLEAN NOT NULL DEFAULT TRUE;
