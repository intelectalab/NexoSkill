-- ============================================================================
-- 23 · VIGENCIA DE LOS CRÉDITOS: al mes o al año, según configuración (docs/26 §2)
-- Si ya aplicaste la v18, ejecuta únicamente este archivo.
-- ============================================================================
SET ROLE nexo_owner;

-- Paquetes adicionales: cada uno vence al mes o al año. Lo vendido conserva la vigencia con que se vendió.
ALTER TABLE ai_credit_packs DROP CONSTRAINT ai_credit_packs_valid_months_check,
    ADD CONSTRAINT ai_credit_packs_valid_months_check CHECK (valid_months IN (1, 12));
ALTER TABLE ai_credit_purchases ADD CONSTRAINT ai_credit_purchases_valid_months_check CHECK (valid_months IN (1, 12));

-- Créditos básicos del plan: 1 = se pierden al terminar el mes; 12 = se acumulan por 12 meses
CREATE TABLE ai_credit_config (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),        -- una sola fila
    plan_valid_months SMALLINT NOT NULL DEFAULT 1 CHECK (plan_valid_months IN (1, 12))
);
GRANT SELECT, INSERT, UPDATE ON ai_credit_config TO nexo_platform;

-- Entrega los básicos del mes a todas las instituciones activas. El job la ejecuta cada día: repetirla no duplica.
-- Lee las suscripciones de todas las instituciones; por eso abre el paso al empezar y lo cierra al terminar.
CREATE FUNCTION app.ai_grant_plan_credits(p_on date) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE m date := date_trunc('month', p_on)::date; n integer; antes text := coalesce(current_setting('app.bypass_rls', true), 'off');
BEGIN
  PERFORM set_config('app.bypass_rls', 'on', true);
  INSERT INTO ai_credit_lots (tenant_id, source, period_month, credits, remaining, expires_at)
  SELECT s.tenant_id, 'PLAN', m, e.ai_credits_monthly, e.ai_credits_monthly,
         (m + make_interval(months => c.plan_valid_months))::timestamp AT TIME ZONE 'America/Lima'
    FROM tenant_subscriptions s JOIN tenants t ON t.id = s.tenant_id JOIN plan_entitlements e ON e.plan_id = s.plan_id CROSS JOIN ai_credit_config c
   WHERE s.status = 'ACTIVE' AND t.status = 'ACTIVE' AND e.ai_credits_monthly > 0
  ON CONFLICT (tenant_id, period_month) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.bypass_rls', antes, true);
  RETURN n;
END $$;

-- Confirmar una compra y entregar sus créditos es un solo acto. La vigencia cuenta desde la confirmación.
CREATE FUNCTION app.ai_deliver_purchase(p_purchase uuid, p_charge text, p_admin uuid) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE p ai_credit_purchases; l uuid;
BEGIN
  SELECT * INTO p FROM ai_credit_purchases WHERE id = p_purchase FOR UPDATE;
  IF NOT FOUND OR p.status IN ('REJECTED','REFUNDED') THEN RAISE EXCEPTION 'Esa compra no se puede confirmar' USING ERRCODE = 'restrict_violation'; END IF;
  IF p.status = 'PENDING' THEN
    UPDATE ai_credit_purchases SET status = 'PAID', paid_at = now(), provider_charge_id = p_charge, confirmed_by = p_admin WHERE id = p.id;
    INSERT INTO ai_credit_lots (tenant_id, source, purchase_id, credits, remaining, expires_at)
      VALUES (p.tenant_id, 'PURCHASE', p.id, p.credits, p.credits, now() + make_interval(months => p.valid_months));
  END IF;
  SELECT id INTO l FROM ai_credit_lots WHERE tenant_id = p.tenant_id AND purchase_id = p.id;
  RETURN l;
END $$;
REVOKE ALL ON FUNCTION app.ai_grant_plan_credits(date), app.ai_deliver_purchase(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.ai_grant_plan_credits(date), app.ai_deliver_purchase(uuid, text, uuid) TO nexo_platform;

RESET ROLE; SET ROLE nexo_platform;
INSERT INTO ai_credit_config DEFAULT VALUES;
-- Todos los planes traen créditos básicos
UPDATE plan_entitlements SET ai_credits_monthly = 20 WHERE code = 'INICIAL' AND ai_credits_monthly = 0;
RESET ROLE;
