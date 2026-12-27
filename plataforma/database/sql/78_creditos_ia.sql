-- Créditos de IA: la institución los recibe con su plan o los compra; su personal los gasta al crear contenido.
-- El alumno no los ve ni los usa. Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- PRECIOS Y TARIFAS: de la plataforma -----
CREATE TABLE ai_credit_packs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    credits INTEGER NOT NULL CHECK (credits BETWEEN 1 AND 1000000),
    price NUMERIC(10,2) NOT NULL CHECK (price > 0),
    valid_months SMALLINT NOT NULL DEFAULT 12 CHECK (valid_months IN (1, 12)),
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE ai_credit_tariffs (
    code VARCHAR(10) PRIMARY KEY CHECK (code IN ('QUESTION','SHORT','MEDIUM','LONG','OUTLINE')),
    credits SMALLINT NOT NULL CHECK (credits BETWEEN 1 AND 1000)
);
CREATE TABLE ai_credit_config (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),                     -- una sola fila
    plan_valid_months SMALLINT NOT NULL DEFAULT 1 CHECK (plan_valid_months IN (1, 12)),
    -- Lo que puede costar un día, en dólares. Al llegar, la creación con IA se detiene hasta mañana
    daily_usd NUMERIC(8,2) NOT NULL DEFAULT 20 CHECK (daily_usd >= 0),
    daily_free_usd NUMERIC(8,2) NOT NULL DEFAULT 5 CHECK (daily_free_usd >= 0)   -- entre todas las pruebas y cuentas gratis
);
GRANT SELECT, INSERT, UPDATE, DELETE ON ai_credit_packs, ai_credit_tariffs, ai_credit_config TO nexo_platform;
INSERT INTO ai_credit_packs (credits, price) VALUES (100, 29), (500, 119), (2000, 399);
INSERT INTO ai_credit_tariffs VALUES ('QUESTION',1), ('SHORT',2), ('MEDIUM',3), ('LONG',5), ('OUTLINE',1);
INSERT INTO ai_credit_config DEFAULT VALUES;

-- ----- COMPRAS: se piden desde «Plan y consumo» y entran cuando NexoSkill confirma el pago -----
CREATE TABLE ai_credit_purchases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    credits INTEGER NOT NULL CHECK (credits > 0),                       -- copia: cambiar el paquete no toca lo vendido
    amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
    valid_months SMALLINT NOT NULL CHECK (valid_months IN (1, 12)),
    status VARCHAR(8) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','REJECTED','REFUNDED')),
    requested_by UUID NULL,
    method VARCHAR(8) NULL CHECK (method IN ('YAPE','TRANSFER','DEPOSIT')),
    reference VARCHAR(60) NULL,
    closed_by UUID NULL REFERENCES platform_admins (id),
    note VARCHAR(200) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    paid_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, requested_by) REFERENCES users (tenant_id, id) ON DELETE SET NULL (requested_by),
    CHECK ((status IN ('PAID','REFUNDED')) = (paid_at IS NOT NULL AND method IS NOT NULL AND btrim(coalesce(reference, '')) <> ''))
);
CREATE UNIQUE INDEX one_credit_payment_per_reference ON ai_credit_purchases (method, lower(btrim(reference))) WHERE status = 'PAID';
CREATE INDEX ON ai_credit_purchases (tenant_id, created_at DESC);
CALL app._base('ai_credit_purchases');
CREATE POLICY p_sel ON ai_credit_purchases FOR SELECT USING (tenant_id = app.tenant_id() AND (app.role() = 'COORDINATOR' OR app.is_system()));
REVOKE INSERT, UPDATE, DELETE ON ai_credit_purchases FROM nexo_app;

-- ----- SALDO: lotes con vencimiento. Se gasta primero lo que vence antes -----
CREATE TABLE ai_credit_lots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    source VARCHAR(8) NOT NULL CHECK (source IN ('PURCHASE','PLAN','WELCOME','GIFT')),
    purchase_id UUID NULL,
    period_month DATE NULL CHECK (extract(day FROM period_month) = 1),
    reason VARCHAR(200) NULL,
    credits INTEGER NOT NULL CHECK (credits > 0),
    remaining INTEGER NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, purchase_id),                                    -- confirmar dos veces no da el doble
    UNIQUE (tenant_id, period_month),                                   -- lo del plan, una vez al mes
    CHECK (remaining BETWEEN 0 AND credits),
    CHECK ((source = 'PURCHASE') = (purchase_id IS NOT NULL)),
    CHECK ((source = 'PLAN') = (period_month IS NOT NULL)),
    CHECK (source <> 'GIFT' OR btrim(coalesce(reason, '')) <> ''),
    FOREIGN KEY (tenant_id, purchase_id) REFERENCES ai_credit_purchases (tenant_id, id)
);
CREATE UNIQUE INDEX one_welcome ON ai_credit_lots (tenant_id) WHERE source = 'WELCOME';
CREATE INDEX ON ai_credit_lots (tenant_id, expires_at) WHERE remaining > 0;

-- Cada pedido a la IA: se aparta antes y se cobra solo lo entregado
CREATE TABLE ai_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NULL,
    course_id UUID NULL,
    request_key UUID NOT NULL,                                          -- un doble toque no cobra dos veces
    purpose VARCHAR(10) NOT NULL CHECK (purpose IN ('QUESTIONS','READ','OUTLINE','LESSON')),
    description VARCHAR(140) NOT NULL,
    items_json JSONB NOT NULL,                                          -- {"LONG":1,"QUESTION":5}
    tariff_json JSONB NOT NULL,                                         -- la tarifa del momento
    is_free BOOLEAN NOT NULL,                                           -- de una prueba o una cuenta gratis: cuenta para ese tope
    reserved INTEGER NOT NULL CHECK (reserved > 0),
    charged INTEGER NULL,
    status VARCHAR(8) NOT NULL DEFAULT 'RESERVED' CHECK (status IN ('RESERVED','SETTLED')),
    result_json JSONB NULL,                                             -- lo que entregó, hasta que se guarda o pasan 30 días
    problem VARCHAR(300) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    settled_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, user_id, request_key),
    CHECK (charged BETWEEN 0 AND reserved),
    CHECK ((status = 'SETTLED') = (charged IS NOT NULL AND settled_at IS NOT NULL)),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE SET NULL (user_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE SET NULL (course_id)
);
CREATE INDEX ON ai_jobs (tenant_id, created_at DESC);
CREATE INDEX ON ai_jobs (tenant_id) WHERE status = 'RESERVED';

-- Libro: solo se agrega. Lo inicial de un lote más sus asientos siempre da su saldo
CREATE TABLE ai_credit_entries (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id UUID NOT NULL,
    lot_id UUID NOT NULL,
    job_id UUID NULL,                                                   -- vacío: devolución de una compra
    delta INTEGER NOT NULL CHECK (delta <> 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, lot_id) REFERENCES ai_credit_lots (tenant_id, id),
    FOREIGN KEY (tenant_id, job_id) REFERENCES ai_jobs (tenant_id, id)
);
CREATE INDEX ON ai_credit_entries (tenant_id, lot_id);
CREATE INDEX ON ai_credit_entries (tenant_id, job_id);

-- Lo que costó de verdad cada llamada, para compararlo con lo cobrado y para el tope del día
CREATE TABLE ai_usage (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id UUID NOT NULL,
    job_id UUID NOT NULL,
    task VARCHAR(8) NOT NULL CHECK (task IN ('WRITE','CHECK','READ')),
    model VARCHAR(60) NOT NULL,
    prompt_version SMALLINT NOT NULL,
    input_tokens INTEGER NOT NULL CHECK (input_tokens >= 0),
    output_tokens INTEGER NOT NULL CHECK (output_tokens >= 0),
    cost_usd NUMERIC(10,6) NOT NULL CHECK (cost_usd >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, job_id) REFERENCES ai_jobs (tenant_id, id)
);
CREATE INDEX ON ai_usage (created_at);
CREATE INDEX ON ai_usage (tenant_id, job_id);

CALL app._base('ai_credit_lots'); CALL app._base('ai_jobs'); CALL app._base('ai_credit_entries'); CALL app._base('ai_usage');
-- El saldo solo cambia con las funciones de abajo
REVOKE INSERT, UPDATE, DELETE ON ai_credit_lots, ai_jobs, ai_credit_entries, ai_usage FROM nexo_app;
REVOKE UPDATE, DELETE ON ai_credit_entries, ai_usage FROM nexo_platform;
GRANT UPDATE (result_json, problem) ON ai_jobs TO nexo_app;
GRANT INSERT ON ai_usage TO nexo_app;
CREATE POLICY l_sel ON ai_credit_lots FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_staff());
CREATE POLICY j_sel ON ai_jobs FOR SELECT USING (tenant_id = app.tenant_id() AND (app.role() = 'COORDINATOR' OR app.is_system() OR (app.role() = 'TEACHER' AND user_id = app.user_id())));
CREATE POLICY j_upd ON ai_jobs FOR UPDATE USING (tenant_id = app.tenant_id() AND app.is_system()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());
CREATE POLICY e_sel ON ai_credit_entries FOR SELECT USING (tenant_id = app.tenant_id() AND (app.role() = 'COORDINATOR' OR app.is_system()));
CREATE POLICY u_ins ON ai_usage FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());
CREATE POLICY u_sel ON ai_usage FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_system());

CREATE TABLE ai_credit_settings (
    tenant_id UUID PRIMARY KEY REFERENCES tenants (id) ON DELETE CASCADE,
    low_balance INTEGER NOT NULL DEFAULT 20 CHECK (low_balance BETWEEN 0 AND 1000000),
    teacher_limit INTEGER NOT NULL DEFAULT 0 CHECK (teacher_limit BETWEEN 0 AND 1000000)     -- al mes; 0: sin límite
);
CALL app._base('ai_credit_settings');
CREATE POLICY s_sel ON ai_credit_settings FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_staff());
CREATE POLICY s_wri ON ai_credit_settings USING (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR') WITH CHECK (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR');

CREATE TABLE ai_credit_requests (                                       -- un docente pide más
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    needed INTEGER NULL CHECK (needed BETWEEN 1 AND 1000000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    closed_at TIMESTAMPTZ NULL,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX one_open_request ON ai_credit_requests (tenant_id, user_id) WHERE closed_at IS NULL;
CALL app._base('ai_credit_requests');
CREATE POLICY r_adm ON ai_credit_requests USING (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR') WITH CHECK (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR');
CREATE POLICY r_own ON ai_credit_requests FOR SELECT USING (tenant_id = app.tenant_id() AND app.role() = 'TEACHER' AND user_id = app.user_id());
CREATE POLICY r_ins ON ai_credit_requests FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.role() = 'TEACHER' AND user_id = app.user_id() AND closed_at IS NULL);

-- ----- PREGUNTAS: una que escribió la IA no se publica hasta que una persona la firma -----
ALTER TABLE questions DROP CONSTRAINT questions_origin_check,
    ADD CONSTRAINT questions_origin_check CHECK (origin IN ('MANUAL','COPY','AI')),
    ADD CONSTRAINT questions_ai_reviewed CHECK (origin <> 'AI' OR status <> 'PUBLISHED' OR reviewed_at IS NOT NULL);
CREATE FUNCTION app.ai_question_signed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.reviewed_by IS NOT NULL AND NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by AND NEW.reviewed_by IS DISTINCT FROM app.user_id() THEN
    RAISE EXCEPTION 'La revisión la firma quien la hace' USING ERRCODE = 'restrict_violation'; END IF;
  IF OLD.origin = 'AI' AND NEW.origin <> 'AI' THEN RAISE EXCEPTION 'La escribió la IA' USING ERRCODE = 'restrict_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_question_signed BEFORE UPDATE OF reviewed_by, origin ON questions FOR EACH ROW EXECUTE FUNCTION app.ai_question_signed();

-- ----- FUNCIONES: lo único que mueve el saldo -----
CREATE FUNCTION app.ai_balance() RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE WHEN app.is_staff() THEN coalesce((SELECT sum(remaining) FROM ai_credit_lots WHERE tenant_id = app.tenant_id() AND expires_at > now()), 0)::int END $$;

-- Cuántos créditos cuesta cada cosa; cuántos soles, no
CREATE FUNCTION app.ai_tariff() RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE WHEN app.is_staff() THEN (SELECT jsonb_object_agg(code, credits) FROM ai_credit_tariffs) END $$;

CREATE FUNCTION app.ai_cost(p_items JSONB, p_tariff JSONB) RETURNS INTEGER LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE k TEXT; v TEXT; n INTEGER := 0;
BEGIN
  FOR k, v IN SELECT * FROM jsonb_each_text(p_items) LOOP
    IF NOT p_tariff ? k OR v !~ '^[0-9]{1,3}$' THEN RAISE EXCEPTION 'Pedido de IA no válido' USING ERRCODE = 'check_violation'; END IF;
    n := n + (p_tariff ->> k)::int * v::int;
  END LOOP;
  RETURN n;
END $$;

-- Lo del plan. Se puede llamar cuantas veces se quiera: entrega una vez al mes, o una sola vez si es gratis.
-- Sin plan no entrega nada: son instituciones anteriores a los planes, y la IA cuesta dinero en cada uso.
CREATE FUNCTION app.ai_grant() RETURNS INTEGER LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE tn UUID := app.tenant_id(); s tenant_subscriptions; free BOOLEAN; n INTEGER; m DATE; late TIMESTAMPTZ; made INTEGER; months SMALLINT;
BEGIN
  IF tn IS NULL OR NOT app.is_staff() THEN RETURN 0; END IF;
  SELECT * INTO s FROM tenant_subscriptions WHERE tenant_id = tn;
  IF NOT FOUND OR app.plan_state(tn) NOT IN ('TRIAL','ACTIVE') OR EXISTS (SELECT 1 FROM tenants WHERE id = tn AND status <> 'ACTIVE') THEN RETURN 0; END IF;
  n := coalesce(app.plan_cap(tn, 'AI_CREDITS'), 0);
  IF n <= 0 THEN RETURN 0; END IF;
  free := s.is_trial OR (s.price = 0 AND EXISTS (SELECT 1 FROM tenants WHERE id = tn AND kind = 'TEACHER'));
  IF free THEN
    INSERT INTO ai_credit_lots (tenant_id, source, credits, remaining, expires_at)
      VALUES (tn, 'WELCOME', n, n, now() + CASE WHEN s.is_trial THEN interval '90 days' ELSE interval '12 months' END) ON CONFLICT DO NOTHING;
  ELSE
    m := date_trunc('month', now() AT TIME ZONE 'America/Lima')::date;
    SELECT plan_valid_months INTO months FROM ai_credit_config;
    late := (m + make_interval(months => months))::timestamp AT TIME ZONE 'America/Lima';
    INSERT INTO ai_credit_lots (tenant_id, source, period_month, credits, remaining, expires_at) VALUES (tn, 'PLAN', m, n, n, late) ON CONFLICT DO NOTHING;
  END IF;
  GET DIAGNOSTICS made = ROW_COUNT;
  RETURN CASE WHEN made > 0 THEN n ELSE 0 END;
END $$;

-- Cuánto costó hoy, entre todas las instituciones
CREATE FUNCTION app.ai_spent_today(p_free BOOLEAN) RETURNS NUMERIC LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(sum(u.cost_usd), 0) FROM ai_usage u JOIN ai_jobs j ON j.tenant_id = u.tenant_id AND j.id = u.job_id
   WHERE u.created_at >= date_trunc('day', now() AT TIME ZONE 'America/Lima') AT TIME ZONE 'America/Lima' AND (NOT p_free OR j.is_free) $$;

-- Aparta los créditos ANTES de llamar a la IA. El precio sale de la tarifa, nunca del navegador
CREATE FUNCTION app.ai_reserve(p_key UUID, p_purpose TEXT, p_items JSONB, p_description TEXT, p_course UUID DEFAULT NULL, OUT id UUID, OUT is_new BOOLEAN)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
DECLARE tn UUID := app.tenant_id(); u UUID := app.user_id(); tar JSONB; need INT; lim INT; used BIGINT; have INT; q INT; l RECORD; free BOOLEAN; c ai_credit_config; job UUID;
BEGIN
  IF tn IS NULL OR u IS NULL OR app.role() NOT IN ('TEACHER','COORDINATOR') THEN RAISE EXCEPTION 'Solo el personal crea con IA' USING ERRCODE = 'insufficient_privilege'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ai_credits' || tn::text, 0));       -- dos pedidos a la vez no gastan el mismo saldo
  SELECT j.id INTO job FROM ai_jobs j WHERE j.tenant_id = tn AND j.user_id = u AND j.request_key = p_key;
  IF job IS NOT NULL THEN ai_reserve.id := job; ai_reserve.is_new := FALSE; RETURN; END IF;
  SELECT jsonb_object_agg(t.code, t.credits) INTO tar FROM ai_credit_tariffs t;
  need := app.ai_cost(p_items, tar);
  IF need <= 0 THEN RAISE EXCEPTION 'Pedido de IA vacío' USING ERRCODE = 'check_violation'; END IF;
  SELECT coalesce(bool_or(s.is_trial OR s.price = 0), TRUE) INTO free FROM tenant_subscriptions s WHERE s.tenant_id = tn;
  SELECT * INTO c FROM ai_credit_config;
  IF app.ai_spent_today(FALSE) >= c.daily_usd OR (free AND app.ai_spent_today(TRUE) >= c.daily_free_usd) THEN
    RAISE EXCEPTION 'AI_PAUSED' USING ERRCODE = 'NX503'; END IF;
  PERFORM app.ai_grant();
  SELECT s.teacher_limit INTO lim FROM ai_credit_settings s WHERE s.tenant_id = tn;
  IF app.role() = 'TEACHER' AND coalesce(lim, 0) > 0 THEN
    SELECT coalesce(sum(coalesce(j.charged, j.reserved)), 0) INTO used FROM ai_jobs j WHERE j.tenant_id = tn AND j.user_id = u
       AND j.created_at >= date_trunc('month', now() AT TIME ZONE 'America/Lima') AT TIME ZONE 'America/Lima';
    IF used + need > lim THEN RAISE EXCEPTION 'AI_TEACHER_LIMIT' USING ERRCODE = 'NX403', DETAIL = json_build_object('need', need, 'used', used, 'limit', lim)::text; END IF;
  END IF;
  have := app.ai_balance();
  IF have < need THEN RAISE EXCEPTION 'AI_CREDITS_REQUIRED' USING ERRCODE = 'NX412', DETAIL = json_build_object('need', need, 'have', have)::text; END IF;
  INSERT INTO ai_jobs (tenant_id, user_id, course_id, request_key, purpose, description, items_json, tariff_json, is_free, reserved)
    VALUES (tn, u, p_course, p_key, p_purpose, left(p_description, 140), p_items, tar, free, need) RETURNING ai_jobs.id INTO job;
  FOR l IN SELECT o.id, o.remaining FROM ai_credit_lots o WHERE o.tenant_id = tn AND o.remaining > 0 AND o.expires_at > now() ORDER BY o.expires_at, o.created_at, o.id FOR UPDATE LOOP
    q := least(need, l.remaining);
    UPDATE ai_credit_lots o SET remaining = o.remaining - q WHERE o.id = l.id;
    INSERT INTO ai_credit_entries (tenant_id, lot_id, job_id, delta) VALUES (tn, l.id, job, -q);
    need := need - q;
    EXIT WHEN need = 0;
  END LOOP;
  ai_reserve.id := job; ai_reserve.is_new := TRUE;
END $$;

-- Cobra solo lo entregado y devuelve el resto a sus lotes. Un fallo se cierra con '{}' y no cuesta nada
CREATE FUNCTION app.ai_settle(p_job UUID, p_delivered JSONB) RETURNS INTEGER LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE j ai_jobs; ch INT; back INT; q INT; l RECORD; k TEXT;
BEGIN
  IF NOT app.is_system() THEN RAISE EXCEPTION 'Solo el servidor cierra un pedido de IA' USING ERRCODE = 'insufficient_privilege'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ai_credits' || app.tenant_id()::text, 0));
  SELECT * INTO j FROM ai_jobs WHERE tenant_id = app.tenant_id() AND id = p_job FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido de IA desconocido' USING ERRCODE = 'restrict_violation'; END IF;
  IF j.status = 'SETTLED' THEN RETURN j.charged; END IF;
  FOR k IN SELECT jsonb_object_keys(p_delivered) LOOP
    IF coalesce((j.items_json ->> k)::int, 0) < (p_delivered ->> k)::int THEN RAISE EXCEPTION 'Se entregó más de lo pedido' USING ERRCODE = 'restrict_violation'; END IF;
  END LOOP;
  ch := app.ai_cost(p_delivered, j.tariff_json);
  back := j.reserved - ch;
  FOR l IN SELECT e.lot_id, -sum(e.delta)::int AS took FROM ai_credit_entries e JOIN ai_credit_lots o ON o.tenant_id = e.tenant_id AND o.id = e.lot_id
            WHERE e.tenant_id = j.tenant_id AND e.job_id = j.id GROUP BY e.lot_id, o.expires_at ORDER BY o.expires_at DESC, e.lot_id LOOP
    EXIT WHEN back = 0;
    q := least(back, l.took);
    -- Si el lote venció mientras la IA trabajaba, se le da un día para no perderlo
    UPDATE ai_credit_lots SET remaining = remaining + q, expires_at = greatest(expires_at, now() + interval '1 day') WHERE id = l.lot_id;
    INSERT INTO ai_credit_entries (tenant_id, lot_id, job_id, delta) VALUES (j.tenant_id, l.lot_id, j.id, q);
    back := back - q;
  END LOOP;
  UPDATE ai_jobs SET status = 'SETTLED', charged = ch, settled_at = now() WHERE id = j.id;
  RETURN ch;
END $$;

-- Los paquetes que se venden, con su precio. Solo para la administración o el dueño de una cuenta personal
CREATE FUNCTION app.ai_packs() RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'credits', credits, 'price', price, 'valid_months', valid_months) ORDER BY credits), '[]'::jsonb) FROM ai_credit_packs WHERE is_active AND app.is_system() $$;

CREATE FUNCTION app.ai_buy(p_pack UUID) RETURNS UUID LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p ai_credit_packs; made UUID;
BEGIN
  IF app.tenant_id() IS NULL OR NOT app.is_system() THEN RAISE EXCEPTION 'No permitido' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT * INTO p FROM ai_credit_packs WHERE id = p_pack AND is_active;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ai_credits' || app.tenant_id()::text, 0));
  -- Pedir dos veces el mismo paquete antes de pagarlo es el mismo pedido
  SELECT id INTO made FROM ai_credit_purchases WHERE tenant_id = app.tenant_id() AND status = 'PENDING' AND credits = p.credits AND amount = p.price AND valid_months = p.valid_months;
  IF made IS NULL THEN
    INSERT INTO ai_credit_purchases (tenant_id, credits, amount, valid_months, requested_by) VALUES (app.tenant_id(), p.credits, p.price, p.valid_months, app.user_id()) RETURNING id INTO made;
  END IF;
  RETURN made;
END $$;

-- Confirmar un pago y entregar sus créditos es un solo acto; la vigencia cuenta desde ese momento. Solo la plataforma
CREATE FUNCTION app.ai_deliver(p_purchase UUID, p_method TEXT, p_reference TEXT, p_admin UUID) RETURNS UUID LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, public AS $$
DECLARE p ai_credit_purchases; l UUID;
BEGIN
  SELECT * INTO p FROM ai_credit_purchases WHERE id = p_purchase FOR UPDATE;
  IF NOT FOUND OR p.status IN ('REJECTED','REFUNDED') THEN RAISE EXCEPTION 'Esa compra no se puede confirmar' USING ERRCODE = 'restrict_violation'; END IF;
  IF p.status = 'PENDING' THEN
    UPDATE ai_credit_purchases SET status = 'PAID', paid_at = now(), method = p_method, reference = p_reference, closed_by = p_admin WHERE id = p.id;
    INSERT INTO ai_credit_lots (tenant_id, source, purchase_id, credits, remaining, expires_at)
      VALUES (p.tenant_id, 'PURCHASE', p.id, p.credits, p.credits, now() + make_interval(months => p.valid_months));
  END IF;
  SELECT id INTO l FROM ai_credit_lots WHERE tenant_id = p.tenant_id AND purchase_id = p.id;
  RETURN l;
END $$;

-- Lo no usado de una compra se retira y queda en el libro
CREATE FUNCTION app.ai_refund(p_purchase UUID, p_note TEXT, p_admin UUID) RETURNS INTEGER LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, public AS $$
DECLARE p ai_credit_purchases; l ai_credit_lots;
BEGIN
  SELECT * INTO p FROM ai_credit_purchases WHERE id = p_purchase FOR UPDATE;
  IF NOT FOUND OR p.status <> 'PAID' THEN RAISE EXCEPTION 'Esa compra no se puede devolver' USING ERRCODE = 'restrict_violation'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ai_credits' || p.tenant_id::text, 0));
  SELECT * INTO l FROM ai_credit_lots WHERE tenant_id = p.tenant_id AND purchase_id = p.id FOR UPDATE;
  IF l.remaining > 0 THEN
    INSERT INTO ai_credit_entries (tenant_id, lot_id, delta) VALUES (p.tenant_id, l.id, -l.remaining);
    UPDATE ai_credit_lots SET remaining = 0 WHERE id = l.id;
  END IF;
  UPDATE ai_credit_purchases SET status = 'REFUNDED', note = p_note, closed_by = p_admin WHERE id = p.id;
  RETURN l.remaining;
END $$;

GRANT CREATE ON SCHEMA app TO nexo_platform;
DO $$ DECLARE f regprocedure; BEGIN
  FOREACH f IN ARRAY ARRAY['app.ai_balance()','app.ai_tariff()','app.ai_grant()','app.ai_spent_today(boolean)','app.ai_reserve(uuid,text,jsonb,text,uuid)','app.ai_settle(uuid,jsonb)','app.ai_packs()','app.ai_buy(uuid)']::regprocedure[] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO nexo_app', f);
    EXECUTE format('ALTER FUNCTION %s OWNER TO nexo_platform', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['app.ai_deliver(uuid,text,text,uuid)','app.ai_refund(uuid,text,uuid)']::regprocedure[] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO nexo_platform', f);
  END LOOP;
END $$;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
