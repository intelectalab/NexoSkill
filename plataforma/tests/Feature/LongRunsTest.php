<?php

declare(strict_types=1);

use App\Modules\Agenda\Application\SendReminders;
use App\Modules\Billing\Application\WatchPlans;
use App\Modules\Notices\Application\RemindDeadlines;
use App\Modules\Notices\Application\RemindStudents;
use App\Modules\Notices\Mail\Notice;
use App\Modules\Sales\Application\RemindInstallments;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

/** Lo que solo se ve al pasar el tiempo: semanas de avisos, meses de cuotas y muchas cuentas a la vez. */
beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->notices = fn (string $user): array => School::db()->table('notifications')->where('user_id', $user)->orderBy('created_at')->get(['payload', 'action_path', 'template_code'])
        ->map(fn (object $n): array => ['title' => json_decode($n->payload, true)['title'], 'body' => json_decode($n->payload, true)['body'], 'path' => $n->action_path, 'code' => $n->template_code])->all();
});

it('en 14 días con entregas, ningún aviso se repite ni sobra, y llega como máximo un correo de recordatorio al día', function (): void {
    $this->travelTo('2027-03-01 13:00:00');   // lunes, 8:00 en Lima
    foreach (['docente' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Historia'])->json('data');
    $tasks = [];
    // Ocho tareas en dos semanas; el 5, dos el mismo día
    foreach (['02', '04', '05', '05', '08', '10', '12', '13'] as $n => $day) {
        $title = 'Tarea '.($n + 1);
        $items = $this->school->call('POST', "/courses/{$course['id']}/items", ['type' => 'TASK', 'section_id' => $course['sections'][0]['id'], 'title' => $title, 'graded' => ['text' => 'Escribe', 'due_at' => "2027-03-{$day}T23:00:00Z", 'late' => 'NO', 'penalty' => null,
            'allow_text' => true, 'allow_file' => false, 'types' => ['PDF'], 'max_files' => 1, 'max_mb' => 5, 'criteria' => []]])->assertCreated()->json('data.sections.0.items');
        $tasks[$title] = collect($items)->firstWhere('title', $title)['id'];
    }
    $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$this->ana, $this->beto]])->assertOk();
    $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

    // Ana entrega las impares con dos días de adelanto, o apenas empieza; Beto, ninguna
    $handsIn = ['Tarea 1' => '01 14', 'Tarea 3' => '03 14', 'Tarea 5' => '06 14', 'Tarea 7' => '10 14'];
    $done = $seen = [];
    /** @var list<array{who: string, day: string, title: string, body: string, code: string, mailed: bool}> $said con el día simulado: la base pone el suyo */
    $said = [];
    for ($hour = 0; $hour < 14 * 24; $hour++) {
        $this->travelTo(Carbon::parse('2027-03-01 13:05:00')->addHours($hour));
        foreach ($handsIn as $title => $at) {
            if (! isset($done[$title]) && now()->gte(Carbon::parse('2027-03-'.str_replace(' ', 'T', $at).':00:00Z'))) {
                ($this->as)('ana');
                $this->school->call('PUT', "/learn/courses/{$course['id']}/tasks/{$tasks[$title]}", ['text' => 'Mi trabajo', 'file_ids' => [], 'submit' => true])->assertSuccessful();
                $done[$title] = now()->toIso8601String();
            }
        }
        app()->call([new RemindDeadlines, 'handle']);
        app()->call([new SendReminders, 'handle']);
        now()->hour === 13 && app()->call([new RemindStudents, 'handle']);
        foreach (School::db()->table('notifications')->whereIn('user_id', [$this->ana, $this->beto])->whereNotIn('id', $seen)->get() as $n) {
            $seen[] = $n->id;
            $payload = json_decode($n->payload, true);
            $said[] = ['who' => $n->user_id, 'day' => now('America/Lima')->toDateString(), 'title' => $payload['title'], 'body' => $payload['body'], 'code' => $n->template_code, 'mailed' => $payload['mailed'] ?? false];
        }
    }

    foreach ([$this->ana, $this->beto] as $who) {
        $all = ($this->notices)($who);
        $same = array_map(fn (array $n): string => "{$n['title']}|{$n['body']}|{$n['path']}", $all);
        expect(array_diff_assoc($same, array_unique($same)))->toBe([]);
    }
    // De lo que ya entregó no se le vuelve a hablar
    foreach (array_filter($said, fn (array $n): bool => $n['who'] === $this->ana) as $n) {
        foreach ($done as $title => $when) {
            if ($n['code'] === 'REMINDER' && str_contains($n['title'].' '.$n['body'], $title)) {
                expect($n['day'] <= Carbon::parse($when)->setTimezone('America/Lima')->toDateString())->toBeTrue("{$n['title']} llegó el {$n['day']}");
            }
        }
    }
    expect(count(array_filter(($this->notices)($this->beto), fn (array $n): bool => $n['code'] === 'REMINDER')))->toBeGreaterThan(5);
    $mailed = array_count_values(array_map(fn (array $n): string => "{$n['who']} {$n['day']}", array_filter($said, fn (array $n): bool => $n['code'] === 'REMINDER' && $n['mailed'])));
    expect($mailed)->not->toBe([])->and(max($mailed))->toBe(1);
    // Con la matrícula y los recordatorios, nadie recibe más correos que días
    foreach (['ana', 'beto'] as $who) {
        expect(Mail::sent(Notice::class, fn (Notice $m): bool => $m->hasTo("$who@ejemplo.test"))->count())->toBeLessThanOrEqual(14);
    }
});

it('en seis meses cada pago abre su módulo y nada más, aunque llegue tarde, junto o adelantado', function (): void {
    $this->travelTo('2027-01-31 15:00:00');
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'HIGHER', 'template_json' => '{"off":[]}']);
    foreach (['admin' => 'COORDINATOR', 'puntual' => 'STUDENT', 'tarde' => 'STUDENT', 'junto' => 'STUDENT', 'adelanta' => 'STUDENT', 'deja' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    ($this->as)('admin');
    $course = $this->school->call('POST', '/courses', ['title' => 'Seguridad'])->json('data.id');
    foreach (['Bienvenida', 'Módulo 1', 'Módulo 2', 'Módulo 3', 'Módulo 4', 'Módulo 5'] as $title) {
        $sections = $this->school->call('POST', "/courses/$course/sections", ['title' => $title])->json('data.sections');
        $this->school->call('POST', "/courses/$course/items", ['section_id' => end($sections)['id'], 'type' => 'LINK', 'title' => "Lectura de $title", 'url' => 'https://ejemplo.test/'])->assertCreated();
    }
    School::asSystem(fn ($db) => $db->table('course_sections')->where('course_id', $course)->whereRaw('position = (select min(s.position) from course_sections s where s.course_id = course_sections.course_id)')->delete());
    $this->school->call('PUT', "/sales/offers/$course/modules", ['initial' => '100', 'amounts' => ['150', '150', '150', '150', '150'], 'first_part' => 'NEXT_MONTH', 'first_part_on' => null, 'due_day' => 5, 'full_discount' => 0, 'sells_to' => 'ALL', 'in_order' => false,
        'opens_unpaid' => false, 'paid_certificate' => false, 'initial_opens_first' => false, 'opens' => null, 'listed' => true, 'featured' => false])->assertOk();
    $this->school->call('POST', "/courses/$course/publish")->assertOk();

    // En qué día paga cada quien sus cuotas, contado desde que vence la que toca
    $plans = [
        'puntual' => ['2027-02-05' => 1, '2027-03-05' => 1, '2027-04-05' => 1, '2027-05-05' => 1, '2027-06-05' => 1],
        'tarde' => ['2027-02-25' => 1, '2027-03-30' => 1, '2027-04-28' => 1, '2027-06-03' => 1, '2027-07-01' => 1],
        'junto' => ['2027-04-10' => 3, '2027-06-20' => 2],
        'adelanta' => ['2027-02-02' => 5],
        'deja' => ['2027-02-05' => 1],
    ];
    foreach (array_keys($plans) as $who) {
        $this->school->call('POST', '/sales', ['student_id' => $this->$who, 'product_id' => $course, 'bundle' => false, 'modules' => true, 'paid' => 1, 'method' => 'CASH'])->assertCreated();
    }
    $context = app(TenantContext::class);
    $orders = fn (string $who): array => $context->runForTenant($this->school->tenant, fn (): array => $context->elevate(fn (): array => DB::table('sales_orders')->where('student_id', $this->$who)->orderBy('number')->get(['id', 'status', 'total', 'part'])->all()));
    $open = function (string $who) use ($course): array {
        ($this->as)($who);
        $sections = $this->school->call('GET', "/learn/courses/$course")->assertOk()->json('data.sections');
        ($this->as)('admin');

        return array_values(array_map(fn (array $s): string => $s['title'], array_filter($sections, fn (array $s): bool => in_array($s['module']['reason'] ?? null, ['OPEN', 'DONE'], true))));
    };
    $parts = ['Bienvenida', 'Módulo 1', 'Módulo 2', 'Módulo 3', 'Módulo 4', 'Módulo 5'];
    $paid = array_fill_keys(array_keys($plans), 0);

    for ($day = Carbon::parse('2027-02-01 15:00:00'); $day->lt('2027-08-01'); $day = $day->copy()->addDay()) {
        $this->travelTo($day);
        ($this->as)('admin');
        foreach ($plans as $who => $when) {
            $now = $when[$day->toDateString()] ?? 0;
            for ($n = 0; $n < $now; $n++) {
                $next = array_values(array_filter($orders($who), fn (object $o): bool => $o->status === 'PENDING'))[0];
                $this->school->call('POST', "/sales/receivables/{$next->id}/pay", ['method' => 'CASH'])->assertNoContent();
                $paid[$who]++;
            }
            // Al pagar y a mitad de cada mes
            if ($now > 0 || $day->day === 20) {
                expect($open($who))->toBe(array_slice($parts, 0, 1 + $paid[$who]), "$who el {$day->toDateString()}");
            }
        }
        app()->call([new RemindInstallments, 'handle']);
    }

    foreach (['puntual', 'tarde', 'junto', 'adelanta'] as $who) {
        $all = $orders($who);
        expect(array_column($all, 'status'))->toBe(array_fill(0, 6, 'PAID'))->and(array_sum(array_map(fn (object $o): float => (float) $o->total, $all)))->toBe(850.0);
    }
    expect(array_count_values(array_column($orders('deja'), 'status')))->toBe(['PAID' => 2, 'PENDING' => 4]);
    foreach (array_keys($plans) as $who) {
        $same = array_map(fn (array $n): string => "{$n['title']}|{$n['body']}|{$n['path']}", ($this->notices)($this->$who));
        expect(array_diff_assoc($same, array_unique($same)))->toBe([], $who);
    }
    // Quien pagó todo por adelantado no recibe ni un recordatorio
    expect(array_filter(($this->notices)($this->adelanta), fn (array $n): bool => str_contains(mb_strtolower($n['title']), 'vence') || str_contains(mb_strtolower($n['title']), 'venció')))->toBe([]);
});

it('al bajar un límite con 20 cuentas, nadie pierde nada y cada una recibe un solo aviso', function (): void {
    $owner = platformAdmin();
    $team = fn (string $method, string $path, array $data = []) => asTeam($this, $owner)->json($method, "http://admin.nexoskill.test/api/v1/platform$path", $data)->assertOk();
    $keys = School::db()->table('plan_limits')->where('plan_id', School::db()->table('plans')->where('code', 'BUSINESS')->value('id'))->pluck('value', 'key')->all();
    $body = ['name' => 'Plan '.Str::random(6), 'price_month' => 100, 'price_year' => null, 'public' => false, 'active' => true, 'limits' => [...$keys, 'STUDENTS' => 50]];
    $team('POST', '/plans', $body);
    $plan = School::db()->table('plans')->where('name', $body['name'])->value('id');
    $day = fn (int $days): string => now('America/Lima')->addDays($days)->toDateString();
    $places = [];
    foreach (range(1, 20) as $n) {
        $place = new School($this);
        $admin = $place->person('COORDINATOR', "admin$n@ejemplo.test");
        foreach (range(1, 3) as $s) {
            $place->person('STUDENT', "s$n-$s@ejemplo.test");
        }
        $team('PUT', "/clients/{$place->tenant}/plan", ['plan_id' => $plan, 'price' => 100, 'period' => 'MONTH', 'ends_on' => $day(5 + $n * 3)]);
        $places[$place->tenant] = $admin;
    }
    $team('PUT', "/plans/$plan", [...$body, 'limits' => [...$body['limits'], 'STUDENTS' => 2]]);
    $cap = fn (string $tenant): int => (int) School::db()->scalar("select app.plan_cap(?, 'STUDENTS')", [$tenant]);
    foreach (array_keys($places) as $tenant) {
        expect($cap($tenant))->toBe(50);
    }
    expect($team('POST', "/plans/$plan/announce", ['on' => $day(30), 'note' => 'Ajustamos los planes.'])->json('data.told'))->toBe(20);
    foreach (range(1, 3) as $_) {
        app()->call([new WatchPlans, 'handle']);
    }
    $told = fn (string $admin): array => School::db()->table('notifications')->where('user_id', $admin)->where('template_code', 'PLAN')->pluck('payload')->map(fn (string $p): string => json_decode($p)->title)->filter(fn (string $t): bool => str_contains($t, 'cambiar'))->values()->all();
    foreach ($places as $tenant => $admin) {
        expect($told($admin))->toBe(['Tu plan va a cambiar']);
        // Llega el día: el límite baja, y sus tres alumnos siguen ahí
        School::db()->table('tenant_subscriptions')->where('tenant_id', $tenant)->update(['next_limits_on' => $day(0)]);
        expect($cap($tenant))->toBe(2)->and(School::db()->table('users')->where('tenant_id', $tenant)->where('status', 'ACTIVE')->count())->toBe(4);
    }
});
