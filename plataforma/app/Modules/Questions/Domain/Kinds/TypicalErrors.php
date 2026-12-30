<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

/** Una fórmula que se corrige junto con sus errores típicos: si cae en uno, se le dice cuál. Va junto a Common y Formulas. */
trait TypicalErrors
{
    private const array ERROR_RULES = [
        'wrong' => ['nullable', 'array', 'list', 'max:5'],
        'wrong.*.formula' => ['required', 'string', 'max:200'],
        'wrong.*.message' => ['required', 'string', 'max:500'],
        'positive' => ['boolean'],
    ];

    private const array ERROR_MESSAGES = [
        'wrong.*' => 'Agrega hasta 5 errores.',
        'wrong.*.formula.*' => 'Escribe la respuesta equivocada.',
        'wrong.*.message.*' => 'Escribe qué hizo mal, de hasta 500 letras.',
    ];

    /**
     * @param  array<string, mixed>  $clean
     * @param  list<string>  $variables
     * @return array{list<string>, list<string>, array<string, string>} letras, fórmulas equivocadas y mensajes
     */
    private static function errors(array $clean, array $variables, bool $imaginary = false): array
    {
        $letters = self::lettersOf($clean['expected'], $variables, 'expected', $imaginary);
        [$formulas, $messages] = [[], []];
        foreach (array_values($clean['wrong'] ?? []) as $i => $row) {
            $letters = [...$letters, ...self::lettersOf($row['formula'], $variables, "wrong.$i.formula", $imaginary)];
            $formulas[] = trim($row['formula']);
            $messages["e$i"] = self::text($row['message']);
        }
        $letters = array_values(array_unique($letters));
        sort($letters);

        return [$letters, $formulas, $messages];
    }

    /**
     * @param  array<string, mixed>  $secret
     * @param  array<string, string>  $feedback
     * @return array<string, mixed>
     */
    private static function errorsForm(array $secret, array $feedback): array
    {
        return ['expected' => $secret['expected'], 'positive' => $secret['positive'],
            'wrong' => array_map(fn (int|string $i): array => ['formula' => $secret['errors'][$i], 'message' => $feedback["e$i"] ?? ''], array_keys($secret['errors']))];
    }

    public function toPrepare(array $secret): array
    {
        return ['expected' => ['prepare-among', ['expected' => $secret['expected'], 'wrong' => $secret['errors'], 'letters' => $secret['letters'],
            'values' => self::exactValues($secret), 'domain' => $secret['positive'] ? 'positive' : 'real', ...(($secret['complex'] ?? false) ? ['imaginary' => true] : []),
            ...(isset($secret['inside']) ? ['integrand' => $secret['inside'], 'letter' => $secret['letter']] : [])]]];
    }

    public function prepared(array $secret, array $results): array
    {
        foreach ($results['expected'] as $i => $row) {
            $secret['variants'][$i] = [...$secret['variants'][$i], ...$row];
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
        return ['' => ['check-among', ['given' => $response['text'], 'expected' => $secret['answer'], 'wrong' => $secret['wrong'], 'letters' => $secret['letters'],
            'domain' => $secret['positive'] ? 'positive' : 'real', 'plus_constant' => isset($secret['inside']), ...(($secret['complex'] ?? false) ? ['imaginary' => true] : [])]]];
    }

    public function checked(array $response, array $results): array
    {
        return [...$response, ...$results['']];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return $response['right'] === true ? 1 : 0;
    }

    public function mistakes(array $secret, array $response): array
    {
        return is_int($response['error']) ? ["e{$response['error']}"] : [];
    }
}
