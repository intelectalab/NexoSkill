<?php

declare(strict_types=1);

use App\Modules\Agenda\Application\CloseAttendance;
use App\Modules\Assessment\Domain\CourseGrade;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ajeno' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $task = ['type' => 'TASK', 'graded' => ['text' => 'Ensayo', 'due_at' => null, 'late' => 'NO', 'penalty' => null, 'allow_text' => true, 'allow_file' => false, 'types' => ['PDF'], 'max_files' => 1, 'max_mb' => 5, 'criteria' => []]];
    $course = $this->school->call('POST', '/courses', ['title' => 'Historia'])->json('data');
    $this->course = $course['id'];
    foreach ([0, 1] as $n) {
        $last = $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $course['sections'][0]['id'], 'title' => "Ensayo $n", ...$task])->assertCreated();
    }
    $this->items = array_column($last->json('data.sections.0.items'), 'id');
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana, $this->beto]]);
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $this->put = fn (int $n, string $grade) => $this->school->call('PUT', "/courses/{$this->course}/grades/{$this->ana}/{$this->items[$n]}", ['grade' => $grade, 'reason' => 'En papel'])->assertOk();
    $this->weights = ['mode' => 'SINGLE', 'pending' => 'EXCLUDE', 'round' => false, 'scale_id' => null, 'items' => [['id' => $this->items[0], 'weight' => 10], ['id' => $this->items[1], 'weight' => 10]]];
    $this->worth = ['weight' => 20, 'group' => null, 'present' => 100, 'late' => 50, 'absent' => 0];
    /** Guarda los pesos y los muestra a los alumnos. */
    $this->set = function (array $change = []): void {
        $this->school->call('PUT', "/courses/{$this->course}/weights", [...$this->weights, ...$change])->assertOk();
        $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    };
    $this->list = function (string $date, string $ana, string $beto = 'PRESENT'): void {
        $mark = fn (string $id, string $status): array => ['student_id' => $id, 'status' => $status, 'reason' => $status === 'EXCUSED' ? 'Cita médica' : null];
        $this->school->call('PUT', "/courses/{$this->course}/attendance", ['date' => $date, 'title' => null, 'marks' => [$mark($this->ana, $ana), $mark($this->beto, $beto)]])->assertOk();
    };
    $this->mine = function (string $who = 'ana'): array {
        ($this->as)($who);
        $seen = $this->school->call('GET', "/learn/courses/{$this->course}/grades")->assertOk()->json('data');
        ($this->as)('docente');

        return $seen;
    };
    $this->row = fn (string $who): array => collect($this->school->call('GET', "/courses/{$this->course}/grades")->assertOk()->json('data.students'))->firstWhere('id', $this->$who);
});

it('apagada, que es como nace, el curso da la misma nota aunque se pase lista, y lo publicado no la menciona', function (): void {
    ($this->put)(0, '16');
    ($this->put)(1, '11');
    $before = ($this->mine)();
    ($this->list)('2026-12-01', 'ABSENT');
    ($this->list)('2026-12-02', 'ABSENT');
    $this->school->call('GET', "/courses/{$this->course}/weights")->assertJsonPath('data.attendance', null);
    ($this->set)();
    expect(($this->mine)())->toBe($before)->and($before['final']['shown'])->toBe('13.5 de 20')->and($before['items'])->toHaveCount(2);
    $shot = json_decode((string) School::db()->table('course_versions')->where('course_id', $this->course)->orderByDesc('number')->value('snapshot'), true);
    expect($shot['grading'])->not->toHaveKey('attendance');
});

it('encendida pesa como una más, y la ven igual el alumno, el docente y el promedio', function (): void {
    ($this->put)(0, '16');
    ($this->put)(1, '16');
    ($this->list)('2026-12-01', 'PRESENT');
    ($this->list)('2026-12-02', 'LATE');
    ($this->list)('2026-12-03', 'ABSENT');
    ($this->list)('2026-12-04', 'PRESENT');
    // Antes de guardar dice a cuántos les cambia
    $this->school->call('POST', "/courses/{$this->course}/weights/preview", [...$this->weights, 'attendance' => $this->worth])->assertJsonPath('data.students', 2);
    ($this->set)(['attendance' => $this->worth]);
    $this->school->call('GET', "/courses/{$this->course}/weights")->assertJsonPath('data.attendance.weight', 20)->assertJsonPath('data.attendance.late', 50)->assertJsonCount(2, 'data.items');
    // (100 + 50 + 0 + 100) / 4 = 62.5 %, que pesa la mitad: (80 + 62.5) / 2 = 71.25 %
    $seen = ($this->mine)();
    $own = collect($seen['items'])->firstWhere('id', 'attendance');
    expect($own)->toMatchArray(['type' => 'ATTENDANCE', 'title' => 'Asistencia', 'grade' => '12.5 de 20', 'share' => 50])->and($seen['final']['shown'])->toBe('14.3 de 20');
    $row = ($this->row)('ana');
    expect($row['cells']['attendance']['shown'])->toBe('12.5 de 20')->and($row['final']['shown'])->toBe('14.3 de 20')->and(($this->row)('beto')['final']['shown'])->toBe('20 de 20');
    // Otro valor para la tarde, sin tocar ninguna lista
    $this->school->call('POST', "/courses/{$this->course}/weights/preview", [...$this->weights, 'attendance' => [...$this->worth, 'late' => 100]])->assertJsonPath('data.students', 1);
    // Un cambio en los pesos hecho desde una pantalla que no la conoce no la apaga
    ($this->set)();
    expect(($this->mine)()['final']['shown'])->toBe('14.3 de 20');
    ($this->set)(['attendance' => null]);
    expect(($this->mine)()['final']['shown'])->toBe('16 de 20');
});

it('la justificada sale de la cuenta, y sin sesiones que contar no hay nota ni cero', function (): void {
    ($this->put)(0, '12');
    ($this->set)(['attendance' => $this->worth, 'pending' => 'ZERO']);
    $seen = ($this->mine)();
    // Lo pendiente vale cero, pero todavía no hubo clases: su asistencia no cuenta
    expect($seen['final']['shown'])->toBe('6 de 20')->and(collect($seen['items'])->firstWhere('id', 'attendance')['grade'])->toBeNull();
    ($this->list)('2026-12-01', 'EXCUSED');
    expect(($this->mine)()['final']['shown'])->toBe('6 de 20');
    ($this->list)('2026-12-02', 'PRESENT');
    expect(collect(($this->mine)()['items'])->firstWhere('id', 'attendance')['grade'])->toBe('20 de 20');
});

it('una sesión programada no cuenta hasta que cierra', function (): void {
    ($this->put)(0, '10');
    ($this->put)(1, '10');
    ($this->set)(['attendance' => $this->worth]);
    ($this->list)('2026-12-01', 'PRESENT');
    ($this->list)('2026-12-02', 'ABSENT');
    $sheet = fn () => School::db()->table('attendance_sheets')->where('tenant_id', $this->school->tenant)->where('held_on', '2026-12-02');
    $sheet()->update(['opens_at' => '2020-01-01 10:00:00+00', 'closes_at' => '2100-01-01 10:00:00+00']);
    expect(($this->mine)()['final']['shown'])->toBe('15 de 20');
    $sheet()->update(['closes_at' => '2020-01-01 12:00:00+00']);
    expect(($this->mine)()['final']['shown'])->toBe('10 de 20');
});

it('va en un grupo si el curso los usa, y se copia con el curso', function (): void {
    $grouped = ['mode' => 'GROUPED', 'groups' => [['id' => 'n1', 'name' => 'Trabajos', 'weight' => 80, 'drop_lowest' => 1], ['id' => 'n2', 'name' => 'Participación', 'weight' => 20, 'drop_lowest' => 0]],
        'items' => [['id' => $this->items[0], 'weight' => 10, 'group' => 'n1'], ['id' => $this->items[1], 'weight' => 10, 'group' => 'n1']]];
    $this->school->call('PUT', "/courses/{$this->course}/weights", [...$this->weights, ...$grouped, 'attendance' => $this->worth])->assertJsonValidationErrorFor('attendance.group');
    $this->school->call('PUT', "/courses/{$this->course}/weights", [...$this->weights, 'attendance' => [...$this->worth, 'late' => 101]])->assertJsonValidationErrorFor('attendance.late');
    $this->school->call('PUT', "/courses/{$this->course}/weights", [...$this->weights, 'attendance' => ['weight' => 5]])->assertJsonValidationErrorFor('attendance.absent');
    ($this->set)([...$grouped, 'attendance' => [...$this->worth, 'group' => 'n2']]);
    ($this->put)(0, '15');
    ($this->put)(1, '5');
    ($this->list)('2026-12-01', 'ABSENT');
    // De los trabajos no cuenta el 5: 75 × 0.8 + 0 × 0.2 = 60 %
    expect(($this->mine)()['final']['shown'])->toBe('12 de 20');
    // Guardar otra vez, sin mandarla, la deja en su grupo aunque los grupos cambien de id
    $now = $this->school->call('GET', "/courses/{$this->course}/weights")->json('data');
    ($this->set)([...$now, 'attendance' => $now['attendance']]);
    $copy = $this->school->call('POST', "/courses/{$this->course}/copy", ['title' => 'Historia 2'])->assertSuccessful()->json('data.id');
    $other = $this->school->call('GET', "/courses/$copy/weights")->json('data');
    expect($other['attendance']['group'])->toBe($other['groups'][1]['id'])->not->toBe($now['groups'][1]['id']);
});

it('no se cambia a mano, no se reemplaza con un sustitutorio ni sale por ser la más baja', function (): void {
    ($this->set)(['attendance' => $this->worth]);
    ($this->list)('2026-12-01', 'ABSENT');
    $this->school->call('PUT', "/courses/{$this->course}/grades/{$this->ana}/attendance", ['grade' => '20', 'reason' => 'x'])->assertNotFound();
    $attendance = ['id' => 'a', 'weight' => 10.0, 'group' => 'g', 'substitute' => false, 'percent' => 0.0, 'fixed' => true];
    $exam = ['id' => 'e', 'weight' => 10.0, 'group' => 'g', 'substitute' => false, 'percent' => 50.0];
    $late = ['id' => 's', 'weight' => 0.0, 'group' => 'g', 'substitute' => true, 'percent' => 100.0];
    expect(CourseGrade::final([$attendance, $exam, $late]))->toBe(['percent' => 50.0, 'notes' => ['e' => 'REPLACED']]);
    $group = [['id' => 'g', 'weight' => 1.0, 'drop_lowest' => 1]];
    expect(CourseGrade::final([$attendance, $exam], $group))->toBe(['percent' => 25.0, 'notes' => []])
        ->and(CourseGrade::final([$attendance, $exam, [...$exam, 'id' => 'f', 'percent' => 80.0]], $group))->toBe(['percent' => 40.0, 'notes' => ['e' => 'DROPPED']]);
});

it('«cuánto necesito» no le pide nota en la asistencia', function (): void {
    ($this->put)(0, '20');
    ($this->set)(['attendance' => $this->worth]);
    $this->needed = fn (): array => ($this->mine)()['needed'];
    // Solo le falta el otro ensayo: todavía no hubo clases
    expect(($this->needed)())->toBe(['state' => 'NEEDS', 'grade' => '1 de 20']);
    ($this->list)('2026-12-01', 'ABSENT');
    expect(($this->needed)()['state'])->toBe('IMPOSSIBLE');
});

it('corregir una falta da el certificado que pedía aprobar', function (): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Primeros auxilios'])->json('data');
    $item = $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => 'Lectura', 'type' => 'TEXT', 'text' => 'Lee esto'])->json('data.sections.0.items.0.id');
    $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$this->ana]]);
    $this->school->call('PUT', "/courses/{$course['id']}/weights", ['mode' => 'SINGLE', 'pending' => 'EXCLUDE', 'items' => [], 'attendance' => $this->worth])->assertOk();
    $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
    $this->school->call('PUT', "/courses/{$course['id']}/certificates", ['is_enabled' => true, 'needs_pass' => true, 'hours' => 8, 'valid_months' => null, 'signer_name' => 'Rosa Díaz', 'signer_role' => 'Directora'])->assertOk();
    $mark = fn (string $status, ?string $id = null) => $this->school->call('PUT', "/courses/{$course['id']}/attendance", ['id' => $id, 'date' => '2026-12-01', 'title' => null, 'marks' => [['student_id' => $this->ana, 'status' => $status, 'reason' => null]]])->assertOk();
    $sheet = $mark('ABSENT')->json('data.sheets.0.id');
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$course['id']}/items/$item")->assertOk();
    $given = fn (): int => School::db()->table('certificates')->where('course_id', $course['id'])->count();
    expect($given())->toBe(0);
    ($this->as)('docente');
    $mark('PRESENT', $sheet);
    expect($given())->toBe(1);
});

it('encender la asistencia en un curso sin nada calificado dice a cuántos les cambia, y nada se cae', function (): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Taller'])->json('data');
    $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => 'Lectura', 'type' => 'TEXT', 'text' => 'Lee esto'])->assertCreated();
    $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$this->ana, $this->beto]]);
    $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
    $this->school->call('PUT', "/courses/{$course['id']}/attendance", ['date' => '2026-12-01', 'title' => null, 'marks' => [['student_id' => $this->ana, 'status' => 'PRESENT', 'reason' => null]]])->assertOk();
    $off = ['mode' => 'SINGLE', 'pending' => 'EXCLUDE', 'items' => []];
    $this->school->call('POST', "/courses/{$course['id']}/weights/preview", [...$off, 'attendance' => $this->worth])->assertOk()->assertJsonPath('data.students', 1);
    $this->school->call('GET', "/courses/{$course['id']}/grades")->assertOk()->assertJsonPath('data.students', []);
    // Y al revés: era lo único que se calificaba
    $this->school->call('PUT', "/courses/{$course['id']}/weights", [...$off, 'attendance' => $this->worth])->assertOk();
    $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
    $this->school->call('POST', "/courses/{$course['id']}/weights/preview", [...$off, 'attendance' => null])->assertOk()->assertJsonPath('data.students', 1);
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$course['id']}/grades")->assertOk()->assertJsonPath('data.final.shown', '20 de 20');
    $this->school->call('GET', '/learn/grades')->assertOk();
});

it('una sesión que marcan los alumnos cuenta recién cuando el servidor puso las faltas; si nadie marcó, no cuenta', function (): void {
    ($this->set)(['attendance' => $this->worth]);
    ($this->list)('2026-12-01', 'PRESENT');
    $sheet = fn (string $date) => School::db()->table('attendance_sheets')->where('tenant_id', $this->school->tenant)->where('held_on', $date);
    $plan = ['mode' => 'OPEN', 'opens_at' => '2020-01-01 10:00:00+00', 'closes_at' => '2020-01-01 12:00:00+00'];
    // Ya estaban en el curso ese día
    School::db()->table('enrollments')->where('tenant_id', $this->school->tenant)->update(['enrolled_at' => '2019-01-01 00:00:00+00']);
    // Solo marcó Beto: la hora ya pasó y todavía no se ponen las faltas
    ($this->list)('2026-12-02', 'ABSENT');
    School::db()->table('attendance_marks')->where('tenant_id', $this->school->tenant)->where('sheet_id', $sheet('2026-12-02')->value('id'))->where('student_id', $this->ana)->delete();
    $sheet('2026-12-02')->update($plan);
    // En esta no marcó nadie
    ($this->list)('2026-12-03', 'PRESENT');
    School::db()->table('attendance_marks')->where('tenant_id', $this->school->tenant)->where('sheet_id', $sheet('2026-12-03')->value('id'))->delete();
    $sheet('2026-12-03')->update([...$plan, 'opens_at' => '2020-01-02 10:00:00+00', 'closes_at' => '2020-01-02 12:00:00+00']);
    $report = fn (): array => $this->school->call('GET', "/courses/{$this->course}/report/attendance")->assertOk()->json('data');
    expect($report()['sessions'])->toHaveCount(1);
    dispatch_sync(new CloseAttendance);
    expect($sheet('2026-12-03')->value('closed_at'))->not->toBeNull()->and(array_column($report()['sessions'], 'date'))->toBe(['2026-12-01', '2026-12-02'])
        ->and(collect(($this->mine)()['items'])->firstWhere('id', 'attendance')['grade'])->toBe('10 de 20')->and(($this->row)('beto')['cells']['attendance']['shown'])->toBe('20 de 20');
});
