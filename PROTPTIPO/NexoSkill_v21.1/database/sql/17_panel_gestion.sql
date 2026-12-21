-- ============================================================================
-- 17 · PANEL Y GESTIÓN (docs/21)
-- Ventas, cuotas, comprobantes, cupones, paquetes, soporte, reclamos, horarios, asistencia, auditoría,
-- correos y tableros YA EXISTEN en los módulos reutilizados. Aquí va solo lo que faltaba.
-- ============================================================================
SET ROLE nexo_owner;

-- Qué tarjetas ve cada persona, en qué orden, y cómo dejó el menú
CREATE TABLE panel_preferences (
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    user_id UUID NOT NULL,
    panel VARCHAR(12) NOT NULL CHECK (panel IN ('INSTITUTION','TEACHER','STUDENT')),
    widgets_json JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(widgets_json) = 'array' AND jsonb_array_length(widgets_json) <= 30),
    period_days SMALLINT NOT NULL DEFAULT 30 CHECK (period_days IN (7,30,90,180)),
    menu_collapsed BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id, panel),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_self('panel_preferences');

-- Avisos para toda la institución. Los de un curso siguen en course_announcements.
CREATE TABLE announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    audience VARCHAR(8) NOT NULL DEFAULT 'ALL' CHECK (audience IN ('ALL','STUDENTS','TEACHERS','PARENTS')),
    title VARCHAR(160) NOT NULL CHECK (btrim(title) <> ''),
    body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
    publish_at TIMESTAMPTZ NOT NULL DEFAULT now(),      -- en el futuro = programado
    expires_at TIMESTAMPTZ NULL,
    author_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK (expires_at IS NULL OR expires_at > publish_at),
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON announcements (tenant_id, publish_at DESC);
CALL app._base('announcements');
CREATE POLICY a_sel ON announcements FOR SELECT USING (tenant_id = app.tenant_id() AND (app.is_staff() OR (
    publish_at <= now() AND (expires_at IS NULL OR expires_at > now())
    AND audience IN ('ALL', CASE app.role() WHEN 'STUDENT' THEN 'STUDENTS' WHEN 'PARENT' THEN 'PARENTS' END))));
CREATE POLICY a_all ON announcements USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'))
    WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));

-- Solo eventos escritos a mano. Exámenes, tareas, clases, cuotas y feriados se leen de su propia tabla: nunca se copian aquí.
CREATE TABLE calendar_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    audience VARCHAR(8) NOT NULL DEFAULT 'ALL' CHECK (audience IN ('ALL','STAFF','COURSE','PERSONAL')),
    course_id UUID NULL,
    title VARCHAR(160) NOT NULL CHECK (btrim(title) <> ''),
    starts_at TIMESTAMPTZ NOT NULL,
    duration_minutes SMALLINT NOT NULL DEFAULT 60 CHECK (duration_minutes BETWEEN 5 AND 1440),
    url TEXT NULL CHECK (url ~ '^https://[^[:space:]]+$'),
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((audience = 'COURSE') = (course_id IS NOT NULL)),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON calendar_events (tenant_id, starts_at);
CALL app._base('calendar_events');
CREATE POLICY e_sel ON calendar_events FOR SELECT USING (tenant_id = app.tenant_id() AND (created_by = app.user_id()
    OR audience = 'ALL' OR (audience = 'STAFF' AND app.is_staff()) OR (audience = 'COURSE' AND app.in_course(course_id))));
CREATE POLICY e_ins ON calendar_events FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND created_by = app.user_id()
    AND (audience = 'PERSONAL' OR app.is_staff()));
CREATE POLICY e_upd ON calendar_events FOR UPDATE USING (tenant_id = app.tenant_id() AND (created_by = app.user_id() OR (app.role() = 'COORDINATOR' AND audience <> 'PERSONAL')))
    WITH CHECK (tenant_id = app.tenant_id() AND (audience = 'PERSONAL' OR app.is_staff()));
CREATE POLICY e_del ON calendar_events FOR DELETE USING (tenant_id = app.tenant_id() AND (created_by = app.user_id() OR (app.role() = 'COORDINATOR' AND audience <> 'PERSONAL')));

-- Notas internas en la ficha del alumno. Ni él ni su familia las ven.
CREATE TABLE student_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    student_id UUID NOT NULL,
    note VARCHAR(1000) NOT NULL CHECK (btrim(note) <> ''),
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON student_notes (tenant_id, student_id, created_at DESC);
CALL app.rls_staff('student_notes');

-- El alumno avisa que ya pagó por Yape o transferencia. No activa nada: alguien de la institución lo confirma.
CREATE TABLE payment_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    order_id UUID NOT NULL,
    reported_by UUID NOT NULL,
    method VARCHAR(10) NOT NULL CHECK (method IN ('YAPE','PLIN','TRANSFER','DEPOSIT')),
    reference VARCHAR(40) NOT NULL CHECK (btrim(reference) <> ''),
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    proof_file_id UUID NULL,
    status VARCHAR(8) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REJECTED')),
    resolved_by UUID NULL,
    resolved_at TIMESTAMPTZ NULL,
    reject_reason VARCHAR(300) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((status = 'PENDING') = (resolved_by IS NULL AND resolved_at IS NULL)),
    CHECK ((status = 'REJECTED') = (reject_reason IS NOT NULL)),
    FOREIGN KEY (tenant_id, order_id) REFERENCES orders (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, reported_by) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, proof_file_id) REFERENCES files (tenant_id, id),
    FOREIGN KEY (tenant_id, resolved_by) REFERENCES users (tenant_id, id)
);
CREATE UNIQUE INDEX ON payment_reports (tenant_id, order_id) WHERE status = 'PENDING';
CREATE UNIQUE INDEX ON payment_reports (tenant_id, method, reference) WHERE status = 'ACCEPTED';   -- la misma operación no paga dos órdenes
CALL app._base('payment_reports');
CREATE POLICY p_sel ON payment_reports FOR SELECT USING (tenant_id = app.tenant_id() AND (reported_by = app.user_id() OR app.role() IN ('COORDINATOR','SYSTEM')));
CREATE POLICY p_ins ON payment_reports FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND reported_by = app.user_id() AND status = 'PENDING'
    AND EXISTS (SELECT 1 FROM orders o WHERE o.tenant_id = app.tenant_id() AND o.id = order_id AND o.customer_id = app.user_id()));
CREATE POLICY p_upd ON payment_reports FOR UPDATE USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'))
    WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));

ALTER TABLE campuses
    ADD COLUMN address VARCHAR(200) NULL,
    ADD COLUMN responsible_user_id UUID NULL,
    ADD COLUMN capacity INTEGER NULL CHECK (capacity > 0),
    ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE,
    ADD FOREIGN KEY (tenant_id, responsible_user_id) REFERENCES users (tenant_id, id);

-- Áreas de una empresa y su capacitación obligatoria
CREATE TABLE org_areas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    name VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
    campus_id UUID NULL,
    responsible_user_id UUID NULL,
    UNIQUE (tenant_id, id), UNIQUE (tenant_id, name),
    FOREIGN KEY (tenant_id, campus_id) REFERENCES campuses (tenant_id, id),
    FOREIGN KEY (tenant_id, responsible_user_id) REFERENCES users (tenant_id, id)
);
CREATE TABLE org_area_members (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,                      -- una persona, un área
    area_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, area_id) REFERENCES org_areas (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON org_area_members (tenant_id, area_id);
CREATE TABLE org_area_requirements (
    tenant_id UUID NOT NULL,
    area_id UUID NOT NULL,
    course_id UUID NOT NULL,
    due_days SMALLINT NOT NULL DEFAULT 30 CHECK (due_days BETWEEN 1 AND 365),
    renew_months SMALLINT NULL CHECK (renew_months BETWEEN 1 AND 60),   -- NULL = no vence
    PRIMARY KEY (tenant_id, area_id, course_id),
    FOREIGN KEY (tenant_id, area_id) REFERENCES org_areas (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_staff('org_areas');
CALL app.rls_staff('org_area_members');
CALL app.rls_staff('org_area_requirements');

-- El cumplimiento se calcula: nadie lo escribe a mano
CREATE VIEW area_compliance WITH (security_invoker = true) AS
SELECT r.tenant_id, r.area_id, r.course_id, count(m.user_id) AS people,
       count(*) FILTER (WHERE EXISTS (SELECT 1 FROM enrollments e
          WHERE e.tenant_id = r.tenant_id AND e.course_id = r.course_id AND e.student_id = m.user_id AND e.completed_at IS NOT NULL
            AND (r.renew_months IS NULL OR e.completed_at > now() - make_interval(months => r.renew_months)))) AS up_to_date
  FROM org_area_requirements r
  LEFT JOIN org_area_members m ON m.tenant_id = r.tenant_id AND m.area_id = r.area_id
 GROUP BY r.tenant_id, r.area_id, r.course_id;
GRANT SELECT ON area_compliance TO nexo_app, nexo_platform;

-- «Cuándo entran»: conteo por hora local, sin nombres. daily_activity guarda el día, no la hora.
CREATE TABLE activity_hours (
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    activity_date DATE NOT NULL,
    hour SMALLINT NOT NULL CHECK (hour BETWEEN 0 AND 23),
    visits INTEGER NOT NULL DEFAULT 0 CHECK (visits >= 0),
    PRIMARY KEY (tenant_id, course_id, activity_date, hour),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE
);
CALL app._base('activity_hours');
CREATE POLICY h_sel ON activity_hours FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_staff());
CREATE POLICY h_all ON activity_hours USING (tenant_id = app.tenant_id() AND app.is_system()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_system());

-- Un interesado en un curso de la institución
ALTER TABLE leads ADD COLUMN course_id UUID NULL, ADD FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE SET NULL (course_id);

-- ---------------------------------------------------------------------------
-- Lo que administra el dueño de NexoSkill. Sin tenant_id: son de la plataforma.
-- ---------------------------------------------------------------------------
-- Novedades que aparecen dentro de todos los campus
CREATE TABLE platform_news (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(160) NOT NULL CHECK (btrim(title) <> ''),
    body_md TEXT NOT NULL,
    audience VARCHAR(5) NOT NULL DEFAULT 'STAFF' CHECK (audience IN ('STAFF','ADMIN')),   -- nunca a alumnos ni familias
    publish_at TIMESTAMPTZ NULL,                -- NULL = borrador
    expires_at TIMESTAMPTZ NULL,
    created_by UUID NULL REFERENCES platform_admins (id),
    CHECK (expires_at IS NULL OR expires_at > publish_at)
);
ALTER TABLE platform_news ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_news FORCE ROW LEVEL SECURITY;
CREATE POLICY platform_all ON platform_news TO nexo_platform USING (true) WITH CHECK (true);
CREATE POLICY n_sel ON platform_news FOR SELECT TO nexo_app USING (publish_at <= now() AND (expires_at IS NULL OR expires_at > now())
    AND (app.role() = 'COORDINATOR' OR (audience = 'STAFF' AND app.role() = 'TEACHER')));
GRANT SELECT ON platform_news TO nexo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_news TO nexo_platform;

CREATE TABLE platform_news_reads (
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    news_id UUID NOT NULL REFERENCES platform_news (id) ON DELETE CASCADE,
    read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id, news_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_self('platform_news_reads');

-- Cupones para instituciones que contratan NexoSkill. La aplicación del cliente no los lee: los valida Billing con pgsql_platform.
CREATE TABLE plan_coupons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(20) NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{3,20}$'),
    percent_off SMALLINT NOT NULL CHECK (percent_off BETWEEN 1 AND 100),
    plan_id UUID NULL REFERENCES plans (id),    -- NULL = cualquier plan
    max_uses INTEGER NOT NULL CHECK (max_uses > 0),
    used_count INTEGER NOT NULL DEFAULT 0,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    CHECK (used_count BETWEEN 0 AND max_uses),  -- con el UPDATE atómico, dos compras a la vez no pasan el límite
    CHECK (ends_at > starts_at)
);
GRANT SELECT, INSERT, UPDATE ON plan_coupons TO nexo_platform;
ALTER TABLE plan_orders
    ADD COLUMN plan_coupon_code VARCHAR(20) NULL,
    ADD COLUMN discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0);

RESET ROLE;
