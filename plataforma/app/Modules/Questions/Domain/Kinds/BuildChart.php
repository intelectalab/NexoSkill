<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Armar el gráfico: el alumno lee los datos y sube cada barra hasta su valor. Vale lo que acierta. */
final class BuildChart implements Kind
{
    use Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'bars' => ['required', 'array', 'list', 'min:2', 'max:8'],
            'bars.*.label' => ['required', 'string', 'max:30'],
            'bars.*.value' => ['required', 'numeric', 'min:0'],
            'max' => ['required', 'numeric', 'gt:0', 'max:1000000000'],
            'step' => ['required', 'numeric', 'gt:0', 'lte:content.max'],
            'unit' => ['nullable', 'string', 'max:30'],
        ], [
            'bars.*' => 'Escribe de 2 a 8 barras.',
            'bars.*.label.*' => 'Ponle nombre a esta barra, de hasta 30 letras.',
            'bars.*.value.*' => 'Escribe cuánto mide esta barra, desde 0.',
            'max.*' => 'Escribe hasta dónde llega la escala.',
            'step.*' => 'Escribe de cuánto en cuánto sube, sin pasar del final de la escala.',
            'unit.*' => 'La unidad admite hasta 30 letras.',
        ]);
        [$max, $step] = [(float) $clean['max'], (float) $clean['step']];
        if (! self::fits($max, $step) || $max / $step > 100) {
            self::fail('step', 'La escala tiene que dividirse en partes iguales, y en no más de 100.');
        }

        $bars = $values = [];
        foreach ($clean['bars'] as $i => $bar) {
            $value = (float) $bar['value'];
            if ($value > $max || ! self::fits($value, $step)) {
                self::fail("bars.$i.value", 'El alumno no podría marcar este valor: la escala llega a '.self::number($max).' y sube de '.self::number($step).' en '.self::number($step).'.');
            }
            $bars[] = ['id' => $ids->next(), 'text' => self::text($bar['label'])];
            $values[$bars[$i]['id']] = $value;
        }
        self::distinct(array_column($bars, 'text'), 'bars.%d.label', 'Este nombre está repetido.');
        if (array_sum($values) <= 0) {
            self::fail('bars', 'Al menos una barra tiene que medir más de 0.');
        }

        return new Built(['bars' => $bars, 'max' => $max, 'step' => $step, 'unit' => self::text($clean['unit'] ?? null)], ['values' => $values]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['bars' => array_map(fn (array $b): array => ['label' => $b['text'], 'value' => $secret['values'][$b['id']]], $prompt['bars']),
            'max' => $prompt['max'], 'step' => $prompt['step'], 'unit' => $prompt['unit']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        // En su orden: un gráfico por meses no se entiende barajado
        return ['bars' => array_map(fn (array $b): array => ['id' => $b['id'], 'text' => $b['text']], $prompt['bars']),
            'max' => $prompt['max'], 'step' => $prompt['step'], 'unit' => $prompt['unit']];
    }

    public function read(array $prompt, array $response): ?array
    {
        $values = $response['values'] ?? [];
        if ($values === []) {
            return null;
        }
        if (! is_array($values) || array_diff(array_keys($values), self::idsOf($prompt['bars'])) !== []) {
            throw InvalidResponse::foreign();
        }

        return ['values' => array_map(fn (mixed $v): float => (is_int($v) || is_float($v)) && $v >= 0 && $v <= $prompt['max'] ? (float) $v : throw InvalidResponse::foreign(), $values)];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $hits = array_filter($secret['values'], fn (float|int $value, string $id): bool => isset($response['values'][$id])
            && abs($response['values'][$id] - $value) < $prompt['step'] / 100, ARRAY_FILTER_USE_BOTH);

        return count($hits) / count($secret['values']);
    }

    public function solution(array $secret): array
    {
        return ['values' => $secret['values']];
    }

    private static function fits(float $value, float $step): bool
    {
        return abs($value / $step - round($value / $step)) < 1e-6;
    }

    private static function number(float $value): string
    {
        return rtrim(rtrim(number_format($value, 4, '.', ''), '0'), '.');
    }
}
