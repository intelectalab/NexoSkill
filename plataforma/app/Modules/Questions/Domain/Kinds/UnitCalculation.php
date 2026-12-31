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
use App\Modules\Questions\Domain\Units;
use App\Modules\Questions\Domain\Variants;
use Random\Randomizer;

/**
 * Un cálculo de trabajo: dosis, flete, impuesto, dilución. La unidad es parte de la respuesta y otra que mida lo mismo solo
 * vale si el docente la anota. Un dato puede salir de una tabla que el alumno ve, y los errores de siempre se reconocen solos.
 */
final class UnitCalculation implements Explains, Kind
{
    use Amounts;
    use Common;
    use Formulas;
    use Varies;
    use WrongRows;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [...self::VARIABLE_RULES, ...self::amountRules(), ...self::WRONG_RULES,
            'unit' => ['required', 'string', 'max:30'],
            'equal' => ['nullable', 'array', 'list', 'max:4'],
            'equal.*.unit' => ['required', 'string', 'max:30'],
            'equal.*.rate' => ['nullable', 'numeric', 'gt:0', 'max:1000000000000'],
            'per' => ['nullable', 'string', 'max:200'],
            'table' => ['nullable', 'array'],
            'table.name' => ['required_with:content.table', 'string', 'regex:/^(?!e$|C$|r\d$)[A-Za-z]\d?$/'],
            'table.title' => ['required_with:content.table', 'string', 'max:80'],
            'table.rows' => ['required_with:content.table', 'array', 'list', 'min:2', 'max:10'],
            'table.rows.*.text' => ['required', 'string', 'max:80'],
            'table.rows.*.value' => ['required', 'numeric', 'between:-1000000000,1000000000'],
        ], [...self::VARIABLE_MESSAGES, ...self::amountMessages(), ...self::WRONG_MESSAGES,
            'unit.*' => 'Escribe la unidad: aquí es parte de la respuesta.',
            'equal.*' => 'Agrega hasta 4 unidades.',
            'equal.*.unit.*' => 'Escribe la unidad, de hasta 30 letras.',
            'equal.*.rate.*' => 'Escribe un número mayor que cero.',
            'per.*' => 'Escribe un número o una cuenta con tus variables.',
            'table.name.*' => 'Una letra, como f o k. No sirven «e», «C» ni «r1», que ya significan otra cosa.',
            'table.title.*' => 'Ponle nombre a la tabla.',
            'table.rows.*' => 'Escribe de 2 a 10 filas.',
            'table.rows.*.text.*' => 'Escribe a qué corresponde.',
            'table.rows.*.value.*' => 'Escribe un número.',
        ]);
        $table = self::table($clean);
        $varied = self::variants($clean, $ids, tables: $table === null ? [] : [['name' => $table['name'], 'from' => 0.0, 'to' => count($table['rows']) - 1.0, 'step' => 1.0, 'values' => array_column($table['rows'], 'value')]]);
        $values = array_column($varied['variants'], 'values');
        $names = array_map(strval(...), array_keys($values[0]));

        $unit = self::text($clean['unit']);
        $equal = self::equal($clean, $unit);
        $others = array_map(self::text(...), array_values($clean['others'] ?? []));
        $all = [$unit, ...array_column($equal, 'unit'), ...$others];
        foreach ($all as $i => $one) {
            if (array_find_key($all, fn (string $u): bool => Units::alike($u, $one)) !== $i) {
                self::fail($i <= count($equal) ? 'equal.'.($i - 1).'.unit' : 'others.'.($i - 1 - count($equal)), 'Esta unidad está repetida.');
            }
            self::written("unit$i", $one, $values);
        }
        foreach ([$table['title'] ?? '', ...array_column($table['rows'] ?? [], 'text')] as $text) {
            self::written('table.title', $text, $values);
        }

        $secret = ['formula' => trim($clean['formula']), 'unit' => $unit, 'equal' => $equal, 'others' => $others, ...self::margin($clean),
            ...(self::text($clean['per'] ?? null) === '' ? [] : ['per' => self::text($clean['per'])])];
        $answers = self::results($secret['formula'], $names, $values, 'formula');
        foreach ($answers as $i => $answer) {
            $varied['variants'][$i]['answer'] = $answer;
        }
        if (isset($secret['per'])) {
            self::results($secret['per'], $names, $values, 'per');
        }
        [$errors, $messages] = self::wrongRows($clean, $values);
        self::keepWrong($errors, $names, $values, fn (float $v, int $n): bool => abs($v - $answers[$n]) <= self::allowed($answers[$n], $secret));
        $chips = $others === [] ? [] : array_map(fn (string $u): array => ['id' => $ids->next(), 'text' => $u], $all);

        return new Built(['unit' => $others === [] ? 'write' : 'choose', 'units' => array_column(Ids::scrambled($chips), 'text'), ...($table === null ? [] : ['table' => $table])],
            [...$secret, ...$errors, ...$varied], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), ...self::amountForm($secret), 'equal' => array_map(fn (array $e): array => ['unit' => $e['unit'], 'rate' => $e['rate']], $secret['equal']),
            ...(isset($secret['per']) ? ['per' => $secret['per']] : []), ...(isset($prompt['table']) ? ['table' => $prompt['table']] : []), ...self::wrongForm($secret, $feedback)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        $shown = ['unit' => $prompt['unit'], 'units' => $random->shuffleArray($prompt['units'])];
        if (! isset($prompt['table'])) {
            return $shown;
        }
        ['name' => $name, 'title' => $title, 'rows' => $rows] = $prompt['table'];

        return [...$shown, 'table' => ['title' => $title, 'rows' => array_map(fn (array $r): array => ['text' => $r['text'], 'value' => Formula::show($r['value'], 12)], $rows),
            // Qué fila le toca: sale en la pregunta, no es la respuesta
            'mine' => array_find($rows, fn (array $r): bool => (float) $r['value'] === (float) $secret['values'][$name])['text'] ?? '']];
    }

    public function read(array $prompt, array $response): ?array
    {
        // Cualquier unidad se puede escribir: decirle cuál no conocemos sería una ayuda
        $read = self::readAmount(['unit' => 'none'], [...$response, 'unit' => '']);
        $unit = $response['unit'] ?? '';
        if ($read === null) {
            return null;
        }
        if (! is_string($unit) || mb_strlen($unit) > 40 || ($prompt['unit'] === 'choose' && trim($unit) !== '' && ! in_array(trim($unit), $prompt['units'], true))) {
            throw InvalidResponse::foreign();
        }
        if (trim($unit) === '') {
            throw new InvalidResponse('Falta la unidad. No gastaste el intento.');
        }

        return ['value' => $read['value'], 'unit' => trim($unit)];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return self::fits($secret['answer'], $secret, $response) ? 1 : 0;
    }

    public function mistakes(array $secret, array $response): array
    {
        return self::fits($secret['answer'], $secret, $response) ? [] : self::firstWrong($secret, function (string $text) use ($secret, $response): bool {
            $value = self::wrongValue($text, $secret['values']);

            return $value !== null && self::fits($value, $secret, $response);
        });
    }

    /** Los tres errores que más se repiten en cualquier rubro, y la unidad. Dice dónde mirar, nunca el resultado. */
    public function explain(array $prompt, array $secret, array $response): array
    {
        [$answer, $values] = [$secret['answer'], $secret['values']];
        $is = fn (?float $value): bool => $value !== null && self::fits($value, $secret, $response);
        if ($this->mistakes($secret, $response) !== []) {
            return [];
        }
        if (self::times($secret, $response['unit']) === null) {
            return [array_any(NumberText::readings($response['value']), fn (float $v): bool => abs($v - $answer) <= self::allowed($answer, $secret))
                ? 'El número está bien, pero la unidad no. Sin la unidad correcta, la respuesta no vale.'
                : (Units::same($response['unit'], $secret['unit']) ? 'Esa unidad no es la que se pide: pasa tu resultado a la que corresponde.' : 'Revisa la unidad: no es la que corresponde.')];
        }
        $table = $prompt['table'] ?? null;
        if ($table !== null && array_any($table['rows'], fn (array $r): bool => $is(self::wrongValue($secret['formula'], [...$values, $table['name'] => $r['value']])))) {
            return ["Revisa «{$table['title']}»: usaste el dato de otra fila."];
        }
        $per = isset($secret['per']) ? self::wrongValue($secret['per'], $values) : null;
        if ($per !== null && $per != 0.0 && ($is($answer * $per) || $is($answer / $per))) {
            return ['Revisa si te piden el total o el valor de cada uno: los confundiste.'];
        }

        return array_any([1e-3, 1e-2, 0.1, 10, 100, 1e3], fn (float $by): bool => $is($answer * $by)) ? ['Revisa el punto decimal: está corrido.'] : [];
    }

    public function solution(array $secret): array
    {
        return ['text' => self::amountText($secret['answer'], $secret['unit'])];
    }

    /**
     * @param  array<string, mixed>  $clean
     * @return array{name: string, title: string, rows: non-empty-list<array{text: string, value: float}>}|null
     */
    private static function table(array $clean): ?array
    {
        if (($clean['table'] ?? null) === null) {
            return null;
        }
        $rows = array_map(fn (array $r): array => ['text' => self::text($r['text']), 'value' => (float) $r['value']], array_values($clean['table']['rows']));
        self::distinct(array_column($rows, 'text'), 'table.rows.%d.text', 'Esta fila está repetida.');
        if (in_array($clean['table']['name'], array_column($clean['variables'] ?? [], 'name'), true)) {
            self::fail('table.name', 'Esa letra ya está usada.');
        }

        /** @var non-empty-list<array{text: string, value: float}> $rows */
        return ['name' => $clean['table']['name'], 'title' => self::text($clean['table']['title']), 'rows' => $rows];
    }

    /**
     * Las otras unidades que valen, y cuántas de ellas hacen una de la correcta.
     *
     * @param  array<string, mixed>  $clean
     * @return list<array{unit: string, rate: float|string, times: float}>
     */
    private static function equal(array $clean, string $unit): array
    {
        $out = [];
        foreach (array_values($clean['equal'] ?? []) as $i => $row) {
            $other = self::text($row['unit']);
            $given = $row['rate'] ?? '';
            if ($given === '' && (Units::read($unit) === null || Units::read($other) === null || ! Units::same($unit, $other))) {
                self::fail("equal.$i.rate", "Escribe cuántos «{$other}» hay en 1 «{$unit}». Si es lo mismo escrito de otra forma, pon 1.");
            }
            $out[] = ['unit' => $other, 'rate' => $given === '' ? '' : (float) $given, 'times' => $given === '' ? Units::convert(1, $unit, $other) : (float) $given];
        }

        return $out;
    }

    /**
     * @param  list<array<string, float>>  $values
     */
    private static function written(string $at, string $text, array $values): void
    {
        $problem = Variants::problem($text, $values);
        if ($problem !== null) {
            self::fail(str_starts_with($at, 'unit') ? 'unit' : $at, $problem);
        }
    }

    /**
     * Cuántas de la unidad que escribió hacen una de la correcta. Null si no vale.
     *
     * @param  array<string, mixed>  $secret
     */
    private static function times(array $secret, string $unit): ?float
    {
        return Units::alike($unit, $secret['unit']) ? 1.0 : (array_find($secret['equal'], fn (array $e): bool => Units::alike($unit, $e['unit']))['times'] ?? null);
    }

    /**
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $given
     */
    private static function fits(float $expected, array $secret, array $given): bool
    {
        $times = self::times($secret, $given['unit']);

        return $times !== null && array_any(NumberText::readings($given['value']), fn (float $v): bool => abs($v / $times - $expected) <= self::allowed($expected, $secret));
    }
}
