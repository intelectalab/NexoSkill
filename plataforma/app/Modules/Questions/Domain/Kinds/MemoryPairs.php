<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Game;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use Random\Engine\Mt19937;
use Random\Randomizer;

/** Memoria: cartas boca abajo que se juntan de dos en dos. Completa al terminar; si se rinde, vale lo que encontró. */
final class MemoryPairs implements Game
{
    use Played;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'pairs' => ['required', 'array', 'list', 'min:3', 'max:8'],
            'pairs.*.a' => ['required', 'string', 'max:80'],
            'pairs.*.b' => ['required', 'string', 'max:80'],
        ], [
            'pairs.*' => 'Escribe de 3 a 8 parejas.',
            'pairs.*.a.*' => 'Completa esta carta, de hasta 80 letras.',
            'pairs.*.b.*' => 'Completa esta carta, de hasta 80 letras.',
        ]);
        $pairs = array_map(fn (array $p): array => ['a' => self::text($p['a']), 'b' => self::text($p['b'])], $clean['pairs']);
        foreach (['a', 'b'] as $side) {
            self::distinct(array_column($pairs, $side), "pairs.%d.$side", 'Esta carta está repetida.');
        }

        return new Built(['total' => count($pairs)], ['pairs' => $pairs]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['pairs' => array_map(fn (array $p): array => ['a' => $p['a'], 'b' => $p['b']], $secret['pairs'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['total' => $prompt['total']];
    }

    /** Cada carta es un número: la 2n y la 2n+1 son pareja. «order» dice cuál quedó en cada lugar. */
    public function start(array $secret, int $seed): array
    {
        return ['order' => (new Randomizer(new Mt19937($seed)))->shuffleArray(range(0, 2 * count($secret['pairs']) - 1)), 'up' => [], 'found' => [], 'tries' => 0, 'over' => false];
    }

    public function move(array $prompt, array $secret, array $state, array $move, int $seed, int $now): array
    {
        if (($move['stop'] ?? false) === true) {
            return [...$state, 'over' => true];
        }
        $place = $move['card'] ?? null;
        // Dos cartas que no eran pareja se tapan al tocar la siguiente
        $up = count($state['up']) === 2 ? [] : $state['up'];
        if (! is_int($place) || ! isset($state['order'][$place]) || in_array($place, $up, true) || in_array(intdiv($state['order'][$place], 2), $state['found'], true)) {
            throw InvalidResponse::foreign();
        }

        $up[] = $place;
        if (count($up) === 2) {
            $state['tries']++;
            [$a, $b] = array_map(fn (int $p): int => intdiv($state['order'][$p], 2), $up);
            if ($a === $b) {
                $state['found'][] = $a;
                $up = [];
            }
        }

        return [...$state, 'up' => $up, 'over' => count($state['found']) === $prompt['total']];
    }

    public function view(array $prompt, array $secret, array $state, int $seed, int $now): array
    {
        return ['tries' => $state['tries'], 'found' => count($state['found']), 'cards' => array_map(function (int $card, int|string $place) use ($secret, $state): array {
            $found = in_array(intdiv($card, 2), $state['found'], true);

            return ['found' => $found, 'text' => $found || in_array($place, $state['up'], true) ? $secret['pairs'][intdiv($card, 2)][$card % 2 === 0 ? 'a' : 'b'] : null];
        }, $state['order'], array_keys($state['order']))];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return count($response['found']) / $prompt['total'];
    }

    public function solution(array $secret): array
    {
        return ['pairs' => $secret['pairs']];
    }
}
