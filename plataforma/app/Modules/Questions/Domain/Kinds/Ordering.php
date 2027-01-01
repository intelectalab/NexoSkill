<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Ordenar. El docente escribe en el orden correcto. Valen los que quedaron seguidos como debían. */
final class Ordering implements Kind
{
    use Clues, Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'items' => ['required', 'array', 'list', 'min:3', 'max:8'],
            'items.*' => self::pieceRules((array) ($content['items'] ?? []), ['required', 'string', 'max:300']),
        ], ['items' => 'Escribe de 3 a 8 elementos.', 'items.min' => 'Escribe de 3 a 8 elementos.', 'items.max' => 'Escribe de 3 a 8 elementos.', 'items.required' => 'Escribe de 3 a 8 elementos.', 'items.*' => 'Escribe este elemento, de hasta 300 letras.']);

        $items = array_map(fn (mixed $raw, int $i): array => ['id' => $ids->next(), ...self::piece($raw, "items.$i", 300, 'Escribe este elemento, de hasta 300 letras.')], array_values($clean['items']), array_keys(array_values($clean['items'])));
        self::distinct(array_map(self::chipLook(...), $items), 'items.%d', 'Este elemento está repetido.');

        return new Built(['items' => Ids::scrambled($items)], ['sequence' => self::idsOf($items)]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        $items = array_column($prompt['items'], null, 'id');

        return ['items' => array_map(fn (string $id): string|array => self::written($items[$id]), $secret['sequence'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        $items = array_map(self::chip(...), $random->shuffleArray($prompt['items']));
        // Nunca llega ya resuelta
        if (self::idsOf($items) === $secret['sequence']) {
            $items = [...array_slice($items, 1), $items[0]];
        }

        return ['items' => $items];
    }

    public function read(array $prompt, array $response): ?array
    {
        $sequence = $response['sequence'] ?? [];
        if ($sequence === []) {
            return null;
        }
        $known = self::idsOf($prompt['items']);
        if (! is_array($sequence) || count($sequence) !== count($known)
            || array_filter($known, fn (string $id): bool => ! in_array($id, $sequence, true)) !== []) {
            throw InvalidResponse::foreign();
        }

        return ['sequence' => array_values($sequence)];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $next = fn (array $ids): array => array_combine(array_slice($ids, 0, -1), array_slice($ids, 1));

        return count(array_intersect_assoc($next($secret['sequence']), $next($response['sequence']))) / (count($secret['sequence']) - 1);
    }

    public function solution(array $secret): array
    {
        return ['sequence' => $secret['sequence']];
    }
}
