<?php

declare(strict_types=1);

use App\Modules\Courses\Application\Contracts\CourseCompletion;
use App\Modules\Training\Application\RemindTraining;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    Carbon::setTestNow('2027-03-01 15:00:00');
    $this->school = new School($this);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'COMPANY']);
    $this->admin = $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->jefe = $this->school->person('TEACHER', 'jefe@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->beto = $this->school->person(email: 'beto@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('admin');
    $this->course = function (string $title = 'Trabajo en altura', array $items = []): array {
        $course = $this->school->call('POST', '/courses', ['title' => $title])->json('data');
        $data = $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'TEXT', 'title' => 'Lectura', 'text' => 'Usa arnés.', ...$items])->assertCreated()->json('data');
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

        return [$course['id'], $data['sections'][0]['items'][0]['id']];
    };
    $this->area = function (string $name, array $people = [], ?string $responsible = null): string {
        $this->school->call('POST', '/training/areas', ['name' => $name, 'responsible_id' => $responsible])->assertOk();
        $id = School::db()->table('org_areas')->where('tenant_id', $this->school->tenant)->where('name', $name)->value('id');
        foreach ($people as $person) {
            $this->school->call('POST', "/training/areas/$id/members", ['person_id' => $person])->assertOk();
        }

        return $id;
    };
    $this->assign = fn (string $course, array $change = []) => $this->school->call('POST', '/training/assignments', ['course_id' => $course, 'area_id' => null, 'required' => true, 'due_on' => '2027-03-31', 'renew_months' => 12, ...$change]);
    /** Como si lo hubiera terminado ahora. */
    $this->finish = function (array $course, string $person): void {
        School::asSystem(function ($db) use ($course, $person): void {
            $enrollment = $db->table('enrollments')->where('course_id', $course[0])->where('student_id', $person)->value('id');
            $db->table('enrollment_progress')->insert(['tenant_id' => $this->school->tenant, 'enrollment_id' => $enrollment, 'course_id' => $course[0], 'user_id' => $person, 'item_id' => $course[1], 'completed_at' => now()]);
        });
    };
    $this->notices = fn (string $person): array => array_map(fn (string $p): string => json_decode($p, true)['title'], School::db()->table('notifications')->where('user_id', $person)->orderBy('created_at')->orderBy('id')->pluck('payload')->all());
    $this->remind = fn () => dispatch_sync(new RemindTraining);
});

afterEach(fn () => Carbon::setTestNow());

it('asignar inscribe, avisa y cuenta quién está al día', function (): void {
    $course = ($this->course)();
    ($this->assign)($course[0])->assertCreated()->assertJsonPath('data.0.total', 2)->assertJsonPath('data.0.ok', 0)->assertJsonPath('data.0.course', 'Trabajo en altura')->assertJsonPath('data.0.area', null)->assertJsonPath('data.0.late', false);
    expect(($this->notices)($this->ana))->toContain('Te toca el curso «Trabajo en altura»');
    ($this->finish)($course, $this->ana);
    $this->school->call('GET', '/training/assignments')->assertJsonPath('data.0.ok', 1);
    // Un nombre que todavía no se publica no se muestra
    School::asSystem(fn ($db) => $db->table('courses')->where('id', $course[0])->update(['title' => 'En borrador']));
    $this->school->call('GET', '/training/assignments')->assertJsonPath('data.0.course', 'Trabajo en altura');
    ($this->as)('ana');
    $this->school->call('GET', '/training/mine')->assertJsonPath('data.courses.0.state', 'OK')->assertJsonPath('data.courses.0.valid_until', '2028-03-01')->assertJsonPath('data.courses.0.can_renew', false);
    ($this->as)('beto');
    $this->school->call('GET', '/training/mine')->assertJsonPath('data.courses.0.state', 'PENDING')->assertJsonPath('data.courses.0.due_on', '2027-03-31')->assertJsonPath('data.courses.0.percent', 0);
    Carbon::setTestNow('2027-04-02 15:00:00');
    ($this->as)('beto');
    $this->school->call('GET', '/training/mine')->assertJsonPath('data.courses.0.state', 'LATE');
});

it('no asigna dos veces lo mismo, ni con una fecha pasada, ni un curso que nadie puede terminar', function (): void {
    $course = ($this->course)();
    $area = ($this->area)('Obra');
    ($this->assign)($course[0], ['due_on' => '2027-02-28'])->assertJsonValidationErrorFor('due_on');
    ($this->assign)(fake()->uuid())->assertJsonValidationErrorFor('course_id');
    $empty = ($this->course)('Opcional', ['rule' => ['required' => false]]);
    ($this->assign)($empty[0])->assertJsonValidationErrorFor('course_id');
    ($this->assign)($course[0])->assertCreated();
    ($this->assign)($course[0])->assertJsonValidationErrors(['course_id' => 'ya está asignado']);
    // Un área ya está dentro de «toda la empresa»
    ($this->assign)($course[0], ['area_id' => $area])->assertJsonValidationErrorFor('course_id');
});

it('solo toca a su área, y quien entra después tiene los mismos días', function (): void {
    $course = ($this->course)();
    $area = ($this->area)('Obra', [$this->ana]);
    ($this->assign)($course[0], ['area_id' => $area])->assertCreated()->assertJsonPath('data.0.total', 1)->assertJsonPath('data.0.area', 'Obra');
    ($this->as)('beto');
    $this->school->call('GET', '/training/mine')->assertJsonPath('data.courses', [])->assertJsonPath('data.area', null);

    Carbon::setTestNow('2027-04-10 15:00:00');
    ($this->as)('admin');
    $this->school->call('POST', "/training/areas/$area/members", ['list' => "beto@ejemplo.test\nnadie@ejemplo.test"])->assertOk()->assertJsonPath('added', 1)->assertJsonPath('unknown', ['nadie@ejemplo.test']);
    ($this->as)('beto');
    $this->school->call('GET', '/training/mine')->assertJsonPath('data.area', 'Obra')->assertJsonPath('data.courses.0.due_on', '2027-05-10')->assertJsonPath('data.courses.0.state', 'PENDING');
});

it('el cumplimiento sale solo de lo obligatorio, por área', function (): void {
    [$a, $b] = [($this->course)(), ($this->course)('Primeros auxilios')];
    $area = ($this->area)('Obra', [$this->ana], $this->jefe);
    ($this->assign)($a[0])->assertCreated();
    ($this->assign)($b[0], ['required' => false])->assertCreated();
    ($this->finish)($a, $this->ana);
    $this->school->call('GET', '/training/areas')->assertJsonPath('percent', 50)->assertJsonPath('missing', 1)->assertJsonPath('data.0.courses', [['id' => School::db()->table('org_assignments')->where('course_id', $a[0])->value('id'), 'course' => 'Trabajo en altura', 'ok' => 1, 'total' => 1]])
        ->assertJsonPath('data.0.responsible.id', $this->jefe)->assertJsonPath('rest.people', 1)->assertJsonPath('rest.courses.0.ok', 0);
    $rows = $this->school->call('GET', '/training/report')->assertOk()->json('data');
    expect($rows)->toHaveCount(4)->and($rows[0]['area'])->toBe('Obra');
    $this->school->call('POST', '/training/areas', ['name' => 'obra', 'responsible_id' => null])->assertJsonValidationErrorFor('name');
    $this->school->call('PUT', "/training/areas/$area", ['name' => 'Obras', 'responsible_id' => null])->assertJsonPath('data.0.name', 'Obras');
    $this->school->call('DELETE', "/training/areas/$area")->assertJsonPath('data', [])->assertJsonPath('rest.people', 2);
});

it('avisa 7 días antes y el mismo día, una sola vez, y al responsable si falta gente', function (): void {
    $course = ($this->course)();
    ($this->area)('Obra', [$this->ana, $this->beto], $this->jefe);
    ($this->assign)($course[0])->assertCreated();
    ($this->finish)($course, $this->beto);
    Carbon::setTestNow('2027-03-24 14:00:00');
    ($this->remind)();
    ($this->remind)();
    expect(($this->notices)($this->ana))->toBe(['Te toca el curso «Trabajo en altura»', 'Pronto vence el plazo de «Trabajo en altura»'])->and(($this->notices)($this->beto))->toHaveCount(1);
    Carbon::setTestNow('2027-03-31 14:00:00');
    ($this->remind)();
    expect(($this->notices)($this->ana))->toContain('Hoy vence el plazo de «Trabajo en altura»')->and(($this->notices)($this->jefe))->toBe(['En Obra falta 1 persona por terminar «Trabajo en altura»']);
});

it('se recuerda a mano una vez por día, solo a quienes les falta', function (): void {
    $course = ($this->course)();
    $id = ($this->assign)($course[0])->json('data.0.id');
    ($this->finish)($course, $this->beto);
    $this->school->call('POST', "/training/assignments/$id/remind")->assertOk()->assertJsonPath('data.0.reminded_today', true);
    $this->school->call('POST', "/training/assignments/$id/remind")->assertOk();
    expect(($this->notices)($this->ana))->toBe(['Te toca el curso «Trabajo en altura»', 'Te falta terminar «Trabajo en altura»'])->and(($this->notices)($this->beto))->toHaveCount(1);
    // Al quitarla nadie sale del curso
    $this->school->call('DELETE', "/training/assignments/$id")->assertJsonPath('data', []);
    expect(School::db()->table('enrollments')->where('course_id', $course[0])->where('status', 'ACTIVE')->count())->toBe(2);
});

it('se renueva antes de vencer, y lo anterior vale hasta su fecha', function (): void {
    $course = ($this->course)();
    ($this->assign)($course[0])->assertCreated();
    ($this->finish)($course, $this->ana);
    ($this->as)('ana');
    $this->school->call('POST', "/training/mine/{$course[0]}/renew")->assertNotFound();
    Carbon::setTestNow('2028-02-10 15:00:00');
    ($this->as)('ana');
    $this->school->call('GET', '/training/mine')->assertJsonPath('data.courses.0.can_renew', true);
    $this->school->call('POST', "/training/mine/{$course[0]}/renew")->assertOk()->assertJsonPath('data.courses.0.percent', 0)->assertJsonPath('data.courses.0.state', 'OK')->assertJsonPath('data.courses.0.can_renew', false);
    Carbon::setTestNow('2028-03-05 15:00:00');
    ($this->as)('ana');
    $this->school->call('GET', '/training/mine')->assertJsonPath('data.courses.0.state', 'LATE');
    ($this->finish)($course, $this->ana);
    $this->school->call('GET', '/training/mine')->assertJsonPath('data.courses.0.state', 'OK')->assertJsonPath('data.courses.0.valid_until', '2029-03-05');
});

it('al renovar vuelve a tener intentos en sus cuestionarios', function (): void {
    ($this->as)('jefe');
    $bank = $this->school->call('GET', '/bank')->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'Obra', 'title' => 'Altura'])->json('topic_id');
    $question = $this->school->call('POST', "/banks/$bank/questions", question($topic, 'tf'))->assertCreated()->json('data.id');
    ($this->as)('admin');
    $course = ($this->course)('Altura', ['type' => 'QUIZ', 'title' => 'Prueba', 'graded' => ['questions' => [['id' => $question, 'points' => 1]], 'minutes' => null, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END']]);
    ($this->assign)($course[0])->assertCreated();
    ($this->as)('ana');
    $quiz = "/learn/courses/{$course[0]}/quizzes/{$course[1]}";
    $attempt = $this->school->call('POST', "$quiz/attempts")->assertOk()->json('data.id');
    $this->school->call('POST', "/quiz-attempts/$attempt/finish")->assertNoContent();
    $this->school->call('POST', "$quiz/attempts")->assertConflict();
    Carbon::setTestNow('2028-02-20 15:00:00');
    ($this->as)('ana');
    $this->school->call('POST', "/training/mine/{$course[0]}/renew")->assertOk();
    $this->school->call('GET', $quiz)->assertJsonPath('data.attempts_left', 1);
    $this->school->call('POST', "$quiz/attempts")->assertOk();
});

it('solo la lleva quien administra, y con la opción apagada no se pide nada', function (): void {
    $course = ($this->course)();
    ($this->assign)($course[0])->assertCreated();
    foreach (['jefe', 'ana'] as $who) {
        ($this->as)($who);
        $this->school->call('GET', '/training/assignments')->assertForbidden();
        $this->school->call('GET', '/training/areas')->assertForbidden();
        $this->school->call('GET', '/training/report')->assertForbidden();
    }
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'SCHOOL']);
    $this->school->call('GET', '/training/mine')->assertJsonPath('data.courses', []);
    $before = count(($this->notices)($this->ana));
    Carbon::setTestNow('2027-03-31 14:00:00');
    ($this->remind)();
    expect(($this->notices)($this->ana))->toHaveCount($before);
});

it('sin inscribirse no hay nada que contar', function (): void {
    $course = ($this->course)();
    expect(app(CourseCompletion::class)->canBeFinished(fake()->uuid()))->toBeFalse();
    $this->school->call('GET', '/training/areas')->assertJsonPath('percent', null)->assertJsonPath('missing', 0);
});
