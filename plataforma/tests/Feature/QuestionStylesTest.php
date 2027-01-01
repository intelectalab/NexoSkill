<?php

declare(strict_types=1);

use App\Modules\Questions\Domain\Paint;
use App\Modules\Teachers\Application\MoveContent;
use Illuminate\Support\Facades\Queue;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

const NEON_VALUES = ['background' => '#0b0d17', 'background2' => null, 'card' => null, 'options' => ['#22d3ff', '#ff6fd8', '#b8f53d', '#ffc92e'], 'option_ink' => '#0b0d17', 'accent' => '#3dffb5', 'ink' => '#f5f7ff', 'radius' => 16, 'weight' => 700];

beforeEach(function (): void {
    $this->school = new School($this);
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->save = fn (array $over = [], array $paint = [], ?string $id = null): TestResponse => $this->school->call($id === null ? 'POST' : 'PUT', '/question-styles'.($id === null ? '' : "/$id"), ['name' => 'Aniversario', 'base' => 'NEON', 'paint' => [...NEON_VALUES, ...$paint], ...$over]);
    ($this->as)('admin');
});

/** Un curso a la vista con una actividad y un cuestionario en ese estilo; deja a la docente adentro. */
function styledCourse(object $test, string $style): array
{
    ($test->as)('docente');
    $bank = $test->school->call('GET', '/bank')->json('data.id');
    $topic = $test->school->call('POST', "/banks/$bank/topics", ['unit' => 'Física', 'title' => 'Cinemática'])->json('topic_id');
    $question = $test->school->call('POST', "/banks/$bank/questions", question($topic, 'single'))->assertCreated()->json('data.id');
    $course = $test->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
    $add = fn (array $item) => $test->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => 'Parcial', 'rule' => [], ...$item])->assertCreated();
    $add(['type' => 'ACTIVITY', 'question_ids' => [$question], 'layout' => 'GRID', 'style' => $style]);
    $quiz = $add(['type' => 'QUIZ', 'graded' => ['questions' => [['id' => $question, 'points' => 2]], 'minutes' => null, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END', 'style' => $style]])->json('data.sections.0.items.1.id');
    $test->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$test->ana]]);
    $test->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

    return ['id' => $course['id'], 'quiz' => $quiz];
}

/** @return list<string> el estilo de la actividad y el del cuestionario */
function stylesIn(object $test, string $course): array
{
    $items = $test->school->call('GET', "/courses/$course")->assertOk()->json('data.sections.0.items');

    return [$items[0]['style'], $items[1]['graded']['style']];
}

it('la administración arma uno partiendo de Neón, y queda entre los que se eligen', function (): void {
    $made = ($this->save)([], ['background' => '#102A43'])->assertCreated();
    expect($made->json('data'))->toHaveCount(1)->and($made->json('data.0'))->toMatchArray(['id' => $made->json('id'), 'name' => 'Aniversario', 'base' => 'NEON'])->and($made->json('data.0.paint'))->toEqual([...NEON_VALUES, 'background' => '#102a43']);
    ['id' => $course, 'quiz' => $quiz] = styledCourse($this, $made->json('id'));
    expect(stylesIn($this, $course))->toBe([$made->json('id'), $made->json('id')]);
    // Con sus colores se dibuja lo que responde el alumno
    ($this->as)('ana');
    expect($this->school->call('GET', '/question-styles')->assertOk()->json('data.0.paint.background'))->toBe('#102a43')
        ->and($this->school->call('POST', "/learn/courses/$course/quizzes/$quiz/attempts")->assertOk()->json('data.rules.style'))->toBe($made->json('id'));
});

it('un color que no se lee no se guarda, y dice cuál es el más parecido que sí', function (array $paint, string $field, string $near): void {
    ($this->save)([], $paint)->assertJsonValidationErrors(["paint.$field" => $near]);
    expect(School::db()->table('question_styles')->where('tenant_id', $this->school->tenant)->count())->toBe(0);
    // Y ese tono sí entra
    $fixed = $field === 'background' ? ['background' => $near] : ($field === 'accent' ? ['accent' => $near] : ['options' => array_replace($paint['options'], [1 => $near])]);
    expect(Paint::unread([...NEON_VALUES, ...$paint, ...$fixed], 'NEON'))->toBe([]);
})->with([
    'fondo' => [['background' => '#6a6a80', 'accent' => '#ffffff', 'ink' => '#e8e8f0'], 'background', '#67677c'],
    'reloj' => [['accent' => '#553388'], 'accent', '#8870ac'],
    'opción B' => [['options' => ['#22d3ff', '#7a1f3d', '#b8f53d', '#ffc92e']], 'options.1', '#a6697d'],
]);

it('partiendo de contraste alto se pide 7 a 1', function (): void {
    $strong = ['background' => '#ffffff', 'card' => '#ffffff', 'options' => ['#000000', '#000000', '#000000', '#000000'], 'option_ink' => '#000000', 'accent' => '#1d5fc4', 'ink' => '#000000'];
    ($this->save)(['base' => 'CONTRAST'], $strong)->assertJsonValidationErrorFor('paint.accent');
    ($this->save)(['base' => 'VIVID'], $strong)->assertCreated();
});

it('un fondo de dos colores se revisa de punta a punta', function (): void {
    ($this->save)(['base' => 'GRADIENT'], ['background2' => '#ffffff'])->assertJsonValidationErrorFor('paint.background2');
});

it('solo entran colores, nunca otra cosa', function (string $color): void {
    ($this->save)([], ['background' => $color])->assertJsonValidationErrorFor('paint.background');
    ($this->save)([], ['options' => [$color, '#ffffff', '#ffffff', '#ffffff']])->assertJsonValidationErrorFor('paint.options.0');
})->with(['red', '#fff', 'url(https://otro.test/x)', "#0b0d17;}\nbody{display:none", '#0b0d17\n']);

it('no guarda dos con el mismo nombre, ni con otras medidas', function (): void {
    ($this->save)()->assertCreated();
    ($this->save)(['name' => 'ANIVERSARIO'])->assertJsonValidationErrorFor('name');
    ($this->save)(['name' => ''])->assertJsonValidationErrorFor('name');
    ($this->save)(['name' => 'Otro', 'base' => 'ARCOIRIS'])->assertJsonValidationErrorFor('base');
    ($this->save)(['name' => 'Otro'], ['radius' => 900])->assertJsonValidationErrorFor('paint.radius');
    ($this->save)(['name' => 'Otro'], ['options' => ['#ffffff']])->assertJsonValidationErrorFor('paint.options');
});

it('al cambiarlo cambia donde se usa; al quitarlo, todo vuelve al estilo del que partió', function (): void {
    $id = ($this->save)()->json('id');
    ['id' => $course] = styledCourse($this, $id);
    ($this->as)('admin');
    ($this->save)(['name' => 'Bodas de plata'], ['accent' => '#ffffff'], $id)->assertOk()->assertJsonPath('data.0.name', 'Bodas de plata')->assertJsonPath('data.0.paint.accent', '#ffffff');
    $this->school->call('DELETE', "/question-styles/$id")->assertOk()->assertJsonPath('data.0.base', 'NEON')->assertJsonPath('data.0.paint', null);
    $this->school->call('DELETE', "/question-styles/$id")->assertNotFound();
    ($this->save)([], [], $id)->assertNotFound();
    // El nombre queda libre
    ($this->save)(['name' => 'Bodas de plata'])->assertCreated();
    // Lo que se vuelve a guardar o se copia queda con la base; no falla
    ($this->as)('docente');
    $copy = $this->school->call('POST', "/courses/$course/copy", ['title' => 'Otro'])->assertSuccessful()->json('data.id');
    expect(stylesIn($this, $copy))->toBe(['NEON', 'NEON']);
});

it('la copia dentro de la institución conserva el propio; en otra va con el del que partió', function (): void {
    $id = ($this->save)()->json('id');
    ['id' => $course] = styledCourse($this, $id);
    $copy = $this->school->call('POST', "/courses/$course/copy", ['title' => 'Otro'])->assertSuccessful()->json('data.id');
    expect(stylesIn($this, $copy))->toBe([$id, $id]);

    School::db()->table('tenants')->where('id', $this->school->tenant)->update(['kind' => 'TEACHER', 'listed' => false]);
    $there = new School($this);
    $there->person('COORDINATOR', 'director@ejemplo.test');
    $there->person('TEACHER', 'docente@ejemplo.test');
    $this->school->call('POST', '/transfers', ['to' => $there->tenant, 'courses' => [$course], 'bank' => false, 'declares' => true])->assertOk();
    $there->signIn('director@ejemplo.test')->assertOk();
    $transfer = $there->call('GET', '/transfers/received')->json('data.0.id');
    Queue::fake([MoveContent::class]);
    $there->call('POST', "/transfers/$transfer/decision", ['accept' => true])->assertOk();
    app()->call([new MoveContent($transfer), 'handle']);
    $moved = School::db()->table('courses')->where('tenant_id', $there->tenant)->value('id');
    $items = $there->call('GET', "/courses/$moved")->assertOk()->json('data.sections.0.items');
    expect([$items[0]['style'], $items[1]['graded']['style']])->toBe(['NEON', 'NEON']);
});

it('los docentes los eligen y no los cambian; de otra institución no se ven ni se usan', function (): void {
    $id = ($this->save)()->json('id');
    ($this->as)('docente');
    $this->school->call('GET', '/question-styles')->assertOk()->assertJsonCount(1, 'data');
    ($this->save)(['name' => 'Mío'])->assertForbidden();
    ($this->save)([], [], $id)->assertForbidden();
    $this->school->call('DELETE', "/question-styles/$id")->assertForbidden();

    $other = new School($this);
    $other->person('COORDINATOR', 'otro@ejemplo.test');
    $other->signIn('otro@ejemplo.test')->assertOk();
    $other->call('GET', '/question-styles')->assertOk()->assertJsonCount(0, 'data');
    $other->call('DELETE', "/question-styles/$id")->assertNotFound();
});

it('la partida en vivo se abre con el estilo elegido y todas las pantallas lo reciben; sin elegir, vivo intenso', function (): void {
    $id = ($this->save)()->json('id');
    ['id' => $course, 'quiz' => $quiz] = styledCourse($this, 'PLAIN');
    $open = fn (array $over = []): TestResponse => $this->school->call('POST', "/courses/$course/live-games", ['quiz' => $quiz, 'count' => 5, 'seconds' => 20, ...$over]);
    $style = fn (TestResponse $game): string => $this->school->call('GET', "/live-games/{$game->json('data.id')}/host")->assertOk()->json('data.style');
    expect($style($open()->assertCreated()))->toBe('INTENSE')->and($style($open(['style' => 'NEON'])->assertCreated()))->toBe('NEON');
    $own = $open(['style' => $id])->assertCreated();
    expect($style($own))->toBe($id);
    $open(['style' => 'ARCOIRIS'])->assertJsonValidationErrorFor('style');
    ($this->as)('ana');
    $this->school->call('POST', "/live-games/{$own->json('data.id')}/players")->assertOk()->assertJsonPath('data.style', $id);
});
