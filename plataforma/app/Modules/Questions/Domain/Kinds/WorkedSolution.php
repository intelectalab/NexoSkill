<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Calculated;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Reviewed;
use App\Modules\Questions\Domain\Salvages;
use Random\Randomizer;

/** El desarrollo lo califica el docente con sus criterios. El resultado final, si lo pide, se comprueba solo. */
final class WorkedSolution implements Calculated, Explains, Reviewed, Salvages
{
    use Criteria;
    use Formulas;

    private const int MAX_LINES = 30;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'min_lines' => ['required', 'integer', 'between:1,20'],
            'final' => ['nullable', 'string', 'max:200'],
            ...self::CRITERIA_RULES,
            'model_answer' => ['nullable', 'string', 'max:5000'],
        ], ['min_lines.*' => 'Un número de 1 a 20.', 'final.*' => 'Admite hasta 200 letras.', ...self::CRITERIA_MESSAGES, 'model_answer.*' => 'El desarrollo modelo admite hasta 5000 letras.']);

        $final = self::text($clean['final'] ?? null);
        $letters = $final === '' ? [] : self::lettersOf($final, [], 'final');
        $criteria = self::criteria($clean, $ids);

        return new Built(['min_lines' => (int) $clean['min_lines'], 'final' => $final !== '', 'letters' => $letters, 'criteria' => $criteria],
            ['final' => $final, 'letters' => $letters, 'model_answer' => self::text($clean['model_answer'] ?? null)], maxPoints: array_sum(array_column($criteria, 'points')));
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['min_lines' => $prompt['min_lines'], 'final' => $secret['final'], 'criteria' => self::criteriaForm($prompt), 'model_answer' => $secret['model_answer']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['min_lines' => $prompt['min_lines'], 'final' => $prompt['final'], 'letters' => $prompt['letters'], 'criteria' => self::criteriaShown($prompt)];
    }

    public function toPrepare(array $secret): array
    {
        return $secret['final'] === '' ? [] : ['final' => ['prepare', ['expected' => $secret['final'], 'letters' => $secret['letters'], 'values' => [(object) []]]]];
    }

    public function prepared(array $secret, array $results): array
    {
        return $secret;
    }

    public function read(array $prompt, array $response): ?array
    {
        $lines = $response['lines'] ?? [];
        if (! is_array($lines) || ! array_is_list($lines) || count($lines) > self::MAX_LINES || array_any($lines, fn (mixed $l): bool => ! is_string($l) || mb_strlen($l) > 300)) {
            throw InvalidResponse::foreign();
        }
        $lines = array_values(array_filter(array_map(trim(...), $lines), fn (string $l): bool => $l !== ''));
        if ($lines === []) {
            return null;
        }
        if (count($lines) < $prompt['min_lines']) {
            throw new InvalidResponse("Escribe al menos {$prompt['min_lines']} líneas. Llevas ".count($lines).'.');
        }
        $final = $prompt['final'] ? self::readFormula($response, 'final') : null;
        if ($prompt['final'] && $final === null) {
            throw new InvalidResponse('Falta el resultado final.');
        }

        return ['lines' => $lines, 'final' => $final ?? ''];
    }

    public function toCheck(array $prompt, array $secret, array $response): array
    {
        return $response['final'] === '' ? [] : ['Resultado final' => ['check', ['given' => $response['final'], 'expected' => $secret['final'], 'variables' => $secret['letters']]]];
    }

    public function checked(array $response, array $results): array
    {
        return $results === [] ? $response : [...$response, 'right' => $results['Resultado final'] === true];
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        return isset($response['right']) ? [$response['right'] ? 'Tu resultado final es correcto.' : 'Tu resultado final no es el esperado.'] : [];
    }

    public function salvage(array $prompt, array $response): array
    {
        // El resultado final incompleto o mal escrito queda como una línea más, a la vista del docente
        $written = is_array($response['lines'] ?? null) ? $response['lines'] : [];
        $lines = array_values(array_filter([...$written, $response['final'] ?? ''], fn (mixed $l): bool => is_string($l) && trim($l) !== ''));
        $lines = array_map(fn (string $l): string => mb_substr($l, 0, 300), $lines);

        if (count($lines) > self::MAX_LINES) {
            $lines = [...array_slice($lines, 0, self::MAX_LINES - 1), mb_substr(implode(' · ', array_slice($lines, self::MAX_LINES - 1)), 0, 300)];
        }

        return [[...$prompt, 'min_lines' => 0, 'final' => false], ['lines' => $lines === [] ? ['—'] : $lines]];
    }

    public function solution(array $secret): array
    {
        return ['text' => $secret['model_answer'], 'formula' => $secret['final']];
    }
}
