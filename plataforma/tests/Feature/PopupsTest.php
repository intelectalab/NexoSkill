<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'admin' => 'COORDINATOR', 'luis' => 'STUDENT', 'beto' => 'STUDENT', 'caro' => 'STUDENT', 'rosa' => 'PARENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    School::asSystem(fn ($db) => $db->table('guardian_links')->insert(['tenant_id' => $this->school->tenant, 'guardian_user_id' => $this->rosa, 'student_user_id' => $this->luis, 'relationship' => 'TUTOR', 'verified_at' => now()]));
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'ACADEMY', 'template_json' => '{"off":[]}']);
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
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
    $this->popup = fn (array $more = []): array => ['title' => 'Ciclo de verano', 'kind' => 'IMAGE_TEXT', 'body' => 'Empieza en **enero**.', 'position' => 'BOTTOM_RIGHT', 'size' => 'MEDIUM', 'style' => 'LIGHT', 'queue' => 'TOGETHER', 'trigger' => 'LOAD', 'frequency' => 'SESSION', 'audience' => 'SIGNED', ...$more];
    $this->make = fn (array $more = []) => $this->school->call('POST', '/popups', ($this->popup)($more));
    $this->sees = fn (): array => collect($this->school->call('GET', '/popups/mine')->assertOk()->json('data'))->pluck('title')->all();
    /** El dato «¿Qué te interesa?» con sus categorías. */
    $this->ask = fn (string $about, array $links) => $this->school->call('PUT', "/own-fields/$about", ['fields' => [['name' => '¿Qué te interesa?', 'kind' => 'CHOICE', 'choices' => ['Ciencias', 'Letras'], 'recommends' => true, 'links' => $links]]]);
});

it('la administración lo crea, lo apaga, lo cambia y lo elimina; nadie más', function (): void {
    ($this->as)('admin');
    $id = ($this->make)()->assertCreated()->assertJsonPath('data.0.state', 'ON')->assertJsonPath('most', 3)->assertJsonPath('data.0.image', null)->json('data.0.id');
    expect(($this->sees)())->toBe(['Ciclo de verano']);
    $this->school->call('PUT', "/popups/$id/on", ['on' => false])->assertOk()->assertJsonPath('data.0.state', 'OFF');
    expect(($this->sees)())->toBe([]);
    $this->school->call('PUT', "/popups/$id", ($this->popup)(['title' => 'Otro']))->assertOk()->assertJsonPath('data.0.title', 'Otro')->assertJsonPath('data.0.state', 'OFF');
    $this->school->call('PUT', '/popups/most', ['most' => 11])->assertUnprocessable();
    $this->school->call('PUT', '/popups/most', ['most' => 0])->assertOk()->assertJsonPath('most', 0);
    foreach (['docente', 'luis', 'rosa'] as $who) {
        ($this->as)($who);
        $this->school->call('GET', '/popups')->assertForbidden();
        ($this->make)()->assertForbidden();
        $this->school->call('DELETE', "/popups/$id")->assertForbidden();
    }
    ($this->as)('admin');
    $this->school->call('DELETE', "/popups/$id")->assertOk()->assertJsonPath('data', []);
    $this->school->call('DELETE', "/popups/$id")->assertNotFound();
    $this->school->call('PUT', '/popups/'.Str::uuid(), ($this->popup)())->assertNotFound();
});

it('no acepta HTML, enlaces peligrosos ni videos de otro sitio', function (array $change, string $field): void {
    ($this->as)('admin');
    ($this->make)($change)->assertJsonValidationErrorFor($field);
})->with([
    [['kind' => 'HTML'], 'kind'], [['goes_to' => 'javascript:alert(1)'], 'goes_to'], [['goes_to' => '//otro.test'], 'goes_to'], [['goes_to' => 'data:text/html,x'], 'goes_to'], [['goes_text' => 'Ver'], 'goes_to'],
    [['image_to' => '/\\otro.test'], 'image_to'], [['kind' => 'VIDEO'], 'video'], [['kind' => 'VIDEO', 'video' => 'https://otro.test/x.mp4'], 'video'], [['kind' => 'VIDEO', 'video' => 'https://www.youtube.com/watch?v=corto'], 'video'],
    [['kind' => 'IMAGE'], 'image'], [['kind' => 'IMAGE'], 'image_alt'], [['image' => '0f0e0d0c-0b0a-4908-8706-050403020100'], 'image'], [['body' => ''], 'body'], [['title' => ' '], 'title'],
    [['trigger' => 'SCROLL', 'trigger_at' => 0], 'trigger_at'], [['frequency' => 'DAYS'], 'every_days'], [['from' => '2027-02-01', 'until' => '2027-01-01'], 'until'],
    [['audience' => 'VISITORS', 'pages' => ['HOME']], 'pages.0'], [['audience' => 'ALL', 'interest' => 'Ciencias'], 'interest'],
]);

it('guarda un video de YouTube o Vimeo y un botón a una pantalla de aquí o a una página web', function (string $video): void {
    ($this->as)('admin');
    ($this->make)(['kind' => 'VIDEO', 'body' => null, 'video' => $video, 'goes_to' => 'http://ejemplo.test/x'])->assertCreated()->assertJsonPath('data.0.video', $video)->assertJsonPath('data.0.goes_text', 'Ver más');
    ($this->make)(['goes_to' => '/catalogo', 'goes_text' => 'Matricularme'])->assertCreated()->assertJsonPath('data.0.goes_to', '/catalogo');
})->with(['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?t=4', 'https://vimeo.com/76979871']);

it('sin cuenta solo se ven los vigentes para visitantes, sin decir a quién van', function (): void {
    ($this->as)('admin');
    $image = $this->school->file($this->admin, 'text');
    $hidden = $this->school->file($this->admin, 'text');
    ($this->make)(['title' => 'De adentro', 'kind' => 'IMAGE', 'image' => $hidden, 'image_alt' => 'x'])->assertCreated();
    ($this->make)(['title' => 'Matrícula abierta', 'audience' => 'VISITORS', 'kind' => 'IMAGE', 'image' => $image, 'image_alt' => 'La matrícula abre el lunes'])->assertCreated();
    ($this->make)(['title' => 'Para todos', 'audience' => 'ALL', 'pages' => ['LOGIN', 'HOME'], 'priority' => 9])->assertCreated();
    ($this->make)(['title' => 'Solo en el inicio', 'audience' => 'ALL', 'pages' => ['HOME']])->assertCreated();
    ($this->make)(['title' => 'Caducado', 'audience' => 'VISITORS', 'from' => '2026-01-01', 'until' => '2026-01-02'])->assertCreated();
    ($this->make)(['title' => 'Todavía no', 'audience' => 'VISITORS', 'from' => now()->addDay()->toIso8601String()])->assertCreated();
    expect(collect($this->school->call('GET', '/popups')->json('data'))->pluck('state', 'title')->all())->toMatchArray(['Caducado' => 'ENDED', 'Todavía no' => 'WAITS', 'Para todos' => 'ON']);

    $this->school->call('DELETE', '/session');
    $shown = $this->school->call('GET', '/web/popups')->assertOk()->assertJsonPath('most', 3)->json('data');
    // El de más prioridad, primero
    expect(array_column($shown, 'title'))->toBe(['Para todos', 'Matrícula abierta'])
        ->and(array_intersect(['audience', 'category_id', 'interest', 'target_course_id', 'target_in', 'course_id', 'priority', 'state', 'created_by'], array_keys($shown[0])))->toBe([]);
    $this->school->call('GET', "/web/popups/files/$hidden")->assertNotFound();
    $this->school->call('GET', '/popups/mine')->assertUnauthorized();
    $this->school->call('GET', '/popups')->assertUnauthorized();
});

it('la imagen de un aviso para visitantes se abre sin cuenta', function (): void {
    Storage::fake('files');
    $image = $this->school->file($this->admin, 'text');
    Storage::disk('files')->put($image, 'x');
    ($this->as)('admin');
    $id = ($this->make)(['audience' => 'VISITORS', 'kind' => 'IMAGE', 'image' => $image, 'image_alt' => 'Afiche'])->assertCreated()->json('data.0.id');
    $this->school->call('DELETE', '/session');
    $this->school->call('GET', "/web/popups/files/$image")->assertOk();
    ($this->as)('admin');
    $this->school->call('PUT', "/popups/$id/on", ['on' => false]);
    $this->school->call('DELETE', '/session');
    $this->school->call('GET', "/web/popups/files/$image")->assertNotFound();
});

it('va a quien marcó ciencias y no está en el curso, y a nadie más', function (): void {
    $course = ($this->open)('Biología', [$this->beto], 'Ciencias naturales');
    ($this->as)('admin');
    ($this->ask)('people', [['choice' => 'Ciencias', 'category' => ($this->category)('Ciencias naturales')]])->assertOk();
    $field = $this->school->call('GET', '/own-fields/people')->json('data.0.id');
    foreach (['luis' => 'Ciencias', 'beto' => 'Ciencias', 'caro' => 'Letras'] as $who => $choice) {
        School::asSystem(fn ($db) => $db->table('own_values')->insert(['tenant_id' => $this->school->tenant, 'field_id' => $field, 'user_id' => $this->$who, 'value' => $choice]));
    }
    ($this->make)(['interest' => 'Ciencias', 'target_course_id' => $course, 'target_in' => false])->assertCreated();
    ($this->make)(['title' => 'Para los de adentro', 'target_course_id' => $course, 'target_in' => true])->assertCreated();
    ($this->make)(['title' => 'De la categoría', 'category_id' => ($this->category)('Ciencias naturales')])->assertCreated();
    ($this->make)(['interest' => 'Danza'])->assertJsonValidationErrorFor('interest');
    foreach (['luis' => ['Ciclo de verano'], 'beto' => ['De la categoría', 'Para los de adentro'], 'caro' => [], 'docente' => [], 'admin' => [], 'rosa' => ['Ciclo de verano']] as $who => $titles) {
        ($this->as)($who);
        expect(($this->sees)())->toBe($titles, $who);
    }
    // Su categoría no se elimina: saldría a todos
    ($this->as)('admin');
    $this->school->call('DELETE', '/course-categories/'.($this->category)('Ciencias naturales'))->assertUnprocessable()->assertJsonPath('errors.name.0', 'Hay avisos emergentes dirigidos a esta categoría. Cámbialos primero en «Avisos emergentes».');
});

it('el de un curso lo recibe solo quien está dentro', function (): void {
    $course = ($this->open)('Biología', [$this->luis]);
    ($this->as)('admin');
    ($this->make)(['course_id' => $course, 'pages' => ['HOME']])->assertCreated()->assertJsonPath('data.0.pages', []);
    foreach (['luis' => 1, 'beto' => 0, 'docente' => 1, 'admin' => 1, 'rosa' => 0] as $who => $count) {
        ($this->as)($who);
        $this->school->call('GET', '/popups/mine')->assertOk()->assertJsonCount($count, 'data');
    }
    ($this->as)('luis');
    $this->school->call('GET', '/popups/mine')->assertJsonPath('data.0.course_id', $course)->assertJsonMissingPath('data.0.audience');
});

it('en kinder lo ve la familia y nunca el niño; y no sale durante un examen ni una partida', function (): void {
    $room = ($this->open)('Aula de 4 años', [], null, 'KINDER');
    $other = ($this->open)('Biología', [$this->luis]);
    ($this->as)('admin');
    ($this->make)()->assertCreated();
    ($this->as)('luis');
    expect(($this->sees)())->toBe(['Ciclo de verano']);

    $game = (string) Str::uuid();
    School::asSystem(function ($db) use ($other, $game): void {
        $db->table('live_games')->insert(['id' => $game, 'tenant_id' => $this->school->tenant, 'course_id' => $other, 'host_id' => $this->docente, 'title' => 'x', 'code' => '123456', 'seconds' => 20, 'host_seen_at' => now(), 'created_at' => now()]);
        $db->table('live_game_players')->insert(['tenant_id' => $this->school->tenant, 'game_id' => $game, 'user_id' => $this->luis, 'joined_at' => now()]);
    });
    expect(($this->sees)())->toBe([]);
    School::asSystem(fn ($db) => $db->table('live_games')->where('id', $game)->update(['status' => 'FINISHED', 'finished_at' => now()]));
    expect(($this->sees)())->toBe(['Ciclo de verano']);
    School::asSystem(fn ($db) => $db->table('submissions')->insert(['tenant_id' => $this->school->tenant, 'user_id' => $this->luis, 'mode' => 'EXAM', 'status' => 'IN_PROGRESS', 'expires_at' => now()->addMinutes(20)]));
    expect(($this->sees)())->toBe([]);

    School::asSystem(function ($db) use ($room, $other): void {
        $db->table('submissions')->where('tenant_id', $this->school->tenant)->update(['expires_at' => now()->subMinute()]);
        $db->table('enrollments')->where('tenant_id', $this->school->tenant)->where('course_id', $other)->update(['course_id' => $room]);
    });
    expect(($this->sees)())->toBe([]);
    ($this->as)('rosa');
    expect(($this->sees)())->toBe(['Ciclo de verano']);
});
