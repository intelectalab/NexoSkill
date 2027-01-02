<?php

declare(strict_types=1);

namespace Tests\Support;

use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Una institución completa, con datos en las tablas delicadas. La carga la conexión de plataforma. */
final class World
{
    /** @var array<string, string> */
    public array $id = [];

    public string $slug;

    public function __construct()
    {
        $this->platform()->transaction($this->build(...));
        $this->leads();
        $this->sales();
    }

    private function build(): void
    {
        // Los disparadores miran el rol, también cuando escribe la conexión de plataforma
        $this->platform()->select("select set_config('app.user_role', 'SYSTEM', true)");
        $this->slug = 'inst-'.Str::lower(Str::random(10));
        $t = $this->id['tenant'] = (string) Str::uuid();
        DB::connection('pgsql_platform')->table('tenants')->insert(['id' => $t, 'name' => "Institución {$this->slug}", 'slug' => $this->slug]);
        $this->add('tenant_settings', null, []);

        foreach (['ana' => 'STUDENT', 'beto' => 'STUDENT', 'docente' => 'TEACHER', 'admin' => 'COORDINATOR', 'madre' => 'PARENT'] as $name => $base) {
            $this->add('users', $name, ['email' => "$name@ejemplo.test", 'first_name' => ucfirst($name), 'last_name' => 'Prueba']);
            $this->add('roles', "rol_$name", ['name' => "Rol $name", 'base_role' => $base]);
            $this->add('user_roles', null, ['user_id' => $this->id[$name], 'role_id' => $this->id["rol_$name"]]);
            $this->add('user_credentials', null, ['user_id' => $this->id[$name], 'password_hash' => 'x']);
            $this->add('auth_tokens', null, ['user_id' => $this->id[$name], 'purpose' => 'INVITATION', 'token_hash' => hash('sha256', Str::random()), 'expires_at' => now()->addDay()]);
            $base === 'STUDENT' && $this->add('student_months', null, ['user_id' => $this->id[$name], 'month' => '2027-01-01']);
            $name === 'ana' && $this->add('student_months_gone', null, ['month' => '2026-12-01', 'people' => 1]);
            $this->add('notifications', null, ['user_id' => $this->id[$name], 'channel' => 'IN_APP', 'template_code' => 'x', 'dedupe_key' => 'x']);
        }

        $this->add('guardian_links', null, ['guardian_user_id' => $this->id['madre'], 'student_user_id' => $this->id['ana'], 'relationship' => 'MADRE', 'verified_at' => now()]);
        $this->add('consents', null, ['subject_user_id' => $this->id['ana'], 'granted_by_user_id' => $this->id['admin'], 'guardian_name' => 'Madre', 'guardian_relationship' => 'MADRE', 'guardian_document' => '1', 'purpose' => 'MINOR_PROCESSING', 'document_version' => '1', 'verification_method' => 'INSTITUTION_SIGNED']);
        $this->add('audit_events', null, ['actor_user_id' => $this->id['admin'], 'action' => 'x']);
        $this->add('outbox_events', null, ['topic' => 'mail.x', 'dedupe_key' => 'igual-en-todas', 'payload' => '{}']);
        $this->add('files', 'archivo', ['purpose' => 'exam_work', 'disk' => 's3', 'path' => 'x', 'original_name' => 'x.pdf', 'mime_type' => 'application/pdf', 'size_bytes' => 9, 'checksum' => str_repeat('0', 64), 'uploaded_by' => $this->id['ana']]);
        $this->add('file_annotations', null, ['file_id' => $this->id['archivo'], 'alt_text' => 'x', 'author' => 'x', 'license' => 'OWN', 'source' => 'x', 'ratio' => 1]);
        $this->add('announcements', 'aviso', ['title' => 'Aviso', 'body' => 'x', 'author_id' => $this->id['admin']]);
        $this->add('announcement_closed', null, ['announcement_id' => $this->id['aviso'], 'user_id' => $this->id['ana']]);

        // Curso con Ana matriculada; Beto está en la institución, pero no en el curso
        $this->add('courses', 'curso', ['title' => 'Matemática', 'status' => 'PUBLISHED']);
        $this->add('course_categories', 'categoria', ['name' => 'Matemática']);
        $this->add('course_sections', 'unidad', ['course_id' => $this->id['curso'], 'title' => 'Unidad 1']);
        $this->add('course_editions', 'seccion', ['course_id' => $this->id['curso'], 'name' => 'A', 'period' => '2027-I']);
        $this->add('enrollments', 'matricula', ['course_id' => $this->id['curso'], 'student_id' => $this->id['ana'], 'edition_id' => $this->id['seccion']]);
        $this->add('course_resources', 'libro', ['course_id' => $this->id['curso'], 'section_id' => $this->id['unidad'], 'type' => 'BOOK', 'title' => 'Libro']);
        $this->add('book_pages', null, ['resource_id' => $this->id['libro'], 'position' => 1, 'title' => 'Página', 'body_text' => 'x']);
        $this->add('resource_files', null, ['resource_id' => $this->id['libro'], 'file_id' => $this->id['archivo']]);
        $this->add('course_item_rules', 'regla', ['course_id' => $this->id['curso'], 'resource_id' => $this->id['libro']]);
        $this->add('course_versions', 'version_curso', ['course_id' => $this->id['curso'], 'number' => 1, 'snapshot' => '{}', 'published_by' => $this->id['docente']]);
        $this->add('course_version_files', null, ['version_id' => $this->id['version_curso'], 'course_id' => $this->id['curso'], 'item_id' => $this->id['libro'], 'file_id' => $this->id['archivo']]);
        $this->add('enrollment_progress', null, ['enrollment_id' => $this->id['matricula'], 'course_id' => $this->id['curso'], 'user_id' => $this->id['ana'], 'item_id' => $this->id['libro']]);
        $this->add('learning_paths', 'ruta', ['name' => 'Ciencias']);
        $this->add('learning_path_courses', null, ['path_id' => $this->id['ruta'], 'course_id' => $this->id['curso'], 'position' => 1]);
        $this->add('org_areas', 'area_org', ['name' => 'Operaciones', 'responsible_user_id' => $this->id['docente']]);
        $this->add('org_area_members', null, ['area_id' => $this->id['area_org'], 'user_id' => $this->id['ana']]);
        $this->add('org_assignments', null, ['course_id' => $this->id['curso'], 'area_id' => $this->id['area_org'], 'assigned_on' => '2026-12-21', 'due_on' => '2027-01-20', 'renew_months' => 12]);
        $this->add('course_waitlist', null, ['course_id' => $this->id['curso'], 'student_id' => $this->id['ana'], 'enters_alone' => true]);
        $this->add('groups', 'grupo', ['name' => '4.º A']);
        $this->add('group_members', null, ['group_id' => $this->id['grupo'], 'user_id' => $this->id['ana']]);
        $this->add('kid_game_tasks', null, ['group_id' => $this->id['grupo'], 'world' => 'num', 'stop' => 1, 'due_on' => '2026-12-31', 'created_by' => $this->id['docente']]);
        $this->add('classroom_doors', null, ['group_id' => $this->id['grupo'], 'opened_by' => $this->id['docente'], 'token_hash' => hash('sha256', Str::random()), 'token_expires_at' => now()->addMinute(), 'closes_at' => now()->addHour()]);
        $this->add('kid_devices', null, ['student_id' => $this->id['ana'], 'invited_by' => $this->id['docente'], 'token_hash' => hash('sha256', Str::random()), 'expires_at' => now()->addHour()]);
        $this->add('course_groups', null, ['course_id' => $this->id['curso'], 'group_id' => $this->id['grupo']]);

        foreach (['tarea' => 'TASK', 'cuestionario' => 'QUIZ', 'foro' => 'FORUM', 'muro' => 'WALL', 'eleccion' => 'CHOICE', 'encuesta' => 'SURVEY', 'glosario' => 'GLOSSARY', 'video' => 'VIDEO', 'clase' => 'LIVE'] as $name => $type) {
            $this->add('course_activities', $name, ['course_id' => $this->id['curso'], 'section_id' => $this->id['unidad'], 'type' => $type, 'title' => $name]);
        }

        $inCourse = ['course_id' => $this->id['curso']];
        $this->add('tasks', null, ['id' => $this->id['tarea'], 'activity_id' => $this->id['tarea']]);
        $this->add('task_files', null, ['task_id' => $this->id['tarea'], 'file_id' => $this->id['archivo']]);
        $this->add('task_teams', 'equipo', ['task_id' => $this->id['tarea'], 'name' => 'Grupo 1']);
        $this->add('task_team_members', null, ['task_id' => $this->id['tarea'], 'team_id' => $this->id['equipo'], 'student_id' => $this->id['ana']]);
        $this->add('task_extensions', null, ['task_id' => $this->id['tarea'], 'student_id' => $this->id['ana'], 'due_at' => now()->addDay(), 'created_by' => $this->id['docente']]);
        $this->add('task_submissions', 'entrega', [...$inCourse, 'enrollment_id' => $this->id['matricula'], 'student_id' => $this->id['ana'], 'activity_id' => $this->id['tarea']]);
        $this->add('task_submission_files', null, ['task_submission_id' => $this->id['entrega'], 'file_id' => $this->id['archivo'], 'user_id' => $this->id['ana']]);
        $this->add('forum_topics', 'tema_foro', [...$inCourse, 'activity_id' => $this->id['foro'], 'author_id' => $this->id['ana'], 'body' => 'Hola']);
        $this->add('forum_posts', null, [...$inCourse, 'topic_id' => $this->id['tema_foro'], 'author_id' => $this->id['ana'], 'body' => 'Hola']);
        $this->add('forum_grades', null, [...$inCourse, 'activity_id' => $this->id['foro'], 'student_id' => $this->id['ana'], 'percent' => 80, 'graded_by' => $this->id['docente']]);
        $this->add('forum_likes', null, [...$inCourse, 'topic_id' => $this->id['tema_foro'], 'user_id' => $this->id['ana']]);
        $this->add('post_files', null, [...$inCourse, 'topic_id' => $this->id['tema_foro'], 'file_id' => $this->id['archivo'], 'author_id' => $this->id['ana']]);
        $this->add('glossary_entries', null, [...$inCourse, 'activity_id' => $this->id['glosario'], 'author_id' => $this->id['ana'], 'term' => 'Fracción', 'meaning' => 'x']);
        $this->add('activity_sharing', null, [...$inCourse, 'activity_id' => $this->id['muro']]);
        $this->add('survey_participants', null, [...$inCourse, 'activity_id' => $this->id['encuesta'], 'user_id' => $this->id['ana']]);
        $this->add('survey_responses', null, [...$inCourse, 'activity_id' => $this->id['encuesta'], 'answers_json' => '{}']);
        $this->add('video_progress', null, [...$inCourse, 'activity_id' => $this->id['video'], 'user_id' => $this->id['ana']]);
        $this->add('wall_posts', 'publicacion', [...$inCourse, 'activity_id' => $this->id['muro'], 'author_id' => $this->id['ana'], 'body' => 'Hola']);
        $this->add('choice_options', 'opcion', [...$inCourse, 'activity_id' => $this->id['eleccion'], 'position' => 1, 'label' => 'Sí', 'capacity' => 1]);
        $this->add('wall_likes', null, [...$inCourse, 'post_id' => $this->id['publicacion'], 'author_id' => $this->id['ana']]);
        $this->add('item_comments', null, [...$inCourse, 'item_id' => $this->id['muro'], 'wall_post_id' => $this->id['publicacion'], 'author_id' => $this->id['ana'], 'body' => 'Hola']);
        $this->add('survey_files', null, [...$inCourse, 'activity_id' => $this->id['encuesta'], 'file_id' => $this->id['archivo']]);
        $this->add('class_sessions', 'sala', [...$inCourse, 'activity_id' => $this->id['clase'], 'starts_at' => now(), 'duration_minutes' => 60, 'provider' => 'MEET', 'join_url' => 'https://meet.google.com/x']);
        $this->add('class_session_joins', null, ['class_session_id' => $this->id['sala'], 'user_id' => $this->id['ana']]);
        $this->add('lti_keys', null, ['public_jwk' => '{}', 'private_enc' => 'x']);
        $this->add('lti_platforms', 'moodle', ['name' => 'x', 'issuer' => 'https://aula.test', 'client_id' => 'x', 'auth_url' => 'x', 'token_url' => 'x', 'jwks_url' => 'x', 'created_by' => $this->id['admin']]);
        $this->add('lti_registrations', null, ['token_hash' => hash('sha256', Str::random()), 'expires_at' => now()->addDay(), 'created_by' => $this->id['admin']]);
        $this->add('lti_people', null, ['platform_id' => $this->id['moodle'], 'subject' => '1', 'user_id' => $this->id['ana']]);
        $this->add('lti_links', 'enlace_moodle', ['platform_id' => $this->id['moodle'], 'course_id' => $this->id['curso'], 'item_id' => (string) Str::uuid(), 'created_by' => $this->id['docente']]);
        $this->add('lti_seats', null, ['link_id' => $this->id['enlace_moodle'], 'user_id' => $this->id['ana'], 'placement' => '1']);
        $this->add('scorm_packages', 'paquete', ['course_id' => $this->id['curso'], 'file_id' => $this->id['archivo'], 'directory' => (string) Str::uuid(), 'uploaded_by' => $this->id['docente']]);
        $this->add('scorm_attempts', null, [...$inCourse, 'activity_id' => $this->id['video'], 'package_id' => $this->id['paquete'], 'student_id' => $this->id['ana'], 'number' => 1]);
        $this->add('qtype_sites', 'plugin', ['origin' => 'https://aula.test', 'key_id' => Str::random(16), 'secret_enc' => 'x', 'created_by' => $this->id['admin']]);
        $this->add('lti_tools', 'herramienta', ['name' => 'x', 'login_url' => 'x', 'launch_url' => 'x', 'created_by' => $this->id['admin']]);
        $this->add('lti_tool_people', null, ['tool_id' => $this->id['herramienta'], 'user_id' => $this->id['ana']]);
        $this->add('lti_tool_results', null, [...$inCourse, 'activity_id' => $this->id['video'], 'student_id' => $this->id['ana'], 'tool_id' => $this->id['herramienta']]);
        $this->add('attendance_sheets', 'lista', [...$inCourse, 'held_on' => '2026-12-21', 'taken_by' => $this->id['docente']]);
        $this->add('attendance_marks', null, [...$inCourse, 'sheet_id' => $this->id['lista'], 'student_id' => $this->id['ana'], 'status' => 'PRESENT']);
        $this->add('attendance_seeds', null, [...$inCourse, 'sheet_id' => $this->id['lista'], 'seed_enc' => 'x']);
        $this->add('student_cards', 'carne', ['student_id' => $this->id['ana'], 'code' => Str::upper(Str::random(10)), 'issued_by' => $this->id['admin']]);
        $this->add('certificate_templates', 'plantilla', ['name' => 'Del curso', 'title' => 'Certificado', 'body' => 'por terminar', 'color' => '#33415c']);
        $this->add('certificate_settings', 'ajuste_certificado', [...$inCourse, 'is_enabled' => true, 'template_id' => $this->id['plantilla']]);
        $this->add('reminder_rules', null, ['kind' => 'DUE']);
        $plan = $this->platform()->table('plans')->where('code', 'PROFESIONAL')->first();
        $team = platformAdmin()->id;
        $this->add('tenant_subscriptions', null, ['plan_id' => $plan->id, 'plan_name' => $plan->name, 'is_trial' => false, 'started_on' => '2026-01-01', 'limits_json' => json_encode($this->platform()->table('plan_limits')->where('plan_id', $plan->id)->pluck('value', 'key'))]);
        $this->add('tenant_limit_overrides', null, ['key' => 'STUDENTS', 'value' => 900, 'reason' => 'x', 'created_by' => $team]);
        $this->add('tenant_payments', null, ['plan_name' => $plan->name, 'kind' => 'RENEW', 'amount' => 1, 'method' => 'YAPE', 'reference' => (string) Str::uuid(), 'paid_on' => '2026-01-01', 'covers_from' => '2026-01-01', 'covers_to' => '2026-01-31', 'before_json' => '{}', 'created_by' => $team]);
        $this->add('ai_credit_purchases', null, ['credits' => 100, 'amount' => 29, 'valid_months' => 12]);
        $this->add('ai_credit_lots', 'lote', ['source' => 'GIFT', 'credits' => 100, 'remaining' => 95, 'reason' => 'x', 'expires_at' => now()->addYear()]);
        $this->add('ai_jobs', 'pedido_ia', ['user_id' => $this->id['docente'], 'request_key' => (string) Str::uuid(), 'purpose' => 'QUESTIONS', 'description' => 'x', 'items_json' => '{"QUESTION":5}', 'tariff_json' => '{"QUESTION":1}', 'is_free' => true, 'reserved' => 5]);
        $this->add('ai_course_drafts', 'curso_ia', ['user_id' => $this->id['docente'], 'title' => 'x', 'brief_json' => '{}']);
        $this->add('ai_course_draft_topics', null, ['draft_id' => $this->id['curso_ia'], 'position' => 1, 'title' => 'x']);
        $this->add('ai_review_items', null, ['course_id' => $this->id['curso'], 'section_id' => $this->id['unidad'], 'kind' => 'LESSON', 'title' => 'x', 'content_json' => '{"text":"x"}', 'position' => 1]);
        $this->add('ai_credit_entries', null, ['lot_id' => $this->id['lote'], 'job_id' => $this->id['pedido_ia'], 'delta' => -5]);
        $this->add('ai_usage', null, ['job_id' => $this->id['pedido_ia'], 'task' => 'WRITE', 'model' => 'x', 'prompt_version' => 1, 'input_tokens' => 1, 'output_tokens' => 1, 'cost_usd' => 0.01]);
        $this->add('ai_credit_settings', null, ['low_balance' => 20]);
        $this->add('ai_own_keys', null, ['secret_enc' => 'x', 'secret_last' => 'x']);
        $this->add('ai_chat_turns', null, ['user_id' => $this->id['ana'], 'course_id' => $this->id['curso'], 'for_staff' => false, 'job_id' => $this->id['pedido_ia'], 'asked_enc' => 'x']);
        $this->add('ai_word_lists', null, ['course_id' => $this->id['curso'], 'words_json' => '["x"]']);
        $this->add('ai_guard_settings', null, ['chat_on' => true]);
        $this->add('ai_risk_alerts', null, ['user_id' => $this->id['ana'], 'course_id' => $this->id['curso'], 'told' => '{'.$this->id['admin'].'}']);
        $this->add('ai_credit_requests', null, ['user_id' => $this->id['docente'], 'needed' => 5]);
        $this->add('automatic_mails', null, ['kind' => 'GRADE', 'is_on' => false]);
        $this->add('certificates', 'certificado', [...$inCourse, 'student_id' => $this->id['ana'], 'code' => 'AAAA-BBBB-CCCC', 'student_name' => 'Ana Prueba', 'course_title' => 'Matemática', 'institution_name' => 'x']);
        $this->add('announcements', null, [...$inCourse, 'title' => 'Del curso', 'body' => 'x', 'author_id' => $this->id['docente']]);
        $this->add('calendar_events', null, ['title' => 'Mío', 'audience' => 'PERSONAL', 'starts_at' => now(), 'created_by' => $this->id['ana']]);
        $this->add('calendar_events', null, [...$inCourse, 'title' => 'Del curso', 'audience' => 'COURSE', 'starts_at' => now(), 'created_by' => $this->id['docente']]);
        $this->add('calendar_links', null, ['user_id' => $this->id['ana'], 'token_hash' => hash('sha256', 'ana'.$this->id['tenant']), 'token_encrypted' => 'x']);
        $this->add('support_areas', 'area', ['name' => 'Técnica']);
        $this->add('support_area_people', null, ['area_id' => $this->id['area'], 'person_id' => $this->id['docente']]);
        $this->add('support_holidays', null, ['day' => '2027-07-28', 'name' => 'Fiestas Patrias']);
        $this->add('support_replies', null, ['title' => 'Saludo', 'body' => 'Hola']);
        $this->add('support_tickets', 'consulta', ['scope' => 'PLATFORM', 'author_id' => $this->id['admin'], 'subject' => 'x', 'topic' => 'OTHER', 'number' => random_int(100000, 2000000000)]);
        $this->add('support_visits', null, ['ticket_id' => $this->id['consulta'], 'asked_by' => $team, 'asked_name' => 'Diego', 'reason' => 'x']);
        $this->add('notification_preferences', null, ['user_id' => $this->id['ana'], 'channel' => 'EMAIL', 'is_enabled' => false]);
        $this->add('grade_groups', null, [...$inCourse, 'name' => 'Prácticas', 'weight' => 40]);
        $this->add('gradebook_overrides', null, [...$inCourse, 'activity_id' => $this->id['tarea'], 'student_id' => $this->id['ana'], 'percent' => 80, 'reason' => 'x', 'created_by' => $this->id['docente']]);

        // Lo de la cuenta personal de un docente: la base solo deja repartir enlaces de invitado desde una
        $this->platform()->table('tenants')->where('id', $t)->update(['kind' => 'TEACHER', 'listed' => false]);
        $this->add('guest_links', 'enlace', [...$inCourse, 'token_hash' => hash('sha256', Str::random()), 'token_enc' => 'x', 'max_guests' => 30, 'closes_at' => now()->addDays(10), 'created_by' => $this->id['docente']]);
        $this->platform()->table('tenants')->where('id', $t)->update(['kind' => 'INSTITUTION', 'listed' => true]);
        $this->add('guests', null, ['user_id' => $this->id['beto'], 'link_id' => $this->id['enlace'], 'nickname' => 'Tigre', 'session_hash' => hash('sha256', Str::random())]);
        $this->add('teacher_presentations', null, [...$inCourse, 'token_hash' => hash('sha256', Str::random()), 'token_enc' => 'x', 'institution' => 'Instituto del Sur', 'summary_json' => '{}', 'created_by' => $this->id['docente'], 'expires_at' => now()->addDays(60)]);
        $this->add('signup_requests', null, ['kind' => 'INSTITUTION', 'email' => "{$this->slug}@ejemplo.test", 'data_json' => '{}', 'token_hash' => hash('sha256', Str::random()), 'terms_version' => 'x', 'expires_at' => now()->addDay()]);

        // Banco con una pregunta publicada y un intento de cada alumno
        $this->add('question_banks', 'banco', ['title' => 'Banco', 'status' => 'PUBLISHED']);
        $this->add('question_readings', null, ['bank_id' => $this->id['banco'], 'user_id' => $this->id['docente'], 'batch_id' => (string) Str::uuid(), 'batch_size' => 1, 'name' => 'x.txt', 'extension' => 'txt']);
        $this->add('skills', 'tema', ['bank_id' => $this->id['banco'], 'unit_title' => 'U', 'title' => 'Fracciones', 'concept_text' => 'x', 'complexity_level' => 1]);
        $this->add('question_imports', 'importacion', ['bank_id' => $this->id['banco'], 'name' => 'Banco.xml']);
        $this->add('questions', 'pregunta', ['skill_id' => $this->id['tema'], 'complexity_level' => 1]);
        $this->add('question_versions', 'version', ['question_id' => $this->id['pregunta'], 'version_number' => 1, 'kind' => 'single', 'prompt_json' => '{}']);
        $this->add('question_version_secrets', null, ['question_version_id' => $this->id['version'], 'answer_key_json' => '{"correct":"c"}', 'explanation_text' => 'x']);
        $this->platform()->table('question_versions')->where('id', $this->id['version'])->update(['is_frozen' => true]);
        $this->add('question_styles', 'estilo', ['name' => 'Aniversario', 'base' => 'NEON', 'paint_json' => '{}', 'created_by' => $this->id['docente']]);
        $this->add('live_games', 'partida', ['course_id' => $this->id['curso'], 'host_id' => $this->id['docente'], 'code' => '123456', 'title' => 'Partida', 'seconds' => 20]);
        $this->add('live_game_questions', 'pregunta_partida', ['game_id' => $this->id['partida'], 'position' => 1, 'question_version_id' => $this->id['version'], 'seed' => 1]);
        $this->add('live_game_players', null, ['game_id' => $this->id['partida'], 'user_id' => $this->id['ana']]);
        $this->add('live_game_answers', null, ['game_id' => $this->id['partida'], 'question_id' => $this->id['pregunta_partida'], 'user_id' => $this->id['ana'], 'response_json' => '{}', 'fraction' => 1, 'spent_ms' => 900, 'points' => 900]);
        $this->add('game_runs', 'partida_programada', ['course_id' => $this->id['curso'], 'activity_id' => $this->id['foro'], 'user_id' => $this->id['ana'], 'total' => 1, 'seconds' => 20, 'opens_ms' => 1, 'closes_ms' => 2]);
        $this->add('game_run_questions', null, ['run_id' => $this->id['partida_programada'], 'position' => 1, 'question_version_id' => $this->id['version'], 'seed' => 1]);
        $this->platform()->table('questions')->where('id', $this->id['pregunta'])->update(['current_version_id' => $this->id['version'], 'status' => 'PUBLISHED']);
        $this->add('course_bank_questions', null, ['course_id' => $this->id['curso'], 'question_id' => $this->id['pregunta']]);
        $this->add('course_resources', 'actividad', ['course_id' => $this->id['curso'], 'section_id' => $this->id['unidad'], 'type' => 'ACTIVITY', 'title' => 'Actividad']);
        $this->add('resource_questions', null, ['resource_id' => $this->id['actividad'], 'question_id' => $this->id['pregunta'], 'position' => 1]);
        $this->add('assessments', 'examen', ['bank_id' => $this->id['banco'], 'title' => 'Examen', 'mode' => 'EXAM', 'complexity_level' => 1, 'status' => 'PUBLISHED']);
        $this->add('assessment_access', null, ['assessment_id' => $this->id['examen'], 'max_exits' => 3]);
        $this->add('assessment_exceptions', null, ['assessment_id' => $this->id['examen'], 'student_id' => $this->id['ana'], 'extra_percent' => 25, 'created_by' => $this->id['docente']]);
        $this->add('assessment_items', null, ['assessment_id' => $this->id['examen'], 'position' => 1, 'question_id' => $this->id['pregunta']]);

        $this->add('badges', 'insignia', ['name' => 'Fracciones', 'drawing' => 'medal', 'color' => 1]);
        $this->add('challenges', 'reto', ['title' => 'Reto', 'level' => 1, 'question_count' => 3, 'goal_percent' => 80, 'points' => 50, 'badge_id' => $this->id['insignia'], 'created_by' => $this->id['docente']]);
        $this->add('challenge_skills', null, ['challenge_id' => $this->id['reto'], 'skill_id' => $this->id['tema']]);

        $this->add('mock_exams', 'simulacro', ['course_id' => $this->id['curso'], 'title' => 'Simulacro', 'minutes' => 30, 'created_by' => $this->id['docente']]);
        $this->add('mock_exam_areas', 'area', ['mock_exam_id' => $this->id['simulacro'], 'position' => 1, 'name' => 'Aritmética', 'question_count' => 3, 'points' => 1]);
        $this->add('mock_area_topics', null, ['area_id' => $this->id['area'], 'skill_id' => $this->id['tema']]);
        $this->add('mock_area_questions', null, ['area_id' => $this->id['area'], 'question_id' => $this->id['pregunta'], 'position' => 1]);

        foreach (['ana', 'beto'] as $student) {
            $user = ['user_id' => $this->id[$student]];
            $this->add('submissions', "intento_$student", [...$user, 'mode' => 'EXAM', 'assessment_id' => $this->id['examen'], 'status' => 'FINISHED', 'finished_at' => now(), 'grade_percent' => 70]);
            $this->add('exam_events', null, ['submission_id' => $this->id["intento_$student"], 'kind' => 'LEFT']);
            $this->add('grade_overrides', null, ['submission_id' => $this->id["intento_$student"], 'previous_percent' => 60, 'new_percent' => 70, 'reason' => 'x', 'created_by' => $this->id['docente']]);
            $this->add('submission_items', "item_$student", [...$user, 'submission_id' => $this->id["intento_$student"], 'position' => 1, 'question_version_id' => $this->id['version'], 'max_points' => 1]);
            $this->add('submission_answers', null, [...$user, 'submission_item_id' => $this->id["item_$student"], 'attempt_number' => 1, 'response_json' => '{}', 'is_correct' => true, 'points_obtained' => 1, 'idempotency_key' => (string) Str::uuid(), 'request_hash' => 'x', 'response_body' => '{}']);
            $this->add('game_states', null, ['submission_item_id' => $this->id["item_$student"], 'state_json' => '{}']);
            $this->add('manual_reviews', null, [...$user, 'submission_item_id' => $this->id["item_$student"], 'criteria_json' => '[]']);
            $this->add('learner_path_choices', null, [...$user, 'path_id' => $this->id['ruta']]);
            $this->add('skill_mastery', null, [...$user, 'skill_id' => $this->id['tema'], 'level' => 1]);
            $this->add('student_path_items', null, [...$user, 'skill_id' => $this->id['tema']]);
            $this->add('error_notebook_entries', null, [...$user, 'question_id' => $this->id['pregunta'], 'last_wrong_item_id' => $this->id["item_$student"]]);
            $this->add('user_badges', null, [...$user, 'badge_id' => $this->id['insignia']]);
            $this->add('reward_points', null, [...$user, 'source' => 'CHALLENGE', 'source_key' => $this->id['reto'], 'points' => 50]);
            $this->add('section_passes', null, [...$user, 'section_id' => $this->id['unidad']]);
            $this->add('placement_results', null, [...$user, 'category' => 'Matemática', 'submission_id' => $this->id["intento_$student"]]);
            $this->add('daily_activity', null, [...$user, 'activity_date' => '2026-12-21']);
            $this->add('kid_game_results', null, [...$user, 'age_group' => 0, 'world' => 'num', 'stop' => 1, 'stars' => 3, 'sticker' => 'cat']);
            $this->add('kid_play_days', null, [...$user, 'played_on' => '2026-12-21']);
            $this->add('kid_limits', null, [...$user, 'minutes' => 30]);
            $this->add('visit_hours', null, [...$user, 'visited_on' => '2026-12-21', 'hour' => 19]);
            $this->add('panel_layouts', null, [...$user, 'blocks_json' => '[]']);
        }
    }

    /** Los prospectos de una institución, que ni NexoSkill ve: los escribe quien la administra. */
    private function leads(): void
    {
        DB::transaction(function (): void {
            DB::select("select set_config('app.tenant_id', ?, true), set_config('app.user_id', ?, true), set_config('app.user_role', 'COORDINATOR', true)", [$this->id['tenant'], $this->id['admin']]);
            $add = function (string $table, ?string $name, array $row): void {
                if ($name !== null) {
                    $row['id'] = $this->id[$name] = (string) Str::uuid();
                }
                DB::table($table)->insert(['tenant_id' => $this->id['tenant'], ...$row]);
            };
            $add('web_pages', null, ['draft_json' => '{"sections":[]}']);
            $add('web_designs', null, ['kind' => 'PAGE', 'name' => 'Verano', 'body_json' => '{"sections":[]}']);
            $add('web_page_versions', null, ['number' => 1, 'body_json' => '{"sections":[]}']);
            $add('sales_leads_stages', 'etapa', ['name' => 'Nuevo', 'kind' => 'NEW']);
            $add('sales_leads', 'interesado', ['name' => 'Rocío', 'first_name' => 'Rocío', 'phone' => '999', 'source' => 'WEB', 'stage_id' => $this->id['etapa'], 'owner_id' => $this->id['docente']]);
            $add('own_fields', 'dato_propio', ['about' => 'PERSON', 'name' => 'Sede']);
            $add('own_values', null, ['field_id' => $this->id['dato_propio'], 'user_id' => $this->id['ana'], 'value' => 'Norte']);
            $add('own_choice_categories', null, ['field_id' => $this->id['dato_propio'], 'choice' => 'Ciencias', 'category_id' => $this->id['categoria']]);
            $add('popups', null, ['title' => 'Ciclo de verano', 'kind' => 'IMAGE_TEXT', 'body' => 'x', 'position' => 'CENTER', 'course_id' => $this->id['curso'], 'created_by' => $this->id['admin']]);
            $add('sales_leads_notes', null, ['lead_id' => $this->id['interesado'], 'author' => 'x', 'body' => 'x']);
            $add('sales_leads_tasks', null, ['lead_id' => $this->id['interesado'], 'title' => 'Llamar', 'due_on' => '2026-12-21']);
            $add('sales_leads_contacts', null, ['lead_id' => $this->id['interesado'], 'name' => 'Rosa']);
            $add('sales_leads_proposals', null, ['lead_id' => $this->id['interesado'], 'title' => 'Plan', 'sent_on' => '2026-12-21']);
            $add('sales_leads_moves', null, ['lead_id' => $this->id['interesado'], 'stage_id' => $this->id['etapa']]);
            $this->id['envio'] = (string) Str::uuid();
            $add('sales_leads_sends', null, ['id' => $this->id['envio'], 'name' => 'AutoCAD', 'channel' => 'EMAIL', 'filters_json' => '{}', 'author' => 'Ana']);
            $add('sales_leads_sent', null, ['send_id' => $this->id['envio'], 'lead_id' => $this->id['interesado'], 'to_text' => 'a@ejemplo.test']);
            $add('sales_leads_views', null, ['owner_id' => $this->id['admin'], 'name' => 'x', 'filters_json' => '{}']);
        });
    }

    /** Lo que vende y cobra: el equipo de NexoSkill no llega a esas tablas, así que lo escribe el servidor de la institución. */
    private function sales(): void
    {
        DB::transaction(function (): void {
            DB::select("select set_config('app.tenant_id', ?, true), set_config('app.user_id', ?, true), set_config('app.user_role', 'SYSTEM', true)", [$this->id['tenant'], $this->id['admin']]);
            $add = function (string $table, ?string $name, array $row): void {
                if ($name !== null) {
                    $row['id'] = $this->id[$name] = (string) Str::uuid();
                }
                DB::table($table)->insert(['tenant_id' => $this->id['tenant'], ...$row]);
            };
            [$ana, $course, $section] = [$this->id['ana'], $this->id['curso'], $this->id['unidad']];
            $add('sales_settings', null, ['instructions' => 'Yape']);
            $add('course_offers', null, ['course_id' => $course, 'price' => 90]);
            $add('course_offer_parts', null, ['course_id' => $course, 'part' => 1, 'amount' => 40]);
            $add('course_offer_modules', null, ['course_id' => $course, 'section_id' => $section, 'part' => 0]);
            $add('course_bundles', 'paquete_venta', ['title' => 'Dos cursos', 'price' => 150]);
            $add('course_bundle_items', null, ['bundle_id' => $this->id['paquete_venta'], 'course_id' => $course]);
            $add('sales_coupons', 'cupon', ['code' => 'VERANO', 'percent_off' => 10, 'max_uses' => 5, 'starts_on' => '2026-12-01', 'ends_on' => '2027-01-01']);
            $add('sales_plans', 'plan_mes', ['title' => 'Mensual', 'price' => 30]);
            $add('sales_scopes', null, ['category_id' => $this->id['categoria'], 'plan_id' => $this->id['plan_mes']]);
            $add('sales_coupon_courses', null, ['coupon_id' => $this->id['cupon'], 'course_id' => $this->id['curso']]);
            $add('sales_plan_courses', null, ['plan_id' => $this->id['plan_mes'], 'course_id' => $course]);
            $add('sales_subscriptions', 'suscripcion', ['student_id' => $ana, 'plan_id' => $this->id['plan_mes'], 'title' => 'Mensual', 'price' => 30]);
            $add('sales_subscription_courses', null, ['subscription_id' => $this->id['suscripcion'], 'course_id' => $course, 'chosen_on' => '2026-12-21']);
            $add('sales_orders', 'orden', ['number' => 1, 'student_id' => $ana, 'total' => 90, 'created_by' => $ana]);
            $add('sales_order_items', null, ['order_id' => $this->id['orden'], 'course_id' => $course, 'title' => 'Matemática', 'price' => 90]);
            $add('sales_order_modules', null, ['order_id' => $this->id['orden'], 'section_id' => $section, 'title' => 'Unidad 1']);
            $add('sales_companies', 'empresa', ['name' => 'Constructora']);
            $add('sales_companies_contacts', null, ['company_id' => $this->id['empresa'], 'name' => 'Alex']);
            $add('sales_company_deals', 'convenio', ['company_id' => $this->id['empresa'], 'title' => 'Seguridad', 'total' => 500]);
            $add('sales_company_items', null, ['deal_id' => $this->id['convenio'], 'course_id' => $course, 'title' => 'Matemática']);
            $add('sales_company_seats', null, ['deal_id' => $this->id['convenio'], 'course_id' => $course, 'student_id' => $ana]);
            $add('sales_company_charges', 'cuota_empresa', ['deal_id' => $this->id['convenio'], 'part' => 1, 'parts' => 2, 'each_price' => 50, 'due_on' => '2027-01-10']);
            $add('sales_company_charge_people', null, ['charge_id' => $this->id['cuota_empresa'], 'student_id' => $ana, 'amount' => 50]);
            $add('sales_company_charge_modules', null, ['charge_id' => $this->id['cuota_empresa'], 'section_id' => $section, 'title' => 'Unidad 1']);
            $add('monthly_fees', null, ['is_on' => true, 'name' => 'Pensión', 'amount' => 350, 'due_day' => 5, 'grace_days' => 7]);
            $add('monthly_charges', 'mes', ['student_id' => $ana, 'month' => '2027-03-01', 'name' => 'Pensión', 'amount' => 350, 'due_on' => '2027-03-05']);
            $add('online_gateways', null, ['public_key' => 'pk_test_x', 'secret_enc' => 'x', 'secret_last' => 'x', 'is_live' => false]);
            $add('online_payments', null, ['order_id' => $this->id['orden'], 'amount' => 90, 'public_key' => 'pk_test_x', 'source_id' => 'tkn_x', 'email' => 'ana@ejemplo.test']);
        });
    }

    /** @param array<string, mixed> $row */
    private function add(string $table, ?string $name, array $row): void
    {
        if ($name !== null) {
            $row['id'] = $this->id[$name] = (string) Str::uuid();
        }

        $this->platform()->table($table)->insert(['tenant_id' => $this->id['tenant'], ...$row]);
    }

    private function platform(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
