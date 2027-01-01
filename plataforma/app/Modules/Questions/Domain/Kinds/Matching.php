<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Clued;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Relacionar. Puede haber respuestas que sobran. Vale por pareja acertada. */
final class Matching implements Clued, Kind
{
    use Clues, Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'pairs' => ['required', 'array', 'list', 'min:2', 'max:8'],
            'pairs.*.left' => ['required_without:content.pairs.*.media.left', 'nullable', 'string', 'max:300'],
            'pairs.*.right' => ['required_without:content.pairs.*.media.right', 'nullable', 'string', 'max:300'],
            'pairs.*.media' => ['nullable', 'array'],
            'extras' => ['array', 'list', 'max:4'],
            'extras.*' => self::pieceRules((array) ($content['extras'] ?? []), ['required', 'string', 'max:300']),
        ], [
            'pairs.*' => 'Escribe de 2 a 8 parejas.',
            'pairs.*.left.*' => 'Completa esta pareja.',
            'pairs.*.right.*' => 'Completa esta pareja.',
            'extras.*' => 'Escribe esta respuesta que sobra o quítala. Puedes poner hasta 4.',
        ]);

        $left = $right = $pairs = [];
        foreach ($clean['pairs'] as $i => $row) {
            [$l, $r] = [$ids->next(), $ids->next()];
            $side = fn (string $side): array => self::piece(['text' => $row[$side] ?? null, 'media' => $row['media'][$side] ?? null], "pairs.$i.$side", 300, 'Completa esta pareja.');
            $left[] = ['id' => $l, ...$side('left')];
            $right[] = ['id' => $r, ...$side('right')];
            $pairs[$l] = $r;
        }
        self::distinct(array_map(self::chipLook(...), $left), 'pairs.%d.left', 'Este elemento está repetido.');
        if (count(array_unique(array_map(self::chipLook(...), $right))) === 1) {
            self::fail('pairs', 'Todas las respuestas son iguales: no hay nada que relacionar.');
        }

        foreach ($clean['extras'] ?? [] as $i => $raw) {
            $extra = self::piece($raw, "extras.$i", 300, 'Escribe esta respuesta que sobra o quítala.');
            if (in_array(self::chipLook($extra), array_map(self::chipLook(...), $right), true)) {
                self::fail("extras.$i", 'Esta respuesta ya es de una pareja: no puede sobrar.');
            }
            $right[] = ['id' => $ids->next(), ...$extra];
        }

        return new Built(['left' => $left, 'right' => Ids::scrambled($right)], ['pairs' => $pairs]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        $right = array_column($prompt['right'], null, 'id');

        return [
            'pairs' => array_map(function (array $l) use ($right, $secret): array {
                $r = $right[$secret['pairs'][$l['id']]];
                $media = array_filter(['left' => $l['media'] ?? [], 'right' => $r['media'] ?? []]);

                return ['left' => $l['text'], 'right' => $r['text'], ...($media === [] ? [] : ['media' => $media])];
            }, $prompt['left']),
            'extras' => array_values(array_map(self::written(...), array_diff_key($right, array_flip($secret['pairs'])))),
        ];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['left' => array_map(self::chip(...), $prompt['left']), 'right' => array_map(self::chip(...), $random->shuffleArray($prompt['right']))];
    }

    public function answers(array $prompt, array $secret): array
    {
        $texts = array_column([...$prompt['left'], ...$prompt['right']], 'text', 'id');

        return array_map(fn (string $id): string => $texts[$id], [...$secret['pairs'], ...array_flip($secret['pairs'])]);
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
