<?php

declare(strict_types=1);

use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    $this->travelTo('2027-03-10 17:00:00');
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->person('TEACHER', 'ajeno@ejemplo.test');
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    School::$audio = $this->school->file($this->teacher);
    School::$image = $this->school->picture($this->teacher);
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->students = array_map(fn (int $i): string => $this->school->person(email: "p$i@ejemplo.test"), range(0, 3));
    ($this->as)('docente');
    $bank = $this->school->call('GET', '/bank')->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['title' => 'Capitales'])->json('topic_id');
    $this->questions = array_map(fn (string $stem): string => $this->school->call('POST', "/banks/$bank/questions", question($topic, 'single', ['stem' => $stem]))->assertCreated()->json('data.id'), ['¿Perú?', '¿Y el Perú?']);
    $course = $this->school->call('POST', '/courses', ['title' => 'Geografía', 'category' => 'Sociales'])->json('data');
    $this->course = $course['id'];
    $this->school->call('PUT', "/courses/{$this->course}", ['category' => 'Sociales'])->assertOk();
    $this->quiz = $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'QUIZ', 'title' => 'Parcial',
        'graded' => ['questions' => array_map(fn (string $id): array => ['id' => $id, 'points' => 1], $this->questions), 'minutes' => 30, 'attempts' => 2, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END']])->assertCreated()->json('data.sections.0.items.0.id');
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => $this->students])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    /** Rinde y acierta las que se dicen. */
    $this->take = function (int $who, array $right): void {
        ($this->as)("p$who");
        $attempt = $this->school->call('POST', "/learn/courses/{$this->course}/quizzes/{$this->quiz}/attempts")->assertOk()->json('data');
        $this->travel(5)->minutes();
        foreach ($attempt['questions'] as $n => $q) {
            $option = collect($q['prompt']['options'])->first(fn (array $o): bool => ($o['text'] === 'Lima') === $right[$n]);
            $this->school->call('PUT', "/quiz-attempts/{$attempt['id']}/questions/{$q['id']}", ['response' => ['selected' => $option['id']]])->assertOk();
        }
        $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertSuccessful();
    };
    ($this->take)(0, [true, false]);
    ($this->take)(1, [true, false]);
    ($this->take)(2, [false, true]);
    // El segundo intento no cuenta: ya conocía la pregunta
    ($this->take)(0, [true, true]);
    ($this->as)('docente');
    $this->ask = fn (string $more = '') => $this->school->call('GET', "/courses/{$this->course}/report/$more");
});

it('dice qué preguntas falló el grupo y quiénes, aunque sean pocos', function (): void {
    $data = ($this->ask)('questions')->assertOk()->json('data');
    $rows = collect($data['questions'])->keyBy('id');
    expect($rows[$this->questions[0]])->toMatchArray(['answers' => 3, 'wrong' => 1, 'right' => 67, 'topic' => 'Capitales', 'tells' => null, 'items' => [$this->quiz]])
        ->and($rows[$this->questions[1]])->toMatchArray(['answers' => 3, 'wrong' => 2, 'right' => 33])
        ->and($data['topics'])->toBe([['topic' => 'Capitales', 'questions' => 2, 'right' => 50]])
        ->and($data['items'][0])->toMatchArray(['title' => 'Parcial', 'people' => 3, 'attempts' => 4, 'minutes' => 5]);
    $who = ($this->ask)("questions/{$this->questions[1]}")->assertOk()->json('data');
    expect(array_column($who['wrong'], 'id'))->toEqualCanonicalizing([$this->students[0], $this->students[1]])->and(array_column($who['right'], 'id'))->toBe([$this->students[2]]);
    // Por fechas: ese día sí, el siguiente no
    ($this->ask)('questions?from=2027-03-10&to=2027-03-10')->assertJsonPath('data.items.0.people', 3);
    ($this->ask)('questions?from=2027-03-11')->assertJsonPath('data.items.0.people', 0)->assertJsonPath('data.questions', []);
    ($this->ask)('questions?from=2027-03-11&to=2027-03-01')->assertJsonValidationErrorFor('to');
    ($this->as)('ajeno');
    ($this->ask)('questions')->assertForbidden();
});

it('resume las notas y compara una sección con otra', function (): void {
    ($this->as)('admin');
    $group = $this->school->call('POST', '/groups', ['name' => 'Sección A', 'period' => '2027'])->json('data.id') ?? $this->school->call('GET', '/groups')->json('data.0.id');
    School::db()->table('group_members')->insert(['tenant_id' => $this->school->tenant, 'group_id' => $group, 'user_id' => $this->students[2]]);
    School::db()->table('course_groups')->insert(['tenant_id' => $this->school->tenant, 'course_id' => $this->course, 'group_id' => $group]);
    ($this->as)('docente');
    $all = ($this->ask)('grades')->assertOk()->json('data');
    // 100, 50 y 50; quien no rindió no tiene nota todavía
    expect($all['students'])->toBe(4)->and($all['grades']['graded'])->toBe(3)->and(array_sum(array_column($all['grades']['bands'], 'count')))->toBe(3)
        ->and($all['grades']['bands'][9]['count'])->toBe(1)->and($all['grades']['bands'][5]['count'])->toBe(2)->and($all['certified'])->toBe(0)
        ->and($all['groups'][0])->toMatchArray(['name' => 'Sección A', 'students' => 1, 'graded' => 1])->and($all['finished']['series'])->not->toBeEmpty();
    $one = ($this->ask)("grades?group=$group")->json('data');
    expect($one['students'])->toBe(1)->and($one['grades']['mean'])->toBe($one['grades']['median']);
    // La misma sección en la rejilla, en hasta dónde llega y en quiénes están detrás de la cifra
    ($this->ask)("grid?group=$group")->assertJsonCount(1, 'data.people')->assertJsonPath('data.people.0.id', $this->students[2]);
    $this->school->call('GET', "/courses/{$this->course}/report?group=$group")->assertJsonPath('data.students', 1)->assertJsonPath('data.enrolled', 4)->assertJsonPath('data.items.0.percent', 100)->assertJsonPath('data.groups.0.id', $group);
    ($this->ask)("{$this->quiz}?group=$group")->assertJsonCount(1, 'data.done')->assertJsonCount(0, 'data.missing');
    $this->school->call('GET', "/follow-up?course={$this->course}&group=$group")->assertJsonPath('data.total', 1);
    // Por un dato propio, también dentro del curso
    School::db()->table('own_fields')->insert(['id' => $field = (string) Str::uuid(), 'tenant_id' => $this->school->tenant, 'about' => 'PERSON', 'name' => 'Sede', 'kind' => 'CHOICE', 'choices_json' => json_encode(['Norte', 'Sur']), 'position' => 0]);
    School::db()->table('own_values')->insert(['tenant_id' => $this->school->tenant, 'field_id' => $field, 'user_id' => $this->students[0], 'value' => 'Norte']);
    ($this->ask)("grid?own[$field]=Norte")->assertJsonCount(1, 'data.people')->assertJsonPath('data.people.0.id', $this->students[0]);
    ($this->ask)("grades?own[$field]=Norte")->assertJsonPath('data.students', 1);
    // Con fechas, solo quienes se matricularon entonces
    ($this->ask)('grades?from=2027-03-11')->assertJsonPath('data.students', 0);
    ($this->ask)("questions?group=$group")->assertJsonPath('data.students', 1)->assertJsonPath('data.items.0.people', 1);
});

it('dice en cuántos días lo termina el alumno del medio', function (): void {
    ($this->ask)('grades')->assertJsonPath('data.days', 1);
    // Terminaron los tres que rindieron: en 1, 3 y 19 días
    School::db()->table('enrollment_progress')->where('course_id', $this->course)->update(['completed_at' => now()]);
    foreach ([1 => 3, 2 => 19] as $who => $before) {
        School::db()->table('enrollments')->where('course_id', $this->course)->where('student_id', $this->students[$who])->update(['enrolled_at' => now()->subDays($before)]);
    }
    ($this->ask)('grades')->assertJsonPath('data.days', 3);
    ($this->as)('admin');
    $this->school->call('GET', '/reports/courses')->assertJsonPath('data.courses.0.days', 3);
    $this->school->call('GET', '/reports/courses?from=2027-03-11')->assertJsonPath('data.courses.0.days', null);
});

it('pone un curso al lado de otro: quién lo dicta, su categoría, cuántos terminan y cuántos aprueban', function (): void {
    ($this->as)('admin');
    $data = $this->school->call('GET', '/reports/courses')->assertOk()->json('data');
    expect($data['courses'])->toHaveCount(1)->and($data['courses'][0])->toMatchArray(['title' => 'Geografía', 'category' => 'Sociales', 'teachers' => [$this->teacher], 'students' => 4, 'graded' => 3])
        ->and($data['categories'])->toBe(['Sociales'])->and($data['teachers'])->toHaveKey($this->teacher);
    $this->school->call('GET', '/reports/courses?from=2027-03-11')->assertJsonPath('data.courses.0.students', 0)->assertJsonPath('data.courses.0.progress', null);
    ($this->as)('ajeno');
    $this->school->call('GET', '/reports/courses')->assertJsonPath('data.courses', []);
});
