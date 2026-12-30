<?php

declare(strict_types=1);

use App\Modules\Assessment\Domain\Rubric;
use App\Modules\Notices\Application\RemindDeadlines;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Support\School;

beforeEach(function (): void {
    Storage::fake('files');
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->person('TEACHER', 'ajeno@ejemplo.test');
    foreach (['ana', 'beto', 'carla'] as $name) {
        $this->{$name} = $this->school->person(email: "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $this->task = ['text' => 'Escribe un ensayo', 'due_at' => null, 'late' => 'NO', 'penalty' => null, 'allow_text' => true, 'allow_file' => true, 'types' => ['PDF', 'IMAGE'], 'max_files' => 2, 'max_mb' => 5, 'criteria' => []];
    /** Un curso publicado con esa tarea. Deja [curso, tarea] */
    $this->publish = function (array $graded = [], array $more = []): array {
        $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
        $item = $this->school->call('POST', "/courses/{$course['id']}/items", ['type' => 'TASK', 'section_id' => $course['sections'][0]['id'], 'title' => 'Ensayo', 'graded' => [...$this->task, ...$graded], ...$more])->assertCreated()->json('data.sections.0.items.0.id');
        $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$this->ana, $this->beto, $this->carla]]);
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

        return [$course['id'], $item];
    };
    $this->path = fn (array $at): string => "/learn/courses/{$at[0]}/tasks/{$at[1]}";
    $this->hand = fn (array $at, string $text = 'Mi trabajo', array $files = [], bool $submit = true) => $this->school->call('PUT', ($this->path)($at), ['text' => $text, 'file_ids' => $files, 'submit' => $submit]);
    $this->work = fn (string $student) => School::db()->table('task_submissions')->where('student_id', $student)->sole();
    $this->pdf = fn (string $name) => UploadedFile::fake()->createWithContent($name, "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");
    $this->rubric = [['name' => 'Tesis', 'levels' => [['label' => 'Clara', 'points' => 4], ['label' => 'Confusa', 'points' => 1]]], 'Usa fuentes'];
});

it('da más plazo a una persona: solo ella entrega, y nadie más ve por qué', function (): void {
    $at = ($this->publish)(['due_at' => now()->addHour()->toIso8601String()]);
    $until = now()->addDays(3)->startOfHour();
    $extend = fn (array $body) => $this->school->call('PUT', "/courses/{$at[0]}/tasks/{$at[1]}/extensions", ['student_ids' => [$this->ana], 'due_at' => $until->toIso8601String(), 'reason' => 'Estuvo en el hospital', ...$body]);
    $extend(['due_at' => now()->addMinutes(5)->toIso8601String()])->assertJsonValidationErrorFor('due_at');
    $extend(['student_ids' => [$this->teacher]])->assertJsonValidationErrorFor('student_ids');
    $board = $extend([])->assertOk()->json('data');
    expect(array_values(array_filter(array_column($board['students'], 'extension'))))->toHaveCount(1)->and($board['students'])->toHaveCount(3);
    expect(json_encode(School::db()->table('audit_events')->where('action', 'task.extended')->sole()))->not->toContain('hospital');

    $this->travel(2)->hours();
    ($this->as)('beto');
    $seen = $this->school->call('GET', ($this->path)($at))->assertJsonPath('data.can_submit', false)->assertJsonPath('data.extended', false)->getContent();
    expect($seen)->not->toContain('hospital');
    ($this->hand)($at)->assertConflict();
    $this->school->call('GET', "/courses/{$at[0]}/tasks/{$at[1]}")->assertForbidden();
    ($this->as)('ana');
    expect($this->school->call('GET', ($this->path)($at))->assertJsonPath('data.can_submit', true)->assertJsonPath('data.extended', true)->assertJsonPath('data.is_late', false)->getContent())->not->toContain('hospital');
    $day = collect($this->school->call('GET', '/calendar?from='.now()->utc()->format('Y-m-d\TH:i:s\Z').'&to='.now()->addDays(10)->utc()->format('Y-m-d\TH:i:s\Z'))->json('data'))->firstWhere('kind', 'DUE');
    expect($day)->not->toBeNull()->and($until->equalTo($day['at']))->toBeTrue();
    ($this->hand)($at)->assertOk()->assertJsonPath('data.work.late_days', 0);

    ($this->as)('ajeno');
    $this->school->call('GET', "/courses/{$at[0]}/tasks/{$at[1]}")->assertForbidden();
});

it('quitar la prórroga devuelve el plazo de todos, y el aviso sale el día antes de cada quien', function (): void {
    $this->travelTo('2026-12-21 17:00:00');       // mediodía en Lima
    ($this->as)('docente');
    $at = ($this->publish)(['due_at' => now()->addDay()->toIso8601String()]);
    $path = "/courses/{$at[0]}/tasks/{$at[1]}/extensions";
    $this->school->call('PUT', $path, ['student_ids' => [$this->ana, $this->beto], 'due_at' => now()->addDays(4)->toIso8601String()])->assertOk();
    $this->school->call('PUT', $path, ['student_ids' => [$this->beto], 'due_at' => null])->assertOk();
    $told = function (): array {
        app()->call([new RemindDeadlines, 'handle']);

        return School::db()->table('notifications')->whereIn('user_id', [$this->ana, $this->beto, $this->carla])->where('dedupe_key', 'like', '%due:%')->distinct()->pluck('user_id')->sort()->values()->all();
    };
    $first = collect([$this->beto, $this->carla])->sort()->values()->all();
    expect($told())->toBe($first)->and($told())->toBe($first);
    $this->travel(3)->days();
    expect($told())->toBe(collect([$this->ana, $this->beto, $this->carla])->sort()->values()->all());
});

it('en grupo entrega uno y vale para todos', function (): void {
    $at = ($this->publish)(['by_team' => true, 'late' => 'PENALTY', 'penalty' => 10, 'due_at' => now()->addHour()->toIso8601String()]);
    $teams = fn (array $list) => $this->school->call('PUT', "/courses/{$at[0]}/tasks/{$at[1]}/teams", ['teams' => $list]);
    $teams([['name' => 'A', 'members' => [$this->ana, $this->beto]], ['name' => 'B', 'members' => [$this->beto]]])->assertJsonValidationErrorFor('teams');
    $teams([['name' => 'Los cóndores', 'members' => [$this->ana, $this->beto]], ['name' => '', 'members' => []]])->assertOk()->assertJsonCount(1, 'data.teams');

    ($this->as)('ana');
    $file = $this->school->call('POST', ($this->path)($at).'/files', ['file' => ($this->pdf)('informe.pdf')])->json('data.id');
    ($this->hand)($at, 'Entre dos', [$file])->assertOk()->assertJsonPath('data.team.name', 'Los cóndores')->assertJsonCount(1, 'data.team.members');
    ($this->as)('beto');
    $this->school->call('GET', ($this->path)($at))->assertJsonPath('data.work.status', 'SUBMITTED')->assertJsonPath('data.work.text', 'Entre dos')->assertJsonPath('data.work.files.0.name', 'informe.pdf');
    expect($this->school->call('GET', "/learn/courses/{$at[0]}")->json('data.progress'))->toBe(100);
    // Cambia el texto y conserva el archivo que subió Ana
    ($this->hand)($at, 'Corregido por los dos', [$file])->assertOk();
    ($this->as)('carla');
    $this->school->call('GET', ($this->path)($at))->assertJsonPath('data.team', null)->assertJsonPath('data.work', null);
    ($this->hand)($at, 'Robado', [$file])->assertJsonValidationErrorFor('file_ids');

    ($this->as)('docente');
    $list = $this->school->call('GET', '/to-grade')->assertJsonCount(1, 'data')->assertJsonPath('data.0.team', 'Los cóndores')->json('data');
    $this->school->call('GET', "/task-works/{$list[0]['id']}")->assertJsonPath('data.text', 'Corregido por los dos')->assertJsonCount(1, 'data.team.members');
    $this->school->call('POST', "/task-works/{$list[0]['id']}/grade", ['grade' => '16', 'feedback' => 'Bien'])->assertOk();
    expect([($this->work)($this->ana)->grade_percent, ($this->work)($this->beto)->grade_percent])->toBe(['80.00', '80.00']);
    // La nota de una sola persona se cambia en el libro
    $this->school->call('PUT', "/courses/{$at[0]}/grades/{$this->beto}/{$at[1]}", ['grade' => '12', 'reason' => 'No participó'])->assertOk();
    ($this->as)('beto');
    $this->school->call('GET', ($this->path)($at))->assertJsonPath('data.work.grade', '12 de 20');
    ($this->as)('ana');
    $this->school->call('GET', ($this->path)($at))->assertJsonPath('data.work.grade', '16 de 20');
});

it('la prórroga de una persona vale para su grupo, y devolver el trabajo se lo devuelve a todos', function (): void {
    $at = ($this->publish)(['by_team' => true, 'due_at' => now()->addHour()->toIso8601String()]);
    $this->school->call('PUT', "/courses/{$at[0]}/tasks/{$at[1]}/teams", ['teams' => [['name' => 'A', 'members' => [$this->ana, $this->beto]]]])->assertOk();
    $this->school->call('PUT', "/courses/{$at[0]}/tasks/{$at[1]}/extensions", ['student_ids' => [$this->ana], 'due_at' => now()->addDay()->toIso8601String()])->assertOk();
    $this->travel(2)->hours();
    ($this->as)('carla');
    ($this->hand)($at)->assertConflict();
    ($this->as)('beto');
    ($this->hand)($at)->assertOk();
    ($this->as)('docente');
    $this->school->call('POST', '/task-works/'.($this->work)($this->beto)->id.'/return', ['feedback' => 'Falta el cierre'])->assertOk();
    expect(($this->work)($this->ana)->status)->toBe('RETURNED');
    $this->travel(3)->days();
    ($this->as)('ana');
    ($this->hand)($at, 'Con cierre')->assertOk();
    expect(($this->work)($this->beto)->status)->toBe('SUBMITTED')->and(($this->work)($this->beto)->comment)->toBe('Con cierre');
});

it('cambiar la rúbrica después no cambia lo ya calificado', function (): void {
    School::changesWait();
    $at = ($this->publish)(['criteria' => $this->rubric]);
    foreach (['ana', 'beto'] as $who) {
        ($this->as)($who);
        ($this->hand)($at)->assertJsonPath('data.criteria.0.levels.0.label', 'Clara');
    }
    ($this->as)('docente');
    $grade = fn (string $who, array $body) => $this->school->call('POST', '/task-works/'.($this->work)($this->{$who})->id.'/grade', ['grade' => '15', ...$body]);
    $grade('ana', ['met' => [1], 'levels' => [0 => 1], 'feedback' => 'Aclara tu tesis'])->assertOk()->assertJsonPath('data.marks.0.chosen', 1)->assertJsonPath('data.marks.1.met', true);

    $draft = $this->school->call('GET', "/courses/{$at[0]}")->json('data');
    expect($draft)->not->toBeNull();
    $item = $draft['sections'][0]['items'][0];
    $body = ['type' => 'TASK', 'section_id' => $draft['sections'][0]['id'], 'title' => 'Ensayo', 'rule' => $item['rule'], 'graded' => [...$item['graded'], 'criteria' => [['name' => 'Ortografía', 'levels' => [['label' => 'Sin faltas', 'points' => 10], ['label' => 'Con faltas', 'points' => 0]]]]]];
    $this->school->call('PUT', "/items/{$at[1]}", $body)->assertOk();
    // Sin publicar, se sigue calificando con lo que vieron los alumnos
    $this->school->call('GET', '/task-works/'.($this->work)($this->beto)->id)->assertJsonPath('data.criteria.0.name', 'Tesis');
    $this->school->call('POST', "/courses/{$at[0]}/publish")->assertOk();
    $this->school->call('GET', '/task-works/'.($this->work)($this->beto)->id)->assertJsonPath('data.criteria.0.name', 'Ortografía');
    $this->school->call('GET', '/task-comments')->assertJsonPath('data', ['Aclara tu tesis']);
    ($this->as)('ana');
    $this->school->call('GET', ($this->path)($at))->assertJsonPath('data.work.marks.0.name', 'Tesis')->assertJsonPath('data.work.marks.0.chosen', 1)->assertJsonPath('data.work.grade', '15 de 20');
});

it('los criterios de antes, solo texto, se siguen leyendo', function (): void {
    expect(Rubric::read('[1]', ['Tesis', 'Fuentes']))->toBe([['name' => 'Tesis', 'met' => false, 'levels' => [], 'chosen' => null], ['name' => 'Fuentes', 'met' => true, 'levels' => [], 'chosen' => null]]);
    expect(Rubric::read(null, ['Tesis']))->toHaveCount(1);
});

it('las guías llegan con la tarea, no antes, y solo si se subieron para eso', function (): void {
    $guide = $this->school->call('POST', '/files', ['file' => ($this->pdf)('guia.pdf'), 'kind' => 'document', 'for_task' => '1'])->assertCreated()->json('data.id');
    $material = $this->school->call('POST', '/files', ['file' => ($this->pdf)('otro.pdf'), 'kind' => 'document'])->json('data.id');
    $course = $this->school->call('POST', '/courses', ['title' => 'Otro'])->json('data');
    $this->school->call('POST', "/courses/{$course['id']}/items", ['type' => 'TASK', 'section_id' => $course['sections'][0]['id'], 'title' => 'X', 'graded' => [...$this->task, 'files' => [['id' => $material]]]])->assertJsonValidationErrorFor('graded.files');

    $rule = ['visible' => true, 'required' => true, 'completion' => 'SUBMIT', 'comments' => false, 'opens_at' => now()->addDay()->toIso8601String(), 'closes_at' => null, 'after' => null];
    $at = ($this->publish)(['files' => [['id' => $guide]]], ['rule' => $rule]);
    expect(School::db()->table('course_version_files')->where('file_id', $guide)->exists())->toBeTrue();
    ($this->as)('ana');
    $this->school->call('GET', ($this->path)($at))->assertStatus(423);
    expect($this->school->call('GET', "/learn/courses/{$at[0]}")->getContent())->not->toContain($guide);
    $this->travel(25)->hours();
    $file = $this->school->call('GET', ($this->path)($at))->assertOk()->assertJsonPath('data.files.0.name', 'guia.pdf')->json('data.files.0');
    expect($file['view'])->toContain('view=1');

    // Copiar la tarea copia sus guías, no sus grupos ni sus prórrogas
    ($this->as)('docente');
    $this->school->call('POST', "/items/{$at[1]}/copy")->assertSuccessful();
    expect(School::db()->table('task_files')->where('file_id', $guide)->count())->toBe(2);
});

it('rechaza una rúbrica mal armada', function (mixed $criteria): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
    $this->school->call('POST', "/courses/{$course['id']}/items", ['type' => 'TASK', 'section_id' => $course['sections'][0]['id'], 'title' => 'X', 'graded' => [...$this->task, 'criteria' => $criteria]])->assertJsonValidationErrorFor('graded.criteria');
})->with([
    'un solo nivel' => [[['name' => 'A', 'levels' => [['label' => 'Bien', 'points' => 1]]]]],
    'nivel sin nombre' => [[['name' => 'A', 'levels' => [['label' => ' ', 'points' => 1], ['label' => 'B', 'points' => 0]]]]],
    'sin puntos' => [[['name' => 'A', 'levels' => [['label' => 'C', 'points' => 0], ['label' => 'B', 'points' => 0]]]]],
    'puntos negativos' => [[['name' => 'A', 'levels' => [['label' => 'C', 'points' => -1], ['label' => 'B', 'points' => 3]]]]],
    'demasiados' => [array_fill(0, 11, 'Criterio')],
]);
