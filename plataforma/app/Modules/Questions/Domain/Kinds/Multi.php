<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;

/** Varias respuestas. Cada error descuenta un acierto: marcar todo no da puntos. */
final class Multi implements Kind
{
    use Options;

    public function build(array $content, Ids $ids): Built
    {
        [$options, $correct, $feedback] = self::readOptions($content, 8, $ids);
        if ($correct === []) {
            self::fail('options', 'Marca cuáles son correctas.');
        }
        if (count($correct) === count($options)) {
            self::fail('options', 'Deja al menos una opción incorrecta.');
        }

        return new Built(['options' => $options, ...self::order($content)], ['correct' => $correct], $feedback);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return self::optionsForm($prompt, $secret['correct'], $feedback);
    }

    public function read(array $prompt, array $response): ?array
    {
        $selected = $response['selected'] ?? [];
        if ($selected === []) {
            return null;
        }
        $known = self::idsOf($prompt['options']);
        if (! is_array($selected) || array_filter($selected, fn (mixed $id): bool => ! in_array($id, $known, true)) !== []) {
            throw InvalidResponse::foreign();
        }

        return ['selected' => array_values(array_unique($selected))];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $hits = count(array_intersect($response['selected'], $secret['correct']));
        // Sin esto, marcar todas contra una sola incorrecta daría casi todo el puntaje
        if (count($response['selected']) === count($prompt['options'])) {
            return 0;
        }

        return max(0, ($hits - count($this->mistakes($secret, $response))) / count($secret['correct']));
    }

    public function mistakes(array $secret, array $response): array
    {
        return array_values(array_diff($response['selected'], $secret['correct']));
    }

    public function solution(array $secret): array
    {
        return ['selected' => $secret['correct']];
    }
}
