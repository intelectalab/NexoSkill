<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ajena' => 'TEACHER', 'admin' => 'COORDINATOR', 'luis' => 'STUDENT', 'beto' => 'STUDENT', 'rosa' => 'PARENT', 'otra' => 'PARENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $this->$name)->update(['first_name' => ucfirst($name)]));
    }
    School::asSystem(function ($db): void {
        foreach ([['rosa', 'luis'], ['otra', 'beto']] as [$family, $student]) {
            $db->table('guardian_links')->insert(['tenant_id' => $this->school->tenant, 'guardian_user_id' => $this->$family, 'student_user_id' => $this->$student, 'relationship' => 'TUTOR', 'verified_at' => now()]);
        }
    });
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Álgebra'])->json('data');
    $this->course = $course['id'];
    $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $course['sections'][0]['id'], 'title' => 'Uno', 'type' => 'TEXT', 'text' => 'x'])->assertCreated();
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->luis]]);
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $this->block = fn (array $more = []): array => ['course_id' => $this->course, 'title' => null, 'campus_id' => null, 'room' => null, 'weekday' => 1, 'starts' => '08:00', 'ends' => '09:30', ...$more];
    $this->put = fn (array $more = []) => $this->school->call('POST', '/schedule', ($this->block)($more));
});

it('el docente arma su semana, y la ven sus alumnos y sus familias', function (): void {
    School::changesWait();
    ($this->put)()->assertCreated()->assertJsonPath('data.0.name', 'Álgebra')->assertJsonPath('data.0.starts', '08:00')->assertJsonPath('data.0.ends', '09:30');
    ($this->put)(['course_id' => null, 'title' => 'Reunión de tutores', 'weekday' => 2])->assertCreated()->assertJsonCount(2, 'data');
    // El nombre que se cambia en el borrador no se adelanta
    $this->school->call('PUT', "/courses/{$this->course}", ['title' => 'Álgebra II'])->assertOk();

    foreach (['luis' => '/schedule', 'rosa' => "/family/{$this->luis}/schedule"] as $who => $path) {
        ($this->as)($who);
        // La reunión no es de sus cursos
        $this->school->call('GET', $path)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Álgebra')->assertJsonPath('data.0.teacher', 'Docente Prueba');
        $this->school->call('POST', '/schedule', ($this->block)(['weekday' => 5]))->assertForbidden();
        $this->school->call('GET', '/campuses')->assertForbidden();
    }
    ($this->as)('beto');
    $this->school->call('GET', '/schedule')->assertJsonPath('data', []);
    ($this->as)('otra');
    $this->school->call('GET', "/family/{$this->luis}/schedule")->assertNotFound();
    $this->school->call('GET', '/schedule')->assertForbidden();
});

it('no deja que alguien esté en dos sitios a la vez, ni dos clases en la misma aula', function (): void {
    $id = ($this->put)(['room' => 'Aula 3'])->assertCreated()->json('data.0.id');
    ($this->put)(['starts' => '09:00', 'ends' => '10:00'])->assertUnprocessable()->assertJsonPath('errors.starts.0', 'Se cruza con «Álgebra», el lunes de 08:00 a 09:30.');
    // Uno termina cuando empieza el otro: no se cruzan. Y otro día tampoco
    ($this->put)(['starts' => '09:30', 'ends' => '10:00'])->assertCreated();
    ($this->put)(['weekday' => 3])->assertCreated();
    // Cambiar un bloque no lo cruza consigo mismo
    $this->school->call('PUT', "/schedule/$id", ($this->block)(['room' => 'Aula 3', 'starts' => '08:15']))->assertOk()->assertJsonPath('data.0.starts', '08:15');
    $this->school->call('PUT', "/schedule/$id", ($this->block)(['ends' => '09:45']))->assertUnprocessable();

    ($this->as)('ajena');
    $meeting = ['course_id' => null, 'title' => 'Tutoría'];
    ($this->put)([...$meeting, 'room' => 'aula 3'])->assertUnprocessable()->assertJsonPath('errors.room.0', 'Esa aula está ocupada de 08:15 a 09:30: Docente Prueba, «Álgebra».');
    ($this->put)([...$meeting, 'room' => 'Aula 4'])->assertCreated();
    // Sin aula no hay qué comparar, y lo ajeno no se toca
    ($this->put)()->assertUnprocessable()->assertJsonValidationErrors('course_id');
    $this->school->call('PUT', "/schedule/$id", ($this->block)())->assertNotFound();
    $this->school->call('DELETE', "/schedule/$id")->assertNotFound();
    $this->school->call('GET', "/schedule?teacher={$this->docente}")->assertForbidden();
    $this->school->call('GET', '/schedule/teachers')->assertForbidden();
});

it('revisa las horas', function (array $wrong, string $field): void {
    ($this->put)($wrong)->assertUnprocessable()->assertJsonValidationErrors($field);
})->with([
    'al revés' => [['starts' => '10:00', 'ends' => '09:00'], 'ends'],
    'iguales' => [['starts' => '10:00', 'ends' => '10:00'], 'ends'],
    'imposible' => [['starts' => '25:00'], 'starts'],
    'día' => [['weekday' => 8], 'weekday'],
    'sin nada' => [['course_id' => null], 'title'],
    'de nadie' => [['campus_id' => '00000000-0000-4000-8000-000000000000'], 'campus_id'],
]);

it('el administrador arma el de cualquiera, y si el docente deja el curso se van sus bloques', function (): void {
    ($this->as)('admin');
    $this->school->call('GET', "/schedule/courses?teacher={$this->docente}")->assertJsonPath('data', [['id' => $this->course, 'title' => 'Álgebra']]);
    ($this->put)(['teacher_id' => $this->docente])->assertCreated();
    ($this->put)(['teacher_id' => $this->docente, 'course_id' => null, 'title' => 'Guardia', 'weekday' => 4])->assertCreated();
    ($this->put)(['teacher_id' => $this->ajena])->assertUnprocessable()->assertJsonValidationErrors('course_id');
    ($this->put)(['teacher_id' => $this->luis, 'course_id' => null, 'title' => 'x'])->assertNotFound();
    $people = collect($this->school->call('GET', '/schedule/teachers')->assertOk()->json('data'))->pluck('minutes', 'id');
    expect($people->all())->toEqual([$this->docente => 180, $this->ajena => 0]);

    $this->school->call('PUT', "/courses/{$this->course}/teachers", ['teacher_ids' => [$this->ajena]])->assertNoContent();
    $this->school->call('GET', "/schedule?teacher={$this->docente}")->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Guardia');
});

it('las sedes las cambia solo el administrador; una cerrada no se elige y una quitada deja el horario en pie', function (): void {
    $this->school->call('POST', '/campuses', ['name' => 'Norte', 'open' => true])->assertForbidden();
    ($this->as)('admin');
    $campus = $this->school->call('POST', '/campuses', ['name' => 'Sede norte', 'address' => 'Jr. Las Flores 45', 'capacity' => 60, 'manager_id' => $this->docente, 'open' => true])->assertCreated()->assertJsonPath('data.0.manager.name', 'Docente Prueba')->json('data.0');
    $this->school->call('POST', '/campuses', ['name' => 'SEDE  norte', 'open' => true])->assertUnprocessable()->assertJsonValidationErrors('name');
    $this->school->call('POST', '/campuses', ['name' => 'Sur', 'manager_id' => $this->luis, 'open' => true])->assertUnprocessable()->assertJsonValidationErrors('manager_id');

    ($this->put)(['teacher_id' => $this->docente, 'campus_id' => $campus['id']])->assertCreated()->assertJsonPath('data.0.campus', 'Sede norte');
    $this->school->call('PUT', "/campuses/{$campus['id']}", ['name' => 'Sede norte', 'open' => false])->assertOk()->assertJsonPath('data.0.open', false)->assertJsonPath('data.0.blocks', 1);

    ($this->as)('docente');
    $this->school->call('GET', '/campuses')->assertOk()->assertJsonCount(1, 'data');
    ($this->put)(['campus_id' => $campus['id'], 'weekday' => 2])->assertUnprocessable()->assertJsonValidationErrors('campus_id');
    $id = $this->school->call('GET', '/schedule')->json('data.0.id');
    $this->school->call('PUT', "/schedule/$id", ($this->block)(['campus_id' => $campus['id'], 'starts' => '07:30']))->assertOk();

    ($this->as)('admin');
    $this->school->call('DELETE', "/campuses/{$campus['id']}")->assertOk()->assertJsonPath('data', []);
    $this->school->call('GET', "/schedule?teacher={$this->docente}")->assertJsonPath('data.0.campus', null);
});

it('otra institución no ve ni toca las sedes ni los horarios', function (): void {
    $id = ($this->put)()->json('data.0.id');
    $this->school->call('DELETE', '/session');
    $other = new School($this);
    $other->person('COORDINATOR', 'jefa@otra.test');
    $other->person('TEACHER', 'docente@otra.test');
    $other->signIn('docente@otra.test')->assertOk();
    $other->call('GET', '/schedule')->assertJsonPath('data', []);
    $other->call('DELETE', "/schedule/$id")->assertNotFound();
});
