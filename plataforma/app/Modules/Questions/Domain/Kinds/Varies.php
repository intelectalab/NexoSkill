<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Variants;

/** Los tipos que cambian de números con cada alumno. Va junto a Common. */
trait Varies
{
    private const array VARIABLE_RULES = [
        'variables' => ['nullable', 'array', 'list', 'max:6'],
        'variables.*.name' => ['required', 'string', 'regex:/^(?!e$|C$|r\d$)[A-Za-z]\d?$/', 'distinct:strict'],
        'variables.*.from' => ['required', 'numeric', 'between:-1000000,1000000'],
        'variables.*.to' => ['required', 'numeric', 'between:-1000000,1000000'],
        'variables.*.step' => ['required', 'numeric', 'between:0.0001,1000000'],
        'rules' => ['nullable', 'string', 'max:300'],
    ];

    private const array VARIABLE_MESSAGES = [
        'variables.*' => 'Declara hasta 6 variables.',
        'variables.*.name.distinct' => 'Esa letra ya está usada.',
        'variables.*.name.*' => 'Una letra, como a, b o k. No sirven «e», «C» ni «r1», que ya significan otra cosa.',
        'variables.*.from.*' => 'Escribe un número.',
        'variables.*.to.*' => 'Escribe un número.',
        'variables.*.step.*' => 'Escribe un número mayor que cero.',
        'rules.*' => 'Escribe hasta 300 letras.',
    ];

    /**
     * @param  array<string, mixed>  $clean
     * @param  list<array{name: string, from: float, to: float, step: float, values: non-empty-list<float>}>  $tables  las que toman su valor de una tabla
     * @return array{variables: list<array{name: string, from: float, to: float, step: float}>, rules: string, variants: non-empty-list<array{values: array<string, float>}>}
     */
    private static function variants(array $clean, Ids $ids, int $max = Variants::MAX, array $tables = []): array
    {
        $variables = array_map(fn (array $v): array => ['name' => $v['name'], 'from' => (float) $v['from'], 'to' => (float) $v['to'], 'step' => (float) $v['step']], array_values($clean['variables'] ?? []));
        foreach ($variables as $i => $v) {
            if ($v['to'] < $v['from']) {
                self::fail("variables.$i.to", 'Tiene que ser mayor que el primero.');
            }
            if (($v['to'] - $v['from']) / $v['step'] > 10000) {
                self::fail("variables.$i.step", 'Son demasiados valores: usa un paso más grande.');
            }
        }
        $rules = self::text($clean['rules'] ?? null);
        try {
            $rows = Variants::combine([...$variables, ...$tables], $rules, $ids, $max);
        } catch (FormulaError $e) {
            self::fail('rules', $e->getMessage());
        }
        if ($rows === []) {
            self::fail('rules', 'Ningún valor cumple esas condiciones.');
        }

        return ['variables' => $variables, 'rules' => $rules, 'variants' => array_map(fn (array $r): array => ['values' => $r], $rows)];
    }

    /**
     * @param  array<string, mixed>  $secret
     * @return array<string, mixed>
     */
    private static function variantsForm(array $secret): array
    {
        return ['variables' => $secret['variables'], 'rules' => $secret['rules']];
    }

    /**
     * Los valores como los espera el servicio de matemática.
     *
     * @param  array<string, mixed>  $secret
     * @return array<int, object>
     */
    private static function exactValues(array $secret): array
    {
        return array_map(fn (array $v): object => (object) array_map(Formula::show(...), $v['values']), $secret['variants']);
    }
}
