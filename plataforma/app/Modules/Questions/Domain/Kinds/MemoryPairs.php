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
    use Faces, Played;

    private const array SAY = ['few' => 'Escribe de 3 a 8 parejas.', 'side' => 'Completa esta carta con un texto de hasta 80 letras o una imagen.'];

    public function build(array $content, Ids $ids): Built
    {
        $pairs = self::readFaces($content, 'pairs', ['a', 'b'], 8, 80, self::SAY);
        foreach (['a', 'b'] as $side) {
            self::distinct(self::looks($pairs, $side), "pairs.%d.$side", 'Esta carta está repetida.');
        }
        // Dos imágenes iguales que no son pareja confunden, aunque estén en lados distintos
        foreach (self::looks($pairs, 'b') as $i => $look) {
            if (! str_ends_with($look, "\0") && in_array($look, self::looks($pairs, 'a'), true)) {
                self::fail("pairs.$i.b", 'Esta carta está repetida.');
            }
        }

        return new Built(['total' => count($pairs), ...self::withPictures($pairs)], ['pairs' => $pairs]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['pairs' => $secret['pairs']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['total' => $prompt['total'], ...(isset($prompt['pictures']) ? ['pictures' => true] : [])];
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
            // Tapada, de una carta no sale nada: ni si lleva imagen
            if (! $found && ! in_array($place, $state['up'], true)) {
                return ['found' => false, 'text' => null];
            }
            $pair = $secret['pairs'][intdiv($card, 2)];
            $side = $card % 2 === 0 ? 'a' : 'b';
            $image = self::faceImage($pair, $side);

            return ['found' => $found, 'text' => $pair[$side], ...($image === null ? [] : ['image' => self::small($image)]), ...self::faceClip($pair, $side)];
        }, $state['order'], array_keys($state['order']))];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return count($response['found']) / $prompt['total'];
    }

    public function solution(array $secret): array
    {
        return ['pairs' => self::smallFaces($secret['pairs'])];
    }
}
