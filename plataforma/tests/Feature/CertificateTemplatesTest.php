<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Mail;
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
