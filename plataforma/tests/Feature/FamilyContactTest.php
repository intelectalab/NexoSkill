<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2026-12-21 15:00:00');
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ajena' => 'TEACHER', 'admin' => 'COORDINATOR', 'jefa' => 'COORDINATOR', 'luis' => 'STUDENT', 'beto' => 'STUDENT', 'rosa' => 'PARENT', 'papa' => 'PARENT', 'otra' => 'PARENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $this->$name)->update(['first_name' => ucfirst($name)]));
    }
    School::asSystem(function ($db): void {
        foreach ([['rosa', 'luis'], ['papa', 'luis'], ['otra', 'beto']] as [$family, $student]) {
            $db->table('guardian_links')->insert(['tenant_id' => $this->school->tenant, 'guardian_user_id' => $this->$family, 'student_user_id' => $this->$student, 'relationship' => 'TUTOR', 'verified_at' => now()]);
        }
    });
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    /** Un curso publicado del docente. */
    $this->open = function (array $students, ?string $level = null): string {
        ($this->as)('docente');
        $course = $this->school->call('POST', '/courses', ['title' => 'Sala Amarilla'])->json('data');
        $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => 'Uno', 'type' => 'TEXT', 'text' => 'x'])->assertCreated();
        $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => $students]);
        School::asSystem(fn ($db) => $db->table('courses')->where('id', $course['id'])->update(['level' => $level]));
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

        return $course['id'];
    };
    $this->announce = fn (array $more) => $this->school->call('POST', '/announcements', ['title' => 'Paseo', 'body' => 'Traer gorra', 'audience' => 'PARENTS', 'course_id' => null, 'until' => null, 'email' => false, 'needs_ack' => true, ...$more]);
    $this->told = fn (string $kind): array => School::db()->table('notifications')->where('tenant_id', $this->school->tenant)->where('template_code', $kind)->pluck('user_id')->sort()->values()->all();
    $this->sorted = fn (string ...$ids): array => collect($ids)->sort()->values()->all();
});

it('un anuncio de un curso llega a las familias de sus alumnos, que confirman que lo leyeron', function (): void {
    $course = ($this->open)([$this->luis]);
    ($this->announce)(['course_id' => $course])->assertCreated()->assertJsonPath('data.0.acks', ['done' => 0, 'of' => 2])->assertJsonPath('data.0.acked', null);
    $id = School::db()->table('announcements')->where('tenant_id', $this->school->tenant)->value('id');
    expect(($this->told)('ANNOUNCEMENT'))->toBe(($this->sorted)($this->rosa, $this->papa));

    // Ni el alumno ni la familia de otro lo ven ni lo confirman
    foreach (['luis', 'otra'] as $who) {
        ($this->as)($who);
        $this->school->call('GET', '/announcements')->assertJsonPath('data', []);
        $this->school->call('POST', "/announcements/$id/ack")->assertNotFound();
    }
    ($this->as)('rosa');
    $this->school->call('GET', '/announcements')->assertJsonPath('data.0.acked', false)->assertJsonPath('data.0.acks', null)->assertJsonPath('data.0.course', 'Sala Amarilla');
    $this->school->call('POST', "/announcements/$id/ack")->assertOk()->assertJsonPath('data.0.acked', true);
    $this->school->call('POST', "/announcements/$id/ack")->assertOk();
    $this->school->call('GET', "/announcements/$id/missing")->assertForbidden();

    ($this->as)('docente');
    $this->school->call('GET', '/announcements')->assertJsonPath('data.0.acks', ['done' => 1, 'of' => 2]);
    $this->school->call('GET', "/announcements/$id/missing")->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $this->papa)->assertJsonPath('data.0.students', 'Luis Prueba');
    // Recordarlo dos veces el mismo día avisa una vez, y solo a quien falta
    $this->school->call('POST', "/announcements/$id/remind")->assertOk();
    $this->school->call('POST', "/announcements/$id/remind")->assertOk();
    expect(School::db()->table('notifications')->where('tenant_id', $this->school->tenant)->where('dedupe_key', 'like', '%2026-12-21')->pluck('user_id')->all())->toBe([$this->papa]);

    ($this->as)('ajena');
    $this->school->call('GET', "/announcements/$id/missing")->assertForbidden();
    ($this->as)('docente');
    $this->school->call('DELETE', "/announcements/$id")->assertOk();
    expect(($this->told)('ANNOUNCEMENT'))->toBe([]);
});

it('lo de un curso sigue siendo solo para sus alumnos si no se pide otra cosa, y confirma quien lo recibe', function (): void {
    $course = ($this->open)([$this->luis]);
    ($this->announce)(['course_id' => $course, 'audience' => null])->assertCreated()->assertJsonPath('data.0.audience', 'STUDENTS')->assertJsonPath('data.0.acks', ['done' => 0, 'of' => 1]);
    expect(($this->told)('ANNOUNCEMENT'))->toBe([$this->luis]);
    ($this->as)('rosa');
    $this->school->call('GET', '/announcements')->assertJsonPath('data', []);

    ($this->as)('docente');
    ($this->announce)(['course_id' => $course, 'audience' => 'TEACHERS'])->assertJsonValidationErrorFor('audience');
    ($this->announce)([])->assertForbidden();
    ($this->as)('admin');
    ($this->announce)(['audience' => 'ALL'])->assertCreated()->assertJsonPath('data.0.acks.of', 7);
});

it('lo que se lee a los niños no les abre el anuncio de su familia', function (): void {
    $course = ($this->open)([$this->luis], 'KINDER');
    ($this->announce)(['course_id' => $course, 'spoken' => 'Mañana trae una hoja seca'])->assertCreated();
    ($this->as)('luis');
    $this->school->call('GET', '/announcements')->assertJsonPath('data', []);
    $this->school->call('GET', '/learn/courses/spoken')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.text', 'Mañana trae una hoja seca');
    ($this->as)('beto');
    $this->school->call('GET', '/learn/courses/spoken')->assertJsonPath('data', []);
});

it('la familia y el docente se escriben, y nadie más lee la conversación', function (): void {
    ($this->open)([$this->luis]);
    ($this->as)('rosa');
    $this->school->call('GET', '/messages/contacts')->assertJsonCount(2, 'data')->assertJsonPath('data.0.person', 'Docente Prueba')->assertJsonPath('data.0.detail', 'Sala Amarilla')->assertJsonPath('data.1.person_id', null);
    $id = $this->school->call('POST', '/messages', ['student_id' => $this->luis, 'person_id' => $this->docente, 'body' => 'Luis durmió poco'])->assertCreated()->assertJsonPath('data.with', 'Docente Prueba')->json('data.id');
    // Seguir escribiendo va a la misma conversación, y no avisa otra vez hasta que la lea
    $this->school->call('POST', '/messages', ['student_id' => $this->luis, 'person_id' => $this->docente, 'body' => '¿Me avisa cómo está?'])->assertJsonPath('data.id', $id)->assertJsonCount(2, 'data.messages');
    expect(($this->told)('MESSAGE'))->toBe([$this->docente]);

    foreach (['papa', 'otra', 'ajena', 'admin'] as $who) {
        ($this->as)($who);
        $this->school->call('GET', '/messages')->assertJsonPath('data', []);
        $this->school->call('GET', "/messages/$id")->assertNotFound();
        $this->school->call('POST', "/messages/$id", ['body' => 'x'])->assertNotFound();
    }
    ($this->as)('luis');
    $this->school->call('GET', '/messages')->assertForbidden();

    ($this->as)('docente');
    $this->school->call('GET', '/messages')->assertJsonPath('data.0.unread', 2)->assertJsonPath('data.0.with', 'Rosa Prueba')->assertJsonPath('data.0.last', '¿Me avisa cómo está?');
    $this->school->call('GET', "/messages/$id")->assertJsonPath('data.unread', 0)->assertJsonPath('data.messages.0.body', 'Luis durmió poco')->assertJsonPath('data.messages.0.mine', false);
    $this->school->call('POST', "/messages/$id", ['body' => 'Llegó contento'])->assertOk()->assertJsonPath('data.messages.2.mine', true);
    $this->school->call('POST', "/messages/$id", ['body' => '  '])->assertJsonValidationErrorFor('body');
    expect(($this->told)('MESSAGE'))->toBe(($this->sorted)($this->docente, $this->rosa));
});

it('a la administración la atiende cualquiera de ellos', function (): void {
    ($this->as)('rosa');
    $id = $this->school->call('POST', '/messages', ['student_id' => $this->luis, 'person_id' => null, 'body' => 'Una constancia'])->assertCreated()->assertJsonPath('data.with', null)->json('data.id');
    expect(($this->told)('MESSAGE'))->toBe(($this->sorted)($this->admin, $this->jefa));
    ($this->as)('jefa');
    $this->school->call('POST', "/messages/$id", ['body' => 'Ya la hacemos'])->assertOk();
    // El administrador empieza una con cualquier familia y cae en la misma
    ($this->as)('admin');
    $this->school->call('GET', '/messages/contacts?q=rosa')->assertJsonCount(1, 'data');
    $this->school->call('POST', '/messages', ['student_id' => $this->luis, 'person_id' => $this->rosa, 'body' => 'Lista'])->assertJsonPath('data.id', $id)->assertJsonPath('data.messages.1.author', 'Jefa Prueba');
});

it('solo se escribe a quien corresponde, y al terminar el vínculo o el curso queda para leer', function (): void {
    $course = ($this->open)([$this->luis]);
    $send = fn (string $student, ?string $to) => $this->school->call('POST', '/messages', ['student_id' => $student, 'person_id' => $to, 'body' => 'Hola']);
    ($this->as)('rosa');
    foreach ([[$this->beto, $this->docente], [$this->luis, $this->ajena], [$this->luis, $this->admin], [$this->luis, $this->papa], [$this->luis, (string) Str::uuid()]] as [$student, $to]) {
        $send($student, $to)->assertNotFound();
    }
    ($this->as)('docente');
    $this->school->call('GET', '/messages/contacts?q=beto')->assertJsonPath('data', []);
    $send($this->beto, $this->otra)->assertNotFound();
    $send($this->luis, $this->otra)->assertNotFound();
    $send($this->luis, null)->assertNotFound();
    $id = $send($this->luis, $this->rosa)->assertCreated()->json('data.id');

    $this->school->call('DELETE', "/courses/$course/participants/{$this->luis}");
    $this->school->call('GET', "/messages/$id")->assertOk()->assertJsonPath('data.can_write', false);
    $this->school->call('POST', "/messages/$id", ['body' => 'x'])->assertForbidden();
});

it('la familia manda el motivo de una falta y el docente decide', function (): void {
    $course = ($this->open)([$this->luis, $this->beto]);
    $this->school->call('PUT', "/courses/$course/attendance", ['date' => '2026-12-18', 'title' => null, 'marks' => [['student_id' => $this->luis, 'status' => 'ABSENT'], ['student_id' => $this->beto, 'status' => 'PRESENT']]])->assertOk();
    $sheet = School::db()->table('attendance_sheets')->where('tenant_id', $this->school->tenant)->value('id');
    $send = fn (string $student, string $reason) => $this->school->call('POST', "/family/$student/attendance/$sheet/excuse", ['reason' => $reason]);

    ($this->as)('otra');
    $send($this->luis, 'x')->assertNotFound();
    $send($this->beto, 'x')->assertJsonValidationErrorFor('reason');
    ($this->as)('rosa');
    $send($this->luis, ' ')->assertJsonValidationErrorFor('reason');
    $send($this->luis, 'Fiebre')->assertOk()->assertJsonPath('data.days.0.excuse', ['status' => 'PENDING', 'reason' => 'Fiebre'])->assertJsonPath('data.days.0.status', 'ABSENT');
    expect(($this->told)('FAMILY'))->toBe([$this->docente]);

    $decide = fn (bool $accept) => $this->school->call('POST', "/attendance/$sheet/excuses/{$this->luis}", ['accept' => $accept]);
    ($this->as)('ajena');
    $decide(true)->assertForbidden();
    ($this->as)('docente');
    $this->school->call('GET', "/courses/$course/attendance")->assertJsonPath('data.excuses.0.student', 'Luis Prueba')->assertJsonPath('data.excuses.0.reason', 'Fiebre');
    $decide(false)->assertOk()->assertJsonPath('data.excuses', []);

    // No aceptada, puede mandar otro motivo
    ($this->as)('rosa');
    $this->school->call('GET', "/family/{$this->luis}/attendance")->assertJsonPath('data.days.0.excuse.status', 'REJECTED');
    $send($this->luis, 'Cita médica')->assertOk();
    ($this->as)('docente');
    $decide(true)->assertOk();
    $decide(false)->assertOk();
    ($this->as)('rosa');
    $this->school->call('GET', "/family/{$this->luis}/attendance")->assertJsonPath('data.days.0.status', 'EXCUSED')->assertJsonPath('data.days.0.reason', 'Cita médica')->assertJsonPath('data.days.0.excuse', null)->assertJsonPath('data.total.percent', null);
    $send($this->luis, 'Otra vez')->assertJsonValidationErrorFor('reason');
});

it('la agenda del día llega a la familia cuando la docente la envía, sin los que faltaron', function (): void {
    $course = ($this->open)([$this->luis, $this->beto], 'KINDER');
    $this->school->call('PUT', "/courses/$course/attendance", ['date' => '2026-12-21', 'title' => null, 'marks' => [['student_id' => $this->luis, 'status' => 'PRESENT'], ['student_id' => $this->beto, 'status' => 'ABSENT']]]);
    $this->school->call('GET', "/courses/$course/day")->assertOk()->assertJsonPath('data.day', '2026-12-21')->assertJsonPath('data.absent', 1)->assertJsonCount(1, 'data.students')->assertJsonPath('data.students.0.ate', 'ALL')->assertJsonPath('data.sent_at', null);
    $save = fn (bool $send, array $more = [], string $day = '2026-12-21') => $this->school->call('PUT', "/courses/$course/day", ['day' => $day, 'send' => $send, 'notes' => [['student_id' => $this->luis, 'ate' => 'SOME', 'rested' => false, 'mood' => 'CALM', 'note' => 'Pintó', ...$more], ['student_id' => $this->beto, 'ate' => 'ALL', 'rested' => true, 'mood' => 'HAPPY', 'note' => null]]]);
    $save(false)->assertOk()->assertJsonPath('data.students.0.note', 'Pintó')->assertJsonPath('data.sent_at', null);
    $save(false, [], '2026-12-22')->assertJsonValidationErrorFor('day');
    $save(false, ['mood' => 'MAD'])->assertJsonValidationErrorFor('notes.0.mood');

    ($this->as)('rosa');
    $this->school->call('GET', "/family/{$this->luis}")->assertJsonPath('data.kinder.days', []);
    ($this->as)('docente');
    $save(true)->assertOk();
    $save(true, ['note' => 'Pintó y cantó'])->assertOk();
    // Un solo aviso, y a nadie por el que faltó
    expect(($this->told)('FAMILY'))->toBe(($this->sorted)($this->rosa, $this->papa));
    ($this->as)('rosa');
    $this->school->call('GET', "/family/{$this->luis}")->assertJsonCount(1, 'data.kinder.days')->assertJsonPath('data.kinder.days.0.note', 'Pintó y cantó')->assertJsonPath('data.kinder.days.0.rested', false);
    ($this->as)('otra');
    $this->school->call('GET', "/family/{$this->beto}")->assertJsonPath('data.kinder.days', []);
});

it('los avances por área los marca la docente y los ve la familia', function (): void {
    $course = ($this->open)([$this->luis], 'KINDER');
    $path = "/courses/$course/areas/{$this->luis}";
    $this->school->call('PUT', $path, ['levels' => ['MATH' => 'ACHIEVED', 'MOTOR' => 'START'], 'comment' => 'Cuenta hasta diez'])->assertOk()->assertJsonPath('data.0.levels.MATH', 'ACHIEVED');
    $this->school->call('PUT', $path, ['levels' => ['ART' => 'START']])->assertJsonValidationErrorFor('levels');
    $this->school->call('PUT', $path, ['levels' => ['MATH' => 'A']])->assertJsonValidationErrorFor('levels.MATH');
    $this->school->call('PUT', "/courses/$course/areas/{$this->beto}", ['levels' => []])->assertNotFound();
    ($this->as)('ajena');
    $this->school->call('GET', "/courses/$course/areas")->assertForbidden();
    ($this->as)('rosa');
    $this->school->call('GET', "/family/{$this->luis}")->assertJsonPath('data.kinder.areas.0.levels', ['MATH' => 'ACHIEVED', 'MOTOR' => 'START'])->assertJsonPath('data.kinder.areas.0.comment', 'Cuenta hasta diez');
    // El alumno no: es para su familia
    ($this->as)('luis');
    $this->school->call('GET', "/courses/$course/areas")->assertForbidden();
});

it('en un curso que no es de kinder no hay agenda del día ni áreas', function (): void {
    $course = ($this->open)([$this->luis]);
    $this->school->call('GET', "/courses/$course/day")->assertNotFound();
    $this->school->call('GET', "/courses/$course/areas")->assertNotFound();
    ($this->as)('rosa');
    $this->school->call('GET', "/family/{$this->luis}")->assertJsonPath('data.kinder', null);
});

it('un anuncio que se pone delante sale al entrar hasta que cada quien lo cierra, y cerrarlo no es confirmarlo', function (): void {
    ($this->as)('admin');
    ($this->announce)(['audience' => 'ALL', 'popup' => true])->assertCreated();
    ($this->announce)(['audience' => 'STUDENTS', 'title' => 'Solo alumnos', 'needs_ack' => false, 'popup' => true])->assertCreated();
    ($this->announce)(['audience' => 'ALL', 'title' => 'Sin ventana', 'needs_ack' => false])->assertCreated();
    $id = School::db()->table('announcements')->where('tenant_id', $this->school->tenant)->where('title', 'Paseo')->value('id');
    $plain = School::db()->table('announcements')->where('tenant_id', $this->school->tenant)->where('title', 'Sin ventana')->value('id');
    // A quien lo escribió no se le pone delante
    $this->school->call('GET', '/announcements/entering')->assertJsonPath('data', []);

    foreach (['luis' => 2, 'docente' => 1, 'jefa' => 1, 'rosa' => 1] as $who => $many) {
        ($this->as)($who);
        $this->school->call('GET', '/announcements/entering')->assertOk()->assertJsonCount($many, 'data');
        $this->school->call('POST', "/announcements/$plain/close")->assertNotFound();
        $this->school->call('POST', "/announcements/$id/close")->assertNoContent();
        $this->school->call('POST', "/announcements/$id/close")->assertNoContent();
        $this->school->call('GET', '/announcements/entering')->assertJsonCount($many - 1, 'data');
    }
    // Sigue por confirmar, y por eso va primero
    $this->school->call('GET', '/announcements')->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.acked', false);
    expect(School::db()->table('announcement_acks')->where('announcement_id', $id)->count())->toBe(0);

    ($this->as)('papa');
    $this->school->call('GET', '/announcements/entering')->assertJsonPath('data.0.ack', true);
    $this->school->call('POST', "/announcements/$id/ack")->assertOk();
    $this->school->call('GET', '/announcements/entering')->assertJsonPath('data.0.ack', false);
});
