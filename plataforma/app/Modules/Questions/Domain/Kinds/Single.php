<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;

/** Opción múltiple: una sola correcta. Todo o nada. */
final class Single implements Kind
{
    use Options;

    public function build(array $content, Ids $ids): Built
    {
        [$options, $correct, $feedback] = self::readOptions($content, 6, $ids);
        if (count($correct) !== 1) {
            self::fail('options', $correct === [] ? 'Marca cuál es la correcta.' : 'Marca una sola correcta. Si hay más, usa «Varias respuestas».');
        }

        return new Built(['options' => $options], ['correct' => $correct[0]], $feedback);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return self::optionsForm($prompt, [$secret['correct']], $feedback);
    }

    public function read(array $prompt, array $response): ?array
    {
        $selected = $response['selected'] ?? null;
        if ($selected === null || $selected === '') {
            return null;
        }

        return in_array($selected, self::idsOf($prompt['options']), true) ? ['selected' => $selected] : throw InvalidResponse::foreign();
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

    public function tries(array $prompt): int
    {
        return count($prompt['options']) > 2 ? 2 : 1;
    }
}
