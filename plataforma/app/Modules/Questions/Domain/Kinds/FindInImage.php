<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Encuentra en la imagen: el alumno sabe cuántas cosas hay, pero no cuáles. Vale lo que encuentra. */
final class FindInImage implements Kind
{
    use Spots;

    public function build(array $content, Ids $ids): Built
    {
        [$image, $names, $zones] = self::readSpots($content, $ids);

        return new Built(['image' => $image, 'total' => count($names)], ['names' => $names, 'zones' => $zones]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return self::spotsForm($prompt, $secret['names'], $secret['zones']);
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['image' => $prompt['image'], 'total' => $prompt['total']];
    }

    public function read(array $prompt, array $response): ?array
    {
        $points = $response['points'] ?? [];
        if ($points === []) {
            return null;
        }
        // Tantas marcas como cosas hay: llenar la imagen de marcas no sirve
        if (! is_array($points) || ! array_is_list($points) || count($points) > $prompt['total']) {
            throw InvalidResponse::foreign();
        }

        return ['points' => array_map(self::readPoint(...), $points)];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $points = $response['points'];
        $hits = 0;
        foreach ($secret['zones'] as $zone) {
            foreach ($points as $i => $point) {
                if (self::inside($point, $zone, $prompt['image']['ratio'])) {
                    // Una marca encuentra una sola cosa
                    unset($points[$i]);
                    $hits++;
                    break;
                }
            }
        }

        return $hits / $prompt['total'];
    }

    public function solution(array $secret): array
    {
        return ['zones' => $secret['zones'], 'names' => $secret['names']];
    }
}
