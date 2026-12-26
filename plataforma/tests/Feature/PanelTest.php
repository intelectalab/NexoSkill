<?php

declare(strict_types=1);

use App\Modules\Identity\Application\ForgetVisits;
use App\Shared\Outbox\DeliverOutbox;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    Cache::flush();
    $this->travelTo('2026-12-21 15:00:00'); // lunes, 10:00 en Lima
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ajeno' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT', 'fuera' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    /** Entra y abre su inicio, que es cuando se anota la hora. */
    $this->visit = function (string $who): void {
        ($this->as)($who);
        $this->school->call('GET', '/learn/courses')->assertOk();
    };
    $this->open = function (string $title, array $students): string {
        $course = $this->school->call('POST', '/courses', ['title' => $title])->json('data');
        foreach ([1, 2, 3] as $n) {
            $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => "Parte $n", 'type' => 'TEXT', 'text' => 'x'])->assertCreated();
        }
        $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => $students]);
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

        return $course['id'];
    };
    ($this->as)('ajeno');
    $this->other = ($this->open)('Ajeno', [$this->fuera]);
    ($this->as)('docente');
    $this->course = ($this->open)('Circuitos', [$this->ana, $this->beto]);
    $this->panel = fn (): array => $this->school->call('GET', '/panel')->assertOk()->json('data');
    $this->visits = fn (int $days = 7): array => $this->school->call('GET', "/panel/visits?days=$days")->assertOk()->json('data');
});

it('resume solo los cursos de quien mira, y en riesgo está quien junta dos motivos', function (): void {
    $panel = ($this->panel)();
    expect($panel['students'])->toBe(2)->and($panel['risk'])->toBe(0)->and($panel['questions'])->toBe(0)
        ->and($panel['courses'])->toHaveCount(1)->and($panel['courses'][0])->toMatchArray(['title' => 'Circuitos', 'students' => 2, 'progress' => 0, 'graded' => 0, 'passing' => 0]);

    $this->travel(12)->days();
    ($this->as)('beto');
    ($this->as)('docente');
    $panel = ($this->panel)();
    // Ana no entra y no avanza: dos motivos. Beto entró hoy: solo uno.
    expect($panel['risk'])->toBe(1)->and($panel['help'][0])->toMatchArray(['id' => $this->ana, 'reasons' => ['AWAY', 'BEHIND'], 'days' => null, 'reminded' => false])
        ->and($panel['help'][0]['course']['id'])->toBe($this->course);

    // En riesgo en dos cursos: una sola persona, un renglón por curso
    $second = ($this->open)('Redes', [$this->ana]);
    School::db()->table('enrollments')->where('course_id', $second)->update(['enrolled_at' => now()->subDays(12)]);
    $panel = ($this->panel)();
    expect($panel['risk'])->toBe(1)->and($panel['help'])->toHaveCount(2)->and($panel['students'])->toBe(2);
});

it('cuenta a qué hora entran sus alumnos, en la hora de la institución', function (): void {
    ($this->visit)('ana');
    ($this->visit)('fuera');
    ($this->as)('docente');
    expect(($this->visits)())->toBe([['weekday' => 1, 'slot' => 1, 'visits' => 1]]);

    // Una hora después cae en otro tramo; dentro del mismo no se cuenta dos veces
    $this->travel(1)->hours();
    ($this->visit)('ana');
    $this->travel(30)->minutes();
    ($this->visit)('ana');
    // El martes a las 2 de la mañana es de noche, aunque en Londres sean las 7
    $this->travelTo('2026-12-22 07:00:00');
    ($this->visit)('ana');
    ($this->as)('docente');
    expect(collect(($this->visits)())->sortBy(['weekday', 'slot'])->values()->all())->toBe([
        ['weekday' => 1, 'slot' => 1, 'visits' => 1], ['weekday' => 1, 'slot' => 2, 'visits' => 1], ['weekday' => 2, 'slot' => -1, 'visits' => 1],
    ]);

    $this->travel(10)->days();
    ($this->as)('docente');
    expect(($this->visits)())->toBe([])->and(($this->visits)(30))->toHaveCount(3);
    $this->school->call('GET', '/panel/visits?days=5')->assertStatus(422);
});

it('olvida las entradas de hace más de seis meses', function (): void {
    ($this->visit)('ana');
    $left = fn (): int => School::db()->table('visit_hours')->where('user_id', $this->ana)->count();
    $this->travel(100)->days();
    (new ForgetVisits)->handle(app(TenantContext::class));
    expect($left())->toBe(1);
    $this->travel(90)->days();
    (new ForgetVisits)->handle(app(TenantContext::class));
    expect($left())->toBe(0);
});

it('recuerda el curso a un alumno una vez por semana, y solo a los suyos', function (): void {
    $remind = fn (string $student, string $course) => $this->school->call('POST', "/follow-up/$student/remind", ['course_id' => $course]);
    $got = fn (): int => School::db()->table('notifications')->where('user_id', $this->ana)->where('template_code', 'REMINDER')->count();
    $remind($this->ana, $this->course)->assertNoContent();
    $remind($this->ana, $this->course)->assertNoContent();
    expect($got())->toBe(1);
    $remind($this->fuera, $this->course)->assertNotFound();
    $remind($this->fuera, $this->other)->assertNotFound();

    $this->travel(8)->days();
    ($this->as)('docente');
    $remind($this->ana, $this->course)->assertNoContent();
    expect($got())->toBe(2);
    app()->call([new DeliverOutbox, 'handle']);

    ($this->as)('ana');
    expect($this->school->call('GET', '/notices')->assertOk()->json('data.items.0'))->toMatchArray(['kind' => 'REMINDER', 'path' => "/cursos/{$this->course}"]);
    $remind($this->beto, $this->course)->assertForbidden();
});

it('busca a sus alumnos sin fijarse en tildes, y abre la ficha de uno', function (): void {
    School::db()->table('users')->where('id', $this->ana)->update(['first_name' => 'Óscar', 'last_name' => 'Vera']);
    $find = fn (string $q): array => array_column($this->school->call('GET', '/follow-up/people?q='.urlencode($q))->assertOk()->json('data'), 'id');
    expect($find('oscar'))->toBe([$this->ana])->and($find('BETO@'))->toBe([$this->beto])->and($find('fuera@'))->toBe([]);
    $this->school->call('GET', '/follow-up/people?q=a')->assertStatus(422);

    expect($this->school->call('GET', "/follow-up?filter=ALL&student={$this->ana}")->assertOk()->json('data.people'))->toHaveCount(1);
    $this->school->call('GET', "/follow-up?filter=ALL&student={$this->fuera}")->assertNotFound();
});

it('cada quien ordena su panel, y puede volver al de siempre', function (): void {
    $mine = [['id' => 'help', 'on' => true], ['id' => 'visits', 'on' => false]];
    expect($this->school->call('GET', '/panel/layout')->assertOk()->json('data'))->toBeNull()
        ->and($this->school->call('PUT', '/panel/layout', ['blocks' => $mine])->assertOk()->json('data'))->toBe($mine);
    ($this->as)('ajeno');
    expect($this->school->call('GET', '/panel/layout')->json('data'))->toBeNull();
    $this->school->call('PUT', '/panel/layout', ['blocks' => [['id' => 'otra', 'on' => true]]])->assertStatus(422);
    ($this->as)('docente');
    expect($this->school->call('PUT', '/panel/layout', ['blocks' => null])->assertOk()->json('data'))->toBeNull();
    ($this->as)('ana');
    $this->school->call('GET', '/panel')->assertForbidden();
});
