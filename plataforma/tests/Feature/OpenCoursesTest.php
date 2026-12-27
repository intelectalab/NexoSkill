<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT', 'caro' => 'STUDENT', 'admin' => 'COORDINATOR', 'mama' => 'PARENT', 'otra' => 'PARENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => json_encode(['off' => []])]);
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Costura'])->json('data');
    $this->course = $course['id'];
    $this->section = $course['sections'][0]['id'];
    $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->section, 'type' => 'TEXT', 'title' => 'Telas', 'text' => 'Algodón'])->assertCreated();
    $this->set = fn (array $data) => $this->school->call('PUT', "/courses/{$this->course}", $data)->assertOk();
    $this->open = fn (): array => $this->school->call('GET', '/learn/courses')->assertOk()->json('open');
    $this->enter = fn (array $data = []) => $this->school->call('POST', "/learn/courses/{$this->course}/enter", $data);
});

it('a un curso gratuito cualquiera entra por su cuenta', function (): void {
    ($this->set)(['self_enroll' => true]);
    ($this->as)('ana');
    // Sin publicar todavía no existe para nadie
    expect(($this->open)())->toBe([]);
    ($this->enter)()->assertNotFound();

    ($this->as)('docente');
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    ($this->as)('ana');
    expect(($this->open)())->toHaveCount(1)->and(($this->open)()[0])->toMatchArray(['id' => $this->course, 'title' => 'Costura', 'with_key' => false, 'closed' => null, 'full' => false]);
    ($this->enter)()->assertCreated()->assertJsonPath('data.id', $this->course);
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertOk();
    expect(($this->open)())->toBe([]);

    // Se apaga: nadie más entra, y quien está se queda
    ($this->as)('docente');
    ($this->set)(['self_enroll' => false]);
    ($this->as)('beto');
    expect(($this->open)())->toBe([]);
    ($this->enter)()->assertNotFound();
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertOk();
});

it('pide su clave si la tiene, y respeta cupos y fechas', function (): void {
    ($this->set)(['self_enroll' => true, 'enroll_key' => 'hilo', 'seats' => 1]);
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    ($this->as)('ana');
    expect(($this->open)()[0]['with_key'])->toBeTrue();
    ($this->enter)()->assertUnprocessable()->assertJsonValidationErrors('key');
    ($this->enter)(['key' => 'aguja'])->assertUnprocessable()->assertJsonValidationErrors('key');
    ($this->enter)(['key' => 'HILO'])->assertCreated();

    ($this->as)('beto');
    expect(($this->open)()[0]['full'])->toBeTrue();
    ($this->enter)(['key' => 'hilo'])->assertUnprocessable()->assertJsonValidationErrors('course');
    // Con clave, se espera dando la clave
    $this->school->call('POST', "/learn/courses/{$this->course}/wait")->assertNotFound();

    ($this->as)('docente');
    ($this->set)(['enroll_key' => null]);
    ($this->as)('beto');
    $this->school->call('POST', "/learn/courses/{$this->course}/wait")->assertCreated()->assertJsonPath('data.0.alone', true);
    ($this->as)('docente');
    ($this->set)(['seats' => 2]);
    ($this->as)('beto');
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertOk();

    ($this->as)('docente');
    ($this->set)(['seats' => null, 'enroll_until' => now()->subDays(2)->toDateString()]);
    ($this->as)('caro');
    ($this->enter)()->assertUnprocessable()->assertJsonValidationErrors('course');
});

it('mientras está a la venta no se entra gratis, tampoco desde la lista de espera', function (): void {
    ($this->set)(['self_enroll' => true, 'seats' => 1]);
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana]])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    ($this->as)('beto');
    $catalog = $this->school->call('GET', '/catalog')->assertOk()->json('data');
    expect($catalog)->toHaveCount(1)->and($catalog[0])->toMatchArray(['id' => $this->course, 'price' => '0.00', 'with_key' => false, 'full' => true]);
    // Gratuito no es comprable
    $this->school->call('POST', "/catalog/courses/{$this->course}")->assertNotFound();
    $this->school->call('POST', "/learn/courses/{$this->course}/wait")->assertCreated();

    ($this->as)('admin');
    $this->school->call('PUT', "/sales/offers/{$this->course}", ['price' => '80', 'listed' => true])->assertOk();
    ($this->as)('docente');
    ($this->set)(['seats' => 5]);
    expect(School::db()->table('enrollments')->where('student_id', $this->beto)->exists())->toBeFalse();
    ($this->as)('caro');
    expect(($this->open)())->toBe([])->and($this->school->call('GET', '/catalog')->json('data.0'))->toMatchArray(['price' => '80.00', 'with_key' => null]);
    ($this->enter)()->assertNotFound();
});

it('la familia ve el calendario de su hijo, y nada de los demás', function (): void {
    ($this->set)(['starts_on' => now()->toDateString()]);
    $due = now()->addDays(3)->startOfHour();
    $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->section, 'type' => 'TASK', 'title' => 'Traer hilo', 'graded' => ['text' => 'Rojo', 'due_at' => $due->toIso8601String(), 'late' => 'YES', 'allow_text' => true, 'allow_file' => false, 'max_files' => 1, 'max_mb' => 5]])->assertCreated();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $event = fn (string $title, string $audience, ?string $course = null) => ['tenant_id' => $this->school->tenant, 'title' => $title, 'audience' => $audience, 'course_id' => $course, 'starts_at' => now()->addDay()];
    School::db()->table('enrollments')->insert(['tenant_id' => $this->school->tenant, 'course_id' => $this->course, 'student_id' => $this->ana, 'enrolled_at' => now()]);
    School::db()->table('calendar_events')->insert([
        [...$event('Reunión de padres', 'ALL'), 'created_by' => $this->admin], [...$event('Consejo docente', 'STAFF'), 'created_by' => $this->admin],
        [...$event('Taller de telas', 'COURSE', $this->course), 'created_by' => $this->docente], [...$event('Mi cumpleaños', 'PERSONAL'), 'created_by' => $this->ana],
    ]);
    foreach (['ana' => $this->mama, 'beto' => $this->otra] as $child => $guardian) {
        School::db()->table('guardian_links')->insert(['tenant_id' => $this->school->tenant, 'student_user_id' => $this->$child, 'guardian_user_id' => $guardian, 'relationship' => 'MADRE', 'verified_at' => now()]);
    }
    $range = '?from='.now()->subDay()->toDateString().'&to='.now()->addDays(10)->toDateString();
    $see = fn (string $child) => $this->school->call('GET', "/family/$child/calendar$range");

    ($this->as)('mama');
    $entries = collect($see($this->ana)->assertOk()->json('data'))->keyBy('title');
    expect($entries->keys()->sort()->values()->all())->toBe(['Costura', 'Reunión de padres', 'Taller de telas', 'Traer hilo'])
        ->and($entries['Traer hilo'])->toMatchArray(['kind' => 'DUE', 'path' => null, 'movable' => false, 'done' => false])
        ->and($entries['Reunión de padres']['event']['editable'])->toBeFalse();
    $see($this->beto)->assertNotFound();
    $this->school->call('GET', "/family/{$this->ana}/calendar?from=2026-01-01&to=2026-12-31")->assertStatus(422);
    // El calendario propio sigue siendo de quien estudia o enseña
    $this->school->call('GET', "/calendar$range")->assertForbidden();

    ($this->as)('otra');
    expect(array_column($see($this->beto)->assertOk()->json('data'), 'title'))->toBe(['Reunión de padres']);
});
