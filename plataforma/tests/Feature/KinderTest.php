<?php

declare(strict_types=1);

use App\Modules\Identity\Infrastructure\ClassroomDoors;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'KINDER']);
    $this->school->asAdmin();
    $this->miss = $this->school->person('TEACHER', 'miss@ejemplo.test');
    // Un niño nunca eligió su contraseña: sigue en «invitado»
    [$this->mateo, $this->luz] = array_map(function (string $name): string {
        $id = $this->school->person();
        School::asSystem(function ($db) use ($id, $name): void {
            $db->table('users')->where('id', $id)->update(['first_name' => $name, 'status' => 'INVITED']);
            $db->table('user_credentials')->where('user_id', $id)->delete();
        });

        return $id;
    }, ['Mateo', 'Luz']);
    $this->group = $this->school->call('POST', '/groups', ['name' => 'Los Colibríes'])->json('data.id');
    $this->school->call('POST', "/groups/{$this->group}/members", ['student_ids' => [$this->mateo, $this->luz]])->assertOk();
    $this->course = $this->school->call('POST', '/courses', ['title' => 'Números'])->json('data');
    $this->school->call('PUT', "/courses/{$this->course['id']}/teachers", ['teacher_ids' => [$this->miss]])->assertNoContent();
    $this->school->call('POST', "/courses/{$this->course['id']}/groups", ['group_id' => $this->group])->assertSuccessful();

    $this->add = fn (string $type, string $title, array $more = []): TestResponse => $this->school->call('POST', "/courses/{$this->course['id']}/items",
        ['section_id' => $this->course['sections'][0]['id'], 'type' => $type, 'title' => $title, ...$more]);
    $this->as = function (string $email): void {
        $this->school->call('DELETE', '/session');
        $this->school->signIn($email)->assertOk();
    };
    /** Abre la puerta, y este equipo queda autorizado. */
    $this->pair = function (): void {
        $link = $this->school->call('POST', "/classrooms/{$this->group}/door")->assertOk()->json('data.link');
        $this->paired = $this->school->call('POST', '/session/classroom', ['code' => explode('#', (string) $link)[1]])->assertOk();
        $this->withCookie('nexo_salon', $this->paired->getCookie('nexo_salon')->getValue());
        $this->withCredentials();
    };
    $this->drawings = fn (): array => array_column($this->school->call('GET', "/classrooms/{$this->group}")->assertOk()->json('data.children'), 'drawing', 'id');
});

it('un niño entra tocando su dibujo y solo llega a sus juegos', function (): void {
    $drawings = ($this->drawings)();
    expect(array_unique($drawings))->toHaveCount(2);
    ($this->pair)();

    // El equipo ve nombres y dibujos, nada más
    $this->paired->assertExactJson(['data' => ['name' => 'Los Colibríes', 'ways' => ['FACES', 'CARD'], 'children' => [['name' => 'Luz', 'drawing' => $drawings[$this->luz]], ['name' => 'Mateo', 'drawing' => $drawings[$this->mateo]]]]]);
    $this->school->call('GET', '/session')->assertExactJson(['data' => null]);
    $this->school->call('POST', '/session/drawing', ['drawing' => 'triangle'])->assertStatus(410);

    $this->school->call('POST', '/session/drawing', ['drawing' => $drawings[$this->mateo]])->assertOk()->assertJsonPath('data.first_name', 'Mateo')->assertJsonPath('data.child', true)->assertJsonPath('data.drawing', $drawings[$this->mateo]);
    $this->school->call('GET', '/learn/courses')->assertOk();
    $this->school->call('GET', '/learn/games')->assertOk()->assertJsonPath('data.room', 'Los Colibríes');
    $this->school->call('POST', '/learn/games', ['world' => 'num', 'stop' => 1, 'slips' => 0])->assertOk();
    $this->school->call('GET', "/learn/courses/{$this->course['id']}/attendance")->assertForbidden();
    foreach (['/learn/certificates', '/grades', '/notifications', '/classrooms', '/calendar'] as $path) {
        expect($this->school->call('GET', $path)->status())->toBeIn([403, 404], $path);
    }
    $this->school->call('PUT', '/me/password', ['current' => 'x', 'password' => 'otra-clave-larga'])->assertForbidden();

    // Sale, y el equipo vuelve a mostrar los dibujos
    $this->school->call('DELETE', '/session')->assertNoContent();
    $this->school->call('GET', '/session/classroom')->assertJsonPath('data.name', 'Los Colibríes');
});

it('cerrar la puerta, sacarlo de la sección o terminar el día lo deja fuera', function (string $how): void {
    $drawing = ($this->drawings)()[$this->mateo];
    ($this->pair)();
    $this->school->call('POST', '/session/drawing', ['drawing' => $drawing])->assertOk();

    match ($how) {
        'cierre' => School::db()->table('classroom_doors')->where('group_id', $this->group)->delete(),
        'salida' => School::db()->table('group_members')->where('user_id', $this->mateo)->delete(),
        'suspendido' => School::db()->table('users')->where('id', $this->mateo)->update(['status' => 'SUSPENDED']),
        'día' => $this->travel(25)->hours(),
    };
    $this->school->call('GET', '/session')->assertExactJson(['data' => null]);
    $this->school->call('GET', '/learn/courses')->assertUnauthorized();
    $this->school->call('POST', '/session/drawing', ['drawing' => $drawing])->assertStatus(410);
})->with(['cierre', 'salida', 'suspendido', 'día']);

it('el código autoriza equipos por 10 minutos, y pedir otro anula el anterior', function (): void {
    $code = fn (): string => explode('#', (string) $this->school->call('POST', "/classrooms/{$this->group}/door")->json('data.link'))[1];
    [$first, $second] = [$code(), $code()];
    $this->school->call('POST', '/session/classroom', ['code' => $first])->assertStatus(410);
    $this->school->call('POST', '/session/classroom', ['code' => $second])->assertOk();
    ($this->as)('miss@ejemplo.test');
    $this->school->call('GET', '/classrooms')->assertJsonPath('data.0.open.devices', 1);

    $this->travel(11)->minutes();
    $this->school->call('POST', '/session/classroom', ['code' => $second])->assertStatus(410);
    ($this->as)('miss@ejemplo.test');
    $this->school->call('DELETE', "/classrooms/{$this->group}/door")->assertNoContent();
    $this->school->call('GET', '/classrooms')->assertJsonPath('data.0.open', null);
});

it('un equipo autorizado en una institución no abre otra', function (): void {
    ($this->pair)();
    $other = new School($this);

    $other->call('GET', '/session/classroom')->assertExactJson(['data' => null]);
    $other->call('POST', '/session/drawing', ['drawing' => 'cat'])->assertStatus(410);
});

it('sin la autorización de su familia no aparece ni entra', function (): void {
    School::asSystem(fn ($db) => $db->table('learner_profiles')->where('user_id', $this->mateo)->update(['birth_date' => now()->subYears(5)->toDateString()]));
    $drawing = ($this->drawings)()[$this->mateo];
    $this->school->call('GET', "/classrooms/{$this->group}")->assertJsonPath('data.children.1.problem', 'AUTHORIZATION');
    ($this->pair)();

    expect($this->paired->json('data.children'))->toHaveCount(1);
    $this->school->call('POST', '/session/drawing', ['drawing' => $drawing])->assertStatus(410);
});

it('elegir un dibujo que ya tiene otro los intercambia', function (): void {
    $before = ($this->drawings)();
    $this->school->call('PUT', "/classrooms/{$this->group}/drawings", ['student_id' => $this->mateo, 'drawing' => $before[$this->luz]])->assertOk();
    expect(($this->drawings)())->toEqualCanonicalizing([$this->mateo => $before[$this->luz], $this->luz => $before[$this->mateo]]);
    $this->school->call('PUT', "/classrooms/{$this->group}/drawings", ['student_id' => $this->miss, 'drawing' => 'sun'])->assertNotFound();
    $this->school->call('PUT', "/classrooms/{$this->group}/drawings", ['student_id' => $this->mateo, 'drawing' => '../x'])->assertJsonValidationErrorFor('drawing');
});

it('la abre solo quien enseña en la sección, y solo si es de kinder', function (): void {
    $this->school->person('TEACHER', 'otro@ejemplo.test');
    ($this->as)('miss@ejemplo.test');
    $this->school->call('GET', '/classrooms')->assertJsonPath('data.0.id', $this->group);
    ($this->as)('otro@ejemplo.test');
    $this->school->call('GET', '/classrooms')->assertExactJson(['data' => []]);
    $this->school->call('POST', "/classrooms/{$this->group}/door")->assertNotFound();

    // Con un curso de otro nivel deja de ser una sección de niños
    School::db()->table('courses')->where('id', $this->course['id'])->update(['level' => 'SCHOOL']);
    ($this->as)('admin@ejemplo.test');
    $this->school->call('GET', '/classrooms')->assertExactJson(['data' => []]);
    $this->school->call('POST', "/classrooms/{$this->group}/door")->assertNotFound();
});

it('un curso de kinder no lleva foros ni enlaces, y lo publicado antes tampoco los muestra', function (): void {
    ($this->add)('TEXT', 'Cuento', ['text' => 'Había una vez.'])->assertCreated();
    ($this->add)('LINK', 'Página', ['url' => 'https://ejemplo.test'])->assertCreated();
    $publish = fn (): TestResponse => $this->school->call('POST', "/courses/{$this->course['id']}/publish");
    $publish()->assertOk()->assertJsonPath('data.problem', '«Página» no va en un curso de kinder: ocúltalo o quítalo.');

    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'SCHOOL']);
    $publish()->assertOk();
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'KINDER']);

    ($this->pair)();
    $this->school->call('GET', '/session/classroom');
    School::db()->table('group_members')->where('user_id', $this->mateo)->update(['drawing' => 'sun']);
    $this->school->call('POST', '/session/drawing', ['drawing' => 'sun'])->assertOk();
    $items = $this->school->call('GET', "/learn/courses/{$this->course['id']}")->assertOk()->json('data.sections.0.items');
    expect(array_column($items, 'title'))->toBe(['Cuento']);
});

it('un niño avisa que hizo su tarea, y en el muro nada se muestra sin que su docente lo revise', function (): void {
    $task = ['text' => 'Busca una hoja seca.', 'due_at' => null, 'late' => 'YES', 'penalty' => null, 'allow_text' => false, 'allow_file' => true, 'types' => ['IMAGE'], 'max_files' => 1, 'max_mb' => 5, 'criteria' => [], 'weight' => null];
    ($this->add)('TASK', 'Trae una hoja', ['graded' => $task])->assertCreated();
    // Pide mostrar todo sin revisar: en kinder no se puede
    ($this->add)('WALL', 'Mi mascota', ['shared' => ['text' => 'Pon una foto.', 'review' => false]])->assertCreated();
    $this->school->call('POST', "/courses/{$this->course['id']}/publish")->assertOk();
    $drawings = ($this->drawings)();
    ($this->pair)();
    $enter = fn (string $child): TestResponse => $this->school->call('POST', '/session/drawing', ['drawing' => $drawings[$child]])->assertOk();

    $enter($this->mateo);
    $world = "/learn/courses/{$this->course['id']}";
    [$task, $wall] = array_column($this->school->call('GET', $world)->assertOk()->json('data.sections.0.items'), 'id');
    $this->school->call('GET', "$world/items/$task")->assertJsonPath('data.content.text', 'Busca una hoja seca.');
    $this->school->call('POST', "$world/tasks/$task/home")->assertNoContent();
    // Un niño pequeño toca dos veces
    $this->school->call('POST', "$world/tasks/$task/home")->assertNoContent();
    $this->school->call('GET', $world)->assertJsonPath('data.sections.0.items.0.done', true);
    $sent = School::db()->table('task_submissions')->where('activity_id', $task)->get();
    expect($sent)->toHaveCount(1)->and([$sent[0]->status, $sent[0]->comment, $sent[0]->student_id])->toBe(['SUBMITTED', 'Lo hizo en casa.', $this->mateo]);

    $room = "/courses/{$this->course['id']}/wall/$wall";
    $photo = $this->school->call('POST', "$room/files", ['file' => UploadedFile::fake()->image('perro.jpg', 300, 200)])->assertCreated()->json('data.id');
    $this->school->call('POST', $room, ['key' => $post = (string) Str::uuid(), 'body' => '', 'file_ids' => [$photo]])->assertNoContent();
    $this->school->call('GET', $room)->assertJsonPath('data.posts.0.pending', true);
    $this->school->call('DELETE', '/session');
    $enter($this->luz);
    $this->school->call('GET', $room)->assertOk()->assertJsonPath('data.posts', []);

    ($this->as)('miss@ejemplo.test');
    $this->school->call('GET', '/to-grade')->assertOk()->assertJsonFragment(['id' => $sent[0]->id]);
    $this->school->call('POST', "$room/$post/approve")->assertNoContent();
    $this->school->call('DELETE', '/session');
    $enter($this->luz);
    $this->school->call('GET', $room)->assertJsonPath('data.posts.0.pending', false);
});

it('un muro sin revisión publicado antes de ser kinder no lo ven los niños, y «¡Ya lo hice!» es solo de kinder', function (): void {
    ($this->add)('WALL', 'Muro abierto', ['shared' => ['text' => '', 'review' => false]])->assertCreated();
    ($this->add)('TASK', 'Ensayo', ['graded' => ['text' => 'Escribe.', 'due_at' => null, 'late' => 'YES', 'penalty' => null, 'allow_text' => true, 'allow_file' => false, 'types' => [], 'max_files' => 1, 'max_mb' => 5, 'criteria' => [], 'weight' => null]])->assertCreated();
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'SCHOOL']);
    $this->school->call('POST', "/courses/{$this->course['id']}/publish")->assertOk();
    School::asSystem(fn ($db) => $db->table('users')->where('id', $this->mateo)->update(['email' => 'mateo@ejemplo.test', 'status' => 'ACTIVE']));
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'KINDER']);
    $drawing = ($this->drawings)()[$this->mateo];
    ($this->pair)();
    $this->school->call('POST', '/session/drawing', ['drawing' => $drawing])->assertOk();
    $items = $this->school->call('GET', "/learn/courses/{$this->course['id']}")->assertOk()->json('data.sections.0.items');
    expect(array_column($items, 'title'))->toBe(['Ensayo']);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'SCHOOL']);
    $this->school->call('POST', "/learn/courses/{$this->course['id']}/tasks/{$items[0]['id']}/home")->assertNotFound();
});

it('las estrellas salen del mejor intento, y el mundo lleva su dibujo y su color', function (): void {
    $bank = $this->school->call('GET', '/bank')->assertOk()->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'U', 'title' => 'Contar'])->json('topic_id');
    $question = $this->school->call('POST', "/banks/$bank/questions", question($topic))->assertCreated()->json('data.id');
    ($this->add)('ACTIVITY', 'Contar', ['question_ids' => [$question]])->assertCreated();
    ($this->add)('TEXT', 'Cuento', ['text' => 'Había una vez.', 'rule' => ['completion' => 'VIEW']])->assertCreated();
    $this->school->call('PUT', "/courses/{$this->course['id']}", ['title' => 'Números', 'drawing' => 'cat', 'world' => 6])->assertJsonValidationErrorFor('world');
    $this->school->call('PUT', "/courses/{$this->course['id']}", ['title' => 'Números', 'drawing' => 'cat', 'world' => 3])->assertOk()->assertJsonPath('data.drawing', 'cat');
    $this->school->call('POST', "/courses/{$this->course['id']}/publish")->assertOk();
    $drawing = ($this->drawings)()[$this->mateo];
    ($this->pair)();
    $this->school->call('POST', '/session/drawing', ['drawing' => $drawing])->assertOk();

    $world = "/learn/courses/{$this->course['id']}";
    $this->school->call('GET', '/learn/courses')->assertJsonPath('data.0.stars', ['got' => 0, 'of' => 4])->assertJsonPath('data.0.drawing', 'cat')->assertJsonPath('data.0.world', 3);
    [$game, $story] = array_column($this->school->call('GET', $world)->json('data.sections.0.items'), 'id');
    $answer = function (array $activity, string $text) use ($world, $game): TestResponse {
        $q = $activity['questions'][0];

        return $this->school->call('POST', "$world/items/$game/questions/{$q['id']}", ['key' => (string) Str::uuid(), 'response' => ['selected' => idOf($q['prompt']['options'], $text)]])->assertOk();
    };

    $first = $this->school->call('GET', "$world/items/$game")->assertJsonPath('data.content.activity.stars', null)->json('data.content.activity');
    $last = $answer($first, 'Puno');
    while ($last->json('data.finished') !== true) {
        $last = $answer($first, 'Cusco');
    }
    $last->assertJsonPath('data.stars', 1);
    $this->school->call('GET', $world)->assertJsonPath('data.sections.0.items.0.stars', ['of' => 3, 'got' => 1]);

    $answer($this->school->call('POST', "$world/items/$game/again")->json('data'), 'Lima')->assertJsonPath('data.stars', 3);
    $this->school->call('GET', "$world/items/$story")->assertOk();
    // Un intento peor no quita nada
    $this->school->call('POST', "$world/items/$game/again")->assertOk();
    $this->school->call('GET', '/learn/courses')->assertJsonPath('data.0.stars', ['got' => 4, 'of' => 4]);
});

it('quien entra con contraseña ve la pantalla de los niños solo si todo lo suyo es de kinder', function (): void {
    $this->school->person(email: 'ana@ejemplo.test');
    ($this->as)('ana@ejemplo.test');
    $this->school->call('GET', '/session')->assertJsonPath('data.child', true)->assertJsonPath('data.drawing', null);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'SCHOOL']);
    $this->school->call('GET', '/session')->assertJsonPath('data.child', false);
});

it('hoy en el aula: quién vino, a quién falta mandarle la agenda y a quién acompañar', function (): void {
    ($this->add)('TEXT', 'Cuento', ['text' => 'Había una vez.', 'rule' => ['completion' => 'VIEW']])->assertCreated();
    $this->school->call('POST', "/courses/{$this->course['id']}/publish")->assertOk();
    $this->school->call('POST', '/groups', ['name' => 'Los Tucanes'])->assertSuccessful();
    ($this->as)('miss@ejemplo.test');
    $today = fn (): TestResponse => $this->school->call('GET', '/kinder/today')->assertOk();
    // Solo su aula: la otra no tiene curso suyo
    $today()->assertJsonPath('data.children', 2)->assertJsonPath('data.present', 0)->assertJsonPath('data.unmarked', 2)->assertJsonPath('data.untold', 2)->assertJsonPath('data.course_id', $this->course['id'])
        ->assertJsonPath('data.games', ['assigned' => 1, 'percent' => 0])->assertJsonPath('data.help', [])->assertJsonPath('data.rooms', [['id' => $this->group, 'name' => 'Los Colibríes', 'children' => 2, 'present' => 0, 'teachers' => ['Ana Prueba']]]);

    $day = now()->setTimezone('America/Lima')->toDateString();
    $this->school->call('PUT', "/courses/{$this->course['id']}/attendance", ['date' => $day, 'title' => null, 'marks' => [
        ['student_id' => $this->mateo, 'status' => 'LATE', 'reason' => null], ['student_id' => $this->luz, 'status' => 'ABSENT', 'reason' => null]]])->assertSuccessful();
    $today()->assertJsonPath('data.present', 1)->assertJsonPath('data.unmarked', 0)->assertJsonPath('data.untold', 1)->assertJsonPath('data.rooms.0.present', 1);

    $sheet = ['day' => $day, 'send' => false, 'notes' => [['student_id' => $this->mateo, 'ate' => 'ALL', 'rested' => true, 'mood' => 'HAPPY', 'note' => null]]];
    $this->school->call('PUT', "/courses/{$this->course['id']}/day", $sheet)->assertOk();
    $today()->assertJsonPath('data.untold', 1);
    $this->school->call('PUT', "/courses/{$this->course['id']}/day", [...$sheet, 'send' => true])->assertOk();
    $this->school->call('PUT', "/courses/{$this->course['id']}/areas/{$this->luz}", ['levels' => ['MOTOR' => 'START', 'MATH' => 'ACHIEVED'], 'comment' => null])->assertOk();
    $today()->assertJsonPath('data.untold', 0)->assertJsonPath('data.help', [['id' => $this->luz, 'name' => 'Luz Prueba', 'areas' => ['MOTOR']]]);

    ($this->as)('admin@ejemplo.test');
    $today()->assertJsonCount(2, 'data.rooms')->assertJsonPath('data.children', 2);
    $this->school->person('TEACHER', 'otra@ejemplo.test');
    ($this->as)('otra@ejemplo.test');
    $today()->assertJsonPath('data.children', 0)->assertJsonPath('data.rooms', [])->assertJsonPath('data.games.percent', null);
});

it('la tablet se abre también con seis números, y sirven diez minutos', function (): void {
    ($this->as)('miss@ejemplo.test');
    $pin = $this->school->call('POST', "/classrooms/{$this->group}/door")->assertOk()->json('data.pin');
    expect($pin)->toMatch('/^\d{6}$/');
    $this->school->call('POST', '/session/classroom', ['code' => $pin === '000000' ? '000001' : '000000'])->assertStatus(410);
    $this->school->call('POST', '/session/classroom', ['code' => $pin])->assertOk()->assertJsonPath('data.name', 'Los Colibríes');
    $this->travel(11)->minutes();
    $this->school->call('POST', '/session/classroom', ['code' => $pin])->assertStatus(410);
});

it('la tarjeta abre el espacio de su niño solo en una tablet autorizada, y se puede cambiar', function (): void {
    ($this->as)('miss@ejemplo.test');
    $this->school->call('GET', "/classrooms/{$this->group}/cards")->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('data.0.name', 'Luz Prueba');
    $card = fn (): string => app(TenantContext::class)->runForTenant($this->school->tenant, fn (): string => collect(app(ClassroomDoors::class)->cards($this->group))->firstWhere('id', $this->mateo)['code']);
    $first = $card();
    $this->school->call('POST', '/session/card', ['card' => $first])->assertStatus(410)->assertJsonPath('code', 'DOOR_CLOSED');
    ($this->pair)();
    $this->school->call('POST', '/session/card', ['card' => substr($first, 0, -1).'z'])->assertStatus(410)->assertJsonPath('code', 'CARD_UNKNOWN');
    $this->school->call('POST', '/session/card', ['card' => $first])->assertOk()->assertJsonPath('data.first_name', 'Mateo')->assertJsonPath('data.child', true);

    ($this->as)('miss@ejemplo.test');
    $this->school->call('POST', "/classrooms/{$this->group}/cards/{$this->mateo}")->assertOk();
    expect($card())->not->toBe($first);
    $this->school->call('POST', '/session/card', ['card' => $first])->assertStatus(410);
});

it('con dibujos secretos entra solo quien toca los dos suyos, en orden', function (): void {
    $this->ways = fn (array $ways): TestResponse => $this->school->call('PUT', '/institution/kid-doors', ['ways' => $ways]);
    ($this->ways)([])->assertJsonValidationErrorFor('ways');
    ($this->ways)(['VOZ'])->assertUnprocessable();
    ($this->ways)(['SECRET', 'CARD'])->assertOk()->assertExactJson(['data' => ['CARD', 'SECRET']]);
    $this->school->call('GET', '/institution')->assertJsonPath('data.kid_doors', ['CARD', 'SECRET']);
    $child = fn (): array => collect($this->school->call('GET', "/classrooms/{$this->group}")->assertOk()->json('data.children'))->firstWhere('id', $this->mateo);
    $before = $child();
    $this->school->call('POST', "/classrooms/{$this->group}/secrets/{$this->mateo}")->assertOk();
    $now = $child();
    expect($now['secret'])->toHaveCount(2)->not->toBe($before['secret']);
    ($this->pair)();
    $this->paired->assertJsonPath('data.ways', ['CARD', 'SECRET'])->assertJsonCount(2, 'data.children');
    expect($this->paired->getContent())->not->toContain('secret');

    // Tocar solo el dibujo ya no basta
    $this->school->call('POST', '/session/drawing', ['drawing' => $now['drawing']])->assertStatus(410)->assertJsonPath('code', 'WAY_CLOSED');
    $try = fn (array $secret): TestResponse => $this->school->call('POST', '/session/drawing', ['drawing' => $now['drawing'], 'secret' => $secret]);
    $try(array_reverse($now['secret']))->assertUnprocessable()->assertJsonPath('code', 'SECRET_WRONG');
    $try($now['secret'])->assertOk()->assertJsonPath('data.first_name', 'Mateo')->assertJsonPath('data.child', true);
    $this->school->call('DELETE', '/session');
    foreach (range(1, 11) as $_) {
        $try(array_reverse($now['secret']))->assertUnprocessable();
    }
    $try($now['secret'])->assertUnprocessable()->assertJsonPath('code', 'SECRET_HELP');
});

it('el equipo de la casa recuerda a su niño hasta que lo olvidan', function (): void {
    $invite = fn (): TestResponse => $this->school->call('POST', "/classrooms/{$this->group}/devices/{$this->mateo}");
    $invite()->assertStatus(409);
    $this->school->call('PUT', '/institution/kid-doors', ['ways' => ['FACES', 'FAMILY', 'REMEMBERED']])->assertOk();
    $mother = $this->school->person('PARENT', 'mama@ejemplo.test');
    School::asSystem(fn ($db) => $db->table('guardian_links')->insert(['tenant_id' => $this->school->tenant, 'guardian_user_id' => $mother, 'student_user_id' => $this->mateo, 'relationship' => 'MADRE', 'verified_at' => now()]));
    ($this->as)('miss@ejemplo.test');
    $this->school->call('POST', "/classrooms/{$this->group}/devices/".Str::uuid())->assertNotFound();
    $old = explode('#', (string) $invite()->assertOk()->json('data.link'))[1];
    $link = explode('#', (string) $invite()->assertOk()->json('data.link'))[1];

    $open = fn (string $code): TestResponse => $this->school->call('POST', '/session/device', ['link' => $code]);
    $open($old)->assertStatus(410);
    $home = $open($link)->assertOk()->assertJsonPath('data.name', 'Mateo');
    // Se abre una sola vez
    $open($link)->assertStatus(410);
    $this->school->call('GET', '/session/device')->assertExactJson(['data' => null]);
    $this->withCookie('nexo_casa', $home->getCookie('nexo_casa')->getValue());
    $this->withCredentials();
    $this->school->call('GET', '/session/device')->assertJsonPath('data.name', 'Mateo');
    $this->school->call('POST', '/session/device/enter')->assertOk()->assertJsonPath('data.child', true)->assertJsonPath('data.entrance', 'HOME');
    $this->school->call('GET', '/session')->assertJsonPath('data.id', $this->mateo);
    $this->school->call('GET', '/family')->assertForbidden();

    // Apagar la forma de entrar lo saca
    $set = fn (string $ways) => School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['kid_doors' => $ways]);
    $set('{FACES}');
    $this->school->call('GET', '/session')->assertExactJson(['data' => null]);
    $set('{FACES,FAMILY,REMEMBERED}');

    ($this->as)('mama@ejemplo.test');
    $this->school->call('GET', "/family/{$this->luz}/devices")->assertNotFound();
    $devices = $this->school->call('GET', "/family/{$this->mateo}/devices")->assertOk()->assertJsonPath('data.home', true)->assertJsonCount(1, 'data.devices')->json('data.devices');
    $this->school->call('DELETE', "/family/{$this->mateo}/devices/{$devices[0]['id']}")->assertOk()->assertJsonCount(0, 'data.devices');
    $this->school->call('DELETE', '/session');
    $this->school->call('GET', '/session/device')->assertExactJson(['data' => null]);
    $this->school->call('POST', '/session/device/enter')->assertStatus(410);
});

it('la familia envía la foto de la tarea que hizo en casa, y su docente la recibe', function (): void {
    $task = ['text' => 'Dibuja tu animal.', 'due_at' => null, 'late' => 'YES', 'penalty' => null, 'allow_text' => false, 'allow_file' => false, 'types' => [], 'max_files' => 1, 'max_mb' => 5, 'criteria' => [], 'weight' => null];
    ($this->add)('TASK', 'Mi animal', ['graded' => [...$task, 'allow_text' => true]])->assertCreated();
    $this->school->call('POST', "/courses/{$this->course['id']}/publish")->assertOk();
    $item = $this->school->call('GET', "/courses/{$this->course['id']}")->json('data.sections.0.items.0.id');
    $mother = $this->school->person('PARENT', 'mama@ejemplo.test');
    School::asSystem(fn ($db) => $db->table('guardian_links')->insert(['tenant_id' => $this->school->tenant, 'guardian_user_id' => $mother, 'student_user_id' => $this->mateo, 'relationship' => 'MADRE', 'verified_at' => now()]));
    ($this->as)('mama@ejemplo.test');
    $list = "/family/{$this->mateo}/home-work";
    $send = fn (string $child, ?UploadedFile $file = null): TestResponse => $this->school->call('POST', "/family/$child/home-work/{$this->course['id']}/$item", ['file' => $file ?? UploadedFile::fake()->image('dibujo.jpg', 300, 200)]);
    $this->school->call('GET', $list)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.state', 'PENDING')->assertJsonPath('data.0.room', true);
    $send($this->luz)->assertNotFound();
    $send($this->mateo, UploadedFile::fake()->createWithContent('nota.pdf', '%PDF-1.4 hola'))->assertUnprocessable();
    $send($this->mateo)->assertOk()->assertJsonPath('data.0.state', 'SENT')->assertJsonPath('data.0.photos', 1);
    $send($this->mateo)->assertOk();
    $send($this->mateo)->assertOk()->assertJsonPath('data.0.room', false);
    $send($this->mateo)->assertUnprocessable()->assertJsonValidationErrorFor('file');

    ($this->as)('miss@ejemplo.test');
    $work = School::db()->table('task_submissions')->where('activity_id', $item)->where('student_id', $this->mateo)->sole();
    expect($work->comment)->toBe('Lo hizo en casa.')->and($work->status)->toBe('SUBMITTED');
    $this->school->call('GET', "/task-works/{$work->id}")->assertOk()->assertJsonCount(3, 'data.files');
});
