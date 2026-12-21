-- ============================================================================
-- PRUEBAS DE AISLAMIENTO. Se ejecutan como nexo_app (nunca como superusuario).
-- Cada comprobación lanza excepción si falla. Todo se revierte al final.
-- ============================================================================
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t; GRANT USAGE ON SCHEMA t TO nexo_app, nexo_owner, nexo_platform;
CREATE FUNCTION t.ctx(ten text, usr text, rol text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('app.tenant_id', ten, true), set_config('app.user_id', usr, true), set_config('app.user_role', rol, true); SELECT; $$;
CREATE FUNCTION t.eq(name text, got bigint, want bigint) RETURNS text LANGUAGE plpgsql AS $$
BEGIN IF got IS DISTINCT FROM want THEN RAISE EXCEPTION 'FALLA: % (obtuve %, esperaba %)', name, got, want; END IF; RETURN 'OK  ' || name; END $$;
CREATE FUNCTION t.denied(name text, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n bigint; BEGIN
  BEGIN EXECUTE q; GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege OR foreign_key_violation OR restrict_violation OR unique_violation OR check_violation OR not_null_violation THEN RETURN 'OK  ' || name || ' [' || SQLSTATE || ']'; END;
  IF n = 0 THEN RETURN 'OK  ' || name || ' [0 filas]'; END IF;
  RAISE EXCEPTION 'FALLA: % se permitió', name; END $$;

-- Escenario: academias A y B con el MISMO código de curso y una alumna compartida (u1).
SET ROLE nexo_owner; SELECT set_config('app.bypass_rls','on',true);   -- como una migración
INSERT INTO tenants (id,name,slug,status) VALUES ('a0000000-0000-0000-0000-000000000000','Academia A','a','ACTIVE'),('b0000000-0000-0000-0000-000000000000','Academia B','b','ACTIVE');
INSERT INTO users (id,tenant_id,email,first_name,last_name)
 SELECT ('10000000-0000-0000-0000-00000000000'||v.i)::uuid, (CASE v.k WHEN '0' THEN '00000000-0000-0000-0000-000000000001' ELSE v.k||'0000000-0000-0000-0000-000000000000' END)::uuid, 'u'||least(v.i,v.i%6)||'@t.pe','Usuario','U'||v.i
   FROM (VALUES (1,'a'),(2,'a'),(3,'a'),(4,'a'),(5,'0'),(6,'0'),(7,'b'),(8,'b')) v(i,k);
-- A: u1 alumna, u2 alumno, u3 docente, u4 apoderado de u1 · B: u7 alumna (mismo correo que u1), u8 docente · Portal: u5 y u6
INSERT INTO courses (id,tenant_id,title) VALUES ('c5000000-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-000000000000','Matemática'),('c5000000-0000-0000-0000-00000000000b','b0000000-0000-0000-0000-000000000000','Matemática');
INSERT INTO tenant_profiles (tenant_id,segment) VALUES ('a0000000-0000-0000-0000-000000000000','ACADEMIA'),('b0000000-0000-0000-0000-000000000000','ACADEMIA');
SELECT set_config('app.bypass_rls','off',true);
RESET ROLE; SET ROLE nexo_platform;
INSERT INTO guardian_links (tenant_id,guardian_user_id,student_user_id,relationship,verified_at) VALUES
 ('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','PADRE',now());
DO $$ DECLARE tn uuid; k text; qid uuid; vid uuid; sid uuid; iid uuid; u uuid; BEGIN
 FOREACH k IN ARRAY ARRAY['a','b','0'] LOOP
  tn := CASE k WHEN '0' THEN '00000000-0000-0000-0000-000000000001' ELSE (k||'0000000-0000-0000-0000-000000000000') END::uuid;
  INSERT INTO question_banks (id,tenant_id,title,segment,status) VALUES (('c0000000-0000-0000-0000-00000000000'||k)::uuid,tn,'Banco '||k,'PRE','PUBLISHED');
  INSERT INTO skills (id,tenant_id,bank_id,unit_title,title,concept_html,complexity_level) VALUES (('d0000000-0000-0000-0000-00000000000'||k)::uuid,tn,('c0000000-0000-0000-0000-00000000000'||k)::uuid,'U','Tema '||k,'<p>x</p>',2);
  INSERT INTO questions (id,tenant_id,skill_id,complexity_level) VALUES (('e0000000-0000-0000-0000-00000000000'||k)::uuid,tn,('d0000000-0000-0000-0000-00000000000'||k)::uuid,2) RETURNING id INTO qid;
  INSERT INTO question_versions (id,tenant_id,question_id,version_number,kind,prompt_json) VALUES (('f0000000-0000-0000-0000-00000000000'||k)::uuid,tn,qid,1,'single','{}') RETURNING id INTO vid;
  INSERT INTO question_version_secrets (tenant_id,question_version_id,answer_key_json,explanation_html) VALUES (tn,vid,'{"correct":"c"}','x');
  UPDATE question_versions SET is_frozen=true WHERE id=vid;
  UPDATE questions SET current_version_id=vid, status='PUBLISHED' WHERE id=qid;
  FOREACH u IN ARRAY CASE k WHEN 'a' THEN ARRAY['10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002'] WHEN 'b' THEN ARRAY['10000000-0000-0000-0000-000000000007'] ELSE ARRAY['10000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000006'] END::uuid[] LOOP
   INSERT INTO submissions (tenant_id,user_id,mode,skill_id,status,grade_20,finished_at) VALUES (tn,u,'LESSON',('d0000000-0000-0000-0000-00000000000'||k)::uuid,'FINISHED',15,now()) RETURNING id INTO sid;
   INSERT INTO submission_items (tenant_id,submission_id,user_id,position,question_version_id,max_points) VALUES (tn,sid,u,1,vid,1) RETURNING id INTO iid;
   INSERT INTO submission_answers (tenant_id,submission_item_id,user_id,attempt_number,response_json,is_correct,points_obtained,idempotency_key,request_hash,response_body) VALUES (tn,iid,u,1,'{}',true,1,gen_random_uuid(),'x','{}');
   INSERT INTO ai_conversations (tenant_id,user_id,skill_id) VALUES (tn,u,('d0000000-0000-0000-0000-00000000000'||k)::uuid);
  END LOOP;
 END LOOP; END $$;
RESET ROLE;

SET ROLE nexo_app;
\pset tuples_only on
SELECT t.eq('la prueba NO corre como superusuario', (SELECT count(*) FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)), 0);

-- 1. Sin contexto no se ve nada y no hay error (conexión reutilizada)
SELECT t.ctx('','','');
SELECT t.eq('sin contexto: 0 notas', (SELECT count(*) FROM submissions), 0);
SELECT t.eq('sin contexto: 0 usuarios', (SELECT count(*) FROM users), 0);

-- 2. Barrido de TODAS las tablas con tenant_id, con el rol más permisivo del tenant A
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','SYSTEM');
DO $$ DECLARE r record; n bigint; c int := 0; BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname='tenant_id'
            WHERE c.relkind='r' AND c.relnamespace='public'::regnamespace AND has_table_privilege('nexo_app',c.oid,'SELECT') LOOP
    EXECUTE format('SELECT count(*) FROM %I WHERE tenant_id <> app.tenant_id()', r.relname) INTO n; c := c+1;
    IF n > 0 THEN RAISE EXCEPTION 'FALLA: % muestra % filas de otro tenant', r.relname, n; END IF;
  END LOOP; RAISE INFO 'OK  barrido de % tablas: 0 filas ajenas', c; END $$;

-- 3. Alumna compartida dentro de A
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('mismo nombre de curso: ve solo el de A', (SELECT count(*) FROM courses WHERE title='Matemática'), 1);
SELECT t.eq('ve solo su nota en A', (SELECT count(*) FROM submissions), 1);
SELECT t.eq('NO puede leer claves de respuesta', (SELECT count(*) FROM question_version_secrets), 0);
SELECT t.eq('sí ve el enunciado publicado', (SELECT count(*) FROM question_versions), 1);
SELECT t.eq('el perfil se creó solo y ve únicamente el suyo', (SELECT count(*) FROM learner_profiles), 1);
UPDATE learner_profiles SET daily_goal=30;
SELECT t.denied('no se sube las gemas', $$UPDATE learner_profiles SET gems_balance=999$$);
SELECT t.denied('no puede cambiarse la nota', $$UPDATE submissions SET grade_20=20$$);
SELECT t.denied('no puede regalarse gemas', $$INSERT INTO reward_ledger (tenant_id,user_id,currency,amount,source_type,source_key) VALUES (app.tenant_id(),app.user_id(),'GEMS',999,'BADGE','x')$$);
SELECT t.denied('no puede escribir en B', $$INSERT INTO student_learning_paths (tenant_id,user_id,title) VALUES ('b0000000-0000-0000-0000-000000000000',app.user_id(),'x')$$);
INSERT INTO student_learning_paths (id,tenant_id,user_id,title) VALUES ('90000000-0000-0000-0000-000000000000',app.tenant_id(),app.user_id(),'Mi ruta');
SELECT t.denied('su ruta en A no acepta un tema de B', $$INSERT INTO student_path_items (tenant_id,path_id,user_id,skill_id) VALUES (app.tenant_id(),'90000000-0000-0000-0000-000000000000',app.user_id(),'d0000000-0000-0000-0000-00000000000b')$$);

-- 4. Apoderado: ve a su hija, no a otros; no escribe ni borra; no lee sus chats con la IA
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','PARENT');
SELECT t.eq('apoderado ve solo las notas de su hija', (SELECT count(*) FROM submissions), 1);
SELECT t.eq('apoderado ve la ruta de su hija', (SELECT count(*) FROM student_learning_paths), 1);
SELECT t.eq('apoderado no lee chats con la IA', (SELECT count(*) FROM ai_conversations), 0);
SELECT t.denied('apoderado no borra la ruta', $$DELETE FROM student_learning_paths$$);

-- 5. Docente
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
SELECT t.eq('docente ve las 2 notas de A', (SELECT count(*) FROM submissions), 2);
SELECT t.eq('docente ve la clave de su banco', (SELECT count(*) FROM question_version_secrets), 1);
SELECT t.eq('docente no lee chats privados con la IA', (SELECT count(*) FROM ai_conversations), 0);
SELECT t.denied('versión publicada es inmutable', $$UPDATE question_versions SET prompt_json='{"x":1}'$$);
SELECT t.denied('clave publicada es inmutable', $$UPDATE question_version_secrets SET answer_key_json='{}'$$);
SELECT t.denied('docente no cambia módulos ni cuotas', $$UPDATE tenant_profiles SET module_overrides='{"moodle":true}'$$);
SELECT t.denied('docente no cambia derechos del plan', $$UPDATE plan_entitlements SET max_concurrent_exam_takers=9999$$);
SELECT t.denied('docente no enlaza un curso de otra institución', $$INSERT INTO course_editions (tenant_id,course_id,name,period) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000b','X','2027')$$);

-- 6. B2C: comparten tenant, pero no se ven entre sí
SELECT t.ctx('00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005','STUDENT');
SELECT t.eq('B2C: ve solo su nota', (SELECT count(*) FROM submissions), 1);
SELECT t.eq('B2C: ve solo su perfil', (SELECT count(*) FROM learner_profiles), 1);
SELECT t.eq('B2C: ve solo sus respuestas', (SELECT count(*) FROM submission_answers), 1);

-- 7. Doble pago del mismo premio
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','SYSTEM');
INSERT INTO reward_ledger (tenant_id,user_id,currency,amount,source_type,source_key) VALUES (app.tenant_id(),app.user_id(),'GEMS',50,'ASSESSMENT_PRIZE','reto-1');
SELECT t.denied('el mismo premio no se paga dos veces', $$INSERT INTO reward_ledger (tenant_id,user_id,currency,amount,source_type,source_key) VALUES (app.tenant_id(),app.user_id(),'GEMS',50,'ASSESSMENT_PRIZE','reto-1')$$);
SELECT t.denied('el libro de gemas no se edita', $$UPDATE reward_ledger SET amount=9999$$);

-- 8. Novedades de la v6: exámenes, clases, infantil, IA y Moodle
RESET ROLE; SET ROLE nexo_owner; SELECT set_config('app.bypass_rls','on',true);
GRANT INSERT, UPDATE, SELECT ON enrollments, orders, order_items, currencies TO nexo_platform;
CREATE POLICY prueba ON enrollments TO nexo_platform USING (true) WITH CHECK (true);
INSERT INTO files (id,tenant_id,purpose,visibility,disk,path,original_name,mime_type,size_bytes,checksum) VALUES ('f1000000-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-000000000000','exam_work','private','s3','x','hoja.jpg','image/jpeg',9,repeat('0',64));
INSERT INTO files (id,tenant_id,purpose,visibility,disk,path,original_name,mime_type,size_bytes,checksum) VALUES ('f1000000-0000-0000-0000-00000000000b','b0000000-0000-0000-0000-000000000000','exam_work','private','s3','x','hoja.jpg','image/jpeg',9,repeat('0',64));
SELECT set_config('app.bypass_rls','off',true); RESET ROLE; SET ROLE nexo_platform;
DO $$ DECLARE st uuid; te uuid; tn uuid; k text; a uuid; s uuid; asg uuid; sid uuid; iid uuid; lc uuid; j uuid; BEGIN
 FOREACH k IN ARRAY ARRAY['a','b'] LOOP
  tn := (k||'0000000-0000-0000-0000-000000000000')::uuid;
  st := CASE k WHEN 'a' THEN '10000000-0000-0000-0000-000000000001' ELSE '10000000-0000-0000-0000-000000000007' END::uuid;
  te := CASE k WHEN 'a' THEN '10000000-0000-0000-0000-000000000003' ELSE '10000000-0000-0000-0000-000000000008' END::uuid;
  INSERT INTO course_editions (tenant_id,course_id,name,period) VALUES (tn,('c5000000-0000-0000-0000-00000000000'||k)::uuid,'S1','2027-I') RETURNING id INTO s;
  INSERT INTO enrollments (id,tenant_id,course_id,student_id,enrolled_at,edition_id) VALUES (gen_random_uuid(),tn,('c5000000-0000-0000-0000-00000000000'||k)::uuid,st,now(),s);
  INSERT INTO assessments (id,tenant_id,bank_id,title,mode,complexity_level,duration_minutes,on_time_expired,grace_minutes,behaviour,status)
   VALUES (('a5000000-0000-0000-0000-00000000000'||k)::uuid,tn,('c0000000-0000-0000-0000-00000000000'||k)::uuid,'Parcial','EXAM',2,60,'GRACE',5,'DEFERRED','PUBLISHED') RETURNING id INTO a;
  INSERT INTO assessment_access_rules (tenant_id,assessment_id,access_code_hash) VALUES (tn,a,'argon2id');
  INSERT INTO assessment_assignments (tenant_id,assessment_id,edition_id,expected_takers) VALUES (tn,a,s,38) RETURNING id INTO asg;
  INSERT INTO assessment_overrides (tenant_id,assignment_id,user_id,duration_minutes,created_by) VALUES (tn,asg,st,90,te);
  INSERT INTO submissions (tenant_id,user_id,mode,assessment_id,assignment_id,status,finished_at,end_reason) VALUES (tn,st,'EXAM',a,asg,'IN_REVIEW',now(),'SUBMITTED') RETURNING id INTO sid;
  INSERT INTO submission_items (tenant_id,submission_id,user_id,position,question_version_id,max_points,score_fraction,certainty) VALUES (tn,sid,st,1,('f0000000-0000-0000-0000-00000000000'||k)::uuid,2,-0.25,3) RETURNING id INTO iid;
  INSERT INTO exam_events (tenant_id,submission_id,user_id,event_type) VALUES (tn,sid,st,'WINDOW_EXIT');
  INSERT INTO submission_work_files (tenant_id,submission_item_id,user_id,file_id) VALUES (tn,iid,st,('f1000000-0000-0000-0000-00000000000'||k)::uuid);
  INSERT INTO manual_reviews (tenant_id,submission_item_id,user_id,criteria_json,points_awarded,reviewed_by) VALUES (tn,iid,st,'[]',1,te);
  INSERT INTO manual_review_hints (tenant_id,submission_item_id,suggestion_json,model) VALUES (tn,iid,'{}','m');
  INSERT INTO class_sessions (tenant_id,edition_id,host_user_id,title,starts_at,duration_minutes,provider,join_url) VALUES (tn,s,st,'Repaso',now(),60,'MEET','https://meet.google.com/x') RETURNING id INTO lc;
  INSERT INTO class_session_joins (tenant_id,class_session_id,user_id) VALUES (tn,lc,st);
  INSERT INTO kid_profiles (tenant_id,user_id,nickname,age_band) VALUES (tn,st,'Killa','3-5');
  INSERT INTO kid_progress (tenant_id,user_id,activity_code,best_stars) VALUES (tn,st,'3-5:num:0',3);
  INSERT INTO kid_daily_minutes (tenant_id,user_id,local_date,minutes) VALUES (tn,st,current_date,4);
  INSERT INTO ai_question_jobs (tenant_id,skill_id,complexity_level,kinds,requested_count,provider,model,prompt_version,created_by) VALUES (tn,('d0000000-0000-0000-0000-00000000000'||k)::uuid,2,'{single}',4,'p','m','1',te) RETURNING id INTO j;
  INSERT INTO ai_question_drafts (tenant_id,job_id,kind,draft_json) VALUES (tn,j,'single','{}');
  INSERT INTO lti_registrations (tenant_id,token_hash,expires_at,created_by) VALUES (tn,repeat(k,64),now()+interval '1 hour',te);
  INSERT INTO qtype_sites (tenant_id,site_url,key_id,secret_encrypted) VALUES (tn,'https://m.pe','k'||k,'s') RETURNING id INTO j;
  INSERT INTO qtype_instances (tenant_id,site_id,attempt_ref,question_version_id,seed) VALUES (tn,j,'r1',('f0000000-0000-0000-0000-00000000000'||k)::uuid,1);
  INSERT INTO learner_plans (id,tenant_id,code,name,price_monthly,max_complexity_level) VALUES (('1a000000-0000-0000-0000-00000000000'||k)::uuid,tn,'P','Plan',25,4);
  INSERT INTO notification_preferences (tenant_id,user_id,channel) VALUES (tn,st,'EMAIL');
 END LOOP; END $$;
RESET ROLE; SET ROLE nexo_app;
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','SYSTEM');
DO $$ DECLARE r record; n bigint; m bigint; c int := 0; BEGIN
  FOR r IN SELECT unnest(ARRAY['assessment_access_rules','assessment_overrides','exam_events','submission_work_files','manual_reviews','manual_review_hints','class_sessions','class_session_joins','kid_profiles','kid_progress','kid_daily_minutes','ai_question_jobs','ai_question_drafts','lti_registrations','qtype_sites','qtype_instances','course_editions','learner_plans']) AS relname LOOP
    EXECUTE format('SELECT count(*), count(*) FILTER (WHERE tenant_id <> app.tenant_id()) FROM %I', r.relname) INTO n, m; c := c+1;
    IF n <> 1 OR m <> 0 THEN RAISE EXCEPTION 'FALLA: % devuelve % filas, % ajenas', r.relname, n, m; END IF;
  END LOOP; RAISE INFO 'OK  % tablas nuevas: solo la fila propia', c; END $$;
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('alumno no lee la clave de ingreso ni las redes', (SELECT count(*) FROM assessment_access_rules), 0);
SELECT t.eq('alumno ve su excepción de tiempo', (SELECT count(*) FROM assessment_overrides), 1);
SELECT t.denied('alumno no se da más tiempo', $$UPDATE assessment_overrides SET duration_minutes=999$$);
SELECT t.denied('alumno no borra sus salidas de ventana', $$DELETE FROM exam_events$$);
SELECT t.denied('alumno no cambia su hora de cierre', $$UPDATE submissions SET expires_at=now()+interval '1 day'$$);
SELECT t.eq('alumno ve la foto de su desarrollo', (SELECT count(*) FROM submission_work_files), 1);
SELECT t.denied('alumno no cambia la foto después de entregar', $$UPDATE submission_work_files SET page=2$$);
SELECT t.eq('alumno no ve una revisión sin publicar', (SELECT count(*) FROM manual_reviews), 0);
SELECT t.eq('alumno no ve la sugerencia de la IA', (SELECT count(*) FROM manual_review_hints), 0);
SELECT t.eq('alumno matriculado ve su clase', (SELECT count(*) FROM class_sessions), 1);
SELECT t.denied('alumno no crea borradores de IA', $$INSERT INTO ai_question_jobs (tenant_id,skill_id,complexity_level,kinds,requested_count,provider,model,prompt_version,created_by) VALUES (app.tenant_id(),'d0000000-0000-0000-0000-00000000000a',1,'{single}',1,'p','m','1',app.user_id())$$);
SELECT t.denied('el niño no se regala figuritas', $$UPDATE kid_progress SET sticker_code='gato'$$);
SELECT t.denied('el niño no cambia su límite de tiempo', $$UPDATE kid_profiles SET daily_limit_minutes=60$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','STUDENT');
SELECT t.eq('quien no está matriculado no ve el enlace de la sala', (SELECT count(*) FROM class_sessions), 0);
SELECT t.eq('un alumno no ve el desarrollo de otro', (SELECT count(*) FROM submission_work_files), 0);
SELECT t.eq('un alumno no ve el progreso de otro niño', (SELECT count(*) FROM kid_progress), 0);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','PARENT');
UPDATE kid_profiles SET daily_limit_minutes=30;
SELECT t.eq('el apoderado verificado ajusta el límite de su hija', (SELECT count(*) FROM kid_profiles WHERE daily_limit_minutes=30), 1);
SELECT t.denied('el apoderado no cambia estrellas', $$UPDATE kid_progress SET best_stars=1$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
UPDATE manual_reviews SET released_at=now();
SELECT t.denied('una nota no se publica sin revisor', $$UPDATE manual_reviews SET reviewed_by=NULL$$);
SELECT t.denied('una clase exige https', $$UPDATE class_sessions SET join_url='javascript:alert(1)'$$);
SELECT t.denied('un tipo de pregunta inexistente se rechaza', $$INSERT INTO question_versions (tenant_id,question_id,version_number,kind,prompt_json) VALUES (app.tenant_id(),'e0000000-0000-0000-0000-00000000000a',9,'inventado','{}')$$);
SELECT t.denied('una pregunta de IA no se publica sin revisión', $$UPDATE questions SET origin='AI', reviewed_by=NULL$$);
SELECT t.denied('gracia sin minutos se rechaza', $$UPDATE assessments SET grace_minutes=NULL$$);
SELECT t.denied('el docente no lee el secreto del complemento de Moodle', $$UPDATE qtype_sites SET status='REVOKED'$$);
SELECT t.denied('el docente no mueve categorías de plan', $$DELETE FROM plan_cost_categories$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('alumno ve la revisión ya publicada', (SELECT count(*) FROM manual_reviews), 1);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','SYSTEM');
SELECT t.denied('aviso con enlace externo se rechaza', $$INSERT INTO notifications (tenant_id,user_id,channel,template_code,dedupe_key,action_path) VALUES (app.tenant_id(),app.user_id(),'IN_APP','x','x','//malo.com')$$);
SELECT t.ctx('','','');
SELECT t.eq('registro LTI se resuelve sin contexto', (SELECT count(*) FROM app.resolve_lti_registration(repeat('a',64))), 1);
SELECT t.eq('el complemento de Moodle se resuelve por su clave', (SELECT count(*) FROM app.resolve_qtype_site('ka')), 1);
SELECT t.eq('un token de registro falso no resuelve', (SELECT count(*) FROM app.resolve_lti_registration('x')), 0);

-- 9. Pedidos: un producto por línea, y nunca el plan de otra institución
RESET ROLE; SET ROLE nexo_owner; SELECT set_config('app.bypass_rls','on',true);
DO $$ DECLARE cur uuid; BEGIN
  SELECT id INTO cur FROM currencies LIMIT 1;
  IF cur IS NULL THEN RAISE EXCEPTION 'FALTA la moneda base'; END IF;
  INSERT INTO orders (id,tenant_id,number,customer_id,currency_id,subtotal_amount,discount_amount,total_amount,status)
   VALUES ('0d000000-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-000000000000',1,'10000000-0000-0000-0000-000000000001',cur,25,0,25,'PENDING'); END $$;
INSERT INTO order_items (id,tenant_id,order_id,learner_plan_id,title,unit_price,quantity,total_amount) VALUES (gen_random_uuid(),'a0000000-0000-0000-0000-000000000000','0d000000-0000-0000-0000-00000000000a','1a000000-0000-0000-0000-00000000000a','Plan',25,1,25);
SELECT t.eq('un pedido puede llevar un plan de autoformación', (SELECT count(*) FROM order_items WHERE learner_plan_id IS NOT NULL), 1);
SELECT t.denied('una línea sin producto se rechaza', $$INSERT INTO order_items (id,tenant_id,order_id,title,unit_price,quantity,total_amount) VALUES (gen_random_uuid(),'a0000000-0000-0000-0000-000000000000','0d000000-0000-0000-0000-00000000000a','x',1,1,1)$$);
SELECT t.denied('un pedido de A no vende un plan de B', $$INSERT INTO order_items (id,tenant_id,order_id,learner_plan_id,title,unit_price,quantity,total_amount) VALUES (gen_random_uuid(),'a0000000-0000-0000-0000-000000000000','0d000000-0000-0000-0000-00000000000a','1a000000-0000-0000-0000-00000000000b','x',1,1,1)$$);
-- 10. Tareas: escala, varios archivos y separación
RESET ROLE; SET ROLE nexo_owner; SELECT set_config('app.bypass_rls','on',true);
INSERT INTO course_sections (id,tenant_id,course_id,title,position) VALUES ('ce000000-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-000000000000','c5000000-0000-0000-0000-00000000000a','U1',1);
INSERT INTO course_activities (id,tenant_id,course_id,section_id,type,title,position) VALUES ('ca000000-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-000000000000','c5000000-0000-0000-0000-00000000000a','ce000000-0000-0000-0000-00000000000a','TASK','Tarea',1);
INSERT INTO tasks (id,tenant_id,activity_id) VALUES ('1b000000-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-000000000000','ca000000-0000-0000-0000-00000000000a');
INSERT INTO task_submissions (id,tenant_id,enrollment_id,student_id,course_id,activity_id,status,submitted_at)
 SELECT '1c000000-0000-0000-0000-00000000000a',tenant_id,id,student_id,course_id,'ca000000-0000-0000-0000-00000000000a','SUBMITTED',now() FROM enrollments WHERE tenant_id='a0000000-0000-0000-0000-000000000000' LIMIT 1;
INSERT INTO grade_scales (id,tenant_id,name,kind,bands_json,pass_percent) VALUES
 ('1d000000-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-000000000000','Letras','LETTERS','[{"label":"AD","from":90},{"label":"A","from":70},{"label":"B","from":55},{"label":"C","from":0}]',55),
 ('1d000000-0000-0000-0000-00000000000b','b0000000-0000-0000-0000-000000000000','Letras','LETTERS','[{"label":"A","from":50},{"label":"B","from":0}]',50);
SELECT set_config('app.bypass_rls','off',true); RESET ROLE; SET ROLE nexo_platform;
INSERT INTO task_submission_files (tenant_id,task_submission_id,file_id,user_id) VALUES ('a0000000-0000-0000-0000-000000000000','1c000000-0000-0000-0000-00000000000a','f1000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000001');
RESET ROLE; SET ROLE nexo_app;
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
UPDATE tasks SET grade_scale_id='1d000000-0000-0000-0000-00000000000a';
SELECT t.eq('el docente pone su escala a una tarea', (SELECT count(*) FROM tasks WHERE grade_scale_id IS NOT NULL), 1);
SELECT t.denied('una tarea de A no usa una escala de B', $$UPDATE tasks SET grade_scale_id='1d000000-0000-0000-0000-00000000000b'$$);
SELECT t.denied('una escala de puntos exige su base', $$INSERT INTO grade_scales (id,tenant_id,name,kind) VALUES (gen_random_uuid(),app.tenant_id(),'x','POINTS')$$);
SELECT t.denied('una tarea no acepta tipos de archivo desconocidos', $$UPDATE tasks SET allowed_types='{EXE}'$$);
SELECT t.denied('el plazo no termina antes de abrir', $$UPDATE tasks SET opens_at=now(), due_at=now()-interval '1 day'$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('la alumna ve la escala y sus archivos', (SELECT count(*) FROM grade_scales)+(SELECT count(*) FROM task_submission_files), 2);
SELECT t.denied('una escala de B no se toca desde A', $$UPDATE grade_scales SET pass_percent=1 WHERE tenant_id='b0000000-0000-0000-0000-000000000000'$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','STUDENT');
SELECT t.eq('otro alumno no ve esos archivos', (SELECT count(*) FROM task_submission_files), 0);
-- 11. Escalas: dos bases 20 distintas, y una sola por defecto
SET ROLE nexo_owner; SELECT set_config('app.bypass_rls','on',true);
INSERT INTO grade_scales (id,tenant_id,name,max_score,pass_percent,is_default) VALUES (gen_random_uuid(),'a0000000-0000-0000-0000-000000000000','Vigesimal 11',20,55,true),(gen_random_uuid(),'a0000000-0000-0000-0000-000000000000','Vigesimal 13',20,65,false);
SELECT t.eq('dos escalas con la misma nota máxima conviven', (SELECT count(*) FROM grade_scales WHERE max_score=20 AND tenant_id='a0000000-0000-0000-0000-000000000000'), 2);
SELECT t.denied('solo una escala por defecto', $$UPDATE grade_scales SET is_default=true WHERE name='Vigesimal 13'$$);
SELECT t.denied('una escala de letras no lleva nota máxima', $$INSERT INTO grade_scales (id,tenant_id,name,kind,max_score,bands_json) VALUES (gen_random_uuid(),'a0000000-0000-0000-0000-000000000000','y','LETTERS',20,'[1,2]')$$);

-- 12. Campus: matrícula, condiciones, foros y libro de notas
INSERT INTO course_resources (id,tenant_id,course_id,section_id,type,title,position) VALUES ('cb000000-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-000000000000','c5000000-0000-0000-0000-00000000000a','ce000000-0000-0000-0000-00000000000a','TEXT','Lectura',2);
INSERT INTO course_sections (id,tenant_id,course_id,title,position) VALUES ('ce000000-0000-0000-0000-00000000000b','b0000000-0000-0000-0000-000000000000','c5000000-0000-0000-0000-00000000000b','U1',1);
INSERT INTO course_activities (id,tenant_id,course_id,section_id,type,title,position) VALUES
 ('ca000000-0000-0000-0000-0000000000f0','a0000000-0000-0000-0000-000000000000','c5000000-0000-0000-0000-00000000000a','ce000000-0000-0000-0000-00000000000a','FORUM','Foro',3),
 ('ca000000-0000-0000-0000-0000000000fb','b0000000-0000-0000-0000-000000000000','c5000000-0000-0000-0000-00000000000b','ce000000-0000-0000-0000-00000000000b','FORUM','Foro B',1);
-- u2 deja de estar matriculado: sirve para probar que el foro es solo del curso
UPDATE enrollments SET status='CANCELLED' WHERE student_id='10000000-0000-0000-0000-000000000002';
SELECT t.eq('la alumna u1 tiene matrícula activa', (SELECT count(*) FROM enrollments WHERE student_id='10000000-0000-0000-0000-000000000001' AND course_id='c5000000-0000-0000-0000-00000000000a' AND status='ACTIVE'), 1);
SELECT set_config('app.bypass_rls','off',true);
RESET ROLE; SET ROLE nexo_app;
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
INSERT INTO course_item_rules (id,tenant_id,course_id,resource_id,completion_rule) VALUES ('1e000000-0000-0000-0000-000000000001',app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','cb000000-0000-0000-0000-00000000000a','MANUAL');
INSERT INTO course_item_rules (id,tenant_id,course_id,activity_id,completion_rule) VALUES ('1e000000-0000-0000-0000-000000000002',app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','ca000000-0000-0000-0000-00000000000a','PASS');
INSERT INTO course_item_prerequisites (tenant_id,rule_id,required_rule_id) VALUES (app.tenant_id(),'1e000000-0000-0000-0000-000000000002','1e000000-0000-0000-0000-000000000001');
SELECT t.denied('una actividad no se exige a sí misma', $$INSERT INTO course_item_prerequisites (tenant_id,rule_id,required_rule_id) VALUES (app.tenant_id(),'1e000000-0000-0000-0000-000000000001','1e000000-0000-0000-0000-000000000001')$$);
SELECT t.denied('dos condiciones no forman un círculo', $$INSERT INTO course_item_prerequisites (tenant_id,rule_id,required_rule_id) VALUES (app.tenant_id(),'1e000000-0000-0000-0000-000000000001','1e000000-0000-0000-0000-000000000002')$$);
SELECT t.denied('una regla apunta a una sola cosa', $$INSERT INTO course_item_rules (tenant_id,course_id,resource_id,activity_id) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','cb000000-0000-0000-0000-00000000000a','ca000000-0000-0000-0000-0000000000f0')$$);
SELECT t.denied('una regla de A no usa una actividad de B', $$INSERT INTO course_item_rules (tenant_id,course_id,activity_id) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','ca000000-0000-0000-0000-0000000000fb')$$);
INSERT INTO gradebook_overrides (tenant_id,course_id,activity_id,student_id,percent,reason,created_by) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','ca000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000001',90,'Revisión','10000000-0000-0000-0000-000000000003');
SELECT t.denied('una nota cambiada exige motivo', $$INSERT INTO gradebook_overrides (tenant_id,course_id,activity_id,student_id,percent,reason,created_by) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','ca000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000001',80,' ','10000000-0000-0000-0000-000000000003')$$);
SELECT t.denied('el historial de notas no se reescribe', $$UPDATE gradebook_overrides SET percent=1$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
INSERT INTO forum_topics (id,tenant_id,course_id,activity_id,author_id,body) VALUES ('1f000000-0000-0000-0000-000000000001',app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','ca000000-0000-0000-0000-0000000000f0','10000000-0000-0000-0000-000000000001','Hola');
INSERT INTO forum_posts (tenant_id,course_id,topic_id,author_id,body) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','1f000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Yo misma');
SELECT t.eq('la alumna escribe en el foro de su curso', (SELECT count(*) FROM forum_topics), 1);
SELECT t.denied('no escribe en nombre de otro', $$INSERT INTO forum_topics (tenant_id,course_id,activity_id,author_id,body) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','ca000000-0000-0000-0000-0000000000f0','10000000-0000-0000-0000-000000000002','x')$$);
SELECT t.denied('la alumna no fija ni cierra temas', $$UPDATE forum_topics SET is_pinned=true$$);
SELECT t.denied('la alumna no crea reglas del curso', $$UPDATE course_item_rules SET is_required=false$$);
SELECT t.denied('la alumna no se cambia la nota', $$INSERT INTO gradebook_overrides (tenant_id,course_id,activity_id,student_id,percent,reason,created_by) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','ca000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000001',100,'x','10000000-0000-0000-0000-000000000001')$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','STUDENT');
SELECT t.eq('quien no está matriculado no ve el foro', (SELECT count(*) FROM forum_topics)+(SELECT count(*) FROM forum_posts), 0);
SELECT t.denied('ni puede escribir en él', $$INSERT INTO forum_topics (tenant_id,course_id,activity_id,author_id,body) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','ca000000-0000-0000-0000-0000000000f0','10000000-0000-0000-0000-000000000002','x')$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
UPDATE forum_topics SET is_locked=true, is_pinned=true;
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.denied('en un tema cerrado no responde', $$INSERT INTO forum_posts (tenant_id,course_id,topic_id,author_id,body) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','1f000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','x')$$);

-- 13. Web y ventas: lo publicado es público, los prospectos no
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','COORDINATOR');
INSERT INTO blog_posts (tenant_id,slug,title,excerpt,body_md,status,published_at) VALUES (app.tenant_id(),'uno','Uno','r','t','PUBLISHED',now()-interval '1 hour'),(app.tenant_id(),'dos','Dos','r','t','PUBLISHED',now()+interval '1 day'),(app.tenant_id(),'tres','Tres','','','DRAFT',NULL);
INSERT INTO site_settings (tenant_id,headline) VALUES (app.tenant_id(),'Hola');
INSERT INTO testimonials (tenant_id,quote,person_name,consent_at,is_visible) VALUES (app.tenant_id(),'Bien','Eva',now(),true),(app.tenant_id(),'Oculto','Ana',now(),false);
SELECT t.denied('un testimonio exige permiso', $$INSERT INTO testimonials (tenant_id,quote,person_name) VALUES (app.tenant_id(),'x','y')$$);
SELECT t.denied('no se publica sin fecha', $$UPDATE blog_posts SET status='PUBLISHED' WHERE slug='tres'$$);
RESET ROLE; SET ROLE nexo_owner; SELECT set_config('app.bypass_rls','on',true);
INSERT INTO leads (id,tenant_id,first_name,source,status,consent_at,institution_type) VALUES ('1a100000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000000','Ana','WEB','NEW',now(),'SCHOOL');
SELECT set_config('app.bypass_rls','off',true); RESET ROLE; SET ROLE nexo_app;
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','COORDINATOR');
INSERT INTO lead_activities (tenant_id,lead_id,kind,note) VALUES (app.tenant_id(),'1a100000-0000-0000-0000-000000000001','NOTE','Llamó');
INSERT INTO lead_activities (tenant_id,lead_id,kind,note,due_at) VALUES (app.tenant_id(),'1a100000-0000-0000-0000-000000000001','TASK','Enviar propuesta',now()+interval '1 day');
SELECT t.denied('una tarea de venta lleva fecha', $$INSERT INTO lead_activities (tenant_id,lead_id,kind,note) VALUES (app.tenant_id(),'1a100000-0000-0000-0000-000000000001','TASK','x')$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','','');
SELECT t.eq('una visita sin cuenta ve solo lo publicado', (SELECT count(*) FROM blog_posts)+(SELECT count(*) FROM site_settings)+(SELECT count(*) FROM testimonials), 3);
SELECT t.denied('una visita no escribe en el blog', $$INSERT INTO blog_posts (tenant_id,slug,title) VALUES (app.tenant_id(),'x','x')$$);
SELECT t.eq('una visita no ve el seguimiento de ventas', (SELECT count(*) FROM lead_activities), 0);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
SELECT t.eq('un docente tampoco', (SELECT count(*) FROM lead_activities)+(SELECT count(*) FROM trial_requests), 0);
SELECT t.ctx('b0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000008','COORDINATOR');
SELECT t.eq('otra institución no ve nada de esto', (SELECT count(*) FROM blog_posts)+(SELECT count(*) FROM lead_activities)+(SELECT count(*) FROM forum_topics)+(SELECT count(*) FROM course_item_rules), 0);
-- 14. Video interactivo y pesos del curso
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
INSERT INTO course_activities (id,tenant_id,course_id,section_id,type,title,position) VALUES ('ca000000-0000-0000-0000-0000000000e0',app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','ce000000-0000-0000-0000-00000000000a','VIDEO','Video',4);
INSERT INTO video_lessons (id,tenant_id,course_activity_id,title,provider,source_ref,is_graded) VALUES ('1f100000-0000-0000-0000-000000000001',app.tenant_id(),'ca000000-0000-0000-0000-0000000000e0','Video','YOUTUBE','dQw4w9WgXcQ',true);
INSERT INTO video_checkpoints (id,tenant_id,video_lesson_id,timestamp_sec,question_version_id,rewind_to_sec) VALUES ('1f200000-0000-0000-0000-000000000001',app.tenant_id(),'1f100000-0000-0000-0000-000000000001',12.5,'f0000000-0000-0000-0000-00000000000a',7);
INSERT INTO video_checkpoints (tenant_id,video_lesson_id,timestamp_sec,kind,content_json) VALUES (app.tenant_id(),'1f100000-0000-0000-0000-000000000001',20,'BRANCH','{"text":"¿Repasar?","options":[{"label":"Sí","to_sec":5},{"label":"No","to_sec":30}]}');
SELECT t.denied('un enlace que no es de YouTube no entra como YouTube', $$INSERT INTO video_lessons (tenant_id,title,provider,source_ref) VALUES (app.tenant_id(),'x','YOUTUBE','https://otro.sitio/v')$$);
SELECT t.denied('un video de Bunny exige su biblioteca', $$INSERT INTO video_lessons (tenant_id,title,provider,source_ref) VALUES (app.tenant_id(),'x','BUNNY','eb1c4f77-0cda-46be-b47d-1118ad7c2ffe')$$);
SELECT t.denied('una pausa no regresa hacia adelante', $$INSERT INTO video_checkpoints (tenant_id,video_lesson_id,timestamp_sec,question_version_id,rewind_to_sec) VALUES (app.tenant_id(),'1f100000-0000-0000-0000-000000000001',40,'f0000000-0000-0000-0000-00000000000a',50)$$);
SELECT t.denied('un enlace con javascript no entra en una pausa', $$INSERT INTO video_checkpoints (tenant_id,video_lesson_id,timestamp_sec,kind,content_json) VALUES (app.tenant_id(),'1f100000-0000-0000-0000-000000000001',41,'LINK','{"url":"javascript:alert(1)"}')$$);
SELECT t.denied('una decisión necesita al menos dos caminos', $$INSERT INTO video_checkpoints (tenant_id,video_lesson_id,timestamp_sec,kind) VALUES (app.tenant_id(),'1f100000-0000-0000-0000-000000000001',42,'BRANCH')$$);
SELECT t.denied('una pausa de A no usa una pregunta de B', $$INSERT INTO video_checkpoints (tenant_id,video_lesson_id,timestamp_sec,question_version_id) VALUES (app.tenant_id(),'1f100000-0000-0000-0000-000000000001',43,'f0000000-0000-0000-0000-00000000000b')$$);
INSERT INTO grade_groups (id,tenant_id,course_id,name,weight) VALUES ('1f300000-0000-0000-0000-000000000001',app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','Exámenes',60);
UPDATE course_activities SET grade_group_id='1f300000-0000-0000-0000-000000000001', weight=70 WHERE id='ca000000-0000-0000-0000-00000000000a';
SELECT t.eq('una evaluación entra en un grupo con su peso', (SELECT count(*) FROM course_activities WHERE grade_group_id IS NOT NULL), 1);
SELECT t.denied('un peso no es negativo', $$UPDATE course_activities SET weight=-1$$);
SELECT t.ctx('b0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000008','TEACHER');
SELECT t.denied('una evaluación de B no usa un grupo de A', $$UPDATE course_activities SET grade_group_id='1f300000-0000-0000-0000-000000000001'$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('la alumna ve las pausas, no su respuesta', (SELECT count(*) FROM video_checkpoints)+(SELECT count(*) FROM question_version_secrets), 2);
SELECT t.denied('no se anota un acierto ella misma', $$INSERT INTO video_checkpoint_answers (tenant_id,user_id,checkpoint_id,response_json,first_is_correct) VALUES (app.tenant_id(),app.user_id(),'1f200000-0000-0000-0000-000000000001','{}',true)$$);
SELECT t.denied('ni cambia los pesos', $$UPDATE grade_groups SET weight=0$$);
-- 15. Panel y gestión
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','COORDINATOR');
INSERT INTO panel_preferences (tenant_id,user_id,panel,widgets_json) VALUES (app.tenant_id(),app.user_id(),'INSTITUTION','["pend","ing"]');
SELECT t.denied('nadie guarda el panel de otra persona', $$INSERT INTO panel_preferences (tenant_id,user_id,panel) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000003','TEACHER')$$);
INSERT INTO announcements (tenant_id,audience,title,body,author_id,publish_at) VALUES
 (app.tenant_id(),'ALL','Todos','x',app.user_id(),now()-interval '1 min'),(app.tenant_id(),'TEACHERS','Docentes','x',app.user_id(),now()-interval '1 min'),
 (app.tenant_id(),'PARENTS','Familias','x',app.user_id(),now()-interval '1 min'),(app.tenant_id(),'ALL','Programado','x',app.user_id(),now()+interval '1 day');
INSERT INTO calendar_events (tenant_id,audience,title,starts_at,created_by) VALUES (app.tenant_id(),'ALL','Feria',now(),app.user_id()),(app.tenant_id(),'STAFF','Claustro',now(),app.user_id()),(app.tenant_id(),'PERSONAL','Médico',now(),app.user_id());
INSERT INTO calendar_events (tenant_id,audience,course_id,title,starts_at,created_by) VALUES (app.tenant_id(),'COURSE','c5000000-0000-0000-0000-00000000000a','Visita',now(),app.user_id());
SELECT t.denied('un evento de curso exige el curso', $$INSERT INTO calendar_events (tenant_id,audience,title,starts_at,created_by) VALUES (app.tenant_id(),'COURSE','x',now(),app.user_id())$$);
SELECT t.denied('un curso de B no entra en el calendario de A', $$INSERT INTO calendar_events (tenant_id,audience,course_id,title,starts_at,created_by) VALUES (app.tenant_id(),'COURSE','c5000000-0000-0000-0000-00000000000b','x',now(),app.user_id())$$);
INSERT INTO student_notes (tenant_id,student_id,note,created_by) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001','Llamar a casa',app.user_id());
INSERT INTO org_areas (id,tenant_id,name) VALUES ('1f400000-0000-0000-0000-000000000001',app.tenant_id(),'Operaciones');
INSERT INTO org_area_members (tenant_id,user_id,area_id) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001','1f400000-0000-0000-0000-000000000001'),(app.tenant_id(),'10000000-0000-0000-0000-000000000002','1f400000-0000-0000-0000-000000000001');
INSERT INTO org_area_requirements (tenant_id,area_id,course_id,renew_months) VALUES (app.tenant_id(),'1f400000-0000-0000-0000-000000000001','c5000000-0000-0000-0000-00000000000a',12);
SELECT t.eq('un área sin nadie al día', (SELECT people*10+up_to_date FROM area_compliance), 20);
RESET ROLE; SET ROLE nexo_owner; SELECT set_config('app.bypass_rls','on',true);
UPDATE enrollments SET completed_at=now() WHERE student_id='10000000-0000-0000-0000-000000000001' AND course_id='c5000000-0000-0000-0000-00000000000a';
SELECT set_config('app.bypass_rls','off',true); RESET ROLE; SET ROLE nexo_app;
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','COORDINATOR');
SELECT t.eq('al terminar el curso, queda al día', (SELECT people*10+up_to_date FROM area_compliance), 21);
RESET ROLE; SET ROLE nexo_owner; SELECT set_config('app.bypass_rls','on',true);
UPDATE enrollments SET completed_at=now()-interval '13 months' WHERE student_id='10000000-0000-0000-0000-000000000001' AND course_id='c5000000-0000-0000-0000-00000000000a';
SELECT set_config('app.bypass_rls','off',true); RESET ROLE; SET ROLE nexo_app;
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','COORDINATOR');
SELECT t.eq('pasados 12 meses, vuelve a faltarle', (SELECT people*10+up_to_date FROM area_compliance), 20);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('la alumna ve solo los avisos para ella', (SELECT count(*) FROM announcements), 1);
SELECT t.eq('y los eventos de todos y de su curso', (SELECT count(*) FROM calendar_events), 2);
SELECT t.eq('no ve notas internas, áreas ni cumplimiento', (SELECT count(*) FROM student_notes)+(SELECT count(*) FROM org_area_members)+(SELECT count(*) FROM area_compliance)+(SELECT count(*) FROM panel_preferences), 0);
SELECT t.denied('no publica anuncios', $$INSERT INTO announcements (tenant_id,title,body,author_id) VALUES (app.tenant_id(),'x','x',app.user_id())$$);
SELECT t.denied('ni eventos para todos', $$INSERT INTO calendar_events (tenant_id,audience,title,starts_at,created_by) VALUES (app.tenant_id(),'ALL','x',now(),app.user_id())$$);
INSERT INTO calendar_events (tenant_id,audience,title,starts_at,created_by) VALUES (app.tenant_id(),'PERSONAL','Estudiar',now(),app.user_id());
SELECT t.denied('ni convierte el suyo en uno para todos', $$UPDATE calendar_events SET audience='ALL' WHERE title='Estudiar'$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','STUDENT');
SELECT t.eq('otro alumno no ve su evento personal', (SELECT count(*) FROM calendar_events WHERE title='Estudiar'), 0);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','PARENT');
SELECT t.eq('la familia ve lo suyo, no las notas internas', (SELECT count(*) FROM announcements)*10+(SELECT count(*) FROM student_notes), 20);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
SELECT t.denied('el docente no publica avisos de toda la institución', $$INSERT INTO announcements (tenant_id,title,body,author_id) VALUES (app.tenant_id(),'x','x',app.user_id())$$);
SELECT t.eq('ni ve el evento personal de la coordinadora', (SELECT count(*) FROM calendar_events WHERE audience='PERSONAL'), 0);
SELECT t.denied('el docente no altera el conteo de actividad', $$INSERT INTO activity_hours (tenant_id,course_id,activity_date,hour,visits) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000a',current_date,10,5)$$);
-- Aviso de pago
RESET ROLE; SET ROLE nexo_owner; SELECT set_config('app.bypass_rls','on',true);
INSERT INTO currencies (id,code,name,symbol) SELECT gen_random_uuid(),'PEN','Sol','S/' WHERE NOT EXISTS (SELECT 1 FROM currencies WHERE code='PEN');
INSERT INTO orders (id,tenant_id,number,customer_id,currency_id,subtotal_amount,discount_amount,total_amount,status)
 SELECT ('1f500000-0000-0000-0000-00000000000'||i)::uuid,'a0000000-0000-0000-0000-000000000000',9000+i,('10000000-0000-0000-0000-00000000000'||i)::uuid,(SELECT id FROM currencies WHERE code='PEN'),100,0,100,'PENDING' FROM generate_series(1,2) i;
SELECT set_config('app.bypass_rls','off',true); RESET ROLE; SET ROLE nexo_app;
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
INSERT INTO payment_reports (tenant_id,order_id,reported_by,method,reference,amount) VALUES (app.tenant_id(),'1f500000-0000-0000-0000-000000000001',app.user_id(),'YAPE','00123',100);
SELECT t.denied('no avisa dos veces el mismo pago', $$INSERT INTO payment_reports (tenant_id,order_id,reported_by,method,reference,amount) VALUES (app.tenant_id(),'1f500000-0000-0000-0000-000000000001',app.user_id(),'YAPE','00124',100)$$);
SELECT t.denied('no avisa por la orden de otro', $$INSERT INTO payment_reports (tenant_id,order_id,reported_by,method,reference,amount) VALUES (app.tenant_id(),'1f500000-0000-0000-0000-000000000002',app.user_id(),'YAPE','00125',100)$$);
SELECT t.denied('ni confirma su propio pago', $$UPDATE payment_reports SET status='ACCEPTED',resolved_by=app.user_id(),resolved_at=now()$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','STUDENT');
SELECT t.eq('otro alumno no ve ese aviso', (SELECT count(*) FROM payment_reports), 0);
INSERT INTO payment_reports (tenant_id,order_id,reported_by,method,reference,amount) VALUES (app.tenant_id(),'1f500000-0000-0000-0000-000000000002',app.user_id(),'YAPE','00123',100);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','COORDINATOR');
UPDATE payment_reports SET status='ACCEPTED',resolved_by=app.user_id(),resolved_at=now() WHERE order_id='1f500000-0000-0000-0000-000000000001';
SELECT t.denied('una misma operación no paga dos órdenes', $$UPDATE payment_reports SET status='ACCEPTED',resolved_by=app.user_id(),resolved_at=now() WHERE order_id='1f500000-0000-0000-0000-000000000002'$$);
SELECT t.denied('rechazar exige motivo', $$UPDATE payment_reports SET status='REJECTED',resolved_by=app.user_id(),resolved_at=now() WHERE order_id='1f500000-0000-0000-0000-000000000002'$$);
-- Plataforma: novedades y cupones de planes
RESET ROLE; SET ROLE nexo_platform;
INSERT INTO platform_news (title,body_md,audience,publish_at) VALUES ('Nueva','x','STAFF',now()-interval '1 min'),('Precio','x','ADMIN',now()-interval '1 min'),('Borrador','x','STAFF',NULL);
INSERT INTO plan_coupons (code,percent_off,max_uses,starts_at,ends_at) VALUES ('LANZA50',50,1,now(),now()+interval '1 day');
UPDATE plan_coupons SET used_count=used_count+1 WHERE code='LANZA50';
SELECT t.denied('un cupón agotado no se usa otra vez', $$UPDATE plan_coupons SET used_count=used_count+1 WHERE code='LANZA50'$$);
RESET ROLE; SET ROLE nexo_app;
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
SELECT t.eq('un docente ve las novedades para el personal', (SELECT count(*) FROM platform_news), 1);
SELECT t.denied('una institución no publica novedades', $$INSERT INTO platform_news (title,body_md) VALUES ('x','x')$$);
SELECT t.denied('ni lee los cupones de planes', $$SELECT * FROM plan_coupons$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('un alumno no ve novedades de la plataforma', (SELECT count(*) FROM platform_news), 0);
SELECT t.ctx('b0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000008','COORDINATOR');
SELECT t.eq('la institución B no ve nada de la gestión de A', (SELECT count(*) FROM announcements)+(SELECT count(*) FROM calendar_events)+(SELECT count(*) FROM student_notes)+(SELECT count(*) FROM org_areas)+(SELECT count(*) FROM area_compliance)+(SELECT count(*) FROM payment_reports)+(SELECT count(*) FROM panel_preferences), 0);
-- 16. Regla del sustitutorio: institución y curso
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
SELECT t.eq('por defecto vale la nota más baja', (app.substitute_rule('c5000000-0000-0000-0000-00000000000a')='LOWEST')::int, 1);
UPDATE courses SET substitute_rule='FIXED' WHERE id='c5000000-0000-0000-0000-00000000000a';
SELECT t.eq('el docente la cambia en su curso', (app.substitute_rule('c5000000-0000-0000-0000-00000000000a')='FIXED')::int, 1);
SELECT t.denied('el docente no cambia la de la institución', $$UPDATE tenant_profiles SET teachers_set_substitute=true, substitute_rule='FIXED'$$);
SELECT t.denied('solo un sustitutorio reemplaza a otra', $$UPDATE course_activities SET is_substitute=false, replaces_activity_id='ca000000-0000-0000-0000-00000000000a' WHERE id='ca000000-0000-0000-0000-0000000000e0'$$);
UPDATE course_activities SET is_substitute=true, replaces_activity_id='ca000000-0000-0000-0000-00000000000a' WHERE id='ca000000-0000-0000-0000-0000000000e0';
SELECT t.denied('no reemplaza una evaluación que no es del curso', $$UPDATE course_activities SET is_substitute=true, replaces_activity_id='ca000000-0000-0000-0000-0000000000ff' WHERE id='ca000000-0000-0000-0000-0000000000e0'$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','COORDINATOR');
UPDATE tenant_profiles SET teachers_set_substitute=false;
SELECT t.eq('si el administrador la fija, la del curso deja de valer', (app.substitute_rule('c5000000-0000-0000-0000-00000000000a')='LOWEST')::int, 1);
SELECT t.denied('una regla inventada se rechaza', $$UPDATE tenant_profiles SET substitute_rule='X'$$);
SELECT t.ctx('b0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000008','COORDINATOR');
SELECT t.eq('la institución B conserva la suya', (SELECT count(*) FROM tenant_profiles WHERE teachers_set_substitute), 1);
-- 17. Plantillas: academia que vende, jardín que matricula
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','COORDINATOR');
UPDATE tenant_profiles SET template='ACADEMY', access_modes='{SELL}';
SELECT t.denied('un jardín no puede vender', $$UPDATE tenant_profiles SET template='KINDER'$$);
SELECT t.denied('debe quedar una forma de ingreso', $$UPDATE tenant_profiles SET access_modes='{}'$$);
INSERT INTO tenant_portals (tenant_id,welcome) VALUES (app.tenant_id(),'Hola');
INSERT INTO question_banks (id,tenant_id,title,segment,status) SELECT ('c0000000-0000-0000-0000-0000000000a'||i)::uuid,app.tenant_id(),'Banco '||i,'PRE','PUBLISHED' FROM generate_series(1,3) i;
INSERT INTO skill_products (tenant_id,bank_id,name,single_price) SELECT app.tenant_id(),('c0000000-0000-0000-0000-0000000000a'||i)::uuid,'Skill '||i,45 FROM generate_series(1,3) i;
INSERT INTO learner_plans (id,tenant_id,code,name,price_monthly,max_complexity_level,included_skills) VALUES ('1f600000-0000-0000-0000-000000000001',app.tenant_id(),'DOS','Dos skills',29,5,2);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('sin plan, solo el nivel gratis', app.skill_level(app.user_id(),'c0000000-0000-0000-0000-0000000000a1'), 1);
SELECT t.denied('la alumna no se regala una suscripción', $$INSERT INTO student_subscriptions (tenant_id,user_id,learner_plan_id,renewal_mode,current_period_start,current_period_end) VALUES (app.tenant_id(),app.user_id(),'1f600000-0000-0000-0000-000000000001','MANUAL',now(),now()+interval '30 days')$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','','SYSTEM');
INSERT INTO student_subscriptions (id,tenant_id,user_id,learner_plan_id,renewal_mode,current_period_start,current_period_end) VALUES ('1f700000-0000-0000-0000-000000000001',app.tenant_id(),'10000000-0000-0000-0000-000000000001','1f600000-0000-0000-0000-000000000001','MANUAL',now()-interval '1 day',now()+interval '29 days');
INSERT INTO subscription_skills (tenant_id,subscription_id,user_id,bank_id) SELECT app.tenant_id(),'1f700000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',('c0000000-0000-0000-0000-0000000000a'||i)::uuid FROM generate_series(1,2) i;
SELECT t.denied('un plan de dos no acepta un tercero', $$INSERT INTO subscription_skills (tenant_id,subscription_id,user_id,bank_id) VALUES (app.tenant_id(),'1f700000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-0000000000a3')$$);
SELECT t.denied('ni un skill en la suscripción de otro', $$INSERT INTO subscription_skills (tenant_id,subscription_id,user_id,bank_id) VALUES (app.tenant_id(),'1f700000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-0000000000a3')$$);
SELECT t.eq('el elegido se abre completo y el otro no', app.skill_level('10000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-0000000000a1')*10+app.skill_level('10000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-0000000000a3'), 51);
UPDATE subscription_skills SET replaced_at=now() WHERE bank_id='c0000000-0000-0000-0000-0000000000a1';
INSERT INTO subscription_skills (tenant_id,subscription_id,user_id,bank_id) VALUES (app.tenant_id(),'1f700000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-0000000000a3');
SELECT t.eq('al cambiar, se cierra uno y se abre otro', app.skill_level('10000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-0000000000a1')*10+app.skill_level('10000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-0000000000a3'), 15);
SELECT t.denied('un solo cambio por periodo', $$UPDATE subscription_skills SET replaced_at=now() WHERE bank_id='c0000000-0000-0000-0000-0000000000a2'$$);
INSERT INTO access_grants (tenant_id,user_id,bank_id,max_complexity_level,source_type,source_key,starts_at,ends_at) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-0000000000a1',5,'ORDER','o1',now()-interval '1 day',now()+interval '6 months');
SELECT t.eq('la compra suelta abre solo ese skill', app.skill_level('10000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-0000000000a1')*10+app.skill_level('10000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-0000000000a2'), 51);
UPDATE student_subscriptions SET current_period_start=now()-interval '40 days', current_period_end=now()-interval '10 days' WHERE id='1f700000-0000-0000-0000-000000000001';
SELECT t.eq('vencido el plan y la gracia, vuelve al nivel gratis', app.skill_level('10000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-0000000000a3'), 1);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','STUDENT');
SELECT t.eq('un alumno no ve qué eligió otro', (SELECT count(*) FROM subscription_skills), 0);
SELECT t.denied('un alumno no cambia precios', $$UPDATE skill_products SET single_price=1$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','','');
SELECT t.eq('la portada se ve sin cuenta: skills, planes y bienvenida', (SELECT count(*) FROM skill_products)+(SELECT count(*) FROM learner_plans WHERE code='DOS')+(SELECT count(*) FROM tenant_portals), 5);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','COORDINATOR');
UPDATE tenant_profiles SET access_modes='{ENROLL}', template='KINDER';
INSERT INTO classrooms (id,tenant_id,name,grade_label,school_year,teacher_user_id) VALUES ('1f800000-0000-0000-0000-000000000001',app.tenant_id(),'Amarilla','3 años',2026,'10000000-0000-0000-0000-000000000003'),('1f800000-0000-0000-0000-000000000002',app.tenant_id(),'Verde','4 años',2026,NULL);
INSERT INTO classroom_members (tenant_id,classroom_id,user_id) VALUES (app.tenant_id(),'1f800000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001'),(app.tenant_id(),'1f800000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002');
INSERT INTO kid_profiles (tenant_id,user_id,nickname,age_band) SELECT app.tenant_id(),u,'K','3-5' FROM unnest(ARRAY['10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002']::uuid[]) u ON CONFLICT DO NOTHING;
INSERT INTO development_areas (id,tenant_id,name) VALUES ('1f900000-0000-0000-0000-000000000001',app.tenant_id(),'Comunicación');
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
INSERT INTO classroom_attendance (tenant_id,user_id,local_date,classroom_id,status,recorded_by) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001',current_date,'1f800000-0000-0000-0000-000000000001','PRESENT',app.user_id()),(app.tenant_id(),'10000000-0000-0000-0000-000000000002',current_date,'1f800000-0000-0000-0000-000000000002','ABSENT',app.user_id());
SELECT t.denied('no marca a un niño en un aula que no es la suya', $$INSERT INTO classroom_attendance (tenant_id,user_id,local_date,classroom_id,status,recorded_by) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001',current_date-1,'1f800000-0000-0000-0000-000000000002','PRESENT',app.user_id())$$);
SELECT t.denied('justificar exige motivo', $$UPDATE classroom_attendance SET status='EXCUSED'$$);
INSERT INTO kid_daily_logs (tenant_id,user_id,local_date,sent_at,recorded_by) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001',current_date-1,now(),app.user_id()),(app.tenant_id(),'10000000-0000-0000-0000-000000000001',current_date,NULL,app.user_id()),(app.tenant_id(),'10000000-0000-0000-0000-000000000002',current_date-1,now(),app.user_id());
INSERT INTO development_records (tenant_id,user_id,area_id,level,recorded_by) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001','1f900000-0000-0000-0000-000000000001','PROGRESS',app.user_id()),(app.tenant_id(),'10000000-0000-0000-0000-000000000002','1f900000-0000-0000-0000-000000000001','ACHIEVED',app.user_id());
SELECT t.denied('un avance registrado no se reescribe', $$UPDATE development_records SET level='ACHIEVED'$$);
INSERT INTO kid_assignments (tenant_id,classroom_id,activity_code,due_date,created_by) VALUES (app.tenant_id(),'1f800000-0000-0000-0000-000000000001','3-5:num:0',current_date,app.user_id()),(app.tenant_id(),'1f800000-0000-0000-0000-000000000002','3-5:num:0',current_date,app.user_id());
INSERT INTO announcements (id,tenant_id,audience,classroom_id,title,body,needs_ack,author_id) VALUES ('1fa00000-0000-0000-0000-000000000001',app.tenant_id(),'PARENTS','1f800000-0000-0000-0000-000000000001','Hoja','x',true,app.user_id());
SELECT t.denied('la maestra no publica para un aula ajena', $$INSERT INTO announcements (tenant_id,audience,classroom_id,title,body,author_id) VALUES (app.tenant_id(),'PARENTS','1f800000-0000-0000-0000-000000000002','x','x',app.user_id())$$);
INSERT INTO family_messages (tenant_id,student_id,author_id,body) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001',app.user_id(),'Hola'),(app.tenant_id(),'10000000-0000-0000-0000-000000000002',app.user_id(),'Hola');
SELECT t.eq('la maestra no lee las tarjetas de ingreso', (SELECT count(*) FROM kid_login_cards), 0);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','PARENT');
SELECT t.eq('la familia ve asistencia, agenda enviada, avance y mensajes solo de su hija', (SELECT count(*) FROM classroom_attendance)*1000+(SELECT count(*) FROM kid_daily_logs)*100+(SELECT count(*) FROM development_records)*10+(SELECT count(*) FROM family_messages), 1111);
SELECT t.eq('y el comunicado de su aula', (SELECT count(*) FROM announcements WHERE classroom_id IS NOT NULL), 1);
INSERT INTO announcement_acks (tenant_id,announcement_id,user_id) VALUES (app.tenant_id(),'1fa00000-0000-0000-0000-000000000001',app.user_id());
SELECT t.denied('no confirma en nombre de otro', $$INSERT INTO announcement_acks (tenant_id,announcement_id,user_id) VALUES (app.tenant_id(),'1fa00000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003')$$);
INSERT INTO family_messages (tenant_id,student_id,author_id,body) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001',app.user_id(),'Gracias');
SELECT t.denied('no escribe sobre un niño que no es suyo', $$INSERT INTO family_messages (tenant_id,student_id,author_id,body) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000002',app.user_id(),'x')$$);
SELECT t.denied('la familia no cambia la asistencia', $$UPDATE classroom_attendance SET status='PRESENT'$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('la niña ve su aula y sus juegos', (SELECT count(*) FROM classroom_members)*10+(SELECT count(*) FROM kid_assignments), 11);
SELECT t.eq('y nada de lo que conversan los adultos', (SELECT count(*) FROM kid_daily_logs)+(SELECT count(*) FROM development_records)+(SELECT count(*) FROM family_messages)+(SELECT count(*) FROM classroom_attendance), 0);
SELECT t.ctx('b0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000008','COORDINATOR');
SELECT t.eq('la institución B no ve nada de esto', (SELECT count(*) FROM skill_products)+(SELECT count(*) FROM subscription_skills)+(SELECT count(*) FROM classrooms)+(SELECT count(*) FROM classroom_attendance)+(SELECT count(*) FROM family_messages)+(SELECT count(*) FROM development_records)+(SELECT count(*) FROM announcement_acks)+(SELECT count(*) FROM kid_assignments), 0);
-- 18. El curso como centro
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
INSERT INTO courses (id,tenant_id,title) VALUES ('c5000000-0000-0000-0000-0000000000a2',app.tenant_id(),'Física');
INSERT INTO question_banks (id,tenant_id,title,segment,status,course_id) VALUES ('c0000000-0000-0000-0000-0000000000c1',app.tenant_id(),'Banco de Física','GENERAL','PUBLISHED','c5000000-0000-0000-0000-0000000000a2');
SELECT t.denied('un curso tiene un solo banco propio', $$INSERT INTO question_banks (tenant_id,title,segment,course_id) VALUES (app.tenant_id(),'Otro','GENERAL','c5000000-0000-0000-0000-0000000000a2')$$);
SELECT t.denied('el banco de un curso no se vende suelto', $$UPDATE question_banks SET access_model='ONE_TIME',one_time_price_pen=10 WHERE id='c0000000-0000-0000-0000-0000000000c1'$$);
SELECT t.denied('el banco de A no cuelga de un curso de B', $$INSERT INTO question_banks (tenant_id,title,segment,course_id) VALUES (app.tenant_id(),'X','GENERAL','c5000000-0000-0000-0000-00000000000b')$$);
INSERT INTO skills (id,tenant_id,bank_id,unit_title,title,concept_html,complexity_level) VALUES ('d0000000-0000-0000-0000-0000000000c1',app.tenant_id(),'c0000000-0000-0000-0000-0000000000c1','U','Fuerzas','<p>x</p>',2);
INSERT INTO questions (id,tenant_id,skill_id,complexity_level) VALUES ('e0000000-0000-0000-0000-0000000000c1',app.tenant_id(),'d0000000-0000-0000-0000-0000000000c1',2);
INSERT INTO course_sections (id,tenant_id,course_id,title,position) VALUES ('ce000000-0000-0000-0000-0000000000a2',app.tenant_id(),'c5000000-0000-0000-0000-0000000000a2','U1',1);
INSERT INTO course_activities (id,tenant_id,course_id,section_id,type,title,position) VALUES
 ('ca000000-0000-0000-0000-0000000000c1',app.tenant_id(),'c5000000-0000-0000-0000-0000000000a2','ce000000-0000-0000-0000-0000000000a2','QUIZ','Control de Física',1),
 ('ca000000-0000-0000-0000-0000000000c2',app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','ce000000-0000-0000-0000-00000000000a','QUIZ','Control de Matemática',9),
 ('ca000000-0000-0000-0000-0000000000c3',app.tenant_id(),'c5000000-0000-0000-0000-0000000000a2','ce000000-0000-0000-0000-0000000000a2','CERTIFICATE','Certificado',2);
INSERT INTO assessments (id,tenant_id,bank_id,course_activity_id,title,mode,complexity_level) VALUES
 ('af000000-0000-0000-0000-0000000000c1',app.tenant_id(),'c0000000-0000-0000-0000-0000000000c1','ca000000-0000-0000-0000-0000000000c1','Control F','QUIZ',2),
 ('af000000-0000-0000-0000-0000000000c2',app.tenant_id(),'c0000000-0000-0000-0000-00000000000a','ca000000-0000-0000-0000-0000000000c2','Control M','QUIZ',2);
INSERT INTO assessment_items (tenant_id,assessment_id,position,question_id) VALUES (app.tenant_id(),'af000000-0000-0000-0000-0000000000c1',1,'e0000000-0000-0000-0000-0000000000c1'),(app.tenant_id(),'af000000-0000-0000-0000-0000000000c1',2,'e0000000-0000-0000-0000-00000000000a');
SELECT t.eq('un cuestionario mezcla preguntas propias y generales', (SELECT count(*) FROM assessment_items WHERE assessment_id='af000000-0000-0000-0000-0000000000c1'), 2);
SELECT t.denied('una pregunta propia de Física no entra en Matemática', $$INSERT INTO assessment_items (tenant_id,assessment_id,position,question_id) VALUES (app.tenant_id(),'af000000-0000-0000-0000-0000000000c2',1,'e0000000-0000-0000-0000-0000000000c1')$$);
INSERT INTO course_bank_questions (tenant_id,course_id,question_id) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-0000000000a2','e0000000-0000-0000-0000-00000000000a');
SELECT t.denied('una propia no se trae a otro curso sin pasar por el general', $$INSERT INTO course_bank_questions (tenant_id,course_id,question_id) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','e0000000-0000-0000-0000-0000000000c1')$$);
SELECT t.denied('un solo certificado por curso', $$INSERT INTO course_activities (id,tenant_id,course_id,section_id,type,title,position) VALUES (gen_random_uuid(),app.tenant_id(),'c5000000-0000-0000-0000-0000000000a2','ce000000-0000-0000-0000-0000000000a2','CERTIFICATE','Otro',3)$$);
SELECT t.denied('el certificado no puede ser obligatorio', $$INSERT INTO course_item_rules (tenant_id,course_id,activity_id) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-0000000000a2','ca000000-0000-0000-0000-0000000000c3')$$);
INSERT INTO course_item_rules (tenant_id,course_id,activity_id,is_required) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-0000000000a2','ca000000-0000-0000-0000-0000000000c3',false);
INSERT INTO course_teams (id,tenant_id,course_id,name) VALUES ('1fb00000-0000-0000-0000-000000000001',app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','Grupo A'),('1fb00000-0000-0000-0000-000000000002',app.tenant_id(),'c5000000-0000-0000-0000-0000000000a2','Grupo A');
SELECT t.denied('dos grupos con el mismo nombre en un curso', $$INSERT INTO course_teams (tenant_id,course_id,name) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','GRUPO a')$$);
INSERT INTO course_team_members (tenant_id,course_id,team_id,user_id) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','1fb00000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
SELECT t.denied('una persona no está en dos grupos del mismo curso', $$INSERT INTO course_team_members (tenant_id,course_id,team_id,user_id) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','1fb00000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001')$$);
SELECT t.denied('un grupo no sirve para otro curso', $$INSERT INTO course_team_members (tenant_id,course_id,team_id,user_id) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','1fb00000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002')$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('la alumna no ve el banco de un curso que no lleva', (SELECT count(*) FROM question_banks WHERE course_id IS NOT NULL), 0);
SELECT t.eq('ve solo los grupos de su curso', (SELECT count(*) FROM course_teams)*10+(SELECT count(*) FROM course_team_members), 11);
SELECT t.eq('y no ve qué preguntas eligió el docente', (SELECT count(*) FROM course_bank_questions), 0);
SELECT t.denied('la alumna no se cambia de grupo', $$DELETE FROM course_team_members$$);
SELECT t.ctx('b0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000008','COORDINATOR');
SELECT t.eq('la institución B no ve bancos ni grupos de cursos de A', (SELECT count(*) FROM question_banks WHERE course_id IS NOT NULL)+(SELECT count(*) FROM course_teams)+(SELECT count(*) FROM course_bank_questions), 0);
-- 19. Aulas independientes: direcciones, cuentas de cliente, mensualidades, jardín con cursos y material con IA
RESET ROLE; SET ROLE nexo_platform;
INSERT INTO tenant_domains (domain,tenant_id,is_primary,verified_at) VALUES ('academiaa.nexoskill.com','a0000000-0000-0000-0000-000000000000',true,now()),('academiab.nexoskill.com','b0000000-0000-0000-0000-000000000000',true,now());
SELECT t.denied('un subdominio reservado no se entrega', $$UPDATE tenant_domains SET domain='admin.nexoskill.com' WHERE domain='academiab.nexoskill.com'$$);
SELECT t.denied('dos instituciones no comparten dirección', $$INSERT INTO tenant_domains (domain,tenant_id) VALUES ('academiaa.nexoskill.com','b0000000-0000-0000-0000-000000000000')$$);
SELECT t.denied('un aula tiene un solo subdominio vigente', $$INSERT INTO tenant_domains (domain,tenant_id) VALUES ('otra.nexoskill.com','a0000000-0000-0000-0000-000000000000')$$);
INSERT INTO client_accounts (id,email,full_name) VALUES ('ac000000-0000-0000-0000-000000000001','duena@a.pe','Dueña A');
INSERT INTO client_memberships (tenant_id,account_id,user_id) VALUES ('a0000000-0000-0000-0000-000000000000','ac000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003');
SELECT t.denied('una institución tiene un solo dueño', $$INSERT INTO client_memberships (tenant_id,account_id,user_id) SELECT 'a0000000-0000-0000-0000-000000000000', id, '10000000-0000-0000-0000-000000000002' FROM client_accounts$$);
SELECT t.denied('la cuenta de A no usa un usuario de B', $$INSERT INTO client_memberships (tenant_id,account_id,user_id) VALUES ('b0000000-0000-0000-0000-000000000000','ac000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003')$$);
SELECT t.denied('soporte no entra sin motivo', $$INSERT INTO classroom_passes (tenant_id,kind,admin_id,token_hash,expires_at,session_ends_at) VALUES ('a0000000-0000-0000-0000-000000000000','SUPPORT',gen_random_uuid(),repeat('s',64),now()+interval '1 minute',now()+interval '30 minutes')$$);
SELECT t.denied('un pase no dura más de dos minutos', $$INSERT INTO classroom_passes (tenant_id,kind,account_id,token_hash,expires_at) VALUES ('a0000000-0000-0000-0000-000000000000','OWNER','ac000000-0000-0000-0000-000000000001',repeat('x',64),now()+interval '1 hour')$$);
INSERT INTO classroom_passes (tenant_id,kind,account_id,token_hash,expires_at) VALUES ('a0000000-0000-0000-0000-000000000000','OWNER','ac000000-0000-0000-0000-000000000001',repeat('p',64),now()+interval '1 minute');
RESET ROLE; SET ROLE nexo_app;
SELECT t.ctx('','','');
SELECT t.eq('cada dirección lleva a su aula', (SELECT count(*) FROM app.resolve_domain('AcademiaA.nexoskill.com') WHERE tenant_id='a0000000-0000-0000-0000-000000000000'), 1);
SELECT t.eq('nexoskill.com no es un aula', (SELECT count(*) FROM app.resolve_domain('nexoskill.com')), 0);
SELECT t.eq('el pase de A no abre B', (SELECT count(*) FROM app.redeem_pass('b0000000-0000-0000-0000-000000000000',repeat('p',64))), 0);
SELECT t.eq('el dueño entra a su aula como coordinador', (SELECT count(*) FROM app.redeem_pass('a0000000-0000-0000-0000-000000000000',repeat('p',64)) WHERE user_id='10000000-0000-0000-0000-000000000003'), 1);
SELECT t.eq('el mismo pase no sirve dos veces', (SELECT count(*) FROM app.redeem_pass('a0000000-0000-0000-0000-000000000000',repeat('p',64))), 0);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','COORDINATOR');
SELECT t.denied('el aula no lee las cuentas de clientes', $$SELECT 1 FROM client_accounts$$);
SELECT t.eq('el cliente ve quién entró a su aula', (SELECT count(id) FROM classroom_passes), 1);
INSERT INTO tenant_domains (domain,tenant_id,kind,ownership_token) VALUES ('aula.academiaa.pe',app.tenant_id(),'CUSTOM','tok-1');
SELECT t.eq('un dominio sin comprobar no abre nada', (SELECT count(*) FROM app.resolve_domain('aula.academiaa.pe')), 0);
SELECT t.denied('la coordinación no se comprueba sola el dominio', $$UPDATE tenant_domains SET verified_at=now() WHERE domain='aula.academiaa.pe'$$);
SELECT t.denied('ni lo agrega ya comprobado', $$INSERT INTO tenant_domains (domain,tenant_id,kind,ownership_token,verified_at) VALUES ('x.academiaa.pe',app.tenant_id(),'CUSTOM','t',now())$$);
SELECT t.denied('ni se inventa un subdominio', $$INSERT INTO tenant_domains (domain,tenant_id) VALUES ('nuevo.nexoskill.com',app.tenant_id())$$);
SELECT t.denied('un dominio propio no termina en nexoskill.com', $$INSERT INTO tenant_domains (domain,tenant_id,kind,ownership_token) VALUES ('b.nexoskill.com',app.tenant_id(),'CUSTOM','t')$$);
-- Mensualidad: la paga la alumna u1 (adulta) y el apoderado u4 paga la de u2
UPDATE tenant_profiles SET template='UNIVERSITY';
INSERT INTO fee_plans (id,tenant_id,name,amount,due_day,grace_days,pause_access,is_active) VALUES ('fee00000-0000-0000-0000-000000000001',app.tenant_id(),'Mensualidad',480,5,0,true,true);
INSERT INTO fee_subscriptions (id,tenant_id,fee_plan_id,student_user_id,payer_user_id) VALUES
 ('fe500000-0000-0000-0000-000000000001',app.tenant_id(),'fee00000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001'),
 ('fe500000-0000-0000-0000-000000000002',app.tenant_id(),'fee00000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000004');
INSERT INTO fee_charges (tenant_id,subscription_id,period,amount,due_date) SELECT app.tenant_id(), id, '2026-01-01', 480, '2026-01-05' FROM fee_subscriptions;
SELECT t.denied('el mismo mes no se cobra dos veces', $$INSERT INTO fee_charges (tenant_id,subscription_id,period,amount,due_date) VALUES (app.tenant_id(),'fe500000-0000-0000-0000-000000000001','2026-01-01',480,'2026-01-05')$$);
SELECT t.denied('un pago a mano dice quién lo registró', $$UPDATE fee_charges SET status='PAID',paid_at=now(),method='CASH'$$);
SELECT t.denied('el pago automático exige la tarjeta registrada', $$UPDATE fee_subscriptions SET autopay=true$$);
SELECT t.denied('la mensualidad de A no es de un alumno de B', $$INSERT INTO fee_subscriptions (tenant_id,fee_plan_id,student_user_id,payer_user_id) VALUES (app.tenant_id(),'fee00000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000007')$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
SELECT t.eq('un docente no ve quién debe', (SELECT count(*) FROM fee_charges)+(SELECT count(*) FROM fee_subscriptions), 0);
SELECT t.denied('un docente no conecta dominios', $$INSERT INTO tenant_domains (domain,tenant_id,kind,ownership_token) VALUES ('otro.academiaa.pe',app.tenant_id(),'CUSTOM','t')$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('la alumna ve solo su mensualidad', (SELECT count(*) FROM fee_charges)*10+(SELECT count(*) FROM fee_plans), 11);
SELECT t.eq('y su acceso está en pausa', app.access_paused('10000000-0000-0000-0000-000000000001')::int, 1);
SELECT t.eq('no pregunta por otra persona', app.access_paused('10000000-0000-0000-0000-000000000002')::int, 0);
SELECT t.denied('no se marca pagada sola', $$UPDATE fee_charges SET status='PAID',paid_at=now(),method='YAPE',provider_charge_id='x'$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','STUDENT');
SELECT t.eq('quien no paga no ve el cobro', (SELECT count(*) FROM fee_charges)+(SELECT count(*) FROM fee_plans), 0);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','PARENT');
SELECT t.eq('el apoderado sí lo ve', (SELECT count(*) FROM fee_charges), 1);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','COORDINATOR');
UPDATE fee_subscriptions SET extended_until=current_date+7 WHERE id='fe500000-0000-0000-0000-000000000001';
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('con prórroga vuelve a entrar', app.access_paused('10000000-0000-0000-0000-000000000001')::int, 0);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','COORDINATOR');
UPDATE fee_subscriptions SET extended_until=NULL; UPDATE tenant_profiles SET template='SCHOOL';
SELECT t.eq('en un colegio el acceso no se corta', app.access_paused('10000000-0000-0000-0000-000000000001')::int, 0);
SELECT t.denied('ni se puede configurar', $$UPDATE fee_plans SET pause_access=true$$);
-- Jardín con cursos y material con IA
INSERT INTO classroom_courses (tenant_id,classroom_id,course_id) SELECT app.tenant_id(), classroom_id, 'c5000000-0000-0000-0000-00000000000a' FROM classroom_members WHERE user_id='10000000-0000-0000-0000-000000000001' LIMIT 1;
SELECT t.denied('un aula de A no toma un curso de B', $$INSERT INTO classroom_courses (tenant_id,classroom_id,course_id) SELECT app.tenant_id(), id, 'c5000000-0000-0000-0000-00000000000b' FROM classrooms LIMIT 1$$);
INSERT INTO course_activities (id,tenant_id,course_id,section_id,type,title,position) VALUES ('ca000000-0000-0000-0000-0000000000d1',app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','ce000000-0000-0000-0000-00000000000a','KID_GAME','Cuenta y toca',20);
INSERT INTO course_kid_games VALUES (app.tenant_id(),'ca000000-0000-0000-0000-0000000000d1','num.0');
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
INSERT INTO ai_material_drafts (id,tenant_id,course_id,kind,topic,audience,length,created_by) VALUES ('a1d00000-0000-0000-0000-000000000001',app.tenant_id(),'c5000000-0000-0000-0000-00000000000a','STORY','El agua','4 años','SHORT','10000000-0000-0000-0000-000000000003');
SELECT t.denied('un borrador vacío no se da por listo', $$UPDATE ai_material_drafts SET status='DRAFT'$$);
UPDATE ai_material_drafts SET status='DRAFT',title='La gota',body_md='Una gota cayó.';
SELECT t.denied('nada de la IA se aprueba sin una persona', $$UPDATE ai_material_drafts SET status='REVIEWED'$$);
SELECT t.denied('ni llega al curso sin revisar', $$UPDATE ai_material_drafts SET resource_id=gen_random_uuid()$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('la niña ve el curso de su aula y no los borradores', (SELECT count(*) FROM classroom_courses)*10+(SELECT count(*) FROM ai_material_drafts), 10);
SELECT t.ctx('b0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000008','COORDINATOR');
SELECT t.eq('la institución B no ve nada de A', (SELECT count(*) FROM fee_plans)+(SELECT count(*) FROM fee_charges)+(SELECT count(id) FROM classroom_passes)+(SELECT count(*) FROM classroom_courses)+(SELECT count(*) FROM ai_material_drafts)+(SELECT count(*) FROM tenant_domains WHERE tenant_id<>app.tenant_id()), 0);

-- Autoaprendizaje (docs/25): temas gratis, en orden y de pago
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','COORDINATOR');
INSERT INTO courses (id,tenant_id,title,learning_mode,price,status) VALUES ('c5000000-0000-0000-0000-0000000000f1',app.tenant_id(),'Álgebra a tu ritmo','SELF_PACED',60,'PUBLISHED');
INSERT INTO course_sections (id,tenant_id,course_id,title,position) VALUES ('ce000000-0000-0000-0000-0000000000f1',app.tenant_id(),'c5000000-0000-0000-0000-0000000000f1','T1',1),('ce000000-0000-0000-0000-0000000000f2',app.tenant_id(),'c5000000-0000-0000-0000-0000000000f1','T2',2),('ce000000-0000-0000-0000-0000000000f3',app.tenant_id(),'c5000000-0000-0000-0000-0000000000f1','T3',3),('ce000000-0000-0000-0000-0000000000f4',app.tenant_id(),'c5000000-0000-0000-0000-0000000000f1','T4',4),('ce000000-0000-0000-0000-0000000000f5',app.tenant_id(),'c5000000-0000-0000-0000-0000000000f1','T5',5);
INSERT INTO course_topics (tenant_id,section_id,course_id,access,price) VALUES (app.tenant_id(),'ce000000-0000-0000-0000-0000000000f1','c5000000-0000-0000-0000-0000000000f1','FREE',NULL),(app.tenant_id(),'ce000000-0000-0000-0000-0000000000f2','c5000000-0000-0000-0000-0000000000f1','PAID_OR_PREVIOUS',15),(app.tenant_id(),'ce000000-0000-0000-0000-0000000000f3','c5000000-0000-0000-0000-0000000000f1','PAID',15),(app.tenant_id(),'ce000000-0000-0000-0000-0000000000f4','c5000000-0000-0000-0000-0000000000f1','AFTER_PREVIOUS',NULL),(app.tenant_id(),'ce000000-0000-0000-0000-0000000000f5','c5000000-0000-0000-0000-0000000000f1','PAID_AND_PREVIOUS',20);
SELECT t.denied('un tema de pago exige precio', $$UPDATE course_topics SET price=NULL WHERE section_id='ce000000-0000-0000-0000-0000000000f3'$$);
SELECT t.denied('un tema gratis no lleva precio', $$UPDATE course_topics SET price=5 WHERE section_id='ce000000-0000-0000-0000-0000000000f1'$$);
SELECT t.denied('un tema no cambia a un curso ajeno', $$UPDATE course_topics SET course_id='c5000000-0000-0000-0000-00000000000a' WHERE section_id='ce000000-0000-0000-0000-0000000000f1'$$);
INSERT INTO course_activities (id,tenant_id,course_id,section_id,type,title,position) VALUES ('ca000000-0000-0000-0000-0000000000f3',app.tenant_id(),'c5000000-0000-0000-0000-0000000000f1','ce000000-0000-0000-0000-0000000000f3','QUIZ','Prueba',1);
INSERT INTO assessments (id,tenant_id,bank_id,course_activity_id,title,mode,complexity_level) VALUES ('af000000-0000-0000-0000-0000000000f3',app.tenant_id(),'c0000000-0000-0000-0000-00000000000a','ca000000-0000-0000-0000-0000000000f3','Prueba T3','QUIZ',2);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('al empezar solo abre el tema gratis', app.topic_open('10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f1')::int*10000+app.topic_open('10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f2')::int*1000+app.topic_open('10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f3')::int*100+app.topic_open('10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f4')::int*10+app.topic_open('10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f5')::int, 10000);
SELECT t.eq('no pregunta por los temas de otra persona', app.topic_open('10000000-0000-0000-0000-000000000002','ce000000-0000-0000-0000-0000000000f1')::int, 0);
SELECT t.denied('no se aprueba un tema sola', $$INSERT INTO topic_results (tenant_id,user_id,section_id,course_id,passed_at) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f1','c5000000-0000-0000-0000-0000000000f1',now())$$);
SELECT t.denied('ni se regala un tema de pago', $$INSERT INTO item_grants (tenant_id,user_id,section_id) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f3')$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','','SYSTEM');
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','SYSTEM'); SELECT t.denied('ni el servidor abre una prueba de un tema cerrado', $$INSERT INTO submissions (tenant_id,user_id,mode,assessment_id) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001','QUIZ','af000000-0000-0000-0000-0000000000f3')$$);
INSERT INTO topic_results (tenant_id,user_id,section_id,course_id,percent,passed_at) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f1','c5000000-0000-0000-0000-0000000000f1',80,now());
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('aprobar el anterior abre el siguiente', app.topic_open('10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f2')::int*10+app.topic_open('10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f3')::int, 10);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','SYSTEM');
INSERT INTO item_grants (id,tenant_id,user_id,section_id) VALUES ('16000000-0000-0000-0000-000000000003',app.tenant_id(),'10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f3'),('16000000-0000-0000-0000-000000000005',app.tenant_id(),'10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f5');
INSERT INTO submissions (tenant_id,user_id,mode,assessment_id) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001','QUIZ','af000000-0000-0000-0000-0000000000f3');
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('comprar abre el tema; pago y anterior exige ambos', app.topic_open('10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f3')::int*100+app.topic_open('10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f4')::int*10+app.topic_open('10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f5')::int, 100);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','SYSTEM');
UPDATE item_grants SET revoked_at=now() WHERE id='16000000-0000-0000-0000-000000000003';
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('anular la venta lo cierra', app.topic_open('10000000-0000-0000-0000-000000000001','ce000000-0000-0000-0000-0000000000f3')::int, 0);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','STUDENT');
SELECT t.eq('otro alumno no ve sus compras ni sus avances', (SELECT count(*) FROM item_grants)+(SELECT count(*) FROM topic_results), 0);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','COORDINATOR');
INSERT INTO enrollments (id,tenant_id,course_id,student_id,enrolled_at,access_scope) VALUES ('e1000000-0000-0000-0000-0000000000f1',app.tenant_id(),'c5000000-0000-0000-0000-0000000000f1','10000000-0000-0000-0000-000000000002',now(),'PARTIAL');
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','STUDENT');
SELECT t.eq('inscribirse gratis no abre lo de pago', app.topic_open('10000000-0000-0000-0000-000000000002','ce000000-0000-0000-0000-0000000000f1')::int*10+app.topic_open('10000000-0000-0000-0000-000000000002','ce000000-0000-0000-0000-0000000000f3')::int, 10);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','COORDINATOR');
UPDATE enrollments SET access_scope='FULL' WHERE id='e1000000-0000-0000-0000-0000000000f1';
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','STUDENT');
SELECT t.eq('el curso completo abre los temas de pago, con su orden', app.topic_open('10000000-0000-0000-0000-000000000002','ce000000-0000-0000-0000-0000000000f3')::int*100+app.topic_open('10000000-0000-0000-0000-000000000002','ce000000-0000-0000-0000-0000000000f4')::int*10+app.topic_open('10000000-0000-0000-0000-000000000002','ce000000-0000-0000-0000-0000000000f5')::int, 100);
-- Rutas y nivel
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','COORDINATOR');
INSERT INTO learning_paths (id,tenant_id,name,is_visible) VALUES ('1e000000-0000-0000-0000-000000000001',app.tenant_id(),'Ingreso a ciencias',true);
INSERT INTO learning_path_courses VALUES (app.tenant_id(),'1e000000-0000-0000-0000-000000000001','c5000000-0000-0000-0000-0000000000f1',1);
SELECT t.denied('una ruta de A no toma un curso de B', $$INSERT INTO learning_path_courses VALUES (app.tenant_id(),'1e000000-0000-0000-0000-000000000001','c5000000-0000-0000-0000-00000000000b',2)$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
INSERT INTO learner_path_choices (tenant_id,user_id,path_id) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001','1e000000-0000-0000-0000-000000000001');
SELECT t.denied('un alumno no elige la ruta de otro', $$INSERT INTO learner_path_choices (tenant_id,user_id,path_id) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000002','1e000000-0000-0000-0000-000000000001')$$);
SELECT t.denied('ni se pone el nivel que quiere', $$INSERT INTO placement_results (tenant_id,user_id,area_code,correct,total,level_band) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001','algebra',5,5,'ADVANCED')$$);
-- Simulacros
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
INSERT INTO assessments (id,tenant_id,title,mode,complexity_level,duration_minutes) VALUES ('af000000-0000-0000-0000-0000000000e1',app.tenant_id(),'Simulacro 1','MOCK_EXAM',3,60);
INSERT INTO mock_exams (tenant_id,assessment_id,wrong_points,access,price,solutions,show_rank) VALUES (app.tenant_id(),'af000000-0000-0000-0000-0000000000e1',0.25,'PAID',12,'ON_SUBMIT',true);
SELECT t.denied('un simulacro sin áreas no se publica', $$UPDATE assessments SET status='PUBLISHED' WHERE id='af000000-0000-0000-0000-0000000000e1'$$);
SELECT t.denied('las soluciones al cierre exigen fecha de cierre', $$UPDATE mock_exams SET solutions='ON_CLOSE' WHERE assessment_id='af000000-0000-0000-0000-0000000000e1'$$);
INSERT INTO mock_exam_areas (id,tenant_id,assessment_id,position,name,question_count,points_each) VALUES ('a4ea0000-0000-0000-0000-000000000001',app.tenant_id(),'af000000-0000-0000-0000-0000000000e1',1,'Matemática',1,4);
SELECT t.denied('ni con un área a la que le faltan preguntas', $$UPDATE assessments SET status='PUBLISHED' WHERE id='af000000-0000-0000-0000-0000000000e1'$$);
INSERT INTO assessment_items (tenant_id,assessment_id,position,question_id,points,area_code) VALUES (app.tenant_id(),'af000000-0000-0000-0000-0000000000e1',1,'e0000000-0000-0000-0000-00000000000a',4,'a4ea0000-0000-0000-0000-000000000001');
UPDATE assessments SET status='PUBLISHED' WHERE id='af000000-0000-0000-0000-0000000000e1';
SELECT t.denied('un área de A no usa un banco de B', $$INSERT INTO mock_exam_areas (tenant_id,assessment_id,position,name,bank_id,question_count) VALUES (app.tenant_id(),'af000000-0000-0000-0000-0000000000e1',2,'X','c0000000-0000-0000-0000-00000000000b',5)$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('sin pagar no se abre', app.mock_open('10000000-0000-0000-0000-000000000001','af000000-0000-0000-0000-0000000000e1')::int, 0);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','SYSTEM');
SELECT t.denied('ni llamando directo', $$INSERT INTO submissions (tenant_id,user_id,mode,assessment_id) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001','MOCK_EXAM','af000000-0000-0000-0000-0000000000e1')$$);
INSERT INTO item_grants (tenant_id,user_id,assessment_id) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001','af000000-0000-0000-0000-0000000000e1'),(app.tenant_id(),'10000000-0000-0000-0000-000000000002','af000000-0000-0000-0000-0000000000e1');
INSERT INTO submissions (id,tenant_id,user_id,mode,assessment_id,status,official_score,finished_at) VALUES ('5b000000-0000-0000-0000-000000000001',app.tenant_id(),'10000000-0000-0000-0000-000000000001','MOCK_EXAM','af000000-0000-0000-0000-0000000000e1','FINISHED',4,now()),('5b000000-0000-0000-0000-000000000002',app.tenant_id(),'10000000-0000-0000-0000-000000000002','MOCK_EXAM','af000000-0000-0000-0000-0000000000e1','FINISHED',-0.25,now());
INSERT INTO mock_area_results VALUES (app.tenant_id(),'5b000000-0000-0000-0000-000000000001','a4ea0000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',1,0,0,4),(app.tenant_id(),'5b000000-0000-0000-0000-000000000002','a4ea0000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002',0,1,0,-0.25);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','STUDENT');
SELECT t.eq('ve su puesto y cuántos dieron', (SELECT place*10+takers FROM app.mock_rank('af000000-0000-0000-0000-0000000000e1')), 22);
SELECT t.eq('pero solo su resultado', (SELECT count(*) FROM mock_area_results), 1);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
SELECT t.denied('con intentos ya no cambian sus áreas', $$UPDATE mock_exam_areas SET points_each=5 WHERE assessment_id='af000000-0000-0000-0000-0000000000e1'$$);
UPDATE mock_exams SET show_rank=false WHERE assessment_id='af000000-0000-0000-0000-0000000000e1';
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','STUDENT');
SELECT t.eq('sin puestos activados no se entrega', (SELECT count(*) FROM app.mock_rank('af000000-0000-0000-0000-0000000000e1')), 0);
-- CRM de clientes: solo la plataforma
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','COORDINATOR');
SELECT t.denied('el aula no lee client_records', $$SELECT 1 FROM client_records$$);
SELECT t.denied('el aula no lee client_contacts', $$SELECT 1 FROM client_contacts$$);
SELECT t.denied('el aula no lee client_activities', $$SELECT 1 FROM client_activities$$);
SELECT t.denied('el aula no lee client_tasks', $$SELECT 1 FROM client_tasks$$);
SELECT t.denied('el aula no lee client_usage_daily', $$SELECT 1 FROM client_usage_daily$$);
RESET ROLE; SET ROLE nexo_platform;
INSERT INTO client_records (tenant_id,renews_on) VALUES ('a0000000-0000-0000-0000-000000000000',current_date+12);
SELECT t.denied('una baja dice su motivo', $$UPDATE client_records SET churned_at=now() WHERE tenant_id='a0000000-0000-0000-0000-000000000000'$$);
SELECT t.denied('un contacto deja correo o teléfono', $$INSERT INTO client_contacts (tenant_id,full_name) VALUES ('a0000000-0000-0000-0000-000000000000','Ana')$$);
SELECT t.denied('una llamada dice quién la hizo', $$INSERT INTO client_activities (tenant_id,kind,body) VALUES ('a0000000-0000-0000-0000-000000000000','CALL','Hablamos')$$);
INSERT INTO client_tasks (tenant_id,title,due_at,playbook_step) VALUES ('a0000000-0000-0000-0000-000000000000','Llamada de bienvenida',now(),'WELCOME');
SELECT t.denied('las tareas de bienvenida no se repiten', $$INSERT INTO client_tasks (tenant_id,title,due_at,playbook_step) VALUES ('a0000000-0000-0000-0000-000000000000','Otra',now(),'WELCOME')$$);
-- Ingreso de los niños
INSERT INTO classroom_devices (tenant_id,classroom_id,token_hash,opened_by,expires_at) VALUES ('a0000000-0000-0000-0000-000000000000','1f800000-0000-0000-0000-000000000001',repeat('d',64),'10000000-0000-0000-0000-000000000003',now()+interval '5 hours');
SELECT t.denied('una tablet no queda abierta para siempre', $$INSERT INTO classroom_devices (tenant_id,classroom_id,token_hash,opened_by,expires_at) VALUES ('a0000000-0000-0000-0000-000000000000','1f800000-0000-0000-0000-000000000001',repeat('e',64),'10000000-0000-0000-0000-000000000003',now()+interval '5 days')$$);
INSERT INTO kid_badges (tenant_id,user_id,code_hash) VALUES ('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001',repeat('1',64)),('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002',repeat('2',64));
SELECT t.denied('un niño tiene una sola tarjeta vigente', $$INSERT INTO kid_badges (tenant_id,user_id,code_hash) VALUES ('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001',repeat('3',64))$$);
INSERT INTO kid_home_devices (tenant_id,user_id,guardian_user_id,invite_hash,invite_expires_at,token_hash,linked_at) VALUES ('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004',repeat('i',64),now()+interval '2 days',repeat('h',64),now());
SELECT t.denied('el equipo de casa es de su apoderado', $$INSERT INTO kid_home_devices (tenant_id,user_id,guardian_user_id,invite_hash,invite_expires_at) VALUES ('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003',repeat('j',64),now()+interval '2 days')$$);
RESET ROLE; SET ROLE nexo_app;
SELECT t.ctx('','','');
SELECT t.eq('la tablet muestra solo a los niños de su aula', (SELECT count(*) FROM app.device_kids('a0000000-0000-0000-0000-000000000000',repeat('d',64))), 1);
SELECT t.eq('una tablet que nadie abrió no muestra a nadie', (SELECT count(*) FROM app.device_kids('a0000000-0000-0000-0000-000000000000',repeat('z',64))), 0);
SELECT t.eq('ni sirve en otra institución', (SELECT count(*) FROM app.device_kids('b0000000-0000-0000-0000-000000000000',repeat('d',64))), 0);
SELECT t.eq('la tarjeta entra en la tablet de su aula', (app.kid_from_badge('a0000000-0000-0000-0000-000000000000',repeat('d',64),repeat('1',64))='10000000-0000-0000-0000-000000000001')::int, 1);
SELECT t.eq('la tarjeta de otra aula no entra', (app.kid_from_badge('a0000000-0000-0000-0000-000000000000',repeat('d',64),repeat('2',64)) IS NULL)::int, 1);
SELECT t.eq('una foto de la tarjeta no sirve fuera del jardín', (app.kid_from_badge('a0000000-0000-0000-0000-000000000000',repeat('z',64),repeat('1',64)) IS NULL)::int, 1);
SELECT t.eq('el equipo de casa recuerda a su niño', (app.kid_from_home('a0000000-0000-0000-0000-000000000000',repeat('h',64))='10000000-0000-0000-0000-000000000001')::int, 1);
RESET ROLE; SET ROLE nexo_platform; UPDATE classroom_devices SET closed_at=now(); UPDATE kid_home_devices SET revoked_at=now(); RESET ROLE; SET ROLE nexo_app;
SELECT t.eq('cerrada la tablet y quitado el equipo, nadie entra', (SELECT count(*) FROM app.device_kids('a0000000-0000-0000-0000-000000000000',repeat('d',64)))+(app.kid_from_home('a0000000-0000-0000-0000-000000000000',repeat('h',64)) IS NOT NULL)::int, 0);
SELECT t.ctx('b0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000008','COORDINATOR');
SELECT t.eq('B no ve cursos, rutas ni simulacros de A', (SELECT count(*) FROM course_topics)+(SELECT count(*) FROM learning_paths)+(SELECT count(*) FROM mock_exams)+(SELECT count(*) FROM mock_exam_areas)+(SELECT count(*) FROM item_grants)+(SELECT count(*) FROM topic_results), 0);

-- Créditos de IA (docs/26)
RESET ROLE; SET ROLE nexo_platform;
INSERT INTO ai_credit_purchases (id,tenant_id,credits,amount,valid_months,method) VALUES ('9b000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000000',100,29,12,'YAPE');
SELECT t.denied('una compra no se da por pagada sin respaldo', $$UPDATE ai_credit_purchases SET status='PAID',paid_at=now()$$);
UPDATE ai_credit_purchases SET status='PAID',paid_at=now(),provider_charge_id='ch_cred_1';
INSERT INTO ai_credit_lots (id,tenant_id,source,purchase_id,credits,remaining,expires_at) VALUES ('91000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000000','PURCHASE','9b000000-0000-0000-0000-000000000001',20,20,now()+interval '1 year');
SELECT t.denied('confirmar dos veces no da el doble', $$INSERT INTO ai_credit_lots (tenant_id,source,purchase_id,credits,remaining,expires_at) VALUES ('a0000000-0000-0000-0000-000000000000','PURCHASE','9b000000-0000-0000-0000-000000000001',20,20,now()+interval '1 year')$$);
INSERT INTO ai_credit_lots (id,tenant_id,source,period_month,credits,remaining,expires_at) VALUES ('91000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000000','PLAN','2026-12-01',5,5,now()+interval '10 days');
SELECT t.denied('lo del plan entra una vez al mes', $$INSERT INTO ai_credit_lots (tenant_id,source,period_month,credits,remaining,expires_at) VALUES ('a0000000-0000-0000-0000-000000000000','PLAN','2026-12-01',5,5,now()+interval '10 days')$$);
SELECT t.denied('un regalo dice su motivo', $$INSERT INTO ai_credit_lots (tenant_id,source,credits,remaining,expires_at) VALUES ('a0000000-0000-0000-0000-000000000000','GIFT',5,5,now()+interval '10 days')$$);
INSERT INTO ai_credit_lots (tenant_id,source,reason,credits,remaining,expires_at) VALUES ('a0000000-0000-0000-0000-000000000000','GIFT','Vencido',50,50,now()-interval '1 day');
RESET ROLE; SET ROLE nexo_app;
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
SELECT t.eq('lo vencido no cuenta en el saldo', app.ai_balance(), 25);
SELECT t.denied('un docente no se suma créditos', $$UPDATE ai_credit_lots SET remaining=credits+0$$);
SELECT t.denied('ni inventa un pedido', $$INSERT INTO ai_credit_jobs (tenant_id,user_id,request_key,description,items_json,tariff_json,reserved) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000003',gen_random_uuid(),'x','{}','{}',1)$$);
SELECT t.denied('el aula no lee las compras', $$SELECT 1 FROM ai_credit_purchases$$);
SELECT t.denied('ni los precios', $$SELECT 1 FROM ai_credit_packs$$);
SELECT t.denied('un pedido con algo que no está en la tarifa se rechaza', $$SELECT app.ai_reserve('99000000-0000-0000-0000-000000000009','{"GRATIS":1}','x')$$);
SELECT t.denied('ni con cantidades negativas', $$SELECT app.ai_reserve('99000000-0000-0000-0000-000000000009','{"QUESTION":-5}','x')$$);
SELECT t.denied('no se gasta más de lo que hay', $$SELECT app.ai_reserve('99000000-0000-0000-0000-000000000009','{"QUESTION":26}','x')$$);
SELECT app.ai_reserve('99000000-0000-0000-0000-000000000001','{"MEDIUM":1,"QUESTION":5}','Tema 1') IS NOT NULL;
SELECT app.ai_reserve('99000000-0000-0000-0000-000000000001','{"MEDIUM":1,"QUESTION":5}','Tema 1') IS NOT NULL;
SELECT t.eq('un doble toque aparta una sola vez', app.ai_balance(), 17);
SELECT t.eq('primero se usa lo que vence antes', (SELECT remaining FROM ai_credit_lots WHERE source='PLAN'), 0);
SELECT t.denied('un docente no cierra su pedido a su gusto', $$SELECT app.ai_settle((SELECT id FROM ai_credit_jobs WHERE request_key='99000000-0000-0000-0000-000000000001'),'{}')$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','SYSTEM');
SELECT t.denied('no se cobra más de lo pedido', $$SELECT app.ai_settle((SELECT id FROM ai_credit_jobs WHERE request_key='99000000-0000-0000-0000-000000000001'),'{"QUESTION":9}')$$);
SELECT t.eq('se cobra solo lo entregado', app.ai_settle((SELECT id FROM ai_credit_jobs WHERE request_key='99000000-0000-0000-0000-000000000001'),'{"MEDIUM":1,"QUESTION":3}'), 6);
SELECT t.eq('cerrar dos veces no devuelve dos veces', app.ai_settle((SELECT id FROM ai_credit_jobs WHERE request_key='99000000-0000-0000-0000-000000000001'),'{}')*100+app.ai_balance(), 619);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
SELECT app.ai_reserve('99000000-0000-0000-0000-000000000002','{"LONG":1}','Falla') IS NOT NULL;
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','SYSTEM');
SELECT app.ai_settle((SELECT id FROM ai_credit_jobs WHERE request_key='99000000-0000-0000-0000-000000000002'),'{}');
SELECT t.eq('un fallo no cuesta nada', app.ai_balance(), 19);
SELECT t.eq('el libro cuadra con los lotes', (SELECT count(*) FROM ai_credit_lots l WHERE l.credits+coalesce((SELECT sum(delta) FROM ai_credit_entries e WHERE e.lot_id=l.id),0)<>l.remaining), 0);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','COORDINATOR');
INSERT INTO ai_credit_settings VALUES (app.tenant_id(),20,8);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
SELECT t.denied('el límite por docente se respeta', $$SELECT app.ai_reserve('99000000-0000-0000-0000-000000000003','{"QUESTION":3}','x')$$);
SELECT t.denied('un docente no cambia su límite', $$UPDATE ai_credit_settings SET teacher_monthly_limit=0$$);
INSERT INTO ai_credit_requests (tenant_id,user_id,needed) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000003',3);
SELECT t.denied('un pedido abierto por docente', $$INSERT INTO ai_credit_requests (tenant_id,user_id,needed) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000003',3)$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.denied('un alumno no gasta créditos', $$SELECT app.ai_reserve('99000000-0000-0000-0000-000000000004','{"QUESTION":1}','x')$$);
SELECT t.eq('ni los ve', (SELECT count(*) FROM ai_credit_lots)+(SELECT count(*) FROM ai_credit_jobs)+(SELECT count(*) FROM ai_credit_requests)+(app.ai_balance() IS NOT NULL)::int, 0);
-- Lo creado con IA no se muestra sin revisar
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
INSERT INTO course_activities (id,tenant_id,course_id,section_id,type,title,position) VALUES ('ca000000-0000-0000-0000-0000000000e9',app.tenant_id(),'c5000000-0000-0000-0000-0000000000f1','ce000000-0000-0000-0000-0000000000f1','QUIZ','Comprueba',9);
INSERT INTO ai_review_items (tenant_id,course_id,activity_id) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-0000000000f1','ca000000-0000-0000-0000-0000000000e9');
SELECT t.eq('lo creado con IA nace oculto', (SELECT count(*) FROM course_item_rules WHERE activity_id='ca000000-0000-0000-0000-0000000000e9' AND is_hidden), 1);
SELECT t.denied('no se muestra sin revisar', $$UPDATE course_item_rules SET is_hidden=false WHERE activity_id='ca000000-0000-0000-0000-0000000000e9'$$);
SELECT t.denied('ni borrando la regla', $$DELETE FROM course_item_rules WHERE activity_id='ca000000-0000-0000-0000-0000000000e9'$$);
SELECT t.denied('nadie firma la revisión por otro', $$UPDATE ai_review_items SET reviewed_by='10000000-0000-0000-0000-000000000002',reviewed_at=now() WHERE activity_id='ca000000-0000-0000-0000-0000000000e9'$$);
UPDATE ai_review_items SET reviewed_by='10000000-0000-0000-0000-000000000003',reviewed_at=now() WHERE activity_id='ca000000-0000-0000-0000-0000000000e9';
UPDATE course_item_rules SET is_hidden=false WHERE activity_id='ca000000-0000-0000-0000-0000000000e9';
SELECT t.eq('revisado, sí se muestra', (SELECT count(*) FROM course_item_rules WHERE activity_id='ca000000-0000-0000-0000-0000000000e9' AND NOT is_hidden), 1);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('el alumno no ve la lista de revisión', (SELECT count(*) FROM ai_review_items)+(SELECT count(*) FROM ai_course_drafts), 0);
SELECT t.ctx('b0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000008','COORDINATOR');
SELECT t.eq('B no ve ni usa los créditos de A', (SELECT count(*) FROM ai_credit_lots)+(SELECT count(*) FROM ai_credit_jobs)+(SELECT count(*) FROM ai_credit_entries)+app.ai_balance(), 0);
SELECT t.ctx('b0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000008','SYSTEM');
SELECT t.denied('ni cierra sus pedidos', format($$SELECT app.ai_settle(%L,'{}')$$, '91000000-0000-0000-0000-000000000001'));

-- Vigencia de los créditos: al mes o al año
RESET ROLE; SET ROLE nexo_platform;
SELECT t.eq('todos los planes traen créditos básicos', (SELECT count(*) FROM plan_entitlements WHERE ai_credits_monthly=0), 0);
SELECT t.denied('un paquete vence al mes o al año', $$INSERT INTO ai_credit_packs (credits,price,valid_months) VALUES (10,5,6)$$);
SELECT t.denied('hay una sola configuración', $$INSERT INTO ai_credit_config VALUES (true,12)$$);
SELECT set_config('app.bypass_rls','on',true);
RESET ROLE; SET ROLE nexo_owner; SELECT set_config('app.bypass_rls','on',true);
INSERT INTO tenant_subscriptions (id,tenant_id,plan_id,status) SELECT gen_random_uuid(),'a0000000-0000-0000-0000-000000000000',plan_id,'ACTIVE' FROM plan_entitlements WHERE code='PROFESIONAL' ON CONFLICT (tenant_id) DO UPDATE SET plan_id=excluded.plan_id,status='ACTIVE';
INSERT INTO tenant_subscriptions (id,tenant_id,plan_id,status) SELECT gen_random_uuid(),'b0000000-0000-0000-0000-000000000000',plan_id,'CANCELLED' FROM plan_entitlements WHERE code='BUSINESS' ON CONFLICT (tenant_id) DO UPDATE SET status='CANCELLED';
SELECT set_config('app.bypass_rls','off',true);
RESET ROLE; SET ROLE nexo_platform;
SELECT app.ai_grant_plan_credits('2027-01-15'), app.ai_grant_plan_credits('2027-01-16');
SELECT t.eq('y deja cerrado el paso entre instituciones', (current_setting('app.bypass_rls')='on')::int, 0);
SELECT t.eq('los básicos entran una vez al mes', (SELECT sum(credits) FROM ai_credit_lots WHERE tenant_id='a0000000-0000-0000-0000-000000000000' AND period_month='2027-01-01'), 50);
SELECT t.eq('al mes: vencen al terminar el mes en Lima', (SELECT count(*) FROM ai_credit_lots WHERE tenant_id='a0000000-0000-0000-0000-000000000000' AND period_month='2027-01-01' AND expires_at='2027-02-01 00:00-05'), 1);
UPDATE ai_credit_config SET plan_valid_months=12;
SELECT app.ai_grant_plan_credits('2027-02-03');
SELECT t.eq('al año: se acumulan por 12 meses', (SELECT count(*) FROM ai_credit_lots WHERE tenant_id='a0000000-0000-0000-0000-000000000000' AND period_month='2027-02-01' AND expires_at='2028-02-01 00:00-05'), 1);
SELECT t.eq('cambiar la configuración no toca lo entregado', (SELECT count(*) FROM ai_credit_lots WHERE tenant_id='a0000000-0000-0000-0000-000000000000' AND period_month='2027-01-01' AND expires_at='2027-02-01 00:00-05'), 1);
SELECT t.eq('sin suscripción activa no hay básicos', (SELECT count(*) FROM ai_credit_lots WHERE tenant_id='b0000000-0000-0000-0000-000000000000' AND source='PLAN'), 0);
INSERT INTO ai_credit_purchases (id,tenant_id,credits,amount,valid_months,method) VALUES ('9b000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000000',500,119,1,'CARD'),('9b000000-0000-0000-0000-000000000003','a0000000-0000-0000-0000-000000000000',100,29,12,'CARD');
SELECT app.ai_deliver_purchase('9b000000-0000-0000-0000-000000000002','ch_c2',NULL)=app.ai_deliver_purchase('9b000000-0000-0000-0000-000000000002','ch_c2b',NULL), app.ai_deliver_purchase('9b000000-0000-0000-0000-000000000003','ch_c3',NULL) IS NOT NULL;
SELECT t.eq('un aviso repetido entrega una sola vez', (SELECT count(*) FROM ai_credit_lots WHERE purchase_id='9b000000-0000-0000-0000-000000000002'), 1);
SELECT t.eq('cada compra vence según su paquete', (SELECT count(*) FROM ai_credit_lots l JOIN ai_credit_purchases p ON p.id=l.purchase_id WHERE p.id IN ('9b000000-0000-0000-0000-000000000002','9b000000-0000-0000-0000-000000000003') AND l.expires_at=now()+make_interval(months=>p.valid_months)), 2);
INSERT INTO ai_credit_purchases (id,tenant_id,credits,amount,valid_months,method,status) VALUES ('9b000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000000',100,29,12,'YAPE','REJECTED');
SELECT t.denied('una compra rechazada no se entrega', $$SELECT app.ai_deliver_purchase('9b000000-0000-0000-0000-000000000004','x',NULL)$$);
RESET ROLE; SET ROLE nexo_app; SELECT set_config('app.bypass_rls','off',true); SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','COORDINATOR');
SELECT t.denied('el aula no se entrega créditos', $$SELECT app.ai_grant_plan_credits('2027-03-01')$$);
SELECT t.denied('ni confirma sus compras', $$SELECT app.ai_deliver_purchase('9b000000-0000-0000-0000-000000000003','x',NULL)$$);
-- 24. Compartir en el curso, actividades nuevas y retos (docs/27)
RESET ROLE; SET ROLE nexo_app; SELECT set_config('app.bypass_rls','off',true);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','SYSTEM');
INSERT INTO courses (id,tenant_id,title) VALUES ('c5000000-0000-0000-0000-000000000024',app.tenant_id(),'Curso 24');
INSERT INTO course_sections (id,tenant_id,course_id,title,position) VALUES ('ce000000-0000-0000-0000-000000000024',app.tenant_id(),'c5000000-0000-0000-0000-000000000024','S1',1);
INSERT INTO enrollments (id,tenant_id,course_id,student_id,enrolled_at) VALUES (gen_random_uuid(),app.tenant_id(),'c5000000-0000-0000-0000-000000000024','10000000-0000-0000-0000-000000000001',now()),(gen_random_uuid(),app.tenant_id(),'c5000000-0000-0000-0000-000000000024','10000000-0000-0000-0000-000000000002',now());
INSERT INTO course_resources (id,tenant_id,course_id,section_id,type,title,position) VALUES ('c4000000-0000-0000-0000-000000000001',app.tenant_id(),'c5000000-0000-0000-0000-000000000024','ce000000-0000-0000-0000-000000000024','BOOK','Libro',1),('c4000000-0000-0000-0000-000000000002',app.tenant_id(),'c5000000-0000-0000-0000-000000000024','ce000000-0000-0000-0000-000000000024','FOLDER','Carpeta',2),('c4000000-0000-0000-0000-000000000003',app.tenant_id(),'c5000000-0000-0000-0000-000000000024','ce000000-0000-0000-0000-000000000024','LABEL','Aviso',3);
SELECT t.denied('un recurso de tipo desconocido no entra', $$INSERT INTO course_resources (id,tenant_id,course_id,section_id,type,title,position) VALUES (gen_random_uuid(),app.tenant_id(),'c5000000-0000-0000-0000-000000000024','ce000000-0000-0000-0000-000000000024','WIKI','x',9)$$);
INSERT INTO course_activities (id,tenant_id,course_id,section_id,type,title,position) SELECT ('ca000000-0000-0000-0000-00000000240'||n)::uuid,app.tenant_id(),'c5000000-0000-0000-0000-000000000024','ce000000-0000-0000-0000-000000000024',ty,ty,n FROM (VALUES (1,'CHOICE'),(2,'GLOSSARY'),(3,'WALL'),(4,'FORUM'),(5,'WALL')) v(n,ty);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
INSERT INTO book_pages (tenant_id,resource_id,position,title,body_html) VALUES (app.tenant_id(),'c4000000-0000-0000-0000-000000000001',1,'Uno','<p>1</p>'),(app.tenant_id(),'c4000000-0000-0000-0000-000000000001',2,'Dos','<p>2</p>');
UPDATE book_pages SET position = 3 - position WHERE resource_id='c4000000-0000-0000-0000-000000000001';
SELECT t.eq('las páginas del libro se reordenan sin chocar', (SELECT position FROM book_pages WHERE title='Uno' AND resource_id='c4000000-0000-0000-0000-000000000001'), 2);
INSERT INTO activity_sharing (tenant_id,activity_id,course_id,needs_review) VALUES (app.tenant_id(),'ca000000-0000-0000-0000-000000002403','c5000000-0000-0000-0000-000000000024',true);
INSERT INTO activity_sharing (tenant_id,activity_id,course_id,learners_can_attach) VALUES (app.tenant_id(),'ca000000-0000-0000-0000-000000002404','c5000000-0000-0000-0000-000000000024',false);
INSERT INTO choice_options (id,tenant_id,activity_id,course_id,position,label,capacity) VALUES ('c6000000-0000-0000-0000-000000000001',app.tenant_id(),'ca000000-0000-0000-0000-000000002401','c5000000-0000-0000-0000-000000000024',1,'Lunes',1),('c6000000-0000-0000-0000-000000000002',app.tenant_id(),'ca000000-0000-0000-0000-000000002401','c5000000-0000-0000-0000-000000000024',2,'Martes',NULL);
INSERT INTO glossary_entries (tenant_id,course_id,activity_id,author_id,term,meaning) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-000000000024','ca000000-0000-0000-0000-000000002402',app.user_id(),'Voltaje','Empuja a los electrones');
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','SYSTEM');
INSERT INTO files (id,tenant_id,purpose,visibility,disk,path,original_name,mime_type,size_bytes,checksum,uploaded_by) SELECT ('f1000000-0000-0000-0000-00000000240'||n)::uuid,app.tenant_id(),'course_post','private','s3','p'||n,'a.jpg','image/jpeg',9,repeat('0',64),('10000000-0000-0000-0000-00000000000'||u)::uuid FROM (VALUES (1,1),(2,1),(3,2)) v(n,u);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
INSERT INTO badges (id,tenant_id,code,title,description,icon_key,rule_json) VALUES ('bd000000-0000-0000-0000-000000000024',app.tenant_id(),'RETO24','Reto','x','meta','{"type":"challenge"}');
INSERT INTO challenges (id,tenant_id,title,complexity_level,question_count,goal_percent,points,badge_id,status) VALUES ('cb000000-0000-0000-0000-000000000001',app.tenant_id(),'Reto',1,5,80,50,'bd000000-0000-0000-0000-000000000024','PUBLISHED'),('cb000000-0000-0000-0000-000000000002',app.tenant_id(),'Rápido',1,5,80,30,'bd000000-0000-0000-0000-000000000024','PUBLISHED');
UPDATE challenges SET minutes=4 WHERE id='cb000000-0000-0000-0000-000000000002';

SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('la alumna lee el libro', (SELECT count(*) FROM book_pages WHERE resource_id='c4000000-0000-0000-0000-000000000001'), 2);
SELECT t.denied('y no lo edita', $$UPDATE book_pages SET title='x' WHERE resource_id='c4000000-0000-0000-0000-000000000001'$$);
SELECT t.denied('no agrega archivos a la carpeta', $$INSERT INTO resource_files (tenant_id,resource_id,file_id) VALUES (app.tenant_id(),'c4000000-0000-0000-0000-000000000002','f1000000-0000-0000-0000-000000002401')$$);
INSERT INTO book_reading (tenant_id,user_id,resource_id,last_page) VALUES (app.tenant_id(),app.user_id(),'c4000000-0000-0000-0000-000000000001',2);
SELECT t.eq('antes de votar no ve resultados', (SELECT count(*) FROM app.choice_results('ca000000-0000-0000-0000-000000002401')), 0);
SELECT app.choice_vote('c6000000-0000-0000-0000-000000000001');
SELECT t.eq('después de votar, sí', (SELECT votes FROM app.choice_results('ca000000-0000-0000-0000-000000002401') WHERE option_id='c6000000-0000-0000-0000-000000000001'), 1);
SELECT t.denied('no vota sin pasar por la función', $$INSERT INTO choice_votes (tenant_id,activity_id,user_id,option_id) VALUES (app.tenant_id(),'ca000000-0000-0000-0000-000000002401','10000000-0000-0000-0000-000000000002','c6000000-0000-0000-0000-000000000002')$$);
INSERT INTO wall_posts (id,tenant_id,course_id,activity_id,author_id,body,status) VALUES ('e7000000-0000-0000-0000-000000000001',app.tenant_id(),'c5000000-0000-0000-0000-000000000024','ca000000-0000-0000-0000-000000002403',app.user_id(),'Mi foto','PUBLISHED'),('e7000000-0000-0000-0000-000000000002',app.tenant_id(),'c5000000-0000-0000-0000-000000000024','ca000000-0000-0000-0000-000000002405',app.user_id(),'Sin revisión','PENDING');
SELECT t.eq('con revisión, nace pendiente aunque pida publicarse', (SELECT count(*) FROM wall_posts WHERE id='e7000000-0000-0000-0000-000000000001' AND status='PENDING'), 1);
SELECT t.eq('sin revisión, se publica', (SELECT count(*) FROM wall_posts WHERE id='e7000000-0000-0000-0000-000000000002' AND status='PUBLISHED'), 1);
SELECT t.denied('no se aprueba a sí misma', $$UPDATE wall_posts SET status='PUBLISHED' WHERE id='e7000000-0000-0000-0000-000000000001'$$);
SELECT t.denied('ni publica a nombre de otro', $$INSERT INTO wall_posts (tenant_id,course_id,activity_id,author_id,body) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-000000000024','ca000000-0000-0000-0000-000000002405','10000000-0000-0000-0000-000000000002','x')$$);
INSERT INTO post_files (tenant_id,course_id,wall_post_id,file_id,author_id) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-000000000024','e7000000-0000-0000-0000-000000000001','f1000000-0000-0000-0000-000000002401',app.user_id());
SELECT t.denied('no adjunta un archivo ajeno', $$INSERT INTO post_files (tenant_id,course_id,wall_post_id,file_id,author_id,position) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-000000000024','e7000000-0000-0000-0000-000000000001','f1000000-0000-0000-0000-000000002403',app.user_id(),1)$$);
INSERT INTO forum_topics (id,tenant_id,course_id,activity_id,author_id,body) VALUES ('1f000000-0000-0000-0000-000000000024',app.tenant_id(),'c5000000-0000-0000-0000-000000000024','ca000000-0000-0000-0000-000000002404',app.user_id(),'Hola');
SELECT t.denied('un foro sin adjuntos los rechaza', $$INSERT INTO post_files (tenant_id,course_id,topic_id,file_id,author_id) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-000000000024','1f000000-0000-0000-0000-000000000024','f1000000-0000-0000-0000-000000002402',app.user_id())$$);
INSERT INTO glossary_entries (tenant_id,course_id,activity_id,author_id,term,meaning) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-000000000024','ca000000-0000-0000-0000-000000002402',app.user_id(),'Nodo','Donde se unen cables');
SELECT t.denied('una palabra no se repite en el glosario', $$INSERT INTO glossary_entries (tenant_id,course_id,activity_id,author_id,term,meaning) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-000000000024','ca000000-0000-0000-0000-000000002402',app.user_id(),' voltaje ','x')$$);
SELECT t.denied('no cierra su propio reto', $$SELECT app.challenge_finish(gen_random_uuid(),100)$$);
SELECT t.denied('ni escribe su intento', $$INSERT INTO challenge_attempts (tenant_id,challenge_id,user_id) VALUES (app.tenant_id(),'cb000000-0000-0000-0000-000000000001',app.user_id())$$);

SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','STUDENT');
SELECT t.denied('el cupo se respeta', $$SELECT app.choice_vote('c6000000-0000-0000-0000-000000000001')$$);
SELECT app.choice_vote('c6000000-0000-0000-0000-000000000002');
SELECT t.eq('no ve el voto de su compañera', (SELECT count(*) FROM choice_votes), 1);
SELECT t.eq('no ve lo pendiente de su compañera', (SELECT count(*) FROM wall_posts WHERE id='e7000000-0000-0000-0000-000000000001'), 0);
SELECT t.eq('ni su archivo', (SELECT count(*) FROM post_files WHERE wall_post_id='e7000000-0000-0000-0000-000000000001'), 0);
SELECT t.eq('ni hasta dónde leyó', (SELECT count(*) FROM book_reading), 0);
SELECT t.denied('no borra lo de otros', $$DELETE FROM wall_posts WHERE id='e7000000-0000-0000-0000-000000000002'$$);

SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
UPDATE wall_posts SET status='PUBLISHED' WHERE id='e7000000-0000-0000-0000-000000000001';
SELECT t.eq('el docente ve quién votó qué', (SELECT count(*) FROM choice_votes WHERE activity_id='ca000000-0000-0000-0000-000000002401'), 2);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','STUDENT');
SELECT t.eq('revisado, lo ve todo el curso, con su archivo', (SELECT count(*) FROM post_files WHERE wall_post_id='e7000000-0000-0000-0000-000000000001'), 1);

-- Retos
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','SYSTEM');
INSERT INTO challenge_attempts (id,tenant_id,challenge_id,user_id,started_at) SELECT ('cd000000-0000-0000-0000-00000000000'||n)::uuid,app.tenant_id(),('cb000000-0000-0000-0000-00000000000'||c)::uuid,'10000000-0000-0000-0000-000000000001',now()-make_interval(mins=>m) FROM (VALUES (1,1,0),(2,1,0),(3,1,0),(4,2,5),(5,2,3)) v(n,c,m);
SELECT t.eq('bajo la meta no hay premio', app.challenge_finish('cd000000-0000-0000-0000-000000000001',60)::int, 0);
SELECT t.eq('al llegar a la meta, gana', app.challenge_finish('cd000000-0000-0000-0000-000000000002',80)::int, 1);
SELECT t.eq('repetirlo no suma otra vez', app.challenge_finish('cd000000-0000-0000-0000-000000000003',100)::int, 0);
SELECT t.eq('cerrar dos veces no hace nada', app.challenge_finish('cd000000-0000-0000-0000-000000000002',100)::int, 0);
SELECT t.eq('un solo premio en el libro', (SELECT sum(amount) FROM reward_ledger WHERE source_type='CHALLENGE' AND user_id='10000000-0000-0000-0000-000000000001'), 50);
SELECT t.eq('y la insignia', (SELECT count(*) FROM user_badges WHERE badge_id='bd000000-0000-0000-0000-000000000024'), 1);
SELECT t.eq('pasado el tiempo no hay premio', app.challenge_finish('cd000000-0000-0000-0000-000000000004',100)::int, 0);
SELECT t.eq('dentro del tiempo, sí', app.challenge_finish('cd000000-0000-0000-0000-000000000005',100)::int, 1);

-- Por profundizar
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
INSERT INTO student_learning_paths (id,tenant_id,user_id,title) VALUES ('a1000000-0000-0000-0000-000000000024',app.tenant_id(),app.user_id(),'Mi ruta');
INSERT INTO student_path_items (tenant_id,path_id,user_id,skill_id,depth_status,need_depth_source,student_note) VALUES (app.tenant_id(),'a1000000-0000-0000-0000-000000000024',app.user_id(),'d0000000-0000-0000-0000-00000000000a','NEED_DEPTH','STUDENT','Los signos');
SELECT t.eq('el alumno no ve el resumen del grupo', (SELECT count(*) FROM app.depth_requests()), 0);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
SELECT t.eq('el docente sí', (SELECT people FROM app.depth_requests() WHERE skill_id='d0000000-0000-0000-0000-00000000000a'), 1);

SELECT t.ctx('b0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000008','COORDINATOR');
SELECT t.eq('B no ve nada de esto', (SELECT count(*) FROM wall_posts)+(SELECT count(*) FROM glossary_entries)+(SELECT count(*) FROM choice_votes)+(SELECT count(*) FROM book_pages)+(SELECT count(*) FROM challenges)+(SELECT count(*) FROM challenge_attempts)+(SELECT count(*) FROM post_files)+(SELECT count(*) FROM app.choice_results('ca000000-0000-0000-0000-000000002401')), 0);
SELECT t.denied('ni vota en A', $$SELECT app.choice_vote('c6000000-0000-0000-0000-000000000002')$$);
RESET ROLE;
-- 25. Tablas base: personas, credenciales, roles, matrículas, tareas, pedidos y archivos (01_base.sql)
RESET ROLE; SET ROLE nexo_app;
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','SYSTEM');
INSERT INTO user_credentials (tenant_id,user_id,password_hash) VALUES (app.tenant_id(),'10000000-0000-0000-0000-000000000001','hash');
INSERT INTO roles (id,tenant_id,name,base_role) VALUES ('ba000000-0000-0000-0000-000000000001',app.tenant_id(),'Docente','TEACHER');
INSERT INTO audit_events (tenant_id,action) VALUES (app.tenant_id(),'prueba');
INSERT INTO courses (id,tenant_id,title) VALUES ('ba000000-0000-0000-0000-0000000000c1',app.tenant_id(),'Base');
INSERT INTO course_sections (id,tenant_id,course_id,title) VALUES ('ba000000-0000-0000-0000-0000000000c2',app.tenant_id(),'ba000000-0000-0000-0000-0000000000c1','U1');
INSERT INTO course_activities (id,tenant_id,course_id,section_id,type,title) VALUES ('ba000000-0000-0000-0000-0000000000c3',app.tenant_id(),'ba000000-0000-0000-0000-0000000000c1','ba000000-0000-0000-0000-0000000000c2','TASK','T');
INSERT INTO enrollments (id,tenant_id,course_id,student_id) VALUES ('ba000000-0000-0000-0000-0000000000e1',app.tenant_id(),'ba000000-0000-0000-0000-0000000000c1','10000000-0000-0000-0000-000000000001');
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.eq('una alumna solo se ve a sí misma', (SELECT count(*) FROM users), 1);
SELECT t.eq('no ve su propio hash', (SELECT count(*) FROM user_credentials), 0);
SELECT t.denied('no se matricula sola', $$INSERT INTO enrollments (tenant_id,course_id,student_id) VALUES (app.tenant_id(),'c5000000-0000-0000-0000-0000000000a2',app.user_id())$$);
SELECT t.denied('no nace una entrega con nota', $$INSERT INTO task_submissions (tenant_id,enrollment_id,student_id,course_id,activity_id,status,submitted_at,grade_percent) VALUES (app.tenant_id(),'ba000000-0000-0000-0000-0000000000e1',app.user_id(),'ba000000-0000-0000-0000-0000000000c1','ba000000-0000-0000-0000-0000000000c3','SUBMITTED',now(),100)$$);
INSERT INTO task_submissions (id,tenant_id,enrollment_id,student_id,course_id,activity_id,status,submitted_at) VALUES ('ba000000-0000-0000-0000-0000000000d1',app.tenant_id(),'ba000000-0000-0000-0000-0000000000e1',app.user_id(),'ba000000-0000-0000-0000-0000000000c1','ba000000-0000-0000-0000-0000000000c3','SUBMITTED',now());
SELECT t.eq('entrega su tarea', (SELECT count(*) FROM task_submissions WHERE id='ba000000-0000-0000-0000-0000000000d1'), 1);
SELECT t.denied('no se pone nota', $$UPDATE task_submissions SET grade_percent=100 WHERE id='ba000000-0000-0000-0000-0000000000d1'$$);
SELECT t.denied('ni la nota final', $$UPDATE task_submissions SET final_percent=100 WHERE id='ba000000-0000-0000-0000-0000000000d1'$$);
SELECT t.denied('ni se marca calificada', $$UPDATE task_submissions SET status='GRADED', graded_at=now(), grade_percent=100 WHERE id='ba000000-0000-0000-0000-0000000000d1'$$);
SELECT t.denied('no cambia un pedido suyo', $$UPDATE orders SET status='PAID' WHERE customer_id=app.user_id()$$);
SELECT t.denied('no crea un pedido con su precio', $$INSERT INTO orders (tenant_id,number,customer_id,currency_id,subtotal_amount,total_amount) SELECT app.tenant_id(),77777,app.user_id(),id,0,0 FROM currencies$$);
SELECT t.eq('ve sus pedidos', (SELECT (count(*) > 0 AND bool_and(customer_id=app.user_id()))::int FROM orders), 1);
SELECT t.denied('no sube archivos a nombre de otro', $$INSERT INTO files (tenant_id,purpose,disk,path,original_name,mime_type,size_bytes,checksum,uploaded_by) VALUES (app.tenant_id(),'x','s3','x','x','x',1,repeat('0',64),'10000000-0000-0000-0000-000000000002')$$);
SELECT t.denied('ni declara limpio un archivo', $$INSERT INTO files (tenant_id,purpose,disk,path,original_name,mime_type,size_bytes,checksum,uploaded_by,scan_status) VALUES (app.tenant_id(),'x','s3','x','x','x',1,repeat('0',64),app.user_id(),'CLEAN')$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','STUDENT');
SELECT t.eq('otro alumno no ve esa entrega ni esa matrícula', (SELECT count(*) FROM task_submissions WHERE student_id<>app.user_id())+(SELECT count(*) FROM enrollments WHERE student_id<>app.user_id()), 0);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','PARENT');
SELECT t.eq('el apoderado ve la entrega de su hija', (SELECT count(*) FROM task_submissions WHERE id='ba000000-0000-0000-0000-0000000000d1'), 1);
SELECT t.denied('pero no la cambia', $$UPDATE task_submissions SET comment='x' WHERE id='ba000000-0000-0000-0000-0000000000d1'$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','TEACHER');
SELECT t.eq('el docente no ve pedidos ni prospectos', (SELECT count(*) FROM orders)+(SELECT count(*) FROM leads), 0);
SELECT t.eq('ni sus líneas, ni credenciales, ni auditoría', (SELECT count(*) FROM order_items)+(SELECT count(*) FROM user_credentials)+(SELECT count(*) FROM audit_events), 0);
SELECT t.denied('no se da un rol', $$INSERT INTO user_roles (tenant_id,user_id,role_id) VALUES (app.tenant_id(),app.user_id(),'ba000000-0000-0000-0000-000000000001')$$);
SELECT t.denied('no cambia los datos de una persona', $$UPDATE users SET email='x@t.pe' WHERE id='10000000-0000-0000-0000-000000000001'$$);
UPDATE task_submissions SET status='GRADED', grade_percent=80, final_percent=80, graded_by=app.user_id(), graded_at=now() WHERE id='ba000000-0000-0000-0000-0000000000d1';
SELECT t.eq('el docente califica', (SELECT count(*) FROM task_submissions WHERE id='ba000000-0000-0000-0000-0000000000d1' AND status='GRADED'), 1);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','STUDENT');
SELECT t.denied('una entrega calificada ya no la cambia la alumna', $$UPDATE task_submissions SET status='DRAFT', grade_percent=NULL, final_percent=NULL, graded_by=NULL, graded_at=NULL WHERE id='ba000000-0000-0000-0000-0000000000d1'$$);
SELECT t.ctx('a0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','COORDINATOR');
SELECT t.eq('coordinación tampoco ve un hash', (SELECT count(*) FROM user_credentials), 0);
SELECT t.eq('y solo ve su institución', (SELECT count(*) FROM tenants), 1);
SELECT t.denied('la auditoría no se borra', $$DELETE FROM audit_events$$);
SELECT t.denied('una institución no se activa su plan', $$UPDATE tenant_subscriptions SET status='ACTIVE'$$);
SELECT t.denied('el aula no lee al equipo de NexoSkill', $$SELECT 1 FROM platform_admins$$);
SELECT set_config('app.tenant_id','',true), set_config('app.user_id','',true), set_config('app.user_role','',true), set_config('app.bypass_rls','on',true);
SELECT t.eq('la aplicación no se salta el aislamiento con bypass_rls', (SELECT count(*) FROM users)+(SELECT count(*) FROM courses)+(SELECT count(*) FROM tenants)+(SELECT count(*) FROM orders), 0);
SELECT set_config('app.bypass_rls','off',true);
ROLLBACK;
