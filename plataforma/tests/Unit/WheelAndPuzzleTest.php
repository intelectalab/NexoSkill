<?php

declare(strict_types=1);

use App\Modules\Questions\Domain\Game;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Validation\ValidationException;

/** Una partida que se juega a mano: [jugar, mirar, tablero]. */
function handGame(string $kind, ?array $content = null, int $seed = 7): object
{
    return new class($kind, $content ?? sampleContent($kind), $seed)
    {
        public Game $game;

        public object $built;

        /** @var array<string, mixed> */
        public array $state;

        public function __construct(string $kind, array $content, private int $seed)
        {
            $game = KindCatalog::get($kind);
            assert($game instanceof Game);
            $this->game = $game;
            $this->built = $game->build($content, new Ids(3));
            $this->state = $game->start($this->built->secret, $seed);
        }

        /** @return array<string, mixed> lo que se ve después */
        public function play(array $move, int $now = 0): array
        {
            $this->state = $this->game->move($this->built->prompt, $this->built->secret, $this->state, $move, $this->seed, $now);

            return $this->see($now);
        }

        /** @return array<string, mixed> */
        public function see(int $now = 0): array
        {
            return $this->game->view($this->built->prompt, $this->built->secret, $this->state, $this->seed, $now);
        }

        public function grade(): ?float
        {
            return $this->game->grade($this->built->prompt, $this->built->secret, $this->state);
        }
    };
}

function wheelOf(array $words, ?int $seconds = null): array
{
    return ['words' => array_map(fn (array $w): array => ['word' => $w[0], 'has' => $w[1] ?? '', 'clue' => $w[2] ?? 'Una pista'], $words), 'seconds' => $seconds];
}

it('ruleta: solo salen las letras con palabra, en orden y con la eñe después de la ene', function (): void {
    $wheel = handGame('word_wheel');
    expect(array_column($wheel->see()['letters'], 'letter'))->toBe(['C', 'N', 'Ñ', 'O'])
        // Antes de empezar no se ve ninguna pista
        ->and($wheel->see())->toMatchArray(['waits' => true, 'clue' => null, 'left' => null])
        ->and(json_encode($wheel->see()))->not->toContain('RESERVADO');
    $view = $wheel->play(['start' => true], 1000);
    expect($view['clue'])->toBe(['letter' => 'C', 'has' => false, 'text' => 'RESERVADO: unidad de la vida'])->and($view['left'])->toBe(60000)
        ->and($view['letters'][0]['state'])->toBe('now')
        // Ni la palabra ni las demás pistas
        ->and(json_encode($view, JSON_UNESCAPED_UNICODE))->not->toContain('célula')->not->toContain('nervio')->not->toContain('señales');
});

it('ruleta: pasapalabra la deja para el final y vuelve a ella', function (): void {
    $wheel = handGame('word_wheel', wheelOf([['agua'], ['boca'], ['casa']]));
    expect($wheel->play(['pass' => true])['clue']['letter'])->toBe('B');
    $wheel->play(['say' => 'boca']);
    $wheel->play(['say' => 'casa']);
    $view = $wheel->see();
    expect($view)->toMatchArray(['hits' => 2, 'misses' => 0, 'pending' => 1])->and($view['clue']['letter'])->toBe('A')
        // Con una sola pendiente, pasar la deja donde está
        ->and($wheel->play(['pass' => true])['clue']['letter'])->toBe('A');
    $end = $wheel->play(['say' => 'agua']);
    expect($end)->toMatchArray(['hits' => 3, 'pending' => 0, 'clue' => null])->and($wheel->game->over($wheel->state))->toBeTrue()->and($wheel->grade())->toBe(1.0);
});

it('ruleta: ni las tildes ni las mayúsculas son error, pero la eñe es otra letra', function (string $word, string $said, bool $right): void {
    $wheel = handGame('word_wheel', wheelOf([[$word], ['xilófono'], ['zorro']]));
    expect($wheel->play(['say' => $said])['last'])->toMatchArray(['word' => $word, 'right' => $right]);
})->with([
    'sin tilde y en minúsculas' => ['Árbol', 'arbol', true], 'con espacios y mayúsculas' => ['árbol', '  ÁRBOL ', true], 'con diéresis' => ['cigüeña', 'cigueña', true],
    'sin la eñe' => ['cigüeña', 'cigueena', false], 'otra palabra' => ['caña', 'cana', false],
]);

it('ruleta: el tiempo es del servidor, y al acabarse termina con lo que lleva', function (): void {
    $wheel = handGame('word_wheel', wheelOf([['agua'], ['boca'], ['casa']], 60));
    expect(fn () => $wheel->play(['say' => 'agua']))->toThrow(InvalidResponse::class);
    $wheel->play(['start' => true], 5000);
    $wheel->play(['say' => 'agua'], 20000);
    expect($wheel->see(45000)['left'])->toBe(20000);
    // Lo que se responde tarde no cuenta
    $end = $wheel->play(['say' => 'boca'], 70000);
    expect($end)->toMatchArray(['hits' => 1, 'pending' => 2, 'left' => null])->and($wheel->game->over($wheel->state))->toBeTrue()->and(round((float) $wheel->grade(), 4))->toBe(0.3333);
    // En el último instante, sí, y ahí termina
    $late = handGame('word_wheel', wheelOf([['agua'], ['boca'], ['casa']], 60));
    $late->play(['start' => true], 0);
    expect($late->play(['say' => 'agua'], 60900)['hits'])->toBe(1)->and($late->game->over($late->state))->toBeTrue();
});

it('ruleta: rechaza lo que no se puede jugar, y dice dónde', function (array $words, string $field): void {
    try {
        KindCatalog::get('word_wheel')->build(wheelOf($words), new Ids(1));
        $this->fail('Lo aceptó');
    } catch (ValidationException $e) {
        expect(array_keys($e->errors()))->toBe(["content.$field"]);
    }
})->with([
    'dos para la misma letra' => [[['agua'], ['árbol'], ['boca']], 'words.1.word'],
    'no contiene la letra' => [[['agua'], ['boca', 'Ñ'], ['casa']], 'words.1.has'],
    'dos palabras' => [[['agua', '', 'x'], ['agua dulce'], ['casa']], 'words.1.word'],
    'la pista la dice' => [[['agua', '', 'El AGUA dulce'], ['boca'], ['casa']], 'words.0.clue'],
    'sin pista' => [[['agua', '', ' '], ['boca'], ['casa']], 'words.0.clue'],
    'muy pocas' => [[['agua'], ['boca']], 'words'],
]);

it('rompecabezas: una pieza en otra casilla no se queda, y se arma pieza por pieza', function (int $size): void {
    $puzzle = handGame('puzzle', [...sampleContent('puzzle'), 'size' => $size]);
    $view = $puzzle->see();
    expect($view['pieces'])->toHaveCount($size ** 2)->and($view)->toMatchArray(['placed' => 0, 'waits' => false]);
    $home = fn (int $i): int => $view['pieces'][$i]['row'] * $size + $view['pieces'][$i]['col'];
    $wrong = ($home(0) + 1) % $size ** 2;
    expect($puzzle->play(['piece' => 0, 'slot' => $wrong]))->toMatchArray(['placed' => 0, 'misses' => 1, 'last' => ['piece' => 0, 'slot' => $wrong, 'right' => false]]);
    foreach (range(0, $size ** 2 - 1) as $i) {
        $after = $puzzle->play(['piece' => $i, 'slot' => $home($i)]);
        expect($after['placed'])->toBe($i + 1);
    }
    expect($puzzle->game->over($puzzle->state))->toBeTrue()->and($puzzle->grade())->toBe(1.0);
})->with([3, 4, 5]);

it('rompecabezas: no acepta piezas ni casillas que no existen, ni la misma dos veces', function (): void {
    $puzzle = handGame('puzzle');
    foreach ([['piece' => 9, 'slot' => 0], ['piece' => 0, 'slot' => 9], ['piece' => 0], ['piece' => '0', 'slot' => 0], []] as $move) {
        expect(fn () => $puzzle->play($move))->toThrow(InvalidResponse::class);
    }
    $piece = $puzzle->see()['pieces'][0];
    $puzzle->play(['piece' => 0, 'slot' => $piece['row'] * 3 + $piece['col']]);
    expect(fn () => $puzzle->play(['piece' => 0, 'slot' => 0]))->toThrow(InvalidResponse::class);
    // Rendirse deja el puntaje de lo armado
    $puzzle->play(['stop' => true]);
    expect(round((float) $puzzle->grade(), 4))->toBe(0.1111);
});

it('rompecabezas: con tiempo, espera a que empiece y termina al acabarse', function (): void {
    $puzzle = handGame('puzzle', [...sampleContent('puzzle'), 'seconds' => 60]);
    expect($puzzle->see())->toMatchArray(['waits' => true, 'pieces' => []]);
    expect($puzzle->play(['start' => true], 0)['left'])->toBe(60000);
    $puzzle->play(['piece' => 0, 'slot' => 0], 62000);
    expect($puzzle->game->over($puzzle->state))->toBeTrue()->and($puzzle->grade())->toBe(0.0);
});
