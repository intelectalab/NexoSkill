<?php

declare(strict_types=1);

use App\Modules\Agenda\Application\SendReminders;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2026-12-21 15:00:00');
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ajeno' => 'TEACHER', 'admin' => 'COORDINATOR', 'ana' => 'STUDENT', 'fuera' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->month = fn (): array => $this->school->call('GET', '/calendar?from=2026-12-01T00:00:00Z&to=2027-01-15T00:00:00Z')->assertOk()->json('data');
    $this->titles = fn (): array => array_map(fn (array $e): string => "{$e['kind']} {$e['title']}".($e['draft'] ? ' (borrador)' : ''), ($this->month)());
    $this->notices = fn (string $of): array => School::db()->table('notifications')->where('user_id', $of)->orderBy('created_at')->get()->map(fn ($n): string => json_decode($n->payload)->title.' | '.json_decode($n->payload)->body)->all();
    ($this->as)('docente');
    $this->course = $this->school->call('POST', '/courses', ['title' => 'Física'])->json('data');
    $this->section = $this->course['sections'][0]['id'];
    $this->task = ['type' => 'TASK', 'section_id' => $this->section, 'title' => 'Informe', 'graded' => ['text' => 'Escribe', 'due_at' => '2026-12-24T20:00:00Z', 'late' => 'NO', 'penalty' => null, 'allow_text' => true, 'allow_file' => false, 'types' => ['PDF'], 'max_files' => 1, 'max_mb' => 5, 'criteria' => []]];
    $this->publish = function (array ...$items): array {
        foreach ($items as $item) {
            $all = $this->school->call('POST', "/courses/{$this->course['id']}/items", $item)->assertCreated();
        }
        $this->school->call('POST', "/courses/{$this->course['id']}/participants", ['student_ids' => [$this->ana]]);
        $this->school->call('POST', "/courses/{$this->course['id']}/publish")->assertOk();

        return array_column($all->json('data.sections.0.items'), 'id');
    };
});

it('lo creado desde el calendario nace en borrador y no se publica incompleto', function (): void {
    $make = fn (array $more) => $this->school->call('POST', '/calendar/items', ['course_id' => $this->course['id'], 'section_id' => $this->section, 'minutes' => 60, 'opens_at' => '2026-12-22T13:00:00Z', 'closes_at' => '2026-12-23T13:00:00Z', ...$more]);
    $quiz = $make(['type' => 'QUIZ', 'title' => 'Repaso'])->assertCreated()->json('data.id');
    $make(['type' => 'LIVE', 'title' => 'Clase'])->assertJsonValidationErrorFor('url');
    $make(['type' => 'LIVE', 'title' => 'Clase', 'url' => 'https://meet.google.com/abc-defg-hij', 'closes_at' => null, 'times' => 3])->assertCreated();
    $make(['type' => 'MOCK', 'title' => 'Admisión'])->assertCreated();
    $make(['type' => 'TASK', 'title' => 'x', 'closes_at' => '2026-12-20T13:00:00Z'])->assertJsonValidationErrorFor('closes_at');
    expect(($this->titles)())->toBe(['OPENS Admisión (borrador)', 'CLASS Clase 1 (borrador)', 'OPENS Repaso (borrador)', 'CLOSES Admisión (borrador)', 'CLOSES Repaso (borrador)', 'CLASS Clase 2 (borrador)', 'CLASS Clase 3 (borrador)']);
    $this->school->call('POST', "/courses/{$this->course['id']}/publish")->assertUnprocessable()->assertJsonPath('errors.publish.0', '«Repaso» todavía no tiene preguntas: agrégalas u ocúltalo.');
    $mock = $this->school->call('GET', "/mocks/manage?course={$this->course['id']}")->json('data.mocks.0.id');
    $this->school->call('POST', "/mocks/$mock/publish", ['on' => true])->assertUnprocessable();

    ($this->as)('ajeno');
    $make(['type' => 'QUIZ', 'title' => 'x'])->assertForbidden();
    expect(($this->month)())->toBe([])->and($this->school->call('GET', '/calendar/places')->json('data'))->toBe([]);
    ($this->as)('ana');
    $make(['type' => 'QUIZ', 'title' => 'x'])->assertForbidden();
    expect(($this->month)())->toBe([])->and($quiz)->toBeString();
});

it('mover una fecha la cambia para los alumnos, les avisa y no publica lo demás', function (): void {
    [$task, $page] = ($this->publish)($this->task, ['type' => 'TEXT', 'section_id' => $this->section, 'title' => 'Lectura', 'text' => 'x', 'rule' => ['opens_at' => '2026-12-22T10:00:00Z', 'closes_at' => '2026-12-30T10:00:00Z']]);
    $move = fn (string $entry, string $at) => $this->school->call('POST', '/calendar/move', ['entry' => $entry, 'at' => $at, 'course_id' => $this->course['id']]);
    // Algo que quedó esperando: quien lo cambió no podía publicar
    School::asSystem(function ($db): void {
        $db->table('course_sections')->where('id', $this->section)->update(['title' => 'Sin publicar']);
        $db->table('courses')->where('id', $this->course['id'])->update(['draft_changed_at' => $db->raw('clock_timestamp()')]);
    });
    $entry = collect(($this->month)())->firstWhere('kind', 'DUE');
    expect($entry)->toMatchArray(['id' => "DUE:$task", 'movable' => true, 'tells' => true, 'group' => 'DUE']);

    $move("DUE:$task", '2026-12-28T20:00:00Z')->assertOk();
    $move("CLOSES:$page", '2026-12-20T10:00:00Z')->assertJsonValidationErrorFor('at');
    $move("CLOSES:$page", '2026-12-31T10:00:00Z')->assertOk();
    $draft = $this->school->call('GET', "/courses/{$this->course['id']}")->json('data');
    expect($draft['has_changes'])->toBeTrue()->and(substr($draft['sections'][0]['items'][0]['graded']['due_at'], 0, 10))->toBe('2026-12-28');

    ($this->as)('ajeno');
    $move("DUE:$task", '2026-12-29T20:00:00Z')->assertForbidden();
    ($this->as)('ana');
    $move("DUE:$task", '2026-12-29T20:00:00Z')->assertForbidden();
    $mine = collect(($this->month)());
    expect(substr($mine->firstWhere('kind', 'DUE')['at'], 0, 10))->toBe('2026-12-28')->and(substr($mine->firstWhere('kind', 'CLOSES')['at'], 0, 10))->toBe('2026-12-31')
        ->and($mine->every(fn (array $e): bool => ! $e['movable']))->toBeTrue()
        ->and($this->school->call('GET', "/learn/courses/{$this->course['id']}")->json('data.sections.0.title'))->not->toBe('Sin publicar');
    // Solo por lo que se califica, con la fecha anterior y la nueva en la hora de la institución
    $told = array_values(array_filter(($this->notices)($this->ana), fn (string $n): bool => str_contains($n, 'fecha')));
    expect($told)->toBe(['Cambió la fecha de «Informe» | Antes: jueves 24 de diciembre a las 15:00. Se entrega el lunes 28 de diciembre a las 15:00.']);
});

it('un evento se repite cada semana, y se quita uno o los que siguen', function (): void {
    $this->school->call('POST', '/calendar/events', ['title' => 'Reunión', 'note' => 'Traer **actas**', 'starts_at' => '2026-12-22T15:00:00Z', 'minutes' => 30, 'audience' => 'PERSONAL', 'times' => 3])->assertCreated();
    $all = ($this->month)();
    expect($all)->toHaveCount(3)->and($all[0]['note'])->toBe('Traer **actas**')->and($all[0]['event']['series'])->toBeTrue();
    $this->school->call('POST', '/calendar/move', ['entry' => $all[0]['id'], 'at' => '2026-12-23T15:00:00Z'])->assertOk();
    $this->school->call('DELETE', "/calendar/events/{$all[1]['event']['id']}?following=1")->assertNoContent();
    expect(($this->month)())->toHaveCount(1);
    ($this->as)('ajeno');
    $this->school->call('POST', '/calendar/move', ['entry' => $all[0]['id'], 'at' => '2026-12-24T15:00:00Z'])->assertStatus(404);
});

it('un recordatorio avisa a su hora, una vez y solo a quien lo puso', function (): void {
    ($this->as)('ana');
    $this->school->call('POST', '/calendar/events', ['kind' => 'REMINDER', 'title' => 'Llevar la bata', 'starts_at' => '2026-12-21T16:00:00Z', 'minutes' => 30, 'audience' => 'ALL'])->assertCreated();
    $run = function (): void {
        app()->call([new SendReminders, 'handle']);
    };
    $run();
    expect(($this->notices)($this->ana))->toBe([]);
    $this->travelTo('2026-12-21 16:02:00');
    $run();
    $run();
    expect(($this->notices)($this->ana))->toBe(['Llevar la bata | Es un recordatorio que pusiste en tu calendario.'])->and(($this->notices)($this->docente))->toBe([]);
    ($this->as)('admin');
    expect(($this->month)())->toBe([]);
});

it('el enlace secreto entrega lo de su dueño, sin indicaciones, y deja de servir al cambiarlo', function (): void {
    ($this->publish)($this->task);
    ($this->as)('ana');
    $this->school->call('POST', '/calendar/events', ['title' => 'Estudiar, con Beto; hoy', 'note' => 'cosa privada', 'starts_at' => '2026-12-22T15:00:00Z', 'minutes' => 30, 'audience' => 'PERSONAL'])->assertCreated();
    $this->school->call('GET', '/calendar/link')->assertJsonPath('data.url', null);
    $url = $this->school->call('POST', '/calendar/link')->assertOk()->json('data.url');
    $this->school->call('GET', '/calendar/link')->assertJsonPath('data.url', $url);
    $this->school->call('DELETE', '/session');
    $path = str($url)->after('/api/v1')->value();
    $file = $this->school->call('GET', $path)->assertOk()->assertHeader('Content-Type', 'text/calendar; charset=utf-8')->getContent();
    expect($file)->toContain('SUMMARY:Se entrega: Informe', 'DTSTART:20261224T200000Z', 'SUMMARY:Estudiar\, con Beto\; hoy')->not->toContain('privada')
        ->and(max(array_map(strlen(...), explode("\r\n", $file))))->toBeLessThanOrEqual(75);
    // El enlace no abre una sesión
    $this->school->call('GET', '/calendar/link')->assertUnauthorized();

    ($this->as)('ana');
    $this->school->call('POST', '/calendar/link')->assertOk();
    $this->school->call('GET', $path)->assertNotFound();
    School::db()->table('users')->where('id', $this->ana)->update(['status' => 'SUSPENDED']);
    ($this->as)('docente');
    expect($this->school->call('GET', '/calendar/link')->json('data.url'))->toBeNull();
});

it('cada quien ve los pagos que le tocan, y cuándo empieza su curso', function (): void {
    ($this->publish)($this->task);
    School::db()->table('courses')->where('id', $this->course['id'])->update(['starts_on' => '2026-12-10', 'ends_on' => '2027-01-10']);
    foreach ([[1, 'PAID'], [2, 'PENDING']] as [$part, $status]) {
        $plan ??= (string) Str::uuid();
        $order = ['tenant_id' => $this->school->tenant, 'number' => $part, 'student_id' => $this->ana, 'total' => 590, 'status' => $status, 'created_by' => $this->ana, 'plan_id' => $plan, 'part' => $part, 'parts' => 2, 'due_on' => "2026-12-2$part", 'bundle_title' => 'Ciencias',
            ...($status === 'PAID' ? ['method' => 'CASH', 'paid_at' => now(), 'confirmed_by' => $this->ana] : [])];
        app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate(fn () => DB::table('sales_orders')->insert($order)));
    }
    expect(($this->titles)())->toBe(['STARTS Física', 'DUE Informe', 'ENDS Física']);
    ($this->as)('ana');
    expect(($this->titles)())->toBe(['STARTS Física', 'PAYMENT Vence la cuota 2 de 2 de «Ciencias»', 'DUE Informe', 'ENDS Física'])->and(json_encode(($this->month)()))->not->toContain('590.');
    ($this->as)('admin');
    expect(($this->titles)())->toBe(['STARTS Física', 'PAYMENT Vence 1 pago', 'DUE Informe', 'ENDS Física']);
    ($this->as)('fuera');
    expect(($this->month)())->toBe([]);
});
