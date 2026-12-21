<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Tocar el dibujo: el alumno recibe los nombres y toca dónde está cada parte. Vale lo que acierta. */
final class TouchImage implements Kind
{
    use Spots;

    public function build(array $content, Ids $ids): Built
    {
        [$image, $names, $zones] = self::readSpots($content, $ids);

        return new Built(['image' => $image, 'parts' => $names], ['zones' => $zones]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return self::spotsForm($prompt, $prompt['parts'], $secret['zones']);
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['image' => $prompt['image'], 'parts' => array_map(fn (array $p): array => ['id' => $p['id'], 'text' => $p['text']], $random->shuffleArray($prompt['parts']))];
    }

    public function read(array $prompt, array $response): ?array
    {
        $points = $response['points'] ?? [];
        if ($points === []) {
            return null;
        }
        if (! is_array($points) || array_diff(array_keys($points), self::idsOf($prompt['parts'])) !== []) {
            throw InvalidResponse::foreign();
        }

        return ['points' => array_map(self::readPoint(...), $points)];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $hits = array_filter($secret['zones'], fn (array $zone, string $id): bool => isset($response['points'][$id])
            && self::inside($response['points'][$id], $zone, $prompt['image']['ratio']), ARRAY_FILTER_USE_BOTH);

        return count($hits) / count($secret['zones']);
    }

    public function solution(array $secret): array
    {
        return ['zones' => $secret['zones']];
    }
}
