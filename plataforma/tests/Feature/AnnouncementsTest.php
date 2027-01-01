<?php

declare(strict_types=1);

use App\Modules\Notices\Application\SendAnnouncement;
use App\Modules\Notices\Mail\Notice;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ajena' => 'TEACHER', 'admin' => 'COORDINATOR', 'luis' => 'STUDENT', 'beto' => 'STUDENT', 'caro' => 'STUDENT', 'rosa' => 'PARENT', 'otra' => 'PARENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $this->$name)->update(['first_name' => ucfirst($name)]));
    }
    School::asSystem(function ($db): void {
        foreach ([['rosa', 'luis'], ['otra', 'caro']] as [$family, $student]) {
            $db->table('guardian_links')->insert(['tenant_id' => $this->school->tenant, 'guardian_user_id' => $this->$family, 'student_user_id' => $this->$student, 'relationship' => 'TUTOR', 'verified_at' => now()]);
        }
    });
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    /** Un curso publicado del docente, con su categoría. */
    $this->open = function (string $title, array $students, ?string $category = null, ?string $level = null): string {
        ($this->as)('docente');
        $course = $this->school->call('POST', '/courses', ['title' => $title])->json('data');
        $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => 'Uno', 'type' => 'TEXT', 'text' => 'x'])->assertCreated();
        $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => $students]);
        School::asSystem(fn ($db) => $db->table('courses')->where('id', $course['id'])->update(['level' => $level, 'category' => $category]));
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

        return $course['id'];
    };
    $this->category = fn (string $name): string => School::db()->table('course_categories')->where('tenant_id', $this->school->tenant)->where('name', $name)->value('id');
    $this->announce = fn (array $more = []) => $this->school->call('POST', '/announcements', ['title' => 'Paseo', 'body' => 'Traer gorra', 'audience' => 'ALL', 'email' => false, ...$more]);
    $this->id = fn (string $title = 'Paseo'): string => School::db()->table('announcements')->where('tenant_id', $this->school->tenant)->where('title', $title)->value('id');
    $this->titles = fn (string $query = ''): array => collect($this->school->call('GET', "/announcements$query")->assertOk()->json('data'))->pluck('title')->sort()->values()->all();
    $this->told = fn (): array => School::db()->table('notifications')->where('tenant_id', $this->school->tenant)->where('template_code', 'ANNOUNCEMENT')->pluck('user_id')->sort()->values()->all();
    $this->people = fn (string ...$names): array => collect($names)->map(fn (string $n): string => $this->$n)->sort()->values()->all();
});

it('la pestaña de un curso trae solo sus anuncios', function (): void {
    $one = ($this->open)('Física', [$this->luis]);
    $two = ($this->open)('Historia', [$this->luis]);
    ($this->announce)(['course_id' => $one, 'audience' => null, 'title' => 'Del uno'])->assertCreated()->assertJsonPath('data.0.course_id', $one);
    ($this->announce)(['course_id' => $two, 'audience' => null, 'title' => 'Del dos'])->assertCreated();
    expect(($this->titles)("?course=$one"))->toBe(['Del uno'])->and(($this->titles)())->toBe(['Del dos', 'Del uno']);
    $this->school->call('GET', '/announcements?course=x')->assertStatus(422);
    ($this->as)('ajena');
    expect(($this->titles)("?course=$one"))->toBe([]);
});

it('confirma el alumno del curso, el contador es de alumnos y dice quién falta', function (): void {
    $course = ($this->open)('Laboratorio', [$this->luis, $this->beto]);
    ($this->announce)(['course_id' => $course, 'audience' => 'STUDENTS', 'needs_ack' => true, 'popup' => true])->assertCreated()->assertJsonPath('data.0.acks', ['done' => 0, 'of' => 2])->assertJsonPath('data.0.acked', null);
    $id = ($this->id)();

    // Ni la familia, ni quien no está en el curso, ni un docente que no lo recibe
    foreach (['rosa', 'caro', 'ajena'] as $who) {
        ($this->as)($who);
        $this->school->call('POST', "/announcements/$id/ack")->assertNotFound();
    }
    ($this->as)('luis');
    $this->school->call('GET', '/announcements/entering')->assertJsonPath('data.0.ack', true);
    // Cerrar la ventana no confirma
    $this->school->call('POST', "/announcements/$id/close")->assertNoContent();
    $this->school->call('GET', '/announcements')->assertJsonPath('data.0.acked', false)->assertJsonPath('data.0.acks', null);
    $this->school->call('POST', "/announcements/$id/ack")->assertOk()->assertJsonPath('data.0.acked', true);
    $this->school->call('GET', "/announcements/$id/missing")->assertForbidden();

    ($this->as)('ajena');
    $this->school->call('GET', "/announcements/$id/missing")->assertForbidden();
    foreach (['docente', 'admin'] as $who) {
        ($this->as)($who);
        $this->school->call('GET', '/announcements')->assertJsonPath('data.0.acks', ['done' => 1, 'of' => 2]);
        $this->school->call('GET', "/announcements/$id/missing")->assertExactJson(['data' => [['id' => $this->beto, 'name' => 'Beto Prueba', 'family' => false, 'students' => '']]]);
    }
});

it('confirman los docentes; y si es para todos, cada quien, menos quien administra', function (): void {
    ($this->as)('admin');
    ($this->announce)(['audience' => 'TEACHERS', 'title' => 'Directiva', 'needs_ack' => true])->assertCreated()->assertJsonPath('data.0.acks', ['done' => 0, 'of' => 2]);
    ($this->announce)(['title' => 'General', 'needs_ack' => true])->assertCreated()->assertJsonPath('data.0.acks.of', 7);
    // Sin pedirlo, nadie confirma
    ($this->announce)()->assertJsonPath('data.0.acks', null);
    $this->school->call('POST', '/announcements/'.($this->id)('General').'/ack')->assertForbidden();
    ($this->as)('docente');
    $this->school->call('POST', '/announcements/'.($this->id)('Directiva').'/ack')->assertOk();
    $this->school->call('POST', '/announcements/'.($this->id)().'/ack')->assertNotFound();
    ($this->as)('beto');
    $this->school->call('POST', '/announcements/'.($this->id)('Directiva').'/ack')->assertNotFound();
    $this->school->call('POST', '/announcements/'.($this->id)('General').'/ack')->assertOk();
    ($this->as)('admin');
    expect(collect($this->school->call('GET', '/announcements/'.($this->id)('General').'/missing')->json('data'))->firstWhere('name', 'Rosa Prueba'))->toMatchArray(['family' => true, 'students' => 'Luis Prueba']);
    expect(collect($this->school->call('GET', '/announcements/'.($this->id)('Directiva').'/missing')->json('data'))->pluck('name')->all())->toBe(['Ajena Prueba']);
});

it('al niño que entra a su propia pantalla no se le pide confirmar', function (): void {
    $course = ($this->open)('Sala Amarilla', [$this->luis], null, 'KINDER');
    ($this->announce)(['course_id' => $course, 'needs_ack' => true])->assertCreated()->assertJsonPath('data.0.acks', ['done' => 0, 'of' => 1]);
    ($this->as)('luis');
    $this->school->call('GET', '/announcements')->assertJsonPath('data.0.acked', null);
});

it('el de una categoría llega solo a quien lleva algo de ella, en la lista, la ventana, la campana, el correo y las familias', function (): void {
    ($this->open)('Biología', [$this->luis], 'Ciencias');
    ($this->open)('Química', [$this->luis, $this->beto], 'Ciencias');
    $art = ($this->open)('Pintura', [$this->caro], 'Arte');
    $science = ($this->category)('Ciencias');
    // Un docente no puede dirigirse a una categoría
    ($this->announce)(['category_id' => $science])->assertForbidden();

    ($this->as)('admin');
    ($this->announce)(['category_id' => $science, 'course_id' => $art])->assertJsonValidationErrorFor('category_id');
    ($this->announce)(['category_id' => $science, 'audience' => 'TEACHERS'])->assertJsonValidationErrorFor('audience');
    ($this->announce)(['category_id' => fake()->uuid()])->assertNotFound();
    ($this->announce)(['category_id' => $science, 'popup' => true, 'needs_ack' => true, 'email' => true, 'spoken' => 'Hola'])->assertCreated()
        ->assertJsonPath('data.0.category', 'Ciencias')->assertJsonPath('data.0.acks', ['done' => 0, 'of' => 3]);
    // Luis lleva dos cursos y le llega una vez
    expect(($this->told)())->toBe(($this->people)('luis', 'beto', 'rosa'));
    $id = ($this->id)();
    foreach (['luis' => 1, 'beto' => 1, 'rosa' => 1, 'caro' => 0, 'otra' => 0] as $who => $many) {
        ($this->as)($who);
        $this->school->call('GET', '/announcements')->assertJsonCount($many, 'data');
        $this->school->call('GET', '/announcements/entering')->assertJsonCount($many, 'data');
        $this->school->call('GET', '/notices')->assertJsonCount($many, 'data.items');
        $many || $this->school->call('POST', "/announcements/$id/ack")->assertNotFound();
    }
    ($this->as)('caro');
    $this->school->call('GET', '/learn/courses/spoken')->assertJsonPath('data', []);
    // Quien dicta en ella lo ve, sin ventana; la otra docente, no
    foreach (['docente' => 1, 'ajena' => 0] as $who => $many) {
        ($this->as)($who);
        $this->school->call('GET', '/announcements')->assertJsonCount($many, 'data');
        $this->school->call('GET', '/announcements/entering')->assertJsonCount(0, 'data');
    }
    // La categoría no se elimina mientras tenga anuncios: se perderían, o quedarían para toda la institución
    ($this->as)('admin');
    $this->school->call('DELETE', "/course-categories/$science")->assertJsonPath('errors.name.0', 'Hay anuncios dirigidos a esta categoría. Elimínalos primero en «Anuncios».');
    $this->school->call('DELETE', "/announcements/$id")->assertSuccessful();
    // Ni mientras tenga cursos
    $this->school->call('DELETE', "/course-categories/$science")->assertJsonValidationErrorFor('name');
});

it('el botón lleva a una pantalla o a una página segura, y a nada más', function (): void {
    ($this->as)('admin');
    foreach (['javascript:alert(1)', 'JaVaScRiPt:alert(1)', "java\nscript:alert(1)", 'data:text/html,x', '//otro.test', '/\\otro.test', 'http://otro.test', 'https://', 'https:///x', 'https://otro.test/a b', 'cursos'] as $bad) {
        ($this->announce)(['goes_to' => $bad])->assertJsonValidationErrorFor('goes_to');
    }
    ($this->announce)(['title' => 'Dentro', 'goes_to' => '/catalogo', 'goes_text' => 'Matricularme', 'popup' => true])->assertCreated()->assertJsonPath('data.0.goes_to', '/catalogo');
    ($this->announce)(['title' => 'Fuera', 'goes_to' => ' https://otro.test/a?b=1 '])->assertCreated()->assertJsonPath('data.0.goes_to', 'https://otro.test/a?b=1')->assertJsonPath('data.0.goes_text', 'Ver más');
    ($this->announce)(['title' => 'Sin', 'goes_text' => 'Nada'])->assertCreated()->assertJsonPath('data.0.goes_text', null);
    // Copiada de la propia plataforma, es una pantalla de aquí
    $home = str_replace('{slug}', School::db()->table('tenants')->where('id', $this->school->tenant)->value('slug'), config()->string('tenancy.institution_url'));
    ($this->announce)(['title' => 'Copiada', 'goes_to' => "$home/calendario"])->assertCreated()->assertJsonPath('data.0.goes_to', '/calendario');
    ($this->as)('luis');
    $this->school->call('GET', '/announcements/entering')->assertJsonPath('data.0.goes_to', '/catalogo')->assertJsonPath('data.0.goes_text', 'Matricularme');
});

it('un comunicado de solo imagen se guarda si dice qué se ve, y por correo se entiende sin ella', function (): void {
    ($this->as)('beto');
    $this->school->call('PUT', '/me/notices', ['email' => true, 'quiet' => false]);
    ($this->as)('admin');
    $image = fn (string $alt): string => "![$alt](imagen:0f0e0d0c-0b0a-4908-8706-050403020100)";
    ($this->announce)(['body' => $image('')])->assertJsonValidationErrorFor('body');
    ($this->announce)(['title' => 'Matrícula de verano', 'body' => $image('Afiche: la matrícula abre el 5 de enero'), 'email' => true])->assertCreated();
    Mail::assertSent(Notice::class, function (Notice $m): bool {
        $m->assertSeeInHtml('Matrícula de verano')->assertSeeInHtml('Afiche: la matrícula abre el 5 de enero')->assertSeeInHtml($m->url);
        $m->assertSeeInText('Afiche: la matrícula abre el 5 de enero')->assertSeeInText($m->url);

        return $m->hasTo('beto@ejemplo.test') && str_ends_with($m->url, '/anuncios');
    });
});

it('programado para mañana, hoy no aparece ni avisa; solo lo ve quien puede retirarlo', function (): void {
    ($this->as)('admin');
    $tomorrow = now()->addDay()->toIso8601String();
    ($this->announce)(['from' => now()->subHour()->toIso8601String()])->assertJsonValidationErrorFor('from');
    ($this->announce)(['from' => $tomorrow, 'until' => now()->addHour()->toIso8601String()])->assertJsonValidationErrorFor('until');
    ($this->announce)(['from' => $tomorrow, 'popup' => true, 'needs_ack' => true, 'email' => true])->assertCreated()->assertJsonPath('data.0.waits', true)->assertJsonPath('data.0.acks', null);
    expect(($this->told)())->toBe([]);
    $id = ($this->id)();
    foreach (['luis', 'rosa', 'docente'] as $who) {
        ($this->as)($who);
        $this->school->call('GET', '/announcements')->assertJsonPath('data', []);
        $this->school->call('GET', '/announcements/entering')->assertJsonPath('data', []);
        $this->school->call('POST', "/announcements/$id/ack")->assertNotFound();
    }
    // Llegó su hora
    School::asSystem(fn ($db) => $db->table('announcements')->where('id', $id)->update(['publish_at' => now()->subMinute()]));
    dispatch_sync(new SendAnnouncement($this->school->tenant, $id));
    expect(($this->told)())->toHaveCount(7);
    ($this->as)('luis');
    $this->school->call('GET', '/announcements/entering')->assertJsonCount(1, 'data');

    ($this->as)('admin');
    Queue::fake();
    ($this->announce)(['from' => $tomorrow])->assertCreated();
    Queue::assertPushed(SendAnnouncement::class, fn (SendAnnouncement $job): bool => $job->delay !== null && $job->delay->isTomorrow());
});
