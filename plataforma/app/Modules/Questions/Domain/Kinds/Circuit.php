<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Alike;
use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Calculated;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Units;
use App\Modules\Questions\Domain\Variants;
use Random\Randomizer;

/**
 * Un circuito dibujado y sus incisos. Las respuestas las calcula el servicio al guardar, de la misma lista
 * con que se dibuja: el dibujo no puede contradecir a la respuesta. Un inciso vacío no anula los demás.
 *
 * Un inciso «own» lleva su propia fórmula, y puede usar los resultados anteriores: r1, r2…
 */
final class Circuit implements Calculated, Explains
{
    use Amounts;
    use Common;
    use Formulas;
    use PartMistakes;
    use Varies;
    use WrongRows;

    /** Cada versión se resuelve entera: con más, publicar tardaría demasiado. */
    private const int MAX_VARIANTS = 30;

    private const int COLUMNS = 8;

    private const int ROWS = 6;

    /** Con qué unidades se escribe cada elemento; la primera es la del cálculo. Las fuentes dependientes llevan su factor. */
    private const array UNITS = ['R' => ['Ω', 'kΩ', 'MΩ'], 'L' => ['H', 'mH'], 'C' => ['F', 'mF', 'µF'], 'V' => ['V', 'mV', 'kV'], 'I' => ['A', 'mA'],
        'VV' => [''], 'VI' => [''], 'IV' => [''], 'II' => [''], 'K' => [''], 'W' => ['']];

    private const array ASKS = ['v' => 'V', 'i' => 'A', 'p' => 'W', 'vt' => 'V', 'it' => 'A', 'vth' => 'V', 'rth' => 'Ω', 'pmax' => 'W', 'own' => ''];

    public function build(array $content, Ids $ids): Built
    {
        [$x, $y] = [['required', 'integer', 'between:0,'.(self::COLUMNS - 1)], ['required', 'integer', 'between:0,'.(self::ROWS - 1)]];
        $points = fn (string $at): array => [$at => ['required', 'array', 'list', 'size:2'], "$at.0" => $x, "$at.1" => $y];
        $clean = self::check($content, [
            ...self::VARIABLE_RULES,
            'elements' => ['required', 'array', 'list', 'min:2', 'max:40'],
            'elements.*.type' => ['required', 'in:'.implode(',', array_keys(self::UNITS))],
            'elements.*.name' => ['nullable', 'string', 'regex:/^[A-Za-z][A-Za-z0-9]{0,4}$/'],
            ...$points('elements.*.from'), ...$points('elements.*.to'),
            'elements.*.value' => ['nullable', 'string', 'max:60'],
            'elements.*.unit' => ['nullable', 'string', 'max:3'],
            'elements.*.control' => ['nullable', 'string', 'max:5'],
            'terminals' => ['nullable', 'array', 'list', 'size:2'],
            'terminals.*' => ['array', 'list', 'size:2'], 'terminals.*.0' => $x, 'terminals.*.1' => $y,
            'parts' => ['required', 'array', 'list', 'min:1', 'max:8'],
            'parts.*.ask' => ['required', 'in:'.implode(',', array_keys(self::ASKS))],
            'parts.*.text' => ['required', 'string', 'max:300'],
            'parts.*.element' => ['nullable', 'string', 'max:5'],
            'parts.*.formula' => ['nullable', 'string', 'max:200'],
            'parts.*.unit' => ['nullable', 'string', 'max:30'],
            'parts.*.show_unit' => ['boolean'],
            'parts.*.tolerance' => ['nullable', 'numeric', 'between:0,1000000000'],
            'parts.*.tolerance_type' => ['nullable', 'in:absolute,percent'],
            'parts.*.points' => ['required', 'integer', 'between:1,20'],
            ...self::inside('parts.*.', self::WRONG_RULES),
        ], [...self::VARIABLE_MESSAGES, ...self::inside('parts.*.', self::WRONG_MESSAGES),
            'elements.*.name.*' => 'Una letra y hasta 4 letras o números más, como R1.', 'elements.*.value.*' => 'Escribe el valor.', 'elements.*' => 'Dibuja de 2 a 40 elementos.',
            'terminals.*' => 'Coloca los dos bornes.',
            'parts.*.text.*' => 'Escribe qué se pide.', 'parts.*.tolerance.*' => 'Escribe el margen con un número, sin signo menos.', 'parts.*.tolerance_type.*' => 'Elige cómo se mide el margen.', 'parts.*.points.*' => 'De 1 a 20 puntos.', 'parts.*' => 'Escribe de 1 a 8 incisos.',
        ]);

        $varied = self::variants($clean, $ids, self::MAX_VARIANTS);
        $names = array_column($varied['variables'], 'name');
        $rows = array_column($varied['variants'], 'values');
        [$elements, $drawn, $solved] = self::elements(array_values($clean['elements']), $names, $rows);

        $terminals = $clean['terminals'] ?? null;
        $terminals = $terminals === null ? null : array_map(fn (array $p): array => array_map(intval(...), array_values($p)), array_values($terminals));
        $nodes = self::nodes($elements);
        if ($terminals !== null && (self::node($nodes, $terminals[0]) === null || self::node($nodes, $terminals[1]) === null)) {
            self::fail('terminals', 'Los bornes van sobre un punto del circuito.');
        }

        [$shown, $hidden, $messages] = [[], [], []];
        foreach (array_values($clean['parts']) as $i => $part) {
            $known = [...$names, ...self::earlier($hidden)];
            [$seen, $rules] = self::part($part, $i, $ids, $elements, $terminals, $known, $rows);
            [$errors, $said] = self::wrongRows($part, $rows, "parts.$i.", $seen['id']);
            foreach ($errors['errors'] ?? [] as $n => $text) {
                // Como la fórmula propia: su valor se compara después de resolver el circuito
                self::results("0*($text)+1", $seen['wave'] ? [...$names, 't'] : $known, [], "parts.$i.wrong.$n.formula");
            }
            $messages = [...$messages, ...$said];
            [$shown[], $hidden[]] = [$seen, [...$rules, ...$errors]];
        }
        if ($messages !== []) {
            $hidden = array_map(fn (array $h, array $s): array => [...$h, 'id' => $s['id']], $hidden, $shown);
        }
        foreach ($varied['variants'] as $n => $variant) {
            $varied['variants'][$n]['circuit'] = array_map(fn (array $e): array => $e[$n], $solved);
        }

        return new Built(['elements' => $drawn, 'terminals' => $terminals, 'parts' => $shown],
            ['elements' => $elements, 'parts' => $hidden, 'ports' => $terminals === null ? null : array_map(fn (array $p): ?string => self::node($nodes, $p), $terminals), ...$varied], $messages,
            maxPoints: array_sum(array_column($shown, 'points')));
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), 'elements' => $secret['elements'], 'terminals' => $prompt['terminals'],
            'parts' => array_map(fn (array $p, array $s): array => ['ask' => $s['ask'], 'text' => $p['text'], 'element' => $s['element'], 'formula' => $s['formula'], 'unit' => $s['unit'],
                'show_unit' => $p['unit'] !== 'write', ...self::marginForm($s), 'points' => $p['points'], ...self::wrongForm($s, $feedback, $p['id'])], $prompt['parts'], $secret['parts'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['elements' => $prompt['elements'], 'terminals' => $prompt['terminals'], 'parts' => $prompt['parts']];
    }

    public function toPrepare(array $secret): array
    {
        [$a, $b] = $secret['ports'] ?? ['', ''];
        $queries = [];
        foreach ($secret['parts'] as $part) {
            if ($part['ask'] !== 'own') {
                $queries[] = in_array($part['ask'], ['vth', 'rth', 'pmax'], true) ? ['kind' => $part['ask'], 'a' => $a, 'b' => $b] : ['kind' => $part['ask'], 'element' => $part['element']];
            }
        }

        return ['elements' => ['circuit', ['variants' => array_column($secret['variants'], 'circuit'), 'queries' => $queries]]];
    }

    public function prepared(array $secret, array $results): array
    {
        $good = [];
        $why = '';
        foreach ($results['elements'] as $n => $result) {
            ['values' => $values] = $secret['variants'][$n];
            $answers = isset($result['answers']) ? self::complete($secret['parts'], $result['answers'], $values) : null;
            if ($answers === null) {
                $why = $result['error'] ?? 'Un resultado sale cero o no se puede calcular.';
            } else {
                $good[] = ['values' => $values, 'answers' => $answers];
            }
        }
        $all = count($secret['variants']);
        if (count($good) * 2 < $all) {
            self::fail('elements', $all === 1 ? 'No se puede resolver: '.lcfirst($why)
                : ($all - count($good))." de las $all combinaciones de valores no sirven. ".ucfirst($why).' Cambia los valores o agrega una condición.');
        }
        self::keepWrongParts($secret['parts'], $good);
        $secret['variants'] = $good;

        return $secret;
    }

    public function read(array $prompt, array $response): ?array
    {
        $given = $response['parts'] ?? [];
        if (! is_array($given) || array_diff(array_keys($given), self::idsOf($prompt['parts'])) !== []) {
            throw InvalidResponse::foreign();
        }
        $out = [];
        foreach ($prompt['parts'] as $i => $part) {
            $raw = $given[$part['id']] ?? null;
            if ($raw !== null && ! is_array($raw)) {
                throw InvalidResponse::foreign();
            }
            try {
                $text = $part['wave'] ? self::readFormula($raw ?? []) : null;
                $one = $part['wave'] ? ($text === null ? null : ['text' => $text]) : self::readAmount($part, $raw);
            } catch (InvalidResponse $e) {
                throw new InvalidResponse('Inciso '.self::letter($i).": {$e->getMessage()}");
            }
            if ($one !== null) {
                $out[$part['id']] = $one;
            }
        }

        return $out === [] ? null : ['parts' => $out];
    }

    public function toCheck(array $prompt, array $secret, array $response): array
    {
        $jobs = [];
        foreach ($prompt['parts'] as $i => $part) {
            if ($part['wave'] && isset($response['parts'][$part['id']])) {
                $jobs['Inciso '.self::letter($i)] = ['check-wave', ['given' => $response['parts'][$part['id']]['text'],
                    'expected' => $secret['answers'][$i]['text'], 'horizon' => $secret['answers'][$i]['horizon']]];
            }
        }

        return $jobs;
    }

    public function checked(array $response, array $results): array
    {
        return [...$response, 'waves' => array_map(fn (mixed $right): bool => $right === true, $results)];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $points = array_column($prompt['parts'], 'points');

        return array_sum(array_map(fn (float $score, int $points): float => $score * $points, $this->scores($prompt, $secret, $response), $points)) / array_sum($points);
    }

    public function mistakes(array $secret, array $response): array
    {
        // Sin errores típicos no se guardó de quién es cada inciso
        if (! isset($secret['parts'][0]['id'])) {
            return [];
        }
        $parts = array_map(fn (array $p): array => ['id' => $p['id'], 'wave' => self::isWave($p)], $secret['parts']);

        return self::partMistakes($secret['parts'], $secret['answers'], $secret['values'], $response['parts'], $this->scores(['parts' => $parts], $secret, $response));
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        $scores = $this->scores($prompt, $secret, $response);
        $wrong = array_map(self::letter(...), array_keys($scores, 0.0, true));
        $carried = array_map(self::letter(...), array_keys($scores, 0.5, true));

        return [
            ...($wrong === [] ? [] : ['Revisa '.(count($wrong) === 1 ? 'el inciso ' : 'los incisos ').self::enumerate($wrong).'.']),
            ...($carried === [] ? [] : ['Procediste bien con un valor anterior errado en '.(count($carried) === 1 ? 'el inciso ' : 'los incisos ').self::enumerate($carried).'.']),
        ];
    }

    public function solution(array $secret): array
    {
        return ['parts' => array_map(fn (array $p, mixed $a): array => is_array($a)
            ? ['formula' => ($p['ask'] === 'vt' ? 'v' : 'i').'(t) = '.$a['shown'], 'unit' => $p['unit']] : ['text' => self::amountText((float) $a, $p['unit'])], $secret['parts'], $secret['answers'])];
    }

    /**
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $response
     * @return list<float> 1, 0.5 o 0 por inciso
     */
    private function scores(array $prompt, array $secret, array $response): array
    {
        $names = [...array_map(strval(...), array_keys($secret['values'])), ...self::earlier($secret['parts'])];
        $own = $secret['values'];
        $out = [];
        foreach ($prompt['parts'] as $i => $part) {
            [$rules, $given, $answer] = [$secret['parts'][$i], $response['parts'][$part['id']] ?? null, $secret['answers'][$i]];
            if ($part['wave']) {
                $out[] = ($response['waves']['Inciso '.self::letter($i)] ?? false) ? 1.0 : 0.0;

                continue;
            }
            $follows = $given === null || $rules['ask'] !== 'own' ? null : Formula::parse($rules['formula'], $names)->value($own);
            $out[] = match (true) {
                $given === null => 0.0,
                self::amountRight((float) $answer, $rules, $given) => 1.0,
                $follows !== null && self::amountRight($follows, $rules, $given) => 0.5,
                default => 0.0,
            };
            $own['r'.($i + 1)] = $given === null ? NAN : self::amountsIn($rules['unit'], $given)[0];
        }

        return $out;
    }

    /**
     * Junta lo que calculó el servicio con las fórmulas propias. Null si algo no sirve para una pregunta.
     *
     * @param  list<array<string, mixed>>  $parts
     * @param  list<mixed>  $solved
     * @param  array<string, float>  $values
     * @return list<mixed>|null
     */
    private static function complete(array $parts, array $solved, array $values): ?array
    {
        $names = [...array_keys($values), ...self::earlier($parts)];
        $out = [];
        foreach ($parts as $i => $part) {
            $answer = $part['ask'] === 'own' ? Formula::parse($part['formula'], $names)->value($values) : array_shift($solved);
            if ($answer === null || (! is_array($answer) && abs($answer) < 1e-12) || (is_array($answer) && $answer['text'] === '0') || ($part['ask'] === 'rth' && $answer < 0)) {
                return null;
            }
            if (! is_array($answer)) {
                $values['r'.($i + 1)] = (float) $answer;
            }
            $out[] = $answer;
        }

        return $out;
    }

    /**
     * Ningún error típico puede valer lo mismo que su respuesta, en ninguna versión.
     *
     * @param  list<array<string, mixed>>  $parts
     * @param  list<array{values: array<string, float>, answers: list<mixed>}>  $variants
     */
    private static function keepWrongParts(array $parts, array $variants): void
    {
        foreach ($variants as ['values' => $values, 'answers' => $answers]) {
            $known = $values;
            foreach ($parts as $i => $part) {
                $answer = $answers[$i];
                foreach ($part['errors'] ?? [] as $n => $text) {
                    if (is_array($answer)) {
                        $isRight = Alike::inTime($text, $answer['text'], (float) $answer['horizon'], $values);
                    } else {
                        $value = self::wrongValue($text, $known) ?? self::fail("parts.$i.wrong.$n.formula", 'No se puede calcular con algunos valores.');
                        $isRight = abs($value - (float) $answer) <= self::allowed((float) $answer, $part);
                    }
                    if ($isRight) {
                        self::isRight("parts.$i.wrong.$n.formula", count($variants));
                    }
                }
                if (! is_array($answer)) {
                    $known['r'.($i + 1)] = (float) $answer;
                }
            }
        }
    }

    /** @param array<string, mixed> $part */
    private static function isWave(array $part): bool
    {
        return $part['ask'] === 'vt' || $part['ask'] === 'it';
    }

    /**
     * Los nombres con que un inciso puede usar los anteriores. Una función del tiempo no es un número.
     *
     * @param  list<array<string, mixed>>  $parts
     * @return list<string>
     */
    private static function earlier(array $parts): array
    {
        return array_map(fn (int $i): string => 'r'.($i + 1), array_keys(array_filter($parts, fn (array $p): bool => ! in_array($p['ask'], ['vt', 'it'], true))));
    }

    /**
     * @param  array<string, mixed>  $part
     * @param  list<array<string, mixed>>  $elements
     * @param  list<list<int>>|null  $terminals
     * @param  list<string>  $names
     * @param  list<array<string, float>>  $rows
     * @return array{array<string, mixed>, array<string, mixed>}
     */
    private static function part(array $part, int $i, Ids $ids, array $elements, ?array $terminals, array $names, array $rows): array
    {
        $ask = $part['ask'];
        $problem = Variants::problem($part['text'], $rows);
        if ($problem !== null) {
            self::fail("parts.$i.text", $problem);
        }
        $element = '';
        if (in_array($ask, ['v', 'i', 'p', 'vt', 'it'], true)) {
            $element = self::text($part['element'] ?? null);
            if (! in_array($element, array_column(array_filter($elements, fn (array $e): bool => $e['type'] !== 'W'), 'name'), true)) {
                self::fail("parts.$i.element", 'Elige de qué elemento.');
            }
        }
        if (in_array($ask, ['vth', 'rth', 'pmax'], true) && $terminals === null) {
            self::fail('terminals', 'Coloca los bornes a y b: un inciso los necesita.');
        }
        $formula = '';
        $unit = self::ASKS[$ask];
        if ($ask === 'own') {
            $formula = self::text($part['formula'] ?? null);
            // Aquí solo se revisa que esté bien escrita; su valor sale después de resolver el circuito
            self::results("0*($formula)+1", $names, [], "parts.$i.formula");
            $unit = self::text($part['unit'] ?? null);
            if ($unit !== '' && Units::read($unit) === null) {
                self::fail("parts.$i.unit", 'No conocemos esa unidad. Escríbela como m/s, kg o N·m.');
            }
        }
        $wave = self::isWave($part);

        return [
            ['id' => $ids->next(), 'text' => self::text($part['text']), 'points' => (int) $part['points'], 'wave' => $wave,
                'unit' => $unit === '' ? 'none' : ($wave || ($part['show_unit'] ?? true) ? 'shown' : 'write'), 'units' => $wave || ($part['show_unit'] ?? true) ? array_filter([$unit]) : []],
            ['ask' => $ask, 'element' => $element, 'formula' => $formula, 'unit' => $unit, ...self::margin($part, "parts.$i.")],
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $rows
     * @param  list<string>  $names
     * @param  list<array<string, float>>  $values
     * @return array{list<array<string, mixed>>, list<array<string, mixed>>, list<list<array<mixed>>>} como los guarda el docente, como se dibujan y como se calculan, por variante
     */
    private static function elements(array $rows, array $names, array $values): array
    {
        $elements = array_map(fn (array $e): array => ['type' => $e['type'], 'name' => $e['type'] === 'W' ? '' : self::text($e['name'] ?? null),
            'from' => array_map(intval(...), array_values($e['from'])), 'to' => array_map(intval(...), array_values($e['to'])),
            'value' => $e['type'] === 'W' ? '' : self::text($e['value'] ?? null), 'unit' => self::text($e['unit'] ?? null), 'control' => self::text($e['control'] ?? null)], $rows);
        $nodes = self::nodes($elements);
        $named = array_column(array_filter($elements, fn (array $e): bool => $e['type'] !== 'W'), null, 'name');
        [$drawn, $solved, $used] = [[], [], []];

        foreach ($elements as $i => $e) {
            if ($e['from'] === $e['to']) {
                self::fail("elements.$i.name", 'Sus dos extremos están en el mismo punto.');
            }
            if ($e['type'] === 'W') {
                $drawn[] = ['type' => 'W', 'name' => '', 'from' => $e['from'], 'to' => $e['to'], 'label' => ''];

                continue;
            }
            if ($e['name'] === '' || isset($used[$e['name']])) {
                self::fail("elements.$i.name", $e['name'] === '' ? 'Ponle un nombre, como R1.' : 'Ese nombre ya está usado.');
            }
            $used[$e['name']] = true;
            if (! in_array($e['unit'], self::UNITS[$e['type']], true)) {
                self::fail("elements.$i.unit", 'Elige la unidad.');
            }
            $control = null;
            $label = $e['value'];
            if ($e['type'] === 'K') {
                if (! in_array($e['value'], ['closes', 'opens'], true)) {
                    self::fail("elements.$i.value", 'Elige si se cierra o se abre.');
                }
                $amounts = array_map(fn (): array => $e['value'] === 'closes' ? [0, 1] : [1, 0], $values);
            } else {
                $results = self::results($e['value'], $names, $values, "elements.$i.value");
                if (in_array($e['type'], ['R', 'L', 'C'], true) && array_any($results, fn (float $v): bool => $v <= 0)) {
                    self::fail("elements.$i.value", 'Tiene que ser mayor que cero.');
                }
                $amounts = array_map(fn (float $v): string => $e['unit'] === '' ? Formula::show($v, 15) : Formula::show(Units::convert($v, $e['unit'], self::UNITS[$e['type']][0]), 12), $results);
                $label = trim(($names === [] ? Formula::show($results[0], 6) : '{'.$e['value'].'}').' '.$e['unit']);
            }
            if (in_array($e['type'], ['VV', 'VI', 'IV', 'II'], true)) {
                $by = $named[$e['control']] ?? null;
                if ($by === null) {
                    self::fail("elements.$i.control", 'Elige de qué elemento depende.');
                }
                $control = $e['type'][1] === 'V' ? [self::node($nodes, $by['from']), self::node($nodes, $by['to'])] : $e['control'];
                $label .= $e['type'][1] === 'V' ? " · v({$e['control']})" : " · i({$e['control']})";
            }
            $drawn[] = ['type' => $e['type'], 'name' => $e['name'], 'from' => $e['from'], 'to' => $e['to'], 'label' => $label];
            $solved[] = array_map(fn (mixed $v): array => [$e['type'], $e['name'], self::node($nodes, $e['from']), self::node($nodes, $e['to']), $v, ...($control === null ? [] : [$control])], $amounts);
        }
        if ($solved === []) {
            self::fail('elements', 'Falta dibujar los elementos: solo hay cables.');
        }

        return [$elements, $drawn, $solved];
    }

    /**
     * Los puntos unidos por cables son el mismo nodo. Un cable también conecta los puntos por donde pasa.
     *
     * @param  list<array<string, mixed>>  $elements
     * @return array<string, string> punto => nodo. El del primer elemento es la referencia, «0»
     */
    private static function nodes(array $elements): array
    {
        $key = fn (array $p): string => implode(',', $p);
        $points = [];
        foreach ($elements as $e) {
            $points[$key($e['from'])] = $e['from'];
            $points[$key($e['to'])] = $e['to'];
        }
        $node = array_combine(array_keys($points), array_keys($points));
        foreach ($elements as $e) {
            if ($e['type'] !== 'W') {
                continue;
            }
            [[$ax, $ay], [$bx, $by]] = [$e['from'], $e['to']];
            foreach ($points as $name => [$x, $y]) {
                $isOn = ($bx - $ax) * ($y - $ay) === ($by - $ay) * ($x - $ax) && $x >= min($ax, $bx) && $x <= max($ax, $bx) && $y >= min($ay, $by) && $y <= max($ay, $by);
                if ($isOn) {
                    [$old, $new] = [$node[$name], $node[$key($e['from'])]];
                    $node = array_map(fn (string $n): string => $n === $old ? $new : $n, $node);
                }
            }
        }
        $first = array_find($elements, fn (array $e): bool => $e['type'] !== 'W');
        $ground = $first === null ? '' : $node[$key($first['to'])];

        return array_map(fn (string $n): string => $n === $ground ? '0' : $n, $node);
    }

    /**
     * @param  array<string, string>  $nodes
     * @param  list<int>  $point
     */
    private static function node(array $nodes, array $point): ?string
    {
        return $nodes[implode(',', $point)] ?? null;
    }

    private static function letter(int $i): string
    {
        return chr(97 + $i);
    }
}
