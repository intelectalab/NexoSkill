<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Calculated;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Ids;
use Random\Randomizer;

/** Fórmula con varias letras: escribirla con los símbolos del problema. */
final class LetterFormula implements Calculated, Explains
{
    use Common, TypicalErrors {
        TypicalErrors::mistakes insteadof Common;
        TypicalErrors::grade as private gradeValue;
    }
    use Compared;
    use Formulas;
    use Varies;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [...self::VARIABLE_RULES, ...self::ERROR_RULES, ...self::COMPARED_RULES, 'expected' => ['required', 'string', 'max:200']],
            [...self::VARIABLE_MESSAGES, ...self::ERROR_MESSAGES, ...self::COMPARED_MESSAGES, 'expected.*' => 'Escribe la fórmula correcta.']);
        $varied = self::variants($clean, $ids);
        $own = self::changed($clean, self::COMPARED);
        if (isset($own['complex'])) {
            self::keepImaginary($varied['variables']);
        }
        [$letters, $errors, $messages] = self::errors($clean, array_column($varied['variables'], 'name'), isset($own['complex']));
        if (count($letters) < 2 || count($letters) > 8) {
            self::fail('expected', 'Usa de 2 a 8 letras distintas. Con una sola, sirve el tipo «Fórmula».');
        }

        return new Built(['letters' => $letters, ...$own], ['expected' => trim($clean['expected']), 'letters' => $letters, 'errors' => $errors, 'positive' => (bool) ($clean['positive'] ?? false), ...$own, ...$varied], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), ...self::errorsForm($secret, $feedback), ...array_intersect_key($secret, self::COMPARED)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['letters' => $prompt['letters'], ...array_intersect_key($prompt, self::COMPARED)];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return self::inForm($secret, $response['text'], $secret['expected']) ? $this->gradeValue($prompt, $secret, $response) : 0;
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        return $response['right'] === true ? self::otherForm() : [];
    }

    public function solution(array $secret): array
    {
        // Como la escribió el docente: el servicio ordena las letras a su manera
        return ['formula' => $secret['values'] === [] ? $secret['expected'] : self::shaped($secret)];
    }
}
