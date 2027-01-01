<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Game;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use Random\Engine\Mt19937;
use Random\Randomizer;

/**
 * Tarjetas que vuelven: el alumno recuerda, voltea la tarjeta y dice si la sabía. La que no sabía vuelve al final.
 * Terminarlas todas da el puntaje completo, aunque alguna haya vuelto: así no conviene mentir.
 */
final class RecallCards implements Game
{
    use Faces, Played;

    private const array SAY = ['few' => 'Escribe de 3 a 20 tarjetas.', 'side' => 'Completa este lado con un texto de hasta 300 letras o una imagen.'];

    public function build(array $content, Ids $ids): Built
    {
        $cards = self::readFaces($content, 'cards', ['front', 'back'], 20, 300, self::SAY);
        self::distinct(self::looks($cards, 'front'), 'cards.%d.front', 'Esta tarjeta está repetida.');

        return new Built(['total' => count($cards), ...self::withPictures($cards)], ['cards' => $cards]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['cards' => $secret['cards']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['total' => $prompt['total'], ...(isset($prompt['pictures']) ? ['pictures' => true] : [])];
    }

    public function start(array $secret, int $seed): array
    {
        return ['queue' => (new Randomizer(new Mt19937($seed)))->shuffleArray(array_keys($secret['cards'])), 'flipped' => false, 'known' => 0, 'over' => false];
    }

    public function move(array $prompt, array $secret, array $state, array $move, int $seed, int $now): array
    {
        if (($move['stop'] ?? false) === true) {
            return [...$state, 'over' => true];
        }
        if (! $state['flipped']) {
            return ($move['flip'] ?? false) === true ? [...$state, 'flipped' => true] : throw InvalidResponse::foreign();
        }
        $known = $move['known'] ?? null;
        if (! is_bool($known)) {
            throw InvalidResponse::foreign();
        }

        $queue = array_slice($state['queue'], 1);
        if (! $known) {
            $queue[] = $state['queue'][0];
        }

        return ['queue' => $queue, 'flipped' => false, 'known' => $state['known'] + ($known ? 1 : 0), 'over' => $queue === []];
    }

    public function view(array $prompt, array $secret, array $state, int $seed, int $now): array
    {
        $card = $state['over'] ? null : $secret['cards'][$state['queue'][0]];
        $shown = ['known' => $state['known'], 'front' => $card['front'] ?? null, 'back' => $state['flipped'] ? ($card['back'] ?? null) : null];
        $pictures = array_intersect_key($card['pictures'] ?? [], $state['flipped'] ? ['front' => 1, 'back' => 1] : ['front' => 1]);

        $clips = array_filter(array_map(fn (string $side): array => self::faceClip($card ?? [], $side)['media'] ?? [], $state['flipped'] ? ['front' => 'front', 'back' => 'back'] : ['front' => 'front']));
        $shown = $clips === [] ? $shown : [...$shown, 'media' => $clips];

        return $pictures === [] ? $shown : [...$shown, 'pictures' => array_map(fn (array $p): array => ['image' => self::small($p['image'])], $pictures)];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return $response['known'] / $prompt['total'];
    }

    public function solution(array $secret): array
    {
        return ['cards' => self::smallFaces($secret['cards'])];
    }
}
