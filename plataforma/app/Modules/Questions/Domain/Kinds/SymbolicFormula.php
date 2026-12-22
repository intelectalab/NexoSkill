<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Calculated;
use App\Modules\Questions\Domain\Ids;
use Random\Randomizer;

/** Fórmula: vale cualquier forma de escribir la misma expresión. */
final class SymbolicFormula implements Calculated
{
    use Common;
    use Formulas;
    use Varies;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            ...self::VARIABLE_RULES,
            'expected' => ['required', 'string', 'max:200'],
            'positive' => ['boolean'],
            'constant' => ['boolean'],
        ], [...self::VARIABLE_MESSAGES, 'expected.*' => 'Escribe la respuesta correcta.']);

        $varied = self::variants($clean, $ids);
        $letters = self::lettersOf($clean['expected'], array_column($varied['variables'], 'name'), 'expected');
        if (count($letters) > 5) {
            self::fail('expected', 'La respuesta admite hasta 5 letras distintas.');
        }
        $constant = (bool) ($clean['constant'] ?? false);
        if ($constant && in_array('C', $letters, true)) {
            self::fail('expected', 'Escríbela sin la «C»: ya marcaste que lleva la constante.');
        }

        return new Built(['letters' => $letters, 'constant' => $constant],
            ['expected' => trim($clean['expected']), 'letters' => $letters, 'positive' => (bool) ($clean['positive'] ?? false), 'constant' => $constant, ...$varied]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), 'expected' => $secret['expected'], 'positive' => $secret['positive'], 'constant' => $secret['constant']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['letters' => $prompt['letters'], 'constant' => $prompt['constant']];
    }

    public function toPrepare(array $secret): array
    {
        return ['expected' => ['prepare', ['expected' => $secret['expected'], 'letters' => $secret['letters'], 'values' => self::exactValues($secret), 'domain' => self::domain($secret)]]];
    }

    public function prepared(array $secret, array $results): array
    {
        foreach ($results['expected'] as $i => $answer) {
            $secret['variants'][$i]['answer'] = $answer;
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
        return ['' => ['check', ['given' => $response['text'], 'expected' => $secret['answer'], 'variables' => $secret['letters'],
            'domain' => self::domain($secret), 'plus_constant' => $secret['constant']]]];
    }

    public function checked(array $response, array $results): array
    {
        return [...$response, 'right' => $results[''] === true];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return $response['right'] ? 1 : 0;
    }

    public function solution(array $secret): array
    {
        return ['formula' => $secret['answer'].($secret['constant'] ? ' + C' : '')];
    }

    /** @param array<string, mixed> $secret */
    private static function domain(array $secret): string
    {
        return $secret['positive'] ? 'positive' : 'real';
    }
}
