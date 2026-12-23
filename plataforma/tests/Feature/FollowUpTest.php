<?php

declare(strict_types=1);

use App\Modules\Notices\Mail\Notice;
use App\Shared\Outbox\DeliverOutbox;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2026-12-21 15:00:00');
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ajeno' => 'TEACHER', 'admin' => 'COORDINATOR', 'ana' => 'STUDENT', 'beto' => 'STUDENT', 'fuera' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');

    /** Un curso publicado de quien está en la sesión, con esos elementos y esos alumnos. */
    $this->open = function (array $items, array $students, string $title = 'Curso'): string {
        $course = $this->school->call('POST', '/courses', ['title' => $title])->json('data');
        foreach ($items as $n => $item) {
            $last = $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => "Elemento $n", 'type' => 'TEXT', 'text' => 'x', ...$item])->assertCreated();
        }
        $this->items = array_column($last->json('data.sections.0.items'), 'id');
        $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => $students]);
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

        return $course['id'];
    };
    $this->live = fn (string $at): array => ['type' => 'LIVE', 'shared' => ['text' => '', 'url' => 'https://meet.google.com/abc-defg-hij', 'starts_at' => $at, 'minutes' => 60, 'cancelled' => false]];
    $this->month = fn () => $this->school->call('GET', '/calendar?from=2026-12-01T00:00:00Z&to=2027-01-15T00:00:00Z')->assertOk();
    $this->notices = fn (string $of): array => School::db()->table('notifications')->where('user_id', $of)->orderBy('created_at')->get()->map(fn ($n): string => json_decode($n->payload)->title)->all();
});

// ----- Avance y riesgo -----

it('cada cifra coincide con la lista que la explica', function (): void {
    $people = [];
    for ($i = 0; $i < 6; $i++) {
        $people[] = $this->school->person(email: "p$i@ejemplo.test");
    }
    $one = ($this->open)([[], [], []], $people, 'Uno');
    $first = $this->items[0];
    ($this->open)([[]], array_slice($people, 0, 3), 'Dos');
    // Dos avanzan un tercio de «Uno»; el resto, nada
    foreach ([0, 1] as $i) {
        ($this->as)("p$i");
        $this->school->call('GET', "/learn/courses/$one/items/$first")->assertOk();
    }
    $this->travel(12)->days();
    ($this->as)('p0');
    ($this->as)('docente');

    foreach (['', "&course=$one"] as $scope) {
        $all = $this->school->call('GET', "/follow-up?filter=ALL$scope")->assertOk()->json('data');
        expect($all['counts']['ALL'])->toBe(6)->and($all['counts']['CALL'])->toBeGreaterThan(0);
        foreach ($all['counts'] as $filter => $count) {
            $list = $this->school->call('GET', "/follow-up?filter=$filter$scope")->json('data');
            expect($list['people'])->toHaveCount($count, $filter)->and($list['total'])->toBe($count);
            foreach ($list['people'] as $p) {
                expect($filter === 'ALL' || ($filter === 'CALL' ? $p['reasons'] !== [] : in_array($filter, $p['reasons'], true)))->toBeTrue();
            }
        }
        expect(array_column($all['courses'], 'students', 'title'))->toBe($scope === '' ? ['Uno' => 6, 'Dos' => 3] : ['Uno' => 6]);
    }
    // Quien entró hoy no está entre los que llevan días sin entrar
    expect(array_column($this->school->call('GET', '/follow-up?filter=AWAY')->json('data.people'), 'email'))->not->toContain('p0@ejemplo.test')->toHaveCount(5);

    // El informe del curso: la barra y los nombres
    $report = $this->school->call('GET', "/courses/$one/report")->assertOk()->assertJsonPath('data.students', 6)->assertJsonPath('data.drop.lost', 4)->json('data');
    foreach ($report['items'] as $item) {
        $names = $this->school->call('GET', "/courses/$one/report/{$item['id']}")->json('data');
        expect($names['done'])->toHaveCount($item['done'])->and($names['missing'])->toHaveCount(6 - $item['done']);
    }
    expect($report['items'][0]['percent'])->toBe(33);
});

it('un docente solo ve a sus alumnos', function (): void {
    $mine = ($this->open)([[]], [$this->ana], 'Mío');
    ($this->as)('ajeno');
    $other = ($this->open)([[]], [$this->beto], 'Ajeno');

    $names = fn (): array => array_column($this->school->call('GET', '/follow-up')->json('data.people'), 'email');
    expect($names())->toBe(['beto@ejemplo.test']);
    $this->school->call('GET', "/follow-up?course=$mine")->assertNotFound();
    $this->school->call('GET', "/courses/$mine/report")->assertForbidden();
    $this->school->call('GET', "/courses/$mine/attendance")->assertForbidden();
    ($this->as)('docente');
    expect($names())->toBe(['ana@ejemplo.test']);
    $this->school->call('GET', "/courses/$other/report")->assertForbidden();
    ($this->as)('admin');
    expect($names())->toHaveCount(2);
    ($this->as)('ana');
    $this->school->call('GET', '/follow-up')->assertForbidden();
});

it('recién matriculado o ya terminado no es alguien a quien llamar', function (): void {
    $course = ($this->open)([[]], [$this->ana, $this->beto]);
    $counts = fn (): array => $this->school->call('GET', '/follow-up')->json('data.counts');
    expect($counts()['CALL'])->toBe(0);
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/$course/items/{$this->items[0]}")->assertOk();
    $this->travel(20)->days();
    ($this->as)('docente');
    expect($counts())->toBe(['ALL' => 2, 'CALL' => 1, 'AWAY' => 1, 'BEHIND' => 1, 'FAILING' => 0]);
});

// ----- Calendario -----

it('el calendario junta plazos, clases y eventos, y sigue a lo que cambia en el curso', function (): void {
    $task = ['type' => 'TASK', 'graded' => ['text' => 'Escribe', 'due_at' => '2026-12-24T20:00:00Z', 'late' => 'NO', 'penalty' => null, 'allow_text' => true, 'allow_file' => false, 'types' => ['PDF'], 'max_files' => 1, 'max_mb' => 5, 'criteria' => []]];
    $course = ($this->open)([['rule' => ['opens_at' => '2026-12-22T10:00:00Z', 'closes_at' => '2026-12-30T10:00:00Z']], $task, ($this->live)('2026-12-23T15:00:00Z'), ['title' => 'Oculto', 'rule' => ['visible' => false, 'closes_at' => '2026-12-25T10:00:00Z']]], [$this->ana]);
    $this->school->call('POST', '/calendar/events', ['title' => 'Repaso', 'starts_at' => '2026-12-26T15:00:00Z', 'minutes' => 60, 'audience' => 'COURSE', 'course_id' => $course])->assertCreated();
    ($this->as)('ana');
    $this->school->call('POST', '/calendar/events', ['title' => 'Estudiar', 'starts_at' => '2026-12-22T09:00:00Z', 'minutes' => 30, 'audience' => 'PERSONAL'])->assertCreated();
    $seen = ($this->month)();
    expect(array_map(fn (array $e): string => "{$e['kind']} {$e['title']}", $seen->json('data')))
        ->toBe(['EVENT Estudiar', 'OPENS Elemento 0', 'CLASS Elemento 2', 'DUE Elemento 1', 'EVENT Repaso', 'CLOSES Elemento 0'])
        ->and(json_encode($seen->json()))->not->toContain('meet.google.com');

    // Otra persona no ve el evento personal, ni lo del curso si no está en él
    ($this->as)('fuera');
    ($this->month)()->assertJsonCount(0, 'data');
    foreach (['docente' => 5, 'admin' => 5, 'ajeno' => 0] as $who => $n) {
        ($this->as)($who);
        ($this->month)()->assertJsonCount($n, 'data')->assertJsonMissing(['title' => 'Estudiar']);
    }
});

it('cada quien pone eventos hasta donde le toca', function (): void {
    $course = ($this->open)([[]], [$this->ana]);
    $event = ['title' => 'x', 'starts_at' => '2026-12-26T15:00:00Z', 'minutes' => 60];
    $put = fn (array $more) => $this->school->call('POST', '/calendar/events', [...$event, ...$more]);
    $put(['audience' => 'ALL'])->assertForbidden();
    $put(['audience' => 'PERSONAL', 'url' => 'javascript:alert(1)'])->assertJsonValidationErrorFor('url');
    $put(['audience' => 'COURSE', 'course_id' => $course])->assertCreated();
    $id = ($this->month)()->json('data.0.event.id');
    ($this->as)('ajeno');
    $put(['audience' => 'COURSE', 'course_id' => $course])->assertForbidden();
    $this->school->call('DELETE', "/calendar/events/$id")->assertForbidden();
    ($this->as)('ana');
    $put(['audience' => 'COURSE', 'course_id' => $course])->assertForbidden();
    ($this->month)()->assertJsonPath('data.0.event.editable', false);
    ($this->as)('admin');
    $put(['audience' => 'ALL'])->assertCreated();
    $this->school->call('PUT', "/calendar/events/$id", [...$event, 'title' => 'Otro', 'audience' => 'COURSE', 'course_id' => $course])->assertOk();
    ($this->as)('fuera');
    ($this->month)()->assertJsonCount(1, 'data');
    $this->school->call('GET', '/calendar?from=2026-01-01&to=2026-12-01')->assertJsonValidationErrorFor('to');
});

// ----- Asistencia -----

it('la clase en vivo sugiere la asistencia y el docente la confirma', function (): void {
    $course = ($this->open)([($this->live)('2026-12-21T15:05:00Z')], [$this->ana, $this->beto, $this->fuera]);
    $class = $this->items[0];
    foreach (['ana' => 0, 'beto' => 20] as $who => $minutes) {
        $this->travel($minutes)->minutes();
        ($this->as)($who);
        $this->school->call('GET', "/courses/$course/class/$class/join")->assertRedirect();
        School::db()->table('class_session_joins')->where('user_id', $this->$who)->update(['first_joined_at' => now()]);   // la base no viaja en el tiempo
    }
    ($this->as)('docente');
    $this->school->call('GET', "/courses/$course/attendance")->assertJsonPath('data.classes.0.item_id', $class)->assertJsonCount(0, 'data.sheets');
    $blank = $this->school->call('GET', "/courses/$course/attendance/new?class=$class")->assertOk()->assertJsonPath('data.date', '2026-12-21')->json('data');
    expect(array_column($blank['students'], 'status', 'id'))->toEqual([$this->ana => 'PRESENT', $this->beto => 'LATE', $this->fuera => 'ABSENT']);

    $sheet = fn (string $reason): array => ['date' => '2026-12-21', 'title' => 'Clase', 'item_id' => $class, 'marks' => [['student_id' => $this->ana, 'status' => 'PRESENT'], ['student_id' => $this->beto, 'status' => 'LATE'], ['student_id' => $this->fuera, 'status' => 'EXCUSED', 'reason' => $reason]]];
    $this->school->call('PUT', "/courses/$course/attendance", $sheet(''))->assertStatus(422);
    $saved = $this->school->call('PUT', "/courses/$course/attendance", $sheet('Cita médica'))->assertOk()->assertJsonCount(0, 'data.classes')->assertJsonPath('data.sheets.0.counts.percent', 100);
    $this->school->call('PUT', "/courses/$course/attendance", $sheet('Cita médica'))->assertJsonValidationErrorFor('date');

    // Corregir la misma lista no la duplica
    $id = $saved->json('data.sheets.0.id');
    $marks = [['student_id' => $this->ana, 'status' => 'ABSENT'], ['student_id' => $this->beto, 'status' => 'LATE'], ['student_id' => $this->admin, 'status' => 'PRESENT']];
    $this->school->call('PUT', "/courses/$course/attendance", ['id' => $id, 'date' => '2026-12-21', 'marks' => $marks])->assertJsonCount(1, 'data.sheets')
        ->assertJsonPath('data.sheets.0.counts', ['PRESENT' => 0, 'LATE' => 1, 'ABSENT' => 1, 'EXCUSED' => 1, 'percent' => 50]);

    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/$course/attendance")->assertJsonPath('data.counts.percent', 0)->assertJsonCount(1, 'data.days')->assertJsonMissing(['reason' => 'Cita médica']);
    $this->school->call('GET', "/attendance/$id")->assertForbidden();
    ($this->as)('docente');
    $this->school->call('DELETE', "/courses/$course/participants/{$this->fuera}");
    // Quien salió del curso conserva su marca: la cifra y la lista siguen diciendo lo mismo
    $this->school->call('GET', "/attendance/$id")->assertJsonCount(3, 'data.students');
    $this->school->call('DELETE', "/attendance/$id")->assertJsonCount(0, 'data.sheets')->assertJsonCount(1, 'data.classes');
    // Una clase presencial no está ligada a ninguna clase en vivo, y no quita a la otra de las pendientes
    $this->school->call('PUT', "/courses/$course/attendance", ['date' => '2026-12-21', 'marks' => $marks])->assertOk()->assertJsonCount(1, 'data.sheets')->assertJsonCount(1, 'data.classes');
});

// ----- Anuncios y avisos -----

it('un anuncio llega a quien le toca, y por correo solo si se pidió y la persona lo admite', function (): void {
    $course = ($this->open)([[]], [$this->ana, $this->beto]);
    $this->travelBack();                          // la vigencia la mira también la base, con su propia hora
    ($this->as)('ana');
    $this->school->call('PUT', '/me/notices', ['email' => true, 'quiet' => false])->assertJsonPath('data.quiet', false);
    ($this->as)('beto');
    $this->school->call('PUT', '/me/notices', ['email' => false, 'quiet' => true])->assertJsonPath('data.email', false);
    ($this->as)('docente');
    $post = fn (array $more = []) => $this->school->call('POST', '/announcements', ['title' => 'Traigan calculadora', 'body' => "Mañana\nla usamos", 'email' => true, ...$more]);
    $post(['audience' => 'ALL'])->assertForbidden();
    $post(['course_id' => $course])->assertCreated()->assertJsonPath('data.0.audience', 'STUDENTS');
    foreach (['ana' => 1, 'beto' => 1, 'fuera' => 0, 'docente' => 0, 'ajeno' => 0] as $who => $n) {
        expect(($this->notices)($this->$who))->toHaveCount($n, $who);
    }
    Mail::assertSent(Notice::class, 1);
    Mail::assertSent(Notice::class, fn (Notice $m): bool => $m->hasTo('ana@ejemplo.test'));

    ($this->as)('ajeno');
    $post(['course_id' => $course])->assertForbidden();
    $this->school->call('GET', '/announcements')->assertJsonCount(0, 'data');
    $id = School::db()->table('announcements')->where('course_id', $course)->value('id');
    $this->school->call('DELETE', "/announcements/$id")->assertForbidden();
    ($this->as)('fuera');
    $this->school->call('GET', '/announcements')->assertJsonCount(0, 'data');
    $post()->assertForbidden();

    ($this->as)('ana');
    $this->school->call('GET', '/announcements')->assertJsonPath('data.0.title', 'Traigan calculadora')->assertJsonPath('data.0.mine', false);
    $this->school->call('GET', '/notices')->assertJsonPath('data.unread', 1)->assertJsonPath('data.items.0.path', '/anuncios');
    $this->school->call('POST', '/notices/read')->assertJsonPath('data.unread', 0)->assertJsonPath('data.items.0.read', true);

    ($this->as)('docente');
    $this->school->call('DELETE', "/announcements/$id")->assertJsonCount(0, 'data');
    expect(($this->notices)($this->ana))->toBe([]);

    ($this->as)('admin');
    $post(['audience' => 'TEACHERS', 'email' => false, 'until' => now()->addDay()->toIso8601String()])->assertCreated();
    expect(($this->notices)($this->ajeno))->toHaveCount(1)->and(($this->notices)($this->ana))->toHaveCount(0);
    ($this->as)('ana');
    $this->school->call('GET', '/announcements')->assertJsonCount(0, 'data');
    ($this->as)('ajeno');
    $this->school->call('GET', '/announcements')->assertJsonCount(1, 'data');
    $this->travel(2)->days();
    $this->school->call('GET', '/announcements')->assertJsonCount(0, 'data');
});

it('de noche el aviso espera a la mañana solo en el correo, y retirado ya no sale', function (): void {
    $course = ($this->open)([[]], [$this->ana]);
    // Por venir: la base usa su propio reloj para saber qué ya toca enviar
    $night = Carbon::createFromTimestamp(time())->addDays(2)->setTime(3, 0);
    $this->travelTo($night);      // las 10 de la noche en Lima
    ($this->as)('docente');
    foreach (['Uno', 'Dos'] as $title) {
        $this->school->call('POST', '/announcements', ['title' => $title, 'body' => 'x', 'course_id' => $course, 'email' => true])->assertCreated();
    }
    Mail::assertNothingSent();
    expect(($this->notices)($this->ana))->toHaveCount(2);
    $this->school->call('DELETE', '/announcements/'.School::db()->table('announcements')->where('course_id', $course)->where('title', 'Dos')->value('id'));

    $this->travelTo($night->copy()->setTime(13, 1));
    School::db()->table('outbox_events')->where('tenant_id', $this->school->tenant)->whereNull('dispatched_at')->update(['available_at' => DB::raw("now() - interval '1 minute'")]);
    expect(School::db()->table('outbox_events')->where('tenant_id', $this->school->tenant)->count())->toBe(2);
    dispatch_sync(new DeliverOutbox);
    Mail::assertSent(Notice::class, 1);
    Mail::assertSent(Notice::class, fn (Notice $m): bool => $m->title === 'Uno');
});

it('una nota puesta, devuelta o cambiada avisa a su alumno, sin decir la nota en el correo', function (): void {
    $course = ($this->open)([['type' => 'TASK', 'title' => 'Ensayo', 'graded' => ['text' => 'Escribe', 'due_at' => null, 'late' => 'NO', 'penalty' => null, 'allow_text' => true, 'allow_file' => false, 'types' => ['PDF'], 'max_files' => 1, 'max_mb' => 5, 'criteria' => []]]], [$this->ana]);
    $hand = fn () => $this->school->call('PUT', "/learn/courses/$course/tasks/{$this->items[0]}", ['text' => 'Listo', 'file_ids' => [], 'submit' => true])->assertOk();
    ($this->as)('ana');
    $hand();
    $work = School::db()->table('task_submissions')->where('course_id', $course)->value('id');
    ($this->as)('docente');
    $this->school->call('POST', "/task-works/$work/return", ['feedback' => 'Falta el final'])->assertOk();
    ($this->as)('ana');
    $hand();
    ($this->as)('docente');
    $this->school->call('POST', "/task-works/$work/grade", ['grade' => '17'])->assertOk();
    $this->school->call('PUT', "/courses/$course/grades/{$this->ana}/{$this->items[0]}", ['grade' => '18', 'reason' => 'Error al sumar'])->assertOk();
    expect(($this->notices)($this->ana))->toBe(['Tienes algo que corregir en «Ensayo»', 'Ya tienes nota en «Ensayo»', 'Tu nota de «Ensayo» cambió'])
        ->and(($this->notices)($this->beto))->toBe([]);
    Mail::assertSent(Notice::class, 3);
    Mail::assertNotSent(Notice::class, fn (Notice $m): bool => str_contains($m->title.$m->body, '17') || str_contains($m->title.$m->body, '18'));
});
