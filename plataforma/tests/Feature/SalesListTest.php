<?php

declare(strict_types=1);

use App\Shared\Files\SheetReader;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2027-03-20 12:00:00');
    $this->school = (new School($this))->asAdmin();
    $this->admin = School::db()->table('users')->where('tenant_id', $this->school->tenant)->value('id');
    $this->other = $this->school->person('COORDINATOR', 'caja@ejemplo.test');
    $this->ana = $this->school->person('STUDENT', 'ana@ejemplo.test');
    $this->course = $this->school->call('POST', '/courses', ['title' => 'Matemática'])->assertCreated()->json('data.id');
    $this->number = 0;
    $this->system = fn (Closure $do) => app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate($do));
    // Ventas ya registradas, escritas de una vez: por pantalla serían minutos
    $this->sold = fn (array $sales) => ($this->system)(function () use ($sales): void {
        $orders = $items = [];
        foreach ($sales as $sale) {
            $paid = ($sale['status'] ?? 'PAID') === 'PAID';
            $orders[] = $row = ['id' => (string) Str::uuid(), 'tenant_id' => $this->school->tenant, 'number' => ++$this->number, 'student_id' => $this->ana, 'total' => '100', 'status' => 'PAID', 'method' => 'YAPE', 'reference' => null,
                'created_by' => $this->admin, 'created_at' => '2027-03-01 15:00:00+00', 'paid_at' => $paid ? '2027-03-10 15:00:00+00' : null, 'confirmed_by' => $paid ? $this->admin : null, ...array_diff_key($sale, ['course' => 1, 'title' => 1])];
            $items[] = ['tenant_id' => $row['tenant_id'], 'order_id' => $row['id'], 'course_id' => $sale['course'] ?? null, 'title' => $sale['title'] ?? 'Física', 'price' => $row['total']];
        }
        foreach (array_chunk($orders, 500) as $i => $chunk) {
            DB::table('sales_orders')->insert($chunk);
            DB::table('sales_order_items')->insert(array_slice($items, $i * 500, 500));
        }
    });
    $this->list = fn (string $query) => $this->school->call('GET', "/sales?$query")->assertOk();
    $this->excel = function (string $path): array {
        $file = $this->school->call('GET', $path)->assertOk()->baseResponse->getFile()->getPathname();

        return array_values(iterator_to_array(SheetReader::rows($file, 'xlsx')));
    };
});

it('con 500 ventas pagina de 25 y ordena por monto sobre todas, no solo sobre las que se ven', function (): void {
    ($this->sold)(array_map(fn (int $n): array => ['total' => (string) (($n * 37) % 503 + 1)], range(1, 500)));
    ($this->list)('status=PAID')->assertJsonCount(25, 'data')->assertJsonPath('meta', ['total' => 500, 'page' => 1, 'pages' => 20])->assertJsonPath('data.0.number', 500);
    $most = ($this->list)('status=PAID&sort=amount&down=1')->json('data.*.total');
    $all = array_map(fn (int $n): int => ($n * 37) % 503 + 1, range(1, 500));
    rsort($all);
    expect(array_map(intval(...), $most))->toBe(array_slice($all, 0, 25));
    ($this->list)('status=PAID&sort=amount&page=20')->assertJsonPath('data.24.total', "$all[0].00");
});

it('filtra por método, curso, monto y mes, y el total es el de lo filtrado', function (): void {
    ($this->sold)([
        ['method' => 'CASH', 'total' => '50', 'course' => $this->course, 'title' => 'Matemática'],
        ['method' => 'CASH', 'total' => '70.50', 'paid_at' => '2027-02-10 15:00:00+00'],
        // El 31 de marzo a las 11 de la noche en Lima ya es abril en el servidor
        ['method' => 'CASH', 'total' => '30', 'paid_at' => '2027-04-01 04:00:00+00'],
        ['method' => 'YAPE', 'total' => '900'],
    ]);
    ($this->list)('status=PAID&method=CASH&from=2027-03-01&to=2027-03-31')->assertJsonCount(2, 'data')->assertJsonPath('sum', ['total' => '80.00', 'count' => 2]);
    ($this->list)("status=PAID&course={$this->course}")->assertJsonPath('sum', ['total' => '50.00', 'count' => 1]);
    ($this->list)('status=PAID&min=60&max=100')->assertJsonPath('sum', ['total' => '70.50', 'count' => 1]);
    $this->school->call('GET', '/sales?status=PAID&sort=total')->assertJsonValidationErrorFor('sort');
    $this->school->call('GET', '/sales?from=ayer')->assertJsonValidationErrorFor('from');
});

it('busca un apellido con más de 200 coincidencias y salen todas sus ventas, también la de quien está suspendido', function (): void {
    $who = [];
    School::asSystem(function ($db) use (&$who): void {
        $role = $db->table('roles')->where('tenant_id', $this->school->tenant)->where('base_role', 'STUDENT')->value('id');
        foreach (range(1, 230) as $n) {
            $who[] = $id = (string) Str::uuid();
            $db->table('users')->insert(['tenant_id' => $this->school->tenant, 'id' => $id, 'first_name' => "Alumno$n", 'last_name' => 'Quispe', 'email' => "q$n@ejemplo.test"]);
            $db->table('user_roles')->insert(['tenant_id' => $this->school->tenant, 'user_id' => $id, 'role_id' => $role]);
        }
        $db->table('users')->where('tenant_id', $this->school->tenant)->where('id', $who[0])->update(['status' => 'SUSPENDED']);
    });
    ($this->sold)([['total' => '5'], ...array_map(fn (string $id): array => ['student_id' => $id], $who)]);
    ($this->list)('status=PAID&q=quispe')->assertJsonPath('meta.total', 230)->assertJsonPath('sum.total', '23000.00');
    ($this->list)('status=PAID&q=quispe%20alumno1')->assertJsonPath('data.0.who', 'Alumno199 Quispe');
    // El número de orden se sigue encontrando
    ($this->list)('status=PAID&q=%231')->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.total', '5.00');
    // Y ordenar por nombre también es sobre todas
    ($this->list)('status=PAID&sort=who&down=1')->assertJsonPath('data.0.who', 'Ana Prueba');
});

it('la caja de una persona en un día, por lo cobrado o por lo registrado', function (): void {
    ($this->sold)([
        ['total' => '10', 'confirmed_by' => $this->other, 'paid_at' => '2027-03-15 15:00:00+00', 'created_at' => '2027-03-02 15:00:00+00'],
        ['total' => '20', 'confirmed_by' => $this->other, 'paid_at' => '2027-03-16 15:00:00+00', 'created_at' => '2027-03-15 15:00:00+00'],
        ['total' => '40', 'paid_at' => '2027-03-15 15:00:00+00'],
        ['total' => '80', 'method' => 'ONLINE', 'confirmed_by' => null, 'created_by' => $this->ana, 'paid_at' => '2027-03-15 15:00:00+00'],
    ]);
    $day = "status=PAID&by={$this->other}&from=2027-03-15&to=2027-03-15";
    ($this->list)($day)->assertJsonPath('sum', ['total' => '10.00', 'count' => 1])->assertJsonPath('data.0.by', 'Ana Prueba');
    ($this->list)("$day&on=CREATED")->assertJsonPath('sum', ['total' => '20.00', 'count' => 1]);
    ($this->list)('status=PAID&method=ONLINE')->assertJsonPath('data.0.by', null);
    $people = $this->school->call('GET', '/sales/filters')->assertOk()->json('data.people.*.id');
    expect($people)->toHaveCount(2)->toContain($this->admin, $this->other);
});

it('lo avisado junto cuenta una vez, con todo su monto', function (): void {
    $plan = (string) Str::uuid();
    $first = (string) Str::uuid();
    $part = ['status' => 'REVIEW', 'plan_id' => $plan, 'parts' => 2, 'due_on' => '2027-03-20', 'reported_at' => '2027-03-10 15:00:00+00'];
    ($this->sold)([[...$part, 'id' => $first, 'part' => 1], [...$part, 'part' => 2]]);
    ($this->system)(fn () => DB::table('sales_orders')->where('tenant_id', $this->school->tenant)->where('part', 2)->update(['paid_with' => $first]));
    ($this->list)('status=REVIEW')->assertJsonCount(1, 'data')->assertJsonPath('data.0.amount', '200.00')->assertJsonPath('sum', ['total' => '200.00', 'count' => 1]);
    ($this->list)('status=REVIEW&min=150')->assertJsonCount(1, 'data');
});

it('el Excel trae exactamente lo filtrado, su total y qué filtros se pusieron, sin fórmulas', function (): void {
    ($this->sold)([
        ...array_map(fn (int $n): array => ['method' => 'CASH', 'total' => '10.25'], range(1, 510)),
        ['method' => 'CASH', 'total' => '1', 'title' => '=1+1', 'reference' => '-5'], ['method' => 'YAPE'],
    ]);
    $sum = ($this->list)('status=PAID&method=CASH&from=2027-03-01')->json('sum');
    $rows = ($this->excel)('/sales/export?status=PAID&method=CASH&from=2027-03-01');
    $about = array_column(array_slice($rows, 1, 5), 1, 0);
    expect($about)->toMatchArray(['Estado' => 'Pagadas', 'Método' => 'Efectivo', 'Cobradas desde' => '2027-03-01', 'Ventas' => '511'])
        ->and((float) $about['Total en PEN'])->toBe((float) $sum['total'])
        ->and($rows[6][4])->toBe('Monto')->and($rows)->toHaveCount(7 + 511)
        ->and(round(array_sum(array_map(floatval(...), array_column(array_slice($rows, 7), 4))), 2))->toBe((float) $sum['total'])
        ->and($rows[7][2])->toBe("'=1+1")->and($rows[7][6])->toBe("'-5")->and($rows[7][3])->toBe('Pago único')->and(array_unique(array_column(array_slice($rows, 7), 5)))->toBe(['Efectivo']);
});

it('las ventas de una institución no salen en otra, ni para quien no vende', function (): void {
    ($this->sold)([[]]);
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->call('DELETE', '/session');
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    foreach (['/sales', '/sales/filters', '/sales/export', '/sales/receivables/export'] as $path) {
        $this->school->call('GET', $path)->assertForbidden();
    }
    $this->school->call('DELETE', '/session');
    $near = (new School($this))->asAdmin();
    $near->call('GET', "/sales?status=PAID&course={$this->course}")->assertOk()->assertJsonPath('sum.count', 0);
    $near->call('GET', '/sales?status=PAID&q=ana')->assertOk()->assertJsonPath('meta.total', 0);
});

it('las cuotas se filtran, se ordenan y se descargan, y lo que se debe sigue el filtro', function (): void {
    $people = array_map(fn (int $n): string => $this->school->person('STUDENT', "deuda$n@ejemplo.test"), [1, 2, 3]);
    School::asSystem(fn ($db) => $db->table('users')->where('tenant_id', $this->school->tenant)->where('id', $people[1])->update(['last_name' => 'Zapata']));
    $sales = [];
    foreach ($people as $i => $id) {
        $plan = ['plan_id' => (string) Str::uuid(), 'parts' => 2, 'student_id' => $id, 'total' => (string) (100 * ($i + 1))];
        array_push($sales, [...$plan, 'part' => 1, 'due_on' => '2027-02-01'], [...$plan, 'part' => 2, 'due_on' => '2027-03-0'.($i + 1), 'status' => 'PENDING', 'method' => null, ...($i === 0 ? ['course' => $this->course, 'title' => 'Matemática'] : [])]);
    }
    ($this->sold)($sales);
    $dues = fn (string $query) => $this->school->call('GET', "/sales/receivables?$query")->assertOk();
    $dues('show=LATE')->assertJsonPath('sum', ['total' => '600.00', 'count' => 3])->assertJsonPath('data.0.due_on', '2027-03-01')->assertJsonPath('numbers.owing', 3);
    $dues('show=LATE&sort=total&down=1')->assertJsonPath('data.0.total', '300.00');
    $dues('show=LATE&sort=who&down=1')->assertJsonPath('data.0.who', 'Ana Zapata');
    $dues('show=LATE&q=zapata')->assertJsonPath('sum.total', '200.00')->assertJsonPath('numbers', ['late' => '200.00', 'due' => '0.00', 'owing' => 1]);
    $dues("show=LATE&course={$this->course}")->assertJsonPath('sum.total', '100.00');
    $dues('show=LATE&from=2027-03-02&to=2027-03-02&who=PERSON')->assertJsonPath('sum.count', 1);
    $dues('show=LATE&who=COMPANY')->assertJsonPath('sum.count', 0);
    $rows = ($this->excel)('/sales/receivables/export?show=LATE&min=150');
    expect(array_slice($rows[1], 0, 2))->toBe(['Estado', 'Vencidas'])->and(array_slice($rows[2], 0, 2))->toBe(['Importe desde', '150'])->and($rows)->toHaveCount(8)->and($rows[6][0])->toBe('Ana Zapata')->and($rows[6][3])->toBe('Cuota 2 de 2')->and((float) $rows[6][4])->toBe(200.0);
});

it('los interesados se ordenan en el servidor, sobre todos', function (): void {
    foreach (range(1, 27) as $n) {
        $id = $this->school->call('POST', '/sales/leads', ['name' => "Persona $n", 'email' => "p$n@ejemplo.test", 'source' => 'MANUAL'])->assertCreated()->json('data.id');
        $this->school->call('PUT', "/sales/leads/$id", ['amount' => (string) (($n * 5) % 27 + 1)])->assertOk();
    }
    $page = fn (string $query) => $this->school->call('GET', "/sales/leads?$query")->assertOk();
    $page('sort=amount&down=1')->assertJsonPath('meta.total', 27)->assertJsonPath('data.0.amount', '27.00');
    $page('sort=amount&page=2')->assertJsonPath('data.1.amount', '27.00');
    $this->school->call('GET', '/sales/leads?sort=tenant_id')->assertJsonValidationErrorFor('sort');
});

it('el Excel con miles de ventas las trae todas, una vez y en orden, sin repetir la consulta por cada lote', function (): void {
    // Todas del mismo monto: el empate es donde una fila se podía saltar
    ($this->sold)(array_map(fn (int $n): array => ['total' => '10'], range(1, 1300)));
    $heavy = 0;
    DB::listen(function ($query) use (&$heavy): void {
        str_contains($query->sql, ' offset ') && $heavy++;
    });
    $numbers = array_column(array_slice(($this->excel)('/sales/export?status=PAID&sort=amount'), 5), 0);
    expect(array_map(intval(...), $numbers))->toBe(range(1300, 1))->and($heavy)->toBe(0);
});

it('el Excel de cuotas también las trae todas, una vez y en su orden', function (): void {
    $sales = [];
    foreach (range(1, 620) as $n) {
        $plan = ['plan_id' => (string) Str::uuid(), 'parts' => 2, 'total' => (string) $n];
        array_push($sales, [...$plan, 'part' => 1, 'due_on' => '2027-02-01'], [...$plan, 'part' => 2, 'due_on' => '2027-03-01', 'status' => 'PENDING', 'method' => null]);
    }
    ($this->sold)($sales);
    $amounts = array_column(array_slice(($this->excel)('/sales/receivables/export?show=LATE&sort=total&down=1'), 5), 4);
    expect(array_map(intval(...), $amounts))->toBe(range(620, 1));
});

it('en Soporte se busca por nombre dentro de la consulta, también a quien está suspendido', function (): void {
    $this->school->call('DELETE', '/session');
    $this->school->signIn('ana@ejemplo.test')->assertOk();
    School::asSystem(fn ($db) => $db->table('users')->where('tenant_id', $this->school->tenant)->where('id', $this->ana)->update(['last_name' => 'Zevallos']));
    $this->school->call('POST', '/support', ['subject' => 'No abre', 'body' => 'El video', 'topic' => 'OTHER'])->assertCreated();
    School::asSystem(fn ($db) => $db->table('users')->where('tenant_id', $this->school->tenant)->where('id', $this->ana)->update(['status' => 'SUSPENDED']));
    $this->school->call('DELETE', '/session');
    $this->school->signIn('caja@ejemplo.test')->assertOk();
    $this->school->call('GET', '/support/desk?tray=ALL&q=zevallos')->assertOk()->assertJsonCount(1, 'data');
    $this->school->call('GET', '/support/desk?tray=ALL&q=nadie')->assertJsonCount(0, 'data');
});
