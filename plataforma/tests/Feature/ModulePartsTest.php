<?php

declare(strict_types=1);

use Illuminate\Http\UploadedFile;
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
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->price = fn (string $course, int $parts, array $change = []) => $this->school->call('PUT', "/sales/offers/$course/modules", ['initial' => '100', 'amounts' => array_fill(0, $parts, '150'), 'first_part' => 'SAME_DAY', 'first_part_on' => null, 'due_day' => null, 'full_discount' => 0,
        'sells_to' => 'ALL', 'in_order' => false, 'opens_unpaid' => false, 'paid_certificate' => false, 'initial_opens_first' => false, 'opens' => null, 'listed' => true, 'featured' => false, ...$change]);
    $this->titles = fn (string $course): array => array_column($this->school->call('GET', "/courses/$course")->assertOk()->json('data.sections'), 'title');
    $this->fill = fn (string $course, string $section) => $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'LINK', 'title' => 'Lectura', 'url' => 'https://ejemplo.test/'])->assertCreated();
    ($this->as)('admin');
    $draft = $this->school->call('POST', '/courses', ['title' => 'Seguridad'])->assertCreated()->json('data');
    $this->course = $draft['id'];
    $this->first = $draft['sections'][0]['id'];
    School::asSystem(fn ($db) => $db->table('course_teachers')->insertOrIgnore(['tenant_id' => $this->school->tenant, 'course_id' => $this->course, 'user_id' => $this->docente]));
});

it('subir las cuotas crea los módulos que faltan, y deshacer los quita', function (): void {
    ($this->price)($this->course, 1)->assertOk()->assertJsonPath('created', []);
    $up = ($this->price)($this->course, 5, ['create' => true])->assertOk()->assertJsonCount(4, 'created');
    expect(($this->titles)($this->course))->toBe(['Módulo 1', 'Módulo 2', 'Módulo 3', 'Módulo 4', 'Módulo 5'])
        ->and(array_column($up->json('data.modules.calendar'), 'opens'))->toBe([[], ['Módulo 1'], ['Módulo 2'], ['Módulo 3'], ['Módulo 4'], ['Módulo 5']]);
    // Ya están: volver a pedirlo no crea más
    ($this->price)($this->course, 5, ['create' => true])->assertJsonPath('created', []);

    ($this->price)($this->course, 1, ['undo' => $up->json('created')])->assertOk()->assertJsonPath('kept', 0);
    expect(($this->titles)($this->course))->toBe(['Módulo 1']);
});

it('deshacer no toca lo que ya tiene algo dentro ni lo que no creó', function (): void {
    ($this->price)($this->course, 1)->assertOk();
    $made = ($this->price)($this->course, 4, ['create' => true])->json('created');
    ($this->fill)($this->course, $made[1]);
    $own = $this->school->call('POST', "/courses/$this->course/sections", ['title' => 'Repaso'])->json('data.sections.4.id');
    // El primero estaba antes y «Repaso» lo hizo una persona: se piden y se quedan
    ($this->price)($this->course, 1, ['undo' => [...$made, $this->first, $own]])->assertOk()->assertJsonPath('kept', 1);
    expect(($this->titles)($this->course))->toBe(['Módulo 1', 'Módulo 3', 'Repaso']);
});

it('bajar las cuotas nunca borra un módulo, y al volver a subir todo sigue ahí', function (): void {
    ($this->price)($this->course, 5, ['create' => true])->assertOk();
    $sections = $this->school->call('GET', "/courses/$this->course")->json('data.sections');
    ($this->fill)($this->course, $sections[3]['id']);
    $down = ($this->price)($this->course, 2, ['create' => true])->assertOk()->assertJsonPath('created', []);
    expect(array_column($down->json('data.modules.modules'), 'part'))->toBe([1, 2, null, null, null]);
    ($this->price)($this->course, 5, ['create' => true])->assertOk()->assertJsonPath('created', []);
    $this->school->call('GET', "/courses/$this->course")->assertJsonCount(5, 'data.sections')->assertJsonPath('data.sections.3.id', $sections[3]['id'])->assertJsonCount(1, 'data.sections.3.items');
});

it('con una cuota que no abre nada no se pone a la venta; sin venderlo, se guarda', function (): void {
    ($this->price)($this->course, 3)->assertUnprocessable()->assertJsonValidationErrorFor('opens');
    expect(json_encode(($this->price)($this->course, 3)->json(), JSON_UNESCAPED_UNICODE))->toContain('Las cuotas 2 y 3 no abren ningún módulo');
    expect(School::db()->table('course_offers')->where('course_id', $this->course)->exists())->toBeFalse();
    ($this->price)($this->course, 3, ['listed' => false])->assertOk();
    // Elegido a mano también se mira, y crear solo llena la que falta
    ($this->price)($this->course, 2, ['opens' => [$this->first => 2]])->assertJsonValidationErrorFor('opens');
    $made = ($this->price)($this->course, 2, ['opens' => [$this->first => 2], 'create' => true])->assertOk()->assertJsonCount(1, 'created');
    expect(array_column($made->json('data.modules.modules'), 'part', 'title'))->toBe(['Módulo 1' => 2, 'Módulo 2' => 1]);

    // Al bajar y volver a subir, el que se quedó sin pago ocupa la cuota: no se crea otro
    $opens = [$this->first => 1, $made->json('created.0') => null];
    ($this->price)($this->course, 1, ['opens' => $opens])->assertOk()->assertJsonPath('data.modules.modules.1.part', null);
    ($this->price)($this->course, 2, ['opens' => $opens, 'create' => true])->assertOk()->assertJsonPath('created', [])->assertJsonPath('data.modules.modules.1.part', 2);
});

it('la bienvenida no cuenta, y se sigue la palabra del curso', function (): void {
    $this->school->call('PUT', "/sections/$this->first", ['title' => 'Bienvenida'])->assertOk();
    $this->school->call('POST', "/courses/$this->course/sections", ['title' => 'Semana 1: Equipos'])->assertCreated();
    ($this->price)($this->course, 3, ['create' => true])->assertOk()->assertJsonCount(2, 'created')->assertJsonPath('data.suggested', 3);
    expect(($this->titles)($this->course))->toBe(['Bienvenida', 'Semana 1: Equipos', 'Semana 2', 'Semana 3']);
});

it('quien arma el contenido lee qué cuotas esperan un módulo, sin montos', function (): void {
    ($this->price)($this->course, 3, ['listed' => false])->assertOk();
    ($this->as)('docente');
    $draft = $this->school->call('GET', "/courses/$this->course")->assertOk()->assertJsonPath('data.empty_parts', [2, 3]);
    expect($draft->getContent())->not->toContain('150');
    $this->school->call('POST', "/courses/$this->course/sections", ['title' => 'Módulo 2'])->assertJsonPath('data.empty_parts', [3]);
    $this->school->call('POST', "/courses/$this->course/sections", ['title' => 'Módulo 3'])->assertJsonPath('data.empty_parts', []);
});

it('dice quién entró sin orden a quien lleva las ventas, y a nadie más', function (): void {
    ($this->fill)($this->course, $this->first);
    $this->school->call('GET', "/courses/$this->course/participants")->assertJsonPath('data.in_parts', null);
    ($this->price)($this->course, 1)->assertOk();
    $this->school->call('POST', "/courses/$this->course/publish")->assertOk();
    $this->school->call('POST', '/sales', ['student_id' => $this->luis, 'product_id' => $this->course, 'bundle' => false, 'modules' => true, 'paid' => 1, 'method' => 'CASH'])->assertCreated();
    // A mano y sin cobrarle, no crea ninguna orden
    $this->school->call('POST', "/courses/$this->course/participants", ['student_ids' => [$this->eva], 'charge' => 'FREE'])->assertOk()->assertJsonPath('data.added', 1);
    $seen = $this->school->call('GET', "/courses/$this->course/participants")->assertJsonPath('data.in_parts', 'MODULES')->json('data.students');
    expect(array_column($seen, 'no_order', 'id'))->toEqual([$this->luis => false, $this->eva => true]);
    $this->school->call('GET', '/sales/offers')->assertJsonPath('data.0.without_order', 1);
    $this->school->call('GET', '/sales?status=PAID')->assertJsonCount(1, 'data');

    ($this->as)('docente');
    $seen = $this->school->call('GET', "/courses/$this->course/participants")->assertJsonPath('data.in_parts', 'MODULES')->json('data.students');
    expect(array_column($seen, 'no_order'))->toBe([]);
});

it('una lista o una sección que llevan a un curso en cuotas lo dicen antes', function (): void {
    ($this->fill)($this->course, $this->first);
    $this->school->call('PUT', "/sales/offers/$this->course", ['price' => '300', 'parts' => 3, 'listed' => true])->assertOk();
    $group = $this->school->call('POST', '/groups', ['name' => 'Tarde'])->json('data.id');
    $this->school->call('POST', "/courses/$this->course/groups", ['group_id' => $group])->assertOk();
    $this->school->call('GET', '/groups')->assertJsonPath('data.0.courses.0.in_parts', 'PARTS');

    $send = fn (string $cells, array $more = []) => $this->school->call('POST', '/people/import', ['signed' => '1', 'file' => UploadedFile::fake()->createWithContent('l.csv', "Nombres;Apellidos;Fecha de nacimiento;Correo;Código;Sección;Curso\nLuis;Prueba;;luis@ejemplo.test;;$cells"), ...$more]);
    foreach (['Tarde;', ';Seguridad'] as $cells) {
        $send($cells)->assertStatus(409)->assertJsonPath('code', 'ENTERS_FREE');
    }
    expect(School::db()->table('enrollments')->where('course_id', $this->course)->count())->toBe(0);
    $send(';Seguridad', ['free' => '1'])->assertOk()->assertJsonPath('data.courses.0.added', 1);
    // Sin curso que se cobre, nada que avisar
    $send('Mañana;')->assertOk();
});
