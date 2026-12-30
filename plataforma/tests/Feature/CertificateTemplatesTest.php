<?php

declare(strict_types=1);

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['brand_color' => '#0a5fb4']);
    foreach (['docente' => 'TEACHER', 'admin' => 'COORDINATOR', 'ana' => 'STUDENT', 'beto' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->look = ['name' => 'Diploma', 'title' => 'Diploma', 'body' => 'por aprobar el programa', 'color' => '#1F7347', 'hours' => 20, 'signer_name' => 'Rosa Díaz', 'signer_role' => 'Directora'];
    /** Un curso de una página que terminan esas personas. */
    $this->finish = function (string $title, array $settings, string ...$who): string {
        ($this->as)('docente');
        $course = $this->school->call('POST', '/courses', ['title' => $title])->json('data');
        $item = $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => 'Uno', 'type' => 'TEXT', 'text' => 'x'])->json('data.sections.0.items.0.id');
        $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => array_map(fn (string $w): string => $this->$w, $who)]);
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
        $this->school->call('PUT', "/courses/{$course['id']}/certificates", ['is_enabled' => true, 'needs_pass' => false, 'hours' => null, 'valid_months' => null, 'signer_name' => null, 'signer_role' => null, ...$settings])->assertOk();
        foreach ($who as $one) {
            ($this->as)($one);
            $this->school->call('GET', "/learn/courses/{$course['id']}/items/$item")->assertOk();
        }

        return $course['id'];
    };
    // Cada prueba es una sola transacción: todos los certificados llevan la misma hora
    $this->code = fn (string $who, string $course = '%'): string => (string) School::db()->table('certificates')->where('student_id', $this->$who)->where('course_title', 'like', $course)->value('code');
});

it('la institución empieza con una plantilla de su color, y no se repite', function (): void {
    ($this->as)('admin');
    foreach ([1, 2] as $_) {
        $this->school->call('GET', '/certificate-templates')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Certificado del curso')->assertJsonPath('data.0.color', '#0a5fb4')->assertJsonPath('data.0.courses', []);
    }
});

it('cada curso entrega la plantilla que eligió, con lo suyo por delante', function (): void {
    ($this->as)('admin');
    $diploma = $this->school->call('POST', '/certificate-templates', $this->look)->assertOk()->assertJsonCount(2, 'data')->json('id');

    ($this->finish)('Primeros auxilios', ['template_id' => $diploma], 'ana');
    $this->school->call('GET', '/certificates/'.($this->code)('ana'))->assertJsonPath('data.heading', 'Diploma')->assertJsonPath('data.body', 'por aprobar el programa')->assertJsonPath('data.color', '#1f7347')
        ->assertJsonPath('data.hours', 20)->assertJsonPath('data.signer', ['name' => 'Rosa Díaz', 'role' => 'Directora']);

    // Lo que el curso escribe manda; sin decir cuál, la de siempre
    ($this->finish)('Costura', ['template_id' => $diploma, 'hours' => 8, 'signer_name' => 'Luis Rey'], 'beto');
    $this->school->call('GET', '/certificates/'.($this->code)('beto'))->assertJsonPath('data.hours', 8)->assertJsonPath('data.signer', ['name' => 'Luis Rey', 'role' => null]);
    ($this->finish)('Cocina', [], 'beto');
    $this->school->call('GET', '/certificates/'.($this->code)('beto', 'Cocina'))->assertJsonPath('data.heading', 'Certificado')->assertJsonPath('data.hours', null);

    ($this->as)('admin');
    $this->school->call('GET', '/certificate-templates')->assertJsonPath('data.0.courses', ['Cocina'])->assertJsonPath('data.1.courses', ['Costura', 'Primeros auxilios']);
    // Cambiar la plantilla no toca el papel ya dado
    $this->school->call('PUT', "/certificate-templates/$diploma", [...$this->look, 'title' => 'Constancia'])->assertOk();
    $this->school->call('GET', '/certificates/'.($this->code)('ana'))->assertJsonPath('data.heading', 'Diploma');
});

it('una hoja libre se guarda con lo que no puede faltar, y el papel dado conserva la suya', function (): void {
    $at = fn (string $field, int $y, array $more = []): array => ['type' => 'field', 'field' => $field, 'x' => 50, 'y' => $y, 'size' => 3, 'turn' => 0, ...$more];
    $sheet = ['background' => 'white', 'image' => null, 'elements' => [
        ['type' => 'shape', 'shape' => 'frame', 'tall' => 0.7, 'color' => '#1f7347', 'x' => 50, 'y' => 50, 'size' => 96, 'turn' => 0],
        ['type' => 'text', 'text' => 'Promoción 2027', 'x' => 50, 'y' => 10, 'size' => 2, 'turn' => 0, 'font' => 'script', 'bold' => false, 'width' => 40],
        $at('student', 40, ['font' => 'serif', 'align' => 'left', 'width' => 60]), $at('course', 60), $at('qr', 80), $at('code', 90),
    ]];
    ($this->as)('admin');
    // Sin el QR no se podría comprobar; y un dato inventado no existe
    $this->school->call('POST', '/certificate-templates', [...$this->look, 'layout' => [...$sheet, 'elements' => array_slice($sheet['elements'], 0, 4)]])
        ->assertUnprocessable()->assertJsonPath('errors', ['layout.elements' => ['Falta el código QR, el código escrito. Agrégalo desde «Datos».']]);
    $this->school->call('POST', '/certificate-templates', [...$this->look, 'layout' => [...$sheet, 'elements' => [...$sheet['elements'], $at('email', 5)]]])->assertUnprocessable();
    // El nombre del curso puede venir ya impreso en el diseño
    $this->school->call('POST', '/certificate-templates', [...$this->look, 'name' => 'Sin curso', 'layout' => [...$sheet, 'elements' => array_values(array_filter($sheet['elements'], fn (array $e): bool => ($e['field'] ?? '') !== 'course'))]])->assertOk();
    $diploma = $this->school->call('POST', '/certificate-templates', [...$this->look, 'layout' => $sheet])->assertOk()->json('id');
    $saved = collect($this->school->call('GET', '/certificate-templates')->json('data'))->firstWhere('id', $diploma);
    expect($saved['layout']['elements'][0])->toMatchArray(['shape' => 'frame', 'color' => '#1f7347', 'tall' => 0.7])
        ->and($saved['layout']['elements'][1])->toMatchArray(['font' => 'script', 'bold' => false])->and($saved)->not->toHaveKey('layout_json');

    ($this->finish)('Costura', ['template_id' => $diploma], 'ana');
    ($this->as)('admin');
    // Quien guarda sin mandarla no la toca; en blanco, vuelve a la de siempre
    $this->school->call('PUT', "/certificate-templates/$diploma", [...$this->look, 'title' => 'Otro'])->assertOk();
    expect(collect($this->school->call('GET', '/certificate-templates')->json('data'))->firstWhere('id', $diploma)['layout'])->not->toBeNull();
    $this->school->call('PUT', "/certificate-templates/$diploma", [...$this->look, 'layout' => null])->assertOk();
    $this->school->call('DELETE', '/session');
    $code = ($this->code)('ana');
    $this->school->call('GET', "/certificates/$code")->assertOk()->assertJsonCount(6, 'data.layout.elements');
    // Una foto que no es de su hoja no se entrega
    $this->school->call('GET', "/certificates/$code/pictures/{$diploma}")->assertNotFound();
});

it('la foto de una hoja la ve quien tiene el código, y no se borra de la biblioteca', function (): void {
    Storage::fake('files');
    ($this->as)('admin');
    $picture = $this->school->call('POST', '/images', ['file' => UploadedFile::fake()->image('sello.jpg', 400, 300), 'alt' => 'Un sello', 'author' => 'Rosa', 'license' => 'OWN'])->assertSuccessful()->json('data');
    $at = fn (string $field): array => ['type' => 'field', 'field' => $field, 'x' => 50, 'y' => 50, 'size' => 3, 'turn' => 0];
    $sheet = ['background' => 'white', 'image' => ['id' => $picture['id'], 'ratio' => 1.33], 'elements' => array_map($at, ['student', 'course', 'qr', 'code'])];
    $id = $this->school->call('POST', '/certificate-templates', [...$this->look, 'layout' => $sheet])->assertOk()->json('id');
    ($this->finish)('Costura', ['template_id' => $id], 'ana');
    $this->school->call('DELETE', '/session');
    $code = ($this->code)('ana');
    $url = $this->school->call('GET', "/certificates/$code")->json('data.layout.image.url');
    expect($url)->toBe("/api/v1/certificates/$code/pictures/{$picture['id']}");
    $this->school->call('GET', substr($url, strlen('/api/v1')))->assertOk();
    ($this->as)('admin');
    $this->school->call('DELETE', "/images/{$picture['id']}")->assertUnprocessable()->assertJsonPath('errors.image.0', 'Esta imagen ya está en un certificado y no se puede borrar.');
});

it('no se quita la principal ni una que se entrega, ni se repite el nombre', function (): void {
    ($this->as)('admin');
    $first = $this->school->call('GET', '/certificate-templates')->json('data.0.id');
    $diploma = $this->school->call('POST', '/certificate-templates', $this->look)->json('id');
    $this->school->call('POST', '/certificate-templates', [...$this->look, 'name' => 'DIPLOMA'])->assertUnprocessable()->assertJsonPath('errors.name.0', 'Ya hay una plantilla con ese nombre.');
    $this->school->call('POST', '/certificate-templates', [...$this->look, 'name' => 'Otra', 'color' => 'red', 'body' => ' '])->assertUnprocessable()->assertJsonValidationErrors(['color', 'body']);
    $this->school->call('DELETE', "/certificate-templates/$first")->assertStatus(409);
    $course = ($this->finish)('Costura', ['template_id' => $diploma], 'ana');
    ($this->as)('admin');
    $this->school->call('DELETE', "/certificate-templates/$diploma")->assertStatus(409)->assertJsonPath('code', 'IN_USE');
    $this->school->call('PUT', "/courses/$course/certificates", ['is_enabled' => false, 'needs_pass' => false])->assertOk();
    $this->school->call('DELETE', "/certificate-templates/$diploma")->assertOk()->assertJsonCount(1, 'data');
});

it('la dirección ve todos los emitidos, los busca y los anula; el docente y el alumno no', function (): void {
    ($this->finish)('Costura', [], 'ana', 'beto');
    ($this->finish)('Cocina', [], 'ana');
    foreach (['docente', 'ana'] as $who) {
        ($this->as)($who);
        $this->school->call('GET', '/issued-certificates')->assertForbidden();
        $this->school->call('GET', '/certificate-templates')->assertForbidden();
        $this->school->call('POST', '/certificate-templates', $this->look)->assertForbidden();
    }
    ($this->as)('admin');
    $this->school->call('GET', '/issued-certificates')->assertOk()->assertJsonPath('meta.total', 3)->assertJsonCount(3, 'data');
    $id = $this->school->call('GET', '/issued-certificates?q='.mb_strtolower(($this->code)('beto')))->assertJsonPath('meta.total', 1)->json('data.0.id');
    $this->school->call('GET', '/issued-certificates?q=costura%20prueba')->assertJsonPath('meta.total', 2);
    $this->school->call('POST', "/issued-certificates/$id/revoke", ['reason' => 'Nombre mal escrito'])->assertOk();
    $this->school->call('GET', '/issued-certificates?q='.($this->code)('beto'))->assertJsonPath('data.0.state', 'REVOKED')->assertJsonPath('data.0.reason', 'Nombre mal escrito');
});

it('no acepta la plantilla de otra institución', function (): void {
    $other = new School($this);
    School::db()->table('certificate_templates')->insert(['id' => $foreign = '01900000-0000-7000-8000-0000000000aa', 'tenant_id' => $other->tenant, 'name' => 'Ajena', 'title' => 'x', 'body' => 'x', 'color' => '#000000']);
    $course = ($this->finish)('Costura', [], 'ana');
    ($this->as)('admin');
    $this->school->call('PUT', "/courses/$course/certificates", ['is_enabled' => true, 'needs_pass' => false, 'template_id' => $foreign])->assertUnprocessable()->assertJsonValidationErrors('template_id');
    $this->school->call('PUT', "/certificate-templates/$foreign", $this->look)->assertNotFound();
});
