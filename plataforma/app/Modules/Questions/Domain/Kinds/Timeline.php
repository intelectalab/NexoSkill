<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Línea del tiempo: el alumno ubica cada hecho en su año, con un margen que conoce. Vale lo que acierta. */
final class Timeline implements Kind
{
    use Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'events' => ['required', 'array', 'list', 'min:2', 'max:10'],
            'events.*.text' => ['required', 'string', 'max:200'],
            'events.*.year' => ['required', 'integer', 'between:-100000,3000'],
            'from' => ['required', 'integer', 'between:-100000,3000'],
            'to' => ['required', 'integer', 'between:-100000,3000', 'gt:content.from'],
            'margin' => ['required', 'integer', 'min:0'],
        ], [
            'events.*' => 'Escribe de 2 a 10 hechos.',
            'events.*.text.*' => 'Escribe este hecho, de hasta 200 letras.',
            'events.*.year.*' => 'Escribe el año, sin letras. Antes de Cristo va con menos: -500.',
            'from.*' => 'Escribe el año en que empieza la línea.',
            'to.*' => 'Escribe el año en que termina la línea, después del que empieza.',
            'margin.*' => 'Escribe cuántos años de diferencia se aceptan. Puede ser 0.',
        ]);
        [$from, $to, $margin] = [(int) $clean['from'], (int) $clean['to'], (int) $clean['margin']];
        if ($margin > ($to - $from) / 5) {
            self::fail('margin', 'Es demasiado para esta línea: casi cualquier lugar estaría bien.');
        }

        $events = $years = [];
        foreach ($clean['events'] as $i => $event) {
            if ($event['year'] < $from || $event['year'] > $to) {
                self::fail("events.$i.year", "Este año queda fuera de la línea, que va de $from a $to.");
            }
            $events[] = ['id' => $ids->next(), 'text' => self::text($event['text'])];
            $years[$events[$i]['id']] = (int) $event['year'];
        }
        self::distinct(array_column($events, 'text'), 'events.%d.text', 'Este hecho está repetido.');

        return new Built(['events' => $events, 'from' => $from, 'to' => $to, 'margin' => $margin], ['years' => $years]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['events' => array_map(fn (array $e): array => ['text' => $e['text'], 'year' => $secret['years'][$e['id']]], $prompt['events']),
            'from' => $prompt['from'], 'to' => $prompt['to'], 'margin' => $prompt['margin']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['events' => array_map(fn (array $e): array => ['id' => $e['id'], 'text' => $e['text']], $random->shuffleArray($prompt['events'])),
            'from' => $prompt['from'], 'to' => $prompt['to'], 'margin' => $prompt['margin']];
    }

    public function read(array $prompt, array $response): ?array
    {
        $years = $response['years'] ?? [];
        if ($years === []) {
            return null;
        }
        if (! is_array($years) || array_diff(array_keys($years), self::idsOf($prompt['events'])) !== []) {
            throw InvalidResponse::foreign();
        }
        foreach ($years as $year) {
            if (! is_int($year) || $year < $prompt['from'] || $year > $prompt['to']) {
                throw new InvalidResponse("Escribe años entre {$prompt['from']} y {$prompt['to']}.");
            }
        }

        return ['years' => $years];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $hits = array_filter($secret['years'], fn (int $year, string $id): bool => isset($response['years'][$id]) && abs($response['years'][$id] - $year) <= $prompt['margin'], ARRAY_FILTER_USE_BOTH);

        return count($hits) / count($secret['years']);
    }

    public function solution(array $secret): array
    {
        return ['years' => $secret['years']];
    }
}
