<?php

declare(strict_types=1);

use App\Modules\Courses\Application\TurnEnrollments;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2027-03-10 17:00:00');
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ayuda' => 'TEACHER', 'admin' => 'COORDINATOR', 'ana' => 'STUDENT', 'beto' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Costura'])->json('data');
    $this->course = $course['id'];
    $this->section = $course['sections'][0]['id'];
    $this->item = $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->section, 'type' => 'TEXT', 'title' => 'Telas', 'text' => 'Algodón'])->json('data.sections.0.items.0.id');
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $this->who = fn (string $id): ?array => collect($this->school->call('GET', "/courses/{$this->course}/participants")->assertOk()->json('data.students'))->firstWhere('id', $id);
});

it('cada quien entra con sus fechas, y al pasar la última sale sin perder lo que hizo', function (): void {
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana], 'ends_on' => '2027-03-11'])->assertOk()->assertJsonPath('data.added', 1);
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->beto], 'starts_on' => '2027-03-12'])->assertOk();
    expect(($this->who)($this->ana))->toMatchArray(['status' => 'ACTIVE', 'method' => 'person', 'ends_on' => '2027-03-11'])
        ->and(($this->who)($this->beto))->toMatchArray(['status' => 'PENDING', 'starts_on' => '2027-03-12']);
    $this->school->call('PUT', "/courses/{$this->course}/participants/{$this->ana}", ['starts_on' => '2027-03-11', 'ends_on' => '2027-03-10'])->assertUnprocessable()->assertJsonValidationErrors('ends_on');

    ($this->as)('ana');
    $this->school->call('POST', "/learn/courses/{$this->course}/items/{$this->item}/done")->assertSuccessful();
    ($this->as)('beto');
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertNotFound();

    $this->travelTo('2027-03-12 17:00:00');
    dispatch_sync(new TurnEnrollments);
    ($this->as)('beto');
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertOk();
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertNotFound();
    ($this->as)('docente');
    expect(($this->who)($this->ana))->toMatchArray(['status' => 'ENDED', 'progress' => 100]);
    // Se le alarga el plazo y vuelve con lo suyo
    $this->school->call('PUT', "/courses/{$this->course}/participants/{$this->ana}", ['starts_on' => null, 'ends_on' => '2027-04-01'])->assertNoContent();
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertOk()->assertJsonPath('data.progress', 100);
    // De baja: ya no entra, y sigue en la lista con su avance
    ($this->as)('docente');
    $this->school->call('DELETE', "/courses/{$this->course}/participants/{$this->ana}")->assertNoContent();
    expect(($this->who)($this->ana))->toMatchArray(['status' => 'CANCELLED', 'progress' => 100, 'ends_on' => null]);
});

it('una fecha de fin que ya pasó no deja entrar', function (): void {
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana], 'ends_on' => '2027-03-09'])->assertOk();
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertNotFound();
});

it('el papel en el curso recorta lo que puede hacer quien lo dicta', function (): void {
    // Solo la administración elige a quienes dictan
    $this->school->call('PUT', "/courses/{$this->course}/staff/{$this->ayuda}", ['role' => 'ASSISTANT'])->assertForbidden();
    ($this->as)('admin');
    $this->school->call('PUT', "/courses/{$this->course}/staff/{$this->ayuda}", ['role' => 'JEFE'])->assertUnprocessable();
    $this->school->call('PUT', "/courses/{$this->course}/staff/{$this->ana}", ['role' => 'TUTOR'])->assertUnprocessable()->assertJsonPath('code', 'NEEDS_ROLE');
    $this->school->call('PUT', "/courses/{$this->course}/staff/{$this->ayuda}", ['role' => 'ASSISTANT'])->assertNoContent();

    $edit = fn () => $this->school->call('PUT', "/courses/{$this->course}", ['title' => 'Otro']);
    $attendance = fn () => $this->school->call('GET', "/courses/{$this->course}/report");
    ($this->as)('ayuda');
    $this->school->call('GET', "/courses/{$this->course}")->assertOk()->assertJsonPath('data.my_role', 'ASSISTANT');
    $edit()->assertForbidden();
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana]])->assertForbidden();
    $this->school->call('PUT', "/items/{$this->item}", ['title' => 'x'])->assertForbidden();
    $attendance()->assertOk();
    ($this->as)('admin');
    $this->school->call('PUT', "/courses/{$this->course}/staff/{$this->ayuda}", ['role' => 'TEACHER'])->assertNoContent();
    ($this->as)('ayuda');
    $edit()->assertOk();
    ($this->as)('admin');
    $this->school->call('DELETE', "/courses/{$this->course}/staff/{$this->ayuda}")->assertNoContent();
    ($this->as)('ayuda');
    $this->school->call('GET', "/courses/{$this->course}")->assertForbidden();
});
