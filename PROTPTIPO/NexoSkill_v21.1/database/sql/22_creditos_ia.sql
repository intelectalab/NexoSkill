-- ============================================================================
-- 22 · CRÉDITOS DE IA Y CURSOS CREADOS CON IA (docs/26)
-- La institución compra créditos a NexoSkill; su personal los gasta al crear contenido.
-- Si ya aplicaste la v17, ejecuta únicamente este archivo.
-- ============================================================================
SET ROLE nexo_owner;

-- ---------------------------------------------------------------------------
-- PRECIOS Y TARIFAS, de la plataforma
-- ---------------------------------------------------------------------------
CREATE TABLE ai_credit_packs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    credits INTEGER NOT NULL CHECK (credits > 0),
    price NUMERIC(10,2) NOT NULL CHECK (price > 0),
    valid_months SMALLINT NOT NULL DEFAULT 12 CHECK (valid_months BETWEEN 1 AND 36),
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE ai_credit_tariffs (
    code VARCHAR(10) PRIMARY KEY CHECK (code IN ('QUESTION','SHORT','MEDIUM','LONG','OUTLINE')),
    credits SMALLINT NOT NULL CHECK (credits > 0)
);
GRANT ALL ON ai_credit_packs, ai_credit_tariffs TO nexo_platform;
GRANT SELECT ON ai_credit_tariffs TO nexo_app;            -- el aula ve cuántos créditos, nunca cuántos soles

-- La cuota de «preguntas al mes» se reemplaza por créditos incluidos en el plan
ALTER TABLE plan_entitlements ADD COLUMN ai_credits_monthly INTEGER NOT NULL DEFAULT 0 CHECK (ai_credits_monthly >= 0);
ALTER TABLE plan_entitlements DROP COLUMN ai_authoring_monthly_quota;

-- ---------------------------------------------------------------------------
-- COMPRAS: solo la plataforma y la cuenta del cliente. El aula no las lee.
-- ---------------------------------------------------------------------------
CREATE TABLE ai_credit_purchases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    credits INTEGER NOT NULL CHECK (credits > 0),          -- copia: cambiar el paquete no toca lo vendido
    amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
    valid_months SMALLINT NOT NULL,
    method VARCHAR(8) NOT NULL CHECK (method IN ('CARD','YAPE','TRANSFER')),
    status VARCHAR(8) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','REJECTED','REFUNDED')),
    provider_charge_id VARCHAR(120) NULL UNIQUE,
    confirmed_by UUID NULL REFERENCES platform_admins (id),
    paid_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK ((status IN ('PAID','REFUNDED')) = (paid_at IS NOT NULL)),
    CHECK (status <> 'PAID' OR provider_charge_id IS NOT NULL OR confirmed_by IS NOT NULL)
);
CALL app.rls_system('ai_credit_purchases');
REVOKE ALL ON ai_credit_purchases FROM nexo_app;

-- ---------------------------------------------------------------------------
-- SALDO: lotes con vencimiento. Se gasta primero lo que vence antes.
-- ---------------------------------------------------------------------------
CREATE TABLE ai_credit_lots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    source VARCHAR(8) NOT NULL CHECK (source IN ('PURCHASE','PLAN','GIFT')),
    purchase_id UUID NULL,
    period_month DATE NULL CHECK (extract(day FROM period_month) = 1),
    reason VARCHAR(80) NULL,
    credits INTEGER NOT NULL CHECK (credits > 0),
    remaining INTEGER NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, purchase_id),                       -- confirmar dos veces no da el doble
    UNIQUE (tenant_id, period_month),                      -- lo del plan, una vez al mes
    CHECK (remaining BETWEEN 0 AND credits),
    CHECK ((source = 'PURCHASE') = (purchase_id IS NOT NULL)),
    CHECK ((source = 'PLAN') = (period_month IS NOT NULL)),
    CHECK (source <> 'GIFT' OR btrim(coalesce(reason, '')) <> ''),
    FOREIGN KEY (tenant_id, purchase_id) REFERENCES ai_credit_purchases (tenant_id, id)
);
CREATE INDEX ON ai_credit_lots (tenant_id, expires_at) WHERE remaining > 0;

-- Cada pedido a la IA: se aparta antes, se cobra solo lo entregado
CREATE TABLE ai_credit_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    course_id UUID NULL,
    request_key UUID NOT NULL,                             -- un doble toque no cobra dos veces
    description VARCHAR(140) NOT NULL,
    items_json JSONB NOT NULL,                             -- {"LONG":1,"QUESTION":5}
    tariff_json JSONB NOT NULL,                            -- tarifa del momento
    reserved INTEGER NOT NULL CHECK (reserved > 0),
    charged INTEGER NULL,
    status VARCHAR(8) NOT NULL DEFAULT 'RESERVED' CHECK (status IN ('RESERVED','SETTLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    settled_at TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, user_id, request_key),
    CHECK (charged BETWEEN 0 AND reserved),
    CHECK ((status = 'SETTLED') = (charged IS NOT NULL AND settled_at IS NOT NULL)),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id)
);
CREATE INDEX ON ai_credit_jobs (tenant_id, created_at DESC);
CREATE INDEX ON ai_credit_jobs (created_at) WHERE status = 'RESERVED';

-- Libro: solo se agrega. La suma de un lote más lo inicial siempre da su saldo.
CREATE TABLE ai_credit_entries (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id UUID NOT NULL,
    lot_id UUID NOT NULL,
    job_id UUID NULL,                                      -- vacío: devolución de una compra
    delta INTEGER NOT NULL CHECK (delta <> 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, lot_id) REFERENCES ai_credit_lots (tenant_id, id),
    FOREIGN KEY (tenant_id, job_id) REFERENCES ai_credit_jobs (tenant_id, id)
);
CREATE INDEX ON ai_credit_entries (tenant_id, lot_id);
CREATE INDEX ON ai_credit_entries (tenant_id, job_id);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['ai_credit_lots','ai_credit_jobs','ai_credit_entries'] LOOP
    EXECUTE format('CALL app._base(%L)', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %I FROM nexo_app', t);          -- el saldo solo cambia con las funciones
  END LOOP; END $$;
REVOKE UPDATE, DELETE ON ai_credit_entries FROM nexo_platform;
CREATE POLICY c_sel ON ai_credit_lots FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_staff());
CREATE POLICY c_sel ON ai_credit_jobs FOR SELECT USING (tenant_id = app.tenant_id() AND (app.role() IN ('COORDINATOR','SYSTEM') OR app.role() = 'TEACHER' AND user_id = app.user_id()));
CREATE POLICY c_sel ON ai_credit_entries FOR SELECT USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));

CREATE TABLE ai_credit_settings (
    tenant_id UUID PRIMARY KEY REFERENCES tenants (id),
    low_balance_alert INTEGER NOT NULL DEFAULT 20 CHECK (low_balance_alert >= 0),
    teacher_monthly_limit INTEGER NOT NULL DEFAULT 0 CHECK (teacher_monthly_limit >= 0)     -- 0 = sin límite
);
CREATE TABLE ai_credit_requests (                          -- un docente pide más
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    needed INTEGER NULL CHECK (needed > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    closed_at TIMESTAMPTZ NULL,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id)
);
CREATE UNIQUE INDEX one_open_request ON ai_credit_requests (tenant_id, user_id) WHERE closed_at IS NULL;
CALL app._base('ai_credit_settings'); CALL app._base('ai_credit_requests');
CREATE POLICY s_sel ON ai_credit_settings FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_staff());
CREATE POLICY s_wri ON ai_credit_settings USING (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR') WITH CHECK (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR');
CREATE POLICY r_all ON ai_credit_requests USING (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR') WITH CHECK (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR');
CREATE POLICY r_own ON ai_credit_requests FOR SELECT USING (tenant_id = app.tenant_id() AND app.role() = 'TEACHER' AND user_id = app.user_id());
CREATE POLICY r_ins ON ai_credit_requests FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND app.role() = 'TEACHER' AND user_id = app.user_id() AND closed_at IS NULL);

-- ---------------------------------------------------------------------------
-- FUNCIONES: lo único que mueve el saldo
-- ---------------------------------------------------------------------------
CREATE FUNCTION app.ai_balance() RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE WHEN app.is_staff() THEN coalesce((SELECT sum(remaining) FROM ai_credit_lots WHERE tenant_id = app.tenant_id() AND expires_at > now()), 0)::int END $$;

CREATE FUNCTION app.ai_cost(p_items jsonb, p_tariff jsonb) RETURNS integer LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE k text; v text; n integer := 0;
BEGIN
  FOR k, v IN SELECT * FROM jsonb_each_text(p_items) LOOP
    IF NOT p_tariff ? k OR v !~ '^[0-9]{1,3}$' THEN RAISE EXCEPTION 'Pedido de IA no válido' USING ERRCODE = 'check_violation'; END IF;
    n := n + (p_tariff->>k)::int * v::int;
  END LOOP;
  RETURN n;
END $$;

-- Aparta los créditos ANTES de llamar a la IA. El precio sale de la tarifa, nunca del navegador.
CREATE FUNCTION app.ai_reserve(p_key uuid, p_items jsonb, p_description text, p_course uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE tn uuid := app.tenant_id(); u uuid := app.user_id(); j uuid; tar jsonb; need int; lim int; used int; q int; l record;
BEGIN
  IF tn IS NULL OR u IS NULL OR app.role() NOT IN ('TEACHER','COORDINATOR') THEN RAISE EXCEPTION 'Solo el personal crea con IA' USING ERRCODE = 'insufficient_privilege'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ai_credits' || tn::text, 0));       -- dos pedidos a la vez no gastan el mismo saldo
  SELECT id INTO j FROM ai_credit_jobs WHERE tenant_id = tn AND user_id = u AND request_key = p_key;
  IF j IS NOT NULL THEN RETURN j; END IF;
  SELECT jsonb_object_agg(code, credits) INTO tar FROM ai_credit_tariffs;
  need := app.ai_cost(p_items, tar);
  IF need <= 0 THEN RAISE EXCEPTION 'Pedido de IA vacío' USING ERRCODE = 'check_violation'; END IF;
  SELECT teacher_monthly_limit INTO lim FROM ai_credit_settings WHERE tenant_id = tn;
  IF app.role() = 'TEACHER' AND coalesce(lim, 0) > 0 THEN
    SELECT coalesce(sum(coalesce(charged, reserved)), 0) INTO used FROM ai_credit_jobs WHERE tenant_id = tn AND user_id = u
       AND created_at >= date_trunc('month', now() AT TIME ZONE 'America/Lima') AT TIME ZONE 'America/Lima';
    IF used + need > lim THEN RAISE EXCEPTION 'AI_TEACHER_LIMIT' USING ERRCODE = 'restrict_violation'; END IF;
  END IF;
  IF app.ai_balance() < need THEN RAISE EXCEPTION 'AI_CREDITS_REQUIRED' USING ERRCODE = 'restrict_violation'; END IF;
  INSERT INTO ai_credit_jobs (tenant_id, user_id, course_id, request_key, description, items_json, tariff_json, reserved)
    VALUES (tn, u, p_course, p_key, left(p_description, 140), p_items, tar, need) RETURNING id INTO j;
  FOR l IN SELECT id, remaining FROM ai_credit_lots WHERE tenant_id = tn AND remaining > 0 AND expires_at > now() ORDER BY expires_at, created_at, id FOR UPDATE LOOP
    q := least(need, l.remaining);
    UPDATE ai_credit_lots SET remaining = remaining - q WHERE id = l.id;
    INSERT INTO ai_credit_entries (tenant_id, lot_id, job_id, delta) VALUES (tn, l.id, j, -q);
    need := need - q; EXIT WHEN need = 0;
  END LOOP;
  RETURN j;
END $$;

-- Cobra solo lo entregado y devuelve el resto a sus lotes. Un fallo se cierra con '{}': no cuesta nada.
CREATE FUNCTION app.ai_settle(p_job uuid, p_delivered jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE j ai_credit_jobs; ch int; back int; q int; l record; k text;
BEGIN
  IF NOT app.is_system() THEN RAISE EXCEPTION 'Solo el servidor cierra un pedido de IA' USING ERRCODE = 'insufficient_privilege'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ai_credits' || app.tenant_id()::text, 0));
  SELECT * INTO j FROM ai_credit_jobs WHERE tenant_id = app.tenant_id() AND id = p_job FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido de IA desconocido' USING ERRCODE = 'restrict_violation'; END IF;
  IF j.status = 'SETTLED' THEN RETURN j.charged; END IF;
  FOR k IN SELECT jsonb_object_keys(p_delivered) LOOP
    IF coalesce((j.items_json->>k)::int, 0) < (p_delivered->>k)::int THEN RAISE EXCEPTION 'Se entregó más de lo pedido' USING ERRCODE = 'restrict_violation'; END IF;
  END LOOP;
  ch := app.ai_cost(p_delivered, j.tariff_json); back := j.reserved - ch;
  FOR l IN SELECT e.lot_id, -sum(e.delta)::int AS took FROM ai_credit_entries e JOIN ai_credit_lots o ON o.tenant_id = e.tenant_id AND o.id = e.lot_id
            WHERE e.tenant_id = j.tenant_id AND e.job_id = j.id GROUP BY e.lot_id, o.expires_at ORDER BY o.expires_at DESC, e.lot_id LOOP
    EXIT WHEN back = 0;
    q := least(back, l.took);
    -- si el lote venció mientras la IA trabajaba, se le da un día para no perderlo
    UPDATE ai_credit_lots SET remaining = remaining + q, expires_at = greatest(expires_at, now() + interval '1 day') WHERE id = l.lot_id;
    INSERT INTO ai_credit_entries (tenant_id, lot_id, job_id, delta) VALUES (j.tenant_id, l.lot_id, j.id, q);
    back := back - q;
  END LOOP;
  UPDATE ai_credit_jobs SET status = 'SETTLED', charged = ch, settled_at = now() WHERE id = j.id;
  RETURN ch;
END $$;

-- ---------------------------------------------------------------------------
-- CURSOS CREADOS CON IA: borrador de temas y revisión obligatoria
-- ---------------------------------------------------------------------------
CREATE TABLE ai_course_drafts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    created_by UUID NOT NULL,
    title VARCHAR(140) NOT NULL CHECK (btrim(title) <> ''),
    audience VARCHAR(60) NOT NULL,
    level_band VARCHAR(12) NOT NULL DEFAULT 'BASIC' CHECK (level_band IN ('BASIC','INTERMEDIATE','ADVANCED')),
    lesson_length VARCHAR(6) NOT NULL CHECK (lesson_length IN ('SHORT','MEDIUM','LONG')),
    questions_per_topic SMALLINT NOT NULL DEFAULT 5 CHECK (questions_per_topic BETWEEN 0 AND 10),
    used_source BOOLEAN NOT NULL DEFAULT FALSE,             -- el texto pegado no se guarda
    course_id UUID NULL,                                    -- el curso que resultó
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_staff('ai_course_drafts');
CREATE TABLE ai_course_draft_topics (
    tenant_id UUID NOT NULL,
    draft_id UUID NOT NULL,
    position SMALLINT NOT NULL CHECK (position BETWEEN 1 AND 10),
    title VARCHAR(80) NOT NULL CHECK (btrim(title) <> ''),
    goal VARCHAR(140) NOT NULL DEFAULT '',
    status VARCHAR(7) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','WRITING','DONE','FAILED')),
    job_id UUID NULL,
    PRIMARY KEY (tenant_id, draft_id, position),
    CHECK (status <> 'DONE' OR job_id IS NOT NULL),
    FOREIGN KEY (tenant_id, draft_id) REFERENCES ai_course_drafts (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, job_id) REFERENCES ai_credit_jobs (tenant_id, id)
);
CALL app.rls_staff('ai_course_draft_topics');

-- Todo lo creado con IA dentro de un curso nace oculto y no se muestra hasta que una persona lo aprueba
CREATE TABLE ai_review_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    resource_id UUID NULL,
    activity_id UUID NULL,
    reviewed_by UUID NULL,
    reviewed_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (num_nonnulls(resource_id, activity_id) = 1),
    CHECK ((reviewed_by IS NULL) = (reviewed_at IS NULL)),
    UNIQUE (tenant_id, resource_id), UNIQUE (tenant_id, activity_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, resource_id) REFERENCES course_resources (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, activity_id, course_id) REFERENCES course_activities (tenant_id, id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, reviewed_by) REFERENCES users (tenant_id, id)
);
CALL app.rls_staff('ai_review_items');
CREATE FUNCTION app.ai_item_hidden() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.reviewed_by IS NOT NULL THEN RAISE EXCEPTION 'Nace sin revisar' USING ERRCODE = 'restrict_violation'; END IF;
  INSERT INTO course_item_rules (tenant_id, course_id, resource_id, activity_id, is_hidden) VALUES (NEW.tenant_id, NEW.course_id, NEW.resource_id, NEW.activity_id, true)
    ON CONFLICT DO NOTHING;
  UPDATE course_item_rules SET is_hidden = true WHERE tenant_id = NEW.tenant_id AND (resource_id = NEW.resource_id OR activity_id = NEW.activity_id);
  RETURN NULL;
END $$;
CREATE TRIGGER ai_item_hidden AFTER INSERT ON ai_review_items FOR EACH ROW EXECUTE FUNCTION app.ai_item_hidden();
CREATE FUNCTION app.ai_needs_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP = 'DELETE' OR NOT NEW.is_hidden) AND EXISTS (SELECT 1 FROM ai_review_items r WHERE r.tenant_id = OLD.tenant_id AND r.reviewed_by IS NULL
        AND (r.resource_id = OLD.resource_id OR r.activity_id = OLD.activity_id)
        AND (r.resource_id IS NULL OR EXISTS (SELECT 1 FROM course_resources x WHERE x.tenant_id = r.tenant_id AND x.id = r.resource_id))
        AND (r.activity_id IS NULL OR EXISTS (SELECT 1 FROM course_activities x WHERE x.tenant_id = r.tenant_id AND x.id = r.activity_id))) THEN
    RAISE EXCEPTION 'Lo creó la IA: alguien debe revisarlo antes de mostrarlo' USING ERRCODE = 'restrict_violation'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_needs_review BEFORE UPDATE OR DELETE ON course_item_rules FOR EACH ROW EXECUTE FUNCTION app.ai_needs_review();
-- Quien aprueba es quien está conectado; nadie firma por otro
CREATE FUNCTION app.ai_reviewer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by AND (OLD.reviewed_by IS NOT NULL OR NEW.reviewed_by IS DISTINCT FROM app.user_id()) THEN
    RAISE EXCEPTION 'La revisión la firma quien la hace' USING ERRCODE = 'restrict_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_reviewer BEFORE UPDATE ON ai_review_items FOR EACH ROW EXECUTE FUNCTION app.ai_reviewer();

RESET ROLE;
GRANT CREATE ON SCHEMA app TO nexo_platform;
DO $$ DECLARE f regprocedure; BEGIN
  FOREACH f IN ARRAY ARRAY['app.ai_balance()','app.ai_reserve(uuid,jsonb,text,uuid)','app.ai_settle(uuid,jsonb)']::regprocedure[] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO nexo_app', f);
    EXECUTE format('ALTER FUNCTION %s OWNER TO nexo_platform', f);
  END LOOP; END $$;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;

-- Valores de partida. Se cambian en la administración del SaaS.
SET ROLE nexo_platform;
INSERT INTO ai_credit_packs (credits, price) VALUES (100, 29), (500, 119), (2000, 399);
INSERT INTO ai_credit_tariffs VALUES ('QUESTION',1),('SHORT',2),('MEDIUM',3),('LONG',5),('OUTLINE',1);
UPDATE plan_entitlements SET ai_credits_monthly = CASE code WHEN 'PROFESIONAL' THEN 50 WHEN 'BUSINESS' THEN 200 WHEN 'ENTERPRISE' THEN 1000 ELSE 0 END;
RESET ROLE;
