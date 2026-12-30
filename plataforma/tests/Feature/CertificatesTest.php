<?php

declare(strict_types=1);

use App\Modules\Certificates\Application\IssueCertificates;
use App\Modules\Certificates\Application\Issuer;
use App\Modules\Notices\Mail\Notice;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2026-12-21 15:00:00');       // las 10 de la mañana en Lima: los correos salen ya
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ajeno' => 'TEACHER', 'admin' => 'COORDINATOR', 'ana' => 'STUDENT', 'beto' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $this->task = ['type' => 'TASK', 'graded' => ['text' => 'Ensayo', 'due_at' => null, 'late' => 'NO', 'penalty' => null, 'allow_text' => true, 'allow_file' => false, 'types' => ['PDF'], 'max_files' => 1, 'max_mb' => 5, 'criteria' => []]];
    $this->page = ['type' => 'TEXT', 'text' => 'Lee esto'];
    $this->settings = ['is_enabled' => true, 'needs_pass' => true, 'hours' => 40, 'valid_months' => null, 'signer_name' => 'Rosa Díaz', 'signer_role' => 'Directora'];

    /** Un curso publicado, con certificado, que tiene a Ana. */
    $this->open = function (array $items, array $settings = []): void {
        $course = $this->school->call('POST', '/courses', ['title' => 'Primeros auxilios'])->json('data');
        $this->course = $course['id'];
        foreach ($items as $n => $item) {
            $last = $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $course['sections'][0]['id'], 'title' => "Elemento $n", ...$item])->assertCreated();
        }
        $this->items = array_column($last->json('data.sections.0.items'), 'id');
        $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana]]);
        $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
        $this->school->call('PUT', "/courses/{$this->course}/certificates", [...$this->settings, ...$settings])->assertOk();
    };
    $this->read = fn (int $n = 0) => $this->school->call('GET', "/learn/courses/{$this->course}/items/{$this->items[$n]}")->assertOk();
    $this->hand = fn (int $n = 0) => $this->school->call('PUT', "/learn/courses/{$this->course}/tasks/{$this->items[$n]}", ['text' => 'Mi trabajo', 'file_ids' => [], 'submit' => true])->assertOk();
    $this->grade = function (string $grade): void {
        $this->school->call('POST', '/task-works/'.School::db()->table('task_submissions')->where('course_id', $this->course)->value('id').'/grade', ['grade' => $grade])->assertOk();
    };
    $this->mine = fn () => $this->school->call('GET', '/learn/certificates')->assertOk();
    $this->given = fn (): int => School::db()->table('certificates')->where('course_id', $this->course)->count();
});

it('un curso terminado da un solo certificado, aunque se pida muchas veces', function (): void {
    ($this->open)([$this->page, $this->page]);
    ($this->as)('ana');
    ($this->mine)()->assertJsonCount(0, 'data.issued')->assertJsonPath('data.pending.0.missing', [['kind' => 'ITEMS', 'done' => 0, 'total' => 2]]);
    ($this->read)(0);
    ($this->mine)()->assertJsonPath('data.pending.0.missing.0.done', 1);
    ($this->read)(1);
    $code = ($this->mine)()->assertJsonCount(1, 'data.issued')->assertJsonCount(0, 'data.pending')->assertJsonPath('data.issued.0.state', 'VALID')->json('data.issued.0.code');

    for ($i = 0; $i < 5; $i++) {
        ($this->read)(1);
        dispatch_sync(new IssueCertificates($this->school->tenant, $this->course));
    }
    ($this->as)('docente');
    $this->school->call('PUT', "/courses/{$this->course}/certificates", $this->settings)->assertJsonCount(1, 'data.issued')->assertJsonCount(0, 'data.waiting');
    expect(($this->given)())->toBe(1);
    // Un solo aviso y un solo correo
    expect(School::db()->table('notifications')->where('user_id', $this->ana)->pluck('action_path')->all())->toBe(["/certificado/$code"]);
    Mail::assertSent(Notice::class, 1);
    Mail::assertSent(Notice::class, fn (Notice $m): bool => $m->hasTo('ana@ejemplo.test') && str_ends_with($m->url, "/certificado/$code"));
});

it('la base no acepta un segundo certificado vigente', function (): void {
    ($this->open)([$this->page]);
    ($this->as)('ana');
    ($this->read)();
    // La otra petición, la que llega al mismo tiempo y no vio al primero
    $second = app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate(fn () => app(Issuer::class)->again($this->course, $this->ana, null)));
    expect($second)->toBeFalse()->and(($this->given)())->toBe(1);
});

it('espera a que el docente califique, y lo que falta entregar vale cero', function (): void {
    ($this->open)([$this->task, [...$this->task, 'rule' => ['required' => false]]]);
    ($this->as)('ana');
    ($this->hand)();
    ($this->mine)()->assertJsonPath('data.pending.0.missing', [['kind' => 'REVIEW', 'total' => 1]]);

    ($this->as)('docente');
    ($this->grade)('16');
    ($this->as)('ana');
    // 16 de 20 en una y nada en la otra: 8 de 20, aunque en «Mis notas» lo pendiente todavía no cuente
    ($this->mine)()->assertJsonCount(0, 'data.issued')->assertJsonPath('data.pending.0.missing', [['kind' => 'GRADE', 'grade' => '8 de 20', 'needed' => '10.5 de 20']]);

    ($this->as)('docente');
    $this->school->call('PUT', "/courses/{$this->course}/grades/{$this->ana}/{$this->items[1]}", ['grade' => '14', 'reason' => 'Expuso en clase'])->assertOk();
    ($this->as)('ana');
    ($this->mine)()->assertJsonPath('data.issued.0.grade', '15 de 20');
});

it('sin exigir nota, basta terminar; un curso sin nada obligatorio no se termina', function (): void {
    ($this->open)([$this->task], ['needs_pass' => false]);
    ($this->as)('ana');
    ($this->hand)();
    // Su única entrega espera al docente: todavía no hay nota, y el certificado no sale sin ella
    ($this->mine)()->assertJsonCount(0, 'data.issued')->assertJsonPath('data.pending.0.missing', [['kind' => 'REVIEW', 'total' => 1]]);
    ($this->as)('docente');
    ($this->grade)('5');
    expect(($this->given)())->toBe(1);

    ($this->open)([[...$this->page, 'rule' => ['required' => false]]]);
    ($this->as)('ana');
    ($this->read)();
    expect(($this->given)())->toBe(0);
    ($this->mine)()->assertJsonPath('data.pending.0.missing.0.kind', 'EMPTY');
});

it('cualquiera con el código lo comprueba sin cuenta, y no ve nada más', function (): void {
    ($this->open)([$this->page], ['valid_months' => 12]);
    ($this->as)('ana');
    ($this->read)();
    $code = ($this->mine)()->json('data.issued.0.code');
    $this->school->call('DELETE', '/session');

    $seen = $this->school->call('GET', '/certificates/'.strtolower($code))->assertOk()->assertHeader('X-Robots-Tag', 'noindex')
        ->assertJsonPath('data.student', 'Ana Prueba')->assertJsonPath('data.title', 'Primeros auxilios')->assertJsonPath('data.hours', 40)->assertJsonPath('data.signer.name', 'Rosa Díaz');
    expect(array_keys($seen->json('data')))->toBe(['code', 'heading', 'student', 'title', 'grade', 'issued_at', 'expires_at', 'revoked_at', 'state', 'institution', 'hours', 'body', 'color', 'layout', 'signer', 'qr'])
        ->and(json_encode($seen->json()))->not->toContain('ana@ejemplo.test')->not->toContain($this->ana);
    $this->school->call('GET', '/certificates/ZZZZ-ZZZZ-ZZZZ')->assertNotFound();

    // El de una institución no existe en la dirección de otra
    (new School($this))->call('GET', "/certificates/$code")->assertNotFound();

    $this->travel(13)->months();
    $this->school->call('GET', "/certificates/$code")->assertJsonPath('data.state', 'EXPIRED');
});

it('uno anulado sigue apareciendo y dice que está anulado', function (): void {
    ($this->open)([$this->page]);
    ($this->as)('ana');
    ($this->read)();
    $code = ($this->mine)()->json('data.issued.0.code');
    ($this->as)('docente');
    $id = $this->school->call('GET', "/courses/{$this->course}/certificates")->json('data.issued.0.id');
    $this->school->call('POST', "/issued-certificates/$id/reissue")->assertConflict();
    $this->school->call('POST', "/issued-certificates/$id/revoke", ['reason' => ''])->assertJsonValidationErrorFor('reason');
    $this->school->call('POST', "/issued-certificates/$id/revoke", ['reason' => 'El nombre está mal escrito'])->assertOk()->assertJsonPath('data.issued.0.state', 'REVOKED')->assertJsonPath('data.waiting.0.revoked', true);

    // La página pública lo dice, sin contar por qué
    $public = $this->school->call('GET', "/certificates/$code")->assertOk()->assertJsonPath('data.state', 'REVOKED');
    expect(json_encode($public->json()))->not->toContain('mal escrito');
    ($this->as)('ana');
    ($this->read)();
    ($this->mine)()->assertJsonCount(1, 'data.issued')->assertJsonPath('data.issued.0.reason', 'El nombre está mal escrito');

    // Solo su docente le da otro, con otro código. El anulado no vuelve a valer
    ($this->as)('docente');
    $this->school->call('POST', "/issued-certificates/$id/reissue")->assertOk()->assertJsonCount(2, 'data.issued')->assertJsonCount(0, 'data.waiting');
    $this->school->call('GET', "/certificates/$code")->assertJsonPath('data.state', 'REVOKED');
    expect(School::db()->table('audit_events')->where('subject_id', $id)->pluck('action')->all())->toBe(['certificate.revoked']);
});

it('cambiar el curso después no altera uno ya dado', function (): void {
    ($this->open)([$this->page]);
    ($this->as)('ana');
    ($this->read)();
    $code = ($this->mine)()->json('data.issued.0.code');
    ($this->as)('docente');
    $this->school->call('PUT', "/courses/{$this->course}", ['title' => 'Otro nombre', 'summary' => null, 'sequential' => false])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/publish");
    $this->school->call('PUT', "/courses/{$this->course}/certificates", [...$this->settings, 'hours' => 90]);
    $this->school->call('GET', "/certificates/$code")->assertJsonPath('data.title', 'Primeros auxilios')->assertJsonPath('data.hours', 40);
});

it('activarlo tarde se lo da a quien ya había terminado', function (): void {
    ($this->open)([$this->page], ['is_enabled' => false]);
    ($this->as)('ana');
    ($this->read)();
    ($this->mine)()->assertJsonCount(0, 'data.issued')->assertJsonCount(0, 'data.pending');
    ($this->as)('docente');
    $this->school->call('PUT', "/courses/{$this->course}/certificates", $this->settings)->assertJsonCount(1, 'data.issued');
});

it('solo quien dicta el curso los configura y los anula', function (): void {
    ($this->open)([$this->page]);
    ($this->as)('ana');
    ($this->read)();
    $id = School::db()->table('certificates')->where('course_id', $this->course)->value('id');
    $this->school->call('GET', "/courses/{$this->course}/certificates")->assertForbidden();
    ($this->as)('beto');
    ($this->mine)()->assertJsonCount(0, 'data.issued');
    ($this->as)('ajeno');
    $this->school->call('GET', "/courses/{$this->course}/certificates")->assertForbidden();
    $this->school->call('PUT', "/courses/{$this->course}/certificates", $this->settings)->assertForbidden();
    $this->school->call('POST', "/issued-certificates/$id/revoke", ['reason' => 'x'])->assertForbidden();
    ($this->as)('admin');
    $this->school->call('GET', "/courses/{$this->course}/certificates")->assertOk();
});

it('un curso duplicado entrega el mismo certificado, y el alumno sabe si su curso da uno', function (): void {
    ($this->open)([$this->page], ['needs_pass' => false, 'hours' => 12]);
    $copy = $this->school->call('POST', "/courses/{$this->course}/copy", ['title' => 'Primeros auxilios, abril'])->assertCreated()->json('data');
    $this->school->call('GET', "/courses/{$copy['id']}/certificates")->assertJsonPath('data.gives.0.is_enabled', true)->assertJsonPath('data.gives.0.hours', 12)->assertJsonPath('data.gives.0.signer_name', 'Rosa Díaz');
    $this->school->call('POST', "/courses/{$copy['id']}/participants", ['student_ids' => [$this->ana]])->assertOk();
    $this->school->call('POST', "/courses/{$copy['id']}/publish")->assertOk();
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$copy['id']}")->assertJsonPath('data.gives_certificate', true);
    $this->school->call('GET', "/learn/courses/{$copy['id']}/items/{$copy['sections'][0]['items'][0]['id']}")->assertOk();
    ($this->mine)()->assertJsonCount(1, 'data.issued')->assertJsonPath('data.issued.0.title', 'Primeros auxilios, abril');

    ($this->as)('docente');
    $this->school->call('PUT', "/courses/{$copy['id']}/certificates", [...$this->settings, 'is_enabled' => false])->assertOk();
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$copy['id']}")->assertJsonPath('data.gives_certificate', false);
});

it('un curso da dos: uno por terminar y otro por aprobar, con su plantilla propia; y la copia los da igual', function (): void {
    $this->course = $this->school->call('POST', '/courses', ['title' => 'Primeros auxilios'])->json('data.id');
    $own = $this->school->call('POST', "/courses/{$this->course}/certificate-templates", ['name' => 'Aprobación', 'title' => 'Aprobó', 'body' => 'por aprobar el curso', 'color' => '#123456'])->assertOk()->json('id');
    $all = $this->school->call('POST', "/courses/{$this->course}/certificates", ['name' => 'Participación', 'is_enabled' => true, 'needs_pass' => false])->assertOk()->json('data');
    $all = $this->school->call('POST', "/courses/{$this->course}/certificates", ['name' => 'Aprobación', 'is_enabled' => true, 'needs_pass' => true, 'template_id' => $own])->assertOk()->json('data');
    expect(array_column($all['gives'], 'name'))->toBe(['Participación', 'Aprobación'])->and($all['templates'][0])->toMatchArray(['id' => $own, 'own' => true]);
    // La plantilla de un curso no se ofrece en otro ni en la lista de la institución
    $other = $this->school->call('POST', '/courses', ['title' => 'Otro'])->json('data.id');
    expect(array_column($this->school->call('GET', "/courses/$other/certificates")->json('data.templates'), 'id'))->not->toContain($own);
    $this->school->call('POST', "/courses/$other/certificates", ['name' => 'X', 'is_enabled' => true, 'needs_pass' => false, 'template_id' => $own])->assertJsonValidationErrorFor('template_id');
    $copy = $this->school->call('POST', "/courses/{$this->course}/copy", ['title' => 'Copia'])->assertCreated()->json('data.id');
    $gives = $this->school->call('GET', "/courses/$copy/certificates")->json('data');
    expect(array_column($gives['gives'], 'name'))->toBe(['Participación', 'Aprobación'])->and($gives['gives'][1]['template_id'])->toBe($gives['templates'][0]['id'])->not->toBe($own)->and($gives['templates'][0]['title'])->toBe('Aprobó');
    // Con uno dado ya no se elimina; sin ninguno, sí
    $this->school->call('DELETE', "/courses/$copy/certificates/{$gives['gives'][0]['id']}")->assertOk()->assertJsonCount(1, 'data.gives');
});

it('cada certificado pide su propia nota mínima, y la copia la conserva', function (): void {
    ($this->open)([$this->task], ['name' => 'Aprobación', 'pass_grade' => '11']);
    $base = "/courses/{$this->course}/certificates";
    $this->school->call('POST', $base, [...$this->settings, 'name' => 'Excelencia', 'pass_grade' => '25'])->assertJsonValidationErrorFor('pass_grade');
    $all = $this->school->call('POST', $base, [...$this->settings, 'name' => 'Excelencia', 'pass_grade' => '16'])->assertOk()->assertJsonPath('data.scale.max', 20)->json('data.gives');
    expect(array_column($all, 'pass_grade'))->toBe(['11', '16'])
        ->and(School::db()->table('certificate_settings')->where('course_id', $this->course)->orderBy('position')->pluck('pass_percent')->all())->toBe(['55.00', '80.00']);

    ($this->as)('ana');
    ($this->hand)();
    ($this->as)('docente');
    ($this->grade)('14');
    ($this->as)('ana');
    ($this->mine)()->assertJsonCount(1, 'data.issued')->assertJsonPath('data.pending.0.name', 'Excelencia')->assertJsonPath('data.pending.0.missing', [['kind' => 'GRADE', 'grade' => '14 de 20', 'needed' => '16 de 20']]);

    // Pedir más después no toca el que ya se dio; sin exigir nota, la mínima no queda guardada
    ($this->as)('docente');
    $this->school->call('PUT', "$base/{$all[0]['id']}", [...$this->settings, 'name' => 'Aprobación', 'pass_grade' => '18'])->assertOk()->assertJsonPath('data.issued.0.state', 'VALID');
    $copy = $this->school->call('POST', "/courses/{$this->course}/copy", ['title' => 'Copia'])->assertCreated()->json('data.id');
    $gives = $this->school->call('GET', "/courses/$copy/certificates")->json('data.gives');
    expect(array_column($gives, 'pass_grade'))->toBe(['18', '16']);
    $this->school->call('PUT', "/courses/$copy/certificates/{$gives[0]['id']}", [...$this->settings, 'needs_pass' => false, 'pass_grade' => '18'])->assertJsonPath('data.gives.0.pass_grade', null);
});
