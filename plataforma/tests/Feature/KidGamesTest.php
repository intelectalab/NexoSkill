<?php

declare(strict_types=1);

use App\Modules\Kinder\Domain\Game;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'KINDER']);
    $this->school->asAdmin();
    // De cinco años, con la autorización de su familia
    [$this->killa, $this->luz] = array_map(function (string $email): string {
        $id = $this->school->person('STUDENT', $email, birthDate: now()->subYears(5)->subMonth()->toDateString());
        School::asSystem(fn ($db) => $db->table('consents')->insert(['tenant_id' => $this->school->tenant, 'subject_user_id' => $id, 'granted_by_user_id' => $id, 'purpose' => 'MINOR_PROCESSING',
            'document_version' => '1', 'verification_method' => 'INSTITUTION_SIGNED', 'guardian_name' => 'Madre', 'guardian_relationship' => 'MADRE', 'guardian_document' => '1']));

        return $id;
    }, ['killa@ejemplo.test', 'luz@ejemplo.test']);
    $this->group = $this->school->call('POST', '/groups', ['name' => 'Sala Colibrí'])->json('data.id');
    $this->school->call('POST', "/groups/{$this->group}/members", ['student_ids' => [$this->killa, $this->luz]])->assertOk();
    $this->as = function (string $email): void {
        $this->school->call('DELETE', '/session');
        $this->school->signIn($email)->assertOk();
    };
    $this->play = fn (string $world, int $stop, int $slips) => $this->school->call('POST', '/learn/games', ['world' => $world, 'stop' => $stop, 'slips' => $slips]);
});

it('guarda lo mejor que hizo y da una figurita por juego nuevo', function (): void {
    ($this->as)('killa@ejemplo.test');
    $this->school->call('GET', '/learn/games')->assertOk()->assertExactJson(['data' => ['age_group' => 0, 'room' => 'Sala Colibrí', 'results' => [], 'stickers' => [], 'today' => [], 'time' => ['limit' => 20, 'minutes' => 0, 'over' => false]]]);

    // Con muchos tropiezos también se gana una estrella
    ($this->play)('num', 1, 12)->assertOk()->assertJsonPath('data.stars', 1)->assertJsonPath('data.sticker', 'cat');
    ($this->play)('num', 1, 0)->assertJsonPath('data.stars', 3)->assertJsonPath('data.sticker', null);
    // Hacerlo peor después no le quita nada
    ($this->play)('num', 1, 9)->assertJsonPath('data.progress.results', [['world' => 'num', 'stop' => 1, 'stars' => 3]]);
    ($this->play)('let', 2, 3)->assertJsonPath('data.stars', 2)->assertJsonPath('data.sticker', 'fish')->assertJsonPath('data.progress.stickers', ['cat', 'fish']);

    $row = School::db()->table('kid_game_results')->where('user_id', $this->killa)->where('world', 'num')->first();
    expect([$row->plays, $row->slips])->toBe([3, 21]);

    ($this->as)('luz@ejemplo.test');
    $this->school->call('GET', '/learn/games')->assertJsonPath('data.results', []);
});

it('el navegador no decide estrellas ni figuritas, ni inventa juegos', function (): void {
    ($this->as)('killa@ejemplo.test');
    $this->school->call('POST', '/learn/games', ['world' => 'num', 'stop' => 1, 'slips' => 9, 'stars' => 3, 'sticker' => 'sun', 'user_id' => $this->luz])->assertJsonPath('data.stars', 1)->assertJsonPath('data.sticker', 'cat');
    expect(School::db()->table('kid_game_results')->where('user_id', $this->luz)->count())->toBe(0);
    ($this->play)('mar', 1, 0)->assertUnprocessable();
    ($this->play)('num', 6, 0)->assertUnprocessable();
    ($this->play)('num', 1, -1)->assertUnprocessable();
    ($this->as)('admin@ejemplo.test');
    $this->school->call('GET', '/learn/games')->assertForbidden();
});

it('los de seis años o más juegan otros juegos y conservan sus figuritas', function (): void {
    ($this->as)('killa@ejemplo.test');
    ($this->play)('num', 1, 0)->assertOk();
    School::asSystem(fn ($db) => $db->table('learner_profiles')->where('user_id', $this->killa)->update(['birth_date' => now()->subYears(6)->subDay()->toDateString()]));
    $this->school->call('GET', '/learn/games')->assertJsonPath('data.age_group', 1)->assertJsonPath('data.results', [])->assertJsonPath('data.stickers', ['cat']);
    ($this->play)('num', 1, 0)->assertJsonPath('data.sticker', 'fish');
    School::asSystem(fn ($db) => $db->table('learner_profiles')->where('user_id', $this->killa)->update(['birth_date' => now()->subYears(9)->subDay()->toDateString()]));
    $this->school->call('GET', '/learn/games')->assertJsonPath('data.age_group', 2)->assertJsonPath('data.results', []);
    ($this->play)('num', 1, 0)->assertJsonPath('data.sticker', 'duck');
});

it('ve los juegos que le dejó su maestra hasta el día señalado', function (): void {
    foreach ([['num', 1, 2], ['let', 2, 0], ['for', 1, -1]] as [$world, $stop, $days]) {
        School::db()->table('kid_game_tasks')->insert(['tenant_id' => $this->school->tenant, 'group_id' => $this->group, 'world' => $world, 'stop' => $stop,
            'due_on' => now('America/Lima')->addDays($days)->toDateString(), 'created_at' => now()->addSeconds($stop)]);
    }
    ($this->as)('killa@ejemplo.test');
    ($this->play)('num', 1, 0)->assertOk();
    $this->school->call('GET', '/learn/games')->assertJsonPath('data.today', [['world' => 'num', 'stop' => 1, 'due_on' => now('America/Lima')->addDays(2)->toDateString(), 'done' => true],
        ['world' => 'let', 'stop' => 2, 'due_on' => now('America/Lima')->toDateString(), 'done' => false]]);
});

it('con el álbum lleno ya no hay figurita nueva', function (): void {
    expect(Game::nextSticker(Game::STICKERS))->toBeNull()->and(count(array_unique(Game::STICKERS)))->toBe(count(Game::WORLDS) * Game::STOPS);
    expect(array_map(Game::stars(...), [0, 1, 2, 4, 5, 99]))->toBe([3, 3, 2, 2, 1, 1]);
});

it('el servidor cuenta el rato que juega, y al llegar al máximo lo dice', function (): void {
    $this->travelTo(now('America/Lima')->setTime(10, 0));
    ($this->as)('killa@ejemplo.test');
    $beat = function (int $seconds) {
        $this->travel($seconds)->seconds();

        return $this->school->call('POST', '/learn/games/time', ['minutes' => 0, 'seconds' => 0]);
    };
    $beat(0)->assertOk()->assertExactJson(['data' => ['limit' => 20, 'minutes' => 0, 'over' => false]]);
    $beat(30);
    // Avisar muchas veces seguidas no suma de más
    array_map($beat, [0, 0, 0]);
    $beat(30)->assertJsonPath('data.minutes', 1);
    // La tableta estuvo guardada una hora: ese rato no cuenta
    $beat(3600)->assertJsonPath('data.minutes', 1);
    School::db()->table('kid_play_days')->where('user_id', $this->killa)->update(['seconds' => 1190]);
    $beat(30)->assertJsonPath('data.over', true);
    $this->school->call('GET', '/learn/games')->assertJsonPath('data.time', ['limit' => 20, 'minutes' => 20, 'over' => true]);
    // Mañana empieza de cero
    $this->travelTo(now('America/Lima')->addDay()->setTime(8, 0));
    ($this->as)('killa@ejemplo.test');
    $this->school->call('GET', '/learn/games')->assertJsonPath('data.time.minutes', 0);
});

it('la maestra deja un juego a su aula, ve a quién le falta y lo quita', function (): void {
    $path = "/classrooms/{$this->group}/games";
    $day = now('America/Lima')->addDays(3)->toDateString();
    $task = ['world' => 'num', 'stop' => 1, 'due_on' => $day];
    $this->school->call('POST', '/classrooms/0194f0f0-0000-7000-8000-000000000000/games', $task)->assertNotFound();
    $id = $this->school->call('POST', $path, $task)->assertOk()->assertJsonPath('data.age_group', 0)->assertJsonPath('data.tasks.0.children', 2)->json('data.tasks.0.id');
    $this->school->call('POST', $path, $task)->assertUnprocessable()->assertJsonValidationErrors('stop');
    $this->school->call('POST', $path, [...$task, 'stop' => 2, 'due_on' => now('America/Lima')->subDay()->toDateString()])->assertJsonValidationErrors('due_on');

    ($this->as)('killa@ejemplo.test');
    $this->school->call('GET', '/learn/games')->assertJsonPath('data.today.0.world', 'num');
    ($this->play)('num', 1, 0)->assertOk();
    $this->school->call('GET', $path)->assertForbidden();

    ($this->as)('admin@ejemplo.test');
    expect($this->school->call('GET', $path)->json('data.tasks.0.missing'))->toHaveCount(1);
    $this->school->call('DELETE', "$path/$id")->assertOk()->assertJsonPath('data.tasks', []);
    $this->school->call('DELETE', "$path/$id")->assertNotFound();
});

it('la familia pone el máximo y abre en casa el espacio de su hijo, y solo de los suyos', function (): void {
    $rosa = $this->school->person('PARENT', 'rosa@ejemplo.test');
    $this->school->call('POST', "/people/$rosa/children", ['student_id' => $this->killa, 'relationship' => 'MADRE'])->assertSuccessful();
    ($this->as)('rosa@ejemplo.test');
    // Mientras la institución no confirma el vínculo, nada
    $this->school->call('GET', "/family/{$this->killa}/games")->assertNotFound();
    $this->school->call('POST', '/session/child', ['student_id' => $this->killa])->assertNotFound();
    School::asSystem(fn ($db) => $db->table('guardian_links')->where('guardian_user_id', $rosa)->update(['verified_at' => now()]));

    $this->school->call('GET', "/family/{$this->killa}/games")->assertOk()->assertJsonPath('data.time.limit', 20)->assertJsonPath('data.choices', [10, 20, 30, 45]);
    $this->school->call('PUT', "/family/{$this->killa}/games/limit", ['minutes' => 500])->assertJsonValidationErrors('minutes');
    $this->school->call('PUT', "/family/{$this->killa}/games/limit", ['minutes' => 30])->assertOk()->assertJsonPath('data.time.limit', 30);
    $this->school->call('PUT', "/family/{$this->luz}/games/limit", ['minutes' => 45])->assertNotFound();
    $this->school->call('POST', '/session/child', ['student_id' => $this->luz])->assertNotFound();

    $this->school->call('POST', '/session/child', ['student_id' => $this->killa])->assertOk()->assertJsonPath('data.child', true)->assertJsonPath('data.entrance', 'HOME')->assertJsonPath('data.id', $this->killa);
    $this->school->call('GET', '/learn/games')->assertOk()->assertJsonPath('data.time.limit', 30);
    // Desde aquí no se vuelve a la familia ni se llega a nada más de la cuenta del niño
    $this->school->call('GET', '/family')->assertForbidden();
    $this->school->call('GET', '/learn/grades')->assertStatus(403);
    $this->school->call('PUT', '/me/password', ['current' => 'x', 'password' => 'otra-clave-larga'])->assertForbidden();

    // Si la institución retira el vínculo, el espacio se cierra
    School::asSystem(fn ($db) => $db->table('guardian_links')->where('guardian_user_id', $rosa)->delete());
    $this->school->call('GET', '/learn/games')->assertUnauthorized();
});
