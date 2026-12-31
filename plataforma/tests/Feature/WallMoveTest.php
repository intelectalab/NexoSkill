<?php

declare(strict_types=1);

use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $made = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
    $this->course = $made['id'];
    $this->board = function (array $more = []) use ($made): void {
        $this->item = $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $made['sections'][0]['id'], 'type' => 'WALL', 'title' => 'Tablero',
            'shared' => ['text' => '', 'review' => false, 'columns' => [['label' => 'Ideas'], ['label' => 'En marcha'], ['label' => 'Listo']], ...$more]])->assertCreated()->json('data.sections.0.items.0.id');
        $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana, $this->beto]]);
        $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    };
    $this->wall = fn (string $method = 'GET', string $path = '', array $data = []): TestResponse => $this->school->call($method, "/courses/{$this->course}/wall/{$this->item}$path", $data);
    $this->post = function (string $body): string {
        ($this->wall)('POST', '', ['key' => $id = (string) Str::uuid(), 'body' => $body, 'file_ids' => []])->assertNoContent();

        return $id;
    };
    $this->column = fn (string $label): string => array_column(($this->wall)()->json('data.columns'), 'id', 'label')[$label];
    $this->where = fn (string $post): ?string => collect(($this->wall)()->json('data.posts'))->firstWhere('id', $post)['column'] ?? null;
});

it('el docente pasa una idea a otra columna y queda ahí para todos; el alumno no puede', function (): void {
    ($this->board)();
    ($this->as)('ana');
    $post = ($this->post)('Mi idea');
    $doing = ($this->column)('En marcha');
    expect(($this->where)($post))->toBe(($this->column)('Ideas'))->and(($this->wall)()->json('data.can_move'))->toBe('NONE');
    ($this->wall)('PUT', "/$post/column", ['column_id' => $doing])->assertForbidden();
    ($this->as)('docente');
    expect(($this->wall)()->json('data.can_move'))->toBe('ALL');
    ($this->wall)('PUT', "/$post/column", ['column_id' => (string) Str::uuid()])->assertJsonValidationErrorFor('column_id');
    ($this->wall)('PUT', '/'.Str::uuid().'/column', ['column_id' => $doing])->assertNotFound();
    ($this->wall)('PUT', "/$post/column", ['column_id' => $doing])->assertNoContent();
    ($this->as)('beto');
    expect(($this->where)($post))->toBe($doing);
});

it('con permiso, el autor mueve la suya y solo la suya; lo que espera revisión sigue esperando', function (): void {
    ($this->board)(['move' => 'AUTHOR', 'review' => true]);
    ($this->as)('ana');
    $post = ($this->post)('Mi idea');
    $done = ($this->column)('Listo');
    expect(($this->wall)()->json('data.can_move'))->toBe('OWN');
    ($this->wall)('PUT', "/$post/column", ['column_id' => $done])->assertNoContent();
    expect(($this->where)($post))->toBe($done);
    ($this->as)('beto');
    ($this->wall)('PUT', "/$post/column", ['column_id' => ($this->column)('Ideas')])->assertNotFound();
    expect(($this->wall)()->json('data.posts'))->toBe([]);
    ($this->as)('docente');
    expect(($this->wall)()->json('data.posts.0'))->toMatchArray(['pending' => true, 'column' => $done, 'body' => 'Mi idea']);
    ($this->wall)('POST', "/$post/approve")->assertNoContent();
    ($this->as)('beto');
    expect(($this->where)($post))->toBe($done);
});

it('sin columnas no hay a dónde mover', function (): void {
    ($this->board)(['columns' => [], 'move' => 'AUTHOR']);
    ($this->as)('ana');
    $post = ($this->post)('Una foto');
    expect(($this->wall)()->json('data.can_move'))->toBe('NONE');
    ($this->wall)('PUT', "/$post/column", ['column_id' => (string) Str::uuid()])->assertForbidden();
});
