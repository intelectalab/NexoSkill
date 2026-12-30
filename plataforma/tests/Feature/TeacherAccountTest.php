<?php

declare(strict_types=1);

use App\Modules\Identity\Application\ForgetGuests;
use App\Modules\Platform\Application\SignupLetter;
use App\Modules\Teachers\Application\MoveContent;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    Storage::fake(config()->string('filesystems.files_disk'));
    /** El sitio con términos, privacidad y el registro abierto. */
    $this->site = fn (array $more = []) => School::db()->table('platform_landing')->updateOrInsert(['id' => 1], ['content_json' => json_encode(['ready' => ['teachers', 'trial'], 'terms' => 'Uno.', 'privacy' => 'Dos.', 'form' => true, ...$more])]);
    $this->asks = ['kind' => 'TEACHER', 'first_name' => 'Rosa', 'last_name' => 'Quispe', 'email' => $this->mail = 'rosa-'.Str::lower(Str::random(8)).'@ejemplo.test', 'level' => 'HIGHER', 'teaches' => 'Seguridad en obra', 'accept' => true];
    $this->link = fn (string $email): ?string => ($m = Mail::sent(SignupLetter::class, fn (SignupLetter $m): bool => $m->hasTo($email))->last()) === null || ! str_contains($m->url, '/crear-cuenta#') ? null : Str::after($m->url, '#');

    /** Una cuenta de docente ya abierta, con quien la usa dentro. */
    $this->school = new School($this);
    School::db()->table('tenants')->where('id', $this->school->tenant)->update(['kind' => 'TEACHER', 'listed' => false]);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'HIGHER']);
    // Propio de cada prueba: las cuentas del mismo correo se buscan en todas las instituciones
    $this->own = 'docente-'.Str::lower(Str::random(8)).'@ejemplo.test';
    $this->owner = $this->school->person('TEACHER', $this->own);
    $this->in = function (?string $email = null, ?School $where = null): void {
        $email ??= $this->own;
        ($where ?? $this->school)->call('DELETE', '/session');
        ($where ?? $this->school)->signIn($email)->assertOk();
    };
    /** Un curso publicado, con una actividad de tres preguntas de verdadero o falso. */
    $this->build = function (string $title = 'Seguridad'): array {
        $course = $this->school->call('POST', '/courses', ['title' => $title])->assertCreated()->json('data');
        $bank = $this->school->call('GET', "/courses/{$course['id']}/bank")->assertOk()->json('data');
        $topic = $this->school->call('POST', "/banks/{$bank['id']}/topics", ['unit' => 'Unidad', 'title' => 'Cascos', 'concept' => ''])->assertCreated()->json('data.topics.0.id');
        $ids = array_map(fn (string $stem): string => $this->school->call('POST', "/banks/{$bank['id']}/questions", [...question($topic, 'tf'), 'level' => 1, 'stem' => $stem])->assertCreated()->json('data.id'), ['El casco vence', 'El arnés vence', 'La soga vence']);
        $item = $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'ACTIVITY', 'title' => 'Practica', 'question_ids' => $ids])->assertCreated()->json('data.sections.0.items.0.id');
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

        return ['id' => $course['id'], 'item' => $item, 'section' => $course['sections'][0]['id'], 'questions' => $ids];
    };
    $this->share = fn (string $course, int $max = 30): array => $this->school->call('POST', '/guest-links', ['course_id' => $course, 'max_guests' => $max, 'closes_on' => now('America/Lima')->addDays(10)->toDateString()])->assertCreated()->json('data');
    $this->guest = function (array $link, string $nickname) {
        $this->school->call('DELETE', '/session');

        return $this->school->call('POST', '/session/guest', ['link' => Str::after($link['url'], '#'), 'nickname' => $nickname]);
    };
    /** Responde las primeras de la actividad. */
    $this->answer = function (array $course, int $count): void {
        $path = "/learn/courses/{$course['id']}/items/{$course['item']}";
        $asked = $this->school->call('GET', $path)->assertOk()->json('data.content.activity.questions');
        foreach (array_slice($asked, 0, $count) as $k => $q) {
            // La primera, bien; las demás, mal hasta gastar sus oportunidades
            $values = collect($q['prompt']['statements'])->mapWithKeys(fn (array $s): array => [$s['id'] => ($k === 0) === str_contains($s['text'], 'agua')])->all();
            $this->school->call('POST', "$path/questions/{$q['id']}", ['response' => ['values' => $values], 'key' => (string) Str::uuid()])->assertSuccessful();
            $k === 0 || $this->school->call('POST', "$path/questions/{$q['id']}", ['response' => ['values' => $values], 'key' => (string) Str::uuid()]);
        }
    };
    /** Cada invitado responde las tres. */
    $this->class = function (array $course, array $link, int $people): void {
        for ($n = 1; $n <= $people; $n++) {
            ($this->guest)($link, "Alumno $n")->assertOk();
            ($this->answer)($course, 3);
        }
    };
});

it('no hay registro hasta que el equipo lo abre y hay términos y privacidad', function (): void {
    $this->postJson(LANDING.'/signup', $this->asks)->assertNotFound();
    ($this->site)(['privacy' => null]);
    $this->postJson(LANDING.'/signup', $this->asks)->assertNotFound();
    ($this->site)();
    $this->postJson(LANDING.'/signup', $this->asks)->assertStatus(202);
});

it('la cuenta se crea recién al confirmar el correo, una sola vez, y entra directo', function (): void {
    ($this->site)();
    $before = School::db()->table('tenants')->count();
    $this->postJson(LANDING.'/signup', $this->asks)->assertStatus(202);
    $link = ($this->link)($this->mail);
    expect($link)->not->toBeNull()->and(School::db()->table('tenants')->count())->toBe($before);
    $this->postJson(LANDING.'/signup/check', ['link' => $link])->assertOk()->assertJson(['data' => ['kind' => 'TEACHER', 'first_name' => 'Rosa']]);
    $this->postJson(LANDING.'/signup/confirm', ['link' => $link, 'password' => 'corta'])->assertJsonValidationErrorFor('password');
    expect(School::db()->table('tenants')->count())->toBe($before);

    $url = $this->postJson(LANDING.'/signup/confirm', ['link' => $link, 'password' => 'andamio-verde-27'])->assertCreated()->json('data.url');
    $made = School::db()->table('tenants')->where('id', School::db()->table('signup_requests')->where('email', $this->mail)->value('tenant_id'))->sole();
    expect($made->name)->toBe('Aula de Rosa Quispe')->and($made->kind)->toBe('TEACHER')->and($made->listed)->toBeFalse()->and($url)->toContain($made->slug)->toContain('/entrar#');
    expect(School::db()->table('tenant_subscriptions')->where('tenant_id', $made->id)->value('ends_on'))->toBeNull();

    // Entra sin escribir otra vez la contraseña, y ese permiso sirve una vez
    $api = "http://{$made->slug}.nexoskill.test/api/v1";
    $this->postJson("$api/session/link", ['link' => Str::after($url, '#')])->assertOk();
    $this->getJson("$api/session")->assertJsonPath('data.role', 'TEACHER');
    $this->getJson("$api/institution")->assertJsonPath('data.personal', true);
    $this->deleteJson("$api/session");
    $this->postJson("$api/session/link", ['link' => Str::after($url, '#')])->assertStatus(410);

    $this->postJson(LANDING.'/signup/confirm', ['link' => $link, 'password' => 'andamio-verde-27'])->assertStatus(410);
    // El mismo correo no abre otra: recibe por dónde entrar, y la respuesta es la misma
    $this->postJson(LANDING.'/signup', $this->asks)->assertStatus(202);
    expect(($this->link)($this->mail))->toBeNull()->and(School::db()->table('tenants')->count())->toBe($before + 1);
});

it('si se corta antes de crear a su persona, el mismo enlace termina en la misma aula', function (): void {
    ($this->site)();
    $this->postJson(LANDING.'/signup', $this->asks)->assertStatus(202);
    $link = ($this->link)($this->mail);
    $empty = new School($this);
    School::db()->table('tenants')->where('id', $empty->tenant)->update(['kind' => 'TEACHER', 'listed' => false]);
    School::db()->table('signup_requests')->where('email', $this->mail)->update(['tenant_id' => $empty->tenant]);
    $this->postJson(LANDING.'/signup/check', ['link' => $link])->assertOk();
    expect($this->postJson(LANDING.'/signup/confirm', ['link' => $link, 'password' => 'andamio-verde-27'])->assertCreated()->json('data.url'))->toContain($empty->slug);
    expect(School::db()->table('users')->where('tenant_id', $empty->tenant)->count())->toBe(1);
});

it('rechaza correos desechables y muchos pedidos', function (): void {
    ($this->site)();
    $this->postJson(LANDING.'/signup', [...$this->asks, 'email' => 'x@mailinator.com'])->assertJsonValidationErrorFor('email');
    for ($n = 0; $n < 3; $n++) {
        $this->postJson(LANDING.'/signup', $this->asks)->assertStatus(202);
    }
    $this->postJson(LANDING.'/signup', $this->asks)->assertStatus(429);
    RateLimiter::clear('signup:'.hash('sha256', $this->mail));
});

it('una institución empieza su prueba de 30 días y llega al CRM', function (): void {
    ($this->site)();
    $ask = ['kind' => 'INSTITUTION', 'first_name' => 'Luis', 'last_name' => 'Rojas', 'email' => $this->mail, 'level' => 'SCHOOL', 'name' => 'Colegio Los Pinos', 'slug' => 'los-pinos-'.Str::lower(Str::random(6)), 'accept' => true];
    $this->postJson(LANDING.'/signup', [...$ask, 'slug' => $this->school->slug])->assertJsonValidationErrorFor('slug');
    $this->postJson(LANDING.'/signup', [...$ask, 'slug' => 'crear-cuenta'])->assertJsonValidationErrorFor('slug');
    $this->postJson(LANDING.'/signup', [...$ask, 'utm' => ['source' => 'google', 'campaign' => 'Colegios enero']])->assertStatus(202);
    $url = $this->postJson(LANDING.'/signup/confirm', ['link' => ($this->link)($this->mail), 'password' => 'andamio-verde-27'])->assertCreated()->json('data.url');
    $made = School::db()->table('tenants')->where('slug', $ask['slug'])->sole();
    expect(School::db()->table('tenant_subscriptions')->where('tenant_id', $made->id)->value('is_trial'))->toBeTrue()
        ->and(School::db()->table('platform_leads')->where('client_id', $made->id)->first(['origin', 'utm_campaign', 'first_name', 'last_name']))->toEqual((object) ['origin' => 'TRIAL', 'utm_campaign' => 'Colegios enero', 'first_name' => 'Luis', 'last_name' => 'Rojas']);
    // El administrador todavía tiene que poner el código de su teléfono
    $this->postJson("http://{$made->slug}.nexoskill.test/api/v1/session/link", ['link' => Str::after($url, '#')])->assertOk()->assertJsonPath('data.second_step', true);
});

it('un invitado entra con su apodo, estudia, y no hace nada más', function (): void {
    ($this->in)();
    $course = ($this->build)();
    $link = ($this->share)($course['id']);
    expect($link['qr'])->toContain('<svg')->and($link['url'])->toContain('/invitado#');
    $this->school->call('DELETE', '/session');
    $token = Str::after($link['url'], '#');
    $this->school->call('POST', '/session/guest/look', ['link' => $token])->assertOk()->assertJson(['data' => ['course' => 'Seguridad', 'teacher' => 'Ana Prueba', 'nickname' => null]]);

    foreach (['ana@ejemplo.test', 'A', 'Ana 76543210', '<b>Ana</b>', str_repeat('a', 31)] as $bad) {
        ($this->guest)($link, $bad)->assertJsonValidationErrorFor('nickname');
    }
    ($this->guest)($link, 'Tigre 7')->assertOk()->assertJsonPath('data.course_id', $course['id']);
    $this->school->call('GET', '/session')->assertOk()->assertJsonPath('data.guest', true)->assertJsonPath('data.first_name', 'Tigre 7')->assertJsonPath('data.email', null);
    $this->school->call('GET', "/learn/courses/{$course['id']}")->assertOk();
    ($this->answer)($course, 1);

    foreach ([['POST', '/support'], ['GET', '/learn/certificates'], ['GET', '/catalog'], ['POST', '/calendar/link'], ['PUT', '/me/password'], ['POST', '/text-files'], ['POST', '/learn/courses/join']] as [$method, $path]) {
        $this->school->call($method, $path)->assertForbidden();
    }
    ($this->guest)($link, 'tigre 7')->assertJsonValidationErrorFor('nickname');
    expect(School::db()->table('users')->where('tenant_id', $this->school->tenant)->where('first_name', 'Tigre 7')->sole())
        ->email->toBeNull()->last_name->toBe('');
});

it('respeta el tope, y al cerrar el enlace todos salen', function (): void {
    ($this->in)();
    $course = ($this->build)();
    $link = ($this->share)($course['id'], 1);
    ($this->guest)($link, 'Uno')->assertOk();
    ($this->guest)($link, 'Dos')->assertJsonValidationErrorFor('nickname')->assertSee('todos los que caben');
    expect(School::db()->table('users')->where('tenant_id', $this->school->tenant)->count())->toBe(2);

    ($this->in)();
    $this->school->call('POST', "/guest-links/{$link['id']}/close")->assertOk()->assertJsonPath('data.open', false)->assertJsonPath('data.url', null);
    ($this->guest)($link, 'Tres')->assertStatus(410);
    // Ya no cuenta en el límite de alumnos
    expect(School::db()->scalar("select app.plan_used(?, 'STUDENTS')", [$this->school->tenant]))->toBe(0);
});

it('quien estaba dentro sale cuando se cierra el enlace', function (): void {
    ($this->in)();
    $link = ($this->share)(($this->build)()['id']);
    ($this->guest)($link, 'Uno')->assertOk();
    $this->school->call('GET', '/learn/courses')->assertOk();
    School::db()->table('guest_links')->where('id', $link['id'])->update(['closes_at' => now()->subSecond()]);
    $this->school->call('GET', '/learn/courses')->assertUnauthorized();
    $this->school->call('GET', '/session')->assertJsonPath('data', null);
});

it('sigue en otro equipo con el código que le da su docente, que sirve una vez', function (): void {
    ($this->in)();
    $link = ($this->share)(($this->build)()['id']);
    ($this->guest)($link, 'Uno')->assertOk();
    ($this->in)();
    $guest = $this->school->call('GET', "/guest-links/{$link['id']}")->assertOk()->json('data.people.0.id');
    $code = $this->school->call('POST', "/guest-links/{$link['id']}/guests/$guest/code")->assertOk()->json('data.code');
    $this->school->call('DELETE', '/session');
    $token = Str::after($link['url'], '#');
    $this->school->call('POST', '/session/guest/code', ['link' => $token, 'code' => 'AAAA-AAAA'])->assertJsonValidationErrorFor('code');
    $this->school->call('POST', '/session/guest/code', ['link' => $token, 'code' => Str::lower($code)])->assertOk();
    $this->school->call('GET', '/session')->assertJsonPath('data.first_name', 'Uno');
    $this->school->call('DELETE', '/session');
    $this->school->call('POST', '/session/guest/code', ['link' => $token, 'code' => $code])->assertJsonValidationErrorFor('code');
});

it('solo una cuenta personal comparte con invitados, y solo un curso publicado', function (): void {
    ($this->in)();
    $draft = $this->school->call('POST', '/courses', ['title' => 'Borrador'])->json('data.id');
    $body = ['course_id' => $draft, 'max_guests' => 5, 'closes_on' => now()->addDays(5)->toDateString()];
    $this->school->call('POST', '/guest-links', $body)->assertJsonValidationErrorFor('course_id');
    $course = ($this->build)();
    $this->school->call('POST', '/guest-links', [...$body, 'course_id' => $course['id'], 'closes_on' => now()->addDays(200)->toDateString()])->assertJsonValidationErrorFor('closes_on');

    $other = new School($this);
    $other->person('TEACHER', 'otro@ejemplo.test');
    ($this->in)('otro@ejemplo.test', $other);
    $other->call('GET', '/guest-links')->assertNotFound();
    $other->call('GET', '/presentations')->assertNotFound();
    $id = $other->call('POST', '/courses', ['title' => 'Uno'])->json('data.id');
    expect(fn () => School::db()->table('guest_links')->insert(['tenant_id' => $other->tenant, 'course_id' => $id, 'token_hash' => str_repeat('a', 64), 'token_enc' => 'x', 'max_guests' => 5, 'closes_at' => now()->addDay(), 'created_by' => School::db()->table('users')->where('tenant_id', $other->tenant)->value('id')]))->toThrow(Exception::class);
});

it('noventa días después quedan las cifras del grupo y ningún invitado', function (): void {
    ($this->in)();
    $course = ($this->build)();
    $link = ($this->share)($course['id']);
    ($this->class)($course, $link, 5);
    School::db()->table('guest_links')->where('id', $link['id'])->update(['created_at' => now()->subDays(100), 'closes_at' => now()->subDays(89)]);
    app()->call([new ForgetGuests, 'handle']);
    expect(School::db()->table('guests')->where('link_id', $link['id'])->count())->toBe(5);

    School::db()->table('guest_links')->where('id', $link['id'])->update(['closes_at' => now()->subDays(91)]);
    app()->call([new ForgetGuests, 'handle']);
    $left = School::db()->table('guest_links')->where('id', $link['id'])->sole();
    expect($left->forgotten_at)->not->toBeNull()->and(json_decode($left->summary_json, true))->toMatchArray(['guests' => 5, 'people' => 5, 'answers' => 15])
        ->and($left->summary_json)->not->toContain('Alumno');
    foreach (['guests', 'submission_items', 'submissions', 'enrollments'] as $table) {
        expect(School::db()->table($table)->where('tenant_id', $this->school->tenant)->count())->toBe(0);
    }
    expect(School::db()->table('users')->where('tenant_id', $this->school->tenant)->pluck('id')->all())->toBe([$this->owner]);
});

it('presenta con diez respuestas, sin cifras de menos de cinco personas y sin apodos', function (): void {
    ($this->in)();
    $course = ($this->build)();
    $this->school->call('GET', "/presentations/preview/{$course['id']}")->assertJsonValidationErrorFor('course_id');
    $link = ($this->share)($course['id']);
    ($this->class)($course, $link, 4);
    ($this->in)();
    $preview = $this->school->call('GET', "/presentations/preview/{$course['id']}")->assertOk()->json('data');
    expect($preview['figures'])->toMatchArray(['people' => 4, 'answers' => 12, 'percent' => null, 'hardest' => null])->and($preview['samples'])->toHaveCount(3)
        ->and(json_encode($preview))->not->toContain('Alumno')->not->toContain('answer_key')->not->toContain('"correct"');

    ($this->guest)($link, 'Alumno 5')->assertOk();
    ($this->answer)($course, 1);
    ($this->in)();
    expect($this->school->call('GET', "/presentations/preview/{$course['id']}")->json('data.figures'))->people->toBe(5)->percent->toBeInt();

    $made = $this->school->call('POST', '/presentations', ['course_id' => $course['id'], 'institution' => 'Instituto del Sur', 'message' => 'Miren esto'])->assertCreated()->json('data');
    $this->school->call('DELETE', '/session');
    $token = Str::after($made['url'], '#');
    $this->school->call('POST', '/presentation/look', ['link' => $token])->assertOk()->assertJsonPath('data.institution', 'Instituto del Sur')->assertJsonPath('data.teacher', 'Ana Prueba');
    $answer = ['link' => $token, 'wants' => 'TRIAL', 'name' => 'Marta Solís', 'email' => 'marta@ejemplo.test'];
    $this->school->call('POST', '/presentation/answer', $answer)->assertJsonValidationErrorFor('consent');
    $this->school->call('POST', '/presentation/answer', [...$answer, 'consent' => true])->assertStatus(202);
    $lead = School::db()->table('platform_leads')->where('from_tenant_id', $this->school->tenant)->sole();
    expect($lead)->origin->toBe('PRESENT')->interest->toBe('Instituto del Sur')->source->toBe('TEACHER');
    expect(School::db()->table('notifications')->where('user_id', $this->owner)->where('template_code', 'PRESENTATION')->value('payload'))->toContain('Tu institución pidió información');

    ($this->in)();
    $this->school->call('DELETE', "/presentations/{$made['id']}")->assertOk()->assertJsonPath('data.0.revoked', true);
    $this->school->call('POST', '/presentation/look', ['link' => $token])->assertStatus(410);
});

it('el equipo ve hasta dónde llegó cada cuenta de docente', function (): void {
    ($this->in)();
    ($this->share)(($this->build)()['id']);
    asTeam($this, platformAdmin());
    $row = collect($this->getJson('http://admin.nexoskill.test/api/v1/platform/teachers')->assertOk()->json('data'))->firstWhere('id', $this->school->tenant);
    expect($row)->toMatchArray(['bank' => true, 'shared' => true, 'answers' => 0, 'enough' => false, 'presented' => false, 'trial' => null, 'bought' => null]);
});

it('lleva sus cursos a su institución si la administración acepta, sin alumnos y sin duplicar', function (): void {
    ($this->in)();
    $picture = $this->school->call('POST', '/files', ['kind' => 'document', 'file' => UploadedFile::fake()->createWithContent('guia.txt', 'Una guía de seguridad para la obra.')])->assertCreated()->json('data.id');
    School::db()->table('files')->where('id', $picture)->update(['scan_status' => 'CLEAN']);
    $course = ($this->build)();
    $add = fn (array $item) => $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['section'], ...$item])->assertCreated();
    $add(['type' => 'DOCUMENT', 'title' => 'Guía', 'file_id' => $picture]);
    $add(['type' => 'QUIZ', 'title' => 'Examen', 'rule' => ['after' => $course['item'], 'conditions' => ['join' => 'ALL', 'list' => [['kind' => 'GRADE', 'item' => $course['item'], 'min' => 70]]]], 'graded' => ['questions' => [['id' => $course['questions'][0], 'points' => 2]], 'minutes' => 30, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END', 'weight' => 3, 'has_code' => true, 'code' => 'casco']]);
    ($this->class)($course, ($this->share)($course['id']), 1);

    $there = new School($this);
    $there->person('COORDINATOR', 'admin@ejemplo.test');
    $teacher = $there->person('TEACHER', $this->own);
    $stranger = new School($this);
    $stranger->person('TEACHER', 'otro@ejemplo.test');

    ($this->in)();
    $this->school->call('GET', '/transfers')->assertOk()->assertJsonCount(1, 'data.institutions')->assertJsonPath('data.institutions.0.id', $there->tenant)->assertJsonPath('data.courses.0.title', 'Seguridad');
    $ask = ['to' => $there->tenant, 'courses' => [$course['id']], 'bank' => false, 'declares' => true];
    $this->school->call('POST', '/transfers', [...$ask, 'to' => $stranger->tenant])->assertJsonValidationErrorFor('to');
    $this->school->call('POST', '/transfers', [...$ask, 'declares' => false])->assertJsonValidationErrorFor('declares');
    $this->school->call('POST', '/transfers', $ask)->assertOk()->assertJsonPath('data.sent.0.status', 'ASKED');
    $this->school->call('POST', '/transfers', $ask)->assertJsonValidationErrorFor('to');

    ($this->in)('admin@ejemplo.test', $there);
    $id = $there->call('GET', '/transfers/received')->assertOk()->assertJsonPath('data.0.teacher', 'Ana Prueba')->json('data.0.id');
    Queue::fake([MoveContent::class]);
    $there->call('POST', "/transfers/$id/decision", ['accept' => true])->assertOk();
    $there->call('POST', "/transfers/$id/decision", ['accept' => false])->assertStatus(409);
    app()->call([new MoveContent($id), 'handle']);

    $report = $there->call('GET', '/transfers/received')->assertJsonPath('data.0.status', 'DONE')->json('data.0.report.0');
    expect($report['done'])->toBeTrue()->and($report['left'])->toBe(['La clave y la red de «Examen»: se ponen otra vez en su configuración.']);
    $new = School::db()->table('courses')->where('tenant_id', $there->tenant)->sole();
    expect($new)->title->toBe('Seguridad')->created_by->toBe($teacher)->published_version_id->toBeNull();
    foreach (['questions' => 3, 'files' => 1, 'enrollments' => 0, 'submissions' => 0] as $table => $count) {
        expect(School::db()->table($table)->where('tenant_id', $there->tenant)->count())->toBe($count);
    }
    ($this->in)($this->own, $there);
    $items = $there->call('GET', "/courses/{$new->id}")->assertOk()->json('data.sections.0.items');
    expect(array_column($items, 'title'))->toBe(['Practica', 'Guía', 'Examen'])->and($items[0]['questions'])->toHaveCount(3)->and($items[2]['rule']['after'])->toBe($items[0]['id'])
        // Lo que hay que cumplir para abrirlo apunta a lo de aquí
        ->and($items[2]['rule']['conditions']['list'][0]['item'])->toBe($items[0]['id'])
        ->and($items[1]['file']['id'])->not->toBe($picture);
    Storage::disk(config()->string('filesystems.files_disk'))->assertExists(School::db()->table('files')->where('id', $items[1]['file']['id'])->value('path'));
    $there->call('POST', "/courses/{$new->id}/publish")->assertOk();

    // Otra vez lo mismo: no se repite
    ($this->in)();
    $this->school->call('POST', '/transfers', $ask)->assertOk();
    ($this->in)('admin@ejemplo.test', $there);
    $id = $there->call('GET', '/transfers/received')->json('data.0.id');
    $there->call('POST', "/transfers/$id/decision", ['accept' => true])->assertOk();
    app()->call([new MoveContent($id), 'handle']);
    expect($there->call('GET', '/transfers/received')->json('data.0.report.0.note'))->toBe('Ya lo habías traído: se dejó como está.')
        ->and(School::db()->table('questions')->where('tenant_id', $there->tenant)->count())->toBe(3);
});

it('lleva los certificados del curso con su diseño y sus fotos, enlazados a la actividad que los muestra', function (): void {
    ($this->in)();
    $photo = fn (string $alt): string => $this->school->call('POST', '/images', ['file' => UploadedFile::fake()->image('sello.jpg', 400, 300), 'alt' => $alt, 'author' => 'Rosa', 'license' => 'OWN'])->assertSuccessful()->json('data.id');
    [$seal, $lost] = [$photo('Un sello'), $photo('Una firma')];
    $course = $this->school->call('POST', '/courses', ['title' => 'Seguridad'])->json('data');
    $at = fn (string $field): array => ['type' => 'field', 'field' => $field, 'x' => 50, 'y' => 50, 'size' => 3, 'turn' => 0];
    $image = fn (string $id): array => ['type' => 'image', 'image' => ['id' => $id, 'ratio' => 1.333], 'x' => 20, 'y' => 20, 'size' => 10, 'turn' => 0];
    $own = $this->school->call('POST', "/courses/{$course['id']}/certificate-templates", ['name' => 'Certificado del curso', 'title' => 'Aprobó', 'body' => 'por aprobar', 'color' => '#123456',
        'layout' => ['background' => 'white', 'image' => ['id' => $seal, 'ratio' => 1.333], 'elements' => [...array_map($at, ['student', 'course', 'qr', 'code']), $image($seal), $image($lost)]]])->assertOk()->json('id');
    // Uno con la plantilla de la institución, que se llama igual, y otro con la propia
    $this->school->call('POST', "/courses/{$course['id']}/certificates", ['name' => 'Participación', 'is_enabled' => true, 'needs_pass' => false])->assertOk();
    $second = $this->school->call('POST', "/courses/{$course['id']}/certificates", ['name' => 'Excelencia', 'is_enabled' => true, 'needs_pass' => true, 'pass_grade' => '16', 'template_id' => $own])->assertOk()->json('data.gives.1.id');
    $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'CERTIFICATE', 'title' => 'Tu diploma', 'certificate_id' => $second])->assertCreated();
    // Esta no pasó el antivirus: no viaja
    School::db()->table('files')->where('id', $lost)->update(['scan_status' => 'PENDING']);

    $there = new School($this);
    $there->person('COORDINATOR', 'admin@ejemplo.test');
    $there->person('TEACHER', $this->own);
    ($this->in)();
    $this->school->call('POST', '/transfers', ['to' => $there->tenant, 'courses' => [$course['id']], 'bank' => false, 'declares' => true])->assertOk();
    ($this->in)('admin@ejemplo.test', $there);
    $id = $there->call('GET', '/transfers/received')->json('data.0.id');
    Queue::fake([MoveContent::class]);
    $there->call('POST', "/transfers/$id/decision", ['accept' => true])->assertOk();
    app()->call([new MoveContent($id), 'handle']);

    expect($there->call('GET', '/transfers/received')->json('data.0.report.0'))->toMatchArray(['done' => true, 'left' => ['Una imagen del certificado «Certificado del curso»: no se pudo copiar. Ponla otra vez en su diseño.']]);
    $new = School::db()->table('courses')->where('tenant_id', $there->tenant)->value('id');
    ($this->in)($this->own, $there);
    $data = $there->call('GET', "/courses/$new/certificates")->assertOk()->json('data');
    expect(array_column($data['gives'], 'name'))->toBe(['Participación', 'Excelencia'])->and($data['gives'][1])->toMatchArray(['pass_grade' => '16', 'is_enabled' => true])
        ->and($there->call('GET', "/courses/$new")->json('data.sections.0.items.0.certificate_id'))->toBe($data['gives'][1]['id'])->not->toBe($second);
    $design = collect($data['templates'])->firstWhere('id', $data['gives'][1]['template_id']);
    expect($design)->toMatchArray(['own' => true, 'title' => 'Aprobó'])->and($design['layout']['elements'])->toHaveCount(5)
        ->and($design['layout']['image'])->toMatchArray(['alt' => 'Un sello'])->and($design['layout']['image']['id'])->not->toBe($seal)->and($design['layout']['image']['url'])->not->toBeNull()
        ->and(collect($data['templates'])->firstWhere('id', $data['gives'][0]['template_id']))->toMatchArray(['own' => true, 'title' => 'Certificado']);
});

it('lleva el banco general y, al repetir, solo lo nuevo', function (): void {
    ($this->in)();
    $bank = $this->school->call('GET', '/bank')->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'Unidad', 'title' => 'Cascos', 'concept' => ''])->json('data.topics.0.id');
    $write = fn (string $stem) => $this->school->call('POST', "/banks/$bank/questions", [...question($topic, 'tf'), 'level' => 1, 'stem' => $stem])->assertCreated();
    $write('Una');
    $there = new School($this);
    $there->person('TEACHER', $this->own);
    $there->person('COORDINATOR', 'admin@ejemplo.test');
    Queue::fake([MoveContent::class]);
    $carry = function () use ($there): string {
        ($this->in)();
        $this->school->call('POST', '/transfers', ['to' => $there->tenant, 'courses' => [], 'bank' => true, 'declares' => true])->assertOk();
        ($this->in)('admin@ejemplo.test', $there);
        $id = $there->call('GET', '/transfers/received')->json('data.0.id');
        $there->call('POST', "/transfers/$id/decision", ['accept' => true])->assertOk();
        app()->call([new MoveContent($id), 'handle']);

        return $there->call('GET', '/transfers/received')->json('data.0.report.0.note');
    };
    expect($carry())->toBe('Pasó 1 pregunta.');
    ($this->in)();
    $write('Otra');
    expect($carry())->toBe('Pasó 1 pregunta; 1 ya estaban.');
    expect(School::db()->table('skills')->where('tenant_id', $there->tenant)->count())->toBe(1);
});

it('el docente ve su plan y sus primeros pasos en su cuenta personal', function (): void {
    ($this->in)();
    $this->school->call('GET', '/teacher/start')->assertOk()->assertJson(['data' => ['questions' => false, 'published' => false, 'shared' => false, 'enough' => false, 'presented' => false]]);
    ($this->share)(($this->build)()['id']);
    $this->school->call('GET', '/teacher/start')->assertJson(['data' => ['questions' => true, 'published' => true, 'shared' => true, 'answers' => 0]]);
    $this->school->call('GET', '/teacher/plan')->assertOk()->assertExactJson(['data' => null]);
    $this->school->call('GET', '/institution/plan')->assertForbidden();
});
