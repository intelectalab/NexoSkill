<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/** Qué opciones pierden sentido si se mezclan. */
final class OptionOrder
{
    /** «Todas las anteriores», «Ninguna». */
    public const string LAST = '^\s*(tod[oa]s|ningun[oa])\M';

    private const string LETTERS = '/^(?:(?i:solo|sólo|solamente|únicamente|tanto|ambas|las|opciones|alternativas|respuestas)[\s:(]+)*[A-H]\)?(?:\s*,\s*[A-H]\)?)*\s+(?:y|e|o|como)\s+[A-H]\b/u';

    public static function goesLast(string $text): bool
    {
        return preg_match('/^\s*(tod[oa]s|ningun[oa])\b/iu', $text) === 1 || self::namesLetters($text);
    }

    /** «A y B son correctas»: con otro orden, señalaría otras. */
    public static function namesLetters(string $text): bool
    {
        return preg_match(self::LETTERS, trim($text)) === 1;
    }

    /**
     * Marca las que van al final, y toda la pregunta si alguna nombra letras.
     *
     * @param  list<array{text: string, correct: bool, feedback: string}>  $options
     * @return array{options: list<array{text: string, correct: bool, feedback: string, last?: true}>, fixed?: true}
     */
    public static function content(array $options): array
    {
        return ['options' => array_map(fn (array $o): array => [...$o, ...(self::goesLast($o['text']) ? ['last' => true] : [])], $options),
            ...(array_any($options, fn (array $o): bool => self::namesLetters($o['text'])) ? ['fixed' => true] : [])];
    }
}
