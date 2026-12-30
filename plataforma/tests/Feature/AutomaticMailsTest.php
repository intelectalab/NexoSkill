<?php

declare(strict_types=1);

use App\Modules\Identity\Mail\AccessLink;
use App\Modules\Notices\Application\RemindDeadlines;
use App\Modules\Notices\Application\RemindStudents;
use App\Modules\Notices\Mail\Notice;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2026-12-21 15:00:00');       // las 10 de la mañana en Lima: los correos salen ya
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'admin' => 'COORDINATOR', 'ana' => 'STUDENT', 'beto' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $this->$name)->update(['first_name' => ucfirst($name)]));
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->write = fn (string $kind, string $subject, string $body) => $this->school->call('PUT', "/automatic-mails/$kind", ['subject' => $subject, 'body' => $body]);
    /** Un curso publicado con tareas que vencen en esas fechas. */
    $this->open = function (string $title, string ...$due): string {
        ($this->as)('docente');
        $course = $this->school->call('POST', '/courses', ['title' => $title])->json('data');
        foreach ($due as $n => $at) {
            $last = $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => 'Tarea '.($n + 1), 'type' => 'TASK', 'rule' => ['completion' => 'SUBMIT'],
                'graded' => ['text' => 'x', 'due_at' => $at, 'late' => 'NO', 'penalty' => null, 'allow_text' => true, 'allow_file' => false, 'types' => ['PDF'], 'max_files' => 1, 'max_mb' => 5, 'criteria' => []]])->assertCreated();
        }
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
        $this->items = array_column($last->json('data.sections.0.items'), 'id');

        return $course['id'];
    };
    $this->enroll = fn (string $course, string ...$who) => $this->school->call('POST', "/courses/$course/participants", ['student_ids' => array_map(fn (string $w): string => $this->$w, $who)])->assertOk();
    /** @return list<string> los asuntos que recibió */
    $this->got = fn (string $who): array => Mail::sent(Notice::class, fn (Notice $m): bool => $m->hasTo("$who@ejemplo.test") && str_contains($m->url, $this->school->slug))->map(fn (Notice $m): string => $m->title)->values()->all();
    $this->told = fn (string $who): array => School::db()->table('notifications')->where('user_id', $this->$who)->orderBy('created_at')->pluck('payload')->map(fn (string $p): string => json_decode($p, true)['title'])->all();
});

it('muestra los correos de fábrica y solo acepta los datos que cada uno tiene', function (): void {
    ($this->as)('admin');
    $all = $this->school->call('GET', '/automatic-mails')->assertOk()->json('data');
    $kinds = array_column($all, null, 'kind');
    expect($kinds['MISSED']['on'])->toBeFalse()->and($kinds['GRADE']['on'])->toBeTrue()->and($kinds['WELCOME']['can_stop'])->toBeFalse()
        ->and($kinds['GRADE'])->toMatchArray(['subject' => 'Ya tienes nota en {actividad}', 'variables' => ['nombre', 'actividad', 'curso', 'institucion']]);

    ($this->write)('GRADE', 'Hola {apodo}', 'x')->assertUnprocessable()->assertJsonPath('errors.subject.0', 'No existe {apodo} en este correo.');
    ($this->write)('WELCOME', 'Hola', 'Tu curso {curso}')->assertUnprocessable()->assertJsonValidationErrors('body');
    ($this->write)('GRADE', ' ', ' ')->assertUnprocessable()->assertJsonPath('errors.subject.0', 'Falta el asunto.')->assertJsonPath('errors.body.0', 'Falta el mensaje.');
    ($this->write)('OTRO', 'x', 'x')->assertNotFound();

    // Volver al texto de siempre no deja una copia
    ($this->write)('GRADE', 'Revisa {actividad}', 'Hola')->assertOk();
    ($this->write)('GRADE', $kinds['GRADE']['usual']['subject'], $kinds['GRADE']['usual']['body'])->assertOk();
    expect(School::db()->table('automatic_mails')->where('tenant_id', $this->school->tenant)->value('subject'))->toBeNull();

    ($this->as)('docente');
    $this->school->call('GET', '/automatic-mails')->assertForbidden();
    ($this->write)('GRADE', 'x', 'x')->assertForbidden();
});

it('la matrícula escribe con el texto de la institución, una vez y solo a quien entra', function (): void {
    $course = ($this->open)('Costura', '2027-01-30 12:00:00');
    ($this->as)('admin');
    ($this->write)('ENROLLED', '{nombre}, empieza {curso}', "En {institucion} te esperamos.\n\n¡Suerte, {nombre}!")->assertOk();
    ($this->enroll)($course, 'ana');
    ($this->enroll)($course, 'ana', 'beto');
    expect(($this->got)('ana'))->toBe(['Ana, empieza Costura'])->and(($this->got)('beto'))->toBe(['Beto, empieza Costura'])->and(($this->told)('ana'))->toBe(['Ya estás en «Costura»']);
    Mail::assertSent(Notice::class, fn (Notice $m): bool => $m->hasTo('ana@ejemplo.test') && $m->body === "En Colegio de Prueba te esperamos.\n\n¡Suerte, Ana!" && str_ends_with($m->url, "/cursos/$course"));
});

it('apagado no manda el correo, pero el aviso queda en la plataforma', function (): void {
    $course = ($this->open)('Costura', '2027-01-30 12:00:00');
    ($this->as)('admin');
    $this->school->call('PUT', '/automatic-mails/ENROLLED/state', ['on' => false])->assertOk();
    ($this->enroll)($course, 'ana');
    expect(($this->got)('ana'))->toBe([])->and(($this->told)('ana'))->toBe(['Ya estás en «Costura»']);
    $this->school->call('PUT', '/automatic-mails/WELCOME/state', ['on' => false])->assertStatus(409);
    $this->school->call('GET', '/audit?group=institution')->assertJsonPath('data.0.what', 'apagó el correo automático «Matrícula»');
});

it('la bienvenida lleva su texto y nunca pierde el enlace', function (): void {
    ($this->as)('admin');
    ($this->write)('WELCOME', 'Hola {nombre}, esto es {institucion}', 'Crea tu clave con el botón.')->assertOk();
    $this->school->call('POST', '/people', ['role' => 'TEACHER', 'first_name' => 'Rosa', 'last_name' => 'Díaz', 'email' => 'rosa@ejemplo.test', 'access' => 'email'])->assertSuccessful();
    Mail::assertSent(AccessLink::class, function (AccessLink $m): bool {
        $m->assertHasSubject('Hola Rosa, esto es Colegio de Prueba');
        $m->assertSeeInHtml('Crea tu clave con el botón.');
        $m->assertSeeInText('Crea tu clave con el botón.');

        return str_contains($m->url, '/activar#');
    });
});

it('cada correo sale con el logo y el color de su institución, y con su formato', function (): void {
    Storage::fake(config()->string('filesystems.files_disk'));
    $course = ($this->open)('Costura *fina*', '2027-01-30 12:00:00');
    ($this->as)('admin');
    $this->school->call('POST', '/institution/logo', ['logo' => UploadedFile::fake()->image('logo.png', 300, 100)])->assertSuccessful();
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['brand_color' => '#ffd400']);
    $photo = $this->school->call('POST', '/text-files', ['file' => UploadedFile::fake()->image('patio.png', 1200, 400), 'kind' => 'image'])->assertCreated()->json('data.id');
    // Mientras no va en un correo, solo la ve quien ingresó
    $this->school->call('GET', "/mail-images/$photo.png")->assertNotFound();
    ($this->write)('ENROLLED', 'Entra a {curso}', "Te espera **{curso}**.\n\n- Trae tela\n\n![El patio](imagen:$photo mediana centro)")->assertOk();
    ($this->enroll)($course, 'ana');
    Mail::assertSent(Notice::class, function (Notice $m) use ($photo): bool {
        if (! $m->hasTo('ana@ejemplo.test')) {
            return false;
        }
        $html = $m->render();
        expect($m->title)->toBe('Entra a Costura *fina*')->and($html)->toContain('Costura *fina*</strong>', '<li', "/api/v1/mail-images/$photo.png", 'alt="El patio"', 'border-top:8px solid #ffd400', 'background:#ffd400;color:#1c1c1c', '/api/v1/institution/logo.png?v=');
        $m->assertSeeInText('Te espera Costura *fina*.');
        $m->assertSeeInText('El patio');

        return true;
    });

    $this->school->call('DELETE', '/session');
    expect(getimagesizefromstring((string) $this->school->call('GET', "/mail-images/$photo.png")->assertOk()->assertHeader('Content-Type', 'image/png')->getContent())[0])->toBe(960);
    $this->school->call('GET', '/institution/logo.png')->assertOk()->assertHeader('Content-Type', 'image/png');
    // La otra institución va con lo suyo
    $other = new School($this);
    $other->call('GET', "/mail-images/$photo.png")->assertNotFound();
    $other->call('GET', '/institution/logo.png')->assertNotFound();
});

it('se ve y se prueba antes de guardar', function (): void {
    ($this->as)('admin');
    $draft = ['subject' => 'Nota en {actividad}', 'body' => 'Hola **{nombre}**, de {institucion}'];
    $seen = $this->school->call('POST', '/automatic-mails/GRADE/preview', $draft)->assertOk()->assertJsonPath('data.subject', 'Nota en Problemas resueltos')->json('data');
    expect($seen['html'])->toContain('Camila</strong>, de Colegio de Prueba')->and($seen['home'])->toContain($this->school->slug);
    $this->school->call('POST', '/automatic-mails/GRADE/preview', ['subject' => '', 'body' => ''])->assertOk();

    $this->school->call('POST', '/automatic-mails/GRADE/test', $draft)->assertOk()->assertJsonPath('data.email', 'admin@ejemplo.test');
    expect(($this->got)('admin'))->toBe(['Nota en Problemas resueltos']);
    $this->school->call('POST', '/automatic-mails/GRADE/test', ['subject' => '', 'body' => 'x'])->assertJsonValidationErrorFor('subject');
    // Nada quedó guardado
    $this->school->call('GET', '/automatic-mails')->assertJsonPath('data.3.subject', 'Ya tienes nota en {actividad}');

    ($this->as)('docente');
    $this->school->call('POST', '/automatic-mails/GRADE/test', $draft)->assertForbidden();
});

it('un día antes avisa, en un solo correo, lo que cada quien no entregó', function (): void {
    // Mañana en Lima: a las 09:30, a las 23:30 y, la última, dentro de cinco días
    $course = ($this->open)('Costura', '2026-12-22 14:30:00', '2026-12-23 04:30:00', '2026-12-26 15:00:00');
    ($this->enroll)($course, 'ana', 'beto');
    ($this->as)('beto');
    $this->school->call('PUT', "/learn/courses/$course/tasks/{$this->items[0]}", ['text' => 'Listo', 'file_ids' => [], 'submit' => true])->assertOk();
    Mail::fake();
    dispatch_sync(new RemindDeadlines);
    dispatch_sync(new RemindDeadlines);
    // A Beto le toca por la tarde: lo que cierra de noche no se recuerda de noche
    expect(($this->got)('ana'))->toBe(['Tarea 1 y Tarea 2: se cierran pronto'])->and(($this->got)('beto'))->toBe([]);
    $this->travelTo('2026-12-21 23:05:00');
    dispatch_sync(new RemindDeadlines);
    expect(($this->got)('ana'))->toHaveCount(1)->and(($this->got)('beto'))->toBe(['Tarea 2: se cierra mañana a las 23:30']);
    Mail::assertSent(Notice::class, fn (Notice $m): bool => $m->hasTo('beto@ejemplo.test') && str_ends_with($m->url, "/cursos/$course/{$this->items[1]}") && $m->action === 'Empezar' && $m->body === 'Es de Costura y todavía no la empiezas.');
});

it('el texto que la institución escribió para «un día antes» solo sale un día antes', function (): void {
    ($this->as)('admin');
    ($this->write)('DUE', 'Mañana vence {actividad}', 'Apúrate.')->assertOk();
    $course = ($this->open)('Costura', '2026-12-24 15:00:00');
    ($this->enroll)($course, 'ana');
    Mail::fake();
    dispatch_sync(new RemindDeadlines);
    expect(($this->got)('ana'))->toBe(['«Tarea 1»: se cierra el jueves a las 10:00']);
    $this->travelTo('2026-12-23 15:05:00');
    dispatch_sync(new RemindDeadlines);
    expect(($this->got)('ana'))->toBe(['«Tarea 1»: se cierra el jueves a las 10:00', 'Mañana vence Tarea 1']);
});

it('a quien lleva diez días sin entrar le escribe una vez, si la institución lo encendió', function (): void {
    // Todo antes de hoy: la bandeja de salida mira el reloj de la base
    $this->travelTo('2026-12-01 15:00:00');
    $course = ($this->open)('Costura', '2027-01-30 12:00:00');
    ($this->enroll)($course, 'ana', 'beto');
    ($this->as)('ana');
    ($this->as)('beto');
    School::asSystem(function ($db): void {
        // Ana, hace doce días; Beto, hace meses
        foreach ([$this->ana => '2026-12-01 15:00:00', $this->beto => '2026-09-01 15:00:00'] as $id => $at) {
            $db->table('users')->where('id', $id)->update(['last_seen_at' => $at, 'last_login_at' => $at]);
        }
    });
    $this->school->call('DELETE', '/session');
    $this->travelTo('2026-12-13 15:00:00');
    Mail::fake();
    dispatch_sync(new RemindStudents);
    expect(($this->got)('ana'))->toBe([]);

    ($this->as)('admin');
    $this->school->call('PUT', '/automatic-mails/MISSED/state', ['on' => true])->assertOk();
    dispatch_sync(new RemindStudents);
    $this->travelTo('2026-12-14 15:00:00');
    dispatch_sync(new RemindStudents);
    expect(($this->got)('ana'))->toBe(['Costura sigue aquí'])->and(($this->got)('beto'))->toBe([]);
});
