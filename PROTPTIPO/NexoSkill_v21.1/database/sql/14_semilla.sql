-- ============================================================================
-- 14 · SEMILLA: TIPOS DE PREGUNTA, PLANES DE PRUEBA Y PORTAL ABIERTO
-- Precios y cuotas son de prueba. Capacidad: promedio a máximo de 200 a la vez (dato del cliente).
-- ============================================================================
SET ROLE nexo_platform;

-- Tipos de pregunta. Los 57 de la galería del prototipo se resuelven con 51 contratos (docs/10).
INSERT INTO question_kinds (code, name, cost_category, grading, allowed_in_exam, has_builder) VALUES
 ('single','Opción única','ESSENTIAL','SERVER',true,true),
 ('tf','Verdadero o falso','ESSENTIAL','SERVER',true,true),
 ('multi','Varias respuestas','ESSENTIAL','SERVER',true,true),
 ('match','Relacionar','ESSENTIAL','SERVER',true,true),
 ('order','Ordenar','ESSENTIAL','SERVER',true,true),
 ('drag_words','Completar espacios','ESSENTIAL','SERVER',true,true),
 ('essay','Respuesta abierta','VOICE','TEACHER',true,true),
 ('numeric','Respuesta numérica','ESSENTIAL','SERVER',true,true),
 ('short_text','Respuesta corta','ESSENTIAL','SERVER',true,true),
 ('reading','Lectura con preguntas','ESSENTIAL','SERVER',true,true),
 ('audio_single','Escuchar y elegir','VOICE','SERVER',true,true),
 ('dictation','Dictado','VOICE','SERVER',true,true),
 ('audio_dialog','Conversación','VOICE','SERVER',true,false),
 ('symbolic','Fórmula equivalente','COMPUTE','SYMPY',true,true),
 ('stepwise','Paso a paso','COMPUTE','SYMPY',true,false),
 ('balance','Balanza','VISUAL','SERVER',true,false),
 ('paint_parts','Pintar partes','VISUAL','SERVER',true,false),
 ('curve_drag','Mover una curva','VISUAL','SERVER',true,false),
 ('tangent','Recta tangente','VISUAL','SERVER',true,false),
 ('slider_lab','Laboratorio manipulable','VISUAL','SERVER',true,false),
 ('hotspot','Tocar el dibujo','VISUAL','SERVER',true,false),
 ('trace_mark','Tocar los latidos','VISUAL','SERVER',true,false),
 ('trace_measure','Medir en el trazo','VISUAL','SERVER',true,false),
 ('branched_clinical','Caso clínico','VISUAL','SERVER',true,false),
 ('drag_classify','Clasificar','ESSENTIAL','SERVER',true,true),
 ('mark_words','Marcar palabras','ESSENTIAL','SERVER',true,true),
 ('crossword','Crucigrama','ESSENTIAL','SERVER',true,true),
 ('wordsearch','Sopa de letras','ESSENTIAL','SERVER',true,true),
 ('memory_pairs','Memoria de conceptos','ESSENTIAL','SERVER',false,true),
 ('recall_cards','Tarjetas que vuelven','ESSENTIAL','SERVER',false,true),
 ('time_attack','Contrarreloj','ESSENTIAL','SERVER',false,false),
 ('branched_story','Decisiones con consecuencias','VISUAL','SERVER',false,false),
 ('paused_scene','Escena con pausas','VISUAL','SERVER',false,false),
 ('compare_slider','Antes y después','VISUAL','SERVER',true,false),
 ('timeline','Línea del tiempo','ESSENTIAL','SERVER',true,true),
 ('build_chart','Armar el gráfico','VISUAL','SERVER',true,true),
 ('speak','Hablar','VOICE','SERVER',false,true),
 ('quantity','Número con unidad','COMPUTE','SERVER',true,true),
 ('multi_stage','Problema por etapas','COMPUTE','SERVER',true,true),
 ('multi_part','Problema con incisos','COMPUTE','SYMPY',true,true),
 ('param_single','Opciones con errores típicos','COMPUTE','SERVER',true,true),
 ('matrix','Matriz','COMPUTE','SERVER',true,false),
 ('value_set','Raíces y números complejos','COMPUTE','SERVER',true,false),
 ('match_chart','Relacionar con gráficos','VISUAL','SERVER',true,false),
 ('param_tf','Verdadero o falso con caso','COMPUTE','SERVER',true,false),
 ('diagram_draw','Dibujar el diagrama','VISUAL','SERVER',true,false),
 ('surface_3d','Superficie en 3D','VISUAL','SERVER',true,false),
 ('worked_solution','Desarrollo paso a paso','VOICE','TEACHER',true,true),
 ('parametric_num','Numérica con variables','COMPUTE','SERVER',true,true),
 ('image_overlay','Imagen con capas','VISUAL','SERVER',true,false),
 ('equation_builder','Armar una expresión','COMPUTE','SYMPY',true,false);

RESET ROLE; SET ROLE nexo_owner;
GRANT INSERT, UPDATE ON plans, tenants TO nexo_platform;
RESET ROLE; SET ROLE nexo_platform;

WITH p AS (INSERT INTO plans (id, name, price, currency, billing_months, max_students, status) VALUES
 (gen_random_uuid(),'Inicial',290,'PEN',1,150,'ACTIVE'),
 (gen_random_uuid(),'Profesional',590,'PEN',1,400,'ACTIVE'),
 (gen_random_uuid(),'Business',1190,'PEN',1,1000,'ACTIVE'),
 (gen_random_uuid(),'Enterprise',2400,'PEN',1,NULL,'ACTIVE')
 RETURNING id, name)
INSERT INTO plan_entitlements (plan_id, code, max_complexity_level, max_concurrent_exam_takers, ai_tutor_monthly_quota, ai_authoring_monthly_quota, photo_review_monthly_quota, modules)
SELECT p.id, v.code, v.lvl, v.conc, v.tut, v.aut, v.pho, v.mods::jsonb FROM p JOIN (VALUES
 ('Inicial','INICIAL',3,50,0,0,0,'{"importer":true,"gradebook":true}'),
 ('Profesional','PROFESIONAL',4,100,0,0,0,'{"importer":true,"gradebook":true,"mock_exams":true,"parents_portal":true,"live_arena":true,"analytics":true}'),
 ('Business','BUSINESS',4,200,3000,500,200,'{"importer":true,"gradebook":true,"mock_exams":true,"parents_portal":true,"live_arena":true,"analytics":true,"moodle":true,"scorm":true}'),
 ('Enterprise','ENTERPRISE',5,500,10000,3000,500,'{"importer":true,"gradebook":true,"mock_exams":true,"parents_portal":true,"live_arena":true,"analytics":true,"moodle":true,"scorm":true,"clinical":true,"white_label":true}')) v(name,code,lvl,conc,tut,aut,pho,mods) ON v.name = p.name;

INSERT INTO plan_cost_categories (plan_id, category)
SELECT e.plan_id, c.category FROM plan_entitlements e JOIN (VALUES
 ('INICIAL','ESSENTIAL'),('INICIAL','VISUAL'),
 ('PROFESIONAL','ESSENTIAL'),('PROFESIONAL','VISUAL'),('PROFESIONAL','COMPUTE'),('PROFESIONAL','VOICE'),
 ('BUSINESS','ESSENTIAL'),('BUSINESS','VISUAL'),('BUSINESS','COMPUTE'),('BUSINESS','VOICE'),('BUSINESS','AI'),
 ('ENTERPRISE','ESSENTIAL'),('ENTERPRISE','VISUAL'),('ENTERPRISE','COMPUTE'),('ENTERPRISE','VOICE'),('ENTERPRISE','AI')) c(code,category) ON c.code = e.code;

-- Academia propia, opcional (docs/22 §1): una institución más, con la plantilla Academia. Si no la usarás, déjala suspendida.
INSERT INTO tenants (id, name, slug, status) VALUES ('00000000-0000-0000-0000-000000000001','Portal abierto','publico','ACTIVE');
INSERT INTO tenant_profiles (tenant_id, segment) VALUES ('00000000-0000-0000-0000-000000000001','B2C_PUBLIC');
INSERT INTO learner_plans (tenant_id, code, name, price_monthly, max_complexity_level, daily_question_limit, max_active_path_topics, ai_tutor_monthly_quota, photo_review_monthly_quota, source_pages_monthly_quota) VALUES
 ('00000000-0000-0000-0000-000000000001','GRATIS','Gratuito',0,2,15,3,0,0,0),
 ('00000000-0000-0000-0000-000000000001','ESCOLAR','Escolar',15,3,NULL,NULL,0,10,50),
 ('00000000-0000-0000-0000-000000000001','PRE','Preuniversitario',25,4,NULL,NULL,100,20,100),
 ('00000000-0000-0000-0000-000000000001','UNIVERSIDAD','Universitario',39,5,NULL,NULL,300,40,200);

RESET ROLE;
