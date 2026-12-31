<?php

declare(strict_types=1);

use App\Shared\Tenancy\PrivilegedDatabaseRole;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Queue\Events\JobProcessing;
use Illuminate\Queue\Jobs\SyncJob;
use Illuminate\Support\Facades\DB;
use Tests\Support\World;

/** Entra a una institución como una de sus personas. */
function enter(World $world, string $person): void
{
    $role = ['ana' => 'STUDENT', 'beto' => 'STUDENT', 'docente' => 'TEACHER', 'admin' => 'COORDINATOR', 'madre' => 'PARENT'][$person];
    app(TenantContext::class)->setTenant($world->id['tenant']);
    app(TenantContext::class)->setActor($world->id[$person], $role);
}

/** La base lo impide: con un error o sin tocar ninguna fila. */
function expectDenied(Closure $write): void
{
    try {
        $rows = DB::transaction($write);
    } catch (QueryException $e) {
        // 42501 sin permiso · 23xxx restricción de la base. Otro código sería una prueba mal escrita.
        expect($e->getCode())->toMatch('/^(42501|23\d\d\d)$/');

        return;
    }

    expect($rows)->toBe(0);
}

beforeEach(function (): void {
    [$this->a, $this->b] = [new World, new World];
});

it('entra a la base como nexo_app, sin privilegios', function (): void {
    expect(DB::scalar('select current_user'))->toBe('nexo_app');
});

it('se niega a trabajar con un rol que ve todas las instituciones', function (string $connection): void {
    config(['database.connections.pgsql' => config("database.connections.$connection")]);
    DB::purge('pgsql');

    expect(fn () => DB::scalar('select 1'))->toThrow(PrivilegedDatabaseRole::class);
})->with(['pgsql_platform', 'pgsql_owner']);

it('sin institución no se ve ninguna fila', function (): void {
    foreach (tenantTables() as $table) {
        expect(DB::table($table)->count())->toBe(0, $table);
    }
});

it('ninguna tabla muestra filas de otra institución, ni con permiso de servidor', function (): void {
    app(TenantContext::class)->setTenant($this->a->id['tenant']);
    $withData = 0;

    app(TenantContext::class)->elevate(function () use (&$withData): void {
        foreach (tenantTables() as $table) {
            expect(DB::table($table)->where('tenant_id', '<>', $this->a->id['tenant'])->count())->toBe(0, $table);
            // Solo prueba algo si la otra institución de verdad tiene filas ahí.
            $withData += (int) DB::connection('pgsql_platform')->table($table)->where('tenant_id', $this->b->id['tenant'])->exists();
        }
    });

    expect(DB::table('tenants')->pluck('id')->all())->toBe([$this->a->id['tenant']])
        ->and($withData)->toBeGreaterThanOrEqual(50);
});

it('ninguna tabla deja cambiar ni borrar filas de otra institución', function (): void {
    app(TenantContext::class)->setTenant($this->a->id['tenant']);
    app(TenantContext::class)->elevate(function (): void {
        foreach (tenantTables() as $table) {
            expectDenied(fn () => DB::table($table)->where('tenant_id', $this->b->id['tenant'])->update(['tenant_id' => $this->b->id['tenant']]));
            expectDenied(fn () => DB::table($table)->where('tenant_id', $this->b->id['tenant'])->delete());
        }
    });
});

it('no se puede escribir en otra institución ni enlazar algo suyo', function (): void {
    enter($this->a, 'docente');

    expectDenied(fn () => DB::table('courses')->insert(['tenant_id' => $this->b->id['tenant'], 'title' => 'x']) ? 1 : 0);
    expectDenied(fn () => DB::table('course_sections')->insert(['tenant_id' => $this->a->id['tenant'], 'course_id' => $this->b->id['curso'], 'title' => 'x']) ? 1 : 0);
    expectDenied(fn () => DB::table('courses')->where('id', $this->a->id['curso'])->update(['tenant_id' => $this->b->id['tenant']]));
});

it('un alumno ve lo suyo y no lo de su compañero', function (): void {
    enter($this->a, 'ana');

    foreach (['submissions', 'submission_items', 'submission_answers', 'skill_mastery', 'student_path_items', 'error_notebook_entries', 'daily_activity', 'notifications'] as $table) {
        expect(DB::table($table)->pluck('user_id')->unique()->values()->all())->toBe([$this->a->id['ana']], $table);
    }

    expect(DB::table('users')->pluck('id')->all())->toBe([$this->a->id['ana']]);
});

it('un alumno no lee claves, contraseñas, preguntas del examen ni revisiones sin publicar', function (): void {
    enter($this->a, 'ana');

    foreach (['questions', 'question_versions', 'resource_questions', 'course_bank_questions', 'question_version_secrets', 'game_states', 'user_credentials', 'auth_tokens', 'assessments', 'assessment_items', 'tasks', 'grade_groups', 'manual_reviews', 'audit_events', 'outbox_events', 'gradebook_overrides', 'grade_overrides', 'roles'] as $table) {
        expect(DB::table($table)->count())->toBe(0, $table);
    }
});

it('un alumno no se pone nota, no se matricula ni cambia de rol', function (): void {
    enter($this->a, 'beto');
    $tenant = ['tenant_id' => $this->a->id['tenant']];

    expectDenied(fn () => DB::table('submissions')->update(['grade_percent' => 100]));
    expectDenied(fn () => DB::table('skill_mastery')->update(['state' => 'MASTERED']));
    expectDenied(fn () => DB::table('enrollments')->insert([...$tenant, 'course_id' => $this->a->id['curso'], 'student_id' => $this->a->id['beto']]) ? 1 : 0);
    expectDenied(fn () => DB::table('user_roles')->insert([...$tenant, 'user_id' => $this->a->id['beto'], 'role_id' => $this->a->id['rol_admin']]) ? 1 : 0);
    expectDenied(fn () => DB::table('users')->update(['first_name' => 'x']));
});

it('quien no está en el curso no ve su foro, su muro ni el enlace de la clase', function (): void {
    enter($this->a, 'beto');
    $seen = fn (): array => array_map(fn (string $t): int => DB::table($t)->count(), ['forum_topics', 'forum_posts', 'forum_likes', 'post_files', 'wall_posts', 'wall_likes', 'glossary_entries', 'class_sessions']);
    expect($seen())->toBe(array_fill(0, 8, 0));

    enter($this->a, 'ana');
    expect($seen())->toBe(array_fill(0, 8, 1));
    // Ni ella ve lo que respondieron en la encuesta, ni las opciones que todavía son borrador
    expect(DB::table('survey_responses')->count())->toBe(0)->and(DB::table('choice_options')->count())->toBe(0);
    expectDenied(fn () => DB::table('video_progress')->update(['ended_at' => now()]));
    expectDenied(fn () => DB::table('survey_participants')->delete());
});

it('un docente no lee contraseñas, no cambia roles ni toca una pregunta publicada', function (): void {
    enter($this->a, 'docente');

    expect(DB::table('user_credentials')->count())->toBe(0)
        ->and(DB::table('submissions')->count())->toBe(2)
        ->and(DB::table('question_version_secrets')->count())->toBe(1);
    expectDenied(fn () => DB::table('user_roles')->update(['role_id' => $this->a->id['rol_admin']]));
    expectDenied(fn () => DB::table('question_versions')->update(['prompt_json' => '{"x":1}']));
    expectDenied(fn () => DB::table('question_version_secrets')->update(['answer_key_json' => '{}']));
});

it('un apoderado ve las notas de su hija y no las de otro alumno', function (): void {
    enter($this->a, 'madre');

    expect(DB::table('submissions')->pluck('user_id')->all())->toBe([$this->a->id['ana']]);
    expectDenied(fn () => DB::table('student_path_items')->delete());
});

it('nadie de la institución edita la auditoría ni firma como el equipo de NexoSkill', function (): void {
    enter($this->a, 'admin');

    expect(DB::table('audit_events')->count())->toBe(1);
    expectDenied(fn () => DB::table('audit_events')->update(['action' => 'y']));
    expectDenied(fn () => DB::table('audit_events')->delete());
    expectDenied(fn () => DB::select('select * from platform_admins') === [] ? 0 : 1);
});

it('votar respeta la matrícula y el cupo', function (): void {
    enter($this->a, 'beto');
    expectDenied(fn () => count(DB::select('select app.choice_vote(?)', [$this->a->id['opcion']])));

    enter($this->a, 'ana');
    DB::select('select app.choice_vote(?)', [$this->a->id['opcion']]);
    DB::select('select app.choice_vote(?)', [$this->a->id['opcion']]);
    expect(DB::table('choice_votes')->count())->toBe(1);
});

it('el contexto vuelve a su lugar después de elevar, incluso con un error dentro de una transacción', function (): void {
    enter($this->a, 'ana');
    $context = app(TenantContext::class);

    expect(fn () => DB::transaction(fn () => $context->elevate(fn () => DB::select('select 1/0'))))->toThrow(QueryException::class);
    expect(DB::scalar('select app.role()'))->toBe('STUDENT')
        ->and(DB::table('question_version_secrets')->count())->toBe(0);
});

it('un cambio de contexto dentro de una transacción revertida no deja a la base con el anterior', function (): void {
    enter($this->a, 'docente');

    try {
        DB::transaction(function (): void {
            enter($this->b, 'ana');
            throw new RuntimeException;
        });
    } catch (RuntimeException) {
    }

    // La aplicación cree estar en B: la base tiene que estar de acuerdo.
    expect(DB::scalar('select app.tenant_id()'))->toBe($this->b->id['tenant'])->and(DB::scalar('select app.role()'))->toBe('STUDENT');
});

it('una conexión que se corta conserva el contexto al volver', function (): void {
    enter($this->a, 'ana');
    DB::reconnect('pgsql');

    expect(DB::table('submissions')->count())->toBe(1);
});

it('una tarea en segundo plano no hereda la institución de la anterior', function (string $connection, bool $keeps): void {
    app(TenantContext::class)->setTenant($this->a->id['tenant']);
    event(new JobProcessing($connection, new SyncJob(app(), '{}', $connection, 'default')));

    expect(app(TenantContext::class)->tenantId())->toBe($keeps ? $this->a->id['tenant'] : null);
})->with(['cola' => ['redis', false], 'dentro de la petición' => ['sync', true]]);

it('un alumno no se autoriza, no cambia su edad ni su código, y no revive una autorización retirada', function (): void {
    $consent = fn (string $person): array => ['tenant_id' => $this->a->id['tenant'], 'subject_user_id' => $this->a->id['beto'], 'granted_by_user_id' => $this->a->id[$person],
        'purpose' => 'MINOR_PROCESSING', 'document_version' => '1', 'verification_method' => 'INSTITUTION_SIGNED', 'guardian_name' => 'x', 'guardian_relationship' => 'PADRE', 'guardian_document' => '1'];

    enter($this->a, 'beto');
    expectDenied(fn () => DB::table('consents')->insert($consent('beto')) ? 1 : 0);
    expectDenied(fn () => DB::table('learner_profiles')->update(['birth_date' => '1990-01-01']));
    expectDenied(fn () => DB::table('learner_profiles')->update(['student_code' => 'OTRO']));

    enter($this->a, 'docente');
    expectDenied(fn () => DB::table('consents')->insert($consent('docente')) ? 1 : 0);
    expectDenied(fn () => DB::table('learner_profiles')->where('user_id', $this->a->id['beto'])->update(['birth_date' => '1990-01-01']));

    enter($this->a, 'admin');
    DB::table('consents')->insert($consent('admin'));
    $own = DB::table('consents')->where('subject_user_id', $this->a->id['beto']);
    expect((clone $own)->update(['revoked_at' => now()]))->toBe(1);
    expectDenied(fn () => (clone $own)->update(['revoked_at' => null]));
});

it('toda institución nace con sus cuatro roles, y solo quien estudia tiene además otro', function (): void {
    enter($this->a, 'admin');
    expect(DB::table('roles')->where('is_system', true)->orderBy('name')->pluck('base_role')->all())->toBe(['COORDINATOR', 'STUDENT', 'PARENT', 'TEACHER']);
    // Ni dos del personal, ni otro para una familia. El de alumno sí se suma al del personal
    foreach (['docente' => 'rol_admin', 'madre' => 'rol_ana'] as $who => $role) {
        expectDenied(fn () => DB::table('user_roles')->insert(['tenant_id' => $this->a->id['tenant'], 'user_id' => $this->a->id[$who], 'role_id' => $this->a->id[$role]]) ? 1 : 0);
    }
    expect(DB::table('user_roles')->insert(['tenant_id' => $this->a->id['tenant'], 'user_id' => $this->a->id['docente'], 'role_id' => $this->a->id['rol_ana']]))->toBeTrue();
});

it('el alumno no lee el borrador de un curso: solo su versión publicada, y solo si está matriculado', function (): void {
    enter($this->a, 'ana');
    foreach (['course_sections', 'course_resources', 'course_activities', 'book_pages', 'resource_files', 'course_item_rules', 'course_items'] as $table) {
        expect(DB::table($table)->count())->toBe(0, $table);
    }
    expect(DB::table('course_versions')->count())->toBe(1)->and(DB::table('enrollment_progress')->count())->toBe(1);
    expectDenied(fn () => DB::table('enrollment_progress')->insert(['tenant_id' => $this->a->id['tenant'], 'enrollment_id' => $this->a->id['matricula'], 'course_id' => $this->a->id['curso'], 'user_id' => $this->a->id['ana'], 'item_id' => $this->a->id['tarea']]) ? 1 : 0);

    enter($this->a, 'beto');
    expect(DB::table('course_versions')->count())->toBe(0)->and(DB::table('course_version_files')->count())->toBe(0);

    enter($this->a, 'docente');
    expect(DB::table('course_resources')->count())->toBe(2);
    expectDenied(fn () => DB::table('course_versions')->update(['snapshot' => '{"x":1}']));
    expectDenied(fn () => DB::table('course_versions')->delete());
});

it('los avisos son de cada quien, y nadie se da ni corrige un certificado', function (): void {
    foreach (['docente', 'admin'] as $staff) {
        enter($this->a, $staff);
        expect(DB::table('notifications')->pluck('user_id')->all())->toBe([$this->a->id[$staff]])
            ->and(DB::table('calendar_events')->where('audience', 'PERSONAL')->count())->toBe(0)
            ->and(DB::table('notification_preferences')->count())->toBe(0);
        expectDenied(fn () => DB::table('certificates')->update(['grade' => '20 de 20']));
        expectDenied(fn () => DB::table('certificates')->update(['revoked_at' => now(), 'revoked_by' => $this->a->id[$staff], 'revoke_reason' => 'x']));
        expectDenied(fn () => DB::table('certificates')->delete());
    }
    app(TenantContext::class)->elevate(fn () => expectDenied(fn () => DB::table('certificates')->update(['grade' => '20 de 20'])));

    enter($this->a, 'docente');
    expectDenied(fn () => DB::table('announcements')->insert(['tenant_id' => $this->a->id['tenant'], 'title' => 'x', 'body' => 'x', 'author_id' => $this->a->id['docente']]) ? 1 : 0);
});

it('quien no está en el curso no ve su asistencia, sus anuncios ni sus fechas', function (): void {
    $seen = fn (): array => array_map(fn (string $t): int => DB::table($t)->count(), ['attendance_sheets', 'attendance_marks', 'certificates', 'announcements', 'calendar_events']);
    enter($this->a, 'beto');
    expect($seen())->toBe([0, 0, 0, 1, 0]);

    enter($this->a, 'ana');
    expect($seen())->toBe([1, 1, 1, 2, 2]);
    expectDenied(fn () => DB::table('attendance_marks')->update(['status' => 'LATE']));
    expectDenied(fn () => DB::table('calendar_events')->insert(['tenant_id' => $this->a->id['tenant'], 'title' => 'x', 'audience' => 'ALL', 'starts_at' => now(), 'created_by' => $this->a->id['ana']]) ? 1 : 0);
});
