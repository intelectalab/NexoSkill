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

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [...self::VARIABLE_RULES, ...self::amountRules()], [...self::VARIABLE_MESSAGES, ...self::amountMessages()]);
        $varied = self::variants($clean, $ids);
        $amount = self::amount($clean, $ids);
        $values = array_column($varied['variants'], 'values');
        foreach (self::results($amount['secret']['formula'], array_column($varied['variables'], 'name'), $values, 'formula') as $i => $answer) {
            $varied['variants'][$i]['answer'] = $answer;
        }

        return new Built($amount['prompt'], [...$amount['secret'], ...$varied]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), ...self::amountForm($secret)];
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
