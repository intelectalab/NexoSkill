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
    $this->school->call('GET', '/learn/games')->assertOk()->assertExactJson(['data' => ['age_group' => 0, 'room' => 'Sala Colibrí', 'results' => [], 'stickers' => [], 'today' => []]]);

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
});

it('ve los juegos que le dejó su maestra hasta el día señalado', function (): void {
    foreach ([['num', 1, 2], ['let', 2, 0], ['for', 1, -1]] as [$world, $stop, $days]) {
        School::db()->table('kid_game_tasks')->insert(['tenant_id' => $this->school->tenant, 'group_id' => $this->group, 'world' => $world, 'stop' => $stop,
            'due_on' => now('America/Lima')->addDays($days)->toDateString(), 'created_at' => now()->addSeconds($stop)]);
    }
    ($this->as)('killa@ejemplo.test');
    ($this->play)('num', 1, 0)->assertOk();
    $this->school->call('GET', '/learn/games')->assertJsonPath('data.today', [['world' => 'num', 'stop' => 1, 'done' => true], ['world' => 'let', 'stop' => 2, 'done' => false]]);
});

it('con el álbum lleno ya no hay figurita nueva', function (): void {
    expect(Game::nextSticker(Game::STICKERS))->toBeNull()->and(count(array_unique(Game::STICKERS)))->toBe(18);
    expect(array_map(Game::stars(...), [0, 1, 2, 4, 5, 99]))->toBe([3, 3, 2, 2, 1, 1]);
});
