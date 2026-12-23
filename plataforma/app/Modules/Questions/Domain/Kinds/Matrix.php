<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\NumberText;
use Random\Randomizer;

/** Matriz: completar las casillas del resultado. Lo calcula el sistema, o lo escribe el docente. */
final class Matrix implements Explains, Kind
{
    use Amounts;
    use Common;
    use Formulas;
    use Nearly;
    use Varies;

    private const array NEEDS = ['own' => 0, 'add' => 2, 'subtract' => 2, 'multiply' => 2, 'transpose' => 1, 'inverse' => 1];

    public function build(array $content, Ids $ids): Built
    {
        $cells = fn (string $at): array => [$at => ['array', 'list', 'min:1', 'max:4'], "$at.*" => ['array', 'list', 'min:1', 'max:4'], "$at.*.*" => ['required', 'string', 'max:60']];
        if (($content['operation'] ?? '') !== 'own') {
            unset($content['result']);
        }
        $clean = self::check($content, [
            ...self::VARIABLE_RULES,
            'operation' => ['required', 'in:'.implode(',', array_keys(self::NEEDS))],
            'given' => ['present', 'array', 'list', 'max:3'],
            ...$cells('given.*.cells'),
            ...$cells('result'),
        ], [...self::VARIABLE_MESSAGES, 'operation.*' => 'Elige qué se calcula.', 'given.*' => 'Agrega hasta 3 matrices.',
            'given.*.cells.*' => 'Revisa esta matriz.', 'given.*.cells.*.*.*' => 'Escribe un número en cada casilla.', 'result.*' => 'Revisa el resultado.', 'result.*.*.*' => 'Escribe un número en cada casilla.']);
        $varied = self::variants($clean, $ids);
        $names = array_column($varied['variables'], 'name');
        $rows = array_column($varied['variants'], 'values');
        $operation = $clean['operation'];
        $given = array_column($clean['given'], 'cells');
        if (count($given) < self::NEEDS[$operation]) {
            self::fail('given', self::NEEDS[$operation] === 2 ? 'Esta operación necesita dos matrices.' : 'Agrega la matriz.');
        }
        $numbers = array_map(fn (array $m, int $i): array => self::calculate($m, $names, $rows, "given.$i.cells"), $given, array_keys($given));
        $own = $operation === 'own' ? self::calculate($clean['result'] ?? [], $names, $rows, 'result') : [];
        foreach ($varied['variants'] as $n => $variant) {
            $here = array_column($numbers, $n);
            $varied['variants'][$n] = [...$variant, 'result' => $operation === 'own' ? $own[$n] : self::operate($operation, $here),
                'given' => array_map(fn (array $m): array => array_map(fn (array $r): array => array_map(fn (float $v): string => Formula::show($v, 6), $r), $m), $here)];
        }
        $result = $varied['variants'][0]['result'];

        return new Built(['rows' => count($result), 'columns' => count($result[0])], [...$varied, 'operation' => $operation, 'source' => $given, 'own' => $operation === 'own' ? $clean['result'] : []]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), 'operation' => $secret['operation'], 'given' => array_map(fn (array $m): array => ['cells' => $m], $secret['source']),
            'result' => $secret['own'] === [] ? [['', ''], ['', '']] : $secret['own']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['rows' => $prompt['rows'], 'columns' => $prompt['columns'], 'given' => $secret['given'], 'operation' => $secret['operation']];
    }

    public function read(array $prompt, array $response): ?array
    {
        $cells = $response['cells'] ?? null;
        if ($cells === null || $cells === []) {
            return null;
        }
        if (! is_array($cells) || ! array_is_list($cells) || count($cells) !== $prompt['rows']) {
            throw InvalidResponse::foreign();
        }
        $some = false;
        foreach ($cells as $r => $row) {
            if (! is_array($row) || ! array_is_list($row) || count($row) !== $prompt['columns']) {
                throw InvalidResponse::foreign();
            }
            foreach ($row as $c => $text) {
                if (! is_string($text) || mb_strlen($text) > 40) {
                    throw InvalidResponse::foreign();
                }
                if (trim($text) !== '' && NumberText::readings(trim($text)) === []) {
                    throw new InvalidResponse('En la fila '.($r + 1).', columna '.($c + 1).', no entendemos el número. Escríbelo como 12, -3.5 o 3/4.');
                }
                $cells[$r][$c] = trim($text);
                $some = $some || trim($text) !== '';
            }
        }

        return $some ? ['cells' => $cells] : null;
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return 1 - count(self::wrong($secret, $response)) / ($prompt['rows'] * $prompt['columns']);
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        $wrong = self::wrong($secret, $response);
        if ($wrong === [] || count($wrong) === $prompt['rows'] * $prompt['columns']) {
            return [];
        }

        return ['Revisa '.(count($wrong) === 1 ? 'la casilla de la ' : 'las casillas de la ').self::enumerate($wrong).'.'];
    }

    public function solution(array $secret): array
    {
        return ['cells' => array_map(fn (array $r): array => array_map(fn (float $v): string => Formula::show($v, 6), $r), $secret['result'])];
    }

    /**
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $response
     * @return list<string> dónde están las equivocadas
     */
    private static function wrong(array $secret, array $response): array
    {
        $out = [];
        foreach ($secret['result'] as $r => $row) {
            foreach ($row as $c => $value) {
                if (! array_any(NumberText::readings($response['cells'][$r][$c]), fn (float $given): bool => self::nearly($value, $given))) {
                    $out[] = 'fila '.($r + 1).', columna '.($c + 1);
                }
            }
        }

        return $out;
    }

    /**
     * Una matriz escrita, con los números de cada variante.
     *
     * @param  array<int, array<int, string>>  $cells
     * @param  list<string>  $names
     * @param  list<array<string, float>>  $rows
     * @return list<list<list<float>>>
     */
    private static function calculate(array $cells, array $names, array $rows, string $field): array
    {
        if ($cells === [] || count(array_unique(array_map(count(...), $cells))) !== 1) {
            self::fail($field, 'Todas las filas llevan la misma cantidad de casillas.');
        }
        $out = array_fill(0, count($rows), []);
        foreach ($cells as $r => $row) {
            foreach ($row as $c => $text) {
                foreach (self::results($text, $names, $rows, "$field.$r.$c") as $n => $value) {
                    $out[$n][$r][$c] = $value;
                }
            }
        }

        return array_map(fn (array $m): array => array_values(array_map(array_values(...), $m)), $out);
    }

    /**
     * @param  list<list<list<float>>>  $given
     * @return list<list<float>>
     */
    private static function operate(string $operation, array $given): array
    {
        $a = $given[0];
        $b = $given[1] ?? $a;
        $sign = $operation === 'subtract' ? -1 : 1;
        if (in_array($operation, ['add', 'subtract'], true)) {
            if (count($a) !== count($b) || count($a[0]) !== count($b[0])) {
                self::fail('given', 'Para sumar o restar, las dos son del mismo tamaño.');
            }

            return array_map(fn (array $x, array $y): array => array_map(fn (float $p, float $q): float => $p + $sign * $q, $x, $y), $a, $b);
        }
        if ($operation === 'multiply') {
            if (count($a[0]) !== count($b)) {
                self::fail('given', 'Para multiplicar, la primera tiene tantas columnas como filas la segunda.');
            }

            return array_map(fn (array $row): array => array_map(fn (int $c): float => array_sum(array_map(fn (float $p, array $q): float => $p * $q[$c], $row, $b)), array_keys($b[0])), $a);
        }

        return $operation === 'transpose' ? array_map(fn (int $c): array => array_column($a, $c), array_keys($a[0])) : self::inverse($a);
    }

    /**
     * @param  list<list<float>>  $m
     * @return list<list<float>>
     */
    private static function inverse(array $m): array
    {
        $size = count($m);
        if (count($m[0]) !== $size) {
            self::fail('given', 'Solo una matriz cuadrada tiene inversa.');
        }
        foreach ($m as $r => $row) {
            $m[$r] = [...$row, ...array_map(fn (int $c): float => $c === $r ? 1.0 : 0.0, range(0, $size - 1))];
        }
        for ($i = 0; $i < $size; $i++) {
            $best = $i;
            for ($r = $i; $r < $size; $r++) {
                $best = abs($m[$r][$i]) > abs($m[$best][$i]) ? $r : $best;
            }
            if (abs($m[$best][$i]) < 1e-9) {
                self::fail('given', 'Con algunos valores no tiene inversa. Cámbialos o agrega una condición.');
            }
            [$m[$i], $m[$best]] = [$m[$best], $m[$i]];
            $by = $m[$i][$i];
            $m[$i] = array_map(fn (float $v): float => $v / $by, $m[$i]);
            foreach ($m as $r => $row) {
                $times = $row[$i];
                $m[$r] = $r === $i ? $row : array_map(fn (float $v, float $p): float => $v - $times * $p, $row, $m[$i]);
            }
        }

        return array_map(fn (array $row): array => array_map(fn (float $v): float => round($v, 12) + 0.0, array_slice($row, $size)), $m);
    }
}
