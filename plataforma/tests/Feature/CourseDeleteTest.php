<?php

declare(strict_types=1);

use App\Modules\Practice\Application\ErrorNotebook;
use App\Modules\Practice\Domain\Answer;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use OpenSpout\Reader\XLSX\Reader;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'otro' => 'TEACHER', 'ana' => 'STUDENT', 'admin' => 'COORDINATOR'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Álgebra'])->json('data');
    $this->course = $course['id'];
    $bank = $this->school->call('GET', "/courses/{$this->course}/bank")->assertOk()->json('data.id');
    $this->topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'Números', 'title' => 'Fracciones'])->assertCreated()->json('topic_id');
    $question = $this->school->call('POST', "/banks/$bank/questions", question($this->topic))->assertCreated()->json('data.id');
    $this->task = $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'TASK', 'title' => 'Ensayo', 'graded' => ['text' => 'Escribe un ensayo', 'due_at' => null, 'late' => 'NO', 'penalty' => null, 'allow_text' => true, 'allow_file' => false, 'types' => [], 'max_files' => 1, 'max_mb' => 5, 'criteria' => []]])->assertCreated()->json('data.sections.0.items.0.id');
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana]])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $this->question = $question;
    $this->has = fn (string $table): int => School::db()->table($table)->where('course_id', $this->course)->count();
});

it('elimina el curso con sus entregas y notas, y sus preguntas pasan al banco general', function (): void {
    ($this->as)('ana');
    $this->school->call('PUT', "/learn/courses/{$this->course}/tasks/{$this->task}", ['text' => 'Mi ensayo', 'file_ids' => [], 'submit' => true])->assertSuccessful();
    ($this->as)('docente');
    $this->school->call('PUT', "/courses/{$this->course}/grades/{$this->ana}/{$this->task}", ['grade' => '15', 'reason' => 'Lo rindió en clase'])->assertSuccessful();
    ($this->as)('otro');
    $this->school->call('DELETE', "/courses/{$this->course}")->assertForbidden();
    ($this->as)('docente');
    expect(($this->has)('task_submissions'))->toBe(1);
    $this->school->call('DELETE', "/courses/{$this->course}")->assertNoContent();
    expect(($this->has)('enrollments'))->toBe(0)->and(($this->has)('task_submissions'))->toBe(0)->and(School::db()->table('courses')->where('id', $this->course)->exists())->toBeFalse()
        ->and(School::db()->table('questions')->where('id', $this->question)->exists())->toBeTrue()
        ->and(School::db()->table('skills')->where('id', $this->topic)->value('unit_title'))->toBe('Álgebra')
        // «Números» queda dentro de una categoría con el nombre del curso
        ->and(collect($this->school->call('GET', '/bank')->json('data.topics'))->firstWhere('id', $this->topic)['path'])->toBe('Álgebra › Números › Fracciones');
    $this->school->call('DELETE', "/courses/{$this->course}")->assertNotFound();
});

it('también con respuestas falladas, un cuestionario del banco del curso y un simulacro', function (): void {
    $wrong = fn (array $prompt): array => ['response' => ['selected' => collect($prompt['options'])->first(fn (array $o): bool => $o['text'] !== 'Lima')['id']]];
    $bank = $this->school->call('GET', '/bank')->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'U', 'title' => 'T'])->json('topic_id');
    $general = $this->school->call('POST', "/banks/$bank/questions", question($topic))->assertCreated()->json('data.id');
    [$course, $item] = activity($this->school, [$general], $this->ana);
    $this->school->call('PUT', "/courses/{$this->course}", ['mode' => 'MOCKS'])->assertOk();
    $area = ['name' => 'Todo', 'topics' => [$this->topic], 'level' => 'ANY', 'count' => 1, 'points' => 4, 'questions' => []];
    $mock = $this->school->call('POST', '/mocks', ['title' => 'Admisión', 'instructions' => '', 'course_id' => $this->course, 'penalty' => 0, 'pass' => null, 'minutes' => 30, 'attempts' => 1, 'opens_at' => null, 'closes_at' => null, 'answers' => 'END', 'show_rank' => true, 'areas' => [$area], 'publish' => true])->assertCreated()->json('data.mocks.0.id');
    ($this->as)('ana');
    $attempt = $this->school->call('POST', "/mocks/$mock/attempts")->assertOk()->json('data.id');
    $q = $this->school->call('GET', "/mock-attempts/$attempt")->assertOk()->json('data.attempt.questions.0');
    $this->school->call('PUT', "/quiz-attempts/$attempt/questions/{$q['id']}", $wrong($q['prompt']))->assertOk();
    $this->school->call('POST', "/quiz-attempts/$attempt/finish")->assertNoContent();
    expect(School::db()->table('submissions')->where('mock_exam_id', $mock)->count())->toBe(1);

    ($this->as)('docente');
    $this->school->call('DELETE', "/courses/{$this->course}")->assertNoContent();
    expect(School::db()->table('submissions')->where('user_id', $this->ana)->count())->toBe(0)->and(School::db()->table('mock_exams')->where('id', $mock)->exists())->toBeFalse();
    // Lo que falló en una actividad sale también de su cuaderno de errores
    ($this->as)('ana');
    $q = $this->school->call('GET', "/learn/courses/$course/items/$item")->assertOk()->json('data.content.activity.questions.0');
    $this->school->call('POST', "/learn/courses/$course/items/$item/questions/{$q['id']}", ['key' => (string) Str::uuid(), ...$wrong($q['prompt'])])->assertSuccessful();
    // Como lo anota la práctica al fallar
    app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate(fn () => app(ErrorNotebook::class)->record($this->ana, $general, (string) DB::table('submission_items')->whereIn('submission_id', DB::table('submissions')->where('course_id', $course)->select('id'))->value('id'), Answer::Wrong)));
    expect(School::db()->table('error_notebook_entries')->where('user_id', $this->ana)->count())->toBe(1);
    ($this->as)('docente');
    $this->school->call('DELETE', "/courses/$course")->assertNoContent();
    expect(School::db()->table('questions')->where('id', $general)->exists())->toBeTrue()->and(School::db()->table('error_notebook_entries')->where('user_id', $this->ana)->count())->toBe(0)->and(School::db()->table('submissions')->where('user_id', $this->ana)->count())->toBe(0);
});

it('lo vendido o certificado no se elimina', function (): void {
    School::asSystem(fn ($db) => $db->table('certificates')->insert(['tenant_id' => $this->school->tenant, 'course_id' => $this->course, 'student_id' => $this->ana, 'code' => 'AAAA-BBBB-CCCC', 'student_name' => 'Ana', 'course_title' => 'Álgebra', 'institution_name' => 'x']));
    $this->school->call('DELETE', "/courses/{$this->course}")->assertJsonValidationErrorFor('course');
    expect(($this->has)('enrollments'))->toBe(1);

    ($this->as)('admin');
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => json_encode(['off' => []])]);
    $sold = $this->school->call('POST', '/courses', ['title' => 'Vendido'])->json('data');
    $this->school->call('POST', "/courses/{$sold['id']}/items", ['section_id' => $sold['sections'][0]['id'], 'type' => 'TEXT', 'title' => 'x', 'text' => 'y'])->assertCreated();
    $this->school->call('POST', "/courses/{$sold['id']}/publish")->assertOk();
    $this->school->call('PUT', "/sales/offers/{$sold['id']}", ['price' => '100', 'listed' => true])->assertOk();
    $this->school->call('POST', '/sales', ['student_id' => $this->ana, 'product_id' => $sold['id'], 'bundle' => false, 'amount' => '100', 'method' => 'CASH'])->assertCreated();
    $this->school->call('DELETE', "/courses/{$sold['id']}")->assertJsonValidationErrorFor('course');
});

it('la administración descarga personas, cursos y notas', function (): void {
    $this->school->call('PUT', "/courses/{$this->course}/grades/{$this->ana}/{$this->task}", ['grade' => '15', 'reason' => 'Lo rindió en clase'])->assertSuccessful();
    School::asSystem(fn ($db) => $db->table('users')->where('id', $this->ana)->update(['first_name' => '=1+1']));
    $this->school->call('GET', '/institution/data')->assertForbidden();
    ($this->as)('admin');
    $file = $this->school->call('GET', '/institution/data')->assertOk()->baseResponse->getFile()->getPathname();
    $reader = new Reader;
    $reader->open($file);
    $sheets = [];
    foreach ($reader->getSheetIterator() as $sheet) {
        foreach ($sheet->getRowIterator() as $row) {
            $sheets[$sheet->getName()][] = $row->toArray();
        }
    }
    $reader->close();
    expect(array_keys($sheets))->toBe(['Personas', 'Cursos', 'Avance y promedio', 'Notas'])->and($sheets['Personas'])->toHaveCount(5)
        ->and($sheets['Cursos'][1][0])->toBe('Álgebra')->and($sheets['Cursos'][1][5])->toBe(1)
        ->and($sheets['Notas'][1][2])->toBe("'=1+1")->and($sheets['Notas'][1][4])->toBe('Ensayo')->and((string) $sheets['Notas'][1][5])->toBe('15');
});
