<?php

declare(strict_types=1);

use App\Modules\Courses\Application\Contracts\SeatHolds;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'admin' => 'COORDINATOR', 'luis' => 'STUDENT', 'eva' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $this->$name)->update(['first_name' => ucfirst($name)]));
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->course = function (string $title): string {
        $id = $this->school->call('POST', '/courses', ['title' => $title])->assertCreated()->json('data.id');
        $section = $this->school->call('POST', "/courses/$id/sections", ['title' => 'Módulo 1'])->json('data.sections.0.id');
        $this->school->call('POST', "/courses/$id/items", ['section_id' => $section, 'type' => 'LINK', 'title' => 'Bienvenida', 'url' => 'https://ejemplo.test/uno'])->assertCreated();
        $this->school->call('POST', "/courses/$id/publish")->assertOk();
        $this->school->call('PUT', "/sales/offers/$id", ['price' => '100', 'listed' => true])->assertOk();

        return $id;
    };
    $this->inside = fn (string $who, string $course): bool => School::db()->table('enrollments')->where('student_id', $who)->where('course_id', $course)->where('status', 'ACTIVE')->exists();
    $this->list = fn (string ...$rows): array => ['file' => UploadedFile::fake()->createWithContent('lista.csv', "Nombres;Apellidos;Fecha de nacimiento;Correo;Código\n".implode("\n", $rows)), 'signed' => '1'];
    $this->company = fn (string $name = 'Minera Sur'): string => $this->school->call('POST', '/sales/companies', ['name' => $name])->assertCreated()->json('data.id');
    $this->enroll = fn (string $company, string $course, array $who, array $more = []) => $this->school->call('POST', "/sales/companies/$company/deals", ['product_id' => $course, 'bundle' => '0', 'amount' => '900.50', ...$who, ...$more]);
    /** Los que cursan por una empresa, ya inscritos. */
    $this->deal = fn (string $company, string $course, string ...$rows): string => ($this->enroll)($company, $course, ($this->list)(...$rows))->assertOk()->json('data.deals.0.id');
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => json_encode(['off' => []])]);
    ($this->as)('admin');
});

it('inscribe a todos con una lista: usa las cuentas que ya existen y crea las demás', function (): void {
    $course = ($this->course)('Álgebra');
    $company = ($this->company)();
    $answer = ($this->enroll)($company, $course, ($this->list)('Otro;Nombre;;LUIS@ejemplo.test;', 'Nora;Nueva;01/02/1990;nora@ejemplo.test;', 'Ciro;Sincorreo;01/02/1990;;w-1', 'Mal;Fecha;32/01/1990;mal@ejemplo.test;', 'Doc;Ente;01/02/1990;docente@ejemplo.test;'), ['due_on' => now()->addMonth()->toDateString()])->assertOk();

    expect($answer->json('result.enrolled'))->toBe(3)->and($answer->json('result.created'))->toBe(2)
        ->and(array_column($answer->json('result.errors'), 'row'))->toBe([5, 6])
        ->and(array_column($answer->json('result.keys'), 'code'))->toBe(['W-1'])
        ->and($answer->json('data.deals.0.status'))->toBe('OPEN')->and($answer->json('data.deals.0.total'))->toBe('900.50')
        ->and(array_column($answer->json('data.deals.0.workers'), 'last_name'))->toBe(['Nueva', 'Prueba', 'Sincorreo'])
        ->and(array_column($answer->json('data.deals.0.workers'), 'percent'))->toBe([0, 0, 0]);
    // Entran ya, aunque la empresa no haya pagado. Y a quien tenía cuenta no se le cambió el nombre
    expect(($this->inside)($this->luis, $course))->toBeTrue()->and(School::linkSentTo('nora@ejemplo.test'))->not->toBeNull()
        ->and(School::db()->table('users')->where('id', $this->luis)->value('first_name'))->toBe('Luis');
    $this->school->call('GET', '/sales/companies?q=minera')->assertOk()->assertJsonPath('data.0.workers', 3)->assertJsonPath('data.0.owed', '900.50')->assertJsonPath('data.0.late', false);
    $this->school->call('GET', '/sales/companies?q=otra')->assertJsonPath('meta.total', 0);
});

it('un código de otra persona no le da el curso a quien no es', function (): void {
    $course = ($this->course)('Álgebra');
    School::asSystem(fn ($db) => $db->table('learner_profiles')->where('user_id', $this->eva)->update(['student_code' => 'E-1']));
    $company = ($this->company)();
    $answer = ($this->enroll)($company, $course, ($this->list)('Luis;X;;luis@ejemplo.test;E-1', 'Nora;N;01/02/1990;nora@ejemplo.test;e-1'))->assertOk();
    // Ninguna fila sirvió: no se contrata nada
    expect($answer->json('result.enrolled'))->toBe(0)->and($answer->json('result.errors'))->toHaveCount(2)->and($answer->json('data.deals'))->toBe([])
        ->and(($this->inside)($this->eva, $course))->toBeFalse();
    // Solo el código, sin correo, sí la encuentra
    ($this->enroll)($company, $course, ($this->list)('Eva;X;;;e-1'))->assertOk()->assertJsonPath('result.enrolled', 1);
    expect(($this->inside)($this->eva, $course))->toBeTrue();
});

it('registra el pago una vez y lo suma a lo cobrado', function (): void {
    $course = ($this->course)('Álgebra');
    $company = ($this->company)();
    $deal = ($this->deal)($company, $course, 'L;P;;luis@ejemplo.test;');
    $path = "/sales/companies/$company/deals/$deal";
    $this->school->call('POST', "$path/pay", ['method' => ''])->assertJsonValidationErrorFor('method');
    $this->school->call('POST', "$path/pay", ['method' => 'TRANSFER', 'reference' => '778899'])->assertOk()->assertJsonPath('data.deals.0.status', 'PAID')->assertJsonPath('data.deals.0.reference', '778899');
    $this->school->call('POST', "$path/pay", ['method' => 'CASH'])->assertJsonValidationErrorFor('deal');
    $this->school->call('GET', '/sales')->assertJsonPath('month', ['total' => '900.50', 'count' => 1]);
    $this->school->call('GET', '/sales/companies')->assertJsonPath('data.0.owed', null);
    // Pagado de una vez
    ($this->enroll)($company, ($this->course)('Física'), ['students' => [$this->luis]], ['method' => 'CASH'])->assertOk()->assertJsonPath('data.deals.0.status', 'PAID');
});

it('agrega trabajadores, los quita y no repite a quien ya estaba', function (): void {
    $course = ($this->course)('Álgebra');
    $company = ($this->company)();
    $deal = ($this->deal)($company, $course, 'L;P;;luis@ejemplo.test;');
    $path = "/sales/companies/$company/deals/$deal/workers";
    $this->school->call('POST', $path)->assertJsonValidationErrorFor('file');
    // A alguien de fuera de la empresa no se le elige por su id
    $this->school->call('POST', $path, ['students' => [$this->eva]])->assertJsonValidationErrorFor('file');
    $this->school->call('POST', $path, ($this->list)('L;P;;luis@ejemplo.test;', 'E;P;;eva@ejemplo.test;'))->assertOk()->assertJsonPath('result.enrolled', 1)->assertJsonCount(2, 'data.deals.0.workers');
    $this->school->call('DELETE', "$path/{$this->luis}")->assertOk()->assertJsonCount(1, 'data.deals.0.workers');
    expect(($this->inside)($this->luis, $course))->toBeFalse()->and(($this->inside)($this->eva, $course))->toBeTrue();
    $this->school->call('DELETE', "$path/{$this->luis}")->assertNotFound();
});

it('al anular salen solo quienes entraron por la empresa', function (): void {
    $course = ($this->course)('Álgebra');
    // Eva ya estaba en el curso; Luis entra por la empresa
    $this->school->call('POST', '/sales', ['student_id' => $this->eva, 'product_id' => $course, 'bundle' => false, 'amount' => '100', 'method' => 'CASH'])->assertCreated();
    $company = ($this->company)();
    $deal = ($this->deal)($company, $course, 'L;P;;luis@ejemplo.test;', 'E;P;;eva@ejemplo.test;');
    $this->school->call('POST', "/sales/companies/$company/deals/$deal/annul", ['reason' => ''])->assertJsonValidationErrorFor('reason');
    $this->school->call('POST', "/sales/companies/$company/deals/$deal/annul", ['reason' => 'Se arrepintió'])->assertOk()->assertJsonPath('data.deals.0.status', 'ANNULLED');
    expect(($this->inside)($this->luis, $course))->toBeFalse()->and(($this->inside)($this->eva, $course))->toBeTrue();
    $this->school->call('POST', "/sales/companies/$company/deals/$deal/workers", ['students' => [$this->luis]])->assertJsonValidationErrorFor('deal');
});

it('si su compra se anula y la empresa cubre el curso, se queda hasta que la empresa se vaya', function (): void {
    $course = ($this->course)('Álgebra');
    $order = $this->school->call('POST', '/sales', ['student_id' => $this->luis, 'product_id' => $course, 'bundle' => false, 'amount' => '100', 'method' => 'CASH'])->assertCreated()->json('data.id');
    $company = ($this->company)();
    $deal = ($this->deal)($company, $course, 'L;P;;luis@ejemplo.test;');
    $this->school->call('POST', "/sales/$order/annul", ['reason' => 'Lo paga su empresa'])->assertOk();
    expect(($this->inside)($this->luis, $course))->toBeTrue();
    $this->school->call('POST', "/sales/companies/$company/deals/$deal/annul", ['reason' => 'Fin'])->assertOk();
    expect(($this->inside)($this->luis, $course))->toBeFalse();
});

it('una cuota vencida del trabajador no cierra lo que paga su empresa', function (): void {
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'HIGHER']);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => json_encode(['off' => []])]);
    $course = ($this->course)('Álgebra');
    $this->school->call('PUT', '/sales/overdue', ['overdue' => 'CLOSE_COURSE'])->assertOk();
    $this->school->call('POST', '/sales', ['student_id' => $this->luis, 'product_id' => $course, 'bundle' => false, 'amount' => '100', 'parts' => 2, 'method' => 'CASH'])->assertCreated();
    $held = function (): array {
        $this->travel(2)->months();
        app(TenantContext::class)->setTenant($this->school->tenant);
        $held = app(SeatHolds::class)->of($this->luis);
        $this->travelBack();

        return $held;
    };
    expect($held())->toHaveKey($course);
    ($this->deal)(($this->company)(), $course, 'L;P;;luis@ejemplo.test;');
    expect($held())->toBe([]);
});

it('cuida los datos de cada empresa', function (): void {
    $company = $this->school->call('POST', '/sales/companies', ['name' => ' Minera  Sur ', 'tax_id' => '20 123456789', 'phone' => '+51 999-888-777', 'email' => 'rh@sur.test'])->assertCreated()
        ->assertJsonPath('data.name', 'Minera Sur')->assertJsonPath('data.tax_id', '20123456789')->assertJsonPath('data.phone', '51999888777')->json('data.id');
    $this->school->call('POST', '/sales/companies', ['name' => 'MINERA SUR'])->assertJsonValidationErrorFor('name');
    $this->school->call('POST', '/sales/companies', ['name' => 'Otra', 'tax_id' => '20123456789'])->assertJsonValidationErrorFor('tax_id');
    $this->school->call('POST', '/sales/companies', ['name' => 'Otra', 'tax_id' => '123'])->assertJsonValidationErrorFor('tax_id');
    $this->school->call('PUT', "/sales/companies/$company", ['name' => 'Minera Norte'])->assertOk()->assertJsonPath('data.tax_id', null);
    $empty = ($this->company)('Vacía');
    $this->school->call('DELETE', "/sales/companies/$empty")->assertNoContent();
    ($this->deal)($company, ($this->course)('Álgebra'), 'L;P;;luis@ejemplo.test;');
    $this->school->call('DELETE', "/sales/companies/$company")->assertJsonValidationErrorFor('company');
});

it('sin permiso para agregar personas solo inscribe a quienes ya tienen cuenta', function (): void {
    $course = ($this->course)('Álgebra');
    $company = ($this->company)();
    $this->school->person('COORDINATOR', 'ventas@ejemplo.test');
    $role = $this->school->call('POST', '/roles', ['name' => 'Ventas', 'base_role' => 'COORDINATOR', 'permissions' => ['sales.manage']])->assertCreated()->json('created');
    $seller = School::db()->table('users')->where('email', 'ventas@ejemplo.test')->value('id');
    $this->school->call('PUT', "/people/$seller/role", ['role_id' => $role])->assertOk();
    ($this->as)('ventas');
    ($this->enroll)($company, $course, ($this->list)('L;P;;luis@ejemplo.test;', 'Nora;N;01/02/1990;nora@ejemplo.test;'))->assertOk()->assertJsonPath('result.enrolled', 1)->assertJsonPath('result.created', 0)->assertJsonPath('result.errors.0.row', 3);
});

it('nadie más las ve, y lo contratado no se borra', function (): void {
    $course = ($this->course)('Álgebra');
    $company = ($this->company)();
    ($this->deal)($company, $course, 'L;P;;luis@ejemplo.test;');
    foreach (['luis', 'docente'] as $who) {
        ($this->as)($who);
        $this->school->call('GET', '/sales/companies')->assertForbidden();
    }
    $other = new School($this);
    $other->person('COORDINATOR', 'otra@ejemplo.test');
    $other->signIn('otra@ejemplo.test')->assertOk();
    School::db()->table('tenant_settings')->where('tenant_id', $other->tenant)->update(['template_json' => json_encode(['off' => []])]);
    $other->call('GET', '/sales/companies')->assertOk()->assertJsonPath('meta.total', 0);
    $other->call('GET', "/sales/companies/$company")->assertNotFound();
    expect(DB::connection('pgsql_platform')->table('sales_companies')->count())->toBe(0);
    foreach ([fn () => DB::table('sales_company_deals')->delete(), fn () => DB::table('sales_company_deals')->update(['total' => 1])] as $write) {
        expect(fn () => DB::transaction($write))->toThrow(QueryException::class, 'permission denied');
    }
});

it('el teléfono de una empresa y de sus contactos guarda su país, y se conserva al cambiar otra cosa', function (): void {
    $data = ['name' => 'Minera Sur', 'phone' => '+34 612 345 678', 'contacts' => [['name' => 'Iván', 'phone' => '300 123 4567', 'phone_country' => 'CO'], ['name' => 'Luz', 'phone' => '987654321']]];
    $saved = $this->school->call('POST', '/sales/companies', $data)->assertCreated()->assertJsonPath('data.phone_full', '34612345678')->assertJsonPath('data.contacts.0.phone_full', '573001234567')->assertJsonPath('data.contacts.1.phone_full', '51987654321')->json('data');
    app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate(fn () => DB::table('sales_companies_contacts')->where('company_id', $saved['id'])->where('name', 'Luz')->update(['phone_full' => null])));
    $again = ['name' => 'Minera del Sur', 'phone' => $saved['phone'], 'contacts' => array_map(fn (array $c): array => ['name' => $c['name'], 'phone' => $c['phone']], $saved['contacts'])];
    $this->school->call('PUT', "/sales/companies/{$saved['id']}", $again)->assertOk()->assertJsonPath('data.phone_full', '34612345678')->assertJsonPath('data.contacts.0.phone_full', '573001234567')->assertJsonPath('data.contacts.1.phone_full', null);
});
