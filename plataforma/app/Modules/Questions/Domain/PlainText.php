<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

use Normalizer;

/** Compara lo que escribió un alumno con lo que esperaba el docente. */
final class PlainText
{
    public const string WORD = '/[\p{L}\p{N}]+(?:[\'’.,-][\p{L}\p{N}]+)*/u';

    public static function same(string $a, string $b, bool $caseSensitive = true, bool $accentSensitive = true): bool
    {
        return self::fold($a, $caseSensitive, $accentSensitive) === self::fold($b, $caseSensitive, $accentSensitive);
    }

    public static function fold(string $text, bool $caseSensitive, bool $accentSensitive): string
    {
        $text = trim((string) preg_replace('/[\s\p{Z}]+/u', ' ', $text));

        if (! $accentSensitive) {
            // Quita tildes y diéresis, pero no la virgulilla: «año» y «ano» son otra cosa
            $text = (string) preg_replace('/[\x{0300}\x{0301}\x{0302}\x{0308}]/u', '', (string) Normalizer::normalize($text, Normalizer::FORM_D));
        }

        $text = (string) Normalizer::normalize($text, Normalizer::FORM_C);

        return $caseSensitive ? $text : mb_strtolower($text);
    }

    public static function words(string $text): int
    {
        return (int) preg_match_all(self::WORD, $text);
    }
}
