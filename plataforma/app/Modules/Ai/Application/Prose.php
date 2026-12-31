<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use Illuminate\Support\Str;

/** Lo que escribió la IA para leer, con las marcas de una página y nada más. */
final class Prose
{
    private const int SHORTEST = 20;

    private const int LONGEST = 9000;

    /** Solo párrafos, subtítulos y listas: ni imágenes ni enlaces que nadie pidió. Nulo si no llega a ser un texto. */
    public static function read(mixed $text, int $shortest = self::SHORTEST): ?string
    {
        $text = is_string($text) ? str_replace("\r", '', $text) : '';
        $text = (string) preg_replace(['/!\[[^\]]*\]\([^)]*\)/', '/\[([^\]]*)\]\((?!\s)[^)]*\)/', '/^#{1,6}\s+/m', '/^:::.*$/m', '/\[\[[^\]]*\]\]/'], ['', '$1', '## ', '', ''], $text);
        $text = trim(Str::limit((string) preg_replace('/\n{3,}/', "\n\n", $text), self::LONGEST, '…'));

        return mb_strlen($text) < $shortest ? null : $text;
    }

    public static function line(mixed $text, int $most): string
    {
        return Str::limit(Str::squish(is_string($text) ? $text : ''), $most, '');
    }
}
