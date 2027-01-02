<?php

declare(strict_types=1);

use App\Modules\Agenda\Application\StudentCards;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    $this->travelTo('2027-01-04 15:00:00');                     // 10:00 en Lima
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ajeno' => 'TEACHER', 'admin' => 'COORDINATOR', 'ana' => 'STUDENT', 'beto' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->course = function (string $who, array $students, string $title): string {
        ($this->as)($who);
        $id = $this->school->call('POST', '/courses', ['title' => $title])->json('data.id');
        $this->school->call('POST', "/courses/$id/participants", ['student_ids' => $students])->assertOk();

        return $id;
    };
    $this->sheet = function (string $course, string $opens, string $closes, ?string $late = null, string $mode = 'CARNET'): string {
        $id = (string) Str::uuid();
        School::db()->table('attendance_sheets')->insert(['id' => $id, 'tenant_id' => $this->school->tenant, 'course_id' => $course, 'held_on' => '2027-01-04', 'taken_by' => $this->docente,
            'opens_at' => $opens, 'closes_at' => $closes, 'late_after' => $late, 'mode' => $mode]);

        return $id;
    };
    $this->algebra = ($this->course)('docente', [$this->ana], 'Álgebra');
    $this->otro = ($this->course)('ajeno', [$this->beto], 'Otro');
    $this->cards = function (array $whose): array {
        ($this->as)('admin');

        return $this->school->call('POST', '/student-cards', $whose)->assertOk()->json('data');
    };
    $this->scan = fn (string $code) => $this->school->call('POST', '/attendance/scan', ['code' => $code])->assertOk();
    $this->marks = fn (): array => School::db()->table('attendance_marks')->where('tenant_id', $this->school->tenant)->get(['student_id', 'status', 'via'])->map(fn ($m): array => (array) $m)->all();
});

it('hace un carné por alumno, sin repetir, y el QR no dice quién es', function (): void {
    [$card] = ($this->cards)(['course_id' => $this->algebra]);
    expect($card['id'])->toBe($this->ana)->and($card['card']['code'])->toMatch('/^[A-HJ-KM-NP-Z2-9]{8}$/')->and($card['card']['qr'])->toContain('<svg')->and($card['before'])->toBeNull();
    // Pedirlo otra vez trae el mismo
    expect(($this->cards)(['student_ids' => [$this->ana]])[0]['card']['id'])->toBe($card['card']['id']);

    $group = $this->school->call('POST', '/groups', ['name' => '4.º A'])->json('data.id');
    $this->school->call('POST', "/groups/$group/members", ['student_ids' => [$this->ana, $this->beto]]);
    $this->school->call('POST', '/student-cards', ['group_id' => $group])->assertOk()->assertJsonPath('total', 2)->assertJsonCount(2, 'data');
    $this->school->call('POST', '/student-cards', [])->assertStatus(422);
    // Quien no estudia no lleva carné
    $this->school->call('POST', '/student-cards', ['student_ids' => [$this->docente]])->assertOk()->assertJsonCount(0, 'data');

    expect(StudentCards::code("https://x.test/uno/escanear#{$card['card']['code']}"))->toBe($card['card']['code'])
        ->and(StudentCards::code(' k7mp 3qrt '))->toBe('K7MP3QRT');
    foreach (['docente', 'ana'] as $who) {
        ($this->as)($who);
        $this->school->call('POST', '/student-cards', ['student_ids' => [$this->ana]])->assertForbidden();
    }
    $this->school->call('POST', '/attendance/scan', ['code' => $card['card']['code']])->assertForbidden();
    $this->school->call('DELETE', '/session');
    $this->school->call('POST', '/attendance/scan', ['code' => $card['card']['code']])->assertUnauthorized();
});

it('marca sin elegir el curso, a tiempo o tarde, y dos lecturas no duplican', function (): void {
    $cards = array_column(($this->cards)(['student_ids' => [$this->ana, $this->beto]]), 'card', 'id');
    [$ana, $beto] = [$cards[$this->ana]['code'], $cards[$this->beto]['code']];
    ($this->sheet)($this->algebra, '2027-01-04 14:30:00Z', '2027-01-04 16:00:00Z', '2027-01-04 15:10:00Z');
    ($this->as)('docente');
    ($this->scan)(strtolower($ana))->assertJsonPath('data', ['result' => 'PRESENT', 'name' => 'Ana Prueba', 'message' => null, 'courses' => [['title' => 'Álgebra', 'status' => 'PRESENT', 'already' => false]]]);
    ($this->scan)($ana)->assertJsonPath('data.result', 'ALREADY')->assertJsonPath('data.courses.0.already', true);
    expect(($this->marks)())->toBe([['student_id' => $this->ana, 'status' => 'PRESENT', 'via' => 'CARNET']])
        ->and(School::db()->table('student_cards')->where('code', $ana)->value('last_used_at'))->not->toBeNull();

    // De un alumno ajeno no se dice el nombre, aunque su curso tenga la lista abierta
    ($this->sheet)($this->otro, '2027-01-04 14:30:00Z', '2027-01-04 16:00:00Z', '2027-01-04 15:10:00Z');
    ($this->scan)($beto)->assertJsonPath('data.result', 'NO')->assertJsonPath('data.name', null)->assertJsonPath('data.message', 'Este carné no es de un alumno de tus cursos.');
    ($this->scan)('ZZZZ9999')->assertJsonPath('data.result', 'NO')->assertJsonPath('data.name', null);

    // La administración marca en cualquiera, y aquí ya es tarde
    $this->travelTo('2027-01-04 15:20:00');
    ($this->as)('admin');
    ($this->scan)($beto)->assertJsonPath('data.result', 'LATE')->assertJsonPath('data.courses.0.title', 'Otro');
    expect(($this->marks)())->toHaveCount(2);
});

it('fuera de la hora no marca y dice por qué', function (): void {
    $code = ($this->cards)(['student_ids' => [$this->ana]])[0]['card']['code'];
    ($this->as)('docente');
    ($this->scan)($code)->assertJsonPath('data.name', 'Ana Prueba')->assertJsonPath('data.message', 'Ahora no hay ninguna asistencia con carné abierta. Se programa en el curso, en «Asistencia».');
    // Una lista que no es con carné no se toca
    ($this->sheet)($this->algebra, '2027-01-04 14:00:00Z', '2027-01-04 16:00:00Z', mode: 'OPEN');
    ($this->scan)($code)->assertJsonPath('data.result', 'NO');
    ($this->sheet)($this->algebra, '2027-01-04 13:00:00Z', '2027-01-04 14:30:00Z');
    ($this->scan)($code)->assertJsonPath('data.message', 'Su asistencia cerró a las 09:30. Si llegó, cámbialo en la lista del curso.');
    ($this->sheet)($this->algebra, '2027-01-04 17:00:00Z', '2027-01-04 18:00:00Z');
    ($this->scan)($code)->assertJsonPath('data.message', 'Todavía es temprano. Su asistencia se abre a las 12:00.');
    // Hay una abierta, pero de un curso donde no está
    School::db()->table('attendance_sheets')->where('tenant_id', $this->school->tenant)->delete();
    ($this->sheet)($this->otro, '2027-01-04 14:30:00Z', '2027-01-04 16:00:00Z');
    ($this->as)('admin');
    ($this->scan)($code)->assertJsonPath('data.message', 'No está en el curso que tiene la asistencia abierta ahora.');
    expect(($this->marks)())->toBe([]);
});

it('un carné cambiado puede servir unos días más; uno anulado no, y su asistencia se queda', function (): void {
    ($this->sheet)($this->algebra, '2027-01-04 14:30:00Z', '2027-01-04 16:00:00Z');
    $old = ($this->cards)(['student_ids' => [$this->ana]])[0]['card'];
    ($this->scan)($old['code'])->assertJsonPath('data.result', 'PRESENT');

    $next = $this->school->call('POST', "/student-cards/{$old['id']}/renew", ['days' => 7])->assertOk()->assertJsonPath('data.before.code', $old['code'])->json('data.card');
    // Un segundo clic no hace un tercero
    $this->school->call('POST', "/student-cards/{$old['id']}/renew", ['days' => 7])->assertJsonPath('data.card.id', $next['id']);
    foreach ([$old, $next] as $card) {
        ($this->scan)($card['code'])->assertJsonPath('data.result', 'ALREADY');
    }

    $last = $this->school->call('POST', "/student-cards/{$next['id']}/renew", ['days' => 0])->assertJsonPath('data.before', null)->json('data.card');
    foreach ([$old, $next] as $card) {
        ($this->scan)($card['code'])->assertJsonPath('data.result', 'NO')->assertJsonPath('data.name', 'Ana Prueba')
            ->assertJsonPath('data.message', 'Este carné ya no sirve: se cambió o se anuló el 04/01/2027. Pide el nuevo o pasa su asistencia a mano.');
    }
    $this->school->call('DELETE', "/student-cards/{$last['id']}")->assertOk()->assertJsonPath('data.card', null);
    ($this->scan)($last['code'])->assertJsonPath('data.result', 'NO');
    expect(($this->marks)())->toHaveCount(1)->and($this->school->audit($this->ana))->toContain('card.renewed', 'card.revoked');
});

it('leer sin parar tiene un tope por persona', function (): void {
    ($this->as)('docente');
    for ($i = 0; $i < 120; $i++) {
        ($this->scan)('ZZZZ9999');
    }
    $this->school->call('POST', '/attendance/scan', ['code' => 'ZZZZ9999'])->assertStatus(429)->assertJsonPath('code', 'TOO_MANY');
});

it('a quien se le anuló no se le hace otro solo, hasta que se pide', function (): void {
    $card = ($this->cards)(['course_id' => $this->algebra])[0]['card'];
    $this->school->call('DELETE', "/student-cards/{$card['id']}")->assertOk();
    foreach ([['course_id' => $this->algebra], ['student_ids' => [$this->ana]]] as $whose) {
        expect(($this->cards)($whose)[0]['card'])->toBeNull();
    }
    $this->school->call('POST', '/student-cards', ['course_id' => $this->algebra, 'again' => true])->assertStatus(422);
    $new = ($this->cards)(['student_ids' => [$this->ana], 'again' => true])[0]['card'];
    expect($new['code'])->not->toBe($card['code'])->and(($this->cards)(['student_ids' => [$this->ana], 'again' => true])[0]['card']['id'])->toBe($new['id']);
});

it('leer un carné cuesta lo mismo con un curso que con muchos', function (): void {
    $code = ($this->cards)(['student_ids' => [$this->ana]])[0]['card']['code'];
    ($this->sheet)($this->algebra, '2027-01-04 14:30:00Z', '2027-01-04 16:00:00Z');
    $cost = function (string $who) use ($code): int {
        ($this->as)($who);
        ($this->scan)($code)->assertJsonCount(1, 'data.courses');       // ya marcado: las dos medidas hacen lo mismo
        DB::connection()->flushQueryLog();
        DB::connection()->enableQueryLog();
        ($this->scan)($code)->assertJsonPath('data.result', 'ALREADY');
        $n = count(DB::connection()->getQueryLog());
        DB::connection()->disableQueryLog();

        return $n;
    };
    $before = [$cost('docente'), $cost('admin')];
    for ($i = 0; $i < 8; $i++) {
        // En unos está Ana, sin lista abierta; en otros hay lista abierta y no está
        $course = ($this->course)('docente', [$i % 2 === 0 ? $this->ana : $this->beto], "Más $i");
        $i % 2 === 0 || ($this->sheet)($course, '2027-01-04 14:30:00Z', '2027-01-04 16:00:00Z');
    }
    expect([$cost('docente'), $cost('admin')])->toBe($before)->and($before[0])->toBeGreaterThan(3);
});

it('quien solo es tutor de un curso no marca en él', function (): void {
    $code = ($this->cards)(['student_ids' => [$this->ana]])[0]['card']['code'];
    ($this->sheet)($this->algebra, '2027-01-04 14:30:00Z', '2027-01-04 16:00:00Z');
    foreach (['TUTOR' => 'NO', 'ASSISTANT' => 'PRESENT'] as $role => $result) {
        School::db()->table('course_teachers')->where('tenant_id', $this->school->tenant)->where('course_id', $this->algebra)->update(['role' => $role]);
        ($this->as)('docente');
        ($this->scan)($code)->assertJsonPath('data.result', $result);
    }
});
