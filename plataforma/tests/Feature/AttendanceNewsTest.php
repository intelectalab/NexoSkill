<?php

declare(strict_types=1);

use App\Modules\Agenda\Domain\Events\AttendanceClosed;
use App\Modules\Agenda\Domain\Events\StudentArrived;
use App\Modules\Notices\Application\TellAttendance;
use App\Modules\Notices\Mail\Notice;
use App\Shared\Outbox\DeliverOutbox;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Queue\QueueManager;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Tests\Support\School;

/** Martes 15 de diciembre de 2026, 10 de la mañana en Lima. */
beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2026-12-15 15:00:00');
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'mama' => 'PARENT', 'papa' => 'PARENT', 'otra' => 'PARENT', 'ana' => 'STUDENT', 'beto' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    School::asSystem(function ($db): void {
        $db->table('users')->where('id', $this->ana)->update(['first_name' => 'Ana']);
        $db->table('users')->where('id', $this->beto)->update(['first_name' => 'Beto']);
        // «otra» todavía no está confirmada
        foreach ([['mama', 'ana', now()], ['mama', 'beto', now()], ['papa', 'ana', now()], ['otra', 'ana', null]] as [$family, $student, $at]) {
            $db->table('guardian_links')->insert(['tenant_id' => $this->school->tenant, 'guardian_user_id' => $this->$family, 'student_user_id' => $this->$student, 'relationship' => 'TUTOR', 'verified_at' => $at]);
        }
    });
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->turn = fn (bool $arrival, bool $absence) => School::asSystem(fn ($db) => $db->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['tell_arrival' => $arrival, 'tell_absence' => $absence]));
    ($this->as)('docente');
    $this->course = fn (string $title): string => $this->school->call('POST', '/courses', ['title' => $title])->assertCreated()->json('data.id');
    /** @param array<string, array{string, string}> $marks  por alumno, el estado y quién lo puso */
    $this->sheet = function (string $course, array $marks, string $day = '2026-12-15'): string {
        $id = (string) Str::uuid();
        School::asSystem(function ($db) use ($id, $course, $marks, $day): void {
            $db->table('attendance_sheets')->insert(['id' => $id, 'tenant_id' => $this->school->tenant, 'course_id' => $course, 'held_on' => $day, 'taken_by' => $this->docente]);
            foreach ($marks as $who => [$status, $via]) {
                $db->table('attendance_marks')->insert(['tenant_id' => $this->school->tenant, 'sheet_id' => $id, 'course_id' => $course, 'student_id' => $this->$who, 'status' => $status, 'reason' => $status === 'EXCUSED' ? 'Cita médica' : null, 'via' => $via]);
            }
        });

        return $id;
    };
    $this->arrive = fn (string $course, string $sheet, string $who, bool $late = false) => app(TenantContext::class)->runForTenant($this->school->tenant, fn () => event(new StudentArrived($course, $sheet, $this->$who, now()->toIso8601String(), $late)));
    $this->close = fn (string $course, string $sheet, array $who) => app(TenantContext::class)->runForTenant($this->school->tenant, fn () => event(new AttendanceClosed($course, $sheet, array_map(fn (string $w): string => $this->$w, $who))));
    /** @return list<string> los títulos */
    $this->told = fn (string $who): array => School::db()->table('notifications')->where('tenant_id', $this->school->tenant)->where('user_id', $this->$who)->where('template_code', 'FAMILY')->orderBy('created_at')->pluck('payload')->map(fn (string $p): string => json_decode($p, true)['title'])->all();
    $this->mails = fn (string $who): int => Mail::sent(Notice::class, fn (Notice $m): bool => $m->hasTo("$who@ejemplo.test"))->count();
});

it('nace apagado: nadie recibe nada hasta que la institución lo enciende', function (): void {
    $course = ($this->course)('Álgebra');
    $sheet = ($this->sheet)($course, ['ana' => ['PRESENT', 'OPEN'], 'beto' => ['ABSENT', 'AUTO']]);
    ($this->arrive)($course, $sheet, 'ana');
    ($this->close)($course, $sheet, ['beto']);
    expect(($this->told)('mama'))->toBe([]);

    $this->school->call('GET', '/attendance-news')->assertForbidden();
    $this->school->asAdmin()->call('GET', '/attendance-news')->assertOk()->assertExactJson(['data' => ['arrival' => false, 'absence' => false]]);
    $this->school->call('PUT', '/attendance-news', ['arrival' => true, 'absence' => false])->assertOk()->assertExactJson(['data' => ['arrival' => true, 'absence' => false]]);
    ($this->arrive)($course, $sheet, 'ana');
    ($this->close)($course, $sheet, ['beto']);
    expect(($this->told)('mama'))->toBe(['Ana llegó a las 10:00'])->and(($this->mails)('mama'))->toBe(1);
});

it('un aviso de llegada por hijo y por día, a cada familiar confirmado, aunque marque en varios cursos', function (): void {
    ($this->turn)(true, true);
    [$first, $second] = [($this->course)('Álgebra'), ($this->course)('Física')];
    $sheet = ($this->sheet)($first, ['ana' => ['LATE', 'CARNET'], 'beto' => ['PRESENT', 'CARNET']]);
    ($this->arrive)($first, $sheet, 'ana', true);
    ($this->arrive)($first, $sheet, 'beto');
    $this->travelTo('2026-12-15 17:00:00');
    ($this->arrive)($second, ($this->sheet)($second, ['ana' => ['PRESENT', 'LIVE']]), 'ana');
    expect(($this->told)('mama'))->toBe(['Ana llegó a las 10:00', 'Beto llegó a las 10:00'])
        ->and(($this->told)('papa'))->toBe(['Ana llegó a las 10:00'])->and(($this->told)('otra'))->toBe([])
        ->and(School::db()->table('notifications')->where('user_id', $this->papa)->value('payload'))->toContain('después de la hora de entrada')->toContain('Álgebra');

    // Al otro día vuelve a avisar
    $this->travelTo('2026-12-16 15:00:00');
    ($this->arrive)($first, ($this->sheet)($first, ['ana' => ['PRESENT', 'LIVE']], '2026-12-16'), 'ana');
    expect(($this->told)('papa'))->toBe(['Ana llegó a las 10:00', 'Ana entró a su clase en vivo a las 10:00']);
});

it('una sola falta por día; si llega después, igual se avisa que llegó', function (): void {
    ($this->turn)(true, true);
    [$first, $second] = [($this->course)('Álgebra'), ($this->course)('Física')];
    $marks = ['ana' => ['ABSENT', 'AUTO'], 'beto' => ['PRESENT', 'OPEN']];
    foreach ([$first, $second] as $course) {
        $sheet = ($this->sheet)($course, $marks);
        ($this->close)($course, $sheet, ['ana']);
        ($this->close)($course, $sheet, ['ana']);
    }
    expect(($this->told)('papa'))->toBe(['Ana no registró asistencia hoy, 15 de diciembre']);
    School::asSystem(fn ($db) => $db->table('attendance_marks')->where('tenant_id', $this->school->tenant)->where('sheet_id', $sheet)->where('student_id', $this->ana)->update(['status' => 'LATE', 'via' => 'OPEN']));
    ($this->arrive)($second, $sheet, 'ana', true);
    expect(($this->told)('papa'))->toBe(['Ana no registró asistencia hoy, 15 de diciembre', 'Ana llegó a las 10:00']);
});

it('no dice que faltó si ya llegó a otra clase, si el docente lo corrigió, si no es de hoy o si nadie pasó lista', function (): void {
    ($this->turn)(true, true);
    [$first, $second] = [($this->course)('Álgebra'), ($this->course)('Física')];
    ($this->sheet)($first, ['ana' => ['PRESENT', 'TEACHER']]);
    ($this->close)($second, ($this->sheet)($second, ['ana' => ['ABSENT', 'AUTO'], 'beto' => ['PRESENT', 'OPEN']]), ['ana']);
    // El evento dice que faltó, pero su marca ya cambió
    ($this->close)($second, ($this->sheet)($second, ['beto' => ['EXCUSED', 'TEACHER']]), ['beto']);
    ($this->close)($second, ($this->sheet)($second, ['ana' => ['ABSENT', 'TEACHER'], 'beto' => ['PRESENT', 'TEACHER']], '2026-12-14'), ['ana']);
    ($this->arrive)($second, ($this->sheet)($second, ['ana' => ['PRESENT', 'TEACHER']], '2026-12-14'), 'ana');
    expect(($this->told)('papa'))->toBe([])->and(($this->told)('mama'))->toBe([]);

    $this->travelTo('2026-12-16 15:00:00');
    ($this->close)($first, ($this->sheet)($first, ['ana' => ['ABSENT', 'AUTO'], 'beto' => ['ABSENT', 'AUTO']], '2026-12-16'), ['ana', 'beto']);
    ($this->close)($first, ($this->sheet)($first, [], '2026-12-16'), ['ana']);
    expect(($this->told)('papa'))->toBe([]);
});

it('si pasó lista el docente no inventa una hora de llegada, y con la lista abierta todavía no hay falta', function (): void {
    ($this->turn)(true, true);
    $course = ($this->course)('Álgebra');
    $sheet = ($this->sheet)($course, ['ana' => ['PRESENT', 'TEACHER'], 'beto' => ['ABSENT', 'TEACHER']]);
    School::asSystem(fn ($db) => $db->table('attendance_sheets')->where('tenant_id', $this->school->tenant)->where('id', $sheet)->update(['mode' => 'OPEN', 'opens_at' => now()->subHour(), 'closes_at' => now()->addHour()]));
    ($this->arrive)($course, $sheet, 'ana');
    ($this->close)($course, $sheet, ['beto']);
    expect(($this->told)('mama'))->toBe(['Ana asistió hoy, 15 de diciembre']);
    $this->travelTo('2026-12-15 16:00:00');
    ($this->close)($course, $sheet, ['beto']);
    expect(($this->told)('mama'))->toBe(['Ana asistió hoy, 15 de diciembre', 'Beto no registró asistencia hoy, 15 de diciembre']);
});

it('cada familiar lo apaga por hijo, sin tocar lo del otro, y solo el suyo', function (): void {
    ($this->as)('mama');
    // La institución no manda ninguno: no hay nada que apagar
    $this->school->call('GET', "/family/{$this->ana}/attendance")->assertOk()->assertJsonPath('data.news', null);
    ($this->turn)(true, false);
    $this->school->call('GET', "/family/{$this->ana}/attendance")->assertOk()->assertJsonPath('data.news', true);
    $this->school->call('PUT', "/family/{$this->ana}/attendance/news", ['on' => false])->assertOk()->assertJsonPath('data.news', false);
    $this->school->call('PUT', "/family/{$this->beto}/attendance/news", [])->assertUnprocessable();
    $this->school->call('PUT', "/family/{$this->docente}/attendance/news", ['on' => false])->assertNotFound();
    ($this->as)('otra');
    $this->school->call('PUT', "/family/{$this->ana}/attendance/news", ['on' => true])->assertNotFound();

    ($this->as)('docente');
    $course = ($this->course)('Álgebra');
    $sheet = ($this->sheet)($course, ['ana' => ['PRESENT', 'OPEN'], 'beto' => ['PRESENT', 'OPEN']]);
    ($this->arrive)($course, $sheet, 'ana');
    ($this->arrive)($course, $sheet, 'beto');
    expect(($this->told)('mama'))->toBe(['Beto llegó a las 10:00'])->and(($this->told)('papa'))->toBe(['Ana llegó a las 10:00']);
});

it('respeta el correo apagado y la noche', function (): void {
    ($this->turn)(true, true);
    // El reloj de la base no viaja: se mira cuándo puede salir, sin enviarlo
    Queue::fake([DeliverOutbox::class]);
    School::asSystem(fn ($db) => $db->table('notification_preferences')->insert(['tenant_id' => $this->school->tenant, 'user_id' => $this->papa, 'channel' => 'EMAIL', 'is_enabled' => false, 'quiet_hours' => true]));
    $this->travelTo('2026-12-16 02:00:00');      // 9 de la noche del martes en Lima
    $course = ($this->course)('Álgebra');
    ($this->close)($course, ($this->sheet)($course, ['ana' => ['ABSENT', 'AUTO'], 'beto' => ['PRESENT', 'OPEN']]), ['ana']);
    expect(($this->told)('papa'))->toBe(['Ana no registró asistencia hoy, 15 de diciembre'])->and(($this->told)('mama'))->toHaveCount(1)

        ->and(School::db()->table('outbox_events')->where('tenant_id', $this->school->tenant)->where('dedupe_key', 'like', "absent:%|{$this->mama}")->value('available_at'))->toStartWith('2026-12-16 13:00:00')
        ->and(School::db()->table('outbox_events')->where('tenant_id', $this->school->tenant)->where('dedupe_key', 'like', "absent:%|{$this->papa}")->exists())->toBeFalse();
});

it('va en cola, y si la cola falla la marca no se entera', function (): void {
    Queue::fake();
    $course = ($this->course)('Álgebra');
    $sheet = ($this->sheet)($course, ['ana' => ['PRESENT', 'OPEN']]);
    ($this->arrive)($course, $sheet, 'ana');
    ($this->close)($course, $sheet, []);
    Queue::assertPushed(TellAttendance::class, 1);

    Exceptions::fake();
    Queue::swap(new class extends QueueManager
    {
        public function __construct() {}

        public function connection($name = null): never
        {
            throw new RuntimeException('Sin cola');
        }
    });
    ($this->arrive)($course, $sheet, 'ana');
    Exceptions::assertReported(fn (RuntimeException $e): bool => $e->getMessage() === 'Sin cola');
});
