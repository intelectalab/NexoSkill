<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Clasificar: cada elemento va en su grupo. Vale por elemento acertado. */
final class Classify implements Kind
{
    use Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'groups' => ['required', 'array', 'list', 'min:2', 'max:5'],
            'groups.*.name' => ['required', 'string', 'max:60'],
            'groups.*.items' => ['required', 'array', 'list', 'min:1', 'max:8'],
            'groups.*.items.*' => ['required', 'string', 'max:120'],
        ], [
            'groups.*' => 'Escribe de 2 a 5 grupos.',
            'groups.*.name.*' => 'Ponle nombre a este grupo.',
            'groups.*.items.*' => 'Escribe de 1 a 8 elementos en este grupo.',
            'groups.*.items.*.*' => 'Escribe este elemento o quítalo.',
        ]);

        $groups = $items = $place = [];
        foreach ($clean['groups'] as $i => $row) {
            $group = $ids->next();
            $groups[] = ['id' => $group, 'text' => self::text($row['name'])];
            foreach ($row['items'] as $j => $text) {
                if (in_array(self::text($text), array_column($items, 'text'), true)) {
                    self::fail("groups.$i.items.$j", 'Este elemento está repetido: solo puede ir en un grupo.');
                }
                $items[] = ['id' => $ids->next(), 'text' => self::text($text)];
                $place[$items[count($items) - 1]['id']] = $group;
            }
        }
        self::distinct(array_column($groups, 'text'), 'groups.%d.name', 'Este grupo está repetido.');
        if (count($items) < 3) {
            self::fail('groups', 'Escribe al menos 3 elementos en total.');
        }

        // «order» guarda cómo lo escribió el docente, para devolvérselo igual
        return new Built(['groups' => $groups, 'items' => Ids::scrambled($items)], ['groups' => $place, 'order' => array_keys($place)]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        $texts = array_column($prompt['items'], 'text', 'id');

        return ['groups' => array_map(fn (array $g): array => ['name' => $g['text'],
            'items' => array_values(array_map(fn (string $id): string => $texts[$id], array_filter($secret['order'], fn (string $id): bool => $secret['groups'][$id] === $g['id']))),
        ], $prompt['groups'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        $chip = fn (array $c): array => ['id' => $c['id'], 'text' => $c['text']];

        return ['groups' => array_map($chip, $prompt['groups']), 'items' => array_map($chip, $random->shuffleArray($prompt['items']))];
    }

    public function read(array $prompt, array $response): ?array
    {
        $map = $response['groups'] ?? [];
        if ($map === []) {
            return null;
        }
        [$items, $groups] = [self::idsOf($prompt['items']), self::idsOf($prompt['groups'])];
        if (! is_array($map)) {
            throw InvalidResponse::foreign();
        }
        foreach ($map as $item => $group) {
            if (! in_array($item, $items, true) || ! in_array($group, $groups, true)) {
                throw InvalidResponse::foreign();
            }
        }

        return ['groups' => $map];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return count(array_intersect_assoc($response['groups'], $secret['groups'])) / count($secret['groups']);
    }

    public function solution(array $secret): array
    {
        return ['groups' => $secret['groups']];
    }
}
