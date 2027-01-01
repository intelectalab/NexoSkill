<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\Pieces;
use App\Modules\Questions\Domain\Said;
use Random\Randomizer;

/** Rotular: los puntos ya están en la imagen y el alumno lleva a cada uno su nombre, desde una lista. */
final class LabelImage implements Kind, Pieces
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
            'spots.*.feedback' => ['nullable', 'string', Said::upTo()],
            'sound' => ['nullable', 'boolean'],
            'extras' => ['nullable', 'array', 'list', 'max:6'],
            'extras.*' => ['required', 'string', 'max:80'],
        ], [
            'spots.*' => 'Marca de 2 a 12 puntos en la imagen.',
            'spots.*.name.*' => 'Ponle nombre a este punto, de hasta 80 letras.',
            'spots.*.feedback.*' => 'La retroalimentación admite hasta 500 letras.',
            'spots.*.*.*' => 'Vuelve a marcar este punto.',
            'extras.*' => 'Agrega hasta 6 nombres de más.',
            'extras.*.*' => 'Escribe este nombre, de hasta 80 letras.',
        ]);
        $image = self::needPicture($clean['image'] ?? null, 'image');

        $points = $labels = $right = $feedback = [];
        foreach (array_values($clean['spots']) as $spot) {
            $points[] = ['id' => $point = $ids->next(), 'x' => round((float) $spot['x'], 1), 'y' => round((float) $spot['y'], 1)];
            $labels[] = ['id' => $right[$point] = $ids->next(), 'text' => self::text($spot['name'])];
            if (self::text($spot['feedback'] ?? null) !== '') {
                $feedback[$right[$point]] = self::text($spot['feedback']);
            }
        }
        self::distinct(array_column($labels, 'text'), 'spots.%d.name', 'Este nombre está repetido.');
        $extras = array_map(fn (string $text): array => ['id' => $ids->next(), 'text' => self::text($text)], array_values($clean['extras'] ?? []));
        self::distinct([...array_column($labels, 'text'), ...array_column($extras, 'text')], 'extras', 'Un nombre está dos veces.');

        return new Built(['image' => $image, 'points' => $points, 'labels' => Ids::scrambled([...$labels, ...$extras]), ...self::sound($clean)], ['labels' => $right, 'extras' => self::idsOf($extras)], $feedback);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        $texts = array_column($prompt['labels'], 'text', 'id');

        return ['image' => $prompt['image'], 'spots' => array_map(fn (array $p): array => ['name' => $texts[$secret['labels'][$p['id']]], 'x' => $p['x'], 'y' => $p['y'],
            ...(isset($feedback[$secret['labels'][$p['id']]]) ? ['feedback' => $feedback[$secret['labels'][$p['id']]]] : [])], $prompt['points']),
            'extras' => array_map(fn (string $id): string => $texts[$id], $secret['extras']), ...(($prompt['silent'] ?? false) ? ['sound' => false] : [])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['image' => $prompt['image'], 'points' => array_map(fn (array $p): array => ['id' => $p['id'], 'x' => $p['x'], 'y' => $p['y']], $prompt['points']),
            'labels' => array_map(fn (array $c): array => ['id' => $c['id'], 'text' => $c['text']], $random->shuffleArray($prompt['labels'])), ...(($prompt['silent'] ?? false) ? ['silent' => true] : [])];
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

    public function places(array $prompt): int
    {
        return count($prompt['points']);
    }

    public function missed(array $prompt, array $secret, array $response): array
    {
        return array_values(array_diff_assoc($response['labels'], $secret['labels']));
    }

    public function fits(array $prompt, array $secret, string $piece, string $target): ?bool
    {
        return isset($secret['labels'][$target]) && in_array($piece, self::idsOf($prompt['labels']), true) ? $secret['labels'][$target] === $piece : null;
    }

    public function nameOf(array $prompt, string $piece): string
    {
        return (string) (array_column($prompt['labels'], 'text', 'id')[$piece] ?? '');
    }

    public function solution(array $secret): array
    {
        return ['labels' => $secret['labels']];
    }
}
