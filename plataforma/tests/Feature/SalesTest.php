<?php

declare(strict_types=1);

use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'admin' => 'COORDINATOR', 'luis' => 'STUDENT', 'eva' => 'STUDENT', 'rosa' => 'PARENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $this->$name)->update(['first_name' => ucfirst($name)]));
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    // Un curso publicado, con precio si se dice
    $this->course = function (string $title, ?string $price = '120.50', bool $listed = true): string {
        $id = $this->school->call('POST', '/courses', ['title' => $title])->assertCreated()->json('data.id');
        $section = $this->school->call('POST', "/courses/$id/sections", ['title' => 'Módulo 1'])->json('data.sections.0.id');
        $this->school->call('POST', "/courses/$id/items", ['section_id' => $section, 'type' => 'LINK', 'title' => 'Bienvenida', 'url' => 'https://ejemplo.test/reservado'])->assertCreated();
        $this->school->call('POST', "/courses/$id/publish")->assertOk();
        $price === null || $this->school->call('PUT', "/sales/offers/$id", ['price' => $price, 'listed' => $listed])->assertOk();

        return $id;
    };
    $this->sell = fn (bool $on = true) => School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => json_encode(['off' => $on ? [] : ['sales']])]);
    $this->notices = fn (string $who): array => School::db()->table('notifications')->where('tenant_id', $this->school->tenant)->where('user_id', $this->$who)->where('template_code', 'SALE')->orderBy('created_at')->pluck('action_path')->all();
    $this->inside = fn (string $who, string $course): bool => School::db()->table('enrollments')->where('student_id', $this->$who)->where('course_id', $course)->where('status', 'ACTIVE')->exists();
    $this->buy = fn (string $course): string => $this->school->call('POST', "/catalog/$course")->assertCreated()->json('data.id');
    $this->report = fn (string $order, string $reference = '00112233', string $method = 'YAPE') => $this->school->call('POST', "/purchases/$order/payment", ['method' => $method, 'reference' => $reference]);

    ($this->sell)();
    ($this->as)('admin');
});

it('quien compra entra al curso solo cuando la institución confirma el pago', function (): void {
    $course = ($this->course)('Álgebra');
    $this->school->call('PUT', '/sales/instructions', ['instructions' => 'Yape al 999 888 777'])->assertOk()->assertJsonPath('instructions', 'Yape al 999 888 777');

    ($this->as)('luis');
    $catalog = $this->school->call('GET', '/catalog')->assertOk()->assertJsonPath('data.0.price', '120.50')->assertJsonPath('data.0.enrolled', false)->assertJsonPath('data.0.sections', [['title' => 'Módulo 1', 'items' => 1]]);
    expect((string) json_encode($catalog->json(), JSON_UNESCAPED_UNICODE))->toContain('Módulo 1')->not->toContain('reservado')->not->toContain('Bienvenida');
    $order = ($this->buy)($course);
    // Pedirlo otra vez no abre otra orden
    expect(($this->buy)($course))->toBe($order)->and(($this->inside)('luis', $course))->toBeFalse();
    $this->school->call('GET', '/purchases')->assertJsonCount(1, 'data')->assertJsonPath('data.0.status', 'PENDING')->assertJsonPath('data.0.total', '120.50')->assertJsonPath('instructions', 'Yape al 999 888 777');

    ($this->report)($order)->assertOk()->assertJsonPath('data.0.status', 'REVIEW');
    ($this->report)($order, '00112244')->assertOk()->assertJsonPath('data.0.reference', '00112244');
    expect(($this->inside)('luis', $course))->toBeFalse()->and(($this->notices)('admin'))->toBe(['/ventas']);

    ($this->as)('admin');
    $this->school->call('GET', '/sales')->assertOk()->assertJsonPath('waiting', 1)->assertJsonPath('data.0.who', 'Luis Prueba')->assertJsonPath('month.count', 0);
    $this->school->call('POST', "/sales/$order/confirm")->assertOk()->assertJsonPath('data.status', 'PAID')->assertJsonPath('data.reference', '00112244');
    $this->school->call('GET', '/sales?status=PAID')->assertJsonPath('month', ['total' => '120.50', 'count' => 1])->assertJsonPath('waiting', 0);
    expect(($this->inside)('luis', $course))->toBeTrue()->and(($this->notices)('luis'))->toBe(['/cursos']);
    // Confirmar dos veces no cobra dos veces
    $this->school->call('POST', "/sales/$order/confirm")->assertJsonValidationErrorFor('order');

    ($this->as)('luis');
    $this->school->call('GET', '/catalog')->assertJsonPath('data.0.enrolled', true);
    $this->school->call('POST', "/catalog/$course")->assertJsonValidationErrorFor('course');
});

it('si el pago no llegó, dice por qué y se puede corregir', function (): void {
    $course = ($this->course)('Álgebra');
    ($this->as)('luis');
    $order = ($this->buy)($course);
    ($this->report)($order);
    ($this->as)('admin');
    $this->school->call('POST', "/sales/$order/reject", ['reason' => ''])->assertJsonValidationErrorFor('reason');
    $this->school->call('POST', "/sales/$order/reject", ['reason' => 'El número no aparece.'])->assertOk()->assertJsonPath('data.status', 'PENDING');
    $this->school->call('POST', "/sales/$order/reject", ['reason' => 'Otra vez'])->assertJsonValidationErrorFor('order');

    ($this->as)('luis');
    $this->school->call('GET', '/purchases')->assertJsonPath('data.0.reason', 'El número no aparece.');
    expect(($this->notices)('luis'))->toBe(['/catalogo/compras']);
    ($this->report)($order, '777')->assertJsonPath('data.0.status', 'REVIEW')->assertJsonPath('data.0.reason', null);
    expect(($this->notices)('admin'))->toHaveCount(2);
});

it('la misma operación no paga dos órdenes', function (): void {
    [$one, $two] = [($this->course)('Álgebra'), ($this->course)('Física')];
    ($this->as)('luis');
    $first = ($this->buy)($one);
    ($this->report)($first, 'AB-1');
    $second = ($this->buy)($two);
    ($this->report)($second, 'ab-1');
    ($this->as)('admin');
    $this->school->call('POST', "/sales/$first/confirm")->assertOk();
    $this->school->call('POST', "/sales/$second/confirm")->assertJsonValidationErrorFor('reference');
    expect(($this->inside)('luis', $two))->toBeFalse();
    $this->school->call('GET', '/sales')->assertJsonPath('data.0.id', $second);
});

it('al anular una venta pagada sale del curso y su avance se guarda', function (): void {
    $course = ($this->course)('Álgebra');
    ($this->as)('luis');
    $order = ($this->buy)($course);
    ($this->report)($order);
    ($this->as)('admin');
    $this->school->call('POST', "/sales/$order/confirm")->assertOk();
    $this->school->call('POST', "/sales/$order/annul", ['reason' => 'Pidió su devolución.'])->assertOk()->assertJsonPath('data.status', 'REFUNDED');
    expect(($this->inside)('luis', $course))->toBeFalse()
        ->and(School::db()->table('enrollments')->where('student_id', $this->luis)->where('course_id', $course)->value('status'))->toBe('CANCELLED');
    $this->school->call('GET', '/sales?status=CANCELLED')->assertJsonPath('data.0.id', $order)->assertJsonPath('month.total', '0.00');
    // Se puede comprar otra vez, y vuelve
    ($this->course)('Física');
    ($this->as)('luis');
    expect(array_column($this->school->call('GET', '/catalog')->json('data'), 'title'))->toBe(['Álgebra', 'Física']);
    expect(($this->buy)($course))->not->toBe($order);
});

it('anular no saca a quien ya estaba en el curso por otro motivo', function (): void {
    $course = ($this->course)('Álgebra');
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->eva]])->assertOk();
    $order = $this->school->call('POST', '/sales', ['student_id' => $this->eva, 'product_id' => $course, 'bundle' => false, 'amount' => '80', 'method' => 'CASH'])->assertCreated()->json('data.id');
    $this->school->call('POST', "/sales/$order/annul", ['reason' => 'Se registró por error.'])->assertOk();
    expect(($this->inside)('eva', $course))->toBeTrue();
});

it('una venta cobrada en persona se registra y reemplaza lo que había pedido', function (): void {
    $course = ($this->course)('Álgebra');
    ($this->as)('luis');
    $asked = ($this->buy)($course);
    ($this->as)('admin');
    $sale = $this->school->call('POST', '/sales', ['student_id' => $this->luis, 'product_id' => $course, 'bundle' => false, 'amount' => '100', 'method' => 'CASH', 'reference' => ''])->assertCreated()
        ->assertJsonPath('data.total', '100.00')->assertJsonPath('data.status', 'PAID')->assertJsonPath('data.who', 'Luis Prueba')->assertJsonPath('data.number', 2)->json('data.id');
    expect(($this->inside)('luis', $course))->toBeTrue();
    $this->school->call('GET', '/sales?status=CANCELLED')->assertJsonPath('data.0.id', $asked);
    $this->school->call('GET', '/sales?status=PAID&q=luis')->assertJsonPath('data.0.id', $sale);
    $this->school->call('GET', '/sales?status=PAID&q=eva')->assertJsonCount(0, 'data');
    $this->school->call('GET', '/sales?status=PAID&q=2')->assertJsonCount(1, 'data');
    $this->school->call('POST', '/sales', ['student_id' => $this->docente, 'product_id' => $course, 'bundle' => false, 'amount' => '100', 'method' => 'CASH'])->assertJsonValidationErrorFor('student_id');
});

it('cambiar el precio no cambia las órdenes ya hechas', function (): void {
    $course = ($this->course)('Álgebra');
    ($this->as)('luis');
    ($this->buy)($course);
    ($this->as)('admin');
    $this->school->call('PUT', "/sales/offers/$course", ['price' => '200', 'listed' => false])->assertOk()->assertJsonPath('data.0.price', '200.00');
    ($this->as)('luis');
    $this->school->call('GET', '/purchases')->assertJsonPath('data.0.total', '120.50');
    $this->school->call('GET', '/catalog')->assertJsonCount(0, 'data');
});

it('nadie elige su precio ni compra lo que no se ofrece', function (): void {
    $hidden = ($this->course)('Oculto', '50', false);
    $free = ($this->course)('Sin precio', null);
    $offered = ($this->course)('Álgebra');
    ($this->as)('luis');
    $this->school->call('POST', "/catalog/$hidden")->assertNotFound();
    $this->school->call('POST', "/catalog/$free")->assertNotFound();
    $this->school->call('POST', "/catalog/$offered", ['price' => '1', 'total' => '1'])->assertCreated()->assertJsonPath('data.total', '120.50');
    // La administración de otra institución no toca los cursos de esta
    (new School($this))->asAdmin()->call('PUT', "/sales/offers/$offered", ['price' => '1', 'listed' => true])->assertNotFound();
});

it('si la institución no vende, no hay catálogo', function (string $level): void {
    $course = ($this->course)('Álgebra');
    $level === 'SCHOOL' ? ($this->sell)(false) : School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => $level]);
    ($this->as)('luis');
    // En kinder el alumno es un niño: para él no existe
    $level === 'SCHOOL' ? $this->school->call('GET', '/catalog')->assertJsonCount(0, 'data') : $this->school->call('GET', '/catalog')->assertNotFound();
    $this->school->call('POST', "/catalog/$course")->assertNotFound();
})->with(['SCHOOL', 'KINDER']);

it('cada quien ve solo sus compras, y un docente o una familia no ve ningún monto', function (): void {
    $course = ($this->course)('Álgebra');
    ($this->as)('luis');
    $order = ($this->buy)($course);
    ($this->as)('eva');
    $this->school->call('GET', '/purchases')->assertJsonCount(0, 'data');
    ($this->report)($order)->assertNotFound();
    $this->school->call('POST', "/purchases/$order/cancel")->assertNotFound();
    $this->school->call('POST', "/sales/$order/confirm")->assertForbidden();
    foreach (['docente', 'rosa'] as $who) {
        ($this->as)($who);
        foreach (['/sales', '/sales/offers', '/catalog', '/purchases'] as $path) {
            $this->school->call('GET', $path)->assertForbidden();
        }
    }
    expect(DB::table('sales_orders')->count())->toBe(0)->and(DB::table('course_offers')->count())->toBe(0);
});

it('quien compra puede arrepentirse antes de pagar', function (): void {
    $course = ($this->course)('Álgebra');
    ($this->as)('luis');
    $order = ($this->buy)($course);
    $this->school->call('POST', "/purchases/$order/cancel")->assertOk()->assertJsonPath('data.0.status', 'CANCELLED');
    ($this->report)($order)->assertJsonValidationErrorFor('order');
    ($this->report)(($this->buy)($course))->assertOk();
});

it('rechaza lo que no sirve', function (array $change, string $error): void {
    $course = ($this->course)('Álgebra');
    $this->school->call('POST', '/sales', ['student_id' => $this->luis, 'product_id' => $course, 'bundle' => false, 'amount' => '100', 'method' => 'CASH', ...$change])->assertJsonValidationErrorFor($error);
})->with([[['amount' => '0'], 'amount'], [['amount' => '10.555'], 'amount'], [['amount' => '1e3'], 'amount'], [['method' => 'BITCOIN'], 'method'], [['product_id' => '01900000-0000-7000-8000-000000000009'], 'product_id'], [['student_id' => ''], 'student_id']]);

it('la base no deja borrar una venta ni cambiar su monto', function (string $sql): void {
    $course = ($this->course)('Álgebra');
    $this->school->call('POST', '/sales', ['student_id' => $this->luis, 'product_id' => $course, 'bundle' => false, 'amount' => '100', 'method' => 'CASH'])->assertCreated();
    expect(fn () => DB::statement($sql))->toThrow(QueryException::class);
})->with(['delete from sales_orders', 'update sales_orders set total = 1', 'update sales_order_items set price = 1']);

it('lo que se hace con las ventas queda en la auditoría, en palabras', function (): void {
    $course = ($this->course)('Álgebra');
    $this->school->call('POST', '/sales', ['student_id' => $this->luis, 'product_id' => $course, 'bundle' => false, 'amount' => '100', 'method' => 'CASH'])->assertCreated();
    $said = $this->school->call('GET', '/audit?group=sales')->assertOk()->getContent();
    expect(json_decode($said, true)['data'])->toHaveCount(2)->and($said)->toContain('120.50')->toContain('Luis Prueba');
});

it('Yape y Plin solo se ofrecen en el Perú, y un pago que ya los tenía los conserva', function (): void {
    $course = ($this->course)('Álgebra');
    ($this->as)('luis');
    $order = ($this->buy)($course);
    ($this->report)($order)->assertOk();
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['country' => 'CO']);
    ($this->report)($order)->assertJsonValidationErrorFor('method');
    ($this->as)('admin');
    $this->school->call('POST', "/sales/$order/confirm", ['method' => 'PLIN'])->assertJsonValidationErrorFor('method');
    $this->school->call('POST', "/sales/$order/confirm")->assertOk()->assertJsonPath('data.method', 'YAPE');
});
