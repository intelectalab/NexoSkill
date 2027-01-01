<?php

declare(strict_types=1);

use App\Modules\Sales\Application\RemindInstallments;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    Storage::fake();
    $this->travelTo('2027-01-04 15:00:00');
    $this->school = new School($this);
    foreach ([['level' => 'HIGHER'], ['template_json' => '{"off":[]}']] as $change) {
        School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update($change);
    }
    foreach (['admin' => 'COORDINATOR', 'docente' => 'TEACHER', 'luis' => 'STUDENT', 'eva' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->price = fn (string $course, array $change = []) => $this->school->call('PUT', "/sales/offers/$course/modules", ['initial' => '100', 'amounts' => ['150', '160', '170'], 'first_part' => 'NEXT_MONTH', 'first_part_on' => null, 'due_day' => null, 'full_discount' => 0,
        'sells_to' => 'ALL', 'in_order' => false, 'opens_unpaid' => false, 'paid_certificate' => false, 'initial_opens_first' => true, 'opens' => null, 'listed' => true, 'due_by' => 'FIRST', ...$change]);
    $this->section = function (string $course, string $title): string {
        $sections = $this->school->call('POST', "/courses/$course/sections", ['title' => $title])->assertCreated()->json('data.sections');
        $this->school->call('POST', "/courses/$course/items", ['section_id' => end($sections)['id'], 'type' => 'LINK', 'title' => "Lectura de $title", 'url' => 'https://ejemplo.test/'])->assertCreated();

        return end($sections)['id'];
    };
    /** Cuatro módulos: el pago inicial abre el primero y cada cuota, uno más. */
    $this->course = function (array $change = [], bool $sells = true): string {
        $draft = $this->school->call('POST', '/courses', ['title' => 'Verano'])->assertCreated()->json('data');
        foreach (range(1, 4) as $n) {
            ($this->section)($draft['id'], "Módulo $n");
        }
        $this->school->call('DELETE', "/sections/{$draft['sections'][0]['id']}")->assertOk();
        $sells && ($this->price)($draft['id'], $change)->assertOk();
        $this->school->call('POST', "/courses/{$draft['id']}/publish")->assertOk();

        return $draft['id'];
    };
    $this->enroll = fn (string $course, array $more = [], string $who = 'luis') => $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->$who], ...$more]);
    $this->inside = fn (callable $do) => app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate($do));
    $this->orders = fn (string $who = 'luis'): array => ($this->inside)(fn (): array => DB::table('sales_orders')->where('student_id', $this->$who)->orderBy('number')->get()->all());
    $this->pay = fn (int $n, string $who = 'luis') => $this->school->call('POST', '/sales/receivables/'.($this->orders)($who)[$n]->id.'/pay', ['method' => 'CASH']);
    $this->learn = function (string $course, string $who = 'luis'): array {
        ($this->as)($who);
        $shown = $this->school->call('GET', "/learn/courses/$course")->assertOk()->json('data.sections');
        ($this->as)('admin');

        return $shown;
    };
    $this->open = fn (string $course, string $who = 'luis'): array => array_values(array_column(array_filter(($this->learn)($course, $who), fn (array $s): bool => ! in_array($s['module']['reason'] ?? 'OPEN', ['MODULE', 'PREVIOUS'], true)), 'title'));
    /** Abre lo del módulo n, que con eso queda terminado. */
    $this->finish = function (string $course, int $n, string $who = 'luis'): void {
        $item = ($this->learn)($course, $who)[$n - 1]['items'][0]['id'];
        ($this->as)($who);
        $this->school->call('GET', "/learn/courses/$course/items/$item")->assertOk();
        ($this->as)('admin');
    };
    $this->keys = fn (string $course): ?array => $this->school->call('GET', "/courses/$course")->assertOk()->json('data.keys');
    $this->byTitle = function (string $course): array {
        $draft = $this->school->call('GET', "/courses/$course")->assertOk()->json('data');

        return array_combine(array_column($draft['sections'], 'title'), array_map(fn (array $s): mixed => $draft['keys']['modules'][$s['id']]['free'] ? 'free' : $draft['keys']['modules'][$s['id']]['part'], $draft['sections']));
    };
    $this->idOf = fn (string $course, string $title): string => array_column($this->school->call('GET', "/courses/$course")->json('data.sections'), 'id', 'title')[$title];
    ($this->as)('admin');
});

it('lo que ocurra primero: quien termina el módulo paga y sigue el mismo día, y el lento tiene su plazo', function (): void {
    $course = ($this->course)(['may_advance' => false]);
    $terms = $this->school->call('GET', "/sales/offers/$course")->assertOk()->json('data.modules');
    expect($terms['due_by'])->toBe('FIRST')->and($terms['finish'])->toBe('DONE')->and(array_column($terms['calendar'], 'after'))->toBe([null, 'Módulo 1', 'Módulo 2', 'Módulo 3'])
        ->and(array_column($terms['calendar'], 'due_on'))->toBe(['2027-01-04', '2027-02-04', '2027-03-04', '2027-04-04']);
    ($this->enroll)($course)->assertOk();
    ($this->pay)(0)->assertNoContent();
    ($this->pay)(1)->assertNoContent();
    // Sin adelantar, la cuota pagada espera a que termine el módulo 1 o a su fecha
    expect(($this->open)($course))->toBe(['Módulo 1'])->and(($this->learn)($course)[1]['module'])->toMatchArray(['paid' => true, 'part' => 1, 'needs' => ['item' => 'Módulo 1', 'on' => '2027-02-04', 'any' => true]]);
    ($this->finish)($course, 1);
    expect(($this->open)($course))->toBe(['Módulo 1', 'Módulo 2']);
    // El plazo que se le prometió no se acorta por avanzar
    expect(($this->orders)()[2]->due_on)->toBe('2027-03-04');

    // Quien no avanza la tiene igual en su fecha
    ($this->enroll)($course, [], 'eva')->assertOk();
    ($this->pay)(0, 'eva');
    ($this->pay)(1, 'eva');
    expect(($this->open)($course, 'eva'))->toBe(['Módulo 1']);
    $this->travelTo('2027-02-04 15:00:00');
    ($this->as)('admin');
    expect(($this->open)($course, 'eva'))->toBe(['Módulo 1', 'Módulo 2']);
});

it('la fecha nunca impide pagar antes: se paga, y se abre en el acto', function (string $by): void {
    $course = ($this->course)(['due_by' => $by]);
    ($this->enroll)($course)->assertOk();
    ($this->pay)(0);
    $lock = ($this->learn)($course)[1]['module'];
    expect($lock)->toMatchArray(['reason' => 'MODULE', 'part' => 1, 'amount' => '150.00', 'order' => ($this->orders)()[1]->id, 'needs' => null, 'review' => false, 'online' => false]);
    ($this->pay)(1)->assertNoContent();
    expect(($this->open)($course))->toBe(['Módulo 1', 'Módulo 2']);
})->with(['DATE', 'DONE', 'FIRST']);

it('al terminar el módulo anterior: sin ninguna fecha, ni mora ni avisos hasta que lo termine', function (): void {
    $course = ($this->course)(['due_by' => 'DONE']);
    ($this->as)('luis');
    $plan = $this->school->call('GET', '/catalog')->assertOk()->json('data.0.modules');
    expect($plan['due_by'])->toBe('DONE')->and($plan['start'])->toBe('100.00')->and(array_column($plan['calendar'], 'due_on'))->toBe([null, null, null, null])->and(array_column($plan['calendar'], 'after'))->toBe([null, 'Módulo 1', 'Módulo 2', 'Módulo 3']);
    ($this->as)('admin');
    // A una empresa se le cobra por fecha
    expect(array_column($this->school->call('GET', '/sales/offers')->json('data.0.modules.by_date'), 'due_on'))->toBe(['2027-01-04', '2027-02-04', '2027-03-04', '2027-04-04']);

    ($this->enroll)($course)->assertOk();
    ($this->pay)(0);
    expect(array_column(($this->orders)(), 'due_on'))->toBe(['2027-01-04', null, null, null]);
    $this->travelTo('2027-09-01 15:00:00');
    ($this->as)('admin');
    app()->call([new RemindInstallments, 'handle']);
    $told = fn (): int => School::db()->table('notifications')->where('user_id', $this->luis)->where('template_code', 'SALE')->where('payload', 'like', '%uota 1 de 3%')->count();
    expect($told())->toBe(0)->and($this->school->call('GET', '/sales/receivables?show=LATE')->assertOk()->json('data'))->toBe([]);
    $this->school->call('GET', '/sales/receivables?show=DUE')->assertJsonCount(3, 'data')->assertJsonPath('data.0.due_on', null)->assertJsonPath('data.0.late_days', 0);
    $this->school->call('POST', '/sales/receivables/'.($this->orders)()[1]->id.'/remind')->assertJsonValidationErrorFor('due');

    // Termina el módulo 1: desde hoy tiene tres días. Repetirlo no mueve la fecha
    ($this->finish)($course, 1);
    expect(array_column(($this->orders)(), 'due_on'))->toBe(['2027-01-04', '2027-09-04', null, null]);
    $this->travelTo('2027-09-02 15:00:00');
    ($this->as)('admin');
    ($this->finish)($course, 1);
    app()->call([new RemindInstallments, 'handle']);
    expect(($this->orders)()[1]->due_on)->toBe('2027-09-04')->and($told())->toBe(1);

    // Terminar el último módulo no habilita ninguna cuota más
    foreach ([1, 2, 3] as $n) {
        ($this->pay)($n)->assertNoContent();
        ($this->finish)($course, $n + 1);
    }
    expect(array_unique(array_column(($this->orders)(), 'status')))->toBe(['PAID'])->and(($this->orders)())->toHaveCount(4);
});

it('un módulo está terminado cuando el curso lo dice: si hay que aprobarlo, no basta abrirlo', function (): void {
    $course = ($this->course)(['due_by' => 'DONE']);
    ($this->enroll)($course)->assertOk();
    ($this->pay)(0);
    // Lo que se vuelve obligatorio y no se hizo cuenta también para el pago
    $this->school->call('POST', "/courses/$course/items", ['section_id' => ($this->idOf)($course, 'Módulo 1'), 'type' => 'LINK', 'title' => 'Otra lectura', 'url' => 'https://ejemplo.test/'])->assertCreated();
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    ($this->finish)($course, 1);
    expect(($this->orders)()[1]->due_on)->toBeNull();
    School::asSystem(fn ($db) => $db->table('course_sections')->where('tenant_id', $this->school->tenant)->where('id', ($this->idOf)($course, 'Módulo 2'))->update(['opens_with' => 'PREVIOUS']));
    expect($this->school->call('GET', "/sales/offers/$course")->json('data.modules.finish'))->toBe('PASS');
});

it('lo que ya se vendía y lo ya vendido sigue en su fecha', function (): void {
    $course = ($this->course)(['due_by' => 'DATE']);
    ($this->enroll)($course)->assertOk();
    $before = array_column(($this->orders)(), 'due_on');
    ($this->price)($course, ['due_by' => 'DONE'])->assertOk();
    ($this->pay)(0);
    ($this->finish)($course, 1);
    expect(array_column(($this->orders)(), 'due_on'))->toBe($before)->and(array_unique(array_column(($this->orders)(), 'due_by')))->toBe(['DATE']);
    $this->school->call('PUT', "/sales/offers/$course/modules", ['due_by' => 'NUNCA'])->assertJsonValidationErrorFor('due_by');
});

it('la llave de cada módulo dice qué cuota lo abre, sin montos, y se cambia desde los dos lados', function (): void {
    $course = ($this->course)();
    School::asSystem(fn ($db) => $db->table('course_teachers')->insertOrIgnore(['tenant_id' => $this->school->tenant, 'course_id' => $course, 'user_id' => $this->docente]));
    ($this->as)('docente');
    expect(($this->byTitle)($course))->toBe(['Módulo 1' => 0, 'Módulo 2' => 1, 'Módulo 3' => 2, 'Módulo 4' => 3])->and(json_encode($this->school->call('GET', "/courses/$course")->json('data')))->not->toMatch('~"150(\.00)?"|:150\b~');
    $four = ($this->idOf)($course, 'Módulo 4');
    $two = ($this->idOf)($course, 'Módulo 2');
    // A la venta, una cuota no se queda sin nada que abrir
    $this->school->call('PUT', "/sections/$four/payment", ['part' => 2, 'free' => false])->assertJsonValidationErrorFor('part');
    $this->school->call('PUT', "/sections/$four/payment", ['part' => 9, 'free' => false])->assertJsonValidationErrorFor('part');
    expect(($this->byTitle)($course)['Módulo 4'])->toBe(3);
    // Un docente no toca los montos
    ($this->price)($course)->assertForbidden();

    // Un módulo nuevo toma la cuota del anterior; uno en medio de los demás no corre los pagos
    ($this->section)($course, 'Regalo');
    expect(($this->byTitle)($course))->toBe(['Módulo 1' => 0, 'Módulo 2' => 1, 'Módulo 3' => 2, 'Módulo 4' => 3, 'Regalo' => 3]);
    $gift = ($this->idOf)($course, 'Regalo');
    $this->school->call('POST', "/sections/$four/move", ['position' => 0])->assertOk();
    expect(($this->byTitle)($course))->toBe(['Módulo 4' => 3, 'Módulo 1' => 0, 'Módulo 2' => 1, 'Módulo 3' => 2, 'Regalo' => 3]);
    $this->school->call('PUT', "/sections/$gift/payment", ['part' => 0, 'free' => true])->assertOk()->assertJsonPath("data.keys.modules.$gift.free", true)->assertJsonPath('data.keys.parts', 3);

    ($this->as)('admin');
    $modules = array_column($this->school->call('GET', "/sales/offers/$course")->json('data.modules.modules'), null, 'id');
    expect($modules[$gift])->toMatchArray(['part' => 0, 'free' => true])->and($this->school->call('GET', "/sales/offers/$course")->json('data.modules.parts'))->toHaveCount(3);
    // Y al revés: lo que se cambia en la venta se ve en la llave
    ($this->price)($course, ['opens' => [...array_map(fn (array $m): int => $m['part'], $modules), $two => 0, $gift => 1], 'samples' => []])->assertOk();
    expect(($this->byTitle)($course))->toMatchArray(['Módulo 2' => 0, 'Regalo' => 1]);
    expect(implode(' ', array_column($this->school->call('GET', '/audit')->assertOk()->json('data'), 'what')))->toContain('sin costo el módulo «Regalo»');
});

it('sin cobro por módulos la llave no menciona el pago', function (): void {
    $course = ($this->course)(sells: false);
    expect(($this->keys)($course))->toBeNull();
    $this->school->call('PUT', '/sections/'.($this->idOf)($course, 'Módulo 2').'/payment', ['part' => 1, 'free' => false])->assertJsonValidationErrorFor('part');
    $this->school->call('PUT', "/sales/offers/$course", ['price' => '300', 'parts' => 3, 'listed' => true])->assertOk();
    expect(($this->keys)($course))->toBeNull();
    // Al pasar a módulos aparece en todos, y al volver se va
    ($this->price)($course)->assertOk();
    expect(array_column(($this->keys)($course)['modules'], 'part'))->toBe([0, 1, 2, 3]);
    $this->school->call('PUT', "/sales/offers/$course", ['price' => '300', 'parts' => 1, 'listed' => true])->assertOk();
    expect(($this->keys)($course))->toBeNull();
});

it('un módulo sin costo se abre a todos los matriculados, y dice cuántos ya lo habían pagado', function (): void {
    $course = ($this->course)();
    ($this->enroll)($course)->assertOk();
    foreach ([0, 1, 2, 3] as $n) {
        ($this->pay)($n);
    }
    ($this->enroll)($course, [], 'eva')->assertOk();
    $gift = ($this->section)($course, 'Regalo');
    $three = ($this->idOf)($course, 'Módulo 3');
    expect(($this->keys)($course)['modules'][$three]['paid'])->toBe(1)->and(($this->keys)($course)['modules'][$gift]['paid'])->toBe(0);
    $this->school->call('PUT', "/sections/$gift/payment", ['part' => 0, 'free' => true])->assertOk();
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    expect(($this->open)($course, 'eva'))->toBe(['Regalo'])->and(($this->orders)('eva'))->toHaveCount(4);
});

it('otra institución no cambia qué abre cada pago', function (): void {
    $course = ($this->course)();
    $section = ($this->idOf)($course, 'Módulo 2');
    $other = new School($this);
    $other->person('COORDINATOR', 'jefa@ejemplo.test');
    $other->signIn('jefa@ejemplo.test')->assertOk();
    $other->call('PUT', "/sections/$section/payment", ['part' => 0, 'free' => true])->assertNotFound();
});

it('matriculado a mano hasta una cuota: se abre lo pagado, con su comprobante, y lo demás se cobra', function (): void {
    $course = ($this->course)();
    $receipt = $this->school->call('POST', '/sales/receipts', ['file' => UploadedFile::fake()->image('voucher.jpg', 300, 300)])->assertCreated()->json('data.id');
    ($this->enroll)($course, ['charge' => 'UNTIL', 'method' => 'YAPE'])->assertJsonValidationErrorFor('paid');
    ($this->enroll)($course, ['charge' => 'UNTIL', 'paid' => 3])->assertJsonValidationErrorFor('method');
    ($this->enroll)($course, ['charge' => 'UNTIL', 'paid' => 9, 'method' => 'YAPE'])->assertJsonValidationErrorFor('paid');
    expect(($this->orders)())->toBe([]);
    ($this->enroll)($course, ['charge' => 'UNTIL', 'paid' => 3, 'method' => 'YAPE', 'receipt' => $receipt])->assertOk();
    $orders = ($this->orders)();
    expect(array_column($orders, 'status'))->toBe(['PAID', 'PAID', 'PAID', 'PENDING'])->and($orders[0]->receipt_file_id)->toBe($receipt)->and(($this->open)($course))->toBe(['Módulo 1', 'Módulo 2', 'Módulo 3']);
    $found = array_column($this->school->call('GET', '/sales?status=PAID')->assertOk()->json('data'), null, 'id')[$orders[0]->id];
    expect($found['receipt']['name'])->toBe('voucher.webp')->and($found['together']['parts'])->toBe(3);
    ($this->pay)(3)->assertNoContent();
    expect(($this->open)($course))->toHaveCount(4);

    // Lo elige solo quien lleva las ventas, y con un comprobante suyo
    ($this->enroll)($course, ['charge' => 'UNTIL', 'paid' => 1, 'method' => 'CASH', 'receipt' => (string) Str::uuid()], 'eva')->assertJsonValidationErrorFor('receipt');
    expect(($this->orders)('eva'))->toBe([]);
    School::asSystem(fn ($db) => $db->table('course_teachers')->insertOrIgnore(['tenant_id' => $this->school->tenant, 'course_id' => $course, 'user_id' => $this->docente]));
    ($this->as)('docente');
    ($this->enroll)($course, ['charge' => 'UNTIL', 'paid' => 1, 'method' => 'CASH'], 'eva')->assertForbidden();
    $this->school->call('POST', '/sales/receipts', ['file' => UploadedFile::fake()->image('v.jpg')])->assertForbidden();
});

it('quien ya avisó que pagó ve que se está confirmando, no el botón de pagar', function (): void {
    $course = ($this->course)();
    ($this->enroll)($course)->assertOk();
    ($this->pay)(0);
    ($this->as)('luis');
    // Paga la cuota que eligió, no la primera de la lista
    $third = ($this->orders)()[2]->id;
    $this->school->call('POST', "/purchases/$third/payment", ['method' => 'YAPE', 'reference' => 'OP-3'])->assertOk();
    $locks = array_column(($this->learn)($course), 'module');
    expect($locks[1])->toMatchArray(['review' => false, 'order' => ($this->orders)()[1]->id])->and($locks[2])->toMatchArray(['review' => true, 'order' => null, 'amount' => '160.00']);
    $this->school->call('POST', "/sales/$third/confirm")->assertOk();
    expect(($this->open)($course))->toBe(['Módulo 1', 'Módulo 3']);
});

it('un módulo agregado después de vender no detiene lo que ya se compró', function (string $by, bool $sequential): void {
    $course = ($this->course)(['due_by' => $by, 'may_advance' => false, 'in_order' => ! $sequential]);
    School::asSystem(fn ($db) => $db->table('courses')->where('tenant_id', $this->school->tenant)->where('id', $course)->update(['sequential' => $sequential]));
    foreach (['luis', 'eva'] as $who) {
        ($this->enroll)($course, [], $who)->assertOk();
        ($this->pay)(0, $who);
    }
    ($this->pay)(1);
    $new = ($this->section)($course, 'Nuevo');
    $this->school->call('POST', "/sections/$new/move", ['position' => 1])->assertOk();
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    // A quien ya compró se le abre al completar sus pagos, y mientras tanto no estorba
    expect(array_column(($this->learn)($course), 'title'))->toBe(['Módulo 1', 'Nuevo', 'Módulo 2', 'Módulo 3', 'Módulo 4'])
        ->and(($this->learn)($course)[1]['module'])->toMatchArray(['reason' => 'MODULE', 'part' => null])->and(($this->learn)($course)[2]['module']['needs']['item'])->toBe('Módulo 1');
    ($this->finish)($course, 1);
    expect(($this->open)($course))->toBe(['Módulo 1', 'Módulo 2']);
    ($this->finish)($course, 3);
    // Quien no había pagado esa cuota ya tiene hasta cuándo
    ($this->finish)($course, 1, 'eva');
    expect(($this->orders)('eva')[1]->due_on)->toBe($by === 'DONE' ? '2027-01-07' : '2027-02-04');
    foreach ([2, 3] as $n) {
        ($this->pay)($n);
    }
    ($this->finish)($course, 4);
    expect(($this->open)($course))->toContain('Nuevo');
})->with([['DONE', false], ['DONE', true], ['FIRST', false]]);

it('mover los módulos no cambia cuándo tocan las cuotas ya vendidas', function (): void {
    $course = ($this->course)(['due_by' => 'DONE']);
    ($this->enroll)($course)->assertOk();
    ($this->pay)(0);
    $this->school->call('POST', '/sections/'.($this->idOf)($course, 'Módulo 3').'/move', ['position' => 0])->assertOk();
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    app()->call([new RemindInstallments, 'handle']);
    expect(array_column(($this->orders)(), 'due_on'))->toBe(['2027-01-04', null, null, null]);
    // El módulo 1 quedó segundo: sigue siendo el que habilita la cuota 1, y solo esa
    ($this->finish)($course, 2);
    expect(array_column(($this->orders)(), 'due_on'))->toBe(['2027-01-04', '2027-01-07', null, null]);
    $this->school->call('POST', '/sales/receivables/'.($this->orders)()[2]->id.'/move', ['due_on' => '2027-02-01', 'reason' => 'Viaja.'])->assertJsonValidationErrorFor('due_on');
});

it('lo que ya se abrió no se cierra si el docente agrega algo obligatorio', function (string $by, bool $unpaid): void {
    $course = ($this->course)(['due_by' => $by, 'may_advance' => false, 'opens_unpaid' => $unpaid]);
    ($this->enroll)($course)->assertOk();
    ($this->pay)(0);
    $unpaid || ($this->pay)(1);
    ($this->finish)($course, 1);
    $this->school->call('POST', "/courses/$course/items", ['section_id' => ($this->idOf)($course, 'Módulo 1'), 'type' => 'LINK', 'title' => 'Otra lectura', 'url' => 'https://ejemplo.test/'])->assertCreated();
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    expect(($this->open)($course))->toBe(['Módulo 1', 'Módulo 2']);
    $unpaid && expect(($this->pay)(1)->status())->toBe(204)->and(($this->open)($course))->toBe(['Módulo 1', 'Módulo 2']);
})->with([['DONE', false], ['FIRST', false], ['DONE', true]]);

it('lo que ya estaba terminado al pagar también queda abierto', function (): void {
    $course = ($this->course)(['due_by' => 'FIRST', 'may_advance' => false]);
    ($this->enroll)($course)->assertOk();
    ($this->pay)(0);
    ($this->finish)($course, 1);
    ($this->pay)(1);
    expect(($this->open)($course))->toBe(['Módulo 1', 'Módulo 2'])->and(($this->orders)()[1]->due_on)->toBe('2027-01-04');
    $this->school->call('POST', "/courses/$course/items", ['section_id' => ($this->idOf)($course, 'Módulo 1'), 'type' => 'LINK', 'title' => 'Otra lectura', 'url' => 'https://ejemplo.test/'])->assertCreated();
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    expect(($this->open)($course))->toBe(['Módulo 1', 'Módulo 2']);
});
