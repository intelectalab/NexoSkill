<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\NumberText;
use App\Modules\Questions\Domain\Units;
use Random\Randomizer;

/** Valor y unidad separados: el número redondeado vale la mitad y la unidad, la otra mitad. */
final class SplitQuantity implements Explains, Kind
{
    use Amounts;
    use Common;
    use Formulas;
    use Varies;
    use WrongRows;

    public function build(array $content, Ids $ids): Built
    {
        $rules = self::amountRules();
        $clean = self::check($content, [...self::VARIABLE_RULES, ...$rules, 'unit' => ['required', 'string', 'max:30'], 'others' => ['required', 'array', 'list', 'min:1', 'max:5'], 'decimals' => ['required', 'integer', 'between:0,6'], ...self::WRONG_RULES],
            [...self::VARIABLE_MESSAGES, ...self::amountMessages(), 'others' => 'Agrega de 1 a 5 unidades incorrectas.', 'decimals.*' => 'De 0 a 6 decimales.', ...self::WRONG_MESSAGES]);
        $varied = self::variants($clean, $ids);
        $amount = self::amount($clean, $ids);
        [$names, $rows] = [array_column($varied['variables'], 'name'), array_column($varied['variants'], 'values')];
        $answers = self::results($amount['secret']['formula'], $names, $rows, 'formula');
        foreach ($answers as $i => $answer) {
            if ($answer != 0.0 && round($answer, (int) $clean['decimals']) == 0.0) {
                self::fail('decimals', 'Con esos decimales el resultado queda en cero.');
            }
            $varied['variants'][$i]['answer'] = $answer;
        }

        $decimals = (int) $clean['decimals'];
        [$errors, $messages] = self::wrongRows($clean, $rows);
        // Se compara ya redondeado, que es como lo escribe el alumno
        self::keepWrong($errors, $names, $rows, fn (float $v, int $n): bool => abs(round($v, $decimals) - $answers[$n]) <= self::half([...$amount['secret'], 'decimals' => $decimals, 'answer' => $answers[$n]], $answers[$n]) + 1e-9 * max(1, abs($answers[$n])));

        return new Built([...$amount['prompt'], 'decimals' => $decimals], [...$amount['secret'], ...$errors, ...$varied, 'decimals' => $decimals], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), 'formula' => $secret['formula'], 'unit' => $secret['unit'], 'others' => $secret['others'], 'decimals' => $secret['decimals'], ...($secret['tolerance'] == 0.0 ? [] : self::marginForm($secret)), ...self::wrongForm($secret, $feedback)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['unit' => $prompt['unit'], 'units' => $random->shuffleArray($prompt['units']), 'decimals' => $prompt['decimals']];
    }

    public function read(array $prompt, array $response): ?array
    {
        return self::readAmount($prompt, $response);
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return (self::valueRight($secret, $response) ? 0.5 : 0) + (self::unitRight($secret, $response) ? 0.5 : 0);
    }

    public function mistakes(array $secret, array $response): array
    {
        if (self::valueRight($secret, $response)) {
            return [];
        }

        return self::firstWrong($secret, function (string $text) use ($secret, $response): bool {
            $value = self::wrongValue($text, $secret['values']);

            return $value !== null && self::valueRight([...$secret, 'answer' => $value], $response);
        });
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        return match (true) {
            ! self::unitRight($secret, $response) => [self::valueRight($secret, $response) ? 'El número está bien. Revisa la unidad.' : 'Revisa el número y la unidad.'],
            default => ["La unidad está bien. Revisa el cálculo y el redondeo a {$secret['decimals']} decimales."],
        };
    }

    public function solution(array $secret): array
    {
        return ['text' => trim(number_format($secret['answer'], $secret['decimals'], '.', '').' '.$secret['unit'])];
    }

    /**
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $response
     */
    private static function unitRight(array $secret, array $response): bool
    {
        return $response['unit'] === $secret['unit'] || (Units::read($secret['unit']) !== null && Units::read($response['unit']) !== null && Units::same($response['unit'], $secret['unit']));
    }

    /**
     * El número en la unidad que eligió: 1500 m y 1.5 km son lo mismo.
     *
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $response
     */
    private static function valueRight(array $secret, array $response): bool
    {
        $expected = self::unitRight($secret, $response) ? Units::convert($secret['answer'], $secret['unit'], $response['unit']) : $secret['answer'];
        $half = self::half($secret, $expected);

        return array_any(NumberText::readings($response['value']), fn (float $v): bool => abs($v - $expected) <= $half + 1e-9 * max(1, abs($expected)));
    }

    /**
     * Cuánto se puede alejar. Escribir más decimales de los pedidos no es un error. El margen del docente, si lo puso, va en su unidad.
     *
     * @param  array<string, mixed>  $secret
     */
    private static function half(array $secret, float $expected): float
    {
        return max(0.5 * 10 ** -$secret['decimals'], $secret['tolerance'] == 0.0 ? 0.0
            : self::allowed($secret['answer'], $secret) * ($secret['answer'] == 0.0 ? 1 : abs($expected / $secret['answer'])));
    }
}
