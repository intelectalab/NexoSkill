<?php

declare(strict_types=1);

use App\Modules\Billing\Application\WatchPlans;
use App\Modules\Platform\Application\MorningReport;
use App\Modules\Platform\Application\TeamLetter;
use App\Modules\Platform\Infrastructure\ClientPlans;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

/** Las fechas del plan las mira la base, con su propio reloj: aquí todo se cuenta desde hoy. */
beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'ACADEMY']);
    foreach (['admin' => 'COORDINATOR', 'docente' => 'TEACHER', 'ana' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->day = fn (int $days): string => now('America/Lima')->addDays($days)->toDateString();
    $this->owner = platformAdmin();
    $this->planId = fn (string $code): string => School::db()->table('plans')->where('code', $code)->value('id');
    /** Con estos límites y el último día pagado a tantos días de hoy. */
    $this->give = function (array $limits = [], ?int $ends = 20, bool $trial = false, string $code = 'PROFESIONAL'): void {
        $all = School::db()->table('plan_limits')->where('plan_id', ($this->planId)($code))->pluck('value', 'key')->all();
        School::db()->table('tenant_subscriptions')->updateOrInsert(['tenant_id' => $this->school->tenant], ['plan_id' => ($this->planId)($code), 'plan_name' => 'Profesional', 'is_trial' => $trial, 'price' => $trial ? 0 : 590,
            'started_on' => ($this->day)(-60), 'ends_on' => $ends === null ? null : ($this->day)($ends), 'limits_json' => json_encode([...$all, ...$limits])]);
    };
    $this->team = fn (string $method, string $path, array $data = []) => asTeam($this, $this->owner)->json($method, PLATFORM.$path, $data);
    /** Estos alumnos ya entraron este mes. */
    $this->entered = fn (string ...$who): bool => School::db()->table('student_months')->insert(array_map(fn (string $id): array => ['tenant_id' => $this->school->tenant, 'user_id' => $id, 'month' => now('America/Lima')->format('Y-m-01')], $who));
    $this->state = fn (): ?string => School::db()->scalar('select app.plan_state(?)', [$this->school->tenant]);
    $this->told = fn (string $who): array => School::db()->table('notifications')->where('user_id', $this->$who)->where('template_code', 'PLAN')->orderBy('created_at')->pluck('payload')->map(fn (string $p): string => json_decode($p)->title)->all();
});

// La base guarda lo de cada prueba: que el resumen del equipo no hable de alumnos que ya no vienen al caso
afterEach(function (): void {
    School::db()->table('student_months')->where('tenant_id', $this->school->tenant)->delete();
    School::db()->table('student_months_gone')->where('tenant_id', $this->school->tenant)->delete();
    School::db()->table('plan_config')->update(['student_margin' => 20]);
});

it('sin suscripción nada tiene límite', function (): void {
    ($this->as)('admin');
    $this->school->call('GET', '/institution/plan')->assertOk()->assertExactJson(['data' => null]);
    $this->school->call('POST', '/courses', ['title' => 'Uno'])->assertCreated();
});

it('en el límite no se agrega otro curso, y archivar uno hace lugar', function (): void {
    ($this->give)(['COURSES' => 1]);
    ($this->as)('docente');
    $id = $this->school->call('POST', '/courses', ['title' => 'Uno'])->assertCreated()->json('data.id');
    $this->school->call('POST', '/courses', ['title' => 'Dos'])->assertStatus(402)->assertJson(['code' => 'PLAN_LIMIT', 'key' => 'COURSES', 'limit' => 1, 'message' => 'Tu plan llega hasta 1 curso. Archiva uno o cambia de plan.']);
    expect(School::db()->table('courses')->where('tenant_id', $this->school->tenant)->count())->toBe(1);
    School::db()->table('courses')->where('id', $id)->update(['status' => 'ARCHIVED']);
    $this->school->call('POST', '/courses', ['title' => 'Dos'])->assertCreated();
    expect(fn () => School::db()->table('courses')->where('id', $id)->update(['status' => 'DRAFT']))->toThrow(Exception::class, 'PLAN_LIMIT');
});

it('tener más de lo que permite un límite nuevo no quita ni bloquea nada de lo que ya está', function (): void {
    ($this->as)('docente');
    $id = $this->school->call('POST', '/courses', ['title' => 'Uno'])->json('data.id');
    $this->school->call('POST', '/courses', ['title' => 'Dos'])->assertCreated();
    ($this->give)(['COURSES' => 1]);
    $this->school->call('PUT', "/courses/$id", ['title' => 'Uno, corregido'])->assertOk();
    $this->school->call('GET', "/courses/$id")->assertOk();
    $this->school->call('POST', '/courses', ['title' => 'Tres'])->assertStatus(402);
});

it('cuenta lo más que rindieron a la vez en el mes, avisa y no deja a nadie fuera', function (): void {
    ($this->give)(['EXAM_AT_ONCE' => 2]);
    $sat = function (string $who, string $from, ?string $to, string $mode = 'QUIZ'): void {
        School::db()->table('submissions')->insert(['id' => (string) Str::uuid(), 'tenant_id' => $this->school->tenant, 'user_id' => $who, 'mode' => $mode, 'level' => $mode === 'PRACTICE' ? 1 : null, 'attempt_number' => random_int(1, 30000),
            'started_at' => now()->startOfMonth()->addDay()->setTimeFromTimeString($from), 'finished_at' => $to === null ? null : now()->startOfMonth()->addDay()->setTimeFromTimeString($to), 'status' => $to === null ? 'IN_PROGRESS' : 'FINISHED']);
    };
    $most = fn (): int => (int) School::db()->scalar("select app.plan_used(?, 'EXAM_AT_ONCE')", [$this->school->tenant]);
    $people = array_map(fn (int $n): string => $this->school->person('STUDENT', "p$n@ejemplo.test"), range(1, 3));
    $sat($people[0], '09:00', '10:00');
    $sat($people[1], '10:00', '11:00');
    $sat($people[2], '09:30', '09:40', 'PRACTICE');
    expect($most())->toBe(1);
    $sat($people[1], '09:30', '09:50');
    expect($most())->toBe(2);
    // Uno que quedó abierto cuenta sus primeras cuatro horas, no toda la semana
    $sat($people[2], '06:30', null);
    expect($most())->toBe(3);

    app()->call([new WatchPlans, 'handle']);
    app()->call([new WatchPlans, 'handle']);
    expect(array_filter(($this->told)('admin'), fn (string $t): bool => str_contains($t, 'a la vez')))->toHaveCount(1);
    ($this->as)('admin');
    $usage = collect($this->school->call('GET', '/institution/plan')->json('data.usage'))->firstWhere('key', 'EXAM_AT_ONCE');
    expect($usage)->toMatchArray(['used' => 3, 'limit' => 2]);
});

it('lo que el plan no trae sale del menú del alumno, pero no un certificado que ya recibió', function (): void {
    ($this->give)(['SALES' => 0, 'CERTIFICATES' => 0, 'MOCKS' => 1, 'FAMILIES' => 1]);
    $seen = fn (): array => $this->school->call('GET', '/institution')->assertOk()->json('data');
    expect($seen()['beyond_plan'])->toEqualCanonicalizing(['sales', 'certificates'])->and($seen()['hidden_by_plan'])->toEqualCanonicalizing(['sales', 'certificates']);
    School::db()->table('tenant_subscriptions')->where('tenant_id', $this->school->tenant)->delete();
    expect($seen()['beyond_plan'])->toBe([])->and($seen()['hidden_by_plan'])->toBe([]);
});

it('de una institución dada de baja se avisa a los 60, 85 y 90 días, y volver borra la cuenta', function (): void {
    $set = fn (int $days) => School::db()->table('tenants')->where('id', $this->school->tenant)->update(['closed_on' => ($this->day)(-$days)]);
    $name = School::db()->table('tenants')->where('id', $this->school->tenant)->value('name');
    School::db()->table('tenants')->where('id', $this->school->tenant)->update(['status' => 'SUSPENDED']);
    expect(School::db()->table('tenants')->where('id', $this->school->tenant)->value('closed_on'))->toBe(($this->day)(0));
    $said = function (int $days) use ($set): string {
        Mail::fake();
        $set($days);
        app()->call([new MorningReport, 'handle']);

        return Mail::queued(TeamLetter::class)->map(fn (TeamLetter $m): string => $m->body)->implode("\n");
    };
    expect($said(59))->not->toContain($name)->and($said(60))->toContain("$name: quedan 30 días")->and($said(85))->toContain("$name: quedan 5 días")->and($said(90))->toContain('toca decidir si se eliminan');
    School::db()->table('tenants')->where('id', $this->school->tenant)->update(['status' => 'ACTIVE']);
    expect(School::db()->table('tenants')->where('id', $this->school->tenant)->value('closed_on'))->toBeNull();
});

it('lo concedido por encima del plan se cuenta, sin el motivo del equipo', function (): void {
    ($this->give)(['COURSES' => 3]);
    ($this->as)('admin');
    $this->school->call('GET', '/institution/plan')->assertJsonPath('data.thanks', []);
    foreach (['COURSES' => 8, 'STUDENTS' => 1] as $key => $value) {
        School::db()->table('tenant_limit_overrides')->insert(['tenant_id' => $this->school->tenant, 'key' => $key, 'value' => $value, 'reason' => 'Trajo a su colegio', 'created_by' => $this->owner->id]);
    }
    $answer = $this->school->call('GET', '/institution/plan')->assertJsonPath('data.thanks', [['key' => 'COURSES', 'name' => 'Cursos', 'limit' => 8, 'until' => null]]);
    expect($answer->content())->not->toContain('Trajo a su colegio');
});

it('pasado el margen no se crean más alumnos, pero reactivar a uno no es crearlo', function (): void {
    ($this->give)(['STUDENTS' => 2]);   // con el 20 % de margen, hasta 3
    ($this->as)('admin');
    $new = fn (string $email) => $this->school->call('POST', '/people', ['role' => 'STUDENT', 'first_name' => 'Luz', 'last_name' => 'Rojas', 'email' => $email, 'birth_date' => '2000-01-01']);
    $luz = $new('luz@ejemplo.test')->assertCreated()->json('data.id') ?? School::db()->table('users')->where('email', 'luz@ejemplo.test')->where('tenant_id', $this->school->tenant)->value('id');
    $new('sol@ejemplo.test')->assertCreated();
    ($this->entered)($this->ana, $luz, $this->school->person('STUDENT', 'mar@ejemplo.test'));
    $new('rio@ejemplo.test')->assertStatus(402)->assertJson(['key' => 'STUDENTS', 'used' => 3, 'limit' => 2]);
    $this->school->call('POST', "/people/$luz/suspend")->assertSuccessful();
    $this->school->call('POST', "/people/$luz/reactivate")->assertSuccessful();
    expect($this->school->status($luz))->not->toBe('SUSPENDED');

    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['open_signup' => true]);
    $this->school->call('DELETE', '/session');
    $this->school->call('POST', '/signup', ['first_name' => 'Eva', 'last_name' => 'Díaz', 'email' => 'eva@ejemplo.test', 'birth_date' => '2000-01-01'])->assertStatus(409)->assertJsonPath('code', 'UNAVAILABLE');
});

it('una lista más larga que el plan entra completa; pasado el margen, no entra nadie', function (): void {
    ($this->give)(['STUDENTS' => 3]);
    ($this->as)('admin');
    $list = fn (): UploadedFile => UploadedFile::fake()->createWithContent('lista.csv', "Nombres,Apellidos,Correo,Fecha de nacimiento\nUno,Rojas,u1@ejemplo.test,2000-01-01\nDos,Rojas,u2@ejemplo.test,2000-01-01\nTres,Rojas,u3@ejemplo.test,2000-01-01\n");
    ($this->entered)($this->ana);
    School::db()->table('tenant_subscriptions')->where('tenant_id', $this->school->tenant)->update(['limits_json' => json_encode(['STUDENTS' => 0])]);
    $this->school->call('POST', '/people/import', ['file' => $list(), 'signed' => '1'])->assertStatus(402)->assertJson(['key' => 'STUDENTS', 'people' => 3, 'left' => 0]);
    expect(School::db()->table('users')->where('tenant_id', $this->school->tenant)->count())->toBe(3);
    ($this->give)(['STUDENTS' => 2]);
    $this->school->call('POST', '/people/import', ['file' => $list(), 'signed' => '1'])->assertOk()->assertJsonPath('data.created', 3);
});

it('preguntas y espacio también cuentan; una entrega de alumno nunca se rechaza por el espacio', function (): void {
    School::$audio = $this->school->file($this->docente);
    School::$image = $this->school->picture($this->docente);
    ($this->give)(['QUESTIONS' => 1, 'MATH' => 0]);
    ($this->as)('docente');
    $bank = $this->school->call('GET', '/bank')->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'Física', 'title' => 'Cinemática'])->json('topic_id');
    $this->school->call('POST', "/banks/$bank/questions", question($topic, 'quantity'))->assertStatus(402)->assertJsonPath('message', 'Tu plan no incluye «Matemática e ingeniería». Lo que ya tienes sigue igual.');
    $this->school->call('POST', "/banks/$bank/questions", question($topic, 'single'))->assertCreated();
    $this->school->call('POST', "/banks/$bank/questions", question($topic, 'single'))->assertStatus(402)->assertJsonPath('key', 'QUESTIONS');

    ($this->give)(['STORAGE_MB' => 1]);
    School::db()->table('files')->where('id', School::$audio)->update(['size_bytes' => 3 * 1048576]);
    expect(fn () => $this->school->file($this->docente))->toThrow(Exception::class, 'PLAN_LIMIT')->and($this->school->file($this->ana, 'task_work'))->toBeString();
});

it('lo que el plan no trae se dice al docente; al alumno, no', function (): void {
    ($this->give)(['MOCKS' => 0, 'SALES' => 0, 'CERTIFICATES' => 0]);
    ($this->as)('docente');
    $this->school->call('POST', '/mocks', [])->assertStatus(402)->assertJson(['key' => 'MOCKS', 'message' => 'Tu plan no incluye «Simulacros». Lo que ya tienes sigue igual.']);
    ($this->as)('admin');
    $this->school->call('POST', '/sales/coupons', [])->assertStatus(402);
    $this->school->call('POST', '/certificate-templates', [])->assertStatus(402);
    ($this->as)('ana');
    expect($this->school->call('GET', '/catalog')->status())->not->toBe(402);
});

it('pasa de activa a atrasada, solo lectura y cerrada según la fecha', function (int $ends, bool $trial, string $state): void {
    ($this->give)([], $ends, $trial);
    expect(($this->state)())->toBe($state);
})->with([[0, false, 'ACTIVE'], [-1, false, 'LATE'], [-15, false, 'LATE'], [-16, false, 'READ_ONLY'], [-45, false, 'READ_ONLY'], [-46, false, 'ENDED'], [0, true, 'TRIAL'], [-1, true, 'READ_ONLY'], [-30, true, 'READ_ONLY'], [-31, true, 'ENDED']]);

it('en solo lectura se mira y se termina lo empezado, pero no se agrega; cerrada, nadie entra', function (): void {
    ($this->as)('docente');
    $id = $this->school->call('POST', '/courses', ['title' => 'Uno'])->json('data.id');
    ($this->give)([], -20);
    $this->school->call('GET', "/courses/$id")->assertOk();
    $this->school->call('POST', '/courses', ['title' => 'Dos'])->assertStatus(402)->assertJsonPath('code', 'READ_ONLY');
    $this->school->call('PUT', '/quiz-attempts/'.Str::uuid().'/questions/'.Str::uuid(), [])->assertStatus(403);   // solo el rol lo detiene
    ($this->as)('ana');
    $this->school->call('PUT', '/quiz-attempts/'.Str::uuid().'/questions/'.Str::uuid(), ['response' => []])->assertNotFound();
    ($this->as)('admin');
    $this->school->call('GET', '/institution/plan')->assertOk()->assertJsonPath('data.state', 'READ_ONLY');
    ($this->give)([], -60);
    $this->school->call('GET', '/session')->assertForbidden()->assertJsonPath('code', 'INSTITUTION_ENDED');
});

it('la administración ve su plan y pide otro; ni un docente ni la aplicación lo cambian', function (): void {
    ($this->give)(['STUDENTS' => 4]);
    School::db()->table('plans')->where('code', 'BUSINESS')->update(['is_public' => true]);
    ($this->as)('docente');
    $this->school->call('GET', '/institution/plan')->assertForbidden();
    ($this->as)('admin');
    $data = $this->school->call('GET', '/institution/plan')->assertOk()->json('data');
    expect($data['usage'][0])->toBe(['key' => 'STUDENTS', 'name' => 'Alumnos', 'used' => 0, 'limit' => 4])->and(array_column($data['plans'], 'name'))->toBe(['Business'])->and($data['price'])->toEqual(590);
    $this->school->call('POST', '/institution/plan/request', ['plan' => 'Business', 'message' => 'Desde marzo.'])->assertStatus(202);
    $lead = School::db()->table('platform_leads')->where('client_id', $this->school->tenant)->sole();
    expect([$lead->plan, $lead->email, $lead->interest])->toBe(['Business', 'admin@ejemplo.test', 'Colegio de Prueba'])->and($lead->message)->toContain('Desde marzo.');
    School::db()->table('plans')->where('code', 'BUSINESS')->update(['is_public' => false]);
    foreach (['tenant_subscriptions', 'tenant_limit_overrides', 'tenant_payments'] as $table) {
        expect(School::db()->scalar("select has_table_privilege('nexo_app', ?, 'UPDATE')", [$table]))->toBeFalse();
    }
});

it('registrar un pago renueva desde donde venció y conserva los límites que ya tenía', function (): void {
    ($this->give)(['STUDENTS' => 900, 'STORAGE_MB' => 1], -5);
    $pay = fn (array $over = []) => ($this->team)('POST', "/clients/{$this->school->tenant}/payments", ['kind' => 'RENEW', 'plan_id' => ($this->planId)('PROFESIONAL'), 'amount' => 590, 'method' => 'YAPE', 'reference' => $this->reference, 'paid_on' => ($this->day)(0), 'period' => 'MONTH', ...$over]);
    $this->reference = Str::random(12);
    $client = $pay()->assertOk()->json('data');
    $start = Carbon::parse(($this->day)(-4));
    expect($client['plan'])->toMatchArray(['state' => 'ACTIVE', 'ends_on' => $start->copy()->addMonthNoOverflow()->subDay()->toDateString()])->and($client['payments'][0])->toMatchArray(['covers_from' => $start->toDateString(), 'amount' => 590]);
    $limits = json_decode(School::db()->table('tenant_subscriptions')->where('tenant_id', $this->school->tenant)->value('limits_json'), true);
    expect([$limits['STUDENTS'], $limits['STORAGE_MB'], $limits['COURSES']])->toBe([900, 30720, null]);
    $pay(['reference' => ' '.mb_strtoupper($this->reference)])->assertJsonValidationErrorFor('reference');
    $pay(['plan_id' => ($this->planId)('PRUEBA'), 'reference' => Str::random()])->assertJsonValidationErrorFor('plan_id');

    // Se equivocó: queda como estaba, y el número se puede volver a usar
    ($this->team)('POST', "/clients/{$this->school->tenant}/payments/{$client['payments'][0]['id']}/void", ['reason' => 'Era de otro cliente'])->assertOk()->assertJsonPath('data.plan.state', 'LATE')->assertJsonPath('data.plan.ends_on', ($this->day)(-5));
    $pay()->assertOk();

    // Subir a mitad del periodo cambia los límites hoy, no la fecha
    $ends = School::db()->table('tenant_subscriptions')->where('tenant_id', $this->school->tenant)->value('ends_on');
    $pay(['kind' => 'UPGRADE', 'plan_id' => ($this->planId)('BUSINESS'), 'amount' => 300, 'reference' => Str::random()])->assertOk()->assertJsonPath('data.plan.name', 'Business')->assertJsonPath('data.plan.ends_on', $ends)->assertJsonPath('data.plan.price', 1190);
    expect(School::db()->scalar("select app.plan_cap(?, 'STUDENTS')", [$this->school->tenant]))->toBe(1000);
    ($this->as)('admin');
    expect(json_encode($this->school->call('GET', '/audit')->json('data'), JSON_UNESCAPED_UNICODE))->toContain('registró el pago del plan Business')->toContain('anuló un pago del plan');
});

it('una excepción manda mientras dura', function (): void {
    ($this->give)(['COURSES' => 0]);
    $grant = ($this->team)('POST', "/clients/{$this->school->tenant}/grants", ['key' => 'COURSES', 'value' => 1, 'until' => ($this->day)(5), 'reason' => 'Campaña de verano'])->assertOk()->json('data.overrides.0');
    ($this->as)('docente');
    $this->school->call('POST', '/courses', ['title' => 'Uno'])->assertCreated();
    School::db()->table('tenant_limit_overrides')->where('id', $grant['id'])->update(['until' => ($this->day)(-1)]);
    $this->school->call('POST', '/courses', ['title' => 'Dos'])->assertStatus(402);
    ($this->team)('DELETE', "/clients/{$this->school->tenant}/grants/{$grant['id']}")->assertOk()->assertJsonPath('data.overrides', []);
});

it('bajar un límite rige para cuentas nuevas; a las demás se les anuncia con 30 días', function (): void {
    $keys = School::db()->table('plan_limits')->where('plan_id', ($this->planId)('BUSINESS'))->pluck('value', 'key')->all();
    $body = ['name' => 'Plan '.Str::random(6), 'price_month' => 100, 'price_year' => null, 'public' => false, 'active' => true, 'limits' => [...$keys, 'STUDENTS' => 50]];
    ($this->team)('POST', '/plans', $body)->assertOk();
    $plan = School::db()->table('plans')->where('name', $body['name'])->value('id');
    ($this->team)('PUT', "/clients/{$this->school->tenant}/plan", ['plan_id' => $plan, 'price' => 100, 'period' => 'MONTH', 'ends_on' => ($this->day)(40)])->assertOk();
    ($this->team)('PUT', "/plans/$plan", [...$body, 'limits' => [...$body['limits'], 'STUDENTS' => 20]])->assertOk();
    $cap = fn () => School::db()->scalar("select app.plan_cap(?, 'STUDENTS')", [$this->school->tenant]);
    expect($cap())->toBe(50);
    ($this->team)('POST', "/plans/$plan/announce", ['on' => ($this->day)(29), 'note' => 'x'])->assertJsonValidationErrorFor('on');
    ($this->team)('POST', "/plans/$plan/announce", ['on' => ($this->day)(30), 'note' => 'Ajustamos los planes.'])->assertOk()->assertJsonPath('data.told', 1);
    // Pagó hasta el día 40: no se le cambia antes
    expect(School::db()->table('tenant_subscriptions')->where('tenant_id', $this->school->tenant)->value('next_limits_on'))->toBe(($this->day)(41))->and($cap())->toBe(50);
    dispatch_sync(new WatchPlans);
    expect(($this->told)('admin'))->toBe(['Tu plan va a cambiar']);
    ($this->as)('admin');
    expect($this->school->call('GET', '/institution/plan')->json('data.next.changes'))->toBe(['Alumnos: de 50 a 20']);
    School::db()->table('tenant_subscriptions')->where('tenant_id', $this->school->tenant)->update(['next_limits_on' => ($this->day)(0)]);
    expect($cap())->toBe(20);
});

it('avisa una vez, y solo a la administración, de los límites y del vencimiento', function (): void {
    ($this->give)(['STUDENTS' => 5, 'TEACHERS' => 1], 6);
    ($this->entered)($this->ana, ...array_map(fn (int $n): string => $this->school->person('STUDENT', "p$n@ejemplo.test"), range(1, 3)));
    dispatch_sync(new WatchPlans);
    dispatch_sync(new WatchPlans);
    expect(($this->told)('admin'))->toEqualCanonicalizing(['Tu plan se renueva el '.now('America/Lima')->addDays(6)->day.' de '.['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][now('America/Lima')->addDays(6)->month - 1], 'Te acercas a los alumnos de tu plan'])
        ->and(($this->told)('docente'))->toBe([]);
    ($this->entered)($this->school->person('STUDENT', 'p4@ejemplo.test'), $this->school->person('STUDENT', 'p5@ejemplo.test'));
    ($this->give)(['STUDENTS' => 5, 'TEACHERS' => 1], -3);
    dispatch_sync(new WatchPlans);
    expect(($this->told)('admin'))->toHaveCount(5)->toContain('Entraron más alumnos de los que trae tu plan', 'Ya no se pueden crear más cuentas de alumnos', 'Tu pago está atrasado');
});

it('cada quien del equipo ve y cambia solo lo suyo', function (string $role, array $may): void {
    ($this->give)();
    $as = fn (string $method, string $path) => asTeam($this, $this->person)->json($method, PLATFORM.$path)->status() !== 403;
    $this->person = platformAdmin(role: $role);
    $t = $this->school->tenant;
    expect(['planes' => $as('GET', '/plans'), 'editar' => $as('POST', '/plans'), 'clientes' => $as('GET', '/clients'), 'cobros' => $as('GET', '/money'), 'pagar' => $as('POST', "/clients/$t/payments"), 'conceder' => $as('POST', "/clients/$t/grants")])
        ->toBe(array_combine(['planes', 'editar', 'clientes', 'cobros', 'pagar', 'conceder'], $may));
})->with([['Soporte', [false, false, true, false, false, false]], ['Cobros', [true, false, true, true, true, false]], ['Ventas', [false, false, false, false, false, false]], ['Contenido', [false, false, false, false, false, false]]]);

it('cobros suma lo que entra al mes y lo vencido, y cada mañana llega el resumen', function (): void {
    ($this->give)([], -3);
    $money = ($this->team)('GET', '/money')->assertOk()->json('data');
    expect(array_column($money['late'], 'id'))->toContain($this->school->tenant)->and($money['monthly'])->toBeGreaterThanOrEqual(590);
    School::db()->table('ai_credit_config')->update(['storage_gb_usd' => 0.5]);
    $plans = collect(($this->team)('GET', '/plans')->assertOk()->assertJsonPath('data.notice_days', 30)->json('data.plans'));
    School::db()->table('ai_credit_config')->update(['storage_gb_usd' => null]);
    // Con clientes o sin ellos, cada plan dice lo que cuesta
    expect($plans->every(fn (array $p): bool => array_key_exists('ai_usd', $p['use']) && array_key_exists('storage_usd', $p['use'])))->toBeTrue()
        ->and($plans->firstWhere('code', 'PROFESIONAL')['use']['storage_usd'] ?? $plans->firstWhere('name', 'Profesional')['use']['storage_usd'])->not->toBeNull();
    (new MorningReport)->handle(app(ClientPlans::class));
    Mail::assertQueued(TeamLetter::class, fn (TeamLetter $m): bool => $m->hasTo($this->owner->email) && str_contains($m->body, "Pagos vencidos\n") && str_contains($m->body, 'Colegio de Prueba: S/ 590.00, hace 3 días'));
});

it('la página de precios muestra los planes publicados y vuelve a los escritos si no hay ninguno', function (): void {
    $offered = fn (): array => $this->getJson('http://nexoskill.test/api/v1/landing')->assertOk()->json('data.offered');
    expect($offered())->toBe([]);
    School::db()->table('plans')->where('code', 'BUSINESS')->update(['is_public' => true]);
    $plan = $offered()[0];
    School::db()->table('plans')->where('code', 'BUSINESS')->update(['is_public' => false]);
    expect($plan)->toMatchArray(['title' => 'Business', 'price' => 'S/ 1,190 al mes'])->and($plan['text'])->toContain('Hasta 1,000 alumnos')->toContain('Certificados')->toContain('Conexión con Moodle')->not->toContain('Dominio')->not->toContain('IA');
});

it('sin marca propia en su plan se guarda el logo, y los colores quedan como estaban', function (): void {
    ($this->give)(['OWN_BRAND' => 0]);
    ($this->as)('admin');
    // Aunque el equipo la haya dejado encendida, manda el plan: la pantalla y el servidor dicen lo mismo
    $this->school->call('GET', '/institution')->assertOk()->assertJsonPath('data.own_brand', false);
    $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#123456'])->assertOk()->assertJsonPath('data.brand_color', '#b0124a');
    $this->school->call('POST', '/institution/logo', ['logo' => UploadedFile::fake()->image('logo.png', 300, 100)])->assertOk();
    ($this->give)(['OWN_BRAND' => 1]);
    $this->school->call('GET', '/institution')->assertJsonPath('data.own_brand', true);
});
