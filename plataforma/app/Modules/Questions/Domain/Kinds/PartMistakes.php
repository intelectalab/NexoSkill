<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Alike;

/** El error típico de cada etapa o inciso. Va junto con Amounts y WrongRows. */
trait PartMistakes
{
    /**
     * En cada etapa o inciso que quedó en cero, el error típico en que cayó: con los valores que traía o con los correctos.
     * Va junto a WrongRows.
     *
     * @param  list<array<string, mixed>>  $parts  con su «id»
     * @param  list<mixed>  $answers
     * @param  array<string, float>  $values
     * @param  array<string, array<string, string>>  $given
     * @param  list<float>  $scores
     * @return list<string>
     */
    private static function partMistakes(array $parts, array $answers, array $values, array $given, array $scores): array
    {
        [$own, $right, $out] = [$values, $values, []];
        foreach ($parts as $i => $part) {
            $mine = $given[$part['id']] ?? null;
            if ($mine !== null && $scores[$i] === 0.0) {
                $isIt = isset($mine['text']) ? fn (string $text): bool => Alike::inTime($mine['text'], $text, (float) $answers[$i]['horizon'], $values)
                    : fn (string $text): bool => array_any([$own, $right], function (array $at) use ($text, $part, $mine): bool {
                        $value = self::wrongValue($text, $at);

                        return $value !== null && self::amountRight($value, $part, ['value' => $mine['value'], 'unit' => $mine['unit']]);
                    });
                $out = [...$out, ...self::firstWrong($part, $isIt, $part['id'])];
            }
            $own['r'.($i + 1)] = isset($mine['value']) ? self::amountsIn($part['unit'], ['value' => $mine['value'], 'unit' => $mine['unit']])[0] : NAN;
            $right['r'.($i + 1)] = is_array($answers[$i]) ? NAN : (float) $answers[$i];
        }

        return $out;
    }
}
