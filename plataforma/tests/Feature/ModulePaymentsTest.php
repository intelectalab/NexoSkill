<?php

declare(strict_types=1);

use App\Modules\Sales\Application\RemindInstallments;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2027-01-31 15:00:00');
    $this->school = new School($this);
    foreach ([['level' => 'HIGHER'], ['template_json' => '{"off":[]}']] as $change) {
        School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update($change);
    }
    foreach (['admin' => 'COORDINATOR', 'docente' => 'TEACHER', 'luis' => 'STUDENT', 'eva' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $this->$name)->update(['first_name' => ucfirst($name)]));
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->section = function (string $course, string $title): string {
        $sections = $this->school->call('POST', "/courses/$course/sections", ['title' => $title])->json('data.sections');
        $section = end($sections)['id'];
        $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'LINK', 'title' => "Lectura de $title", 'url' => 'https://ejemplo.test/'])->assertCreated();

        return $section;
    };
    $this->draft = function (int $modules = 5): string {
        $id = $this->school->call('POST', '/courses', ['title' => 'Seguridad'])->assertCreated()->json('data.id');
        ($this->section)($id, 'Bienvenida');
        // La que trae todo curso nuevo
        School::asSystem(fn ($db) => $db->table('course_sections')->where('course_id', $id)->whereRaw('position = (select min(s.position) from course_sections s where s.course_id = course_sections.course_id)')->delete());
        foreach (range(1, $modules) as $n) {
            ($this->section)($id, "Módulo $n");
        }

        return $id;
    };
    $this->price = fn (string $course, array $change = []) => $this->school->call('PUT', "/sales/offers/$course/modules", ['initial' => '100', 'amounts' => ['150', '150', '150', '150', '150'], 'first_part' => 'SAME_DAY', 'first_part_on' => null, 'due_day' => null, 'full_discount' => 0,
        'sells_to' => 'ALL', 'in_order' => false, 'opens_unpaid' => false, 'paid_certificate' => false, 'initial_opens_first' => false, 'opens' => null, 'listed' => true, 'featured' => false, ...$change]);
    $this->publish = fn (string $course) => $this->school->call('POST', "/courses/$course/publish");
    $this->course = function (array $change = []): string {
        $id = ($this->draft)();
        ($this->price)($id, $change)->assertOk();
        ($this->publish)($id)->assertOk();

        return $id;
    };
    /** La institución le vende a Luis y cobra los primeros pagos. */
    $this->sell = fn (string $course, int $paid = 1, string $who = 'luis'): string => $this->school->call('POST', '/sales', ['student_id' => $this->$who, 'product_id' => $course, 'bundle' => false, 'modules' => true, 'paid' => $paid, 'method' => 'CASH'])->assertCreated()->json('data.id');
    // Las ventas no las ve ni el equipo de NexoSkill: se leen como la institución
    $this->orders = fn (string $who = 'luis'): array => app(TenantContext::class)->runForTenant($this->school->tenant, fn (): array => app(TenantContext::class)->elevate(fn (): array => DB::table('sales_orders')->where('student_id', $this->$who)->orderBy('number')->get()->all()));
    $this->pay = fn (string $order) => $this->school->call('POST', "/sales/receivables/$order/pay", ['method' => 'CASH']);
    /** Cómo ve cada módulo quien estudia: su estado, por título. */
    $this->states = function (string $course, string $who = 'luis'): array {
        ($this->as)($who);
        $sections = $this->school->call('GET', "/learn/courses/$course")->assertOk()->json('data.sections');
        ($this->as)('admin');

        return array_map(fn (array $s): ?string => $s['module']['reason'] ?? null, array_column($sections, null, 'title'));
    };
    $this->open = fn (string $course, string $who = 'luis'): array => array_keys(array_filter(($this->states)($course, $who), fn (?string $s): bool => in_array($s, ['OPEN', 'DONE'], true)));
    $this->notices = fn (string $who): array => School::db()->table('notifications')->where('user_id', $this->$who)->where('template_code', 'SALE')->orderBy('created_at')->orderBy('id')->get()->map(fn (object $n): string => json_decode($n->payload)->title)->all();
    $this->remind = fn () => app()->call([new RemindInstallments, 'handle']);
    ($this->as)('admin');
});

it('arma el calendario según cuándo se paga la primera cuota', function (array $change, array $days): void {
    $course = ($this->course)($change);
    $offer = $this->school->call('GET', "/sales/offers/$course")->assertOk();
    expect(array_column($offer->json('data.modules.calendar'), 'due_on'))->toBe($days)->and($offer->json('data.modules.total'))->toBe('850.00');
    // Lo mismo ve quien compra, y con lo mismo se queda
    ($this->as)('luis');
    $this->school->call('GET', '/catalog')->assertJsonPath('data.0.modules.total', '850.00')->assertJsonPath('data.0.modules.calendar', $offer->json('data.modules.calendar'));
    $this->school->call('POST', "/catalog/$course", ['parts' => 6])->assertCreated();
    expect(array_column(($this->orders)(), 'due_on'))->toBe($days)->and(array_column(($this->orders)(), 'total'))->toBe(['100.00', '150.00', '150.00', '150.00', '150.00', '150.00'])
        ->and(array_column(($this->orders)(), 'kind'))->toBe(['INITIAL', 'MODULE', 'MODULE', 'MODULE', 'MODULE', 'MODULE']);
})->with([
    // Comprar el 31: donde no hay 31, vence el último día
    'el mismo día' => [[], ['2027-01-31', '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']],
    'un mes después' => [['first_part' => 'NEXT_MONTH'], ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30']],
    'en una fecha fija' => [['first_part' => 'DATE', 'first_part_on' => '2027-03-10'], ['2027-01-31', '2027-03-10', '2027-04-10', '2027-05-10', '2027-06-10', '2027-07-10']],
    'cada mes, el día 5' => [['first_part' => 'NEXT_MONTH', 'due_day' => 5], ['2027-01-31', '2027-02-05', '2027-03-05', '2027-04-05', '2027-05-05', '2027-06-05']],
]);

it('cada pago abre su módulo, y pedirlo directo sin pagar no sirve', function (): void {
    $course = ($this->course)();
    ($this->sell)($course);
    expect(($this->states)($course))->toBe(['Bienvenida' => 'OPEN', 'Módulo 1' => 'MODULE', 'Módulo 2' => 'MODULE', 'Módulo 3' => 'MODULE', 'Módulo 4' => 'MODULE', 'Módulo 5' => 'MODULE']);

    ($this->as)('luis');
    $sections = $this->school->call('GET', "/learn/courses/$course")->json('data.sections');
    expect($sections[2]['module'])->toMatchArray(['reason' => 'MODULE', 'at' => '2027-02-28', 'company' => false, 'part' => 2, 'paid' => false]);
    $this->school->call('GET', "/learn/courses/$course/items/{$sections[1]['items'][0]['id']}")->assertStatus(423);
    $this->school->call('GET', "/learn/courses/$course/items/{$sections[0]['items'][0]['id']}")->assertOk();

    // Quien compró lee qué abre cada pago suyo
    expect(array_column($this->school->call('GET', '/purchases')->json('data'), 'opens', 'part'))->toHaveKey(3, ['Módulo 2']);

    // Avisa dos cuotas de una sola operación: no abre nada hasta que la institución confirma, y no es deuda
    $second = ($this->orders)()[1]->id;
    $this->school->call('POST', "/purchases/$second/payment", ['method' => 'YAPE', 'reference' => 'OP-1', 'parts' => 2])->assertOk();
    expect(($this->open)($course))->toBe(['Bienvenida']);
    $this->school->call('GET', '/sales')->assertJsonCount(1, 'data')->assertJsonPath('data.0.together', ['parts' => 2, 'total' => '300.00']);
    $this->school->call('POST', "/sales/$second/confirm")->assertOk();
    expect(($this->open)($course))->toBe(['Bienvenida', 'Módulo 1', 'Módulo 2']);
    // Dos veces el mismo pago, no
    $this->school->call('POST', "/sales/$second/confirm")->assertJsonValidationErrorFor('order');
    ($this->pay)($second)->assertJsonValidationErrorFor('order');
});

it('dos cuotas atrasadas se pagan y abren los dos módulos, sin perder nada', function (): void {
    $course = ($this->course)();
    ($this->sell)($course, 2);
    $this->school->call('PUT', '/sales/overdue', ['overdue' => 'CLOSE_COURSE'])->assertOk();
    $this->travelTo('2027-04-10 15:00:00');
    ($this->as)('admin');
    // Lo abierto sigue abierto: la regla de cerrar el curso entero no se suma a esta
    expect(($this->open)($course))->toBe(['Bienvenida', 'Módulo 1']);
    $this->school->call('GET', '/sales/receivables')->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('numbers.late', '300.00')->assertJsonPath('numbers.owing', 1)->assertJsonPath('data.0.late_days', 41);
    $this->school->call('POST', '/sales/'.($this->orders)()[2]->id.'/confirm', ['method' => 'CASH', 'parts' => 2])->assertOk();
    expect(($this->open)($course))->toBe(['Bienvenida', 'Módulo 1', 'Módulo 2', 'Módulo 3']);
});

it('un módulo que ningún pago abre no aparece hasta que uno lo abra', function (): void {
    $course = ($this->draft)();
    ($this->price)($course, ['amounts' => ['150', '150', '150', '150']])->assertOk();
    expect(($this->publish)($course)->assertOk()->json('data.problem'))->toContain('«Módulo 5» no se abre con ningún pago');
    // Lo abre el mismo pago que otro
    $modules = array_column($this->school->call('GET', "/sales/offers/$course")->json('data.modules.modules'), 'part', 'id');
    expect(array_values($modules))->toBe([0, 1, 2, 3, 4, null]);
    ($this->price)($course, ['amounts' => ['150', '150', '150', '150'], 'opens' => array_map(fn (?int $p): int => $p ?? 4, $modules)])->assertOk();
    // Aparece solo, sin volver al curso
    $this->school->call('GET', "/courses/$course")->assertJsonPath('data.publish_problem', null)->assertJsonPath('data.has_changes', false);
    ($this->publish)($course)->assertOk();
    ($this->price)($course, ['amounts' => ['150'], 'opens' => $modules])->assertJsonValidationErrorFor('modules');

    // Si después de publicar se queda uno sin pago, deja de venderse
    ($this->price)($course, ['amounts' => ['150', '150', '150', '150'], 'opens' => $modules])->assertOk();
    ($this->as)('luis');
    $this->school->call('GET', '/catalog')->assertJsonCount(0, 'data');
    $this->school->call('POST', "/catalog/$course", ['parts' => 5])->assertNotFound();
});

it('cambiar cómo se vende no toca lo vendido', function (): void {
    $course = ($this->course)();
    ($this->sell)($course);
    ($this->price)($course, ['initial' => '500', 'amounts' => ['900'], 'initial_opens_first' => true, 'opens' => null])->assertOk();
    expect(array_column(($this->orders)(), 'total'))->toBe(['100.00', '150.00', '150.00', '150.00', '150.00', '150.00']);
    ($this->pay)(($this->orders)()[1]->id)->assertNoContent();
    expect(($this->open)($course))->toBe(['Bienvenida', 'Módulo 1']);
    // Ni volver a venderlo entero
    $this->school->call('PUT', "/sales/offers/$course", ['price' => '50', 'listed' => true])->assertOk();
    expect(($this->open)($course))->toBe(['Bienvenida', 'Módulo 1']);
});

it('un módulo agregado después de vender se abre al completar los pagos', function (): void {
    $course = ($this->course)();
    ($this->sell)($course, 5);
    $modules = array_column($this->school->call('GET', "/sales/offers/$course")->json('data.modules.modules'), 'part', 'id');
    ($this->price)($course, ['opens' => [...$modules, ($this->section)($course, 'Módulo 6') => 5]])->assertOk();
    ($this->publish)($course)->assertOk();
    expect(($this->states)($course)['Módulo 6'])->toBe('MODULE');
    ($this->pay)(($this->orders)()[5]->id)->assertNoContent();
    expect(($this->open)($course))->toHaveCount(7);
});

it('con «aprobar el anterior», pagar no basta', function (): void {
    $course = ($this->course)(['in_order' => true]);
    ($this->sell)($course, 3);
    expect(array_slice(($this->states)($course), 0, 4))->toBe(['Bienvenida' => 'OPEN', 'Módulo 1' => 'PREVIOUS', 'Módulo 2' => 'PREVIOUS', 'Módulo 3' => 'MODULE']);
    ($this->as)('luis');
    $sections = $this->school->call('GET', "/learn/courses/$course")->json('data.sections');
    $this->school->call('GET', "/learn/courses/$course/items/{$sections[1]['items'][0]['id']}")->assertStatus(423);
    $this->school->call('GET', "/learn/courses/$course/items/{$sections[0]['items'][0]['id']}")->assertOk();
    $now = ($this->states)($course);
    expect($now['Bienvenida'])->toBe('DONE')->and($now['Módulo 1'])->toBe('OPEN')->and($now['Módulo 2'])->toBe('PREVIOUS');
});

it('pagando todo junto hay descuento y se abre todo', function (): void {
    $course = ($this->course)(['full_discount' => 10]);
    ($this->as)('luis');
    $this->school->call('GET', '/catalog')->assertJsonPath('data.0.modules.full', '765.00');
    $order = $this->school->call('POST', "/catalog/$course", ['parts' => 1])->assertCreated()->assertJsonPath('data.total', '765.00')->json('data.id');
    ($this->as)('admin');
    $this->school->call('POST', "/sales/$order/confirm", ['method' => 'CASH'])->assertOk();
    expect(array_filter(($this->states)($course)))->toBe([]);
});

it('un cupón baja cada pago y la suma cuadra', function (): void {
    $course = ($this->course)(['initial' => '99.99']);
    $this->school->call('POST', '/sales/coupons', ['code' => 'VERANO', 'percent' => 15, 'courses' => null, 'max_uses' => 5, 'starts_on' => '2027-01-01', 'ends_on' => '2027-02-28', 'active' => true])->assertOk();
    ($this->as)('luis');
    $quote = $this->school->call('POST', '/catalog/quote', ['id' => $course, 'bundle' => false, 'coupon' => 'verano'])->assertOk()->json('data');
    $this->school->call('POST', "/catalog/$course", ['parts' => 6, 'coupon' => 'verano'])->assertCreated();
    $paid = array_column(($this->orders)(), 'total');
    expect($paid)->toBe(array_column($quote['calendar'], 'amount'))->and(number_format(array_sum($paid), 2, '.', ''))->toBe($quote['total']);
});

it('una cuota se reprograma o se anula con motivo, y anular una ya usada vuelve a cerrar su módulo', function (): void {
    $course = ($this->course)();
    ($this->sell)($course, 3);
    [$initial, , $used, $next] = array_column(($this->orders)(), 'id');

    $this->school->call('POST', "/sales/receivables/$next/move", ['due_on' => '2027-04-15'])->assertJsonValidationErrorFor('reason');
    $this->school->call('POST', "/sales/receivables/$next/move", ['due_on' => '2027-04-15', 'reason' => 'Viaja en marzo.'])->assertNoContent();
    expect(($this->orders)()[3]->due_on)->toBe('2027-04-15');

    ($this->as)('luis');
    $item = $this->school->call('GET', "/learn/courses/$course")->json('data.sections.2.items.0.id');
    $this->school->call('GET', "/learn/courses/$course/items/$item")->assertOk();
    ($this->as)('admin');
    $this->school->call('POST', "/sales/receivables/$used/drop", ['reason' => 'El depósito rebotó.'])->assertNoContent();
    expect(($this->states)($course)['Módulo 2'])->toBe('MODULE')->and(School::db()->table('enrollment_progress')->where('item_id', $item)->exists())->toBeTrue();
    ($this->pay)($used)->assertNoContent();
    expect(($this->states)($course)['Módulo 2'])->toBe('DONE');

    // Sin pagar, ya no se cobra y el módulo se abre: una beca
    $this->school->call('POST', "/sales/receivables/$next/drop", ['reason' => 'Beca.'])->assertNoContent();
    expect(($this->states)($course)['Módulo 3'])->toBe('OPEN');
    // El inicial solo se quita con la compra entera
    $this->school->call('POST', "/sales/receivables/$initial/drop", ['reason' => 'x'])->assertJsonValidationErrorFor('order');
    $this->school->call('POST', "/sales/$initial/annul", ['reason' => 'Se retira.'])->assertOk();
    ($this->as)('luis');
    $this->school->call('GET', "/learn/courses/$course")->assertNotFound();
});

it('avisa tres días antes, el día y tres días después, con el monto y el módulo', function (): void {
    $course = ($this->course)();
    ($this->sell)($course, 2);
    $before = count(($this->notices)('luis'));
    foreach (['2027-02-24', '2027-02-25', '2027-02-26', '2027-02-28', '2027-03-01', '2027-03-03', '2027-03-04'] as $day) {
        $this->travelTo("$day 15:00:00");
        ($this->remind)();
        ($this->remind)();
    }
    expect(array_slice(($this->notices)('luis'), $before))->toBe(['Pronto vence la cuota 2 de 5 de «Seguridad»', 'Hoy vence la cuota 2 de 5 de «Seguridad»', 'Venció la cuota 2 de 5 de «Seguridad»'])
        ->and(School::db()->table('notifications')->where('user_id', $this->luis)->orderByDesc('created_at')->value('payload'))->toContain('S/ 150.00')->toContain('«Módulo 2»');

    ($this->as)('admin');
    $order = ($this->orders)()[2]->id;
    $this->school->call('POST', "/sales/receivables/$order/remind")->assertNoContent();
    $this->school->call('GET', '/sales/receivables')->assertJsonPath('data.0.reminded', true);
    expect(($this->notices)('luis'))->toHaveCount($before + 4);
});

it('un docente ve quién está al día, sin montos', function (): void {
    $course = ($this->course)();
    School::asSystem(fn ($db) => $db->table('course_teachers')->insertOrIgnore(['tenant_id' => $this->school->tenant, 'course_id' => $course, 'user_id' => $this->docente]));
    ($this->sell)($course, 2);
    ($this->sell)($course, 3, 'eva');
    $this->travelTo('2027-03-02 15:00:00');
    ($this->as)('docente');
    $answer = $this->school->call('GET', "/courses/$course/participants")->assertOk();
    expect(array_column($answer->json('data.students'), 'up_to_date', 'first_name'))->toBe(['Eva' => true, 'Luis' => false])->and($answer->getContent())->not->toMatch('~"150(\.00)?"|:150\b~')->not->toContain('100.00');
    foreach (["/sales/offers/$course", '/sales/receivables', '/sales'] as $path) {
        $this->school->call('GET', $path)->assertForbidden();
    }
    $this->school->call('PUT', "/sales/offers/$course/modules", [])->assertForbidden();
    // Tampoco la base se los da
    $context = app(TenantContext::class);
    $context->setTenant($this->school->tenant);
    $context->setActor($this->docente, 'TEACHER');
    foreach (['course_offer_parts', 'course_offer_modules', 'sales_order_modules', 'sales_company_charges', 'sales_company_charge_people', 'sales_company_charge_modules', 'sales_company_dues'] as $table) {
        expect(DB::table($table)->count())->toBe(0);
    }
});

it('otra institución no ve ni toca sus pagos', function (): void {
    $course = ($this->course)();
    ($this->sell)($course, 2);
    $order = ($this->orders)()[2]->id;
    $context = app(TenantContext::class);
    $other = new School($this);
    $context->setTenant($other->tenant);
    $context->setActor($other->person('COORDINATOR', 'jefa@otra.test'), 'COORDINATOR');
    foreach (['course_offer_parts', 'course_offer_modules', 'sales_order_modules'] as $table) {
        expect(DB::table($table)->count())->toBe(0);
    }
    expect(DB::table('sales_orders')->where('id', $order)->update(['due_on' => '2030-01-01']))->toBe(0);
});

it('en un colegio no se cierra nada por un pago', function (): void {
    $course = ($this->course)();
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'SCHOOL', 'template_json' => null]);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => '{"off":[]}']);
    $this->school->call('GET', "/sales/offers/$course")->assertJsonPath('data.may_modules', false)->assertJsonPath('data.mode', 'WHOLE');
    ($this->price)($course)->assertJsonValidationErrorFor('mode');
});

it('el certificado espera los pagos si así se vendió', function (): void {
    $course = ($this->course)(['paid_certificate' => true]);
    $this->school->call('PUT', "/courses/$course/certificates", ['is_enabled' => true, 'needs_pass' => false, 'hours' => null, 'valid_months' => null, 'signer_name' => null, 'signer_role' => null])->assertOk();
    ($this->sell)($course, 5);
    $items = School::db()->table('course_resources')->where('course_id', $course)->pluck('id');
    $enrollment = School::db()->table('enrollments')->where('student_id', $this->luis)->value('id');
    School::asSystem(fn ($db) => $db->table('enrollment_progress')->insert($items->map(fn (string $id): array => ['tenant_id' => $this->school->tenant, 'enrollment_id' => $enrollment, 'course_id' => $course, 'user_id' => $this->luis, 'item_id' => $id, 'completed_at' => now()])->all()));
    ($this->as)('luis');
    $this->school->call('GET', '/learn/certificates')->assertOk()->assertJsonPath('data.pending.0.missing', [['kind' => 'PAYMENT']]);
    ($this->as)('admin');
    ($this->pay)(($this->orders)()[5]->id)->assertNoContent();
    expect(School::db()->table('certificates')->where('student_id', $this->luis)->count())->toBe(1);
});

it('solo a personas o solo a empresas', function (): void {
    $course = ($this->course)(['sells_to' => 'COMPANIES']);
    ($this->as)('luis');
    $this->school->call('GET', '/catalog')->assertJsonCount(0, 'data');
    $this->school->call('POST', "/catalog/$course", ['parts' => 6])->assertNotFound();
    ($this->as)('admin');
    ($this->price)($course, ['sells_to' => 'PEOPLE'])->assertOk();
    $company = $this->school->call('POST', '/sales/companies', ['name' => 'Minera Sur'])->json('data.id');
    $this->school->call('POST', "/sales/companies/$company/deals", ['product_id' => $course, 'bundle' => '0', 'modules' => '1', 'signed' => '1', 'file' => UploadedFile::fake()->createWithContent('l.csv', "Nombres;Apellidos;Fecha de nacimiento;Correo;Código\nL;P;;luis@ejemplo.test;")])->assertJsonValidationErrorFor('product_id');
});

it('la empresa paga un solo cobro por todo su grupo, con quien entra y quien se retira', function (): void {
    $course = ($this->course)();
    $company = $this->school->call('POST', '/sales/companies', ['name' => 'Minera Sur', 'email' => 'cobros@minera.test'])->json('data.id');
    $file = fn (array $rows): array => ['signed' => '1', 'file' => UploadedFile::fake()->createWithContent('l.csv', "Nombres;Apellidos;Fecha de nacimiento;Correo;Código\n".implode("\n", $rows))];
    $rows = ['Luis;Prueba;;luis@ejemplo.test;', ...array_map(fn (int $n): string => "Persona;Número $n;01/01/1990;;w-$n", range(2, 30))];
    $deal = $this->school->call('POST', "/sales/companies/$company/deals", ['product_id' => $course, 'bundle' => '0', 'modules' => '1', ...$file($rows)])->assertOk()->json('data.deals.0');
    // El inicial y la primera cuota vencen hoy: un solo cobro
    expect(array_column($deal['charges'], 'total'))->toBe(['7500.00', '4500.00', '4500.00', '4500.00', '4500.00'])->and($deal['charges'][0]['people'])->toHaveCount(30)->and($deal['total'])->toBe('25500.00')
        ->and(($this->open)($course))->toBe([]);
    $path = "/sales/companies/$company/deals/{$deal['id']}";
    $this->school->call('POST', "$path/pay", ['method' => 'TRANSFER'])->assertJsonValidationErrorFor('deal');
    ($this->pay)($deal['charges'][0]['id'])->assertNoContent();
    ($this->pay)($deal['charges'][0]['id'])->assertJsonValidationErrorFor('due');
    expect(($this->open)($course))->toBe(['Bienvenida', 'Módulo 1']);
    ($this->as)('luis');
    expect($this->school->call('GET', "/learn/courses/$course")->json('data.sections.2.module'))->toMatchArray(['amount' => null, 'order' => null, 'reason' => 'MODULE', 'at' => '2027-02-28', 'company' => true, 'part' => null, 'paid' => false]);
    $this->school->call('GET', '/purchases')->assertJsonCount(0, 'data');

    // El aviso va a la empresa, no a quien estudia
    $this->travelTo('2027-02-25 15:00:00');
    ($this->remind)();
    ($this->remind)();
    expect(School::db()->table('outbox_events')->where('tenant_id', $this->school->tenant)->where('topic', 'mail.lead')->count())->toBe(1)->and(implode(' ', ($this->notices)('luis')))->not->toContain('vence');

    ($this->as)('admin');
    ($this->pay)($deal['charges'][1]['id'])->assertNoContent();
    // En el tercer mes entran dos: Eva paga desde ahora; Nora se pone al día
    $this->school->call('POST', "$path/workers", $file(['Eva;Prueba;;eva@ejemplo.test;']))->assertOk();
    expect(($this->open)($course, 'eva'))->toBe(['Bienvenida', 'Módulo 1', 'Módulo 2']);
    $after = $this->school->call('POST', "$path/workers", [...$file(['Nora;Nueva;01/01/1990;nora@ejemplo.test;']), 'catch_up' => '1'])->assertOk()->json('data.deals.0.charges');
    expect(array_column($after, 'total'))->toBe(['7500.00', '4500.00', '5200.00', '4800.00', '4800.00']);

    // Luis deja la empresa: sale de los cobros que faltan y conserva lo abierto
    $left = $this->school->call('DELETE', "$path/workers/$this->luis")->assertOk()->json('data.deals.0.charges');
    expect(array_column($left, 'total'))->toBe(['7500.00', '4500.00', '5050.00', '4650.00', '4650.00']);
    ($this->pay)($deal['charges'][2]['id'])->assertNoContent();
    expect(($this->open)($course))->toBe(['Bienvenida', 'Módulo 1', 'Módulo 2'])->and(($this->open)($course, 'eva'))->toBe(['Bienvenida', 'Módulo 1', 'Módulo 2', 'Módulo 3']);
    $this->school->call('GET', '/sales?status=PAID')->assertJsonPath('month', ['total' => '17050.00', 'count' => 3]);
    $this->school->call('GET', '/sales/receivables?show=DUE&q=minera')->assertJsonCount(2, 'data')->assertJsonPath('data.0.who', 'Minera Sur');
    $this->school->call('POST', "$path/annul", ['reason' => 'Rompió el contrato.'])->assertOk();
    $this->school->call('GET', '/sales/receivables?show=DUE')->assertJsonCount(0, 'data');
});
