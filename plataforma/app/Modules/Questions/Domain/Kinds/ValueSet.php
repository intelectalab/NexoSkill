<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\ComplexText;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/**
 * Raíces y números complejos: uno o varios valores. Escribir de más resta.
 *
 * El orden no importa, salvo que el docente lo marque. Las repeticiones también las decide él; en las preguntas de antes de
 * que pudiera elegir, que no traen la opción, cuentan como siempre contaron.
 */
final class ValueSet implements Explains, Kind
{
    use Common;
    use Nearly;
    use Varies;

    private const array USUAL = ['ordered' => false, 'repeats' => true];

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            ...self::VARIABLE_RULES,
            'items' => ['required', 'array', 'list', 'min:1', 'max:6'],
            'items.*' => ['required', 'string', 'max:100'],
            'ordered' => ['boolean'],
            'repeats' => ['boolean'],
        ], [...self::VARIABLE_MESSAGES, 'items' => 'Escribe de 1 a 6 valores.', 'items.*' => 'Escribe este valor, como 3 o -1 + 2i.']);
        $varied = self::variants($clean, $ids);
        foreach ($varied['variables'] as $i => $v) {
            if (in_array($v['name'], ['i', 'j'], true)) {
                self::fail("variables.$i.name", 'Aquí «i» y «j» son la unidad imaginaria. Usa otra letra.');
            }
        }
        $items = array_map(trim(...), array_values($clean['items']));
        foreach ($varied['variants'] as $n => $variant) {
            $numbers = [];
            foreach ($items as $i => $text) {
                try {
                    $numbers[] = ComplexText::one($text, $variant['values']);
                } catch (FormulaError $e) {
                    self::fail("items.$i", $e->getMessage());
                }
            }
            $varied['variants'][$n]['numbers'] = $numbers;
        }

        $own = self::changed($clean, self::USUAL);

        // Al alumno solo se le dice lo que tiene que cuidar
        return new Built(array_filter(['ordered' => $own['ordered'] ?? false, 'repeats' => (bool) ($clean['repeats'] ?? false)]), [...$varied, 'items' => $items, ...$own]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), 'items' => $secret['items'], ...array_intersect_key($secret, self::USUAL)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return array_intersect_key($prompt, self::USUAL);
    }

    public function read(array $prompt, array $response): ?array
    {
        $text = $response['text'] ?? null;
        if ($text === null || (is_string($text) && trim($text) === '')) {
            return null;
        }
        if (! is_string($text) || mb_strlen($text) > 300) {
            throw InvalidResponse::foreign();
        }
        try {
            return ComplexText::list($text) === [] ? null : ['text' => trim($text)];
        } catch (FormulaError $e) {
            throw new InvalidResponse($e->getMessage().' Separa los valores con punto y coma. No gastaste el intento.');
        }
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        [$hits, $extra] = self::compare($secret, $response);

        return max(0, $hits - $extra) / count(self::counted($secret, $secret['numbers']));
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        [$hits, $extra] = self::compare($secret, $response);

        // Los mismos valores, en otro orden
        if (($secret['ordered'] ?? false) && self::compare(['ordered' => false] + $secret, $response) === [count(self::counted($secret, $secret['numbers'])), 0]) {
            return ['Los valores están bien. Revisa en qué orden van.'];
        }

        return match (true) {
            $hits === 0 => [],
            $extra > 0 => ['Hay algún valor que no corresponde.'],
            default => ['Falta algún valor.'],
        };
    }

    public function solution(array $secret): array
    {
        return ['text' => implode(' ; ', array_map(ComplexText::show(...), $secret['numbers']))];
    }

    /**
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $response
     * @return array{int, int} aciertos y sobrantes
     */
    private static function compare(array $secret, array $response): array
    {
        $left = self::counted($secret, $secret['numbers']);
        $given = self::counted($secret, ComplexText::list($response['text']));
        $all = count($left);
        foreach ($given as $place => $number) {
            $at = ($secret['ordered'] ?? false) ? (isset($left[$place]) && self::same($left[$place], $number) ? $place : null)
                : array_find_key($left, fn (array $n): bool => self::same($n, $number));
            if ($at !== null) {
                unset($left[$at]);
            }
        }
        $hits = $all - count($left);

        // En orden, cambiar dos de sitio ya cuesta esos dos lugares: solo sobra lo que pasa de la cantidad
        return [$hits, ($secret['ordered'] ?? false) ? max(0, count($given) - $all) : count($given) - $hits];
    }

    /**
     * Si las repeticiones no importan, cada valor se cuenta una vez.
     *
     * @param  array<string, mixed>  $secret
     * @param  list<array{float, float}>  $numbers
     * @return list<array{float, float}>
     */
    private static function counted(array $secret, array $numbers): array
    {
        if ($secret['repeats'] ?? true) {
            return $numbers;
        }
        $out = [];
        foreach ($numbers as $number) {
            if (! array_any($out, fn (array $n): bool => self::same($n, $number))) {
                $out[] = $number;
            }
        }

        return $out;
    }

    /**
     * @param  array{float, float}  $expected
     * @param  array{float, float}  $given
     */
    private static function same(array $expected, array $given): bool
    {
        return self::nearly($expected[0], $given[0]) && self::nearly($expected[1], $given[1]);
    }
}
