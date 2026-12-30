<?php

declare(strict_types=1);

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Support\School;

beforeEach(function (): void {
    Storage::fake('files');
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->person('TEACHER', 'ajeno@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->beto = $this->school->person(email: 'beto@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'U', 'title' => 'T'])->json('topic_id');
    $this->task = ['type' => 'TASK', 'graded' => ['text' => 'Escribe un ensayo', 'due_at' => null, 'late' => 'NO', 'penalty' => null, 'allow_text' => true, 'allow_file' => true,
        'types' => ['PDF', 'IMAGE'], 'max_files' => 2, 'max_mb' => 5, 'criteria' => ['Usa fuentes']]];

    /** Un curso publicado con esos elementos. Deja [curso, id del primero, id del segundo…] */
    $this->course = function (array ...$items): array {
        $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
        foreach ($items as $n => $item) {
            $last = $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => "Evaluación $n", ...$item])->assertCreated();
        }
        $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$this->ana, $this->beto]]);
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

        return [$course['id'], ...array_column($last->json('data.sections.0.items'), 'id')];
    };
    $this->path = fn (array $course, int $n = 1): string => "/learn/courses/{$course[0]}/tasks/{$course[$n]}";
    $this->hand = fn (array $course, string $text = 'Mi trabajo', array $files = [], bool $submit = true) => $this->school->call('PUT', ($this->path)($course), ['text' => $text, 'file_ids' => $files, 'submit' => $submit]);
    $this->workId = fn (string $student): string => School::db()->table('task_submissions')->where('student_id', $student)->value('id');
});

function pdf(string $name = 'trabajo.pdf'): UploadedFile
{
    return UploadedFile::fake()->createWithContent($name, "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");
}

it('se guarda en borrador, se entrega con un archivo y el docente la califica en la escala del curso', function (): void {
    $course = ($this->course)($this->task);
    ($this->as)('ana');
    $file = $this->school->call('POST', ($this->path)($course).'/files', ['file' => pdf()])->assertCreated()->json('data.id');
    ($this->hand)($course, 'A medias', [], false)->assertOk()->assertJsonPath('data.work.status', 'DRAFT');
    expect($this->school->call('GET', "/learn/courses/{$course[0]}")->json('data.progress'))->toBe(0);
    ($this->hand)($course, '', [])->assertJsonValidationErrorFor('file_ids');
    ($this->hand)($course, 'Listo', [$file])->assertOk()->assertJsonPath('data.work.status', 'SUBMITTED')->assertJsonPath('data.work.files.0.name', 'trabajo.pdf')->assertJsonPath('data.work.grade', null);
    expect($this->school->call('GET', "/learn/courses/{$course[0]}")->json('data.progress'))->toBe(100);

    ($this->as)('docente');
    $work = $this->school->call('GET', '/to-grade')->assertJsonCount(1, 'data')->assertJsonPath('data.0.kind', 'TASK')->json('data.0.id');
    $this->school->call('GET', "/task-works/$work")->assertJsonPath('data.text', 'Listo')->assertJsonPath('data.criteria', ['Usa fuentes'])->assertJsonPath('data.scale.max', 20);
    $this->school->call('POST', "/task-works/$work/grade", ['grade' => '21'])->assertJsonValidationErrorFor('grade');
    $this->school->call('POST', "/task-works/$work/grade", ['grade' => '17.5', 'feedback' => 'Muy bien', 'met' => [0]])->assertOk()->assertJsonPath('data.final', '17.5 de 20');
    $this->school->call('POST', "/task-works/$work/grade", ['grade' => '5'])->assertConflict();
    $this->school->call('GET', '/to-grade')->assertJsonCount(0, 'data');

    ($this->as)('ana');
    $this->school->call('GET', ($this->path)($course))->assertJsonPath('data.work.grade', '17.5 de 20')->assertJsonPath('data.work.feedback', 'Muy bien')->assertJsonPath('data.can_submit', false);
    ($this->hand)($course)->assertConflict();
    $this->school->call('GET', '/learn/grades')->assertJsonPath('data.0.final.shown', '17.5 de 20')->assertJsonPath('data.0.graded', 1);
});

it('el plazo lo mide el servidor', function (string $late, int $hours, bool $accepted, ?string $final): void {
    $this->task['graded'] = [...$this->task['graded'], 'due_at' => now()->addHour()->toIso8601String(), 'late' => $late, 'penalty' => 10];
    $course = ($this->course)($this->task);
    $this->travel($hours + 1)->hours();
    ($this->as)('ana');
    $answer = ($this->hand)($course);
    if (! $accepted) {
        $answer->assertConflict()->assertJsonPath('message', 'El plazo ya venció.');
        $this->school->call('POST', ($this->path)($course).'/files', ['file' => pdf()])->assertConflict();

        return;
    }
    $answer->assertOk();
    ($this->as)('docente');
    $this->school->call('POST', '/task-works/'.($this->workId)($this->ana).'/grade', ['grade' => '20'])->assertJsonPath('data.final', $final);
})->with([
    'no acepta tarde' => ['NO', 1, false, null],
    'tarde sin descuento' => ['YES', 30, true, '20 de 20'],
    'un día empezado' => ['PENALTY', 1, true, '18 de 20'],
    'dos días empezados' => ['PENALTY', 30, true, '16 de 20'],
]);

it('devolver pide un comentario, y el alumno la rehace aunque el plazo haya pasado', function (): void {
    $this->task['graded']['due_at'] = now()->addHour()->toIso8601String();
    $course = ($this->course)($this->task);
    ($this->as)('ana');
    ($this->hand)($course)->assertOk();
    ($this->as)('docente');
    $work = ($this->workId)($this->ana);
    $this->school->call('POST', "/task-works/$work/return", ['feedback' => ' '])->assertJsonValidationErrorFor('feedback');
    $this->school->call('POST', "/task-works/$work/return", ['feedback' => 'Falta la conclusión'])->assertJsonPath('data.status', 'RETURNED');
    $this->school->call('POST', "/task-works/$work/grade", ['grade' => '10'])->assertConflict();

    $this->travel(2)->hours();
    ($this->as)('ana');
    $this->school->call('GET', ($this->path)($course))->assertJsonPath('data.can_submit', true)->assertJsonPath('data.is_late', false)->assertJsonPath('data.work.feedback', 'Falta la conclusión');
    ($this->hand)($course, 'Con conclusión')->assertJsonPath('data.work.status', 'SUBMITTED')->assertJsonPath('data.work.late_days', 0);
});

it('solo recibe los archivos que pidió el docente y que son de ese alumno', function (): void {
    $course = ($this->course)($this->task);
    ($this->as)('beto');
    $foreign = $this->school->call('POST', ($this->path)($course).'/files', ['file' => pdf()])->json('data.id');
    ($this->as)('ana');
    $upload = fn (UploadedFile $file) => $this->school->call('POST', ($this->path)($course).'/files', ['file' => $file]);
    $upload(UploadedFile::fake()->createWithContent('a.pdf', '<?php echo 1;'))->assertJsonValidationErrorFor('file');
    $upload(UploadedFile::fake()->createWithContent('a.pdf', "%PDF-1.4\n".str_repeat('a', 5 * 1024 * 1024)))->assertJsonValidationErrorFor('file');
    $photo = $upload(UploadedFile::fake()->image('cuaderno.jpg', 3000, 1500))->assertCreated()->assertJsonPath('data.name', 'cuaderno.webp')->json('data.id');
    $infected = $this->school->file($this->ana, 'task_work', 'INFECTED');
    foreach ([[$foreign], [$infected], [$this->school->file($this->ana)], [$photo, $upload(pdf())->json('data.id'), $upload(pdf())->json('data.id')]] as $files) {
        ($this->hand)($course, 'x', $files)->assertJsonValidationErrorFor('file_ids');
    }
    ($this->hand)($course, '', [$photo])->assertOk();
});

it('una foto tomada con el celular de lado llega derecha', function (): void {
    $course = ($this->course)($this->task);
    ($this->as)('ana');
    // Una nota EXIF mínima que dice «gírala 90 grados»
    $exif = "Exif\0\0II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0\x06\0\0\0\0\0\0\0";
    $jpeg = (string) UploadedFile::fake()->image('a.jpg', 400, 200)->getContent();
    $turned = substr($jpeg, 0, 2)."\xFF\xE1".pack('n', strlen($exif) + 2).$exif.substr($jpeg, 2);
    $id = $this->school->call('POST', ($this->path)($course).'/files', ['file' => UploadedFile::fake()->createWithContent('a.jpg', $turned)])->assertCreated()->json('data.id');
    $size = getimagesizefromstring((string) Storage::disk('files')->get(School::db()->table('files')->where('id', $id)->value('path')));
    expect([$size[0] ?? 0, $size[1] ?? 0])->toBe([200, 400]);
});

it('cambiar una nota exige un motivo y guarda la anterior', function (): void {
    $course = ($this->course)($this->task);
    ($this->as)('ana');
    ($this->hand)($course);
    ($this->as)('docente');
    $this->school->call('POST', '/task-works/'.($this->workId)($this->ana).'/grade', ['grade' => '12']);
    $path = "/courses/{$course[0]}/grades/{$this->ana}/{$course[1]}";
    $this->school->call('PUT', $path, ['grade' => '15'])->assertJsonValidationErrorFor('reason');
    $this->school->call('PUT', $path, ['grade' => '15', 'reason' => '   '])->assertJsonValidationErrorFor('reason');
    $this->school->call('PUT', $path, ['grade' => '15', 'reason' => 'Sumé mal'])->assertOk();
    $this->school->call('PUT', $path, ['grade' => '16', 'reason' => 'Punto extra'])->assertOk();

    $history = $this->school->call('GET', "$path/history")->assertJsonCount(2, 'data')->json('data');
    expect(array_map(fn (array $h): array => [$h['from'], $h['to'], $h['reason']], $history))->toBe([['15 de 20', '16 de 20', 'Punto extra'], ['12 de 20', '15 de 20', 'Sumé mal']]);
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$course[0]}/grades")->assertJsonPath('data.final.shown', '16 de 20')->assertJsonMissing(['reason' => 'Sumé mal']);

    // Quitar el cambio devuelve la nota original, y también queda escrito
    ($this->as)('docente');
    $this->school->call('PUT', $path, ['grade' => '', 'reason' => 'Me equivoqué de alumno'])->assertOk()->assertJsonPath('data.students.0.cells.'.$course[1].'.changed', false);
    $this->school->call('PUT', $path, ['grade' => '', 'reason' => 'Otra vez'])->assertJsonValidationErrorFor('grade');
    $this->school->call('GET', "$path/history")->assertJsonCount(3, 'data')->assertJsonPath('data.0.to', null);
});

it('los pesos y los grupos cambian el promedio solo al publicar, y antes dice a cuántos', function (): void {
    School::changesWait();
    $course = ($this->course)($this->task, $this->task);
    ($this->as)('docente');
    foreach ([1 => '10', 2 => '20'] as $n => $grade) {
        $this->school->call('PUT', "/courses/{$course[0]}/grades/{$this->ana}/{$course[$n]}", ['grade' => $grade, 'reason' => 'Examen en papel'])->assertOk();
    }
    $final = function (): ?string {
        ($this->as)('ana');
        $shown = $this->school->call('GET', "/learn/courses/{$this->id}/grades")->json('data.final.shown');
        ($this->as)('docente');

        return $shown;
    };
    $this->id = $course[0];
    expect($final())->toBe('15 de 20');

    $weights = ['mode' => 'GROUPED', 'pending' => 'EXCLUDE', 'round' => false, 'scale_id' => null, 'groups' => [['id' => 'n1', 'name' => 'Prácticas', 'weight' => 80, 'drop_lowest' => 0], ['id' => 'n2', 'name' => 'Final', 'weight' => 20, 'drop_lowest' => 0]],
        'items' => [['id' => $course[1], 'weight' => 10, 'group' => 'n1'], ['id' => $course[2], 'weight' => 10, 'group' => 'n2']]];
    $this->school->call('POST', "/courses/{$course[0]}/weights/preview", $weights)->assertJsonPath('data.students', 1);
    $this->school->call('PUT', "/courses/{$course[0]}/weights", $weights)->assertOk()->assertJsonCount(2, 'data.groups');
    expect($final())->toBe('15 de 20');
    $this->school->call('POST', "/courses/{$course[0]}/publish")->assertOk();
    expect($final())->toBe('12 de 20');

    $this->school->call('PUT', "/courses/{$course[0]}/weights", [...$weights, 'items' => [['id' => $course[1], 'weight' => 10, 'group' => null]]])->assertJsonValidationErrorFor('items.0.group');
});

it('un sustitutorio reemplaza la más baja, y el alumno lo ve', function (): void {
    $course = ($this->course)($this->task, $this->task, $this->task);
    $this->school->call('PUT', "/courses/{$course[0]}/weights", ['mode' => 'SINGLE', 'pending' => 'EXCLUDE', 'items' => [['id' => $course[1], 'weight' => 10], ['id' => $course[2], 'weight' => 10], ['id' => $course[3], 'weight' => 0, 'substitute' => true]]])->assertOk();
    $this->school->call('POST', "/courses/{$course[0]}/publish");
    foreach ([1 => '8', 2 => '14', 3 => '18'] as $n => $grade) {
        $this->school->call('PUT', "/courses/{$course[0]}/grades/{$this->ana}/{$course[$n]}", ['grade' => $grade, 'reason' => 'En papel']);
    }
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$course[0]}/grades")->assertJsonPath('data.final.shown', '16 de 20')->assertJsonPath('data.items.0.note', 'REPLACED');
});

it('dice cuánto necesita para aprobar', function (string $first, string $state, ?string $grade): void {
    $course = ($this->course)($this->task, $this->task);
    $this->school->call('PUT', "/courses/{$course[0]}/grades/{$this->ana}/{$course[1]}", ['grade' => $first, 'reason' => 'En papel']);
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$course[0]}/grades")->assertJsonPath('data.needed', ['state' => $state, 'grade' => $grade]);
})->with([['10', 'NEEDS', '11 de 20'], ['0', 'IMPOSSIBLE', null]]);

it('califica respuestas abiertas; corregir la nota ya puesta exige motivo', function (): void {
    $essay = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, 'essay'))->json('data.id');
    $course = ($this->course)(['type' => 'QUIZ', 'graded' => ['questions' => [['id' => $essay, 'points' => 2]], 'minutes' => null, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'NEVER']]);
    ($this->as)('ana');
    $quiz = "/learn/courses/{$course[0]}/quizzes/{$course[1]}";
    $attempt = $this->school->call('POST', "$quiz/attempts")->json('data');
    // Corta para lo pedido: se entrega igual y la ve el docente
    $this->school->call('PUT', "/quiz-attempts/{$attempt['id']}/questions/{$attempt['questions'][0]['id']}", ['response' => ['text' => 'Dos palabras']])->assertOk();
    $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertNoContent();
    $this->school->call('GET', "/answer-reviews/{$attempt['id']}")->assertForbidden();
    ($this->as)('ajeno');
    $this->school->call('GET', "/answer-reviews/{$attempt['id']}")->assertForbidden();

    ($this->as)('docente');
    $this->school->call('GET', '/to-grade')->assertJsonPath('data.0.kind', 'ANSWERS')->assertJsonPath('data.0.id', $attempt['id']);
    $review = $this->school->call('GET', "/answer-reviews/{$attempt['id']}")->assertOk()->assertJsonPath('data.answers.0.max', 5)->assertJsonPath('data.answers.0.model', 'Modelo secreto')->json('data.answers.0');
    $grade = fn (float $points, ?string $reason = null) => $this->school->call('POST', "/answer-reviews/{$attempt['id']}", ['reason' => $reason, 'answers' => [['id' => $review['id'], 'points' => $points, 'comment' => 'Desarrolla más', 'met' => [$review['criteria'][0]['id']]]]]);
    $grade(6)->assertUnprocessable();
    $grade(2)->assertOk()->assertJsonPath('data.percent', 40);
    $grade(4)->assertJsonValidationErrorFor('reason');
    $grade(4, 'Releí la respuesta')->assertOk()->assertJsonPath('data.percent', 80);
    expect((array) School::db()->table('grade_overrides')->where('submission_id', $attempt['id'])->sole(['previous_percent', 'new_percent', 'reason']))
        ->toBe(['previous_percent' => '40.00', 'new_percent' => '80.00', 'reason' => 'Releí la respuesta']);

    ($this->as)('ana');
    $seen = $this->school->call('GET', "$quiz/attempts/{$attempt['id']}")->assertJsonPath('data.percent', 80)->assertJsonPath('data.questions.0.review.comment', 'Desarrolla más');
    expect($seen->getContent())->not->toContain('Modelo secreto')->not->toContain(EXPLANATION);
});

it('las notas y las entregas son privadas', function (): void {
    $course = ($this->course)($this->task);
    ($this->as)('ana');
    ($this->hand)($course);
    $work = ($this->workId)($this->ana);
    $private = ["/task-works/$work", "/courses/{$course[0]}/grades", "/courses/{$course[0]}/weights", "/courses/{$course[0]}/grades/{$this->ana}/{$course[1]}/history"];
    foreach (['ana', 'ajeno'] as $who) {
        ($this->as)($who);
        foreach ($private as $path) {
            $this->school->call('GET', $path)->assertForbidden();
        }
        $this->school->call('POST', "/task-works/$work/grade", ['grade' => '20'])->assertForbidden();
        $this->school->call('PUT', "/courses/{$course[0]}/grades/{$this->ana}/{$course[1]}", ['grade' => '20', 'reason' => 'x'])->assertForbidden();
    }
    $this->school->call('GET', '/to-grade')->assertJsonCount(0, 'data');
    ($this->as)('beto');
    $this->school->call('GET', ($this->path)($course))->assertJsonPath('data.work', null);

    $this->school->call('DELETE', '/session');
    $this->school = new School($this);
    $this->school->person('COORDINATOR', 'otro@ejemplo.test');
    $this->school->person(email: 'lejos@ejemplo.test');
    ($this->as)('otro');
    foreach ($private as $path) {
        $this->school->call('GET', $path)->assertNotFound();
    }
    ($this->as)('lejos');
    $this->school->call('GET', ($this->path)($course))->assertNotFound();
    $this->school->call('GET', "/learn/courses/{$course[0]}/grades")->assertNotFound();
});

it('cada institución elige su escala', function (): void {
    $course = ($this->course)($this->task);
    $this->school->call('PUT', "/courses/{$course[0]}/grades/{$this->ana}/{$course[1]}", ['grade' => '16', 'reason' => 'En papel']);
    $this->school->call('GET', '/grade-scales')->assertJsonPath('data.scales.0.name', 'Sobre 20')->assertJsonPath('data.scales.0.pass', '10.5 de 20');
    $this->school->call('POST', '/grade-scales', ['name' => 'X', 'kind' => 'POINTS', 'max' => 10, 'pass' => '6'])->assertForbidden();

    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    ($this->as)('admin');
    $this->school->call('POST', '/grade-scales', ['name' => 'Letras', 'kind' => 'LETTERS', 'bands' => [['label' => 'A', 'from' => 10], ['label' => 'B', 'from' => 5]], 'pass' => 'A'])->assertJsonValidationErrorFor('bands');
    $scales = $this->school->call('POST', '/grade-scales', ['name' => 'Letras', 'kind' => 'LETTERS', 'bands' => [['label' => 'AD', 'from' => 90], ['label' => 'A', 'from' => 70], ['label' => 'B', 'from' => 50], ['label' => 'C', 'from' => 0]], 'pass' => 'B'])->assertCreated()->json('data.scales');
    $id = array_column($scales, 'id', 'name')['Letras'];
    $this->school->call('POST', "/grade-scales/$id/default")->assertOk()->assertJsonPath('data.scales.0.name', 'Letras');
    $this->school->call('DELETE', "/grade-scales/$id")->assertJsonValidationErrorFor('scale');
    $this->school->call('PUT', '/institution/substitute', ['substitute_rule' => 'FIXED', 'teachers_set_substitute' => false])->assertJsonPath('data.substitute_rule', 'FIXED');

    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$course[0]}/grades")->assertJsonPath('data.final.shown', 'A')->assertJsonPath('data.pass', 'B');
});

it('rechaza una tarea mal armada', function (array $graded, string $field): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
    $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => 'T', 'type' => 'TASK', 'graded' => [...$this->task['graded'], ...$graded]])->assertJsonValidationErrorFor("graded.$field");
})->with([[['text' => ''], 'text'], [['allow_text' => false, 'allow_file' => false], 'allow_file'], [['late' => 'PENALTY', 'penalty' => 0], 'penalty'], [['types' => []], 'types'], [['max_mb' => 500], 'max_mb']]);
