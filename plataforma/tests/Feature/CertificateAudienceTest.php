<?php

declare(strict_types=1);

use App\Modules\Certificates\Application\GiveOnDate;
use App\Modules\Certificates\Application\IssueCertificates;
use App\Modules\Courses\Application\Contracts\CourseParcels;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2026-12-21 15:00:00');
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'admin' => 'COORDINATOR', 'ana' => 'STUDENT', 'beto' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Seguridad'])->json('data');
    $this->course = $course['id'];
    $this->item = $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $course['sections'][0]['id'], 'title' => 'Lee', 'type' => 'TEXT', 'text' => 'Lee esto'])->assertCreated()->json('data.sections.0.items.0.id');
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana, $this->beto]])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $this->base = "/courses/{$this->course}/certificates";

    $this->add = fn (string $name, array $more = []) => $this->school->call('POST', $this->base, ['name' => $name, 'is_enabled' => true, 'needs_pass' => false, ...$more]);
    /** Una sección con esa gente, dentro del curso. */
    $this->section = function (string $name, array $people): string {
        $id = (string) Str::uuid();
        School::asSystem(function ($db) use ($id, $name, $people): void {
            $tenant = ['tenant_id' => $this->school->tenant];
            $db->table('groups')->insert([...$tenant, 'id' => $id, 'name' => $name]);
            $db->table('group_members')->insert(array_map(fn (string $p): array => [...$tenant, 'group_id' => $id, 'user_id' => $p], $people));
            $db->table('course_groups')->insert([...$tenant, 'group_id' => $id, 'course_id' => $this->course]);
        });

        return $id;
    };
    $this->finish = function (string $who): void {
        ($this->as)($who);
        $this->school->call('GET', "/learn/courses/{$this->course}/items/{$this->item}")->assertOk();
        ($this->as)('docente');
    };
    /** Los nombres de los certificados que tiene cada quien. */
    $this->has = fn (string $who): array => School::db()->table('certificates as c')->join('certificate_settings as s', 's.id', '=', 'c.setting_id')->where('c.course_id', $this->course)->where('c.student_id', $this->$who)->orderBy('s.name')->pluck('s.name')->all();
    $this->sweep = fn () => dispatch_sync(new GiveOnDate);
});

it('con todos para «Todos» sigue igual: participación y aprobación, las dos', function (): void {
    ($this->add)('Participación')->assertOk()->assertJsonPath('data.gives.0.audience', 'ALL')->assertJsonPath('data.gives.0.delivery', 'FINISH')->assertJsonPath('data.gives.0.problem', null);
    ($this->add)('Aprobación')->assertOk()->assertJsonCount(4, 'data.waiting');
    ($this->finish)('ana');
    expect(($this->has)('ana'))->toBe(['Aprobación', 'Participación'])->and(($this->has)('beto'))->toBe([])->and(($this->has)('docente'))->toBe([]);
});

it('quien está en una sección con el suyo recibe ese y no el de todos; entre dos, el que va antes', function (): void {
    $lima = ($this->section)('Sede Lima', [$this->ana]);
    $otass = ($this->section)('Convenio', [$this->ana]);
    ($this->add)('General')->assertOk();
    ($this->add)('Lima', ['audience' => 'GROUP', 'group_id' => $lima, 'delivery' => 'FINISH'])->assertOk();
    $all = ($this->add)('Convenio', ['audience' => 'GROUP', 'group_id' => $otass, 'delivery' => 'FINISH'])->assertOk()->json('data');
    expect(collect($all['waiting'])->map(fn (array $w): string => $w['student_id'] === $this->ana ? 'ana' : 'beto')->all())->toHaveCount(2)
        ->and(collect($all['waiting'])->firstWhere('student_id', $this->ana)['setting'])->toBe($all['gives'][1]['id']);
    $this->school->call('PUT', "{$this->base}/{$all['gives'][2]['id']}/first")->assertOk()->assertJsonPath('data.gives.0.name', 'Convenio');

    ($this->as)('ana');
    $this->school->call('GET', '/learn/certificates')->assertJsonCount(1, 'data.pending');
    ($this->finish)('ana');
    ($this->finish)('beto');
    expect(($this->has)('ana'))->toBe(['Convenio'])->and(($this->has)('beto'))->toBe(['General']);

    // Lo dado se queda, y una sección que sale del curso ya no le toca a nadie
    School::asSystem(fn ($db) => $db->table('groups')->where('id', $lima)->delete());
    $this->school->call('GET', $this->base)->assertJsonPath('data.gives.2.name', 'Lima')->assertJsonPath('data.gives.2.problem', 'GROUP')->assertJsonCount(2, 'data.issued');
});

it('un docente no termina el curso: recibe el suyo en su fecha, una sola vez, y lo ve', function (): void {
    ($this->add)('Alumnos')->assertOk();
    ($this->add)('Ponente', ['audience' => 'STAFF', 'delivery' => 'FINISH'])->assertJsonValidationErrorFor('delivery');
    ($this->add)('Ponente', ['audience' => 'STAFF', 'delivery' => 'DATE'])->assertJsonValidationErrorFor('give_on');
    ($this->add)('Ponente', ['audience' => 'STAFF', 'delivery' => 'DATE', 'give_on' => '2026-12-20'])->assertJsonValidationErrorFor('give_on');
    ($this->add)('Ponente', ['audience' => 'STAFF', 'delivery' => 'DATE', 'give_on' => '2026-12-23', 'hours' => 8, 'signer_name' => 'Rosa Díaz'])->assertOk();
    $this->school->call('GET', '/learn/certificates')->assertOk()->assertJsonCount(1, 'data.pending')->assertJsonPath('data.pending.0.missing', [['kind' => 'DATE', 'on' => '2026-12-23']]);
    ($this->sweep)();
    expect(($this->has)('docente'))->toBe([]);

    // Las 11 de la noche del 22 en Lima: ya es 23 en el servidor, todavía no aquí
    $this->travelTo('2026-12-23 04:00:00');
    ($this->sweep)();
    expect(($this->has)('docente'))->toBe([]);
    $this->travelTo('2026-12-23 06:00:00');
    ($this->sweep)();
    ($this->sweep)();
    dispatch_sync(new IssueCertificates($this->school->tenant, $this->course));
    expect(($this->has)('docente'))->toBe(['Ponente'])->and(($this->has)('ana'))->toBe([]);

    ($this->as)('docente');
    $code = $this->school->call('GET', '/learn/certificates')->assertJsonCount(1, 'data.issued')->assertJsonCount(0, 'data.pending')->json('data.issued.0.code');
    expect(School::db()->table('notifications')->where('user_id', $this->docente)->value('payload'))->toContain('Recibiste un certificado de');
    $this->school->call('DELETE', '/session');
    $this->school->call('GET', "/certificates/$code")->assertOk()->assertJsonPath('data.student', 'Ana Prueba')->assertJsonPath('data.title', 'Seguridad')->assertJsonPath('data.hours', 8)->assertJsonPath('data.signer.name', 'Rosa Díaz')->assertJsonPath('data.grade', null);
});

it('en una fecha lo recibe quien estaba en el curso; quien llega después, no, y se le puede dar a mano', function (): void {
    $setting = ($this->add)('Asistencia', ['audience' => 'STUDENTS', 'delivery' => 'DATE', 'give_on' => '2026-12-21'])->assertOk()->json('data.gives.0.id');
    // Hoy mismo: sale al guardar, sin pedir que terminen
    expect(($this->has)('ana'))->toBe(['Asistencia'])->and(($this->has)('beto'))->toBe(['Asistencia'])->and(($this->has)('docente'))->toBe([]);
    $this->travel(2)->days();
    ($this->as)('docente');
    $this->late = $this->school->person('STUDENT', 'late@ejemplo.test');
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->late]])->assertOk();
    ($this->sweep)();
    dispatch_sync(new IssueCertificates($this->school->tenant, $this->course));
    expect(($this->has)('late'))->toBe([]);
    $this->school->call('POST', "{$this->base}/$setting/give", ['people' => [$this->late]])->assertOk()->assertJsonCount(0, 'data.waiting');
    expect(($this->has)('late'))->toBe(['Asistencia']);
});

it('a mano sale solo cuando alguien lo entrega, una vez, y solo a quien le toca', function (): void {
    ($this->add)('General')->assertOk();
    $all = ($this->add)('Reconocimiento', ['audience' => 'STUDENTS', 'delivery' => 'HAND'])->assertOk()->json('data.gives');
    $this->school->call('GET', "/courses/{$this->course}/participants")->assertOk()->assertJsonPath('data.hands_certificate', true);
    ($this->finish)('ana');
    // El de mano no le quita a nadie el de todos, ni se promete
    expect(($this->has)('ana'))->toBe(['General']);
    ($this->as)('beto');
    $this->school->call('GET', '/learn/certificates')->assertJsonCount(1, 'data.pending');
    $this->school->call('POST', "{$this->base}/{$all[1]['id']}/give", ['people' => [$this->beto]])->assertForbidden();

    ($this->as)('docente');
    $give = "{$this->base}/{$all[1]['id']}/give";
    $this->school->call('POST', $give, ['people' => [$this->docente]])->assertConflict();
    $this->school->call('POST', "{$this->base}/{$all[0]['id']}/give", ['people' => [$this->beto]])->assertConflict();
    $this->school->call('POST', $give, ['people' => [$this->ana, $this->beto]])->assertOk();
    $this->school->call('POST', $give, ['people' => [$this->ana]])->assertConflict();
    expect(($this->has)('ana'))->toBe(['General', 'Reconocimiento'])->and(($this->has)('beto'))->toBe(['Reconocimiento'])
        ->and(json_decode((string) School::db()->table('audit_events')->where('action', 'certificate.given')->where('subject_id', $this->course)->value('changes_json'), true))->toEqual(['name' => 'Reconocimiento', 'count' => 2]);
});

it('cambiar para quién es no toca lo dado, y guardar sin decirlo lo deja como estaba', function (): void {
    $id = ($this->add)('General')->json('data.gives.0.id');
    ($this->finish)('ana');
    $code = School::db()->table('certificates')->where('student_id', $this->ana)->value('code');
    $save = ['name' => 'General', 'is_enabled' => true, 'needs_pass' => false];
    $this->school->call('PUT', "{$this->base}/$id", [...$save, 'audience' => 'STAFF', 'delivery' => 'HAND'])->assertOk()->assertJsonCount(1, 'data.issued');
    $this->school->call('PUT', "{$this->base}/$id", $save)->assertOk()->assertJsonPath('data.gives.0.audience', 'STAFF')->assertJsonPath('data.gives.0.delivery', 'HAND');
    $this->school->call('GET', "/certificates/$code")->assertJsonPath('data.state', 'VALID');
});

it('copiar el curso conserva para quién y cuándo; con la fecha pasada queda apagado y se avisa', function (): void {
    $lima = ($this->section)('Sede Lima', [$this->ana]);
    ($this->add)('Lima', ['audience' => 'GROUP', 'group_id' => $lima, 'delivery' => 'FINISH'])->assertOk();
    ($this->add)('Ponente', ['audience' => 'STAFF', 'delivery' => 'DATE', 'give_on' => '2026-12-22'])->assertOk();
    $copy = $this->school->call('POST', "/courses/{$this->course}/copy", ['title' => 'Copia'])->assertCreated()->json('data.id');
    // La sección existe, pero la copia todavía no la tiene
    $this->school->call('GET', "/courses/$copy/certificates")->assertJsonPath('data.gives.0.group_id', $lima)->assertJsonPath('data.gives.0.problem', 'GROUP')->assertJsonPath('data.gives.1.give_on', '2026-12-22')->assertJsonPath('data.gives.1.is_enabled', true);
    $this->travel(3)->days();
    ($this->as)('docente');
    ($this->sweep)();
    $late = $this->school->call('POST', "/courses/{$this->course}/copy", ['title' => 'Otra'])->assertCreated()->json('data.id');
    $this->school->call('GET', "/courses/$late/certificates")->assertJsonPath('data.gives.1.is_enabled', false)->assertJsonPath('data.gives.1.problem', 'DATE');
    ($this->sweep)();
    expect(School::db()->table('certificates')->where('course_id', $late)->count())->toBe(0);
});

it('llevar el curso a otra institución deja apagado el de una sección de allá, y lo dice', function (): void {
    ($this->add)('Todos')->assertOk();
    ($this->add)('Lima', ['audience' => 'GROUP', 'group_id' => ($this->section)('Sede Lima', [$this->ana]), 'delivery' => 'FINISH'])->assertOk();
    $context = app(TenantContext::class);
    $parcel = $context->runForTenant($this->school->tenant, fn () => $context->elevate(fn () => app(CourseParcels::class)->pack($this->course)));
    $other = new School($this);
    $author = $other->person('COORDINATOR', 'otro@ejemplo.test');
    $ids = [];
    $done = $context->runForTenant($other->tenant, function () use ($context, $author, $parcel, &$ids): array {
        $context->setActor($author, 'COORDINATOR');

        return app(CourseParcels::class)->unpack($parcel, function (string $old) use (&$ids): string {
            return $ids[$old] ??= (string) Str::uuid();
        });
    });
    expect($done['left'])->toContain('El certificado «Lima» era para una sección de allá: queda apagado hasta que elijas para quién es.');
    $rows = School::db()->table('certificate_settings')->where('course_id', $done['id'])->orderBy('position')->get();
    expect($rows->pluck('is_enabled')->all())->toBe([true, false])->and($rows[1]->audience)->toBe('GROUP')->and($rows[1]->group_id)->toBeNull();
});

it('la base no guarda un certificado de docentes por terminar', function (): void {
    ($this->add)('General')->assertOk();
    expect(fn () => School::asSystem(fn ($db) => $db->table('certificate_settings')->where('course_id', $this->course)->update(['audience' => 'STAFF'])))->toThrow(Exception::class, 'certificate_settings');
});
