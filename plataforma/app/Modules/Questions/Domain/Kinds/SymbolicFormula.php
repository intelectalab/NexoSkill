<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Calculated;
use App\Modules\Questions\Domain\Equation;
use App\Modules\Questions\Domain\ErrorKey;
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
    use WrongRows;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            ...self::VARIABLE_RULES,
            'expected' => ['required', 'string', 'max:200'],
            'positive' => ['boolean'],
            'constant' => ['boolean'],
            ...self::COMPARED_RULES,
            'criterion' => ['nullable', 'in:equivalent,exact,equation'],
            ...self::WRONG_RULES,
        ], [...self::VARIABLE_MESSAGES, ...self::COMPARED_MESSAGES, ...self::WRONG_MESSAGES, 'expected.*' => 'Escribe la respuesta correcta.']);

        $varied = self::variants($clean, $ids);
        $own = self::changed($clean, self::COMPARED);
        if (isset($own['complex'])) {
            self::keepImaginary($varied['variables']);
        }
        $isEquation = ($own['criterion'] ?? '') === 'equation';
        $variables = array_column($varied['variables'], 'name');
        $letters = self::lettersIn($clean['expected'], $variables, $isEquation, isset($own['complex']));
        [$errors, $messages] = self::wrongRows($clean, array_column($varied['variants'], 'values'));
        foreach ($errors['errors'] ?? [] as $i => $text) {
            $more = array_diff(self::lettersIn($text, $variables, $isEquation, isset($own['complex']), "wrong.$i.formula"), $letters);
            if ($more !== [] && ($isEquation || in_array('C', $more, true))) {
                self::fail("wrong.$i.formula", $isEquation ? 'Usa las mismas letras que la ecuación correcta.' : 'Escríbela sin la «C».');
            }
            $letters = [...$letters, ...array_values($more)];
        }
        if (count($letters) > 5) {
            self::fail('expected', 'La respuesta admite hasta 5 letras distintas.');
        }
        $constant = (bool) ($clean['constant'] ?? false);
        if ($constant && in_array('C', $letters, true)) {
            self::fail('expected', 'Escríbela sin la «C»: ya marcaste que lleva la constante.');
        }

        $secret = ['expected' => trim($clean['expected']), 'letters' => $letters, 'positive' => (bool) ($clean['positive'] ?? false), 'constant' => $constant, ...$own, ...$errors, ...$varied];

        return new Built(['letters' => $letters, 'constant' => $constant, ...$own], $isEquation ? self::solvable($secret) : $secret, $messages);
    }

    /**
     * @param  list<string>  $variables
     * @return list<string>
     */
    private static function lettersIn(string $text, array $variables, bool $isEquation, bool $imaginary, string $field = 'expected'): array
    {
        if (! $isEquation) {
            return self::lettersOf($text, $variables, $field, $imaginary);
        }
        if ($imaginary) {
            self::fail('criterion', 'Las ecuaciones equivalentes se comparan con números reales. Quita «Con números complejos» o cambia el criterio.');
        }
        try {
            $sides = Equation::sides($text);
        } catch (FormulaError $e) {
            self::fail($field, $e->getMessage());
        }
        $letters = array_values(array_unique(array_merge(...array_map(fn (string $side): array => self::lettersOf($side, $variables, $field), $sides))));

        return $letters === [] ? self::fail($field, 'A la ecuación le falta una letra, como x.') : $letters;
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
            foreach ($secret['errors'] ?? [] as $n => $text) {
                $bad = Equation::read($text, $secret['letters'], $variant['values']);
                if (! $bad->hasSolutions($secret['letters'], $secret['positive'])) {
                    self::fail("wrong.$n.formula", 'Esa ecuación no tiene soluciones reales, o vale para cualquier número: no se podría comparar.');
                }
                if ($bad->isLike(Equation::read($secret['expected'], $secret['letters'], $variant['values']), $secret['letters'], $secret['positive'])) {
                    self::isRight("wrong.$n.formula", count($secret['variants']));
                }
            }
            $secret['variants'][$i]['answer'] = $variant['values'] === [] ? $secret['expected']
                : implode(' = ', array_map(fn (string $side): string => FormulaShape::of($side, $secret['letters'], $variant['values'])->text(), Equation::sides($secret['expected'])));
        }

        return $secret;
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), 'expected' => $secret['expected'], 'positive' => $secret['positive'], 'constant' => $secret['constant'],
            ...array_intersect_key($secret, self::COMPARED), ...self::wrongForm($secret, $feedback)];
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

        $data = ['expected' => $secret['expected'], 'letters' => $secret['letters'], 'values' => self::exactValues($secret), 'domain' => self::domain($secret), ...self::onPlane($secret)];

        return ['expected' => isset($secret['errors']) ? ['prepare-among', [...$data, 'wrong' => $secret['errors']]] : ['prepare', $data]];
    }

    public function prepared(array $secret, array $results): array
    {
        foreach ($results['expected'] ?? [] as $i => $answer) {
            // Con errores típicos vuelve también cada uno, ya con sus números
            $secret['variants'][$i] = [...$secret['variants'][$i], ...(is_array($answer) ? $answer : ['answer' => $answer])];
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
        if (self::asksEquation($secret)) {
            return [];
        }
        $data = ['given' => $response['text'], 'expected' => $secret['answer'], 'domain' => self::domain($secret), 'plus_constant' => $secret['constant'], ...self::onPlane($secret)];

        return ['' => isset($secret['errors']) ? ['check-among', [...$data, 'wrong' => $secret['wrong'], 'letters' => $secret['letters']]] : ['check', [...$data, 'variables' => $secret['letters']]]];
    }

    public function checked(array $response, array $results): array
    {
        $said = $results[''] ?? null;

        return [...$response, 'right' => is_array($said) ? $said['right'] === true : $said === true, ...(is_int($said['error'] ?? null) ? ['error' => $said['error']] : [])];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        if (self::asksEquation($secret)) {
            return Equation::read($secret['expected'], $secret['letters'], $secret['values'])->isLike(Equation::read($response['text'], $secret['letters']), $secret['letters'], $secret['positive']) ? 1 : 0;
        }

        return $response['right'] && self::hasForm($secret, $response) ? 1 : 0;
    }

    public function mistakes(array $secret, array $response): array
    {
        if (! self::asksEquation($secret)) {
            return isset($response['error']) ? [ErrorKey::of($response['error'])] : [];
        }
        $given = Equation::read($response['text'], $secret['letters']);
        $is = fn (string $text): bool => Equation::read($text, $secret['letters'], $secret['values'])->isLike($given, $secret['letters'], $secret['positive']);

        return $is($secret['expected']) ? [] : self::firstWrong($secret, $is);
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
