<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Relacionar. Puede haber respuestas que sobran. Vale por pareja acertada. */
final class Matching implements Kind
{
    use Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'pairs' => ['required', 'array', 'list', 'min:2', 'max:8'],
            'pairs.*.left' => ['required', 'string', 'max:300'],
            'pairs.*.right' => ['required', 'string', 'max:300'],
            'extras' => ['array', 'list', 'max:4'],
            'extras.*' => ['required', 'string', 'max:300'],
        ], [
            'pairs.*' => 'Escribe de 2 a 8 parejas.',
            'pairs.*.left.*' => 'Completa esta pareja.',
            'pairs.*.right.*' => 'Completa esta pareja.',
            'extras.*' => 'Escribe esta respuesta que sobra o quítala. Puedes poner hasta 4.',
        ]);

        $left = $right = $pairs = [];
        foreach ($clean['pairs'] as $row) {
            [$l, $r] = [$ids->next(), $ids->next()];
            $left[] = ['id' => $l, 'text' => self::text($row['left'])];
            $right[] = ['id' => $r, 'text' => self::text($row['right'])];
            $pairs[$l] = $r;
        }
        self::distinct(array_column($left, 'text'), 'pairs.%d.left', 'Este elemento está repetido.');
        if (count(array_unique(array_column($right, 'text'))) === 1) {
            self::fail('pairs', 'Todas las respuestas son iguales: no hay nada que relacionar.');
        }

        foreach ($clean['extras'] ?? [] as $i => $text) {
            if (in_array(self::text($text), array_column($right, 'text'), true)) {
                self::fail("extras.$i", 'Esta respuesta ya es de una pareja: no puede sobrar.');
            }
            $right[] = ['id' => $ids->next(), 'text' => self::text($text)];
        }

        return new Built(['left' => $left, 'right' => Ids::scrambled($right)], ['pairs' => $pairs]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        $texts = array_column($prompt['right'], 'text', 'id');

        return [
            'pairs' => array_map(fn (array $l): array => ['left' => $l['text'], 'right' => $texts[$secret['pairs'][$l['id']]]], $prompt['left']),
            'extras' => array_values(array_diff_key($texts, array_flip($secret['pairs']))),
        ];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        $chip = fn (array $c): array => ['id' => $c['id'], 'text' => $c['text']];

        return ['left' => array_map($chip, $prompt['left']), 'right' => array_map($chip, $random->shuffleArray($prompt['right']))];
    }

    public function read(array $prompt, array $response): ?array
    {
        $pairs = self::readMap($response['pairs'] ?? null, self::idsOf($prompt['left']), self::idsOf($prompt['right']));

        return $pairs === null ? null : ['pairs' => $pairs];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return self::mapScore($secret['pairs'], $response['pairs'], $prompt['right']);
    }

    public function solution(array $secret): array
    {
        return ['pairs' => $secret['pairs']];
    }
}
