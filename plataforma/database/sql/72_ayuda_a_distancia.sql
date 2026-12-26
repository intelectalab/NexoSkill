-- Ver el aula de un cliente para ayudarlo: lo pide soporte desde un ticket, lo acepta la institución, dura 60 minutos y es solo para mirar.
-- Corre como nexo_owner, dentro de una migración de Laravel.

CREATE TABLE support_visits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    ticket_id UUID NOT NULL,
    asked_by UUID NOT NULL REFERENCES platform_admins (id),
    asked_name VARCHAR(120) NOT NULL,                 -- la institución no lee la tabla del equipo
    reason VARCHAR(300) NOT NULL CHECK (btrim(reason) <> ''),
    asked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    decided_by UUID NULL,                             -- con los permisos de esta persona se mira
    decided_at TIMESTAMPTZ NULL,
    allowed BOOLEAN NULL,
    ends_at TIMESTAMPTZ NULL,
    closed_at TIMESTAMPTZ NULL,                       -- la cortó la institución, o soporte terminó antes
    door_hash CHAR(64) NULL UNIQUE,                   -- el paso del panel del equipo al aula: un solo uso
    door_until TIMESTAMPTZ NULL,
    UNIQUE (tenant_id, id),
    CHECK ((decided_at IS NULL) = (allowed IS NULL) AND (decided_at IS NULL) = (decided_by IS NULL)),
    CHECK ((ends_at IS NULL) = (allowed IS NOT TRUE)),
    CHECK (ends_at <= decided_at + interval '60 minutes'),
    CHECK ((door_hash IS NULL) = (door_until IS NULL)),
    FOREIGN KEY (tenant_id, ticket_id) REFERENCES support_tickets (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, decided_by) REFERENCES users (tenant_id, id)
);
CREATE UNIQUE INDEX one_visit_waiting ON support_visits (ticket_id) WHERE decided_at IS NULL AND closed_at IS NULL;
CREATE INDEX ON support_visits (tenant_id, ticket_id, asked_at DESC);
CALL app._base('support_visits');
CREATE POLICY v_sel ON support_visits FOR SELECT USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));
CREATE POLICY v_upd ON support_visits FOR UPDATE USING (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR') WITH CHECK (tenant_id = app.tenant_id() AND app.role() = 'COORDINATOR');
-- El equipo pide y la institución decide: ninguno puede hacer lo del otro, ni con una consulta mal escrita
REVOKE ALL ON support_visits FROM nexo_app, nexo_platform;
GRANT SELECT (id, tenant_id, ticket_id, asked_name, reason, asked_at, decided_by, decided_at, allowed, ends_at, closed_at) ON support_visits TO nexo_app;
GRANT UPDATE (decided_by, decided_at, allowed, ends_at, closed_at) ON support_visits TO nexo_app;
GRANT SELECT ON support_visits TO nexo_platform;
GRANT INSERT (id, tenant_id, ticket_id, asked_by, asked_name, reason) ON support_visits TO nexo_platform;
GRANT UPDATE (closed_at, door_hash, door_until) ON support_visits TO nexo_platform;

CREATE FUNCTION app.lock_support_visit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.closed_at IS NOT NULL OR (OLD.decided_at IS NOT NULL AND (NEW.decided_at, NEW.decided_by, NEW.allowed, NEW.ends_at) IS DISTINCT FROM (OLD.decided_at, OLD.decided_by, OLD.allowed, OLD.ends_at)) THEN
    RAISE EXCEPTION 'Lo decidido sobre una visita no se cambia' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER support_visits_lock BEFORE UPDATE ON support_visits FOR EACH ROW EXECUTE FUNCTION app.lock_support_visit();

-- Hasta cuándo sigue abierta. Nulo: terminó, la cortaron, o quien la pidió ya no atiende
CREATE FUNCTION app.support_visit_until(p_visit UUID) RETURNS TIMESTAMPTZ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT v.ends_at FROM support_visits v JOIN platform_admins a ON a.id = v.asked_by
   WHERE v.id = p_visit AND v.tenant_id = app.tenant_id() AND v.allowed AND v.closed_at IS NULL AND v.ends_at > now() AND a.status = 'ACTIVE'
     AND EXISTS (SELECT 1 FROM platform_admin_roles x JOIN platform_roles r ON r.id = x.role_id
                  WHERE x.admin_id = a.id AND (r.is_owner OR EXISTS (SELECT 1 FROM platform_role_permissions p WHERE p.role_id = r.id AND p.permission = 'support'))) $$;

-- Usa el paso y dice qué visita es y con los ojos de quién se mira
CREATE FUNCTION app.enter_support_visit(p_door TEXT) RETURNS TABLE (visit UUID, person UUID) LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE support_visits SET door_hash = NULL, door_until = NULL
   WHERE tenant_id = app.tenant_id() AND door_hash = p_door AND door_until > now() AND app.support_visit_until(id) IS NOT NULL
  RETURNING id, decided_by $$;

-- Cada pantalla que se abrió queda una vez en la auditoría de la institución
CREATE FUNCTION app.support_visit_saw(p_visit UUID, p_what TEXT) RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO audit_events (tenant_id, platform_admin_id, action, subject_type, subject_id, changes_json)
  SELECT v.tenant_id, v.asked_by, 'support.saw', 'support_visit', v.id, jsonb_build_object('name', p_what) FROM support_visits v
   WHERE v.id = p_visit AND v.tenant_id = app.tenant_id()
     AND NOT EXISTS (SELECT 1 FROM audit_events e WHERE e.tenant_id = v.tenant_id AND e.subject_type = 'support_visit' AND e.subject_id = v.id AND e.action = 'support.saw' AND e.changes_json ->> 'name' = p_what) $$;

GRANT CREATE ON SCHEMA app TO nexo_platform;
DO $$ DECLARE f regprocedure; BEGIN
  FOREACH f IN ARRAY ARRAY['app.support_visit_until(uuid)','app.enter_support_visit(text)','app.support_visit_saw(uuid,text)']::regprocedure[] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO nexo_app', f);
    EXECUTE format('ALTER FUNCTION %s OWNER TO nexo_platform', f);
  END LOOP;
END $$;
REVOKE CREATE ON SCHEMA app FROM nexo_platform;
