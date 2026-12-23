<?php

declare(strict_types=1);

use App\Modules\Sales\Application\Calendar;
use App\Modules\Sales\Application\RemindInstallments;
use App\Modules\Sales\Domain\Money;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2027-01-31 10:00:00');
    $this->school = new School($this);
    // Al cambiar de tipo, la plantilla empieza de nuevo
    foreach ([['level' => 'HIGHER'], ['template_json' => '{"off":[]}']] as $change) {
        School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update($change);
    }
    foreach (['admin' => 'COORDINATOR', 'luis' => 'STUDENT', 'eva' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->course = function (string $title, string $price = '100', int $parts = 3): string {
        $id = $this->school->call('POST', '/courses', ['title' => $title])->assertCreated()->json('data.id');
        $section = $this->school->call('POST', "/courses/$id/sections", ['title' => 'Unidad 1'])->json('data.sections.0.id');
        foreach (['Uno', 'Dos'] as $item) {
            $this->school->call('POST', "/courses/$id/items", ['section_id' => $section, 'type' => 'LINK', 'title' => $item, 'url' => 'https://ejemplo.test/'])->assertCreated();
        }
        $this->school->call('POST', "/courses/$id/publish")->assertOk();
        $this->school->call('PUT', "/sales/offers/$id", ['price' => $price, 'parts' => $parts, 'listed' => true])->assertOk();

        return $id;
    };
    $this->bundle = fn (array $courses, string $price = '150', int $parts = 1) => $this->school->call('POST', '/sales/bundles', ['title' => 'Todo ciencias', 'summary' => '', 'price' => $price, 'parts' => $parts, 'listed' => true, 'courses' => $courses]);
    $this->coupon = fn (array $change = []) => $this->school->call('POST', '/sales/coupons', ['code' => 'verano27', 'percent' => 15, 'course_id' => null, 'max_uses' => 1, 'starts_on' => '2027-01-01', 'ends_on' => '2027-01-31', 'active' => true, ...$change]);
    $this->inside = fn (string $who): array => School::db()->table('enrollments')->where('student_id', $this->$who)->where('status', 'ACTIVE')->pluck('course_id')->sort()->values()->all();
    $this->orders = fn (string $status): array => $this->school->call('GET', "/sales?status=$status")->assertOk()->json('data');
    // Luis compra en tres cuotas y la institución confirma la primera
    $this->started = function (string $overdue = 'NO_CUT'): array {
        $course = ($this->course)('Álgebra');
        $this->school->call('PUT', '/sales/overdue', ['overdue' => $overdue])->assertOk()->assertJsonPath('overdue', $overdue);
        $first = $this->school->call('POST', '/sales', ['student_id' => $this->luis, 'product_id' => $course, 'bundle' => false, 'amount' => '100', 'parts' => 3, 'method' => 'CASH'])->assertCreated()->json('data.id');

        return [$course, $first];
    };

    ($this->as)('admin');
});

it('reparte sin perder un céntimo', function (string $amount, int $parts, array $expected): void {
    expect(array_map(Money::text(...), Money::split(Money::cents($amount), $parts)))->toBe($expected);
})->with([['100', 3, ['33.33', '33.33', '33.34']], ['100.5', 2, ['50.25', '50.25']], ['0.05', 2, ['0.02', '0.03']], ['80.00', 1, ['80.00']]]);

it('en cuotas entra con la primera, y cada una vence un mes después', function (): void {
    $course = ($this->course)('Álgebra');
    ($this->as)('luis');
    $this->school->call('POST', "/catalog/$course", ['parts' => 4])->assertJsonValidationErrorFor('parts');
    $order = $this->school->call('POST', "/catalog/$course", ['parts' => 3])->assertCreated()->assertJsonPath('data.total', '33.33')->json('data.id');
    $mine = $this->school->call('GET', '/purchases')->assertJsonCount(3, 'data')->json('data');
    // El 31 de enero no se repite en febrero: vence el último día
    expect(array_column($mine, 'due_on', 'part'))->toEqual([1 => '2027-01-31', 2 => '2027-02-28', 3 => '2027-03-31'])->and(array_column($mine, 'total', 'part')[3])->toBe('33.34');
    $this->school->call('POST', "/purchases/$order/payment", ['method' => 'YAPE', 'reference' => 'A1'])->assertOk();

    ($this->as)('admin');
    $this->school->call('POST', "/sales/$order/confirm")->assertOk();
    expect(($this->inside)('luis'))->toBe([$course])->and(($this->orders)('PENDING'))->toHaveCount(2);

    // Con algo pagado no se arrepiente solo, y pedirlo otra vez no abre otra compra
    ($this->as)('luis');
    $this->school->call('POST', "/purchases/{$mine[0]['id']}/cancel")->assertJsonValidationErrorFor('order');
    $this->school->call('POST', "/catalog/$course")->assertJsonValidationErrorFor('course');
});

it('anular una compra en cuotas la cierra entera', function (): void {
    [$course, $first] = ($this->started)();
    $next = ($this->orders)('PENDING')[0];
    expect($next['part'])->toBe(2);
    $this->school->call('POST', "/sales/{$next['id']}/annul", ['reason' => 'Se retira.'])->assertOk();
    expect(($this->inside)('luis'))->toBe([])->and(($this->orders)('PENDING'))->toBe([])->and(array_column(($this->orders)('CANCELLED'), 'status', 'id')[$first])->toBe('REFUNDED');
});

it('una cuota vencida deja en espera lo que eligió la institución, y al pagarla se abre', function (string $overdue, array $openDone, array $openNew): void {
    [$course] = ($this->started)($overdue);
    ($this->as)('luis');
    $items = array_column($this->school->call('GET', "/learn/courses/$course")->json('data.sections.0.items'), 'id');
    $this->school->call('GET', "/learn/courses/$course/items/{$items[0]}")->assertOk();

    // Venció el 28 de febrero; hasta tres días después no pasa nada
    $this->travelTo('2027-03-03 10:00:00');
    ($this->as)('luis');
    $this->school->call('GET', "/learn/courses/$course")->assertJsonPath('data.on_hold', false);
    $this->travelTo('2027-03-04 10:00:00');
    ($this->as)('luis');
    $this->school->call('GET', '/learn/courses')->assertJsonPath('data.0.on_hold', $overdue !== 'NO_CUT');
    $this->school->call('GET', "/learn/courses/$course/items/{$items[0]}")->assertStatus($openDone[0]);
    $this->school->call('GET', "/learn/courses/$course/items/{$items[1]}")->assertStatus($openNew[0]);

    ($this->as)('admin');
    $this->school->call('GET', '/sales')->assertJsonPath('late', ['total' => '33.33', 'count' => 1]);
    $this->school->call('POST', '/sales/'.($this->orders)('PENDING')[0]['id'].'/confirm', ['method' => 'CASH'])->assertOk();
    ($this->as)('luis');
    $this->school->call('GET', "/learn/courses/$course/items/{$items[1]}")->assertOk();
})->with([['NO_CUT', [200], [200]], ['KEEP_DONE', [200], [423]], ['CLOSE_COURSE', [423], [423]]]);

it('en un colegio nunca se corta por una deuda', function (string $level): void {
    [$course] = ($this->started)('CLOSE_COURSE');
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => $level]);
    $this->school->call('PUT', '/sales/overdue', ['overdue' => 'KEEP_DONE'])->assertJsonValidationErrorFor('overdue');
    $this->travelTo('2027-06-01 10:00:00');
    ($this->as)('luis');
    $this->school->call('GET', "/learn/courses/$course")->assertJsonPath('data.on_hold', false);
})->with(['PRIMARY', 'SCHOOL']);

it('avisa antes de que venza y cuando ya venció, una vez cada uno', function (): void {
    ($this->started)();
    $told = fn (): array => School::db()->table('notifications')->where('user_id', $this->luis)->where('dedupe_key', 'like', 'installment:%')->orderBy('created_at')->get()->map(fn (object $n): string => json_decode($n->payload)->title)->all();
    $run = function (string $day): void {
        $this->travelTo("$day 14:00:00");
        (new RemindInstallments)->handle(app(TenantContext::class), app(Calendar::class));
    };
    $run('2027-02-24');
    expect($told())->toBe([]);
    $run('2027-02-25');
    $run('2027-02-26');
    expect($told())->toHaveCount(1)->and($told()[0])->toContain('Pronto vence la cuota 2 de 3 de «Álgebra»');
    $run('2027-03-01');
    $run('2027-03-02');
    expect($told())->toHaveCount(2)->and($told()[1])->toContain('Venció la cuota 2 de 3');
});

it('un paquete da todos sus cursos, y solo saca de los que dio', function (): void {
    [$one, $two, $three] = [($this->course)('Álgebra'), ($this->course)('Biología'), ($this->course)('Química')];
    ($this->bundle)([$one])->assertJsonValidationErrorFor('courses');
    ($this->bundle)([$one, $two, $three])->assertOk()->assertJsonPath('bundles.0.ready', true);
    $this->school->call('POST', "/courses/$one/participants", ['student_ids' => [$this->luis]])->assertOk();

    ($this->as)('luis');
    $bundle = $this->school->call('GET', '/catalog')->assertJsonPath('bundles.0.courses', ['Álgebra', 'Biología', 'Química'])->json('bundles.0.id');
    $order = $this->school->call('POST', "/catalog/bundles/$bundle")->assertCreated()->assertJsonPath('data.bundle', 'Todo ciencias')->assertJsonPath('data.total', '150.00')->assertJsonCount(3, 'data.items')->json('data.id');
    $this->school->call('GET', '/catalog')->assertJsonPath('bundles.0.order.id', $order)->assertJsonPath('data.1.order', null);

    ($this->as)('admin');
    $this->school->call('POST', "/sales/$order/confirm", ['method' => 'PLIN', 'reference' => '9'])->assertOk();
    expect(($this->inside)('luis'))->toHaveCount(3);
    $this->school->call('POST', "/sales/$order/annul", ['reason' => 'Error'])->assertOk();
    expect(($this->inside)('luis'))->toBe([$one]);
});

it('volver a pedir un paquete que ya se está pagando no borra lo que falta', function (): void {
    [$one, $two, $three] = [($this->course)('Álgebra'), ($this->course)('Biología'), ($this->course)('Química')];
    $bundle = ($this->bundle)([$one, $two], '150', 3)->json('bundles.0.id');
    $this->school->call('POST', '/sales', ['student_id' => $this->luis, 'product_id' => $bundle, 'bundle' => true, 'amount' => '150', 'parts' => 3, 'method' => 'CASH'])->assertCreated();
    // El paquete crece después de la venta
    $this->school->call('PUT', "/sales/bundles/$bundle", ['title' => 'Todo ciencias', 'summary' => '', 'price' => '150', 'parts' => 3, 'listed' => true, 'courses' => [$one, $two, $three]])->assertOk();
    ($this->as)('luis');
    $this->school->call('POST', "/catalog/bundles/$bundle", ['parts' => 1])->assertCreated()->assertJsonPath('data.part', 2);
    ($this->as)('admin');
    expect(($this->orders)('PENDING'))->toHaveCount(2)->and(($this->orders)('CANCELLED'))->toBe([]);
});

it('un cupón descuenta, tiene límite y vuelve a servir si la orden se anula', function (): void {
    $course = ($this->course)('Álgebra', '99.90');
    ($this->coupon)()->assertOk()->assertJsonPath('data.0.code', 'VERANO27');
    ($this->coupon)()->assertJsonValidationErrorFor('code');

    ($this->as)('luis');
    // 15 % de 99.90 es 14.985: se redondea a favor de quien compra
    $this->school->call('POST', '/catalog/quote', ['id' => $course, 'bundle' => false, 'coupon' => 'verano27'])->assertOk()->assertJsonPath('data', ['price' => '99.90', 'discount' => '14.99', 'total' => '84.91']);
    $order = $this->school->call('POST', "/catalog/$course", ['coupon' => 'Verano27', 'parts' => 2])->assertCreated()->assertJsonPath('data.discount', '14.99')->assertJsonPath('data.total', '42.45')->json('data.id');

    ($this->as)('eva');
    $this->school->call('POST', "/catalog/$course", ['coupon' => 'VERANO27'])->assertJsonValidationErrorFor('coupon');
    ($this->as)('luis');
    $this->school->call('POST', "/purchases/$order/cancel")->assertOk();
    ($this->as)('eva');
    $this->school->call('POST', "/catalog/$course", ['coupon' => 'VERANO27'])->assertCreated();
    ($this->as)('admin');
    $this->school->call('GET', '/sales/coupons')->assertJsonPath('data.0.used', 1);
});

it('rechaza un cupón que no corresponde', function (array $change, string $day): void {
    $course = ($this->course)('Álgebra');
    $other = ($this->course)('Biología');
    ($this->coupon)(($change['course_id'] ?? null) === 'otro' ? ['course_id' => $other] : $change)->assertOk();
    $this->travelTo("$day 10:00:00");
    ($this->as)('luis');
    $this->school->call('POST', "/catalog/$course", ['coupon' => 'VERANO27'])->assertJsonValidationErrorFor('coupon');
    // Sin él, se compra igual
    $this->school->call('POST', "/catalog/$course")->assertCreated()->assertJsonPath('data.total', '100.00');
})->with([[['active' => false], '2027-01-31'], [[], '2027-02-01'], [['starts_on' => '2027-01-31'], '2027-01-30'], [['course_id' => 'otro'], '2027-01-31']]);

it('quien compra no ve la lista de cupones', function (): void {
    ($this->coupon)();
    ($this->as)('luis');
    $this->school->call('GET', '/sales/coupons')->assertForbidden();
    $this->school->call('PUT', '/sales/overdue', ['overdue' => 'NO_CUT'])->assertForbidden();
});
