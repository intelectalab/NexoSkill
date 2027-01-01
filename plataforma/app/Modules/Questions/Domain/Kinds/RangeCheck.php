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
 * Cada valor contra su rango: dentro, fuera o crítico. El rango es de cada fila, porque cambia con la edad, el modelo o el lote.
 * El estado lo calcula el servidor. Los límites críticos no se muestran, salvo que el docente lo pida.
 */
final class RangeCheck implements Explains, Kind
{
    use Common;

    private const array STATES = ['in', 'out', 'critical'];

    public function build(array $content, Ids $ids): Built
    {
        $number = ['nullable', 'numeric', 'between:-1000000000,1000000000'];
        $clean = self::check($content, [
            'rows' => ['required', 'array', 'list', 'min:1', 'max:10'],
            'rows.*.name' => ['required', 'string', 'max:80'],
            'rows.*.case' => ['nullable', 'string', 'max:80'],
            'rows.*.value' => ['required', ...array_slice($number, 1)],
            'rows.*.unit' => ['nullable', 'string', 'max:30'],
            'rows.*.low' => $number,
            'rows.*.high' => $number,
            'rows.*.critical_low' => $number,
            'rows.*.critical_high' => $number,
            'rows.*.why' => ['nullable', 'string', 'max:500'],
            'show_critical' => ['boolean'],
        ], [
            'rows.*' => 'Escribe de 1 a 10 mediciones.',
            'rows.*.name.*' => 'Escribe qué se mide.',
            'rows.*.case.*' => 'Hasta 80 letras.',
            'rows.*.unit.*' => 'La unidad admite hasta 30 letras.',
            'rows.*.why.*' => 'La retroalimentación admite hasta 500 letras.',
            'rows.*.*.*' => 'Escribe un número.',
        ]);

        $rows = $limits = $states = $messages = [];
        foreach (array_values($clean['rows']) as $i => $row) {
            $of = fn (string $key): ?float => is_numeric($row[$key] ?? null) ? (float) $row[$key] : null;
            [$low, $high, $under, $over, $value] = [$of('low'), $of('high'), $of('critical_low'), $of('critical_high'), (float) $row['value']];
            match (true) {
                $low === null && $high === null => self::fail("rows.$i.low", 'Escribe desde cuánto o hasta cuánto es normal.'),
                $low !== null && $high !== null && $low > $high => self::fail("rows.$i.high", 'Tiene que ser mayor que el primero.'),
                $under !== null && ($low === null || $under >= $low) => self::fail("rows.$i.critical_low", 'Tiene que ser menor que el rango normal.'),
                $over !== null && ($high === null || $over <= $high) => self::fail("rows.$i.critical_high", 'Tiene que ser mayor que el rango normal.'),
                default => null,
            };
            $id = $ids->next();
            $rows[] = ['id' => $id, 'text' => self::text($row['name']), 'case' => self::text($row['case'] ?? null), 'value' => $value, 'unit' => self::text($row['unit'] ?? null), 'low' => $low, 'high' => $high];
            $limits[$id] = ['critical_low' => $under, 'critical_high' => $over];
            $states[$id] = match (true) {
                ($under !== null && $value <= $under) || ($over !== null && $value >= $over) => 'critical',
                ($low !== null && $value < $low) || ($high !== null && $value > $high) => 'out',
                default => 'in',
            };
            if (self::text($row['why'] ?? null) !== '') {
                $messages[ErrorKey::of(0, $id)] = self::text($row['why']);
            }
        }

        return new Built(['rows' => $rows, 'show_critical' => (bool) ($clean['show_critical'] ?? false)], ['states' => $states, 'limits' => $limits], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        $shown = fn (?float $value): float|string => $value ?? '';

        return ['rows' => array_map(fn (array $r): array => ['name' => $r['text'], 'case' => $r['case'], 'value' => $r['value'], 'unit' => $r['unit'], 'low' => $shown(self::real($r['low'])), 'high' => $shown(self::real($r['high'])),
            ...array_map(fn (float|int|null $v): float|string => $shown(self::real($v)), $secret['limits'][$r['id']]), 'why' => $feedback[ErrorKey::of(0, $r['id'])] ?? ''], $prompt['rows']),
            'show_critical' => $prompt['show_critical']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['rows' => array_map(fn (array $r): array => ['id' => $r['id'], 'text' => $r['text'], 'case' => $r['case'], 'value' => $r['value'], 'unit' => $r['unit'], 'low' => $r['low'], 'high' => $r['high'],
            ...($prompt['show_critical'] ? $secret['limits'][$r['id']] : [])], $random->shuffleArray($prompt['rows']))];
    }

    public function read(array $prompt, array $response): ?array
    {
        $states = $response['states'] ?? [];
        if ($states === []) {
            return null;
        }
        if (! is_array($states) || array_diff(array_keys($states), self::idsOf($prompt['rows'])) !== [] || array_any($states, fn (mixed $s): bool => ! in_array($s, self::STATES, true))) {
            throw InvalidResponse::foreign();
        }

        return ['states' => $states];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return count(array_intersect_assoc($secret['states'], $response['states'])) / count($secret['states']);
    }

    public function mistakes(array $secret, array $response): array
    {
        return array_map(fn (int|string $id): string => ErrorKey::of(0, (string) $id), array_keys(array_diff_assoc($secret['states'], $response['states'])));
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        $wrong = array_diff_assoc($secret['states'], $response['states']);

        return in_array('critical', $wrong, true) ? ['Hay un valor crítico que no marcaste como crítico: ese no espera, se avisa ahora.']
            : (array_any($wrong, fn (string $s, string $id): bool => ($response['states'][$id] ?? '') === 'critical') ? ['Marcaste como crítico uno que no lo es.'] : []);
    }

    public function solution(array $secret): array
    {
        return ['states' => $secret['states'], 'limits' => $secret['limits']];
    }

    private static function real(float|int|null $value): ?float
    {
        return $value === null ? null : (float) $value;
    }
}
