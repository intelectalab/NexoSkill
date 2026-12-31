<?php

declare(strict_types=1);

use App\Modules\Identity\Http\Authenticate;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Routing\Route as RegisteredRoute;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2026-12-21 15:00:00');
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'admin' => 'COORDINATOR', 'luis' => 'STUDENT', 'beto' => 'STUDENT', 'rosa' => 'PARENT', 'otra' => 'PARENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test", birthDate: $name === 'luis' ? '2012-01-01' : '2000-01-01');
    }
    // Luis tiene 14: no necesita autorización para entrar
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->link = fn (string $family, string $student, string $as = 'MADRE') => $this->school->call('POST', "/people/$family/children", ['student_id' => $student, 'relationship' => $as]);
    $this->confirm = fn (string $family, string $student) => $this->school->call('POST', "/people/$family/children/$student/confirm");
    $this->task = fn (?string $due, string $late = 'NO'): array => ['type' => 'TASK', 'graded' => ['text' => 'Escribe', 'due_at' => $due, 'late' => $late, 'penalty' => null, 'allow_text' => true, 'allow_file' => false, 'types' => ['PDF'], 'max_files' => 1, 'max_mb' => 5, 'criteria' => []]];

    /** Un curso publicado del docente, con esos elementos y esos alumnos. */
    $this->open = function (array $items, array $students, string $title = 'Comunicación'): string {
        ($this->as)('docente');
        $course = $this->school->call('POST', '/courses', ['title' => $title])->json('data');
        foreach ($items as $n => $item) {
            $last = $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => "Elemento $n", 'type' => 'TEXT', 'text' => 'x', ...$item])->assertCreated();
        }
        $this->items = array_column($last->json('data.sections.0.items'), 'id');
        $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => $students]);
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

        return $course['id'];
    };
    $this->mine = fn (string $family, string $student) => ($this->as)('admin') && ($this->link)($family, $student)->assertCreated() && ($this->confirm)($family, $student)->assertOk() && ($this->as)($family === $this->rosa ? 'rosa' : 'otra');
});

it('la familia no ve nada hasta que la institución confirma el vínculo, y deja de ver si lo retira', function (): void {
    $course = ($this->open)([[]], [$this->luis]);
    ($this->as)('admin');
    ($this->link)($this->rosa, $this->luis)->assertCreated()->assertJsonPath('data.children.0.confirmed', false)->assertJsonPath('data.children.0.adult', false);

    $paths = ["/family/{$this->luis}", "/family/{$this->luis}/attendance", "/family/{$this->luis}/courses/$course"];
    ($this->as)('rosa');
    // Tampoco dice de quién es el vínculo que falta confirmar
    $this->school->call('GET', '/family')->assertOk()->assertExactJson(['data' => ['children' => [], 'waiting' => 1]]);
    foreach ($paths as $path) {
        $this->school->call('GET', $path)->assertNotFound();
    }

    ($this->as)('admin');
    ($this->confirm)($this->rosa, $this->luis)->assertOk()->assertJsonPath('data.children.0.confirmed', true);
    ($this->confirm)($this->rosa, $this->luis)->assertOk();
    ($this->as)('rosa');
    $this->school->call('GET', '/family')->assertJsonPath('data.waiting', 0)->assertJsonPath('data.children.0.id', $this->luis)->assertJsonPath('data.children.0.relationship', 'MADRE');
    foreach ($paths as $path) {
        $this->school->call('GET', $path)->assertOk();
    }
    // Un solo aviso a cada uno: ella ya puede mirar y él sabe quién lo mira
    expect(School::db()->table('notifications')->where('tenant_id', $this->school->tenant)->where('template_code', 'FAMILY')->pluck('user_id')->sort()->values()->all())->toBe(collect([$this->rosa, $this->luis])->sort()->values()->all());

    ($this->as)('admin');
    $this->school->call('DELETE', "/people/{$this->rosa}/children/{$this->luis}")->assertOk()->assertJsonPath('data.children', []);
    $this->school->call('DELETE', "/people/{$this->rosa}/children/{$this->luis}")->assertNotFound();
    ($this->as)('rosa');
    foreach ($paths as $path) {
        $this->school->call('GET', $path)->assertNotFound();
    }
    expect(array_values(array_filter($this->school->audit($this->rosa), fn (string $a): bool => str_starts_with($a, 'family.'))))->toBe(['family.linked', 'family.confirmed', 'family.unlinked']);
});

it('una familia no ve al hijo de otra, ni a un alumno de otra institución', function (): void {
    $course = ($this->open)([[]], [$this->luis, $this->beto]);
    ($this->mine)($this->otra, $this->beto);
    ($this->mine)($this->rosa, $this->luis);
    foreach (["/family/{$this->beto}", "/family/{$this->beto}/attendance", "/family/{$this->beto}/courses/$course", '/family/'.Str::uuid(), "/family/{$this->luis}/courses/".Str::uuid()] as $path) {
        $this->school->call('GET', $path)->assertNotFound();
    }

    $elsewhere = (new School($this))->person(email: 'x@ejemplo.test');
    ($this->as)('admin');
    ($this->link)($this->rosa, $elsewhere)->assertJsonValidationErrorFor('student_id');
});

it('solo el administrador vincula, y solo a un alumno con una familia', function (): void {
    foreach (['docente', 'luis', 'rosa'] as $who) {
        ($this->as)($who);
        ($this->link)($this->rosa, $this->luis)->assertForbidden();
        ($this->confirm)($this->rosa, $this->luis)->assertForbidden();
        $this->school->call('DELETE', "/people/{$this->rosa}/children/{$this->luis}")->assertForbidden();
    }
    ($this->as)('admin');
    ($this->link)($this->docente, $this->luis)->assertNotFound();
    ($this->link)($this->rosa, $this->docente)->assertJsonValidationErrorFor('student_id');
    ($this->link)($this->rosa, $this->luis, 'VECINO')->assertJsonValidationErrorFor('relationship');
    ($this->confirm)($this->rosa, $this->luis)->assertNotFound();
    ($this->link)($this->rosa, $this->luis)->assertCreated();
    ($this->link)($this->rosa, $this->luis)->assertJsonValidationErrorFor('student_id');
});

it('el administrador encuentra a la familia por su hijo y ve cuáles faltan confirmar', function (): void {
    School::asSystem(fn ($db) => $db->table('users')->where('id', $this->luis)->update(['first_name' => 'Luis', 'last_name' => 'Rojas']));
    ($this->as)('admin');
    ($this->link)($this->rosa, $this->luis);
    ($this->link)($this->otra, $this->beto)->assertJsonPath('data.children.0.adult', true);
    ($this->confirm)($this->otra, $this->beto);

    $ids = fn (string $query): array => array_column($this->school->call('GET', "/people?role=PARENT$query")->assertOk()->json('data'), 'id');
    expect($ids(''))->toHaveCount(2)->and($ids('&q=rojas'))->toBe([$this->rosa])->and($ids('&pending=1'))->toBe([$this->rosa]);
    // Entre los alumnos la familia no aparece, ni ellos traen hijos
    $this->school->call('GET', '/people?role=STUDENT&q=rojas')->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.children', []);
});

it('una familia solo llega a las rutas que la nombran', function (): void {
    $this->withoutMiddleware(ThrottleRequests::class);
    ($this->as)('rosa');
    $open = $closed = 0;
    foreach (Route::getRoutes()->getRoutes() as $route) {
        assert($route instanceof RegisteredRoute);
        $needs = array_values(array_filter($route->gatherMiddleware(), fn (mixed $m): bool => is_string($m) && ($m === 'person' || str_starts_with($m, 'person:') || str_starts_with($m, Authenticate::class))));
        if ($needs === [] || ! str_starts_with($route->uri(), 'api/v1/')) {
            continue;
        }
        if (str_contains($needs[count($needs) - 1], 'PARENT')) {
            expect($route->uri())->toMatch('#^api/v1/(family|session/child$|notices|announcements|messages|popups/mine$|me/|support(?!/desk))#');
            $open++;

            continue;
        }
        $path = Str::after((string) preg_replace('/\{\w+\??\}/', (string) Str::uuid(), $route->uri()), 'api/v1');
        $status = $this->school->call($route->methods()[0], $path)->getStatusCode();
        // Un archivo pide antes su firma: 403 también
        expect($status)->toBe(403, "{$route->methods()[0]} $path");
        $closed++;
    }
    expect($open)->toBeGreaterThan(8)->and($closed)->toBeGreaterThan(100);
});

it('la familia ve las mismas notas, asistencia y tareas que el alumno', function (): void {
    $course = ($this->open)([
        ($this->task)('2026-12-24T20:00:00Z'), ($this->task)('2026-12-22T20:00:00Z', 'YES'), ($this->task)(null), [],
        ['rule' => ['closes_at' => '2026-12-23T10:00:00Z']], [...($this->task)(null), 'rule' => ['opens_at' => '2027-01-05T10:00:00Z']], [...($this->task)(null), 'rule' => ['visible' => false]],
    ], [$this->luis]);
    $marks = fn (string $date, string $status, ?string $why = null) => $this->school->call('PUT', "/courses/$course/attendance", ['date' => $date, 'title' => null, 'marks' => [['student_id' => $this->luis, 'status' => $status, 'reason' => $why]]])->assertOk();
    $marks('2026-12-14', 'PRESENT');
    $marks('2026-12-15', 'ABSENT');
    $marks('2026-12-16', 'EXCUSED', 'Cita médica');
    ($this->as)('luis');
    $this->school->call('PUT', "/learn/courses/$course/tasks/{$this->items[0]}", ['text' => 'Mi trabajo', 'file_ids' => [], 'submit' => true])->assertOk();
    ($this->as)('docente');
    $this->school->call('POST', '/task-works/'.School::db()->table('task_submissions')->where('tenant_id', $this->school->tenant)->where('course_id', $course)->value('id').'/grade', ['grade' => '16'])->assertOk();
    ($this->as)('luis');
    $his = $this->school->call('GET', "/learn/courses/$course/grades")->json('data');
    $days = $this->school->call('GET', "/learn/courses/$course/attendance")->json('data');

    ($this->mine)($this->rosa, $this->luis);
    $seen = $this->school->call('GET', "/family/{$this->luis}")->assertOk()->json('data');
    expect($seen['attendance'])->toBe($days['counts'])->and($seen['courses'][0]['final'])->toBe($his['final'])->and($seen['courses'][0]['graded'])->toBe(1);
    // Lo entregado, lo oculto, lo que no se abre y la lectura sin fecha no están pendientes
    expect(array_map(fn (array $p): string => "{$p['title']} {$p['state']}", $seen['pending']))->toBe(['Elemento 1 OPEN', 'Elemento 4 OPEN', 'Elemento 2 OPEN']);

    $detail = $this->school->call('GET', "/family/{$this->luis}/courses/$course")->assertOk()->json('data');
    expect($detail['grades'])->toBe($his)->and(array_column($detail['work'], 'done', 'title')['Elemento 0'])->toBeTrue();
    $attendance = $this->school->call('GET', "/family/{$this->luis}/attendance")->assertOk()->json('data');
    expect(array_column($attendance['days'], 'status'))->toBe(['EXCUSED', 'ABSENT', 'PRESENT'])->and($attendance['days'][0]['reason'])->toBe('Cita médica')->and($attendance['courses'][0]['counts'])->toBe($days['counts']);

    // Pasado el plazo: una todavía se recibe tarde y la otra ya cerró
    $this->travelTo('2026-12-23 15:00:00');
    ($this->as)('rosa');
    expect(array_column($this->school->call('GET', "/family/{$this->luis}")->json('data.pending'), 'state', 'title'))->toBe(['Elemento 1' => 'LATE', 'Elemento 4' => 'CLOSED', 'Elemento 2' => 'OPEN']);
});

it('un anuncio llega a las familias si es para todos o para ellas', function (): void {
    ($this->as)('admin');
    foreach (['ALL', 'STUDENTS', 'TEACHERS', 'PARENTS'] as $audience) {
        $this->school->call('POST', '/announcements', ['title' => $audience, 'body' => 'x', 'audience' => $audience, 'until' => null, 'email' => false])->assertCreated();
    }
    $titles = fn (): array => collect($this->school->call('GET', '/announcements')->assertOk()->json('data'))->pluck('title')->sort()->values()->all();
    ($this->as)('rosa');
    expect($titles())->toBe(['ALL', 'PARENTS']);
    expect(collect($this->school->call('GET', '/notices')->json('data.items'))->pluck('title')->sort()->values()->all())->toBe(['ALL', 'PARENTS']);
    $this->school->call('POST', '/announcements', ['title' => 'x', 'body' => 'x', 'audience' => 'ALL', 'email' => false])->assertForbidden();
    ($this->as)('luis');
    expect($titles())->toBe(['ALL', 'STUDENTS']);
    ($this->as)('docente');
    expect($titles())->toBe(['ALL', 'TEACHERS']);
});
