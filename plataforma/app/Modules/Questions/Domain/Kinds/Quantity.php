<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\Units;
use Random\Randomizer;

/** Un número con su unidad. 72 km/h vale lo mismo que 20 m/s. */
final class Quantity implements Explains, Kind
{
    use Amounts;
    use Common;
    use Formulas;
    use Varies;
    use WrongRows;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [...self::VARIABLE_RULES, ...self::amountRules(), ...self::WRONG_RULES], [...self::VARIABLE_MESSAGES, ...self::amountMessages(), ...self::WRONG_MESSAGES]);
        $varied = self::variants($clean, $ids);
        $amount = self::amount($clean, $ids);
        $values = array_column($varied['variants'], 'values');
        $names = array_column($varied['variables'], 'name');
        $answers = self::results($amount['secret']['formula'], $names, $values, 'formula');
        foreach ($answers as $i => $answer) {
            $varied['variants'][$i]['answer'] = $answer;
        }
        [$errors, $messages] = self::wrongRows($clean, $values);
        self::keepWrong($errors, $names, $values, fn (float $v, int $n): bool => abs($v - $answers[$n]) <= self::allowed($answers[$n], $amount['secret']));

        return new Built($amount['prompt'], [...$amount['secret'], ...$errors, ...$varied], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), ...self::amountForm($secret), ...self::wrongForm($secret, $feedback)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['unit' => $prompt['unit'], 'units' => $random->shuffleArray($prompt['units'])];
    }

    public function read(array $prompt, array $response): ?array
    {
        return self::readAmount($prompt, $response);
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return self::amountRight($secret['answer'], $secret, ['value' => $response['value'], 'unit' => $response['unit']]) ? 1 : 0;
    }

    public function mistakes(array $secret, array $response): array
    {
        $given = ['value' => $response['value'], 'unit' => $response['unit']];
        if (self::amountRight($secret['answer'], $secret, $given)) {
            return [];
        }

        return self::firstWrong($secret, function (string $text) use ($secret, $given): bool {
            $value = self::wrongValue($text, $secret['values']);

            return $value !== null && self::amountRight($value, $secret, $given);
        });
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        if ($response['unit'] !== '' && ! Units::same($response['unit'], $secret['unit'])) {
            return ["En «{$response['unit']}» no se mide lo que pide la pregunta. Revisa la unidad."];
        }

        return [];
    }

    public function solution(array $secret): array
    {
        return ['text' => self::amountText($secret['answer'], $secret['unit'])];
    }
}
