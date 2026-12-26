<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Calculated;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use Random\Randomizer;

/** Resolver una ecuación línea por línea. Cada línea debe tener las mismas soluciones; se señala la primera que no. */
final class StepByStep implements Calculated, Explains
{
    use Common;
    use Formulas;
    use Varies;

    private const int MAX_LINES = 20;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            ...self::VARIABLE_RULES,
            'equation' => ['required', 'string', 'max:200'],
            'min_lines' => ['required', 'integer', 'between:1,10'],
        ], [...self::VARIABLE_MESSAGES, 'equation.*' => 'Escribe la ecuación.', 'min_lines.*' => 'Un número de 1 a 10.']);

        $varied = self::variants($clean, $ids);
        $sides = explode('=', $clean['equation']);
        if (count($sides) !== 2) {
            self::fail('equation', 'Una ecuación lleva un signo «=», como 3x + 4 = 19.');
        }
        $names = array_column($varied['variables'], 'name');
        $letters = array_values(array_unique([...self::lettersOf($sides[0], $names, 'equation'), ...self::lettersOf($sides[1], $names, 'equation')]));
        if (count($letters) !== 1 || strlen($letters[0]) !== 1) {
            self::fail('equation', $letters === [] ? 'Falta la incógnita, como x.' : 'Solo puede quedar una incógnita. Declara las demás letras como variables.');
        }

        return new Built(['letter' => $letters[0], 'min_lines' => (int) $clean['min_lines']], ['equation' => trim($clean['equation']), 'letter' => $letters[0], ...$varied]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), 'equation' => $secret['equation'], 'min_lines' => $prompt['min_lines']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['equation' => $secret['equation'], 'letter' => $prompt['letter'], 'min_lines' => $prompt['min_lines']];
    }

    public function toPrepare(array $secret): array
    {
        return ['equation' => ['prepare-steps', ['equation' => $secret['equation'], 'letter' => $secret['letter'], 'values' => self::exactValues($secret)]]];
    }

    public function prepared(array $secret, array $results): array
    {
        foreach ($results['equation'] as $i => $one) {
            $secret['variants'][$i] = [...$secret['variants'][$i], 'equation' => $one['equation'], 'solutions' => $one['solutions']];
        }

        return $secret;
    }

    public function read(array $prompt, array $response): ?array
    {
        $lines = $response['lines'] ?? [];
        if (! is_array($lines) || ! array_is_list($lines) || count($lines) > self::MAX_LINES) {
            throw InvalidResponse::foreign();
        }
        $lines = array_map(self::asLine(...), $lines);
        if (array_any($lines, fn (mixed $l): bool => ! is_string($l) || mb_strlen($l) > 200)) {
            throw InvalidResponse::foreign();
        }
        $lines = array_values(array_filter(array_map(trim(...), $lines), fn (string $l): bool => $l !== ''));
        if ($lines === []) {
            return null;
        }
        if (count($lines) < $prompt['min_lines']) {
            throw new InvalidResponse("Muestra tu procedimiento: al menos {$prompt['min_lines']} líneas. No gastaste el intento.");
        }

        return ['lines' => $lines];
    }

    public function toCheck(array $prompt, array $secret, array $response): array
    {
        return ['' => ['check-steps', ['lines' => $response['lines'], 'letter' => $secret['letter'], 'solutions' => $secret['solutions']]]];
    }

    public function checked(array $response, array $results): array
    {
        ['wrong' => $wrong, 'finished' => $finished] = $results[''];
        if ($wrong === null && ! $finished) {
            throw new InvalidResponse('Vas bien, pero falta terminar: la última línea dice cuánto vale la incógnita. No gastaste el intento.');
        }

        return [...$response, 'wrong' => $wrong];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return $response['wrong'] === null ? 1 : 0;
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        return $response['wrong'] === null ? [] : ['Hasta ahí ibas bien: el error está en la línea '.($response['wrong'] + 1).'. Ya no tiene la misma solución que la ecuación.'];
    }

    public function solution(array $secret): array
    {
        return ['letter' => $secret['letter'], 'solutions' => $secret['solutions']];
    }
}
