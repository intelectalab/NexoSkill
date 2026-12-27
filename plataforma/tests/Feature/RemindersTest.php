<?php

declare(strict_types=1);

use App\Modules\Notices\Application\RemindDeadlines;
use App\Modules\Notices\Application\RemindStudents;
use App\Modules\Notices\Mail\Notice;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

/** Lunes 21 de diciembre de 2026, 10 de la mañana en Lima. */
beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2026-12-21 15:00:00');
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'admin' => 'COORDINATOR', 'mama' => 'PARENT', 'ana' => 'STUDENT', 'beto' => 'STUDENT', 'carla' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $this->$name)->update(['first_name' => ucfirst($name)]));
    }
    School::$audio = $this->school->file($this->docente);
    School::$image = $this->school->picture($this->docente);
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->quiz = function (int $many, array $rule, array $graded = [], array $course = []): array {
        ($this->as)('docente');
        $bank = $this->school->call('GET', '/bank')->json('data.id');
        $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'Física '.Str::random(4), 'title' => 'Cinemática'])->json('topic_id');
        $made = $this->school->call('POST', '/courses', ['title' => 'Física I', ...$course])->json('data');
        $questions = array_map(fn (): array => ['id' => $this->school->call('POST', "/banks/$bank/questions", question($topic, 'single'))->assertCreated()->json('data.id'), 'points' => 2], range(1, $many));
        $data = $this->school->call('POST', "/courses/{$made['id']}/items", ['section_id' => $made['sections'][0]['id'], 'type' => 'QUIZ', 'title' => 'Parcial', 'rule' => $rule,
            'graded' => ['questions' => $questions, 'minutes' => null, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END', ...$graded]])->assertCreated()->json('data');
        $this->school->call('POST', "/courses/{$made['id']}/participants", ['student_ids' => [$this->ana, $this->beto]]);
        $this->school->call('POST', "/courses/{$made['id']}/publish")->assertOk();

        return [$made['id'], $data['sections'][0]['items'][0]['id']];
    };
    $this->start = fn (array $at): array => $this->school->call('POST', "/learn/courses/{$at[0]}/quizzes/{$at[1]}/attempts")->assertOk()->json('data');
    $this->answer = fn (array $attempt, int $n): mixed => $this->school->call('PUT', "/quiz-attempts/{$attempt['id']}/questions/{$attempt['questions'][$n]['id']}", ['response' => ['selected' => $attempt['questions'][$n]['prompt']['options'][0]['id']]])->assertSuccessful();
    /** @return list<array{title: string, body: string, action: string|null, severity: string, path: string}> desde la última vez que se miró */
    $this->seen = [];
    $this->new = function (string $who): array {
        $all = School::db()->table('notifications')->where('user_id', $this->$who)->orderBy('created_at')->get()->reject(fn (object $n): bool => in_array($n->id, $this->seen, true));
        array_push($this->seen, ...$all->pluck('id')->all());

        return $all->map(fn (object $n): array => [...array_diff_key(json_decode($n->payload, true), ['covers' => 1, 'mailed' => 1]), 'severity' => $n->severity, 'path' => $n->action_path])->values()->all();
    };
    $this->run = function (?string $at = null): void {
        $at === null || $this->travelTo($at);
        dispatch_sync(new RemindDeadlines);
    };
    $this->clean = function (): void {
        foreach (['ana', 'beto', 'carla', 'docente', 'mama'] as $who) {
            ($this->new)($who);
        }
        Mail::fake();
    };
    $this->mails = fn (string $who): int => Mail::sent(Notice::class, fn (Notice $m): bool => $m->hasTo("$who@ejemplo.test") && str_contains($m->url, $this->school->slug))->count();
});

it('avisa tres días antes a quien no empezó, un día antes a quien no entregó y dos horas antes a quien no envió', function (): void {
    $at = ($this->quiz)(3, ['closes_at' => '2026-12-24T17:00:00Z']);      // jueves a mediodía
    ($this->as)('beto');
    ($this->answer)(($this->start)($at), 0);
    ($this->clean)();
    ($this->run)();
    expect(($this->new)('ana'))->toBe([]);        // la hora de los tres días es a mediodía
    ($this->run)('2026-12-21 17:05:00');
    ($this->run)();
    expect(($this->new)('ana'))->toEqual([['title' => '«Parcial»: se cierra el jueves a las 12:00', 'body' => 'Es de Física I, tiene 3 preguntas y todavía no lo empiezas.', 'action' => 'Empezar', 'severity' => 'INFO', 'path' => "/cursos/{$at[0]}/{$at[1]}"]])
        ->and(($this->new)('beto'))->toBe([])->and(($this->mails)('ana'))->toBe(1);

    ($this->run)('2026-12-23 17:05:00');
    expect(array_column(($this->new)('ana'), 'title', 'severity'))->toBe(['WARNING' => '«Parcial»: se cierra mañana a las 12:00'])
        ->and(($this->new)('beto')[0])->toMatchArray(['body' => 'Llevas 1 de 3 preguntas en Física I. Te faltan 2.', 'action' => 'Continuar']);
    expect(($this->mails)('beto'))->toBe(1);

    ($this->run)('2026-12-24 15:05:00');
    ($this->run)('2026-12-24 15:20:00');
    expect(($this->new)('ana'))->toBe([])->and(array_column(($this->new)('beto'), 'severity', 'title'))->toBe(['«Parcial»: se cierra hoy a las 12:00' => 'URGENT'])->and(($this->mails)('beto'))->toBe(1);
});

it('si cambia la fecha avisa de nuevo; si ya entregó, no; y con más plazo, según el suyo', function (): void {
    $at = ($this->quiz)(1, ['closes_at' => '2026-12-22T17:00:00Z']);
    ($this->as)('beto');
    $this->school->call('POST', '/quiz-attempts/'.($this->start)($at)['id'].'/finish')->assertSuccessful();
    ($this->as)('docente');
    ($this->clean)();
    $this->school->call('PUT', "/courses/{$at[0]}/exams/{$at[1]}/exceptions", ['student_ids' => [$this->ana], 'extra_percent' => 0, 'extra_attempts' => 1, 'closes_at' => '2026-12-28T17:00:00Z', 'reason' => 'Está en el hospital'])->assertSuccessful();
    $told = ($this->new)('ana');
    expect($told)->toHaveCount(1)->and($told[0])->toMatchArray(['title' => 'Tienes otra fecha para «Parcial»', 'body' => 'Antes: martes 22 de diciembre a las 12:00. Ahora se cierra el lunes 28 de diciembre a las 12:00. Tienes 1 intento más.'])
        ->and(json_encode($told))->not->toContain('hospital');
    ($this->run)('2026-12-21 17:05:00');
    expect(($this->new)('ana'))->toBe([])->and(($this->new)('beto'))->toBe([]);
    ($this->run)('2026-12-27 17:05:00');
    expect(($this->new)('ana')[0]['title'])->toBe('«Parcial»: se cierra mañana a las 12:00');
});

it('al abrirse un examen dice hasta cuándo, cuánto dura y cuántos intentos, y no lo repite si cierra ese día', function (): void {
    $at = ($this->quiz)(1, ['opens_at' => '2026-12-21T16:00:00Z', 'closes_at' => '2026-12-21T23:00:00Z'], ['minutes' => 60, 'attempts' => 2]);
    ($this->clean)();
    ($this->run)();
    expect(($this->new)('ana'))->toBe([]);        // todavía no se abre: no hay nada que hacer
    ($this->run)('2026-12-21 16:05:00');
    ($this->run)('2026-12-21 16:20:00');
    expect(($this->new)('ana'))->toEqual([['title' => 'Ya se abrió «Parcial»', 'body' => 'Es de Física I. Se cierra el lunes 21 de diciembre a las 18:00. Tienes 60 minutos y 2 intentos.', 'action' => 'Verlo', 'severity' => 'INFO', 'path' => "/cursos/{$at[0]}/{$at[1]}"]]);
});

it('en primaria también se entera su familia; en kinder, solo ella', function (): void {
    School::asSystem(fn ($db) => $db->table('guardian_links')->insert(['tenant_id' => $this->school->tenant, 'guardian_user_id' => $this->mama, 'student_user_id' => $this->ana, 'relationship' => 'TUTOR', 'verified_at' => now()]));
    $at = ($this->quiz)(2, ['closes_at' => '2026-12-22T17:00:00Z']);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'PRIMARY']);
    ($this->clean)();
    ($this->run)('2026-12-21 17:05:00');
    expect(($this->new)('mama')[0])->toEqual(['title' => '«Parcial», de Ana: se cierra mañana a las 12:00', 'body' => 'Es de Física I, tiene 2 preguntas y todavía no lo empieza.', 'action' => 'Ver cómo va', 'severity' => 'WARNING', 'path' => '/'])
        ->and(($this->new)('ana'))->toHaveCount(1);

    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'KINDER']);
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Colores'])->json('data');
    $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => 'Dibujo', 'type' => 'TASK', 'graded' => ['text' => 'Dibuja', 'due_at' => '2026-12-23T17:00:00Z', 'late' => 'NO', 'penalty' => null, 'allow_text' => true, 'allow_file' => false, 'types' => ['PDF'], 'max_files' => 1, 'max_mb' => 5, 'criteria' => []]])->assertCreated();
    $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$this->ana]]);
    $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
    ($this->clean)();
    ($this->run)('2026-12-22 17:05:00');
    expect(array_column(($this->new)('mama'), 'title'))->toBe(['«Dibujo», de Ana: se cierra mañana a las 12:00'])->and(($this->new)('ana'))->toBe([]);
});

it('el docente sabe cuántos faltan antes del cierre, y cómo salió después', function (): void {
    $at = ($this->quiz)(1, ['closes_at' => '2026-12-22T17:00:00Z']);
    ($this->as)('beto');
    $attempt = ($this->start)($at);
    $right = collect($attempt['questions'][0]['prompt']['options'])->firstWhere('text', 'Lima')['id'];
    $this->school->call('PUT', "/quiz-attempts/{$attempt['id']}/questions/{$attempt['questions'][0]['id']}", ['response' => ['selected' => $right]])->assertSuccessful();
    $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertSuccessful();
    ($this->clean)();
    ($this->run)('2026-12-21 17:05:00');
    ($this->run)('2026-12-21 17:20:00');
    expect(($this->new)('docente'))->toEqual([['title' => '«Parcial» se cierra mañana a las 12:00', 'body' => 'Es de Física I. 1 de 2 ya entregó. 1 no lo ha empezado.', 'action' => 'Escribirles o dar más plazo', 'severity' => 'INFO', 'path' => "/cursos/{$at[0]}/{$at[1]}"]]);
    ($this->run)('2026-12-22 17:10:00');
    ($this->run)('2026-12-22 17:25:00');
    expect(($this->new)('docente'))->toHaveCount(1)->sequence(fn ($n) => $n->toMatchArray(['title' => 'Cerró «Parcial»', 'body' => 'Es de Física I. 1 de 2 ya entregó. Promedio: 20 de 20.', 'action' => 'Ver resultados']))
        ->and(($this->mails)('docente'))->toBe(0);
});

it('el lunes el docente ve qué espera y quién necesita atención, con su razón', function (): void {
    ($this->quiz)(1, []);
    School::asSystem(function ($db): void {
        $db->table('enrollments')->whereIn('student_id', [$this->ana, $this->beto])->update(['enrolled_at' => '2026-12-01 15:00:00']);
        $db->table('users')->where('id', $this->ana)->update(['last_seen_at' => '2027-01-03 15:00:00']);
        $db->table('users')->where('id', $this->beto)->update(['last_seen_at' => '2026-12-16 15:00:00']);
    });
    ($this->clean)();
    ($this->run)('2027-01-03 15:00:00');         // domingo
    expect(($this->new)('docente'))->toBe([]);
    ($this->run)('2027-01-04 13:05:00');
    ($this->run)('2027-01-04 13:20:00');
    $told = ($this->new)('docente');
    expect($told)->toHaveCount(1)->and($told[0]['title'])->toBe('2 personas necesitan tu atención')->and($told[0]['body'])->toStartWith('Beto Prueba, en Física I: no entra hace 19 días y lleva 0 % del curso.')->and($told[0]['path'])->toBe('/alumnos')
        ->and(($this->new)('ana'))->toBe([]);
});

it('a quien dejó un curso a su ritmo le dice con qué seguir, una sola vez', function (): void {
    $at = ($this->quiz)(1, [], [], []);
    ($this->as)('docente');
    $this->school->call('PUT', "/courses/{$at[0]}", ['mode' => 'SELF'])->assertOk();
    School::asSystem(fn ($db) => $db->table('users')->where('id', $this->ana)->update(['last_seen_at' => '2026-12-21 15:00:00']));
    School::asSystem(fn ($db) => $db->table('users')->where('id', $this->beto)->update(['last_seen_at' => '2026-12-27 15:00:00']));
    ($this->clean)();
    foreach (['2026-12-27', '2026-12-28', '2026-12-29', '2027-01-05'] as $day) {
        $this->travelTo("$day 13:30:00");
        dispatch_sync(new RemindStudents);
    }
    expect(($this->new)('ana'))->toEqual([['title' => 'Sigue con «Física I»', 'body' => 'Todavía no empiezas. Lo que sigue es «Parcial».', 'action' => 'Empezar', 'severity' => 'INFO', 'path' => "/cursos/{$at[0]}/{$at[1]}"]]);
});

it('la institución elige los momentos y el docente puede apagarlos en su curso', function (): void {
    $at = ($this->quiz)(1, ['closes_at' => '2026-12-23T17:00:00Z']);
    $save = fn (array $over = []) => $this->school->call('PUT', '/reminders', ['hours' => [48], 'due' => true, 'path' => true, 'teacher' => false, 'week' => true, ...$over]);
    $save()->assertForbidden();
    $this->school->call('GET', "/courses/{$at[0]}/reminders")->assertOk()->assertExactJson(['data' => ['on' => true, 'institution' => true]]);
    ($this->as)('admin');
    $save(['hours' => []])->assertUnprocessable();
    $save(['hours' => [5]])->assertUnprocessable();
    $save()->assertOk()->assertExactJson(['data' => ['hours' => [48], 'due' => true, 'path' => true, 'teacher' => false, 'week' => true]]);
    ($this->clean)();
    ($this->run)('2026-12-21 17:05:00');
    expect(($this->new)('ana'))->toHaveCount(1);
    ($this->run)('2026-12-22 17:05:00');
    expect(($this->new)('ana'))->toBe([])->and(($this->new)('docente'))->toBe([]);

    ($this->as)('docente');
    $other = ($this->quiz)(1, ['closes_at' => '2026-12-24T17:00:00Z']);
    $this->school->call('PUT', "/courses/{$other[0]}/reminders", ['on' => false])->assertOk()->assertJsonPath('data.on', false);
    ($this->clean)();
    ($this->run)('2026-12-22 17:20:00');
    expect(($this->new)('beto'))->toBe([]);
    $this->school->call('PUT', "/courses/{$other[0]}/reminders", ['on' => true])->assertOk()->assertJsonPath('data.on', true);
    ($this->run)('2026-12-22 17:35:00');
    expect(($this->new)('beto'))->toHaveCount(1);
    ($this->as)('ana');
    $this->school->call('GET', "/courses/{$at[0]}/reminders")->assertForbidden();
    // Lo que se guarda para no repetir no llega a la persona
    expect($this->school->call('GET', '/notices')->json('data.items.0'))->not->toHaveKeys(['covers', 'mailed'])->toHaveKeys(['action', 'severity']);
});
