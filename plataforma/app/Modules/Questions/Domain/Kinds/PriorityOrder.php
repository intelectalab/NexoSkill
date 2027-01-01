<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\ErrorKey;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Qué se atiende primero. Con 4 casos el primer lugar vale 4, el segundo 3, y así: equivocarse arriba cuesta más. */
final class PriorityOrder implements Explains, Kind
{
    use Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'cases' => ['required', 'array', 'list', 'min:3', 'max:8'],
            'cases.*.text' => ['required', 'string', 'max:500'],
            'cases.*.why' => ['nullable', 'string', 'max:500'],
        ], [
            'cases.*' => 'Escribe de 3 a 8 casos.',
            'cases.*.text.*' => 'Escribe este caso, de hasta 500 letras.',
            'cases.*.why.*' => 'La retroalimentación admite hasta 500 letras.',
        ]);
        $cases = $messages = [];
        foreach (array_values($clean['cases']) as $row) {
            $cases[] = ['id' => $id = $ids->next(), 'text' => self::text($row['text'])];
            if (self::text($row['why'] ?? null) !== '') {
                $messages[ErrorKey::of(0, $id)] = self::text($row['why']);
            }
        }
        self::distinct(array_column($cases, 'text'), 'cases.%d.text', 'Este caso está repetido.');

        return new Built(['items' => Ids::scrambled($cases)], ['sequence' => self::idsOf($cases)], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        $texts = array_column($prompt['items'], 'text', 'id');

        return ['cases' => array_map(fn (string $id): array => ['text' => $texts[$id], 'why' => $feedback[ErrorKey::of(0, $id)] ?? ''], $secret['sequence'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return (new Ordering)->present($prompt, $secret, $random);
    }

    public function read(array $prompt, array $response): ?array
    {
        $read = (new Ordering)->read($prompt, $response);

        return $read === null || array_unique($read['sequence']) === $read['sequence'] ? $read : throw InvalidResponse::foreign();
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $weights = range(count($secret['sequence']), 1);

        return array_sum(array_intersect_key($weights, array_intersect_assoc($secret['sequence'], $response['sequence']))) / array_sum($weights);
    }

    public function mistakes(array $secret, array $response): array
    {
        return array_values(array_map(fn (string $id): string => ErrorKey::of(0, $id), array_diff_assoc($secret['sequence'], $response['sequence'])));
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        return [$response['sequence'][0] === $secret['sequence'][0]
            ? 'El primero está bien. Revisa el orden de los que siguen.'
            : 'El que va primero no es ese. Es el lugar que más vale: mira qué no puede esperar.'];
    }

    public function solution(array $secret): array
    {
        return ['sequence' => $secret['sequence']];
    }
}
