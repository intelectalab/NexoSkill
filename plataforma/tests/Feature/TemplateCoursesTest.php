<?php

declare(strict_types=1);

use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    $this->make = fn (string $title, array $more = []): array => $this->school->call('POST', '/courses', ['title' => $title, ...$more])->assertCreated()->json('data');
    $this->page = fn (string $course, string $section, string $title): string => collect($this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'TEXT', 'title' => $title, 'text' => 'Texto'])
        ->assertCreated()->json('data.sections'))->pluck('items')->flatten(1)->firstWhere('title', $title)['id'];
    $this->find = fn (array $query): array => $this->school->call('GET', '/courses?'.http_build_query($query))->assertOk()->json();
});

it('con más de 200 cursos el buscador los encuentra por título y por nombre corto, y dice cuántos hay', function (): void {
    $tenant = School::db()->table('users')->where('id', $this->teacher)->value('tenant_id');
    $first = ($this->make)('Aritmética')['id'];
    School::asSystem(function ($db) use ($tenant): void {
        $db->statement("insert into courses (id, tenant_id, title, short_name, created_by) select gen_random_uuid(), ?, 'Curso '||lpad(n::text, 3, '0'), 'C-'||n, ? from generate_series(1, 230) n", [$tenant, $this->teacher]);
        $db->statement("insert into course_teachers (tenant_id, course_id, user_id) select tenant_id, id, ? from courses where tenant_id = ? and title like 'Curso %'", [$this->teacher, $tenant]);
    });

    $all = ($this->find)(['q' => '', 'limit' => 30]);
    expect($all['data'])->toHaveCount(30)->and($all['total'])->toBe(231)
        ->and(($this->find)(['q' => ''])['data'])->toHaveCount(200)
        ->and(array_column(($this->find)(['q' => 'curso 230', 'limit' => 30])['data'], 'title'))->toBe(['Curso 230'])
        ->and(array_column(($this->find)(['q' => 'c-229', 'limit' => 30])['data'], 'title'))->toBe(['Curso 229'])
        ->and(($this->find)(['q' => '', 'except' => $first])['total'])->toBe(230);
    $this->school->call('GET', '/courses?limit=500')->assertJsonValidationErrorFor('limit');
});

it('un curso patrón se lista aparte y se sigue dictando; el que nace de él trae el contenido, no sus alumnos ni la marca', function (): void {
    $course = ($this->make)('Costura');
    ($this->make)('Bordado');
    ($this->page)($course['id'], $course['sections'][0]['id'], 'Telas');
    $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$this->ana]])->assertOk();
    $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
    expect($course['is_template'])->toBeFalse()->and(($this->find)(['templates' => 1]))->toMatchArray(['data' => [], 'total' => 0]);

    // Marcarlo no deja cambios por mostrar: sus alumnos no notan nada
    $this->school->call('PUT', "/courses/{$course['id']}", ['is_template' => true])->assertOk()->assertJsonPath('data.is_template', true)->assertJsonPath('data.has_changes', false);
    $found = ($this->find)(['templates' => 1]);
    expect(array_column($found['data'], 'title'))->toBe(['Costura'])->and($found['data'][0])->toMatchArray(['is_template' => true, 'students' => 1, 'published' => true]);

    $copy = $this->school->call('POST', "/courses/{$course['id']}/copy", ['title' => 'Costura 2'])->assertCreated()->assertJsonPath('data.is_template', false)->assertJsonPath('data.sections.0.items.0.title', 'Telas')->json('data.id');
    $this->school->call('GET', "/courses/$copy/participants")->assertOk()->assertJsonMissing(['id' => $this->ana]);

    $this->school->call('DELETE', '/session');
    $this->school->signIn('ana@ejemplo.test')->assertOk();
    $this->school->call('GET', "/learn/courses/{$course['id']}")->assertOk()->assertJsonPath('data.sections.0.items.0.title', 'Telas');
    $this->school->call('GET', "/learn/courses/$copy")->assertNotFound();
});

it('trae dos módulos de otro curso de una vez, cada uno a donde se indicó', function (): void {
    $from = ($this->make)('Marzo');
    $second = $this->school->call('POST', "/courses/{$from['id']}/sections", ['title' => 'Hilos'])->json('data.sections.1.id');
    $telas = ($this->page)($from['id'], $from['sections'][0]['id'], 'Algodón');
    $seda = ($this->page)($from['id'], $second, 'Seda');
    $to = ($this->make)('Abril');
    $places = [['section_id' => $to['sections'][0]['id'], 'items' => [$telas]], ['section_id' => null, 'title' => 'Hilos', 'items' => [$seda]]];

    $sections = $this->school->call('POST', "/courses/{$to['id']}/bring", ['from' => $from['id'], 'places' => $places])->assertCreated()->json('data.sections');
    expect(array_map(fn (array $s): array => [$s['title'], array_column($s['items'], 'title')], $sections))->toBe([['Módulo 1', ['Algodón']], ['Hilos', ['Seda']]]);

    $send = fn (array $places) => $this->school->call('POST', "/courses/{$to['id']}/bring", ['from' => $from['id'], 'places' => $places]);
    // Un módulo de otro curso, uno nuevo sin nombre y lo mismo dos veces no pasan, y nada queda a medias
    $send([['section_id' => $second, 'items' => [$telas]]])->assertJsonValidationErrorFor('places.0.section_id');
    $send([['section_id' => null, 'items' => [$telas]]])->assertJsonValidationErrorFor('places.0.title');
    $send([$places[0], [...$places[1], 'items' => [$telas]]])->assertUnprocessable();
    $send([])->assertUnprocessable();
    $send([['section_id' => null, 'title' => 'Otro', 'items' => [$to['id']]]])->assertJsonValidationErrorFor('items');
    $this->school->call('GET', "/courses/{$to['id']}")->assertJsonCount(2, 'data.sections');
});
