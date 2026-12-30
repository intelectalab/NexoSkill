<?php

declare(strict_types=1);

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->student = $this->school->person('STUDENT', 'luis@ejemplo.test');
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->people = fn (string $query = '') => $this->school->call('GET', "/people$query")->assertOk()->json('data');
    $this->fields = fn (array $fields) => $this->school->call('PUT', '/own-fields/people', ['fields' => $fields]);
    $this->list = fn (string $name, string $csv, array $more = []) => $this->school->call('POST', $name, ['file' => UploadedFile::fake()->createWithContent('lista.csv', $csv), ...$more]);
    ($this->as)('admin');
});

it('la lista junta a todos y responde quién no entra desde hace meses', function (): void {
    School::asSystem(function ($db): void {
        $db->table('users')->where('id', $this->teacher)->update(['last_seen_at' => now()->subDays(120), 'document_type' => 'DNI', 'document_number' => '40123456', 'phone' => '987654321']);
        $db->table('users')->where('id', $this->student)->update(['last_seen_at' => now()]);
    });
    expect(array_column(($this->people)(), 'id'))->toHaveCount(3)
        ->and(array_column(($this->people)('?seen=90'), 'id'))->toBe([$this->teacher])
        ->and(array_column(($this->people)('?q=40123456'), 'document_number'))->toBe(['40123456'])
        ->and(($this->people)('?role=TEACHER&sort=seen&down=1')[0])->toMatchArray(['phone' => '987654321', 'id' => $this->teacher])
        ->and(($this->people)('?since=2090-01-01'))->toBe([]);
    $role = ($this->people)('?role=TEACHER')[0]['role_id'];
    expect(array_column(($this->people)("?role_id=$role"), 'id'))->toBe([$this->teacher]);
    // La ficha dice en qué cursos está y qué es en cada uno
    $course = $this->school->call('POST', '/courses', ['title' => 'Excel'])->assertCreated()->json('data.id');
    $this->school->call('PUT', "/courses/$course/teachers", ['teacher_ids' => [$this->teacher]])->assertNoContent();
    $this->school->call('GET', "/people/{$this->teacher}/courses")->assertOk()->assertJsonPath('data', [['id' => $course, 'title' => 'Excel', 'role' => 'TEACHER']]);
});

it('un dato propio se pide, se valida, filtra y llega por archivo', function (): void {
    ($this->fields)([['name' => 'Sede', 'kind' => 'CHOICE', 'choices' => ['Norte', 'Sur'], 'required' => true, 'seen' => true], ['name' => 'Oficina', 'kind' => 'NUMBER']])->assertOk();
    [$site, $office] = array_column($this->school->call('GET', '/own-fields/people')->json('data'), 'id');
    $new = ['role' => 'TEACHER', 'first_name' => 'Rosa', 'last_name' => 'Díaz', 'email' => 'rosa@ejemplo.test'];
    $this->school->call('POST', '/people', $new)->assertJsonValidationErrorFor("own.$site");
    $this->school->call('POST', '/people', [...$new, 'own' => [$site => 'Oeste']])->assertJsonValidationErrorFor("own.$site");
    $rosa = $this->school->call('POST', '/people', [...$new, 'own' => [$site => 'norte', $office => '12,5']])->assertCreated()->json('data');
    expect($rosa['own'])->toBe([$site => 'Norte', $office => '12.5']);
    ($this->list)('/people/import/staff', "Nombres;Apellidos;Correo;Rol;Sede\nMarco;Soto;marco@ejemplo.test;Docente;Sur\nEva;Paz;eva@ejemplo.test;Docente;Luna")
        ->assertOk()->assertJsonPath('data.created', 1)->assertJsonPath('data.errors.0.row', 3);
    expect(array_column(($this->people)("?own[$site]=Sur"), 'first_name'))->toBe(['Marco']);
    // Quitarlo se lleva lo escrito, y lo demás queda
    ($this->fields)([['id' => $office, 'name' => 'Oficina', 'kind' => 'NUMBER']])->assertOk();
    expect(collect(($this->people)('?q=rosa'))->first()['own'])->toBe([$office => '12.5']);
    ($this->fields)([['name' => 'A', 'kind' => 'TEXT'], ['name' => 'a', 'kind' => 'TEXT']])->assertJsonValidationErrorFor('fields.1.name');
});

it('carga al personal con su rol y sus cursos, sin dar más de lo que se puede', function (): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Excel'])->json('data.id');
    $sheet = "Nombres;Apellidos;Correo;Rol;Curso\nRosa;Díaz;rosa@ejemplo.test;Docente;Excel\nIván;Ruiz;ivan@ejemplo.test;Administrador;\nOlga;Mora;olga@ejemplo.test;Jefa;\nRosa;Otra;rosa@ejemplo.test;Docente;";
    $done = ($this->list)('/people/import/staff', $sheet)->assertOk()->json('data');
    expect($done['created'])->toBe(2)->and($done['courses'])->toBe([['title' => 'Excel', 'added' => 1]])->and(array_column($done['errors'], 'row'))->toBe([4, 5]);
    expect(array_column(($this->people)('?role=COORDINATOR&q=ivan'), 'email'))->toBe(['ivan@ejemplo.test']);
    // Quien no da roles en pantalla tampoco los da por archivo
    $role = $this->school->call('POST', '/roles', ['name' => 'Secretaría', 'base_role' => 'COORDINATOR', 'permissions' => ['people.manage']])->json('created');
    $other = $this->school->person('COORDINATOR', 'secre@ejemplo.test');
    $this->school->call('PUT', "/people/$other/role", ['role_id' => $role])->assertOk();
    ($this->as)('secre');
    $done = ($this->list)('/people/import/staff', "Nombres;Apellidos;Correo;Rol\nPía;Sol;pia@ejemplo.test;Administrador\nTeo;Luz;teo@ejemplo.test;Docente")->assertOk()->json('data');
    expect($done['created'])->toBe(1)->and(array_column($done['errors'], 'row'))->toBe([2]);
    // Sin ese permiso tampoco ve las cuentas de administradores en la lista de todos
    expect(array_unique(array_column(($this->people)(), 'role')))->not->toContain('COORDINATOR');
    $this->school->call('PUT', '/own-fields/people', ['fields' => []])->assertForbidden();
});

it('una academia no exige la fecha de nacimiento; un colegio, sí; y con fecha manda la edad', function (): void {
    $new = ['role' => 'STUDENT', 'first_name' => 'Ana', 'last_name' => 'Ríos', 'email' => 'ana@ejemplo.test'];
    $this->school->call('POST', '/people', $new)->assertJsonValidationErrorFor('birth_date');
    School::asSystem(fn ($db) => $db->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'ACADEMY']));
    $this->school->call('GET', '/own-fields/people')->assertJsonPath('asks_birth_date', false);
    $this->school->call('POST', '/people', $new)->assertCreated()->assertJsonPath('data.needs_authorization', false);
    $this->school->call('POST', '/people', [...$new, 'email' => 'nina@ejemplo.test', 'birth_date' => now()->subYears(10)->toDateString()])->assertCreated()->assertJsonPath('data.needs_authorization', true);
    ($this->list)('/people/import', "Nombres;Apellidos;Correo\nLeo;Paz;leo@ejemplo.test", ['signed' => '1'])->assertOk()->assertJsonPath('data.created', 1);
    // La institución puede pedirla igual, y entonces vuelve a mandar
    $this->school->call('PUT', '/people-rules', ['asks_birth_date' => true])->assertOk()->assertJsonPath('asks_birth_date', true);
    $this->school->call('POST', '/people', [...$new, 'email' => 'otra@ejemplo.test'])->assertJsonValidationErrorFor('birth_date');
});

it('el teléfono guarda su país, al de antes no se le inventa, y la lista se ordena por documento y teléfono', function (): void {
    $new = fn (string $name, array $more) => $this->school->call('POST', '/people', ['role' => 'TEACHER', 'first_name' => $name, 'last_name' => 'Díaz', 'email' => mb_strtolower($name).'@ejemplo.test', ...$more])->assertCreated()->json('data');
    $rosa = $new('Rosa', ['phone' => '11 2345 6789', 'phone_country' => 'AR', 'document_type' => 'DNI', 'document_number' => '40000002']);
    $ivan = $new('Ivan', ['phone' => '987654321', 'document_type' => 'DNI', 'document_number' => '40000001']);
    expect($rosa['phone_full'])->toBe('541123456789')->and($ivan['phone_full'])->toBe('51987654321');
    School::asSystem(fn ($db) => $db->table('users')->where('id', $ivan['id'])->update(['phone_full' => null]));
    $edit = fn (array $p, array $more) => $this->school->call('PUT', "/people/{$p['id']}", ['first_name' => 'Otro', 'last_name' => 'Díaz', 'email' => $p['email'], ...$more]);
    $edit($ivan, ['phone' => '987654321', 'phone_country' => ''])->assertOk()->assertJsonPath('data.phone_full', null);
    $edit($ivan, ['phone' => '987654321', 'phone_country' => 'PE'])->assertJsonPath('data.phone_full', '51987654321');
    // Lo que el formulario no manda se queda como estaba
    $edit($rosa, [])->assertOk()->assertJsonPath('data.phone_full', '541123456789');
    $edit($rosa, ['phone' => ''])->assertJsonPath('data.phone_full', null);
    expect(array_slice(array_column(($this->people)('?sort=document'), 'id'), 0, 2))->toBe([$ivan['id'], $rosa['id']])
        ->and(($this->people)('?sort=document&down=1')[0]['id'])->toBe($rosa['id'])
        ->and(($this->people)('?sort=phone')[0]['id'])->toBe($ivan['id']);
});
