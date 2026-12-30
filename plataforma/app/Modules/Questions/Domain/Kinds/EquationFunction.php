<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Alike;
use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Calculated;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Ids;
use Random\Randomizer;

/** Función que cumple una ecuación diferencial: se reemplaza y se comprueba. No hay una sola respuesta. */
final class EquationFunction implements Calculated, Explains
{
    use Common;
    use Formulas;
    use Placed;
    use WrongRows;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'function' => ['required', 'string', 'regex:/^(?!e$|i$)[A-Za-z]$/'],
            'letters' => ['required', 'array', 'list', 'min:1', 'max:2'],
            'letters.*' => ['required', 'string', 'regex:/^(?!e$)[a-zA-Z]$/', 'distinct:strict'],
            'equation' => ['required', 'string', 'max:200', 'regex:/^[^=]+=[^=]+$/'],
            'conditions' => ['nullable', 'array', 'list', 'max:4'],
            'conditions.*' => ['required', 'string', 'max:200'],
            'constants' => ['nullable', 'array', 'list', 'max:4'],
            'constants.*' => ['required', 'string', 'regex:/^(?!e$)[A-Za-z]\d?$/', 'distinct:strict'],
            'expected' => ['required', 'string', 'max:200'],
            ...self::FIELD_RULES,
            ...self::WRONG_RULES,
        ], [...self::FIELD_MESSAGES, ...self::WRONG_MESSAGES, 'function.*' => 'Una letra, como y o u.', 'letters' => 'Una o dos letras, como x o x, t.', 'letters.*' => 'Una o dos letras distintas, como x o x, t.', 'equation.*' => 'Escríbela con un signo «=», como y\' - 3*y = 0.',
            'conditions' => 'Admite hasta 4.', 'conditions.*' => 'Escribe la condición, como y(0) = 1.', 'constants' => 'Admite hasta 4 constantes.', 'constants.*' => 'Una letra, como c o a0.', 'expected.*' => 'Escribe una respuesta que cumpla.']);
        $own = ['function' => $clean['function'], 'letters' => array_values($clean['letters']), 'equation' => trim($clean['equation']),
            'conditions' => array_map(trim(...), array_values($clean['conditions'] ?? [])), 'constants' => array_values($clean['constants'] ?? [])];
        $all = [$own['function'], ...$own['letters'], ...$own['constants']];
        if (count(array_unique($all)) !== count($all)) {
            self::fail('letters', 'La función, sus letras y las constantes usan letras distintas.');
        }

        [$errors, $messages] = self::wrongRows($clean, [[]]);

        return new Built([...$own, ...self::changed($clean, self::USUAL_FIELD)], [...$own, ...$errors, 'expected' => trim($clean['expected'])], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...array_diff_key($prompt, ['stem' => true]), 'expected' => $secret['expected'], ...self::wrongForm($secret, $feedback)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['function' => $prompt['function'], 'letters' => $prompt['letters'], 'equation' => $prompt['equation'], 'conditions' => $prompt['conditions'], 'constants' => $prompt['constants'], ...array_intersect_key($prompt, self::USUAL_FIELD)];
    }

    public function toPrepare(array $secret): array
    {
        $jobs = ['expected' => self::job($secret, $secret['expected'])];
        foreach ($secret['errors'] ?? [] as $i => $text) {
            $jobs["wrong.$i.formula"] = self::job($secret, $text);
        }

        return $jobs;
    }

    public function prepared(array $secret, array $results): array
    {
        $result = $results['expected'];
        if ($result['code'] !== 'OK') {
            self::fail('expected', self::why($secret, $result));
        }
        // Aquí vale cualquier función que cumpla: un error típico no puede cumplir
        foreach ($secret['errors'] ?? [] as $i => $_) {
            if ($results["wrong.$i.formula"]['code'] === 'OK') {
                self::fail("wrong.$i.formula", 'Esta función sí cumple: vale como respuesta correcta.');
            }
        }

        return $secret;
    }

    public function read(array $prompt, array $response): ?array
    {
        $text = self::readFormula($response);

        return $text === null ? null : ['text' => $text];
    }

    public function toCheck(array $prompt, array $secret, array $response): array
    {
        return ['' => self::job($secret, $response['text'])];
    }

    public function checked(array $response, array $results): array
    {
        return [...$response, ...$results['']];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return (float) $response['fraction'];
    }

    public function mistakes(array $secret, array $response): array
    {
        $bare = fn (string $text): string => (string) preg_replace('/^.*=/s', '', $text);

        return $response['fraction'] >= 1 ? [] : self::firstWrong($secret, fn (string $text): bool => Alike::everywhere($bare($response['text']), $bare($text), array_values([...$secret['letters'], ...$secret['constants']])));
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        return [self::why($secret, $response)];
    }

    public function solution(array $secret): array
    {
        return ['formula' => (string) preg_replace('/^[^=]*=/', '', $secret['expected'])];
    }

    /**
     * @param  array<string, mixed>  $secret
     * @return array{string, array<string, mixed>}
     */
    private static function job(array $secret, string $given): array
    {
        return ['check-function', ['given' => $given, 'fn' => $secret['function'], 'independent' => $secret['letters'], 'equation' => $secret['equation'], 'conditions' => $secret['conditions'], 'constants' => $secret['constants']]];
    }

    /**
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $result
     */
    private static function why(array $secret, array $result): string
    {
        return match ($result['code']) {
            'CONDITION' => "Cumple la ecuación, pero no la condición {$secret['conditions'][$result['condition']]}.",
            'CONSTANT' => 'Cumple la ecuación, pero le falta una constante: '.implode(', ', $secret['constants']).'.',
            default => 'No cumple la ecuación: derívala y reemplázala para comprobar.',
        };
    }
}
