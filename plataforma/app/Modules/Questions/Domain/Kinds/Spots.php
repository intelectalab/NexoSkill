<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;

/** Puntos con nombre sobre una imagen. «x», «y» y el radio van de 0 a 100: no dependen del tamaño de la pantalla. */
trait Spots
{
    use Common, Pictures;

    /**
     * @param  array<string, mixed>  $content
     * @return array{array{id: string, ratio: float}, list<array{id: string, text: string}>, array<string, array{x: float, y: float, r: float}>} imagen, nombres y círculos
     */
    private static function readSpots(array $content, Ids $ids): array
    {
        $clean = self::check($content, [
            ...self::pictureRules('image'),
            'spots' => ['required', 'array', 'list', 'min:1', 'max:12'],
            'spots.*.name' => ['required', 'string', 'max:80'],
            'spots.*.x' => ['required', 'numeric', 'between:0,100'],
            'spots.*.y' => ['required', 'numeric', 'between:0,100'],
            'spots.*.r' => ['required', 'numeric', 'between:2,40'],
        ], [
            'spots.*' => 'Marca de 1 a 12 puntos en la imagen.',
            'spots.*.name.*' => 'Ponle nombre a este punto, de hasta 80 letras.',
            'spots.*.*.*' => 'Vuelve a marcar este punto.',
        ]);
        $image = self::needPicture($clean['image'] ?? null, 'image');

        $names = $zones = [];
        foreach ($clean['spots'] as $spot) {
            $id = $ids->next();
            $names[] = ['id' => $id, 'text' => self::text($spot['name'])];
            $zones[$id] = ['x' => round((float) $spot['x'], 1), 'y' => round((float) $spot['y'], 1), 'r' => round((float) $spot['r'], 1)];
        }
        self::distinct(array_column($names, 'text'), 'spots.%d.name', 'Este nombre está repetido.');

        return [$image, $names, $zones];
    }

    /**
     * @param  array<string, mixed>  $prompt
     * @param  list<array{id: string, text: string}>  $names
     * @param  array<string, array{x: float, y: float, r: float}>  $zones
     * @return array<string, mixed>
     */
    private static function spotsForm(array $prompt, array $names, array $zones): array
    {
        return ['image' => $prompt['image'], 'spots' => array_map(fn (array $n): array => ['name' => $n['text'], ...$zones[$n['id']]], $names)];
    }

    /** @return array{float, float} */
    private static function readPoint(mixed $point): array
    {
        if (! is_array($point) || array_keys($point) !== [0, 1]) {
            throw InvalidResponse::foreign();
        }

        return [self::coordinate($point[0]), self::coordinate($point[1])];
    }

    private static function coordinate(mixed $value): float
    {
        return (is_int($value) || is_float($value)) && $value >= 0 && $value <= 100 ? round((float) $value, 2) : throw InvalidResponse::foreign();
    }

    /**
     * La «y» viene en partes del alto: se pasa a partes del ancho para que el círculo sea redondo.
     *
     * @param  array{float, float}  $point
     * @param  array<string, float>  $zone  «x», «y» y «r»
     */
    private static function inside(array $point, array $zone, float $ratio): bool
    {
        return hypot($point[0] - $zone['x'], ($point[1] - $zone['y']) / $ratio) <= $zone['r'] + 0.01;
    }
}
