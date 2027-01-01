<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

use App\Shared\Text\Marks;
use Closure;

/** Una retroalimentación corta: su texto y, si los lleva, audios, videos e imágenes con las marcas de siempre. */
final class Said
{
    /** Con las direcciones de lo que lleva. */
    private const int RAW = 4000;

    /** Cuántas cosas: con más ya no se escucha ninguna. */
    private const int PIECES = 4;

    /** El límite es de lo escrito: la dirección de un audio no gasta letras. */
    public static function upTo(int $letters = 500): Closure
    {
        return function (string $field, mixed $value, Closure $fail) use ($letters): void {
            if (! is_string($value)) {
                return;
            }
            $embeds = Marks::embeds($value);
            if (mb_strlen(trim(str_replace($embeds, '', $value))) > $letters || mb_strlen($value) > self::RAW) {
                $fail("La retroalimentación admite hasta $letters letras.");
            } elseif (count($embeds) > self::PIECES) {
                $fail('Una retroalimentación admite hasta '.self::PIECES.' audios, videos o imágenes.');
            }
        };
    }
}
