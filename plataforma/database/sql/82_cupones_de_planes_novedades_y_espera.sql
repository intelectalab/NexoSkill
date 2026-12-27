-- Cupones para lo que NexoSkill les vende a las instituciones, novedades dentro de sus campus, lista de espera de un
-- curso lleno, acceso del contacto de la empresa que paga y código de números para las tabletas del aula.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- CUPONES DE PLANES: del equipo; la aplicación de las instituciones no los lee -----
CREATE TABLE platform_coupons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(20) NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{3,20}$'),
    percent_off SMALLINT NOT NULL CHECK (percent_off BETWEEN 1 AND 90),
    max_uses INTEGER NOT NULL CHECK (max_uses BETWEEN 1 AND 100000),
    starts_on DATE NOT NULL,
    ends_on DATE NOT NULL,                            -- ese día todavía vale
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (ends_on >= starts_on)
);
ALTER TABLE tenant_payments
    ADD COLUMN coupon_id UUID NULL REFERENCES platform_coupons (id),
    ADD COLUMN coupon_code VARCHAR(20) NULL,
    ADD COLUMN percent_off SMALLINT NULL,
    ADD CHECK ((coupon_id IS NULL) = (coupon_code IS NULL) AND (coupon_id IS NULL) = (percent_off IS NULL));
-- Una vez por institución. Anular el pago devuelve el uso
CREATE UNIQUE INDEX one_coupon_per_client ON tenant_payments (coupon_id, tenant_id) WHERE coupon_id IS NOT NULL AND voided_at IS NULL;

-- ----- NOVEDADES: las escribe el equipo y las lee el personal de cada institución, por el servidor -----
CREATE TABLE platform_news (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(90) NOT NULL CHECK (btrim(title) <> ''),
    body VARCHAR(600) NOT NULL CHECK (btrim(body) <> ''),
    is_visible BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_coupons, platform_news TO nexo_platform;

-- ----- LISTA DE ESPERA -----
CREATE TABLE course_waitlist (
    tenant_id UUID NOT NULL,
    course_id UUID NOT NULL,
    student_id UUID NOT NULL,
    -- Con la clave del curso entra solo cuando hay lugar; si tiene que comprarlo, se le avisa
    enters_alone BOOLEAN NOT NULL,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    told_at TIMESTAMPTZ NULL,
    PRIMARY KEY (tenant_id, course_id, student_id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, student_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON course_waitlist (tenant_id, course_id, joined_at);
CREATE INDEX ON course_waitlist (tenant_id, student_id);
CALL app._base('course_waitlist');
CREATE POLICY w_sel ON course_waitlist FOR SELECT USING (tenant_id = app.tenant_id() AND (student_id = app.user_id() OR app.is_staff()));
CREATE POLICY w_staff ON course_waitlist USING (tenant_id = app.tenant_id() AND app.is_staff()) WITH CHECK (tenant_id = app.tenant_id() AND app.is_staff());

-- ----- EL CONTACTO DE LA EMPRESA QUE PAGA -----
ALTER TABLE sales_companies
    ADD COLUMN access_hash CHAR(64) NULL UNIQUE,      -- del enlace solo se guarda su huella
    ADD COLUMN access_until TIMESTAMPTZ NULL,
    ADD COLUMN access_seen_at TIMESTAMPTZ NULL,
    ADD CHECK ((access_hash IS NULL) = (access_until IS NULL));
-- La empresa solo ve a quien fue informado de eso
ALTER TABLE sales_company_seats ADD COLUMN informed BOOLEAN NOT NULL DEFAULT FALSE;

-- ----- JARDÍN: números en lugar de la cámara, y tarjetas que se pueden anular -----
ALTER TABLE classroom_doors ADD COLUMN pin_hash CHAR(64) NULL;
ALTER TABLE group_members ADD COLUMN card_number SMALLINT NOT NULL DEFAULT 1;

-- Eliminar un curso con todo lo suyo: matrículas, entregas y notas. Corre con permiso del dueño porque la aplicación no
-- borra notas ni versiones por ningún otro camino. No se elimina si se vendió o si dio certificados: se archiva.
-- Sus preguntas pasan al banco general, porque otros cursos y simulacros pueden estar usándolas.
CREATE FUNCTION app.delete_course(p_course uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
    v_before TEXT := current_setting('app.bypass_rls', true);
    v_tenant uuid := app.tenant_id();
    v_title TEXT;
    v_bank uuid;
    v_general uuid;
    v_works uuid[];
    v_answers uuid[];
BEGIN
    IF v_tenant IS NULL OR NOT app.is_staff() THEN RAISE EXCEPTION 'No puedes eliminar cursos' USING ERRCODE = 'insufficient_privilege'; END IF;
    PERFORM set_config('app.bypass_rls', 'on', true);
    SELECT title INTO v_title FROM courses WHERE tenant_id = v_tenant AND id = p_course FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'COURSE_MISSING'; END IF;
    IF EXISTS (SELECT 1 FROM certificates WHERE tenant_id = v_tenant AND course_id = p_course) THEN RAISE EXCEPTION 'COURSE_CERTIFIED'; END IF;
    IF EXISTS (SELECT 1 FROM sales_order_items WHERE tenant_id = v_tenant AND course_id = p_course)
       OR EXISTS (SELECT 1 FROM sales_company_items WHERE tenant_id = v_tenant AND course_id = p_course)
       OR EXISTS (SELECT 1 FROM sales_subscription_courses WHERE tenant_id = v_tenant AND course_id = p_course) THEN RAISE EXCEPTION 'COURSE_SOLD'; END IF;

    SELECT array_agg(id) INTO v_works FROM assessments WHERE tenant_id = v_tenant AND course_activity_id IN (SELECT id FROM course_activities WHERE tenant_id = v_tenant AND course_id = p_course);
    SELECT array_agg(id) INTO v_answers FROM submissions WHERE tenant_id = v_tenant AND (course_id = p_course OR assessment_id = ANY (v_works)
        OR mock_exam_id IN (SELECT id FROM mock_exams WHERE tenant_id = v_tenant AND course_id = p_course));
    -- Lo que falló aquí sale de su cuaderno de errores: ya no hay respuesta que volver a mirar
    DELETE FROM error_notebook_entries e USING submission_items i WHERE e.tenant_id = v_tenant AND i.tenant_id = v_tenant AND i.id = e.last_wrong_item_id AND i.submission_id = ANY (v_answers);
    DELETE FROM grade_overrides WHERE tenant_id = v_tenant AND submission_id = ANY (v_answers);
    DELETE FROM submissions WHERE tenant_id = v_tenant AND id = ANY (v_answers);
    DELETE FROM gradebook_overrides WHERE tenant_id = v_tenant AND course_id = p_course;
    DELETE FROM task_submissions WHERE tenant_id = v_tenant AND course_id = p_course;
    DELETE FROM assessment_assignments WHERE tenant_id = v_tenant AND assessment_id = ANY (v_works);
    DELETE FROM assessments WHERE tenant_id = v_tenant AND id = ANY (v_works);
    DELETE FROM attendance_sheets WHERE tenant_id = v_tenant AND course_id = p_course;
    DELETE FROM enrollments WHERE tenant_id = v_tenant AND course_id = p_course;
    DELETE FROM course_editions WHERE tenant_id = v_tenant AND course_id = p_course;

    SELECT id INTO v_bank FROM question_banks WHERE tenant_id = v_tenant AND course_id = p_course;
    IF FOUND THEN
        INSERT INTO question_banks (tenant_id, course_id, title, status) VALUES (v_tenant, NULL, 'Banco general', 'PUBLISHED') ON CONFLICT DO NOTHING;
        SELECT id INTO v_general FROM question_banks WHERE tenant_id = v_tenant AND course_id IS NULL;
        UPDATE skills k SET bank_id = v_general,
               unit_title = left(v_title, 60) || ': ' || left(k.unit_title, 80) || CASE WHEN EXISTS (SELECT 1 FROM skills o WHERE o.tenant_id = v_tenant AND o.bank_id = v_general
                    AND o.unit_title = left(v_title, 60) || ': ' || left(k.unit_title, 80) AND o.title = k.title) THEN ' ' || left(k.id::text, 6) ELSE '' END
         WHERE k.tenant_id = v_tenant AND k.bank_id = v_bank;
        UPDATE assessments SET bank_id = v_general WHERE tenant_id = v_tenant AND bank_id = v_bank;
        DELETE FROM question_banks WHERE tenant_id = v_tenant AND id = v_bank;
    END IF;
    UPDATE courses SET published_version_id = NULL, status = 'DRAFT' WHERE tenant_id = v_tenant AND id = p_course;
    DELETE FROM courses WHERE tenant_id = v_tenant AND id = p_course;
    PERFORM set_config('app.bypass_rls', coalesce(v_before, ''), true);
END $$;
REVOKE ALL ON FUNCTION app.delete_course(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.delete_course(uuid) TO nexo_app;
