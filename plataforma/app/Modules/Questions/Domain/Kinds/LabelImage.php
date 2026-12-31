<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Rotular: los puntos ya están en la imagen y el alumno lleva a cada uno su nombre, desde una lista. */
final class LabelImage implements Kind
{
    use Common, Pictures;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            ...self::pictureRules('image'),
            'spots' => ['required', 'array', 'list', 'min:2', 'max:12'],
            'spots.*.name' => ['required', 'string', 'max:80'],
            'spots.*.x' => ['required', 'numeric', 'between:0,100'],
            'spots.*.y' => ['required', 'numeric', 'between:0,100'],
            'extras' => ['nullable', 'array', 'list', 'max:6'],
            'extras.*' => ['required', 'string', 'max:80'],
        ], [
            'spots.*' => 'Marca de 2 a 12 puntos en la imagen.',
            'spots.*.name.*' => 'Ponle nombre a este punto, de hasta 80 letras.',
            'spots.*.*.*' => 'Vuelve a marcar este punto.',
            'extras.*' => 'Agrega hasta 6 nombres de más.',
            'extras.*.*' => 'Escribe este nombre, de hasta 80 letras.',
        ]);
        $image = self::needPicture($clean['image'] ?? null, 'image');

        $points = $labels = $right = [];
        foreach (array_values($clean['spots']) as $spot) {
            $points[] = ['id' => $point = $ids->next(), 'x' => round((float) $spot['x'], 1), 'y' => round((float) $spot['y'], 1)];
            $labels[] = ['id' => $right[$point] = $ids->next(), 'text' => self::text($spot['name'])];
        }
        self::distinct(array_column($labels, 'text'), 'spots.%d.name', 'Este nombre está repetido.');
        $extras = array_map(fn (string $text): array => ['id' => $ids->next(), 'text' => self::text($text)], array_values($clean['extras'] ?? []));
        self::distinct([...array_column($labels, 'text'), ...array_column($extras, 'text')], 'extras', 'Un nombre está dos veces.');

        return new Built(['image' => $image, 'points' => $points, 'labels' => Ids::scrambled([...$labels, ...$extras])], ['labels' => $right, 'extras' => self::idsOf($extras)]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        $texts = array_column($prompt['labels'], 'text', 'id');

        return ['image' => $prompt['image'], 'spots' => array_map(fn (array $p): array => ['name' => $texts[$secret['labels'][$p['id']]], 'x' => $p['x'], 'y' => $p['y']], $prompt['points']),
            'extras' => array_map(fn (string $id): string => $texts[$id], $secret['extras'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['image' => $prompt['image'], 'points' => array_map(fn (array $p): array => ['id' => $p['id'], 'x' => $p['x'], 'y' => $p['y']], $prompt['points']),
            'labels' => array_map(fn (array $c): array => ['id' => $c['id'], 'text' => $c['text']], $random->shuffleArray($prompt['labels']))];
    }

    public function read(array $prompt, array $response): ?array
    {
        $labels = self::readMap($response['labels'] ?? null, self::idsOf($prompt['points']), self::idsOf($prompt['labels']));

        return $labels === null ? null : ['labels' => $labels];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return self::mapScore($secret['labels'], $response['labels'], $prompt['labels']);
    }

    public function solution(array $secret): array
    {
        return ['labels' => $secret['labels']];
    }
}
