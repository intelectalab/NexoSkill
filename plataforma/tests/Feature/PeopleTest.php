<?php

declare(strict_types=1);

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Writer\XLSX\Writer;
use Tests\Support\School;

const GUARDIAN = ['guardian_name' => 'Rosa Rojas', 'guardian_relationship' => 'Madre', 'guardian_document' => '40123456', 'signed' => true];

/**
 * @param  array<string, mixed>  $changes
 * @return array<string, mixed>
 */
function student(array $changes = []): array
{
    return ['role' => 'STUDENT', 'first_name' => 'Luis', 'last_name' => 'Rojas', 'email' => 'luis@ejemplo.test', 'birth_date' => '2005-05-20', ...$changes];
}

/** @return array<string, mixed> */
function upload(string $content, string $name = 'lista.csv'): array
{
    return ['file' => UploadedFile::fake()->createWithContent($name, $content), 'signed' => '1'];
}

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
});

it('solo el administrador gestiona personas', function (string $role): void {
    $this->school->person($role, 'yo@ejemplo.test');
    $this->school->signIn('yo@ejemplo.test')->assertOk();
    $id = (string) Str::uuid();

    foreach ([['GET', '/people?role=STUDENT'], ['POST', '/people'], ['POST', '/people/import'], ['GET', '/people/import/template'], ['PUT', "/people/$id"],
        ['POST', "/people/$id/suspend"], ['POST', "/people/$id/reactivate"], ['POST', "/people/$id/access"], ['PUT', "/people/$id/authorization"], ['DELETE', "/people/$id/authorization"]] as [$method, $path]) {
        $this->school->call($method, $path, student(['role' => 'COORDINATOR']))->assertForbidden();
    }
})->with(['STUDENT', 'TEACHER', 'PARENT']);

it('invita por correo y la persona activa su cuenta', function (string $role): void {
    $this->school->asAdmin();
    $id = $this->school->call('POST', '/people', student(['role' => $role]))->assertCreated()
        ->assertJsonPath('data.status', 'INVITED')->assertJsonPath('key', null)->json('data.id');
    $link = School::linkSentTo('luis@ejemplo.test');

    $this->school->call('DELETE', '/session');
    $response = $this->school->call('POST', '/password', ['link' => $link, 'password' => 'mi-clave-nueva'])->assertOk();
    expect($this->school->status($id))->toBe('ACTIVE')->and($this->school->audit($id))->toBe(['person.created', 'person.activated']);
    // Un administrador además vincula su teléfono
    ($role === 'COORDINATOR' ? $this->school->code($response->json('data.setup.secret')) : $response)->assertOk()->assertJsonPath('data.role', $role);
})->with(['STUDENT', 'TEACHER', 'COORDINATOR', 'PARENT']);

it('a un alumno sin correo le da una clave temporal, y se le puede dar otra', function (): void {
    $this->school->asAdmin();
    $created = $this->school->call('POST', '/people', student(['email' => null, 'code' => 'a-1024']))->assertCreated()->assertJsonPath('data.code', 'A-1024');
    expect($created->json('key'))->toMatch('/^[A-Z2-9]{4}-[A-Z2-9]{4}$/');
    Mail::assertNothingSent();

    $new = $this->school->call('POST', "/people/{$created->json('data.id')}/access")->assertOk()->json('key');
    $this->school->signIn('A-1024', $created->json('key'))->assertUnprocessable();
    $this->school->signIn('A-1024', $new)->assertOk()->assertJsonPath('data.choose_password', true);
});

it('la invitación de un menor espera a su autorización', function (): void {
    $this->school->asAdmin();
    $id = $this->school->call('POST', '/people', student(['birth_date' => now()->subYears(13)->toDateString()]))->assertCreated()
        ->assertJsonPath('data.needs_authorization', true)->json('data.id');
    Mail::assertNothingSent();
    $this->school->call('POST', "/people/$id/access")->assertUnprocessable()->assertJsonPath('code', 'NEEDS_AUTHORIZATION');

    $this->school->call('PUT', "/people/$id/authorization", [...GUARDIAN, 'signed' => false])->assertJsonValidationErrorFor('signed');
    $this->school->call('PUT', "/people/$id/authorization", GUARDIAN)->assertOk()
        ->assertJsonPath('data.needs_authorization', false)->assertJsonPath('data.guardian.relationship', 'MADRE');
    $link = School::linkSentTo('luis@ejemplo.test');

    // Si se retira, el enlace que ya recibió no alcanza para entrar
    $this->school->call('DELETE', "/people/$id/authorization")->assertOk()->assertJsonPath('data.needs_authorization', true);
    $this->school->call('POST', '/password', ['link' => $link, 'password' => 'mi-clave-nueva'])->assertForbidden()->assertJsonPath('code', 'NEEDS_AUTHORIZATION');
    expect($this->school->status($id))->toBe('INVITED');
});

it('quien cumple 14 hoy ya no necesita autorización; quien los cumple mañana, todavía', function (): void {
    $this->school->asAdmin();
    $birth = now('America/Lima')->subYears(14);

    $this->school->call('POST', '/people', student(['birth_date' => $birth->toDateString()]))->assertJsonPath('data.needs_authorization', false);
    $this->school->call('POST', '/people', student(['email' => 'b@ejemplo.test', 'birth_date' => $birth->addDay()->toDateString()]))->assertJsonPath('data.needs_authorization', true);
});

it('rechaza datos que no sirven', function (array $changes, string $field): void {
    $this->school->asAdmin()->call('POST', '/people', student($changes))->assertJsonValidationErrorFor($field);
})->with([
    'sin nombre' => [['first_name' => ' '], 'first_name'],
    'sin correo ni código' => [['email' => null], 'email'],
    'docente sin correo' => [['role' => 'TEACHER', 'email' => null, 'code' => 'D-100'], 'email'],
    'código con arroba' => [['code' => 'a@b'], 'code'],
    'sin fecha' => [['birth_date' => null], 'birth_date'],
    'fecha imposible' => [['birth_date' => '2010-02-31'], 'birth_date'],
    'fecha futura' => [['birth_date' => '2090-01-01'], 'birth_date'],
    'apoderado incompleto' => [['guardian_name' => 'Rosa'], 'guardian_document'],
    'rol inventado' => [['role' => 'SYSTEM'], 'role'],
    'familia sin correo' => [['role' => 'PARENT', 'email' => null, 'code' => 'F-100'], 'email'],
]);

it('no repite correo ni código dentro de la institución, y sí en otra', function (): void {
    $this->school->asAdmin()->call('POST', '/people', student(['code' => 'A-10']))->assertCreated();
    $this->school->call('POST', '/people', student(['email' => 'LUIS@ejemplo.test']))->assertJsonValidationErrorFor('email');
    $this->school->call('POST', '/people', student(['email' => 'otro@ejemplo.test', 'code' => 'a-10']))->assertJsonValidationErrorFor('code');

    (new School($this))->asAdmin()->call('POST', '/people', student(['code' => 'A-10']))->assertCreated();
});

it('no ve ni toca a personas de otra institución', function (): void {
    $other = (new School($this))->person(email: 'ajeno@ejemplo.test');
    $this->school->asAdmin();

    $this->school->call('GET', '/people?role=STUDENT')->assertJsonPath('meta.total', 0);
    $this->school->call('PUT', "/people/$other", student())->assertNotFound();
    $this->school->call('POST', "/people/$other/suspend")->assertNotFound();
    $this->school->call('POST', "/people/$other/access")->assertNotFound();
});

it('al cambiar el correo, el enlace anterior deja de servir y sale otro', function (): void {
    $id = $this->school->asAdmin()->call('POST', '/people', student())->json('data.id');
    $old = School::linkSentTo('luis@ejemplo.test');
    $this->school->call('PUT', "/people/$id", student(['email' => 'nuevo@ejemplo.test', 'last_name' => 'Rojas Díaz']))->assertOk()->assertJsonPath('data.last_name', 'Rojas Díaz');

    $this->school->call('POST', '/password/link', ['link' => $old])->assertStatus(410);
    $this->school->call('POST', '/password/link', ['link' => School::linkSentTo('nuevo@ejemplo.test')])->assertOk();
});

it('suspende y reactiva, pero nadie se suspende a sí mismo', function (): void {
    $id = $this->school->asAdmin()->call('POST', '/people', student())->json('data.id');
    $link = School::linkSentTo('luis@ejemplo.test');
    $this->school->call('POST', "/people/$id/suspend")->assertJsonPath('data.status', 'SUSPENDED');
    $this->school->call('POST', '/password/link', ['link' => $link])->assertStatus(410);
    $this->school->call('POST', "/people/$id/reactivate")->assertJsonPath('data.status', 'INVITED');

    $me = $this->school->call('GET', '/session')->json('data.id');
    $this->school->call('POST', "/people/$me/suspend")->assertUnprocessable()->assertJsonPath('code', 'OWN_ACCOUNT');
});

it('busca por varias palabras en cualquier orden', function (string $text, int $total): void {
    $this->school->asAdmin()->call('POST', '/people', student(['code' => 'A-77']));

    $this->school->call('GET', '/people?role=STUDENT&q='.urlencode($text))->assertJsonPath('meta.total', $total);
    $this->school->call('GET', '/people?role=TEACHER')->assertJsonPath('meta.total', 0);
})->with([['rojas  luis', 1], ['LUIS', 1], ['a-77', 1], ['luis díaz', 0], ['%', 0]]);

it('carga las filas correctas de una lista y dice qué falla en las demás', function (): void {
    $this->school->asAdmin()->call('POST', '/people', student(['code' => 'YA-1']));
    $csv = "Apellidos;Nombres;Fecha de nacimiento;Correo;Código;Apoderado;Parentesco;Documento del apoderado;Sobra\n"
        ."Pérez;Ana;15/03/2005;ana@ejemplo.test;;;;;x\n"
        ."Ñahui;Beto;02/09/2016;;b-20;Rosa Ñahui;madre;40123456;\n"
        ."Cruz;Carla;31/02/2005;carla@ejemplo.test;;;;;\n"
        ."Díaz;;01/01/2005;d@ejemplo.test;;;;;\n"
        ."Eras;Eva;01/01/2005;ANA@ejemplo.test;;;;;\n"
        ."Flor;Fe;01/01/2005;luis@ejemplo.test;;;;;\n"
        ."Gil;Gino;01/01/2005;;ya-1;;;;\n"
        .'Horna;Hugo;2016-01-01;hugo@ejemplo.test;;;;;';
    $data = $this->school->call('POST', '/people/import', upload($csv))->assertOk()->json('data');

    expect($data['created'])->toBe(3)
        ->and(array_column($data['errors'], 'row'))->toBe([4, 5, 6, 7, 8])
        ->and($data['errors'][2]['message'])->toContain('fila 2')
        ->and($data['keys'])->toHaveCount(1)
        ->and($data['keys'][0]['name'])->toBe('Ñahui, Beto');

    $this->school->signIn('B-20', $data['keys'][0]['key'])->assertOk()->assertJsonPath('data.choose_password', true);
    // Hugo es menor y no trae autorización: su invitación queda en espera
    expect(School::linkSentTo('ana@ejemplo.test'))->not->toBeNull()->and(School::linkSentTo('hugo@ejemplo.test'))->toBeNull();
});

it('lee un CSV de Excel en español y un archivo .xlsx', function (): void {
    $this->school->asAdmin();
    $latin = mb_convert_encoding("Nombres,Apellidos,Fecha de nacimiento,Código\nIñigo,Muñoz,01/02/2005,1001\n", 'Windows-1252', 'UTF-8');
    $this->school->call('POST', '/people/import', upload($latin))->assertJsonPath('data.created', 1);

    $path = (string) tempnam(sys_get_temp_dir(), 'x');
    $writer = new Writer;
    $writer->openToFile($path);
    $writer->addRow(Row::fromValues(['NOMBRES', 'apellidos', 'Fecha De Nacimiento', 'Codigo']));
    $writer->addRow(Row::fromValues(['Eva', 'Luna', new DateTimeImmutable('2005-03-04'), 20230001]));
    $writer->close();
    $this->school->call('POST', '/people/import', upload((string) file_get_contents($path), 'lista.xlsx'))->assertJsonPath('data.created', 1);

    $people = $this->school->call('GET', '/people?role=STUDENT')->json('data');
    expect(array_map(fn (array $p): array => [$p['last_name'], $p['birth_date'], $p['code']], $people))
        ->toBe([['Luna', '2005-03-04', '20230001'], ['Muñoz', '2005-02-01', '1001']]);
});

it('la plantilla que se descarga se puede cargar tal cual', function (): void {
    $response = $this->school->asAdmin()->call('GET', '/people/import/template')->assertOk();
    $content = (string) file_get_contents($response->baseResponse->getFile()->getPathname());

    $this->school->call('POST', '/people/import', upload($content, 'plantilla.xlsx'))->assertJsonPath('data.created', 2)->assertJsonPath('data.errors', []);
});

it('rechaza un archivo que no sirve', function (string $content, string $name): void {
    $this->school->asAdmin()->call('POST', '/people/import', upload($content, $name))->assertJsonValidationErrorFor('file');
})->with([
    'sin columnas' => ["a,b\n1,2\n", 'lista.csv'],
    'sin alumnos' => ["Nombres,Apellidos,Fecha de nacimiento\n", 'lista.csv'],
    'falso Excel' => ['no soy un excel', 'lista.xlsx'],
    'otro tipo' => ['%PDF', 'lista.pdf'],
    'demasiadas filas' => ["Nombres,Apellidos,Fecha de nacimiento,Código\n".implode("\n", array_map(fn (int $i): string => "A,B,01/01/2005,C$i", range(100, 2100))), 'lista.csv'],
]);

it('carga 1000 alumnos en pocos segundos', function (): void {
    $this->school->asAdmin();
    Queue::fake();
    $rows = array_map(fn (int $i): string => "Nombre $i,Apellido $i,01/01/2005,alumno$i@ejemplo.test", range(1, 1000));
    $start = microtime(true);
    $this->school->call('POST', '/people/import', upload("Nombres,Apellidos,Fecha de nacimiento,Correo\n".implode("\n", $rows)))->assertJsonPath('data.created', 1000);

    expect(microtime(true) - $start)->toBeLessThan(20.0)
        ->and(School::db()->table('outbox_events')->where('tenant_id', $this->school->tenant)->count())->toBe(1000);

    // Que la siguiente prueba no tenga que entregarlos
    School::db()->table('outbox_events')->where('tenant_id', $this->school->tenant)->update(['dispatched_at' => now()]);
});

it('rechaza un Excel chico que al abrirse llenaría el disco', function (): void {
    $this->school->asAdmin();
    $path = tempnam(sys_get_temp_dir(), 'x');
    $zip = new ZipArchive;
    $zip->open($path, ZipArchive::OVERWRITE);
    $zip->addFromString('xl/sharedStrings.xml', str_repeat('0', 40 * 1024 * 1024));
    $zip->close();
    $content = (string) file_get_contents($path);
    expect(strlen($content))->toBeLessThan(100_000);
    $this->school->call('POST', '/people/import', upload($content, 'lista.xlsx'))->assertUnprocessable()->assertJsonPath('message', 'No se pudo leer el archivo. Guárdalo de nuevo como Excel (.xlsx) o CSV.');
    unlink($path);
});

it('un administrador le quita a otro el teléfono perdido, y ni la sesión ni la contraseña de antes sirven', function (): void {
    $other = $this->school->person('COORDINATOR', 'otra@ejemplo.test');
    $teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->signIn('otra@ejemplo.test')->assertOk();
    $before = session()->get('person');
    $this->school->asAdmin();
    $me = $this->school->call('GET', '/session')->json('data.id');

    $this->school->call('DELETE', "/people/$me/phone")->assertUnprocessable()->assertJsonPath('code', 'OWN_ACCOUNT');
    $this->school->call('DELETE', "/people/$teacher/phone")->assertNotFound();
    $foreign = (new School($this))->person('COORDINATOR', 'ajena@ejemplo.test');
    $this->school->call('DELETE', "/people/$foreign/phone")->assertNotFound();
    $this->school->call('DELETE', "/people/$other/phone")->assertNoContent();
    expect($this->school->audit($other))->toContain('person.phone_forgotten');

    session()->put('person', $before);
    $this->school->call('GET', '/session')->assertExactJson(['data' => null]);
    $this->school->signIn('otra@ejemplo.test')->assertUnprocessable();
    $setup = $this->school->call('POST', '/password', ['link' => School::linkSentTo('otra@ejemplo.test'), 'password' => 'otra-clave-larga'])->assertOk()->json('data.setup');
    $this->school->code($setup['secret'])->assertOk()->assertJsonPath('data.id', $other);
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    $this->school->call('DELETE', "/people/$other/phone")->assertForbidden();
});
