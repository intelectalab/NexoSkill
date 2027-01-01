<?php

declare(strict_types=1);

use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2027-01-04 15:00:00');
    $this->school = new School($this);
    foreach ([['level' => 'HIGHER'], ['template_json' => '{"off":[]}']] as $change) {
        School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update($change);
    }
    foreach (['admin' => 'COORDINATOR', 'luis' => 'STUDENT', 'eva' => 'STUDENT', 'ana' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->fill = fn (string $course, string $section) => $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'LINK', 'title' => 'Lectura', 'url' => 'https://ejemplo.test/'])->assertCreated();
    $this->publish = fn (string $course) => $this->school->call('POST', "/courses/$course/publish")->assertOk();
    /** Cuatro módulos, y solo el primero tiene algo: los demás se llenan cada semana. El pago inicial no abre ninguno. */
    $this->weekly = function (array $change = []): array {
        $draft = $this->school->call('POST', '/courses', ['title' => 'Álgebra'])->assertCreated()->json('data');
        foreach (range(1, 4) as $n) {
            $sections = $this->school->call('POST', "/courses/{$draft['id']}/sections", ['title' => "Módulo $n"])->assertCreated()->json('data.sections');
        }
        $this->school->call('DELETE', "/sections/{$draft['sections'][0]['id']}")->assertOk();
        $ids = array_column(array_slice($sections, 1), 'id');
        $this->school->call('PUT', "/sales/offers/{$draft['id']}/modules", ['initial' => '100', 'amounts' => ['150', '160', '170', '180'], 'first_part' => 'NEXT_MONTH', 'first_part_on' => null, 'due_day' => null, 'full_discount' => 0, 'sells_to' => 'ALL',
            'in_order' => false, 'opens_unpaid' => false, 'paid_certificate' => false, 'initial_opens_first' => false, 'opens' => null, 'listed' => true, 'due_by' => 'DATE', ...$change])->assertOk();
        ($this->fill)($draft['id'], $ids[0]);
        ($this->publish)($draft['id']);

        return [$draft['id'], $ids];
    };
    $this->inside = fn (callable $do) => app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate($do));
    $this->orders = fn (string $who = 'luis'): array => ($this->inside)(fn (): array => DB::table('sales_orders')->where('student_id', $this->$who)->orderBy('number')->get()->all());
    /** El número de módulo que abre cada pago de esa persona. */
    $this->opened = fn (array $ids, string $who = 'luis'): array => ($this->inside)(fn (): array => array_map(fn (object $o): array => array_map(fn (string $id): int => (int) array_search($id, $ids, true) + 1, DB::table('sales_order_modules')->where('order_id', $o->id)->orderBy('title')->pluck('section_id')->all()), DB::table('sales_orders')->where('student_id', $this->$who)->orderBy('number')->get()->all()));
    $this->pay = fn (int $n, string $who = 'luis') => $this->school->call('POST', '/sales/receivables/'.($this->orders)($who)[$n]->id.'/pay', ['method' => 'CASH'])->assertNoContent();
    $this->see = function (string $course, string $who = 'luis'): array {
        ($this->as)($who);
        $shown = $this->school->call('GET', "/learn/courses/$course")->assertOk()->json('data.sections');
        ($this->as)('admin');

        return array_column(array_map(fn (array $s): array => ['title' => $s['title'], 'module' => $s['module']], $shown), 'module', 'title');
    };
    // Lo vendido no lo borra la aplicación: solo quien es dueño de la base
    $this->asOwner = fn (callable $do) => DB::connection('pgsql_owner')->transaction(function ($db) use ($do): void {
        $db->select("select set_config('app.tenant_id', ?, true), set_config('app.user_role', 'SYSTEM', true)", [$this->school->tenant]);
        expect($do($db))->toBeGreaterThan(0);
    });
    $this->forget = function (array $parts): void {
        $orders = ($this->orders)();
        ($this->asOwner)(fn ($db) => $db->table('sales_order_modules')->where('tenant_id', $this->school->tenant)->whereIn('order_id', array_map(fn (int $n): string => $orders[$n]->id, $parts))->delete());
    };
    ($this->as)('admin');
});

it('cada cuota abre el módulo que se mostró al vender, aunque se llene después', function (string $how): void {
    [$course, $ids] = ($this->weekly)();
    if ($how === 'compra') {
        ($this->as)('luis');
        expect(array_column($this->school->call('GET', '/catalog')->assertOk()->json('data.0.modules.calendar'), 'opens'))->toBe([[], ['Módulo 1'], ['Módulo 2'], ['Módulo 3'], ['Módulo 4']]);
        $this->school->call('POST', "/catalog/$course", ['parts' => 5])->assertCreated();
        ($this->as)('admin');
        $this->school->call('POST', '/sales/'.($this->orders)()[0]->id.'/confirm', ['method' => 'CASH'])->assertOk();
    } elseif ($how === 'clave') {
        $this->school->call('PUT', "/courses/$course", ['enroll_key' => 'ALGEBRA'])->assertOk();
        ($this->as)('luis');
        $this->school->call('POST', '/learn/courses/join', ['key' => 'ALGEBRA'])->assertSuccessful();
        ($this->as)('admin');
        ($this->pay)(0);
    } else {
        $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->luis]])->assertOk();
        ($this->pay)(0);
    }
    expect(($this->opened)($ids))->toBe([[], [1], [2], [3], [4]]);
    ($this->fill)($course, $ids[1]);
    ($this->publish)($course);
    expect(($this->see)($course)['Módulo 2'])->toMatchArray(['reason' => 'MODULE', 'part' => 2, 'amount' => '160.00', 'order' => ($this->orders)()[2]->id]);
    // Se paga solo esa, no todo
    ($this->pay)(2);
    expect(array_column(($this->see)($course), 'reason'))->toBe(['MODULE', 'OPEN']);
})->with(['compra', 'a mano', 'clave']);

it('lo ya vendido con cuotas vacías toma su módulo al publicarse, sin mover lo que tenía ni regalar nada', function (): void {
    [$course, $ids] = ($this->weekly)();
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->luis]])->assertOk();
    foreach ([0, 1, 3] as $n) {
        ($this->pay)($n);
    }
    // Como quedaban antes: solo la primera cuota sabía qué abría
    ($this->forget)([2, 3, 4]);
    // Después de vender, el docente agrega otro: entra con la última cuota de la oferta, no en la de quien ya compró
    $this->travelTo('2027-01-11 15:00:00');
    ($this->as)('admin');
    $new = $this->school->call('POST', "/courses/$course/sections", ['title' => 'Repaso'])->json('data.sections.4.id');
    foreach ([$ids[1], $ids[2]] as $id) {
        ($this->fill)($course, $id);
    }
    ($this->publish)($course);
    expect(($this->opened)([...$ids, $new]))->toBe([[], [1], [2], [3], [4]]);
    // La 3 ya estaba pagada: se abre. La 2 no: espera, con su monto
    $seen = ($this->see)($course);
    expect(array_column($seen, 'reason'))->toBe(['OPEN', 'MODULE', 'OPEN'])->and($seen['Módulo 2'])->toMatchArray(['part' => 2, 'amount' => '160.00']);

    // Lo que ya sabe qué abre no cambia aunque cambie la oferta, y lo agregado después se abre al completar los pagos
    $later = $this->school->call('POST', "/courses/$course/sections", ['title' => 'Extra'])->json('data.sections.5.id');
    ($this->fill)($course, $later);
    ($this->publish)($course);
    expect(($this->opened)([...$ids, $new, $later]))->toBe([[], [1], [2], [3], [4]])->and(($this->see)($course)['Extra'])->toMatchArray(['reason' => 'MODULE', 'part' => null, 'amount' => null]);
});

it('una cuota que ya no se cobra, o un curso que dejó de venderse por módulos, no toma nada', function (): void {
    [$course, $ids] = ($this->weekly)();
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->luis]])->assertOk();
    ($this->pay)(0);
    $this->school->call('POST', '/sales/receivables/'.($this->orders)()[2]->id.'/drop', ['reason' => 'Beca.'])->assertNoContent();
    ($this->forget)([2, 3, 4]);
    ($this->publish)($course);
    expect(($this->opened)($ids))->toBe([[], [1], [], [3], [4]]);
    ($this->forget)([3, 4]);
    $this->school->call('PUT', "/sales/offers/$course", ['price' => '300', 'parts' => 1, 'listed' => true])->assertOk();
    ($this->publish)($course);
    expect(($this->opened)($ids))->toBe([[], [1], [], [], []]);
});

it('por avance, un módulo que todavía se llena no cuenta como terminado', function (): void {
    [$course, $ids] = ($this->weekly)(['due_by' => 'DONE', 'initial_opens_first' => false, 'opens' => null]);
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->luis]])->assertOk();
    ($this->pay)(0);
    ($this->pay)(1);
    ($this->as)('luis');
    $item = $this->school->call('GET', "/learn/courses/$course")->json('data.sections.0.items.0.id');
    $this->school->call('GET', "/learn/courses/$course/items/$item")->assertOk();
    ($this->as)('admin');
    // Terminó el 1: toca la cuota 2. La 3 espera al módulo 2, que nadie pudo hacer todavía
    expect(array_map(fn (object $o): bool => $o->due_on !== null, ($this->orders)()))->toBe([true, true, true, false, false]);
});

it('a la empresa también: cada cobro abre el suyo, y los de antes se completan al publicar', function (string $first): void {
    [$course, $ids] = ($this->weekly)(['first_part' => $first]);
    $company = $this->school->call('POST', '/sales/companies', ['name' => 'Minera Sur', 'contacts' => []])->assertSuccessful()->json('data.id');
    $sheet = UploadedFile::fake()->createWithContent('l.csv', "Nombres;Apellidos;Fecha de nacimiento;Correo\nAna;Ríos;01/01/1990;ana@ejemplo.test");
    $this->school->call('POST', "/sales/companies/$company/deals", ['product_id' => $course, 'bundle' => false, 'modules' => true, 'signed' => '1', 'file' => $sheet])->assertSuccessful();
    $opened = fn (): array => ($this->inside)(fn (): array => array_map(fn (object $c): array => DB::table('sales_company_charge_modules')->where('charge_id', $c->id)->pluck('title')->all(), DB::table('sales_company_charges')->where('tenant_id', $this->school->tenant)->orderBy('part')->get()->all()));
    $all = $first === 'SAME_DAY' ? [['Módulo 1'], ['Módulo 2'], ['Módulo 3'], ['Módulo 4']] : [[], ['Módulo 1'], ['Módulo 2'], ['Módulo 3'], ['Módulo 4']];
    expect($opened())->toBe($all);
    ($this->asOwner)(fn ($db) => $db->table('sales_company_charge_modules')->where('tenant_id', $this->school->tenant)->where('title', '<>', 'Módulo 1')->delete());
    ($this->fill)($course, $ids[1]);
    ($this->publish)($course);
    expect($opened())->toBe($all);
})->with(['SAME_DAY', 'NEXT_MONTH']);
