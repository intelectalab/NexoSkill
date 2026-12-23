<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\Units;
use Random\Randomizer;

/** Opciones con errores típicos: cada opción incorrecta sale de un cálculo equivocado, y dice cuál fue. */
final class TypicalOptions implements Kind
{
    use Amounts;
    use Common;
    use Formulas;
    use Varies;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            ...self::VARIABLE_RULES,
            'formula' => ['required', 'string', 'max:200'],
            'unit' => ['nullable', 'string', 'max:30'],
            'wrong' => ['required', 'array', 'list', 'min:2', 'max:5'],
            'wrong.*.formula' => ['required', 'string', 'max:200'],
            'wrong.*.message' => ['nullable', 'string', 'max:500'],
        ], [...self::VARIABLE_MESSAGES, 'formula.*' => 'Escribe cómo se calcula.', 'unit.*' => 'La unidad admite hasta 30 letras.',
            'wrong.*' => 'Escribe de 2 a 5 errores.', 'wrong.*.formula.*' => 'Escribe qué cálculo equivocado hace.', 'wrong.*.message.*' => 'Admite hasta 500 letras.']);
        $unit = self::text($clean['unit'] ?? null);
        if ($unit !== '' && Units::read($unit) === null) {
            self::fail('unit', 'No conocemos esa unidad. Escríbela como m/s, kg o N·m.');
        }
        $varied = self::variants($clean, $ids);
        $rows = array_column($varied['variants'], 'values');
        $names = array_column($varied['variables'], 'name');
        $right = $ids->next();
        $formulas = [];
        $results = [$right => self::results($clean['formula'], $names, $rows, 'formula')];
        $feedback = [];
        foreach (array_values($clean['wrong']) as $i => $row) {
            $id = $ids->next();
            // En lista: la base reordena los nombres
            $formulas[] = ['id' => $id, 'formula' => trim($row['formula'])];
            $results[$id] = self::results($row['formula'], $names, $rows, "wrong.$i.formula");
            if (self::text($row['message'] ?? null) !== '') {
                $feedback[$id] = self::text($row['message']);
            }
        }
        $good = [];
        foreach ($varied['variants'] as $n => $variant) {
            $options = [];
            foreach ($results as $id => $values) {
                $text = trim(Formula::show($values[$n], 4).' '.$unit);
                // Un error que da lo mismo que otra opción no se ofrece
                if (! in_array($text, array_column($options, 'text'), true)) {
                    $options[] = ['id' => $id, 'text' => $text];
                }
            }
            if (count($options) >= 3) {
                $good[] = [...$variant, 'options' => $options];
            }
        }
        if (count($good) * 2 < count($varied['variants'])) {
            self::fail('wrong', 'Con esos valores las opciones salen iguales. Agrega otro error o cambia las variables.');
        }

        return new Built(['ids' => array_map(strval(...), array_keys($results))], [...$varied, 'variants' => $good, 'correct' => $right, 'formula' => trim($clean['formula']), 'errors' => $formulas, 'unit' => $unit], $feedback);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), 'formula' => $secret['formula'], 'unit' => $secret['unit'],
            'wrong' => array_map(fn (array $e): array => ['formula' => $e['formula'], 'message' => $feedback[$e['id']] ?? ''], $secret['errors'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['options' => $random->shuffleArray($secret['options'])];
    }

    public function read(array $prompt, array $response): ?array
    {
        $selected = $response['selected'] ?? null;
        if ($selected === null || $selected === '') {
            return null;
        }

        return in_array($selected, $prompt['ids'], true) ? ['selected' => $selected] : throw InvalidResponse::foreign();
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return $response['selected'] === $secret['correct'] ? 1 : 0;
    }

    public function mistakes(array $secret, array $response): array
    {
        return $response['selected'] === $secret['correct'] ? [] : [$response['selected']];
    }

    public function solution(array $secret): array
    {
        return ['selected' => $secret['correct']];
    }
}
