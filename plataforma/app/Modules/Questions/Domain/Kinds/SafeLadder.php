<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/**
 * Escalera segura: por cada 4 metros de altura, la base se separa 1 metro de la pared.
 * Dentro del margen vale todo; hasta el doble, la mitad.
 */
final class SafeLadder implements Kind
{
    use Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'height' => ['required', 'numeric', 'between:2,12'],
            'margin' => ['required', 'numeric', 'between:0.05,0.5'],
        ], [
            'height.*' => 'Escribe a qué altura se apoya, entre 2 y 12 metros.',
            'margin.*' => 'Escribe el margen, entre 0.05 y 0.5 metros.',
        ]);
        $height = round((float) $clean['height'], 2);

        return new Built(['height' => $height, 'max' => ceil($height * 0.6)], ['distance' => round($height / 4, 3), 'margin' => round((float) $clean['margin'], 2)]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['height' => $prompt['height'], 'margin' => $secret['margin']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['height' => $prompt['height'], 'max' => $prompt['max']];
    }

    public function read(array $prompt, array $response): ?array
    {
        $distance = $response['distance'] ?? null;
        if ($distance === null) {
            return null;
        }

        return (is_int($distance) || is_float($distance)) && $distance >= 0 && $distance <= $prompt['max'] ? ['distance' => (float) $distance] : throw InvalidResponse::foreign();
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $off = abs($response['distance'] - $secret['distance']) - 1e-9;

        return match (true) {
            $off <= $secret['margin'] => 1,
            $off <= 2 * $secret['margin'] => 0.5,
            default => 0,
        };
    }

    public function solution(array $secret): array
    {
        return ['distance' => $secret['distance']];
    }
}
