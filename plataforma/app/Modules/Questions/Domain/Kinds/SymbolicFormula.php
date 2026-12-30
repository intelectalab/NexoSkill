<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Calculated;
use App\Modules\Questions\Domain\Equation;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\FormulaShape;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use Random\Randomizer;

/**
 * Fórmula: vale cualquier forma de escribir la misma expresión, salvo que el docente pida una (ver Compared).
 *
 * Con el criterio «equation» la respuesta es una ecuación y vale cualquiera con las mismas soluciones. Es el único tipo que
 * lo tiene: en «Paso a paso» ya se compara así cada línea, y en los demás la respuesta no es una ecuación.
 */
final class SymbolicFormula implements Calculated, Explains
{
    use Common;
    use Compared;
    use Formulas;
    use Varies;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            ...self::VARIABLE_RULES,
            'expected' => ['required', 'string', 'max:200'],
            'positive' => ['boolean'],
            'constant' => ['boolean'],
            ...self::COMPARED_RULES,
            'criterion' => ['nullable', 'in:equivalent,exact,equation'],
        ], [...self::VARIABLE_MESSAGES, ...self::COMPARED_MESSAGES, 'expected.*' => 'Escribe la respuesta correcta.']);

        $varied = self::variants($clean, $ids);
        $own = self::changed($clean, self::COMPARED);
        if (isset($own['complex'])) {
            self::keepImaginary($varied['variables']);
        }
        $isEquation = ($own['criterion'] ?? '') === 'equation';
        $letters = self::lettersIn($clean['expected'], array_column($varied['variables'], 'name'), $isEquation, isset($own['complex']));
        if (count($letters) > 5) {
            self::fail('expected', 'La respuesta admite hasta 5 letras distintas.');
        }
        $constant = (bool) ($clean['constant'] ?? false);
        if ($constant && in_array('C', $letters, true)) {
            self::fail('expected', 'Escríbela sin la «C»: ya marcaste que lleva la constante.');
        }

        $secret = ['expected' => trim($clean['expected']), 'letters' => $letters, 'positive' => (bool) ($clean['positive'] ?? false), 'constant' => $constant, ...$own, ...$varied];

        return new Built(['letters' => $letters, 'constant' => $constant, ...$own], $isEquation ? self::solvable($secret) : $secret);
    }

    /**
     * @param  list<string>  $variables
     * @return list<string>
     */
    private static function lettersIn(string $text, array $variables, bool $isEquation, bool $imaginary): array
    {
        if (! $isEquation) {
            return self::lettersOf($text, $variables, 'expected', $imaginary);
        }
        if ($imaginary) {
            self::fail('criterion', 'Las ecuaciones equivalentes se comparan con números reales. Quita «Con números complejos» o cambia el criterio.');
        }
        try {
            $sides = Equation::sides($text);
        } catch (FormulaError $e) {
            self::fail('expected', $e->getMessage());
        }
        $letters = array_values(array_unique(array_merge(...array_map(fn (string $side): array => self::lettersOf($side, $variables, 'expected'), $sides))));

        return $letters === [] ? self::fail('expected', 'A la ecuación le falta una letra, como x.') : $letters;
    }

    /**
     * Cada variante, con su ecuación ya escrita con sus números. Sin soluciones a la vista no habría qué comparar.
     *
     * @param  array<string, mixed>  $secret
     * @return array<string, mixed>
     */
    private static function solvable(array $secret): array
    {
        if ($secret['constant']) {
            self::fail('constant', 'Una ecuación no lleva + C.');
        }
        foreach ($secret['variants'] as $i => $variant) {
            if (! Equation::read($secret['expected'], $secret['letters'], $variant['values'])->hasSolutions($secret['letters'], $secret['positive'])) {
                self::fail('expected', 'Con '.($secret['variables'] === [] ? 'esos números' : 'algunos valores').' la ecuación no tiene soluciones reales, o vale para cualquier número: no se podría comparar.');
            }
            $secret['variants'][$i]['answer'] = $variant['values'] === [] ? $secret['expected']
                : implode(' = ', array_map(fn (string $side): string => FormulaShape::of($side, $secret['letters'], $variant['values'])->text(), Equation::sides($secret['expected'])));
        }

        return $secret;
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), 'expected' => $secret['expected'], 'positive' => $secret['positive'], 'constant' => $secret['constant'],
            ...array_intersect_key($secret, self::COMPARED)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['letters' => $prompt['letters'], 'constant' => $prompt['constant'], ...array_intersect_key($prompt, self::COMPARED)];
    }

    public function toPrepare(array $secret): array
    {
        if (self::asksEquation($secret)) {
            return [];
        }

        return ['expected' => ['prepare', ['expected' => $secret['expected'], 'letters' => $secret['letters'], 'values' => self::exactValues($secret), 'domain' => self::domain($secret), ...self::onPlane($secret)]]];
    }

    public function prepared(array $secret, array $results): array
    {
        foreach ($results['expected'] ?? [] as $i => $answer) {
            $secret['variants'][$i]['answer'] = $answer;
        }

        return $secret;
    }

    public function read(array $prompt, array $response): ?array
    {
        $text = self::readFormula($response);

        if ($text !== null && self::asksEquation($prompt)) {
            try {
                Equation::read($text, $prompt['letters']);
            } catch (FormulaError $e) {
                throw new InvalidResponse($e->getMessage().' No gastaste el intento.');
            }
        }

        return $text === null ? null : ['text' => $text];
    }

    public function toCheck(array $prompt, array $secret, array $response): array
    {
        return self::asksEquation($secret) ? [] : ['' => ['check', ['given' => $response['text'], 'expected' => $secret['answer'], 'variables' => $secret['letters'],
            'domain' => self::domain($secret), 'plus_constant' => $secret['constant'], ...self::onPlane($secret)]]];
    }

    public function checked(array $response, array $results): array
    {
        return [...$response, 'right' => ($results[''] ?? null) === true];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        if (self::asksEquation($secret)) {
            return Equation::read($secret['expected'], $secret['letters'], $secret['values'])->isLike(Equation::read($response['text'], $secret['letters']), $secret['letters'], $secret['positive']) ? 1 : 0;
        }

        return $response['right'] && self::hasForm($secret, $response) ? 1 : 0;
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        return match (true) {
            self::asksEquation($secret) => ['Tu ecuación no tiene las mismas soluciones que la correcta.'],
            $response['right'] && ! self::hasForm($secret, $response) => self::otherForm(),
            default => [],
        };
    }

    public function solution(array $secret): array
    {
        return ['formula' => self::shaped($secret).($secret['constant'] ? ' + C' : '')];
    }

    /** @param array<string, mixed> $from  lo visible o lo secreto: en los dos está el criterio */
    private static function asksEquation(array $from): bool
    {
        return ($from['criterion'] ?? '') === 'equation';
    }

    /**
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $response
     */
    private static function hasForm(array $secret, array $response): bool
    {
        return self::inForm($secret, $response['text'], $secret['expected'].($secret['constant'] ? ' + C' : ''), $secret['constant'] ? ['C'] : []);
    }

    /** @param array<string, mixed> $secret */
    private static function domain(array $secret): string
    {
        return $secret['positive'] ? 'positive' : 'real';
    }
}
