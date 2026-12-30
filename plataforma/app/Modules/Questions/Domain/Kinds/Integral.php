<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Calculated;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Ids;
use Random\Randomizer;

/** Integral con constante. Al guardarla se deriva la respuesta para comprobar que sale lo que se integra. */
final class Integral implements Calculated, Explains
{
    use Common, TypicalErrors {
        TypicalErrors::mistakes insteadof Common;
    }
    use Formulas;
    use Placed;
    use Varies;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [...self::VARIABLE_RULES, ...self::ERROR_RULES, ...self::FIELD_RULES, 'letter' => ['required', 'string', 'regex:/^(?!e$|C$)[A-Za-z]$/'],
            'integrand' => ['required', 'string', 'max:200'], 'expected' => ['required', 'string', 'max:200']],
            [...self::VARIABLE_MESSAGES, ...self::ERROR_MESSAGES, ...self::FIELD_MESSAGES, 'letter.*' => 'Una letra, como x o t.', 'integrand.*' => 'Escribe lo que se integra.', 'expected.*' => 'Escribe la respuesta, sin la C.']);
        $varied = self::variants($clean, $ids);
        $variables = array_column($varied['variables'], 'name');
        if (in_array($clean['letter'], $variables, true)) {
            self::fail('letter', 'Esa letra ya es una de tus variables.');
        }
        [$letters, $errors, $messages] = self::errors($clean, $variables);
        $letters = array_values(array_unique([$clean['letter'], ...self::lettersOf($clean['integrand'], $variables, 'integrand'), ...$letters]));
        if (in_array('C', $letters, true)) {
            self::fail('expected', 'Escríbela sin la «C»: el sistema ya la pide.');
        }
        if (count($letters) > 5) {
            self::fail('expected', 'Admite hasta 5 letras distintas.');
        }

        return new Built(['letters' => $letters, 'letter' => $clean['letter'], ...self::changed($clean, self::USUAL_FIELD)], ['inside' => trim($clean['integrand']), 'letter' => $clean['letter'], 'expected' => trim($clean['expected']),
            'letters' => $letters, 'errors' => $errors, 'positive' => (bool) ($clean['positive'] ?? false), ...$varied], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), 'integrand' => $secret['inside'], 'letter' => $secret['letter'], ...self::errorsForm($secret, $feedback), ...array_intersect_key($prompt, self::USUAL_FIELD)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['integrand' => $secret['integrand'], 'letter' => $prompt['letter'], 'letters' => $prompt['letters'], ...array_intersect_key($prompt, self::USUAL_FIELD)];
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        return $response['constant'] === true ? ['Vas bien, pero falta algo: al derivar, una constante desaparece. ¿Qué le falta a tu respuesta?'] : [];
    }

    public function solution(array $secret): array
    {
        return ['formula' => $secret['answer'].' + C'];
    }
}
