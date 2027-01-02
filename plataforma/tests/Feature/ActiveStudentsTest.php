<?php

declare(strict_types=1);

use App\Modules\Billing\Application\WatchPlans;
use App\Modules\Files\Application\UploadQuota;
use App\Modules\Identity\Application\ForgetGuests;
use App\Modules\Platform\Application\MorningReport;
use App\Modules\Platform\Application\TeamLetter;
use App\Modules\Platform\Infrastructure\ClientPlans;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use OpenSpout\Reader\XLSX\Reader;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    Storage::fake('files');
    $this->school = new School($this);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'ACADEMY']);
    foreach (['admin' => 'COORDINATOR', 'docente' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->owner = platformAdmin();
    $this->team = fn (string $method, string $path, array $data = []) => asTeam($this, $this->owner)->json($method, PLATFORM.$path, $data);
    $this->give = function (array $limits): void {
        $plan = School::db()->table('plans')->where('code', 'PROFESIONAL')->value('id');
        $all = School::db()->table('plan_limits')->where('plan_id', $plan)->pluck('value', 'key')->all();
        School::db()->table('tenant_subscriptions')->updateOrInsert(['tenant_id' => $this->school->tenant], ['plan_id' => $plan, 'plan_name' => 'Profesional', 'is_trial' => false, 'price' => 590,
            'started_on' => now('America/Lima')->subDays(60)->toDateString(), 'ends_on' => now('America/Lima')->addDays(20)->toDateString(), 'limits_json' => json_encode([...$all, ...$limits])]);
    };
    $this->used = fn (string $key = 'STUDENTS'): int => (int) School::db()->scalar('select app.plan_used(?, ?)', [$this->school->tenant, $key]);
    $this->month = now('America/Lima')->format('Y-m');
    $this->told = fn (): array => School::db()->table('notifications')->where('user_id', $this->admin)->where('template_code', 'PLAN')->pluck('payload')->map(fn (string $p): string => json_decode($p)->title)->all();
    $this->upload = fn (string $name = 'guia.pdf') => $this->school->call('POST', '/files', ['kind' => 'document', 'file' => UploadedFile::fake()->createWithContent($name, "%PDF-1.4\n".str_repeat('a', 2000))]);
});

// La base guarda lo de cada prueba: que el resumen del equipo no hable de alumnos que ya no vienen al caso
afterEach(function (): void {
    School::db()->table('student_months')->where('tenant_id', $this->school->tenant)->delete();
    School::db()->table('student_months_gone')->where('tenant_id', $this->school->tenant)->delete();
    School::db()->table('tenant_subscriptions')->where('tenant_id', $this->school->tenant)->delete();
    School::db()->table('plan_config')->update(['student_margin' => 20]);
});

it('cuenta a quien entró este mes, una vez; no al matriculado que no entró ni al personal', function (): void {
    expect(($this->used)())->toBe(0);
    ($this->as)('docente');
    $this->school->call('GET', '/courses')->assertOk();
    expect(($this->used)())->toBe(0);
    foreach ([1, 2] as $_) {
        ($this->as)('ana');
        $this->school->call('GET', '/learn/courses')->assertOk();
    }
    expect(($this->used)())->toBe(1);

    // Suspenderlo después no borra que entró: así lo cobrado y el reporte dicen lo mismo
    School::db()->table('users')->where('tenant_id', $this->school->tenant)->where('id', $this->ana)->update(['status' => 'SUSPENDED']);
    expect(($this->used)())->toBe(1);

    // El mes que viene se empieza de nuevo
    School::db()->table('student_months')->where('tenant_id', $this->school->tenant)->update(['month' => now('America/Lima')->subMonthNoOverflow()->format('Y-m-01')]);
    expect(($this->used)())->toBe(0);
});

it('usa el mes de la zona horaria de la institución', function (): void {
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['timezone' => 'America/Bogota']);
    $this->travelTo('2027-03-01 04:30:00 UTC');   // todavía 28 de febrero en Bogotá
    ($this->as)('ana');
    $this->school->call('GET', '/learn/courses')->assertOk();
    expect(School::db()->table('student_months')->where('tenant_id', $this->school->tenant)->value('month'))->toBe('2027-02-01');
});

it('pasarse del plan deja entrar y avisa; pasado el margen solo deja de crear cuentas', function (): void {
    ($this->give)(['STUDENTS' => 5]);
    $people = array_map(fn (int $n): string => $this->school->person('STUDENT', "p$n@ejemplo.test"), range(1, 5));
    $enter = fn (string $id): bool => School::db()->table('student_months')->insert(['tenant_id' => $this->school->tenant, 'user_id' => $id, 'month' => "$this->month-01"]);
    array_map($enter, array_slice($people, 0, 4));
    ($this->as)('ana');
    $this->school->call('GET', '/learn/courses')->assertOk();
    ($this->give)(['STUDENTS' => 4]);   // cinco de cuatro: el margen del 20 % acaba justo en cinco
    ($this->team)('PUT', '/plans/margin', ['percent' => 300])->assertJsonValidationErrorFor('percent');
    ($this->team)('PUT', '/plans/margin', ['percent' => 50])->assertOk()->assertJsonPath('data.student_margin', 50);

    $new = fn (string $email) => $this->school->call('POST', '/people', ['role' => 'STUDENT', 'first_name' => 'Luz', 'last_name' => 'Rojas', 'email' => $email, 'birth_date' => '2000-01-01']);
    $this->app['auth']->forgetGuards();
    ($this->as)('admin');
    $new('dentro@ejemplo.test')->assertCreated();
    dispatch_sync(new WatchPlans);
    dispatch_sync(new WatchPlans);
    expect(array_values(preg_grep('/alumnos/', ($this->told)())))->toBe(['Entraron más alumnos de los que trae tu plan']);

    ($this->team)('PUT', '/plans/margin', ['percent' => 20])->assertOk();
    ($this->as)('admin');
    $new('fuera@ejemplo.test')->assertStatus(402)->assertJsonPath('message', 'Este mes ya entraron los 4 alumnos que trae tu plan, y no se pueden crear más cuentas. Quien ya tiene la suya sigue entrando. Cambia de plan para agregar más.');
    dispatch_sync(new WatchPlans);
    expect(preg_grep('/alumnos/', ($this->told)()))->toHaveCount(2)->toContain('Ya no se pueden crear más cuentas de alumnos');

    // Quien ya tiene cuenta entra siempre, y cuenta
    ($this->as)('beto');
    $this->school->call('GET', '/learn/courses')->assertOk();
    expect(($this->used)())->toBe(6);

    // Con cuenta hay ocho; con el plan solo se comparan los que entraron
    expect(collect(($this->team)('GET', '/clients')->json('data'))->firstWhere('id', $this->school->tenant)['students'])->toMatchArray(['used' => 6, 'enrolled' => 8, 'limit' => 4, 'stopped' => true]);

    (new MorningReport)->handle(app(ClientPlans::class));
    Mail::assertQueued(TeamLetter::class, fn (TeamLetter $m): bool => $m->hasTo($this->owner->email) && str_contains($m->body, 'Colegio de Prueba: 6 de 4 este mes, ya no puede crear cuentas'));
});

it('el reporte de cada mes lo ven la administración y el equipo, con los nombres que contaron', function (): void {
    ($this->give)([]);
    School::db()->table('student_months')->insert([['tenant_id' => $this->school->tenant, 'user_id' => $this->ana, 'month' => "$this->month-01"], ['tenant_id' => $this->school->tenant, 'user_id' => $this->beto, 'month' => '2026-11-01']]);
    School::db()->table('users')->where('tenant_id', $this->school->tenant)->where('id', $this->beto)->update(['last_name' => 'Zárate']);
    $months = [['month' => $this->month, 'students' => 1, 'unnamed' => 0], ['month' => '2026-11', 'students' => 1, 'unnamed' => 0]];
    ($this->as)('docente');
    $this->school->call('GET', '/institution/plan/students/2026-11')->assertForbidden();
    ($this->as)('admin');
    $this->school->call('GET', '/institution/plan')->assertOk()->assertJsonPath('data.months', $months);
    $this->school->call('GET', '/institution/plan/students/2026-13')->assertNotFound();
    $read = function ($answer): array {
        $reader = new Reader;
        $reader->open($answer->assertOk()->baseResponse->getFile()->getPathname());
        $rows = [];
        foreach ($reader->getSheetIterator() as $sheet) {
            foreach ($sheet->getRowIterator() as $row) {
                $rows[] = $row->toArray();
            }
        }

        return $rows;
    };
    $rows = $read($this->school->call('GET', '/institution/plan/students/2026-11'));
    expect($rows[0][0])->toBe('Alumnos que entraron en noviembre de 2026')->and(end($rows))->toBe(['Zárate', 'Ana', '', 'beto@ejemplo.test']);

    $client = "/clients/{$this->school->tenant}";
    ($this->team)('GET', $client)->assertOk()->assertJsonPath('data.months', $months);
    expect($read(($this->team)('GET', "$client/students/2026-11")))->toEqual($rows);
    expect(School::db()->table('audit_events')->where('tenant_id', $this->school->tenant)->where('action', 'institution.students_downloaded')->count())->toBe(1);
    asTeam($this, platformAdmin(role: 'Soporte'))->json('GET', PLATFORM."$client/students/2026-11")->assertForbidden();
});

it('lo que entregan los alumnos se mide aparte y no llena el plan', function (): void {
    ($this->give)(['STORAGE_MB' => 10]);
    $put = fn (string $who, string $purpose, int $mb): int => School::db()->table('files')->where('id', $this->school->file($who, $purpose))->update(['size_bytes' => $mb * 1048576]);
    $put($this->ana, 'task_work', 40);
    $put($this->beto, 'answer_recording', 5);
    $put($this->docente, 'task_work', 2);        // lo que el docente cuelga en el muro es de la institución
    $put($this->docente, 'course_resource', 3);
    expect([($this->used)('STORAGE_MB'), ($this->used)('STUDENT_FILES_MB')])->toBe([5, 45]);
    ($this->as)('admin');
    $this->school->call('GET', '/institution/plan')->assertJsonPath('data.student_files_mb', 45);
    ($this->as)('docente');
    ($this->upload)()->assertCreated();
});

it('al subir manda el plan, con su mensaje; el techo del servidor va después y avisa al equipo una vez', function (): void {
    ($this->give)(['STORAGE_MB' => 1]);
    $mine = $this->school->file($this->docente, 'course_resource');
    School::db()->table('files')->where('id', $mine)->update(['size_bytes' => 1048576]);
    config(['filesystems.quota.institution_gb' => 0]);
    ($this->as)('docente');
    ($this->upload)()->assertJsonPath('errors.file.0', 'Se llenó el espacio de tu plan (1 MB). Borra archivos que no uses o cambia de plan.');
    Mail::assertNothingQueued();

    // El mismo servidor, y otro plan: cabe lo que se vendió
    ($this->give)(['STORAGE_MB' => 30 * 1024]);
    config(['filesystems.quota.institution_gb' => 50]);
    School::db()->table('files')->where('id', $mine)->update(['size_bytes' => 25 * 1024 ** 3, 'created_at' => now()->subDays(2)]);
    ($this->upload)()->assertCreated();

    config(['filesystems.quota.institution_gb' => 20]);
    foreach ([1, 2] as $_) {
        $said = ($this->upload)()->assertJsonValidationErrorFor('file')->json('errors.file.0');
        expect($said)->toContain('servidor')->not->toContain('institución');
    }
    Mail::assertQueued(TeamLetter::class, fn (TeamLetter $m): bool => $m->hasTo($this->owner->email) && str_contains($m->body, '20 GB'));
    expect(Mail::queued(TeamLetter::class, fn (TeamLetter $m): bool => $m->hasTo($this->owner->email)))->toHaveCount(1);
});

it('la base nueva cuenta este mes a los alumnos que ya habían entrado', function (): void {
    $sql = (string) file_get_contents(database_path('sql/143_alumnos_activos_y_espacio.sql'));
    School::db()->table('users')->where('tenant_id', $this->school->tenant)->whereIn('id', [$this->ana, $this->docente])->update(['last_seen_at' => now()]);
    $fill = Str::before(Str::after($sql, "SELECT set_config('app.bypass_rls', 'on', true);"), "SELECT set_config('app.bypass_rls', '', true);");
    School::db()->transaction(fn () => School::db()->statement(rtrim(trim($fill), ';').' ON CONFLICT DO NOTHING'));
    expect(School::db()->table('student_months')->where('tenant_id', $this->school->tenant)->pluck('user_id')->all())->toBe([$this->ana]);
});

it('un mes cerrado no cambia: cuenta a todos los invitados, también después de eliminarlos', function (): void {
    ($this->give)([]);
    // Solo una cuenta personal tiene invitados
    School::db()->table('tenants')->where('id', $this->school->tenant)->update(['kind' => 'TEACHER', 'listed' => false]);
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Uno'])->assertCreated()->json('data.id');
    $link = (string) Str::uuid();
    School::db()->table('guest_links')->insert(['id' => $link, 'tenant_id' => $this->school->tenant, 'course_id' => $course, 'token_hash' => hash('sha256', $link), 'token_enc' => 'x', 'max_guests' => 5, 'closes_at' => now()->subMinute(), 'created_by' => $this->docente, 'created_at' => now()->subDays(119)]);
    School::db()->table('guests')->insert(['tenant_id' => $this->school->tenant, 'link_id' => $link, 'user_id' => $this->ana, 'nickname' => 'Tigre', 'session_hash' => hash('sha256', $link)]);
    $enter = fn (string $month) => School::db()->table('student_months')->insert(array_map(fn (string $id): array => ['tenant_id' => $this->school->tenant, 'user_id' => $id, 'month' => $month], [$this->ana, $this->beto]));
    $enter("$this->month-01");
    $enter('2026-11-01');
    $past = fn (): array => collect($this->school->call('GET', '/teacher/plan')->assertOk()->json('data.months'))->firstWhere('month', '2026-11');
    expect(($this->used)())->toBe(1)->and($past())->toBe(['month' => '2026-11', 'students' => 2, 'unnamed' => 0]);

    School::db()->table('student_months')->where('tenant_id', $this->school->tenant)->where('month', "$this->month-01")->delete();
    School::db()->table('guest_links')->where('tenant_id', $this->school->tenant)->where('id', $link)->update(['closes_at' => now()->subDays(91)]);
    app()->call([new ForgetGuests, 'handle']);
    expect(School::db()->table('users')->where('tenant_id', $this->school->tenant)->where('id', $this->ana)->exists())->toBeFalse()
        ->and($past())->toBe(['month' => '2026-11', 'students' => 2, 'unnamed' => 1]);
    $this->school->call('GET', '/teacher/plan/students/2026-11')->assertOk();
});

it('el techo del servidor no rechaza la entrega de un alumno, pero avisa al equipo', function (): void {
    config(['filesystems.quota.institution_gb' => 0]);
    $quota = app(UploadQuota::class);
    $as = fn (string $who, string $role) => app(TenantContext::class)->runForTenant($this->school->tenant, function () use ($who, $role, $quota): void {
        app(TenantContext::class)->setActor($who, $role);
        $quota->check(1000);
    });
    $as($this->ana, 'STUDENT');
    Mail::assertQueued(TeamLetter::class, fn (TeamLetter $m): bool => $m->hasTo($this->owner->email) && str_contains($m->body, 'su personal ya no puede subir'));
    expect(fn () => $as($this->docente, 'TEACHER'))->toThrow(ValidationException::class, 'servidor');
    config(['filesystems.quota.student_day_mb' => 0]);
    expect(fn () => $as($this->ana, 'STUDENT'))->toThrow(ValidationException::class, 'Hoy ya subiste mucho');
});

it('sin margen, al llegar justo al límite se dice que ya no se crean cuentas', function (): void {
    ($this->give)(['STUDENTS' => 2]);
    ($this->team)('PUT', '/plans/margin', ['percent' => 0])->assertOk();
    School::db()->table('student_months')->insert(array_map(fn (string $id): array => ['tenant_id' => $this->school->tenant, 'user_id' => $id, 'month' => "$this->month-01"], [$this->ana, $this->beto]));
    dispatch_sync(new WatchPlans);
    expect(array_values(preg_grep('/alumnos/', ($this->told)())))->toBe(['Ya no se pueden crear más cuentas de alumnos']);
    (new MorningReport)->handle(app(ClientPlans::class));
    Mail::assertQueued(TeamLetter::class, fn (TeamLetter $m): bool => str_contains($m->body, 'Colegio de Prueba: 2 de 2 este mes, ya no puede crear cuentas'));
});

it('de quién es un archivo se decide al subirlo y no cambia con el rol', function (): void {
    $file = $this->school->file($this->ana, 'task_work');
    School::db()->table('files')->where('id', $file)->update(['size_bytes' => 7 * 1048576]);
    $own = $this->school->file($this->docente, 'task_work');
    $role = School::db()->table('roles')->where('tenant_id', $this->school->tenant);
    $give = fn (string $who, string $base) => School::asSystem(fn ($db) => $db->table('user_roles')->where('tenant_id', $this->school->tenant)->where('user_id', $who)->update(['role_id' => $role->clone()->where('base_role', $base)->value('id')]));
    // Lo que ya estaba al aplicar el cambio toma el rol de ese día
    School::db()->table('files')->where('tenant_id', $this->school->tenant)->update(['by_learner' => false]);
    $sql = (string) file_get_contents(database_path('sql/144_meses_cerrados_y_dueno_del_archivo.sql'));
    School::db()->statement('UPDATE files SET by_learner'.Str::before(Str::after($sql, 'UPDATE files SET by_learner'), ';'));
    $give($this->ana, 'TEACHER');
    $give($this->docente, 'STUDENT');
    expect([($this->used)('STUDENT_FILES_MB'), ($this->used)('STORAGE_MB')])->toBe([7, 1]);
    expect(School::db()->table('files')->where('tenant_id', $this->school->tenant)->whereIn('id', [$file, $own])->pluck('by_learner', 'id')->all())->toEqual([$file => true, $own => false]);
});

it('cambiar el margen queda en la auditoría del equipo, con quién y de cuánto a cuánto', function (): void {
    ($this->team)('PUT', '/plans/margin', ['percent' => 35])->assertOk();
    ($this->team)('PUT', '/plans/margin', ['percent' => 35])->assertOk();   // sin cambio no se anota
    $mine = School::db()->table('platform_audit_events')->where('platform_admin_id', $this->owner->id)->get();
    expect($mine)->toHaveCount(1);
    $line = collect(($this->team)('GET', '/team/audit')->assertOk()->json('data'))->firstWhere('id', $mine[0]->id);
    expect($line)->toMatchArray(['action' => 'plans.student_margin_changed', 'by' => $this->owner->full_name, 'institution' => '', 'from' => 20, 'to' => 35]);
    expect(School::db()->scalar("select has_table_privilege('nexo_platform', 'platform_audit_events', 'UPDATE') or has_table_privilege('nexo_app', 'platform_audit_events', 'SELECT')"))->toBeFalse();
});
