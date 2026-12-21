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
    use Played;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'cards' => ['required', 'array', 'list', 'min:3', 'max:20'],
            'cards.*.front' => ['required', 'string', 'max:300'],
            'cards.*.back' => ['required', 'string', 'max:300'],
        ], [
            'cards.*' => 'Escribe de 3 a 20 tarjetas.',
            'cards.*.front.*' => 'Escribe este lado, de hasta 300 letras.',
            'cards.*.back.*' => 'Escribe este lado, de hasta 300 letras.',
        ]);
        $cards = array_map(fn (array $c): array => ['front' => self::text($c['front']), 'back' => self::text($c['back'])], $clean['cards']);
        self::distinct(array_column($cards, 'front'), 'cards.%d.front', 'Esta tarjeta está repetida.');

        return new Built(['total' => count($cards)], ['cards' => $cards]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return $this->solution($secret);
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['total' => $prompt['total']];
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

        return ['known' => $state['known'], 'front' => $card['front'] ?? null, 'back' => $state['flipped'] ? ($card['back'] ?? null) : null];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return $response['known'] / $prompt['total'];
    }

    public function solution(array $secret): array
    {
        return ['cards' => array_map(fn (array $c): array => ['front' => $c['front'], 'back' => $c['back']], $secret['cards'])];
    }
}
