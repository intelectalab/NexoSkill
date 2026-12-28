<?php

declare(strict_types=1);

namespace App\Modules\Kinder\Domain;

/** Los juegos listos: cinco mundos con cinco paradas. Aquí se decide qué se gana, nunca en el navegador. */
final readonly class Game
{
    public const array WORLDS = ['num', 'let', 'for', 'ani', 'pen'];

    public const int STOPS = 5;

    /** Las figuritas, en el orden en que se ganan: una por cada juego nuevo, así que hay tantas como paradas. */
    public const array STICKERS = ['cat', 'fish', 'duck', 'bear', 'bee', 'llama', 'apple', 'grapes', 'banana', 'sun', 'moon', 'star', 'flower', 'house', 'boat', 'tree', 'igloo', 'butterfly',
        'rabbit', 'turtle', 'snail', 'whale', 'carrot', 'umbrella', 'balloon'];

    /** Equivocarse no resta: quien termina siempre gana al menos una estrella. */
    public static function stars(int $slips): int
    {
        return $slips <= 1 ? 3 : ($slips <= 4 ? 2 : 1);
    }

    /** Para qué edad son sus juegos. Sin fecha de nacimiento, los de los más pequeños. */
    public static function ageGroup(?int $age): int
    {
        return match (true) {
            $age === null || $age < 6 => 0,
            $age < 9 => 1,
            default => 2,
        };
    }

    /** @param list<string> $won */
    public static function nextSticker(array $won): ?string
    {
        return array_values(array_diff(self::STICKERS, $won))[0] ?? null;
    }
}
