<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\Variants;
use Random\Randomizer;

/** Verdadero o falso con caso: según los números que le tocan a cada uno, la afirmación se cumple o no. */
final class CaseTrueFalse implements Kind
{
    use Common;
    use Varies;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            ...self::VARIABLE_RULES,
            'statement' => ['required', 'string', 'max:500'],
            'condition' => ['required', 'string', 'max:300'],
            'message' => ['nullable', 'string', 'max:500'],
        ], [...self::VARIABLE_MESSAGES, 'statement.*' => 'Escribe la afirmación, de hasta 500 letras.', 'condition.*' => 'Escribe cuándo es verdadera, como a > b.', 'message.*' => 'Admite hasta 500 letras.']);
        $varied = self::variants($clean, $ids);
        $rows = array_column($varied['variants'], 'values');
        $statement = self::text($clean['statement']);
        foreach (['statement' => $statement, 'message' => self::text($clean['message'] ?? null)] as $field => $text) {
            $problem = Variants::problem($text, $rows);
            if ($problem !== null) {
                self::fail($field, $problem);
            }
        }
        try {
            $holds = Variants::rules($clean['condition'], array_column($varied['variables'], 'name'));
        } catch (FormulaError $e) {
            self::fail('condition', $e->getMessage());
        }
        if ($holds === []) {
            self::fail('condition', 'Escribe cuándo es verdadera, como a > b.');
        }
        $groups = [[], []];
        foreach ($varied['variants'] as $variant) {
            $true = array_all($holds, fn (\Closure $rule): bool => $rule($variant['values']));
            $groups[$true ? 1 : 0][] = [...$variant, 'holds' => $true];
        }
        if (count($rows) > 1 && ($groups[0] === [] || $groups[1] === [])) {
            self::fail('condition', 'Con esos valores siempre sale '.($groups[0] === [] ? 'verdadera' : 'falsa').'. Cambia las variables o la condición.');
        }
        // Que salga verdadera más o menos la mitad de las veces: si no, siempre convendría marcar lo mismo
        $few = min(count($groups[0]), count($groups[1]));
        $varied['variants'] = $few === 0 ? [...$groups[0], ...$groups[1]] : [...array_slice($groups[0], 0, 2 * $few), ...array_slice($groups[1], 0, 2 * $few)];
        $message = self::text($clean['message'] ?? null);

        return new Built(['statement' => $statement], [...$varied, 'condition' => trim($clean['condition'])], $message === '' ? [] : ['wrong' => $message]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), 'statement' => $prompt['statement'], 'condition' => $secret['condition'], 'message' => $feedback['wrong'] ?? ''];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['statement' => $prompt['statement']];
    }

    public function read(array $prompt, array $response): ?array
    {
        $value = $response['value'] ?? null;
        if ($value === null || (is_string($value) && trim($value) === '')) {
            return null;
        }

        return is_bool($value) ? ['value' => $value] : throw InvalidResponse::foreign();
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return $response['value'] === $secret['holds'] ? 1 : 0;
    }

    public function mistakes(array $secret, array $response): array
    {
        return $response['value'] === $secret['holds'] ? [] : ['wrong'];
    }

    public function solution(array $secret): array
    {
        return ['value' => $secret['holds']];
    }

    public function tries(array $prompt): int
    {
        return 1;
    }
}
