<?php

declare(strict_types=1);

use App\Modules\Agenda\Application\CloseAttendance;
use App\Modules\Agenda\Application\MarkArrival;
use App\Modules\Agenda\Domain\Events\AttendanceChanged;
use App\Modules\Agenda\Domain\Events\AttendanceClosed;
use App\Modules\Agenda\Domain\Events\StudentArrived;
use App\Modules\Participation\Domain\Events\ClassJoined;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;
use Tests\Support\School;

// La clase de las 7 p. m. de Lima: medianoche en UTC
beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2027-03-10 23:30:00');
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'otro' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT', 'ajeno' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $made = $this->school->call('POST', '/courses', ['title' => 'Álgebra'])->json('data');
    [$this->course, $this->section] = [$made['id'], $made['sections'][0]['id']];
    $this->add = fn (array $item): string => collect($this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->section, ...$item])->assertCreated()->json('data.sections.0.items'))->firstWhere('title', $item['title'])['id'];
    $this->live = ['type' => 'LIVE', 'title' => 'Repaso', 'shared' => ['text' => '', 'url' => 'https://meet.google.com/abc-defg-hij', 'starts_at' => '2027-03-11T00:00:00Z', 'minutes' => 90, 'recording_url' => null, 'cancelled' => false]];
    $this->publish = fn () => $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    ($this->add)(['type' => 'TEXT', 'title' => 'Uno', 'text' => 'x']);
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana, $this->beto]])->assertOk();
    ($this->publish)();
    $this->input = ['date' => '2027-03-10', 'start' => '18:45', 'end' => '20:30', 'late' => '19:10', 'mode' => 'OPEN', 'title' => null, 'item_id' => null];
    $this->plan = fn (array $over = []) => $this->school->call('POST', "/courses/{$this->course}/attendance/sessions", [...$this->input, ...$over]);
    $this->made = fn (array $over = []): string => collect(($this->plan)($over)->assertCreated()->json('data.sheets'))->pluck('id')->first();
    // Dos a la misma hora no se pueden programar: la segunda se pone a mano en la base
    $this->beside = function (string $mode): string {
        $id = ($this->made)(['mode' => $mode, 'date' => '2027-05-05']);
        ($this->sheets)()->where('id', $id)->update(['held_on' => '2027-03-10', 'opens_at' => '2027-03-10 23:45:00+00', 'closes_at' => '2027-03-11 01:30:00+00', 'late_after' => null]);

        return $id;
    };
    $this->sheets = fn () => School::db()->table('attendance_sheets')->where('tenant_id', $this->school->tenant);
    $this->marks = fn (string $sheet): array => School::db()->table('attendance_marks')->where('tenant_id', $this->school->tenant)->where('sheet_id', $sheet)->get()->keyBy('student_id')->all();
    $this->mark = fn (string $sheet, string $code = '') => $this->school->call('POST', "/learn/attendance/$sheet", ['code' => $code]);
    $this->close = fn () => app()->call([new CloseAttendance, 'handle']);
});

it('la sesión llega llena con el horario del curso y se guarda tal cual', function (): void {
    $this->school->call('POST', '/schedule', ['course_id' => $this->course, 'title' => null, 'campus_id' => null, 'room' => null, 'weekday' => 3, 'starts' => '19:00', 'ends' => '20:30'])->assertCreated();
    $blank = $this->school->call('GET', "/courses/{$this->course}/attendance/sessions/new")->assertOk()->json('data');
    expect($blank)->toMatchArray(['date' => '2027-03-10', 'start' => '18:45', 'end' => '20:30', 'late' => '19:10', 'mode' => 'ROOM', 'classes' => []]);
    $sheet = ($this->plan)($blank)->assertCreated()->json('data.sheets.0');
    expect($sheet['session'])->toBe(['mode' => 'ROOM', 'start' => '18:45', 'end' => '20:30', 'late' => '19:10', 'state' => 'SOON']);
    // Son las horas de Lima
    expect(($this->sheets)()->value('opens_at'))->toBe('2027-03-10 23:45:00+00');
    // La siguiente propuesta ya es la otra semana
    $this->school->call('GET', "/courses/{$this->course}/attendance/sessions/new")->assertJsonPath('data.date', '2027-03-17');
    ($this->plan)($blank)->assertJsonValidationErrorFor('date');
});

it('se repite cada semana a la misma hora, se cambia y se quita una sola', function (): void {
    expect(($this->plan)(['weeks' => 4])->assertCreated()->json('data.sheets.*.date'))->toBe(['2027-03-31', '2027-03-24', '2027-03-17', '2027-03-10']);
    $id = ($this->sheets)()->where('held_on', '2027-03-17')->value('id');
    $this->school->call('PUT', "/attendance/$id/session", [...$this->input, 'date' => '2027-03-18', 'start' => '08:00', 'end' => '09:00', 'late' => null, 'mode' => 'ROOM'])->assertOk();
    $sheet = ($this->sheets)()->where('id', $id)->first();
    expect($sheet->held_on)->toBe('2027-03-18')->and($sheet->late_after)->toBeNull()->and($sheet->mode)->toBe('ROOM')
        ->and(School::db()->table('attendance_seeds')->where('tenant_id', $this->school->tenant)->pluck('sheet_id')->all())->toBe([$id]);
    $this->school->call('DELETE', "/attendance/$id")->assertOk()->assertJsonCount(3, 'data.sheets');
});

it('las horas tienen que tener sentido', function (array $over, string $field): void {
    ($this->plan)($over)->assertUnprocessable()->assertJsonValidationErrorFor($field);
})->with([
    'cierra antes' => [['end' => '18:00'], 'end'], 'tarde fuera' => [['late' => '21:00'], 'late'], 'ya pasó' => [['date' => '2027-03-09'], 'end'],
    'otro modo' => [['mode' => 'NADIE'], 'mode'], 'en vivo sin clase' => [['mode' => 'LIVE'], 'item_id'], 'muchas semanas' => [['weeks' => 31], 'weeks'],
]);

it('solo la programa y la cambia quien dicta el curso', function (): void {
    $id = ($this->made)(['mode' => 'ROOM']);
    foreach (['otro' => 403, 'ana' => 403] as $who => $status) {
        ($this->as)($who);
        ($this->plan)()->assertStatus($status);
        $this->school->call('PUT', "/attendance/$id/session", $this->input)->assertStatus($status);
        $this->school->call('GET', "/attendance/$id/code")->assertStatus($status);
    }
});

it('el alumno marca con un botón, una vez, y el servidor decide si llegó tarde', function (): void {
    Event::fake([StudentArrived::class]);
    $id = ($this->made)();
    ($this->as)('ana');
    $this->school->call('GET', '/learn/attendance')->assertOk()->assertJsonPath('data', []);
    ($this->mark)($id)->assertJsonValidationErrors(['code' => 'Todavía no empieza la hora de marcar.']);
    $this->travelTo('2027-03-11 00:05:00');
    $this->school->call('GET', '/learn/attendance')->assertJsonPath('data', [['id' => $id, 'course_id' => $this->course, 'course' => 'Álgebra', 'title' => null, 'needs_code' => false, 'until' => '20:30']]);
    // El estado que mande el navegador no cuenta
    $this->school->call('POST', "/learn/attendance/$id", ['status' => 'EXCUSED', 'student_id' => $this->beto])->assertOk()->assertJsonPath('data', ['status' => 'PRESENT', 'already' => false]);
    $this->travelTo('2027-03-11 00:20:00');
    ($this->mark)($id)->assertOk()->assertJsonPath('data', ['status' => 'PRESENT', 'already' => true]);
    $this->school->call('GET', '/learn/attendance')->assertJsonPath('data', []);
    ($this->as)('beto');
    ($this->mark)($id)->assertJsonPath('data.status', 'LATE');
    expect(($this->marks)($id))->toHaveCount(2)->and(($this->marks)($id)[$this->ana])->via->toBe('OPEN')->marked_at->toBe('2027-03-11 00:05:00+00');
    Event::assertDispatched(StudentArrived::class, fn (StudentArrived $e): bool => $e->studentId === $this->ana && ! $e->late && $e->sheetId === $id && $e->courseId === $this->course);
    Event::assertDispatched(StudentArrived::class, fn (StudentArrived $e): bool => $e->studentId === $this->beto && $e->late);
    Event::assertDispatchedTimes(StudentArrived::class, 2);
});

it('no marca quien no está en el curso, ni fuera de hora, ni donde no le toca', function (): void {
    $id = ($this->made)();
    $lista = ($this->beside)('TEACHER');
    $carne = ($this->beside)('CARNET');
    $this->travelTo('2027-03-11 00:05:00');
    ($this->as)('ajeno');
    ($this->mark)($id)->assertNotFound();
    $this->school->call('GET', '/learn/attendance')->assertJsonPath('data', []);
    ($this->as)('ana');
    $this->school->call('GET', '/learn/attendance')->assertJsonCount(1, 'data');
    foreach ([$lista, $carne] as $other) {
        ($this->mark)($other)->assertJsonValidationErrors(['code' => 'En esta clase la asistencia la marca tu docente.']);
    }
    $this->travelTo('2027-03-11 01:30:01');
    ($this->mark)($id)->assertJsonValidationErrors(['code' => 'Ya pasó la hora de marcar. Habla con tu docente.']);
    // Retirado del curso, ya no existe para ella
    $this->travelTo('2027-03-11 00:05:00');
    School::db()->table('enrollments')->where('tenant_id', $this->school->tenant)->where('student_id', $this->ana)->update(['status' => 'CANCELLED']);
    ($this->mark)($id)->assertNotFound();
    expect(($this->marks)($id))->toBe([]);
});

it('la base sigue sin dejar que un alumno escriba una marca ni lea de dónde sale el código', function (): void {
    $id = ($this->made)(['mode' => 'ROOM']);
    $context = app(TenantContext::class);
    $context->setTenant($this->school->tenant);
    $context->setActor($this->ana, 'STUDENT');
    expect(DB::table('attendance_sheets')->where('id', $id)->exists())->toBeTrue()->and(DB::table('attendance_seeds')->count())->toBe(0)
        ->and(fn () => DB::table('attendance_marks')->insert(['tenant_id' => $this->school->tenant, 'sheet_id' => $id, 'course_id' => $this->course, 'student_id' => $this->ana, 'status' => 'PRESENT']))->toThrow(QueryException::class);
});

it('el código del salón cambia cada 30 segundos; vale el de ahora y el anterior', function (): void {
    $id = ($this->made)(['mode' => 'ROOM']);
    $this->school->call('GET', "/attendance/$id/code")->assertOk()->assertJsonPath('data.code', null)->assertJsonPath('data.session.state', 'SOON');
    $this->travelTo('2027-03-11 00:00:00');
    $screen = $this->school->call('GET', "/attendance/$id/code")->assertOk()->assertJsonPath('data.marked', 0)->assertJsonPath('data.total', 2)->assertJsonPath('data.seconds', 30);
    $code = $screen->json('data.code');
    expect($code)->toMatch('/^[CDFGHJKMNPQRTVWXY3479]{4}$/');
    $this->travelTo('2027-03-11 00:01:00');
    $next = $this->school->call('GET', "/attendance/$id/code")->json('data.code');
    expect($next)->not->toBe($code);

    ($this->as)('ana');
    $shown = $this->school->call('GET', '/learn/attendance')->assertJsonPath('data.0.needs_code', true);
    expect($shown->getContent())->not->toContain($next);
    ($this->mark)($id, $code)->assertJsonValidationErrorFor('code');
    ($this->mark)($id)->assertJsonValidationErrorFor('code');
    $this->travelTo('2027-03-11 00:01:45');
    ($this->mark)($id, ' '.strtolower($next).' ')->assertOk()->assertJsonPath('data.status', 'PRESENT');
    expect(($this->marks)($id)[$this->ana]->via)->toBe('ROOM');
    ($this->as)('docente');
    $this->school->call('GET', "/attendance/$id/code")->assertJsonPath('data.marked', 1);
});

it('probar códigos tiene un límite por persona', function (): void {
    $id = ($this->made)(['mode' => 'ROOM']);
    $this->travelTo('2027-03-11 00:00:00');
    $code = $this->school->call('GET', "/attendance/$id/code")->json('data.code');
    ($this->as)('ana');
    for ($i = 0; $i < 5; $i++) {
        ($this->mark)($id, 'AAAA')->assertJsonValidationErrors(['code' => 'Ese código no es el que se ve ahora. Mira la pantalla del salón y escríbelo otra vez.']);
    }
    ($this->mark)($id, $code)->assertJsonValidationErrors(['code' => 'Probaste muchas veces. Espera un minuto y vuelve a escribir el código.']);
    ($this->as)('beto');
    ($this->mark)($id, $code)->assertOk();
    RateLimiter::clear("attendance-code:{$this->school->tenant}:{$this->ana}");
    ($this->as)('ana');
    ($this->mark)($id, $code)->assertOk();
});

it('en la clase en vivo se marca sola al entrar, y la lista sigue a la clase', function (): void {
    $item = ($this->add)($this->live);
    ($this->publish)();
    $class = $this->school->call('GET', "/courses/{$this->course}/attendance/sessions/new")->assertJsonCount(1, 'data.classes')->json('data.classes.0');
    expect($class)->toMatchArray(['item_id' => $item, 'date' => '2027-03-10', 'start' => '18:50', 'end' => '20:30', 'late' => '19:10']);
    $id = ($this->made)(['mode' => 'LIVE', 'item_id' => $item, 'weeks' => 3]);
    expect(($this->sheets)()->count())->toBe(1);
    ($this->plan)(['mode' => 'LIVE', 'item_id' => $item])->assertJsonValidationErrors(['item_id' => 'Esa clase ya tiene su lista.']);

    // Una hora más tarde: la lista va con ella
    $this->school->call('PUT', "/items/$item", ['section_id' => $this->section, ...$this->live, 'shared' => [...$this->live['shared'], 'starts_at' => '2027-03-11T01:00:00Z']])->assertOk();
    $sheet = ($this->sheets)()->first();
    expect([$sheet->opens_at, $sheet->late_after, $sheet->closes_at])->toBe(['2027-03-11 00:50:00+00', '2027-03-11 01:10:00+00', '2027-03-11 02:30:00+00']);

    $this->travelTo('2027-03-11 00:55:00');
    ($this->as)('ana');
    ($this->mark)($id)->assertJsonValidationErrors(['code' => 'Tu asistencia se marca sola al entrar a la clase en vivo.']);
    $this->school->call('GET', "/courses/{$this->course}/class/$item/join")->assertRedirect('https://meet.google.com/abc-defg-hij');
    $this->travelTo('2027-03-11 01:15:00');
    $this->school->call('GET', "/courses/{$this->course}/class/$item/join")->assertRedirect();
    ($this->as)('beto');
    $this->school->call('GET', "/courses/{$this->course}/class/$item/join")->assertRedirect();
    $marks = ($this->marks)($id);
    expect([$marks[$this->ana]->status, $marks[$this->ana]->via, $marks[$this->beto]->status])->toBe(['PRESENT', 'LIVE', 'LATE']);
});

it('si anotar la asistencia falla, igual entra a la clase, y se anota al cerrar', function (): void {
    $item = ($this->add)($this->live);
    ($this->publish)();
    $id = ($this->made)(['mode' => 'LIVE', 'item_id' => $item]);
    $this->travelTo('2027-03-11 00:05:00');
    Event::listen(ClassJoined::class, fn () => throw new RuntimeException('falla'));
    // Y quien no alcanzó a marcarse
    ($this->as)('ana');
    $this->school->call('GET', "/courses/{$this->course}/class/$item/join")->assertRedirect('https://meet.google.com/abc-defg-hij');
    School::db()->table('attendance_marks')->where('tenant_id', $this->school->tenant)->delete();
    // La hora de entrada la pone el reloj de la base
    School::db()->table('class_session_joins')->where('tenant_id', $this->school->tenant)->update(['first_joined_at' => '2027-03-11 00:05:00+00']);
    $this->travelTo('2027-03-11 01:31:00');
    ($this->close)();
    $marks = ($this->marks)($id);
    expect([$marks[$this->ana]->status, $marks[$this->ana]->marked_at, $marks[$this->beto]->status])->toBe(['PRESENT', '2027-03-11 00:05:00+00', 'ABSENT']);
});

it('al cerrar, quien no marcó queda con falta; si nadie marcó no se inventa nada', function (): void {
    Event::fake([AttendanceClosed::class]);
    $id = ($this->made)();
    $vacia = ($this->beside)('OPEN');
    $docente = ($this->beside)('TEACHER');
    $this->travelTo('2027-03-11 00:05:00');
    ($this->as)('ana');
    ($this->mark)($id)->assertOk();
    ($this->close)();
    expect(($this->marks)($id))->toHaveCount(1);
    $this->travelTo('2027-03-11 01:33:00');
    ($this->close)();
    ($this->close)();
    expect(($this->marks)($id)[$this->beto])->status->toBe('ABSENT')->via->toBe('AUTO')
        ->and(($this->marks)($vacia))->toBe([])->and(($this->marks)($docente))->toBe([])->and(($this->sheets)()->whereNull('closed_at')->count())->toBe(0);
    Event::assertDispatchedTimes(AttendanceClosed::class, 1);
    Event::assertDispatched(AttendanceClosed::class, fn (AttendanceClosed $e): bool => $e->sheetId === $id && $e->courseId === $this->course && $e->absentStudentIds === [$this->beto]);

    // La que nadie marcó se abre como una lista nueva
    ($this->as)('docente');
    $this->school->call('GET', "/attendance/$vacia")->assertJsonPath('data.untouched', true)->assertJsonPath('data.students.0.status', 'PRESENT');
    ($this->sheets)()->where('id', '<>', $id)->delete();
    // Se alarga: la falta que puso el servidor deja de valer
    $this->school->call('PUT', "/attendance/$id/session", [...$this->input, 'end' => '21:30'])->assertOk();
    expect(array_keys(($this->marks)($id)))->toBe([$this->ana]);
});

it('una falta puesta por el servidor se reemplaza el mismo día; la del docente, no', function (): void {
    $id = ($this->made)();
    $this->travelTo('2027-03-11 00:05:00');
    ($this->as)('ana');
    ($this->mark)($id);
    $this->travelTo('2027-03-11 01:33:00');
    ($this->close)();
    $context = app(TenantContext::class);
    $arrive = fn (string $who): array => $context->runForTenant($this->school->tenant, fn () => app(MarkArrival::class)->mark($id, $who, 'CARNET'));
    expect($arrive($this->beto))->toBe(['status' => 'LATE', 'already' => false])->and($arrive($this->beto))->toBe(['status' => 'LATE', 'already' => true]);
    ($this->as)('docente');
    $this->school->call('PUT', "/courses/{$this->course}/attendance", ['id' => $id, 'date' => '2027-03-10', 'marks' => [['student_id' => $this->beto, 'status' => 'ABSENT']]])->assertOk();
    expect($arrive($this->beto))->toBe(['status' => 'ABSENT', 'already' => true]);
});

it('el docente corrige cualquier marca: solo lo que cambia pasa a ser suyo', function (): void {
    $id = ($this->made)();
    $this->travelTo('2027-03-11 00:05:00');
    foreach (['ana', 'beto'] as $who) {
        ($this->as)($who);
        ($this->mark)($id)->assertOk();
    }
    Event::fake([AttendanceClosed::class, StudentArrived::class]);
    ($this->as)('docente');
    $this->school->call('PUT', "/courses/{$this->course}/attendance", ['id' => $id, 'date' => '2027-04-01', 'marks' => [
        ['student_id' => $this->ana, 'status' => 'PRESENT'], ['student_id' => $this->beto, 'status' => 'ABSENT'],
    ]])->assertOk();
    $marks = ($this->marks)($id);
    expect([$marks[$this->ana]->via, $marks[$this->beto]->via, $marks[$this->beto]->status])->toBe(['OPEN', 'TEACHER', 'ABSENT'])
        ->and(($this->sheets)()->value('held_on'))->toBe('2027-03-10');
    Event::assertDispatched(AttendanceClosed::class, fn (AttendanceClosed $e): bool => $e->absentStudentIds === [$this->beto]);
    Event::assertNotDispatched(StudentArrived::class);
});

it('pasar lista a mano sigue igual, y avisa solo si es de hoy', function (): void {
    Event::fake([AttendanceClosed::class, StudentArrived::class]);
    $save = fn (string $date) => $this->school->call('PUT', "/courses/{$this->course}/attendance", ['date' => $date, 'marks' => [
        ['student_id' => $this->ana, 'status' => 'LATE'], ['student_id' => $this->beto, 'status' => 'EXCUSED', 'reason' => 'Cita médica'],
    ]])->assertOk();
    $save('2027-03-09')->assertJsonPath('data.sheets.0.session', null);
    Event::assertNothingDispatched();
    $save('2027-03-10');
    Event::assertDispatchedTimes(StudentArrived::class, 1);
    Event::assertDispatched(StudentArrived::class, fn (StudentArrived $e): bool => $e->studentId === $this->ana && $e->late);
    // Una falta justificada no se anuncia
    Event::assertDispatched(AttendanceClosed::class, fn (AttendanceClosed $e): bool => $e->absentStudentIds === []);
    ($this->close)();
    expect(($this->sheets)()->where('mode', 'TEACHER')->whereNull('opens_at')->whereNull('closed_at')->count())->toBe(2);
});

it('la clase de una sección se marca sola solo para los de esa sección', function (): void {
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    ($this->as)('admin');
    $group = $this->school->call('POST', '/groups', ['name' => '4.º A'])->json('data.id');
    $this->school->call('POST', "/groups/$group/members", ['student_ids' => [$this->ana]])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/groups", ['group_id' => $group])->assertOk();
    ($this->as)('docente');
    $item = ($this->add)([...$this->live, 'rule' => ['groups' => [$group]]]);
    ($this->publish)();
    $id = ($this->made)(['mode' => 'LIVE', 'item_id' => $item]);
    $this->travelTo('2027-03-11 00:05:00');
    ($this->as)('beto');
    ($this->mark)($id)->assertNotFound();
    ($this->as)('ana');
    $this->school->call('GET', "/courses/{$this->course}/class/$item/join")->assertRedirect();
    $this->travelTo('2027-03-11 01:33:00');
    ($this->close)();
    expect(array_keys(($this->marks)($id)))->toBe([$this->ana]);
});

it('si la clase en vivo se cancela, su lista se cierra sin faltas', function (): void {
    $item = ($this->add)($this->live);
    ($this->publish)();
    $id = ($this->made)(['mode' => 'LIVE', 'item_id' => $item]);
    $save = fn (bool $cancelled) => $this->school->call('PUT', "/items/$item", ['section_id' => $this->section, ...$this->live, 'shared' => [...$this->live['shared'], 'cancelled' => $cancelled]])->assertOk();
    $save(true);
    $this->school->call('GET', "/attendance/$id")->assertJsonPath('data.session.state', 'ENDED');
    // Se retoma: vuelve a estar programada
    $save(false);
    $this->school->call('GET', "/attendance/$id")->assertJsonPath('data.session.state', 'SOON');
    $save(true);
    $this->travelTo('2027-03-11 01:33:00');
    ($this->close)();
    expect(($this->marks)($id))->toBe([]);
});

it('al cerrar la que pasa el docente se avisa que ya cuenta para la nota, solo si hay marcas', function (): void {
    $id = ($this->made)(['mode' => 'TEACHER']);
    ($this->made)(['mode' => 'TEACHER', 'start' => '20:30', 'end' => '20:31', 'late' => null]);
    $this->school->call('PUT', "/courses/{$this->course}/attendance", ['id' => $id, 'date' => '2027-03-10', 'marks' => [['student_id' => $this->ana, 'status' => 'PRESENT']]])->assertOk();
    Event::fake([AttendanceChanged::class, AttendanceClosed::class]);
    $this->travelTo('2027-03-11 01:33:00');
    ($this->close)();
    ($this->close)();
    Event::assertDispatchedTimes(AttendanceChanged::class, 1);
    Event::assertNotDispatched(AttendanceClosed::class);
    expect(($this->marks)($id))->toHaveCount(1);
});

it('con alumnos marcados, la sesión se alarga pero no cambia de día', function (): void {
    $id = ($this->made)();
    $this->school->call('GET', "/attendance/$id")->assertJsonPath('data.day_fixed', false);
    $this->travelTo('2027-03-11 00:05:00');
    ($this->as)('ana');
    ($this->mark)($id)->assertOk();
    ($this->as)('docente');
    $this->school->call('GET', "/courses/{$this->course}/attendance")->assertJsonPath('data.sheets.0.day_fixed', true);
    $put = fn (array $over) => $this->school->call('PUT', "/attendance/$id/session", [...$this->input, ...$over]);
    expect($put(['date' => '2027-03-12'])->assertJsonValidationErrorFor('date')->json('errors.date.0'))->toStartWith('Ya hay alumnos marcados ese día');
    $put(['end' => '21:30'])->assertOk();
    expect(($this->marks)($id))->toHaveKey($this->ana)->and(($this->sheets)()->value('held_on'))->toBe('2027-03-10');
});

it('si la clase en vivo pasa a otro día, las entradas del anterior no cuentan y las nuevas sí', function (): void {
    $item = ($this->add)($this->live);
    ($this->publish)();
    $id = ($this->made)(['mode' => 'LIVE', 'item_id' => $item]);
    $join = function (string $who) use ($item): void {
        ($this->as)($who);
        $this->school->call('GET', "/courses/{$this->course}/class/$item/join")->assertRedirect();
    };
    $this->travelTo('2027-03-10 23:55:00');
    $join('ana');
    $join('beto');
    expect(($this->marks)($id))->toHaveCount(2);
    ($this->as)('docente');
    $this->school->call('PUT', "/items/$item", ['section_id' => $this->section, ...$this->live, 'shared' => [...$this->live['shared'], 'starts_at' => '2027-03-12T00:00:00Z']])->assertOk();
    expect(($this->marks)($id))->toBe([])->and(($this->sheets)()->value('held_on'))->toBe('2027-03-11');

    $this->travelTo('2027-03-12 00:05:00');
    $join('ana');
    // Aunque marcarla hubiera fallado, al cerrar se recupera con la entrada de hoy
    School::db()->table('attendance_marks')->where('tenant_id', $this->school->tenant)->delete();
    $this->travelTo('2027-03-12 01:33:00');
    ($this->close)();
    $marks = ($this->marks)($id);
    expect([$marks[$this->ana]->status, $marks[$this->ana]->marked_at, $marks[$this->beto]->status])->toBe(['PRESENT', '2027-03-12 00:05:00+00', 'ABSENT']);
});

it('no hay falta para quien se matriculó después, ni para nadie si la clase ya no se sabe de quién era', function (): void {
    $id = ($this->made)();
    $this->travelTo('2027-03-11 00:05:00');
    ($this->as)('ana');
    ($this->mark)($id)->assertOk();
    School::db()->table('enrollments')->where('tenant_id', $this->school->tenant)->where('student_id', $this->beto)->update(['enrolled_at' => '2027-03-11 01:31:00+00']);
    $this->travelTo('2027-03-11 01:33:00');
    ($this->close)();
    expect(array_keys(($this->marks)($id)))->toBe([$this->ana]);

    School::db()->table('enrollments')->where('tenant_id', $this->school->tenant)->update(['enrolled_at' => '2027-03-01 00:00:00+00']);
    ($this->as)('docente');
    $live = [...$this->live, 'shared' => [...$this->live['shared'], 'starts_at' => '2027-03-12T00:00:00Z']];
    $item = ($this->add)($live);
    ($this->publish)();
    $clase = ($this->made)(['mode' => 'LIVE', 'item_id' => $item]);
    $this->travelTo('2027-03-12 00:05:00');
    ($this->as)('ana');
    $this->school->call('GET', "/courses/{$this->course}/class/$item/join")->assertRedirect();
    ($this->as)('docente');
    $this->school->call('PUT', "/items/$item", ['section_id' => $this->section, ...$live, 'rule' => ['visible' => false]])->assertOk();
    ($this->publish)();
    $this->travelTo('2027-03-12 01:33:00');
    ($this->close)();
    expect(array_keys(($this->marks)($clase)))->toBe([$this->ana]);
});

it('una clase de las 23:55 se programa con lo que se propone: es tarde al día siguiente', function (): void {
    $item = ($this->add)([...$this->live, 'shared' => [...$this->live['shared'], 'starts_at' => '2027-03-11T04:55:00Z']]);
    ($this->publish)();
    $class = $this->school->call('GET', "/courses/{$this->course}/attendance/sessions/new")->json('data.classes.0');
    expect($class)->toMatchArray(['date' => '2027-03-10', 'start' => '23:45', 'end' => '01:25', 'late' => '00:05']);
    $id = ($this->made)([...$class, 'mode' => 'LIVE']);
    expect(($this->sheets)()->where('id', $id)->value('late_after'))->toBe('2027-03-11 05:05:00+00');
});

it('dos sesiones del curso no se cruzan, salvo clases de secciones distintas', function (): void {
    $id = ($this->made)();
    expect(($this->plan)(['start' => '20:00', 'end' => '21:00', 'late' => null])->assertJsonValidationErrorFor('date')->json('errors.date.0'))->toBe('Se cruza con otra sesión de este curso: el 10/03/2027, de 18:45 a 20:30.');
    // Pegada a la anterior, o con una lista a mano ese día, no hay cruce
    $this->school->call('PUT', "/courses/{$this->course}/attendance", ['date' => '2027-03-10', 'marks' => [['student_id' => $this->ana, 'status' => 'PRESENT']]])->assertOk();
    $otra = ($this->plan)(['start' => '20:30', 'end' => '21:00', 'late' => null])->assertCreated()->json('data.sheets');
    $otra = collect($otra)->firstWhere('session.start', '20:30')['id'];
    $this->school->call('PUT', "/attendance/$otra/session", [...$this->input, 'start' => '20:29', 'end' => '21:00', 'late' => null])->assertJsonValidationErrorFor('date');
    ($this->plan)(['weeks' => 2])->assertCreated()->assertJsonCount(4, 'data.sheets');

    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    ($this->as)('admin');
    $groups = array_map(function (string $name): string {
        $group = $this->school->call('POST', '/groups', ['name' => $name])->json('data.id');
        $this->school->call('POST', "/courses/{$this->course}/groups", ['group_id' => $group])->assertOk();

        return $group;
    }, ['4.º A', '4.º B']);
    ($this->as)('docente');
    $at = fn (string $title, string $start, ?string $group): string => ($this->add)([...$this->live, 'title' => $title, 'shared' => [...$this->live['shared'], 'starts_at' => $start], ...($group === null ? [] : ['rule' => ['groups' => [$group]]])]);
    [$a, $b, $todos, $sigue] = [$at('A', '2027-04-01T15:00:00Z', $groups[0]), $at('B', '2027-04-01T15:00:00Z', $groups[1]), $at('Todos', '2027-04-01T15:30:00Z', null), $at('Sigue', '2027-04-01T16:30:00Z', null)];
    ($this->publish)();
    $live = fn (string $item) => ($this->plan)(['mode' => 'LIVE', 'item_id' => $item, 'late' => null]);
    $live($a)->assertCreated();
    $live($b)->assertCreated();
    $live($todos)->assertJsonValidationErrorFor('item_id');
    // La sala abre diez minutos antes: no choca con la clase que termina
    $live($sigue)->assertCreated();
});
