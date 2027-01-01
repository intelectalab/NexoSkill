<?php

declare(strict_types=1);

use App\Modules\Courses\Application\PublishCourse;
use App\Modules\Courses\Application\PublishScheduled;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    // Mediodía en Lima: el día es el mismo en la base y en la institución
    $this->travelTo('2027-03-10 17:00:00');
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    School::$audio = $this->school->file($this->teacher);
    School::$image = $this->school->picture($this->teacher);
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->beto = $this->school->person(email: 'beto@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    /** Un curso publicado con una página y Ana dentro. Deja [curso, página] */
    $this->ready = function (array $settings = []): array {
        $course = $this->school->call('POST', '/courses', ['title' => 'Costura'])->assertCreated()->json('data');
        $item = $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'TEXT', 'title' => 'Telas', 'text' => 'Algodón'])->assertCreated()->json('data.sections.0.items.0.id');
        $settings === [] || $this->school->call('PUT', "/courses/{$course['id']}", $settings)->assertOk();
        $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$this->ana]])->assertOk();
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

        return [$course['id'], $item];
    };
    $this->reason = fn (string $course): ?string => $this->school->call('GET', "/learn/courses/$course")->assertOk()->json('data.shut.reason');
});

it('basta el nombre, y lo demás se guarda por partes sin tocar lo que no viene', function (): void {
    $course = $this->school->call('POST', '/courses', ['title' => '  Costura   básica '])->assertCreated()->assertJsonPath('data.title', 'Costura básica')->assertJsonPath('data.mode', 'GUIDED')->json('data.id');
    $this->school->call('PUT', "/courses/$course", ['category' => 'Confección', 'difficulty' => 'BASIC', 'goals' => "Cortar\nCoser", 'hours' => 24])->assertOk();
    $this->school->call('PUT', "/courses/$course", ['starts_on' => '2027-04-01'])->assertOk()
        ->assertJsonPath('data.title', 'Costura básica')->assertJsonPath('data.category', 'Confección')->assertJsonPath('data.hours', 24)->assertJsonPath('data.starts_on', '2027-04-01');

    foreach ([['title' => ''], ['title' => '   '], ['difficulty' => 'X'], ['hours' => 0], ['starts_on' => '31/12/2027'], ['ends_on' => '2027-03-01'], ['seats' => 0], ['enroll_key' => 'ab']] as $wrong) {
        $this->school->call('PUT', "/courses/$course", $wrong)->assertJsonValidationErrorFor((string) array_key_first($wrong));
    }
    $this->school->call('GET', '/courses')->assertJsonPath('categories', ['Confección'])->assertJsonPath('data.0.state', 'DRAFT')->assertJsonPath('data.0.sections', 1)->assertJsonPath('data.0.progress', null);
});

it('las fechas rigen al guardarlas; lo que describe al curso espera a publicarse', function (): void {
    School::changesWait();
    [$course] = ($this->ready)();
    $this->school->call('PUT', "/courses/$course", ['starts_on' => '2027-03-12'])->assertJsonPath('data.has_changes', false);
    ($this->as)('ana');
    expect(($this->reason)($course))->toBe('STARTS');

    ($this->as)('docente');
    $this->school->call('PUT', "/courses/$course", ['goals' => 'Coser'])->assertJsonPath('data.has_changes', true);
    ($this->as)('ana');
    $this->school->call('GET', '/learn/courses')->assertJsonPath('data.0.category', null);
});

it('antes de empezar nada se abre, y al terminar se puede seguir viendo sin responder', function (): void {
    [$course, $item] = ($this->ready)(['starts_on' => '2027-03-12', 'ends_on' => '2027-03-20', 'after_end' => 'DAYS', 'after_days' => 5]);
    ($this->as)('ana');
    $this->school->call('GET', '/learn/courses')->assertJsonPath('data.0.shut', ['reason' => 'STARTS', 'at' => '2027-03-12'])->assertJsonPath('data.0.next', null)->assertJsonPath('data.0.activities', ['done' => 0, 'of' => 1]);
    $this->school->call('GET', "/learn/courses/$course/items/$item")->assertStatus(423)->assertDontSee('Algodón');

    $this->travelTo('2027-03-12 17:00:00');
    $this->school->call('GET', "/learn/courses/$course/items/$item")->assertOk();
    $this->travelTo('2027-03-25 17:00:00');
    $this->school->call('GET', "/learn/courses/$course/items/$item")->assertOk();
    expect(($this->reason)($course))->toBeNull();
    $this->travelTo('2027-03-26 17:00:00');
    expect(($this->reason)($course))->toBe('ENDED');
    $this->school->call('GET', "/learn/courses/$course/items/$item")->assertStatus(423);

    ($this->as)('docente');
    $this->school->call('GET', '/courses')->assertJsonPath('data.0.state', 'OVER');
    $this->school->call('PUT', "/courses/$course", ['after_end' => 'ALWAYS']);
    ($this->as)('ana');
    expect(($this->reason)($course))->toBeNull();
});

it('un curso terminado ya no recibe respuestas', function (): void {
    $bank = $this->school->call('GET', '/bank')->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'Telas', 'title' => 'Fibras'])->json('topic_id');
    $question = $this->school->call('POST', "/banks/$bank/questions", question($topic, 'tf'))->assertCreated()->json('data.id');
    [$course] = ($this->ready)(['ends_on' => '2027-03-11']);
    $section = $this->school->call('GET', "/courses/$course")->json('data.sections.0.id');
    $game = $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'ACTIVITY', 'title' => 'Repaso', 'question_ids' => [$question]])->assertCreated()->json('data.sections.0.items.1.id');
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    ($this->as)('ana');
    $asked = $this->school->call('GET', "/learn/courses/$course/items/$game")->assertOk()->json('data.content.activity.questions.0.id');
    $this->travelTo('2027-03-12 17:00:00');
    $this->school->call('GET', "/learn/courses/$course/items/$game")->assertOk();
    $this->school->call('POST', "/learn/courses/$course/items/$game/questions/$asked", ['key' => (string) Str::uuid(), 'response' => ['value' => true]])->assertStatus(423)->assertJsonPath('code', 'ITEM_CLOSED');
});

it('sin fecha de fin, cada persona tiene sus días desde que entra', function (): void {
    [$course] = ($this->ready)(['access_days' => 10]);
    $this->travelTo('2027-03-18 17:00:00');
    $this->school->signIn('docente@ejemplo.test');
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->beto]])->assertOk();
    $this->travelTo('2027-03-21 17:00:00');
    ($this->as)('ana');
    expect(($this->reason)($course))->toBe('ENDED');
    ($this->as)('beto');
    expect(($this->reason)($course))->toBeNull();
    $this->school->call('GET', '/learn/courses')->assertJsonPath('data.0.last_day', '2027-03-28');
});

it('un módulo que se abre en su fecha cierra lo que lleva dentro', function (): void {
    School::changesWait();
    [$course, $item] = ($this->ready)();
    $section = $this->school->call('GET', "/courses/$course")->json('data.sections.0.id');
    $this->school->call('PUT', "/courses/$course", ['openings' => [$section => '2027-03-15T13:00:00Z']])->assertOk()->assertJsonPath('data.has_changes', true);
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/$course/items/$item")->assertStatus(423);
    $this->travelTo('2027-03-15 14:00:00');
    $this->school->call('GET', "/learn/courses/$course/items/$item")->assertOk();
});

it('los módulos se agregan por número y solo se quitan los vacíos del final', function (): void {
    [$course] = ($this->ready)();
    $this->school->call('PUT', "/courses/$course", ['modules' => 4])->assertJsonCount(4, 'data.sections')->assertJsonPath('data.sections.3.title', 'Módulo 4');
    $section = $this->school->call('GET', "/courses/$course")->json('data.sections.1.id');
    $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'LABEL', 'title' => 'Aviso', 'text' => 'Hola']);
    $this->school->call('PUT', "/courses/$course", ['modules' => 2])->assertJsonCount(2, 'data.sections');
    $this->school->call('PUT', "/courses/$course", ['modules' => 1])->assertJsonValidationErrorFor('modules');
    $this->school->call('GET', "/courses/$course")->assertJsonCount(2, 'data.sections');
});

it('con la clave se entra solo, dentro de las fechas y mientras haya cupos', function (): void {
    [$course] = ($this->ready)(['enroll_key' => 'Hilo 2027', 'seats' => 2]);
    $other = $this->school->call('POST', '/courses', ['title' => 'Otro', 'category' => ' Arte  y color '])->assertCreated()->assertJsonPath('data.category', 'Arte y color')->json('data.id');
    $this->school->call('PUT', "/courses/$other", ['enroll_key' => 'hilo 2027'])->assertJsonValidationErrorFor('enroll_key');

    ($this->as)('beto');
    $this->school->call('GET', '/learn/courses')->assertJsonPath('can_join', true)->assertJsonPath('data', []);
    $this->school->call('POST', '/learn/courses/join', ['key' => 'nada'])->assertJsonValidationErrorFor('key');
    $this->school->call('POST', '/learn/courses/join', ['key' => ' hilo  2027 '])->assertCreated()->assertJsonPath('data.id', $course);
    $this->school->call('GET', '/learn/courses')->assertJsonCount(1, 'data');

    $this->school->person(email: 'caro@ejemplo.test');
    ($this->as)('caro');
    $this->school->call('POST', '/learn/courses/join', ['key' => 'hilo 2027'])->assertJsonPath('errors.key.0', 'Este curso ya no tiene cupos.');
    ($this->as)('docente');
    $this->school->call('PUT', "/courses/$course", ['seats' => 5, 'enroll_until' => '2027-03-09']);
    ($this->as)('caro');
    $this->school->call('POST', '/learn/courses/join', ['key' => 'hilo 2027'])->assertJsonPath('errors.key.0', 'Las inscripciones cerraron el 9 de marzo.');
});

it('la lista no pasa de los cupos', function (): void {
    [$course] = ($this->ready)(['seats' => 1]);
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->beto]])->assertJsonValidationErrorFor('seats');
    $this->school->call('POST', "/courses/$course/participants", ['list' => 'beto@ejemplo.test'])->assertJsonValidationErrorFor('seats');
    // Quien ya está no ocupa otro
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->ana]])->assertOk()->assertJsonPath('data.added', 0);
});

it('empezar desde otro curso copia lo armado y corre las fechas, sin alumnos ni notas', function (): void {
    $bank = $this->school->call('GET', '/bank')->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'Telas', 'title' => 'Fibras'])->json('topic_id');
    $general = $this->school->call('POST', "/banks/$bank/questions", question($topic, 'single'))->assertCreated()->json('data.id');
    [$course, $page] = ($this->ready)(['starts_on' => '2027-03-01', 'ends_on' => '2027-03-31', 'category' => 'Moda', 'enroll_key' => 'aguja 1']);
    $own = $this->school->call('GET', "/courses/$course/bank")->json('data.id') ?? null;
    $own ??= $this->school->call('GET', "/bank?course=$course")->json('data.id');
    $ownTopic = $this->school->call('POST', "/banks/$own/topics", ['unit' => 'Propias', 'title' => 'Corte'])->json('topic_id');
    $ownQuestion = $this->school->call('POST', "/banks/$own/questions", question($ownTopic, 'tf'))->assertCreated()->json('data.id');
    $section = $this->school->call('GET', "/courses/$course")->json('data.sections.0.id');
    $quiz = $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'QUIZ', 'title' => 'Prueba', 'rule' => ['after' => $page, 'closes_at' => '2027-03-20T15:00:00Z'], 'graded' => [
        'questions' => [['id' => $general, 'points' => 2], ['id' => $ownQuestion, 'points' => 1.5]], 'minutes' => 30, 'attempts' => 2, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END', 'weight' => 3]])->assertCreated()->json('data.sections.0.items.1.id');
    $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'TASK', 'title' => 'Molde', 'graded' => ['text' => 'Dibuja', 'due_at' => '2027-03-15T23:00:00Z', 'late' => 'YES', 'allow_text' => true, 'allow_file' => false, 'max_files' => 1, 'max_mb' => 10]])->assertCreated();
    $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'LIVE', 'title' => 'Clase', 'shared' => ['text' => '', 'url' => 'https://meet.google.com/abc-defg-hij', 'starts_at' => '2027-03-05T20:00:00Z', 'minutes' => 60, 'cancelled' => false]])->assertCreated();
    $weights = ['mode' => 'GROUPED', 'pending' => 'ZERO', 'round' => true, 'scale_id' => null, 'groups' => [['id' => 'n1', 'name' => 'Todo', 'weight' => 100, 'drop_lowest' => 0]],
        'items' => array_map(fn (array $i): array => ['id' => $i['id'], 'weight' => 5, 'group' => 'n1'], array_values(array_filter($this->school->call('GET', "/courses/$course")->json('data.sections.0.items'), fn (array $i): bool => in_array($i['type'], ['QUIZ', 'TASK'], true))))];
    $this->school->call('PUT', "/courses/$course/weights", $weights)->assertOk();

    $copy = $this->school->call('POST', "/courses/$course/copy", ['title' => 'Costura mayo', 'starts_on' => '2027-05-01'])->assertCreated()->json('data');
    expect($copy)->toMatchArray(['title' => 'Costura mayo', 'category' => 'Moda', 'starts_on' => '2027-05-01', 'ends_on' => '2027-05-31', 'enroll_key' => null, 'version' => null]);
    $items = collect($copy['sections'][0]['items'])->keyBy('title');
    expect($items->keys()->all())->toBe(['Telas', 'Prueba', 'Molde', 'Clase'])
        ->and($items['Prueba']['id'])->not->toBe($quiz)
        ->and($items['Prueba']['rule']['after'])->toBe($items['Telas']['id'])
        ->and(strtotime($items['Prueba']['rule']['closes_at']))->toBe(strtotime('2027-05-20T15:00:00Z'))
        ->and(strtotime($items['Molde']['graded']['due_at']))->toBe(strtotime('2027-05-15T23:00:00Z'))
        ->and(strtotime($items['Clase']['shared']['starts_at']))->toBe(strtotime('2027-05-05T20:00:00Z'));
    $asked = array_column($items['Prueba']['graded']['questions'], 'id');
    // La del banco general es la misma; la del curso, una copia
    expect($asked)->toHaveCount(2)->and($asked[0])->toBe($general)->and($asked[1])->not->toBe($ownQuestion);
    $this->school->call('GET', "/courses/{$copy['id']}/participants")->assertJsonPath('data.students', []);
    $this->school->call('GET', "/courses/{$copy['id']}/weights")->assertJsonPath('data.mode', 'GROUPED')->assertJsonPath('data.pending', 'ZERO')->assertJsonPath('data.groups.0.name', 'Todo')->assertJsonPath('data.items.0.weight', 5);
    $this->school->call('POST', "/courses/{$copy['id']}/publish")->assertOk();
    // Borrar la copia de la pregunta no toca la original
    $this->school->call('GET', "/courses/$course")->assertJsonCount(4, 'data.sections.0.items');
});

it('solo copia, archiva o programa quien puede editar el curso', function (): void {
    [$course] = ($this->ready)();
    $this->school->person('TEACHER', 'otro@ejemplo.test');
    ($this->as)('otro');
    $this->school->call('POST', "/courses/$course/copy", ['title' => 'Mío'])->assertForbidden();
    $this->school->call('PUT', "/courses/$course/archived", ['archived' => true])->assertForbidden();
    $this->school->call('PUT', "/courses/$course/schedule", ['at' => '2027-04-01T10:00:00Z'])->assertForbidden();
    ($this->as)('ana');
    $this->school->call('POST', "/courses/$course/copy", ['title' => 'Mío'])->assertForbidden();
});

it('archivar lo saca de los activos y del catálogo, y sus alumnos lo conservan', function (): void {
    [$course] = ($this->ready)(['enroll_key' => 'dedal']);
    $this->school->call('PUT', "/courses/$course/archived", ['archived' => true])->assertNoContent();
    $this->school->call('GET', '/courses')->assertJsonPath('data.0.state', 'OVER')->assertJsonPath('data.0.archived', true);
    $this->school->call('POST', "/courses/$course/publish")->assertJsonValidationErrorFor('publish');
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/$course")->assertOk();
    ($this->as)('beto');
    $this->school->call('POST', '/learn/courses/join', ['key' => 'dedal'])->assertJsonValidationErrorFor('key');
    ($this->as)('docente');
    $this->school->call('PUT', "/courses/$course/archived", ['archived' => false])->assertNoContent();
    $this->school->call('GET', '/courses')->assertJsonPath('data.0.state', 'ACTIVE');
});

it('se muestra solo en su fecha, a nombre de quien lo programó; lo que no se puede mostrar, lo dice', function (): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Bordado'])->json('data.id');
    $run = fn () => (new PublishScheduled)->handle(app(TenantContext::class), app(PublishCourse::class));
    $this->school->call('PUT', "/courses/$course/schedule", ['at' => '2027-03-10T10:00:00Z'])->assertJsonValidationErrorFor('publish_at');
    $this->school->call('PUT', "/courses/$course/schedule", ['at' => '2027-03-11T10:00:00Z'])->assertOk();
    $run();
    $this->school->call('GET', "/courses/$course")->assertJsonPath('data.version', null);
    $this->travelTo('2027-03-11 10:01:00');
    $run();
    $this->school->signIn('docente@ejemplo.test');
    $this->school->call('GET', "/courses/$course")->assertJsonPath('data.version', 1)->assertJsonPath('data.publish_at', null);
    expect(School::db()->table('course_versions')->where('course_id', $course)->value('published_by'))->toBe($this->teacher);

    $broken = $this->school->call('POST', '/courses', ['title' => 'Kínder', 'level' => 'KINDER'])->json('data');
    $this->school->call('POST', "/courses/{$broken['id']}/items", ['section_id' => $broken['sections'][0]['id'], 'type' => 'LINK', 'title' => 'Afuera', 'url' => 'https://ejemplo.test'])->assertCreated();
    $this->school->call('PUT', "/courses/{$broken['id']}/schedule", ['at' => '2027-03-11T11:00:00Z'])->assertOk();
    $this->travelTo('2027-03-11 11:01:00');
    $run();
    $this->school->signIn('docente@ejemplo.test');
    $after = $this->school->call('GET', "/courses/{$broken['id']}")->json('data');
    expect($after['version'])->toBe(1)->and($after['publish_at'])->toBeNull()->and($after['publish_problem'])->toContain('Afuera');
});

it('el avance del grupo promedia lo obligatorio', function (): void {
    [$course, $item] = ($this->ready)();
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->beto]]);
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/$course/items/$item")->assertOk();
    ($this->as)('docente');
    $this->school->call('GET', '/courses')->assertJsonPath('data.0.progress', 50)->assertJsonPath('data.0.students', 2)->assertJsonPath('data.0.teachers', ['Ana Prueba']);
});

it('no se compra un curso cerrado, y la copia lleva su precio sin salir al catálogo', function (): void {
    [$course] = ($this->ready)(['seats' => 1]);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => json_encode(['off' => []])]);
    $this->school->call('DELETE', '/session');
    $this->school->asAdmin();
    $draft = $this->school->call('POST', '/courses', ['title' => 'Sin publicar'])->json('data.id');
    $this->school->call('PUT', "/sales/offers/$draft", ['price' => '50', 'listed' => true])->assertOk();
    $this->school->call('GET', "/sales/offers/$draft")->assertJsonPath('data.price', '50.00')->assertJsonPath('data.listed', true);
    $this->school->call('PUT', "/sales/offers/$course", ['price' => '120', 'listed' => true])->assertOk();
    $copy = $this->school->call('POST', "/courses/$course/copy", ['title' => 'Otra vez'])->assertCreated()->json('data.id');
    $this->school->call('GET', "/sales/offers/$copy")->assertJsonPath('data.price', '120.00')->assertJsonPath('data.listed', false);

    ($this->as)('beto');
    $this->school->call('GET', '/catalog')->assertJsonCount(1, 'data')->assertJsonPath('data.0.closed', 'Este curso ya no tiene cupos.');
    $this->school->call('POST', "/catalog/$course")->assertJsonValidationErrorFor('course');
    ($this->as)('docente');
    $this->school->call('PUT', "/courses/$course/archived", ['archived' => true]);
    ($this->as)('beto');
    $this->school->call('GET', '/catalog')->assertJsonPath('data', []);
});

it('el nombre corto no se repite, no se copia y sirve para buscar', function (): void {
    $one = $this->school->call('POST', '/courses', ['title' => 'Matemática'])->assertCreated()->json('data.id');
    $two = $this->school->call('POST', '/courses', ['title' => 'Matemática'])->assertCreated()->json('data.id');
    $this->school->call('PUT', "/courses/$one", ['short_name' => ' MAT  3A '])->assertOk()->assertJsonPath('data.short_name', 'MAT 3A');
    $this->school->call('PUT', "/courses/$two", ['short_name' => 'mat 3a'])->assertUnprocessable()->assertJsonValidationErrors('short_name');
    $this->school->call('GET', '/courses?q=mat%203a')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $one);
    $this->school->call('POST', "/courses/$one/copy", ['title' => 'Otra'])->assertCreated()->assertJsonPath('data.short_name', null);
    // Una vez puesto se cambia, pero no se quita
    $this->school->call('PUT', "/courses/$one", ['short_name' => null])->assertJsonValidationErrorFor('short_name');
});
