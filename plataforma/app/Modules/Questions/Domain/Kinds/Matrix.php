<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\ComplexText;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\MatrixMath;
use App\Modules\Questions\Domain\NumberText;
use Random\Randomizer;

/**
 * Matriz: completar las casillas del resultado. Lo calcula el sistema, o lo escribe el docente.
 * El determinante y el rango son un número: se responden en una sola casilla.
 */
final class Matrix implements Explains, Kind
{
    use Amounts;
    use Common;
    use Formulas;
    use Nearly;
    use Varies;
    use WrongRows;

    private const array NEEDS = ['own' => 0, 'add' => 2, 'subtract' => 2, 'multiply' => 2, 'transpose' => 1, 'inverse' => 1,
        'determinant' => 1, 'rank' => 1, 'solve' => 1, 'rref' => 1];

    private const int MAX_SIDE = 6;

    public function build(array $content, Ids $ids): Built
    {
        $side = 'max:'.self::MAX_SIDE;
        $cells = fn (string $at): array => [$at => ['array', 'list', 'min:1', $side], "$at.*" => ['array', 'list', 'min:1', $side], "$at.*.*" => ['required', 'string', 'max:60']];
        if (($content['operation'] ?? '') !== 'own') {
            unset($content['result']);
        }
        $clean = self::check($content, [
            ...self::VARIABLE_RULES,
            'operation' => ['required', 'in:'.implode(',', array_keys(self::NEEDS))],
            'given' => ['present', 'array', 'list', 'max:3'],
            ...$cells('given.*.cells'),
            ...$cells('result'),
            'complex' => ['boolean'],
            ...self::WRONG_RULES,
        ], [...self::VARIABLE_MESSAGES, ...self::WRONG_MESSAGES, 'operation.*' => 'Elige qué se calcula.', 'given.*' => 'Agrega hasta 3 matrices.',
            'given.*.cells.*' => 'Revisa esta matriz.', 'given.*.cells.*.*.*' => 'Escribe un número en cada casilla.', 'result.*' => 'Revisa el resultado.', 'result.*.*.*' => 'Escribe un número en cada casilla.']);
        $varied = self::variants($clean, $ids);
        $own = self::changed($clean, ['complex' => false]);
        $complex = isset($own['complex']);
        if ($complex) {
            self::keepImaginary($varied['variables']);
        }
        $names = array_column($varied['variables'], 'name');
        $rows = array_column($varied['variants'], 'values');
        $operation = $clean['operation'];
        $given = array_column($clean['given'], 'cells');
        if (count($given) < self::NEEDS[$operation]) {
            self::fail('given', self::NEEDS[$operation] === 2 ? 'Esta operación necesita dos matrices.' : 'Agrega la matriz.');
        }
        $numbers = array_map(fn (array $m, int $i): array => self::calculate($m, $names, $rows, "given.$i.cells", $complex), $given, array_keys($given));
        $written = $operation === 'own' ? self::calculate($clean['result'] ?? [], $names, $rows, 'result', $complex) : [];
        foreach ($varied['variants'] as $n => $variant) {
            $here = array_column($numbers, $n);
            $result = $operation === 'own' ? $written[$n] : self::operate($operation, $here);
            $varied['variants'][$n] = [...$variant, 'result' => $complex ? $result : array_map(fn (array $r): array => array_column($r, 0), $result),
                'given' => array_map(fn (array $m): array => array_map(fn (array $r): array => array_map(ComplexText::show(...), $r), $m), $here)];
        }
        $result = $varied['variants'][0]['result'];
        [$errors, $messages] = self::wrongRows($clean, $rows);
        foreach ($errors['errors'] ?? [] as $i => $text) {
            $cells = self::cells($text);
            if (count($cells) !== count($result) || array_any($cells, fn (array $r): bool => count($r) !== count($result[0]))) {
                self::fail("wrong.$i.formula", count($result) * count($result[0]) === 1 ? 'Aquí va un solo número.' : 'Tiene que ser de '.count($result).' × '.count($result[0]).', como el resultado. Una coma entre casillas y punto y coma entre filas: 1, 2; 3, 4.');
            }
            foreach (self::calculate($cells, $names, $rows, "wrong.$i.formula", $complex, true) as $n => $bad) {
                if (self::isSame($varied['variants'][$n]['result'], $bad)) {
                    self::isRight("wrong.$i.formula", count($rows));
                }
            }
        }

        return new Built(['rows' => count($result), 'columns' => count($result[0]), ...$own], [...$varied, ...$own, ...$errors, 'operation' => $operation, 'source' => $given, 'own' => $operation === 'own' ? $clean['result'] : []], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), 'operation' => $secret['operation'], 'given' => array_map(fn (array $m): array => ['cells' => $m], $secret['source']),
            'result' => $secret['own'] === [] ? [['', ''], ['', '']] : $secret['own'], ...array_intersect_key($secret, ['complex' => true]), ...self::wrongForm($secret, $feedback)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['rows' => $prompt['rows'], 'columns' => $prompt['columns'], 'given' => $secret['given'], 'operation' => $secret['operation'], ...array_intersect_key($prompt, ['complex' => true])];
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
                if (trim($text) !== '' && self::numbers(trim($text), $prompt['complex'] ?? false) === []) {
                    throw new InvalidResponse(($prompt['rows'] * $prompt['columns'] === 1 ? 'No' : 'En la fila '.($r + 1).', columna '.($c + 1).', no').' entendemos el número. Escríbelo como 12, -3.5'.(($prompt['complex'] ?? false) ? ', 3/4 o 1 + 2i.' : ' o 3/4.'));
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

    public function mistakes(array $secret, array $response): array
    {
        $names = array_map(strval(...), array_keys($secret['values']));

        return self::wrong($secret, $response) === [] ? [] : self::firstWrong($secret, fn (string $text): bool => self::wrong(
            [...$secret, 'result' => self::calculate(self::cells($text), $names, [$secret['values']], 'wrong', $secret['complex'] ?? false, true)[0]], $response) === []);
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
        return ['cells' => array_map(fn (array $r): array => array_map(fn (float|array $v): string => is_array($v) ? ComplexText::show([(float) $v[0], (float) $v[1]]) : Formula::show($v, 6), $r), $secret['result'])];
    }

    /**
     * Lo que escribió en una casilla, de cada forma en que se puede leer.
     *
     * @return list<array{float, float}>
     */
    private static function numbers(string $text, bool $complex): array
    {
        $readings = array_map(fn (float $v): array => [$v, 0.0], NumberText::readings($text));
        if ($readings !== [] || ! $complex || $text === '') {
            return $readings;
        }
        try {
            return [ComplexText::one($text)];
        } catch (FormulaError) {
            return [];
        }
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
                [$real, $other] = is_array($value) ? $value : [$value, 0.0];
                if (! array_any(self::numbers($response['cells'][$r][$c], $secret['complex'] ?? false), fn (array $given): bool => self::nearly($real, $given[0]) && self::nearly($other, $given[1]))) {
                    $out[] = 'fila '.($r + 1).', columna '.($c + 1);
                }
            }
        }

        return $out;
    }

    /**
     * Una matriz escrita en un renglón: «1, 2; 3, 4». Lo que va entre paréntesis no separa casillas.
     *
     * @return list<list<string>>
     */
    private static function cells(string $text): array
    {
        [$out, $depth] = [[['']], 0];
        foreach (mb_str_split($text) as $char) {
            $depth += ['(' => 1, ')' => -1][$char] ?? 0;
            $row = count($out) - 1;
            if ($depth === 0 && $char === ';') {
                $out[] = [''];
            } elseif ($depth === 0 && $char === ',') {
                $out[$row][] = '';
            } else {
                $out[$row][count($out[$row]) - 1] .= $char;
            }
        }

        return array_map(fn (array $row): array => array_map(trim(...), $row), $out);
    }

    /**
     * @param  list<list<float|array{float, float}>>  $right
     * @param  list<list<array{float, float}>>  $other
     */
    private static function isSame(array $right, array $other): bool
    {
        return array_all($right, fn (array $row, int $r): bool => array_all($row, function (float|array $v, int $c) use ($other, $r): bool {
            [$real, $rest] = is_array($v) ? $v : [$v, 0.0];

            return self::nearly($real, $other[$r][$c][0]) && self::nearly($rest, $other[$r][$c][1]);
        }));
    }

    /**
     * Una matriz escrita, con los números de cada variante.
     *
     * @param  array<int, array<int, string>>  $cells
     * @param  list<string>  $names
     * @param  list<array<string, float>>  $rows
     * @param  bool  $inOne  si está escrita en un solo campo
     * @return list<list<list<array{float, float}>>>
     */
    private static function calculate(array $cells, array $names, array $rows, string $field, bool $complex, bool $inOne = false): array
    {
        if ($cells === [] || count(array_unique(array_map(count(...), $cells))) !== 1) {
            self::fail($field, 'Todas las filas llevan la misma cantidad de casillas.');
        }
        $out = array_fill(0, count($rows), []);
        foreach ($cells as $r => $row) {
            foreach ($row as $c => $text) {
                $at = $inOne ? $field : "$field.$r.$c";
                foreach ($complex ? self::complexResults($text, $names, $rows, $at) : self::results($text, $names, $rows, $at) as $n => $value) {
                    $out[$n][$r][$c] = is_array($value) ? $value : [$value, 0.0];
                }
            }
        }

        return array_map(fn (array $m): array => array_values(array_map(array_values(...), $m)), $out);
    }

    /**
     * @param  list<list<list<array{float, float}>>>  $given
     * @return list<list<array{float, float}>>
     */
    private static function operate(string $operation, array $given): array
    {
        try {
            return MatrixMath::operate($operation, $given[0], $given[1] ?? $given[0]);
        } catch (FormulaError $e) {
            self::fail('given', $e->getMessage());
        }
    }
}
