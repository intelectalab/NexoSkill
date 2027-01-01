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

/**
 * Los pasos de un procedimiento, con uno o dos críticos. Si uno crítico falta, o algo que va antes queda después (o al revés),
 * la pregunta vale cero. Lo demás vale como en «Ordenar». Puede haber pasos de más, que el alumno saca.
 */
final class CriticalOrder implements Explains, Kind
{
    use Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'steps' => ['required', 'array', 'list', 'min:3', 'max:10'],
            'steps.*.text' => ['required', 'string', 'max:300'],
            'steps.*.critical' => ['boolean'],
            'steps.*.why' => ['nullable', 'string', 'max:500'],
            'extras' => ['nullable', 'array', 'list', 'max:4'],
            'extras.*' => ['required', 'string', 'max:300'],
        ], [
            'steps.*' => 'Escribe de 3 a 10 pasos y marca como críticos uno o dos.',
            'steps.*.text.*' => 'Escribe este paso, de hasta 300 letras.',
            'steps.*.why.*' => 'Un paso crítico lleva su retroalimentación, de hasta 500 letras.',
            'extras.*' => 'Agrega hasta 4 pasos que no van.',
            'extras.*.*' => 'Escribe este paso, de hasta 300 letras.',
        ]);

        $steps = $critical = $messages = [];
        foreach (array_values($clean['steps']) as $i => $row) {
            $steps[] = ['id' => $id = $ids->next(), 'text' => self::text($row['text'])];
            if ($row['critical'] ?? false) {
                $critical[$id] = self::text($row['why'] ?? null);
                $messages[ErrorKey::of(0, $id)] = $critical[$id] !== '' ? $critical[$id] : self::fail("steps.$i.why", 'Explica por qué es crítico: el alumno lo lee si falla en él.');
            }
        }
        if ($critical === [] || count($critical) > 2) {
            self::fail('steps', 'Marca uno o dos pasos críticos.');
        }
        $extras = array_map(fn (string $text): array => ['id' => $ids->next(), 'text' => self::text($text)], array_values($clean['extras'] ?? []));
        self::distinct(array_column($steps, 'text'), 'steps.%d.text', 'Este paso está repetido.');
        self::distinct([...array_column($steps, 'text'), ...array_column($extras, 'text')], 'extras', 'Un paso está dos veces: si va, no puede sobrar.');

        return new Built(['items' => Ids::scrambled([...$steps, ...$extras]), 'spare' => $extras !== []],
            ['sequence' => self::idsOf($steps), 'critical' => $critical, 'extras' => self::idsOf($extras)], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        $texts = array_column($prompt['items'], 'text', 'id');

        return ['steps' => array_map(fn (string $id): array => ['text' => $texts[$id], 'critical' => isset($secret['critical'][$id]), 'why' => $secret['critical'][$id] ?? ''], $secret['sequence']),
            'extras' => array_map(fn (string $id): string => $texts[$id], $secret['extras'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        $items = array_map(fn (array $i): array => ['id' => $i['id'], 'text' => $i['text']], $random->shuffleArray($prompt['items']));
        // Nunca llega ya resuelta
        if (self::idsOf($items) === $secret['sequence']) {
            $items = [...array_slice($items, 1), $items[0]];
        }

        return ['items' => $items, 'spare' => $prompt['spare']];
    }

    public function read(array $prompt, array $response): ?array
    {
        $sequence = $response['sequence'] ?? [];
        if ($sequence === []) {
            return null;
        }
        if (! is_array($sequence) || ! array_is_list($sequence) || array_any($sequence, fn (mixed $id): bool => ! in_array($id, self::idsOf($prompt['items']), true)) || array_unique($sequence) !== $sequence) {
            throw InvalidResponse::foreign();
        }

        return ['sequence' => $sequence];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        if (self::broken($secret, $response['sequence']) !== []) {
            return 0;
        }
        $next = fn (array $ids): array => count($ids) < 2 ? [] : array_combine(array_slice($ids, 0, -1), array_slice($ids, 1));
        $mine = array_values(array_intersect($response['sequence'], $secret['sequence']));
        $right = count(array_intersect_assoc($next($secret['sequence']), $next($mine))) - (count($response['sequence']) - count($mine));

        return max(0, $right) / (count($secret['sequence']) - 1);
    }

    public function mistakes(array $secret, array $response): array
    {
        return array_map(fn (string $id): string => ErrorKey::of(0, $id), self::broken($secret, $response['sequence']));
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        $kept = array_intersect($response['sequence'], $secret['extras']) !== [];
        $missing = array_diff($secret['sequence'], $response['sequence']) !== [];

        return [...(self::broken($secret, $response['sequence']) === [] ? [] : ['Un paso crítico falta o está fuera de su lugar. Con eso, todo el procedimiento falla.']),
            ...($kept ? ['Dejaste un paso que no va.'] : []), ...($missing ? ['Sacaste un paso que sí va.'] : [])];
    }

    public function solution(array $secret): array
    {
        return ['sequence' => $secret['sequence'], 'critical' => array_keys($secret['critical'])];
    }

    /**
     * Los críticos que faltan o que tienen antes algo que va después, o después algo que va antes.
     *
     * @param  array<string, mixed>  $secret
     * @param  list<string>  $given
     * @return list<string>
     */
    private static function broken(array $secret, array $given): array
    {
        $place = array_flip($given);
        $right = array_flip($secret['sequence']);

        return array_values(array_filter(array_map(strval(...), array_keys($secret['critical'])), fn (string $id): bool => ! isset($place[$id])
            || array_any($secret['sequence'], fn (string $other): bool => $other !== $id && isset($place[$other]) && ($place[$other] < $place[$id]) !== ($right[$other] < $right[$id]))));
    }
}
