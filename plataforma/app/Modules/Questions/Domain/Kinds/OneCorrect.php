<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;

/** Opciones con una sola correcta. Todo o nada. */
trait OneCorrect
{
    use Options;

    /**
     * @param  array<string, mixed>  $content
     * @return array{list<array{id: string, text: string, last?: true}>, string, array<string, string>} opciones, correcta y mensajes
     */
    private static function readOne(array $content, Ids $ids): array
    {
        [$options, $correct, $feedback] = self::readOptions($content, 6, $ids);
        if (count($correct) !== 1) {
            self::fail('options', $correct === [] ? 'Marca cuál es la correcta.' : 'Marca una sola correcta. Si hay más, usa «Varias respuestas».');
        }

        return [$options, $correct[0], $feedback];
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

    public function tries(array $prompt): int
    {
        return count($prompt['options']) > 2 ? 2 : 1;
    }
}
